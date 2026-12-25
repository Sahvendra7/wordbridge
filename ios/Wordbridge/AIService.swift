import Foundation
import Network
import FirebaseAILogic
import WordbridgeCore

/// Firebase AI Logic: Apple Foundation Models on device, Gemini in the cloud, and Firebase's own
/// hybrid routing between them (`.hybridModel(primary:secondary:)`).
@MainActor @Observable final class AIService {
    static let cloudModelName = "gemini-3.5-flash-lite"

    enum Route: String { case deviceOnly, hybrid, cloudOnly }
    struct Answer { let text: String; let candidates: [String]; let source: Source; let modelVersion: String; let ms: Int }
    enum Failure: Error, Equatable { case busy, offline, appCheck, refused, other(String) }

    private(set) var online = true
    private(set) var warmedUp = false
    /// nil until the warm-up call returns; false when the model reports available but can't answer.
    private(set) var deviceResponding: Bool?
    private let monitor = NWPathMonitor()

    var availability: FirebaseAI.SystemLanguageModel.Availability { FirebaseAI.SystemLanguageModel.default.availability }
    var deviceReady: Bool { FirebaseAI.SystemLanguageModel.default.isAvailable }

    init() {
        monitor.pathUpdateHandler = { path in
            Task { @MainActor [weak self] in self?.online = path.status == .satisfied }
        }
        monitor.start(queue: DispatchQueue(label: "wordbridge.net"))
    }

    private var ai: FirebaseAI { FirebaseAI.firebaseAI(backend: .googleAI()) }

    private func model(_ route: Route) -> any LanguageModelProvider {
        let system = FirebaseAI.SystemLanguageModel.default
        switch route {
        case .deviceOnly: return system
        case .cloudOnly: return ai.geminiModel(name: Self.cloudModelName)
        case .hybrid: return .hybridModel(primary: system, secondary: ai.geminiModel(name: Self.cloudModelName))
        }
    }

    /// One fresh session per request: a GenerativeModelSession keeps chat history, and each guess stands alone.
    /// `stillWanted` is checked before the rate-limit retry, so a lookup the person abandoned is never re-sent.
    func ask(_ prompt: String, route: Route, stillWanted: () -> Bool = { true }) async -> Result<Answer, Failure> {
        let t0 = Date()
        do {
            let r = try await ai.generativeModelSession(model: model(route)).respond(to: prompt)
            let version = r.rawResponse.modelVersion
            Self.trace(route, "modelVersion=\(version)", t0)
            if source(modelVersion: version) == .onDevice { deviceResponding = true } // a refused warm-up mustn't stick
            return .success(Answer(text: r.content, candidates: parseCandidates(r.content), source: source(modelVersion: version),
                                   modelVersion: version, ms: Int(Date().timeIntervalSince(t0) * 1000)))
        } catch {
            let f = Self.classify(error, online: online)
            Self.trace(route, "failure=\(f)", t0)
            // One automatic retry on a cloud rate limit (spec §5.10).
            if f == .busy, route != .deviceOnly {
                try? await Task.sleep(for: .seconds(5))
                if stillWanted(), let r = try? await ai.generativeModelSession(model: model(route)).respond(to: prompt) {
                    let version = r.rawResponse.modelVersion
                    return .success(Answer(text: r.content, candidates: parseCandidates(r.content), source: source(modelVersion: version),
                                           modelVersion: version, ms: Int(Date().timeIntervalSince(t0) * 1000)))
                }
            }
            return .failure(f)
        }
    }

    /// Evidence line for each AI call: route and the model Firebase reports. Never the person's words.
    static func trace(_ route: Route, _ what: String, _ t0: Date) {
        #if DEBUG
        print("WBROUTE route=\(route.rawValue) \(what) ms=\(Int(Date().timeIntervalSince(t0) * 1000))")
        #endif
    }

    // shortcut: Firebase's BackendError is internal, so the HTTP status is read from the error text;
    // switch to typed matching if the SDK makes it public.
    static func classify(_ error: Error, online: Bool) -> Failure {
        let s = String(describing: error)
        if s.contains("httpResponseCode: 429") { return .busy }
        if s.contains("App Check") || s.contains("httpResponseCode: 401") || s.contains("httpResponseCode: 403") { return .appCheck }
        if !online || error is URLError || s.contains("NSURLErrorDomain") { return .offline }
        if s.contains("SensitiveContent") || s.contains("guardrail") || s.contains("unsafe") { return .refused }
        return .other(String(s.prefix(200)))
    }

    /// The first on-device call is slow; send one tiny prompt at launch so the first real guess is quick.
    func prewarm() async {
        guard deviceReady, !warmedUp else { return }
        if case .success = await ask("Say OK.", route: .deviceOnly) { deviceResponding = true } else { deviceResponding = false }
        warmedUp = true
    }
}
