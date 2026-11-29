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
    var consent: Bool { didSet { defaults.set(consent, forKey: "wordbridge.cloudConsent") } }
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
    private(set) var notItCount = 0
    private var cueParts: [String] = []
    /// After an on-device miss with consent on, the describe screen offers the cloud escalation directly.
    private(set) var canAskCloud = false
    var showConsent = false

    init() {
        consent = defaults.bool(forKey: "wordbridge.cloudConsent")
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
        guard !c.isEmpty else { return }
        if listener.state == .listening { await listener.stop() }
        cueParts.append(c)
        let plan = guessPlan(consent: consent, online: ai.online, modelReady: ai.deviceReady, hasMyWords: !words.isEmpty)
        switch plan {
        case .localUnavailable:
            candidates = searchMyWords(words, cue: c, firstLetter: letter)
            source = candidates.isEmpty ? nil : .myWords
            phase = .localUnavailable
        case .deviceOnly:
            await run(guessPrompt(c, plan: plan, myWords: words, rejected: rejected), route: .deviceOnly, label: "Thinking on this device…")
        case .hybrid:
            // Firebase routes this: on device first, Gemini if the device can't answer. Never holds My words.
            await run(guessPrompt(c, plan: plan, myWords: words, rejected: rejected), route: .hybrid, label: "Thinking…")
        }
    }

    /// "Not it": the first press asks the cloud (with consent), the second offers another way to describe it.
    func notIt() async {
        rejected += candidates
        notItCount += 1
        switch nextAfterNotIt(notItCount: notItCount, consent: consent, online: ai.online) {
        case .escalate:
            // My words never reach the cloud: they are redacted from the description and dropped from the rejected list.
            await run(escalationPrompt(parts: cueParts, myWords: words, rejected: rejected), route: .cloudOnly, label: "Asking Cloud Help…")
        case .describeAgain: phase = .describeAgain; candidates = []
        case .offline: phase = .message("No connection. Try describing it another way."); candidates = []
        }
    }

    private func run(_ prompt: String, route: AIService.Route, label: String) async {
        phase = .thinking(label)
        canAskCloud = false
        #if DEBUG
        // Test evidence only: the exact text a cloud-capable route may send (never printed in release builds).
        if route != .deviceOnly { print("WBPROMPT route=\(route.rawValue) " + prompt.replacingOccurrences(of: "\n", with: " ⏎ ")) }
        #endif
        switch await ai.ask(prompt, route: route) {
        case .success(let a):
            // Saved words may show on device; anything the person already turned down doesn't come back.
            candidates = a.candidates.filter { !rejected.contains($0) }
            source = a.source; ms = a.ms; modelVersion = a.modelVersion
            phase = candidates.isEmpty ? .message("No guesses this time. Try describing it another way.") : .results
        case .failure(let f):
            candidates = []
            switch f {
            case .busy: phase = .message("Cloud Help is busy. Try again in a minute.")
            case .offline: phase = .message("No connection. Try describing it another way.")
            case .appCheck: phase = .message("Cloud Help couldn't confirm this app is genuine. Your words weren't used.")
            case .refused, .other:
                // An on-device refusal or error counts as a miss: Not it can still ask the cloud (with consent).
                canAskCloud = consent && notItCount == 0 && route == .deviceOnly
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
        text = ""; category = nil; letter = nil; candidates = []; source = nil; rejected = []; notItCount = 0
        cueParts = []; ms = 0; modelVersion = ""; canAskCloud = false; phase = .describe
    }

    func backToDescribe() { phase = .describe }

    func acceptConsent(_ yes: Bool) async {
        consent = yes
        showConsent = false
        // Retry the same description once the person says yes; their input was kept.
        if yes, phase == .localUnavailable || { if case .message = phase { return true }; return false }() {
            if !cueParts.isEmpty { cueParts.removeLast() }
            await find()
        }
    }
}
