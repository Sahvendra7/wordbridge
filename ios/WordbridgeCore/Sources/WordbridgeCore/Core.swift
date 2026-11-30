import Foundation

// MARK: Prompt (web/src/prompt.ts)

/// The measured v1 template; must equal shared/prompt.txt (pinned by a test).
public let promptTemplate = """
A person with aphasia is trying to say a word they can't find. They described it like this:
"{cue}"
List the 5 most likely words or short phrases they mean, most likely first, one per line.
Rules: everyday words only; no numbering, no explanations; do not answer with a word that is just one of the words they already said.
"""

public enum Category: String, CaseIterable, Sendable { case thing, person, place, food, action, feeling, medicine }

public func fillPrompt(_ cue: String, myWords: [String] = [], rejected: [String] = [], close: [String] = []) -> String {
    var p = promptTemplate.replacingOccurrences(of: "{cue}", with: cue)
    if !myWords.isEmpty { p += "\nWords this person often needs: \(myWords.joined(separator: ", "))." }
    if !rejected.isEmpty { p += "\nThey already rejected: \(rejected.joined(separator: ", ")). Do not suggest these again." }
    if !close.isEmpty { p += "\nTheir word is close to \"\(close.joined(separator: "\", \""))\" but is not it: suggest other whole words with a similar meaning or sound (not parts of it)." }
    return p
}

public func composeCue(text: String, category: Category? = nil, firstLetter: Character? = nil) -> String {
    var parts = [text.trimmingCharacters(in: .whitespacesAndNewlines)]
    if let category { parts.append("(it's a \(category.rawValue))") }
    if let firstLetter { parts.append("(starts with \"\(firstLetter.uppercased())\")") }
    return parts.filter { !$0.isEmpty }.joined(separator: " ")
}

// MARK: Parse (web/src/parse.ts)

/// Model text → up to 5 clean, unique, lower-case candidates.
public func parseCandidates(_ text: String) -> [String] {
    var seen = Set<String>(), out: [String] = []
    for line in text.split(whereSeparator: \.isNewline) {
        let s = String(line)
            .replacingOccurrences(of: #"^\s*(\d+[.)]|[-*•])\s*"#, with: "", options: .regularExpression)
            .replacingOccurrences(of: #"^["']+|[."']+$"#, with: "", options: .regularExpression)
            .trimmingCharacters(in: .whitespaces).lowercased()
        if !s.isEmpty, seen.insert(s).inserted { out.append(s) }
    }
    return Array(out.prefix(5))
}

public func isHit(_ cands: [String], _ accept: [String]) -> Bool {
    cands.contains { c in
        let parts = c.split(whereSeparator: { " ,/".contains($0) }).map(String.init)
        return accept.contains { a in c == a.lowercased() || parts.contains(a.lowercased()) }
    }
}

// MARK: Route (web/src/route.ts)

public enum GuessPlan: Equatable, Sendable {
    /// Apple Foundation Models only. The only plan whose prompt may hold My words.
    case deviceOnly(includeMyWords: Bool)
    /// Firebase hybrid: on-device first, the SDK falls back to Gemini. Needs consent; never holds My words.
    case hybrid
    /// No local model and no consent (or offline): nothing leaves the device.
    case localUnavailable
}

/// A hybrid session can reach the cloud by itself, so a prompt holding My words is device-only,
/// and without consent nothing is cloud-capable.
public func guessPlan(consent: Bool, online: Bool, modelReady: Bool, hasMyWords: Bool) -> GuessPlan {
    if modelReady { return hasMyWords ? .deviceOnly(includeMyWords: true) : (consent ? .hybrid : .deviceOnly(includeMyWords: false)) }
    return consent && online ? .hybrid : .localUnavailable
}

/// Cloud Help: never; ask each time, showing what would be sent; or always (no per-request question).
public enum CloudMode: String, CaseIterable, Sendable {
    case ask, always, never
    /// "ask" by default. An earlier "Cloud Help on" (the old Bool setting) becomes "always", so nothing changes for that person.
    public static func stored(_ raw: String?, oldConsent: Bool) -> CloudMode {
        raw.flatMap(CloudMode.init(rawValue:)) ?? (oldConsent ? .always : .ask)
    }
}

public enum AfterNotIt: Equatable, Sendable { case escalate, confirm, describeAgain, offline }

/// One cloud rescue per word. "ask" shows the exact request first; a mode change mid-lookup still works for this word.
public func nextAfterNotIt(rescued: Bool, mode: CloudMode, online: Bool) -> AfterNotIt {
    if rescued || mode == .never { return .describeAgain }
    guard online else { return .offline }
    return mode == .always ? .escalate : .confirm
}

/// Benchmark runs that can reach the cloud are allowed unless Cloud Help is "Never": buttons and launch hooks alike.
public func benchmarkAllowed(cloudCapable: Bool, mode: CloudMode) -> Bool { !cloudCapable || mode != .never }

/// Each Find adds its description to what a rescue sends; the same words twice in a row are kept once.
public func addingCue(_ cue: String, to parts: [String]) -> [String] { parts.last == cue ? parts : parts + [cue] }

public enum Source: String, Sendable { case onDevice = "On this device", cloud = "Cloud", myWords = "From My words" }

/// Firebase reports the model that answered in `rawResponse.modelVersion`.
public let appleModelVersion = "apple-foundation-models-system-language-model"
public func source(modelVersion: String) -> Source { modelVersion == appleModelVersion ? .onDevice : .cloud }

// MARK: Safety (web/src/safety.ts)

public let medicineWords = ["pill", "tablet", "medicine", "dose", "syrup", "injection", "capsule", "cream", "drops", "inhaler"]

// shortcut: a keyword list, not a classifier; upgrade if testing shows false positives or misses.
public func isMedicineCue(_ cue: String, category: Category? = nil) -> Bool {
    if category == .medicine { return true }
    let text = cue.lowercased().replacingOccurrences(of: #"\bice cream\b"#, with: "", options: .regularExpression)
    return medicineWords.contains { text.range(of: #"\b\#($0)s?\b"#, options: .regularExpression) != nil }
}

// MARK: My words (web/src/mywords.ts)

/// The person's own words, kept on this device only. Never sent to the cloud.
public struct MyWords {
    static let key = "wordbridge.mywords"
    let defaults: UserDefaults
    public init(defaults: UserDefaults = .standard) { self.defaults = defaults }
    public func list() -> [String] { defaults.stringArray(forKey: Self.key) ?? [] }
    public func add(_ w: String) {
        let word = w.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard !word.isEmpty, !list().contains(word) else { return }
        defaults.set(list() + [word], forKey: Self.key)
    }
    public func remove(_ w: String) { defaults.set(list().filter { $0 != w }, forKey: Self.key) }
    public func clear() { defaults.removeObject(forKey: Self.key) }
}

/// No-AI fallback: words starting with the chosen letter or sharing a word with the cue.
public func searchMyWords(_ words: [String], cue: String, firstLetter: Character? = nil) -> [String] {
    let cueWords = Set(cue.lowercased().split(whereSeparator: { !$0.isLetter && !$0.isNumber }).map(String.init))
    let letter = firstLetter.map { String($0).lowercased() }
    return Array(words.filter { w in
        (letter.map { w.hasPrefix($0) } ?? false) ||
            w.split(whereSeparator: { !$0.isLetter && !$0.isNumber }).contains { cueWords.contains(String($0)) }
    }.prefix(5))
}

/// Saved words as whole words, any case or punctuation, with an optional -s/-es plural.
private func savedWordsRegex(_ mine: [String]) -> NSRegularExpression? {
    let alts = mine.map { w in
        w.lowercased().split(whereSeparator: { !$0.isLetter && !$0.isNumber })
            .map { NSRegularExpression.escapedPattern(for: String($0)) }.joined(separator: #"[^\p{L}\p{N}]+"#)
    }.filter { !$0.isEmpty }.sorted { $0.count > $1.count } // longest first: "meera sharma" before "meera"
    guard !alts.isEmpty else { return nil }
    // shortcut: regular plurals only (knifes, boxes); irregular ones like "knives" are not matched.
    return try? NSRegularExpression(pattern: #"(?<![\p{L}\p{N}])(?:\#(alts.joined(separator: "|")))(?:e?s)?(?![\p{L}\p{N}])"#,
                                    options: [.caseInsensitive])
}

/// Drops anything that is or contains a saved word: on-device guesses can echo My words, and those must not reach the cloud.
public func withoutMyWords(_ items: [String], _ mine: [String]) -> [String] {
    guard let re = savedWordsRegex(mine) else { return items }
    return items.filter { re.firstMatch(in: $0, range: NSRange($0.startIndex..., in: $0)) == nil }
}

/// Replaces saved words in text bound for the cloud with "…".
public func redactMyWords(_ text: String, _ mine: [String]) -> String {
    guard let re = savedWordsRegex(mine) else { return text }
    return re.stringByReplacingMatches(in: text, range: NSRange(text.startIndex..., in: text), withTemplate: "…")
}

// MARK: Prompts per route (the privacy rule lives here so it is tested)

/// The first guess. Only a device-only plan may carry My words; a cloud-capable (hybrid) prompt has saved words
/// redacted from the description and dropped from the rejected list.
public func guessPrompt(_ cue: String, plan: GuessPlan, myWords: [String], rejected: [String], close: [String] = []) -> String {
    switch plan {
    case .deviceOnly(let include): return fillPrompt(cue, myWords: include ? myWords : [], rejected: rejected, close: close)
    case .hybrid, .localUnavailable:
        return fillPrompt(redactMyWords(cue, myWords), rejected: withoutMyWords(rejected, myWords), close: withoutMyWords(close, myWords))
    }
}

/// "Not it" escalation to the cloud: every description from this lookup, with My words removed everywhere.
public func escalationPrompt(parts: [String], myWords: [String], rejected: [String]) -> String {
    rescueRequest(parts: parts, myWords: myWords, rejected: rejected).prompt
}

/// The one cloud rescue for a word. The send sheet shows `said`, `turnedDown` and `close`; Send passes this same `prompt`.
public struct RescueRequest: Equatable, Identifiable, Sendable {
    public let prompt: String, said: String, turnedDown: [String], close: [String]
    /// True when a saved word was taken out of what is sent.
    public let hidden: Bool
    public var id: String { prompt }
}

public func rescueRequest(parts: [String], myWords: [String], rejected: [String], close: [String] = []) -> RescueRequest {
    let raw = parts.joined(separator: " … ")
    let said = redactMyWords(raw, myWords)
    let turnedDown = withoutMyWords(rejected, myWords), nearBy = withoutMyWords(close, myWords)
    return RescueRequest(prompt: fillPrompt(said, rejected: turnedDown, close: nearBy), said: said, turnedDown: turnedDown, close: nearBy,
                         hidden: said != raw || turnedDown.count != rejected.count || nearBy.count != close.count)
}

// MARK: Speech

/// True when every peak in the last `windowSeconds` is 0 (the physical iPad's blocked mic).
public func isSilent(peaks: [Float], windowSeconds: Double = 2, bufferSeconds: Double) -> Bool {
    let n = Int((windowSeconds / bufferSeconds).rounded(.up))
    return peaks.count >= n && peaks.suffix(n).allSatisfy { $0 == 0 }
}
