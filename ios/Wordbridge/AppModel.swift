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
    private let file = PrivateFile()
    private let defaults = UserDefaults.standard

    // Settings, stored on this device only.
    var cloudMode: CloudMode { didSet { defaults.set(cloudMode.rawValue, forKey: "wordbridge.cloudMode") } }
    /// Standing consent: only "Always" lets a call reach the cloud without a per-request Send.
    var consent: Bool { cloudMode == .always }
    /// For guesses, the voice and the microphone.
    var language: LanguagePref {
        didSet { defaults.set(language.rawValue, forKey: "wordbridge.language"); speaker.language = language; listener.language = language; Task { await listener.check() } }
    }
    /// Everything private, in one file that stays out of backups.
    private(set) var saved = Saved()
    var words: [String] { saved.words }
    /// Set when the private file couldn't be read or written. While it can't be read, nothing is written over it.
    private(set) var storageProblem: String?
    private var canSave = true

    // The current lookup. Kept in memory only, and cleared when the lookup ends.
    var text = ""
    var category: WordbridgeCore.Category?
    var letter: Character?
    var syllables: SyllableHint?
    /// Guesses as clues: first sound, then letters, then the word. How far each word has been opened.
    var clues = false { didSet { opened = [:] } }
    private(set) var opened: [String: Int] = [:]
    /// The last words found in this conversation: in memory only, given only to the model on this device.
    private(set) var earlier: [String] = []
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
        language = LanguagePref(rawValue: defaults.string(forKey: "wordbridge.language") ?? "") ?? .en
        speaker.language = language; listener.language = language
        do { saved = try file.load() } catch {
            canSave = false
            storageProblem = "Your saved words couldn't be opened. New words won't be kept. Restart your device, then open Wordbridge again."
        }
        #if DEBUG
        // Test hook: `-wbCue "text"` prefills the description (Simulator and device test runs only).
        if let i = CommandLine.arguments.firstIndex(of: "-wbCue"), i + 1 < CommandLine.arguments.count { text = CommandLine.arguments[i + 1] }
        // `-wbWords "a,b"` saves words, so screens can be checked without typing.
        if let i = CommandLine.arguments.firstIndex(of: "-wbWords"), i + 1 < CommandLine.arguments.count { CommandLine.arguments[i + 1].split(separator: ",").forEach { addWord(String($0)) } }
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

    var cue: String { composeCue(text: text, category: category, firstLetter: letter, syllables: syllables, language: language) }
    var safety: SafetyLevel { assessSafety(cueParts.joined(separator: " ") + " " + cue, category: category).level }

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

    private var related: [String] { relatedWords(words, cue: cueParts.joined(separator: " "), about: saved.practice, firstLetter: letter, category: category?.rawValue) }
    /// Every private word to hide before any cloud request: My words plus Emergency ID details.
    private var privateWords: [String] { Array(Set(words + emergencyPrivateTerms(saved.emergency))) }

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
            await run(guessPrompt(c, plan: plan, myWords: related, rejected: rejected, close: close, found: earlier), route: .deviceOnly, label: "Thinking on this device…")
        case .hybrid:
            // Firebase routes this: on device first, Gemini if the device can't answer. Never holds My words.
            await run(guessPrompt(c, plan: plan, myWords: privateWords, rejected: rejected, close: close), route: .hybrid, label: "Thinking…")
        }
    }

    /// Every description so far, turned-down and close guesses, with My words and Emergency ID details removed.
    var currentRescue: RescueRequest { rescueRequest(parts: cueParts, myWords: privateWords, rejected: rejected, close: close) }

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
        await run(fillPrompt(cueParts.joined(separator: " … "), myWords: related, rejected: rejected, close: close, found: earlier),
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
            candidates = verifyConstraints(a.candidates.filter { !rejected.contains($0) && !close.contains($0) }, firstLetter: letter, syllables: syllables).cands
            opened = [:]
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

    /// A guess that is still a clue, so the person can find the word themselves.
    func isCovered(_ word: String) -> Bool { clues && !closing && opened[word, default: 0] < 2 }
    func openClue(_ word: String) { opened[word, default: 0] += 1 }
    /// A saved word chosen while typing: nothing is asked and nothing is sent.
    func pickSaved(_ word: String) {
        cueParts = addingCue(text.trimmingCharacters(in: .whitespacesAndNewlines), to: cueParts)
        candidates = [word]; source = .myWords; ms = 0; phase = .results
    }

    // MARK: Confirm and My words

    func phrase(for word: String) -> String { "I mean: \(word)" }

    private func change(_ edit: (inout Saved) -> Void) {
        edit(&saved)
        guard canSave else { return }
        do { try file.save(saved); storageProblem = nil } catch { storageProblem = "That couldn't be saved. Your device may be out of space." }
    }

    /// "That's it": saves the word with the description that found it, for practice, and ends the lookup.
    func confirm(_ word: String) {
        let said = ownWords(cueParts.last ?? ""), kind = category
        change { $0.add(word, cue: said, category: kind) }
        earlier = Array((earlier.filter { $0 != word } + [word]).suffix(3))
        reset()
    }
    func forgetEarlier() { earlier = []; reset() }
    /// How they described a saved word, or nothing.
    func clue(_ word: String) -> String { practiceCard(word, cue: saved.practice[word]?.cue ?? "", photo: true).clue }
    func setCardNote(_ t: String) { change { $0.cardNote = String(t.prefix(300)) } }

    func addWord(_ w: String) { change { $0.add(w) } }
    func removeWord(_ w: String) { change { $0.remove(w) } }
    func setPhoto(_ w: String, _ photo: Data?) { change { $0.setPhoto(w, photo) } }
    func saidAlone(_ w: String) -> Bool { (saved.practice[w]?.known ?? 0) > 0 }
    func clearWords() { change { $0.clearWords() } }
    func setEmergency(_ details: [String: String]) { change { $0.emergency = details } }
    func practised(_ word: String, saidIt: Bool, hints: Int) -> Practice {
        var p = Practice()
        change { p = $0.practised(word, saidIt: saidIt, hints: hints, now: Date().timeIntervalSince1970 * 1000) }
        return p
    }

    // MARK: Back up my words

    private(set) var backupNote: String?
    private(set) var backingUp = false
    /// The lock is slow on purpose, so it runs away from the screen.
    private func backup<T: Sendable>(_ job: @escaping @Sendable () throws -> T) async -> T? {
        guard !backingUp else { return nil }
        backingUp = true; backupNote = nil
        defer { backingUp = false }
        do { return try await Task.detached(operation: job).value } catch {
            backupNote = (error as? BackupError)?.errorDescription ?? "That file couldn't be read or saved. Nothing was changed."
            return nil
        }
    }
    func sealWords(_ passphrase: String) async -> Data? {
        let entries = words.map { Entry(word: $0, about: saved.practice[$0] ?? Practice()) }
        return await backup { try sealBackup(entries, passphrase: passphrase) }
    }
    func backupSaved(_ ok: Bool) { backupNote = ok ? "Backup saved. You need the passphrase to open it. Wordbridge can't recover it." : "The backup couldn't be saved. Try another place." }
    /// Nothing on the device changes unless the whole file is good.
    func restoreWords(from url: URL, passphrase: String) async {
        let entries = await backup {
            let scoped = url.startAccessingSecurityScopedResource()
            defer { if scoped { url.stopAccessingSecurityScopedResource() } }
            return try openBackup(Data(contentsOf: url), passphrase: passphrase).map { e in
                var about = e.about
                about.photo = about.photo.flatMap(smallPhoto)
                return Entry(word: e.word, about: about)
            }
        }
        guard let entries else { return }
        change { $0.restore(entries) }
        if storageProblem == nil { backupNote = "Restored \(entries.count) word\(entries.count == 1 ? "" : "s") on this device." }
    }

    // MARK: Help me say it in a sentence

    enum PhrasePhase: Equatable { case idle, thinking, results(PhrasePack, Source), problem(String) }
    private(set) var phrasePhase: PhrasePhase = .idle
    /// The exact text the send sheet shows; Send passes this same value.
    var pendingPhrases: PhraseRequest?
    private var phraseID = 0

    /// What the person said about this word: just now, or when it was saved.
    private func context(_ word: String) -> String { cueParts.isEmpty ? saved.practice[word]?.cue ?? "" : cueParts.joined(separator: " … ") }
    /// On this device first. Cloud Help only as Settings allow, with saved words hidden.
    func askPhrases(_ word: String) async {
        guard phrasePhase != .thinking else { return }
        if ai.deviceReady, await runPhrases(phraseBuilderRequest(word: word, context: context(word), myWords: []), word, route: .deviceOnly) != false { return }
        await askCloudForPhrases(word)
    }
    func askCloudForPhrases(_ word: String) async {
        let r = phraseBuilderRequest(word: word, context: context(word), myWords: privateWords)
        if cloudMode == .never { phrasePhase = .problem("This needs Cloud Help, and it is set to Never in Settings.") }
        else if !ai.online { phrasePhase = .problem("No connection, so Cloud Help can't write sentences. Try again later.") }
        else if cloudMode == .always { await sendPhrases(r, word) } else {
            if phrasePhase == .thinking { phrasePhase = .idle } // sentences already showing stay, in case they tap Not now
            pendingPhrases = r
        }
    }
    func sendPhrases(_ r: PhraseRequest, _ word: String) async {
        pendingPhrases = nil
        if await runPhrases(r, word, route: .cloudOnly) == false { phrasePhase = .problem("Cloud Help couldn't write sentences this time. Try again in a minute.") }
    }
    /// true: sentences are showing. false: this route couldn't. nil: they left meanwhile.
    private func runPhrases(_ r: PhraseRequest, _ word: String, route: AIService.Route) async -> Bool? {
        phraseID += 1
        let id = phraseID
        phrasePhase = .thinking
        #if DEBUG
        if route != .deviceOnly { print("WBPROMPT route=\(route.rawValue) " + r.prompt.replacingOccurrences(of: "\n", with: " ⏎ ")) }
        #endif
        let result = await ai.ask(r.prompt, route: route) { id == self.phraseID }
        guard id == phraseID else { return nil }
        guard case .success(let a) = result else { return false }
        phrasePhase = .results(parsePhrasePack(a.text, word: word, hidden: r.prompt.contains("[word]")), a.source)
        return true
    }
    func stopPhrases() { phraseID += 1; phrasePhase = .idle; pendingPhrases = nil }
    func keepPhrases(_ p: PhrasePack, for word: String) {
        let said = ownWords(cueParts.last ?? ""), kind = category
        change { $0.add(word, cue: said, category: kind); $0.keep([p.short, p.polite, p.backup], for: word) }
    }
    func phrasesKept(_ p: PhrasePack, for word: String) -> Bool { [p.short, p.polite, p.backup].allSatisfy { $0.isEmpty || saved.practice[word]?.phrases.contains($0) == true } }

    // MARK: Write a message

    enum MessagePhase: Equatable { case idle, thinking, results, problem(String) }
    var messageText = ""
    private(set) var messagePhase: MessagePhase = .idle
    private(set) var messages: [MessageOption] = []
    private(set) var messageSource: Source?
    /// The exact text the send sheet shows; Send passes this same value.
    var pendingMessage: MessageRequest?
    private var messageID = 0

    var messageSafety: SafetyLevel { assessSafety(messageText).level }

    /// On this device first, where saved words may be used as they are. Cloud Help only as Settings allow, with saved words hidden.
    func writeMessage() async {
        guard messagePhase != .thinking, !messageText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return }
        if listener.state == .listening { await listener.stop() }
        if ai.deviceReady {
            let r = messageRequest(messageText, myWords: [])
            if await runMessage(r, route: .deviceOnly) != false { return }
        }
        await askCloudForMessage()
    }

    func askCloudForMessage() async {
        let r = messageRequest(messageText, myWords: privateWords)
        if cloudMode == .never {
            messagePhase = .problem(ai.deviceReady ? "This device couldn't write it this time. Try fewer or different words."
                : "This device can't write messages by itself, and Cloud Help is set to Never. You can change that in Settings.")
        } else if !ai.online {
            messagePhase = .problem("No connection, and this device couldn't write it. Your words are kept.")
        } else if cloudMode == .always { await sendMessage(r) } else {
            if messagePhase == .thinking { messagePhase = .idle } // messages already showing stay, in case they tap Not now
            pendingMessage = r
        }
    }

    func sendMessage(_ r: MessageRequest) async {
        pendingMessage = nil
        if await runMessage(r, route: .cloudOnly) == false { messagePhase = .problem("Cloud Help couldn't write it this time. Your words are kept. Try again in a minute.") }
    }

    /// true: messages are showing. false: this route couldn't. nil: they left meanwhile.
    private func runMessage(_ r: MessageRequest, route: AIService.Route) async -> Bool? {
        messageID += 1
        let id = messageID
        messagePhase = .thinking
        #if DEBUG
        if route != .deviceOnly { print("WBPROMPT route=\(route.rawValue) " + r.prompt.replacingOccurrences(of: "\n", with: " ⏎ ")) }
        #endif
        let result = await ai.ask(r.prompt, route: route) { id == self.messageID }
        guard id == messageID else { return nil }
        guard case .success(let a) = result else { return false }
        let options = parseMessages(a.text, r)
        guard !options.isEmpty else { return false }
        messages = options; messageSource = a.source; messagePhase = .results
        return true
    }

    /// Stops waiting; an answer that arrives later is dropped.
    func stopMessage() { messageID += 1; messagePhase = .idle; messages = []; pendingMessage = nil }
    func clearMessage() { stopMessage(); messageText = "" }

    func reset() {
        lookupID += 1
        text = ""; category = nil; letter = nil; syllables = nil; opened = [:]; candidates = []; source = nil; rejected = []; rescued = false; close = []
        closing = false; pendingRescue = nil; cueParts = []; ms = 0; modelVersion = ""; canAskCloud = false; phase = .describe
    }

    func backToDescribe() { phase = .describe }
}
