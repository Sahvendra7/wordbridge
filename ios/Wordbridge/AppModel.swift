import Foundation
import SwiftUI
import FirebaseAILogic
import WordbridgeCore

/// State for one word lookup plus the person's settings. Routing rules live in WordbridgeCore (tested).
@MainActor @Observable final class AppModel {
    enum Phase: Equatable {
        case describe
        case thinking(String)
        case results
        /// No on-device model and no Cloud Help: nothing left the device; the input is kept.
        case localUnavailable
        case describeAgain
        case message(String)
    }

    let ai = AIService()
    let listener = Listener()
    let speaker = Speaker()
    private let store = MyWords()
    private let defaults = UserDefaults.standard

    // Settings, stored on this device only.
    var cloudMode: CloudMode { didSet { defaults.set(cloudMode.rawValue, forKey: "wordbridge.cloudMode") } }
    /// Standing consent: only "Always" lets a call reach the cloud without a per-request Send.
    var consent: Bool { cloudMode == .always }
    private(set) var words: [String] = []

    // The current lookup. Kept in memory only, and cleared when the lookup ends.
    var text = ""
    var category: WordbridgeCore.Category?
    var letter: Character?
    private(set) var phase: Phase = .describe
    private(set) var candidates: [String] = []
    private(set) var source: Source?
    private(set) var ms = 0
    private(set) var modelVersion = ""
    private(set) var rejected: [String] = []
    /// This word already had its one cloud rescue.
    private(set) var rescued = false
    /// A guess the person marked as near the word ("One is close").
    private(set) var close: [String] = []
    var closing = false
    /// The exact request the send sheet shows; Send passes this same value.
    var pendingRescue: RescueRequest?
    private var cueParts: [String] = []
    /// After an on-device miss with consent on, the describe screen offers the cloud escalation directly.
    private(set) var canAskCloud = false

    init() {
        cloudMode = .stored(defaults.string(forKey: "wordbridge.cloudMode"), oldConsent: defaults.bool(forKey: "wordbridge.cloudConsent"))
        words = store.list()
        #if DEBUG
        // Test hook: `-wbCue "text"` prefills the description (Simulator and device test runs only).
        if let i = CommandLine.arguments.firstIndex(of: "-wbCue"), i + 1 < CommandLine.arguments.count { text = CommandLine.arguments[i + 1] }
        // Test hook: `-wbAutoFind` presses Find once after launch (physical devices can't be tapped remotely).
        let autoFind = CommandLine.arguments.contains("-wbAutoFind")
        #else
        let autoFind = false
        #endif
        Task {
            await listener.check(); await ai.prewarm()
            if autoFind { await find() }
        }
    }

    var cue: String { composeCue(text: text, category: category, firstLetter: letter) }
    var medicine: Bool { isMedicineCue(cueParts.joined(separator: " ") + " " + cue, category: category) }

    /// Plain-language status for Home. Never mentions model or vendor names except in Cloud Help copy.
    var localStatus: String {
        switch ai.availability {
        case .available where ai.deviceResponding == false: return "On-device AI isn't answering right now"
        case .available: return ai.warmedUp ? "Ready on this device" : "Getting ready…"
        case .unavailable(.deviceNotEligible): return "This device can't run on-device AI"
        case .unavailable(.appleIntelligenceNotEnabled): return "Turn on Apple Intelligence in Settings to work on this device"
        case .unavailable(.modelNotReady): return "On-device AI is still downloading"
        case .unavailable: return "On-device AI isn't available right now"
        }
    }

    // MARK: Find

    func find() async {
        let c = cue
        guard !c.isEmpty, !isThinking else { return }
        if listener.state == .listening { await listener.stop() }
        cueParts = addingCue(c, to: cueParts)
        let plan = guessPlan(consent: consent, online: ai.online, modelReady: ai.deviceReady, hasMyWords: !words.isEmpty)
        switch plan {
        case .localUnavailable:
            candidates = searchMyWords(words, cue: c, firstLetter: letter)
            source = candidates.isEmpty ? nil : .myWords
            phase = .localUnavailable
            // Nothing on this device can answer: offer the one rescue, showing exactly what would be sent.
            if candidates.isEmpty, cloudMode == .ask, ai.online, !rescued { pendingRescue = currentRescue }
        case .deviceOnly:
            await run(guessPrompt(c, plan: plan, myWords: words, rejected: rejected, close: close), route: .deviceOnly, label: "Thinking on this device…")
        case .hybrid:
            // Firebase routes this: on device first, Gemini if the device can't answer. Never holds My words.
            await run(guessPrompt(c, plan: plan, myWords: words, rejected: rejected, close: close), route: .hybrid, label: "Thinking…")
        }
    }

    /// Every description so far, turned-down and close guesses, with My words removed: what a rescue would send.
    var currentRescue: RescueRequest { rescueRequest(parts: cueParts, myWords: words, rejected: rejected, close: close) }

    /// "None of these": "Always" asks the cloud now, "Ask each time" shows the exact request first, "Never" asks to describe again.
    func notIt() async {
        rejected += candidates.filter { !rejected.contains($0) && !close.contains($0) }
        closing = false
        switch nextAfterNotIt(rescued: rescued, mode: cloudMode, online: ai.online) {
        case .escalate: await rescue(currentRescue)
        case .confirm: pendingRescue = currentRescue
        case .describeAgain: phase = .describeAgain; candidates = []
        case .offline: phase = .message("No connection. Try describing it another way."); candidates = []
        }
    }

    /// Ask Cloud Help when nothing on this device could answer (no local model, or an on-device refusal).
    func askOnce() async {
        if cloudMode == .always { await rescue(currentRescue) } else { pendingRescue = currentRescue }
    }

    /// The one cloud request for this word. From the sheet, `r` is the value it showed, so what's sent is what was shown.
    func rescue(_ r: RescueRequest) async {
        pendingRescue = nil
        await run(r.prompt, route: .cloudOnly, label: "Asking Cloud Help…")
    }

    func declineRescue() {
        pendingRescue = nil
        canAskCloud = false
        candidates = []
        phase = .message("Nothing was sent. Try describing it another way.")
    }

    /// Shown when "One is close" can run: it asks again on this device only.
    var canClose: Bool { phase == .results && ai.deviceReady && candidates.count > 1 }

    /// "One is close": ask again on this device only, near the guess they marked. The other guesses count as turned down.
    func closeTo(_ word: String) async {
        closing = false
        close = [word]
        rejected += candidates.filter { $0 != word && !rejected.contains($0) }
        await run(fillPrompt(cueParts.joined(separator: " … "), myWords: words, rejected: rejected, close: close),
                  route: .deviceOnly, label: "Looking near “\(word)”…")
    }

    /// Bumped when a lookup ends, so an answer that arrives afterwards is dropped.
    private var lookupID = 0
    var isThinking: Bool { if case .thinking = phase { true } else { false } }

    private func run(_ prompt: String, route: AIService.Route, label: String) async {
        guard !isThinking else { return } // one AI request at a time: a double tap must not send twice
        let id = lookupID
        phase = .thinking(label)
        canAskCloud = false
        #if DEBUG
        // Test evidence only: the exact text a cloud-capable route may send (never printed in release builds).
        if route != .deviceOnly { print("WBPROMPT route=\(route.rawValue) " + prompt.replacingOccurrences(of: "\n", with: " ⏎ ")) }
        #endif
        let result = await ai.ask(prompt, route: route) { id == self.lookupID }
        guard id == lookupID else { return } // they started over meanwhile: don't overwrite the new lookup
        switch result {
        case .success(let a):
            // Saved words may show on device; anything the person already turned down doesn't come back.
            candidates = a.candidates.filter { !rejected.contains($0) && !close.contains($0) }
            if route == .cloudOnly { rescued = true }
            source = a.source; ms = a.ms; modelVersion = a.modelVersion
            phase = candidates.isEmpty ? .message("No guesses this time. Try describing it another way.") : .results
        case .failure(let f):
            candidates = []
            switch f {
            case .busy: phase = .message("Cloud Help is busy. Try again in a minute.")
            case .offline: phase = .message("No connection. Try describing it another way.")
            case .appCheck: phase = .message("Cloud Help couldn't confirm this app is genuine. Your words weren't used.")
            case .other where route != .deviceOnly:
                // The service failed, not the description.
                phase = .message("Cloud Help couldn't answer this time. Try again in a minute.")
            case .refused, .other:
                // An on-device refusal or error counts as a miss: Not it can still ask the cloud (with consent).
                canAskCloud = cloudMode != .never && !rescued && route == .deviceOnly
                phase = .message(canAskCloud ? "No guesses on this device." : "No guesses this time. Try describing it another way.")
            }
        }
    }

    // MARK: Confirm and My words

    func phrase(for word: String) -> String { "I mean: \(word)" }

    /// "That's it": saves the word and ends the lookup (the transcript is discarded).
    func confirm(_ word: String) {
        store.add(word); words = store.list()
        reset()
    }

    func addWord(_ w: String) { store.add(w); words = store.list() }
    func removeWord(_ w: String) { store.remove(w); words = store.list() }
    func clearWords() { store.clear(); words = store.list() }

    func reset() {
        lookupID += 1
        text = ""; category = nil; letter = nil; candidates = []; source = nil; rejected = []; rescued = false; close = []
        closing = false; pendingRescue = nil; cueParts = []; ms = 0; modelVersion = ""; canAskCloud = false; phase = .describe
    }

    func backToDescribe() { phase = .describe }
}
