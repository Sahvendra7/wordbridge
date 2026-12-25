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

public func fillPrompt(_ cue: String, myWords: [String] = [], rejected: [String] = [], close: [String] = [], found: [String] = []) -> String {
    var p = promptTemplate.replacingOccurrences(of: "{cue}", with: cue)
    if !myWords.isEmpty { p += "\nWords this person often needs: \(myWords.joined(separator: ", "))." }
    if !found.isEmpty { p += "\nWords they found earlier in this conversation: \(found.joined(separator: ", ")). The new word may be about the same topic." }
    if !rejected.isEmpty { p += "\nThey already rejected: \(rejected.joined(separator: ", ")). Do not suggest these again." }
    if !close.isEmpty { p += "\nTheir word is close to \"\(close.joined(separator: "\", \""))\" but is not it: suggest other whole words with a similar meaning or sound (not parts of it)." }
    return p
}

public enum SyllableHint: String, CaseIterable, Sendable {
    case one = "1", two = "2", threePlus = "3+"
    public var label: String { self == .one ? "1 beat" : self == .two ? "2 beats" : "3+ beats" }
}

public enum LanguagePref: String, CaseIterable, Sendable {
    case en, multilingual, hi, es, ar, ja, zh
    public var label: String { ["English", "I mix languages", "Hindi / Hinglish (हिन्दी)", "Spanish (Español)", "Arabic (العربية)", "Japanese (日本語)", "Chinese (中文)"][Self.allCases.firstIndex(of: self)!] }
    /// For the voice and the microphone.
    public var tag: String { ["en-US", "en-IN", "hi-IN", "es-ES", "ar-SA", "ja-JP", "zh-CN"][Self.allCases.firstIndex(of: self)!] }
    public var english: Bool { tag.hasPrefix("en") }
    public var cueHint: String? {
        switch self {
        case .en: return nil
        case .multilingual: return "(may mix languages or code-switch; reply with everyday words in the same language)"
        case .hi: return "(prefer everyday Hindi or Hinglish words)"
        case .es: return "(prefer everyday Spanish words)"
        case .ar: return "(prefer everyday spoken Arabic words)"
        case .ja: return "(prefer everyday Japanese words with simple hiragana reading)"
        case .zh: return "(prefer everyday Mandarin Chinese words)"
        }
    }
}

public func composeCue(text: String, category: Category? = nil, firstLetter: Character? = nil, syllables: SyllableHint? = nil, language: LanguagePref? = nil) -> String {
    var parts = [text.trimmingCharacters(in: .whitespacesAndNewlines)]
    if let category { parts.append("(it's a \(category.rawValue))") }
    if let firstLetter { parts.append("(starts with \"\(firstLetter.uppercased())\")") }
    if let syllables {
        parts.append(syllables == .one ? "(has 1 syllable)" : syllables == .two ? "(has 2 syllables)" : "(has 3 or more syllables)")
    }
    if let hint = language?.cueHint { parts.append(hint) }
    return parts.filter { !$0.isEmpty }.joined(separator: " ")
}

/// The cue as the person gave it. The language note is for the model, not something they said.
public func ownWords(_ cue: String) -> String {
    LanguagePref.allCases.compactMap(\.cueHint).reduce(cue) { $0.replacingOccurrences(of: $1, with: "") }.trimmingCharacters(in: .whitespaces)
}

// MARK: Parse & Constraints (web/src/parse.ts)

/// Model text → up to 5 clean, unique, lower-case candidates, stripped of numbering, bullets, markdown, and trailing prose.
public func parseCandidates(_ text: String) -> [String] {
    var seen = Set<String>(), out: [String] = []
    for line in text.split(whereSeparator: \.isNewline) {
        let s = String(line)
            .replacingOccurrences(of: #"^\s*(?:[-*•]+|\d+[.):])\s*"#, with: "", options: .regularExpression)
            .replacingOccurrences(of: #"[*_`~]+"#, with: "", options: .regularExpression)
            .replacingOccurrences(of: #"\s+(?:—|–|-|:)\s+.+$"#, with: "", options: .regularExpression)
            .replacingOccurrences(of: #"^["'“”‘’]+|[."'“”‘’]+$"#, with: "", options: .regularExpression)
            .trimmingCharacters(in: .whitespaces).lowercased()
        if !s.isEmpty,
           s.range(of: #"^(here are|sure|certainly|possible words|suggestions|candidates)\b"#, options: .regularExpression) == nil,
           seen.insert(s).inserted {
            out.append(s)
        }
    }
    return Array(out.prefix(5))
}

public func isHit(_ cands: [String], _ accept: [String]) -> Bool {
    cands.contains { c in
        let parts = c.split(whereSeparator: { " ,/".contains($0) }).map(String.init)
        return accept.contains { a in c == a.lowercased() || parts.contains(a.lowercased()) }
    }
}

public struct VerifiedCandidate: Equatable, Sendable {
    public let word: String
    public let matchesLetter: Bool
    public let matchesSyllables: Bool
    public let syllableCount: Int
}

public struct ConstraintCheck: Equatable, Sendable {
    public let items: [VerifiedCandidate]
    public let cands: [String]
    public let letterViolations: Int
    public let syllableViolations: Int
    public let note: String
}

/// Deterministic hard-constraint verifier ("AI suggests, code enforces"):
/// Ranks matching first-letter and/or PCA syllable-beat candidates first and flags any model constraint violations.
public func verifyConstraints(_ cands: [String], firstLetter: Character? = nil, syllables: SyllableHint? = nil) -> ConstraintCheck {
    let letter = firstLetter.map { String($0).lowercased() }
    func checkSyl(_ n: Int) -> Bool {
        guard let syllables else { return true }
        switch syllables {
        case .one: return n == 1
        case .two: return n == 2
        case .threePlus: return n >= 3
        }
    }
    let scored = cands.map { w -> VerifiedCandidate in
        let counts = syllableCounts(w)
        return VerifiedCandidate(
            word: w,
            matchesLetter: firstLetter.map { matchesFirstSound(w, $0) } ?? true,
            matchesSyllables: counts.contains(where: checkSyl),
            syllableCount: counts[0]
        )
    }
    guard letter != nil || syllables != nil else {
        return ConstraintCheck(items: scored, cands: cands, letterViolations: 0, syllableViolations: 0, note: "")
    }
    let ordered = scored.sorted { a, b in
        let ra = (a.matchesLetter ? 2 : 0) + (a.matchesSyllables ? 1 : 0)
        let rb = (b.matchesLetter ? 2 : 0) + (b.matchesSyllables ? 1 : 0)
        return ra > rb
    }
    let letterViolations = letter == nil ? 0 : ordered.filter { !$0.matchesLetter }.count
    let syllableViolations = syllables == nil ? 0 : ordered.filter { !$0.matchesSyllables }.count
    var notes: [String] = []
    if let letter, letterViolations > 0 {
        let upper = letter.uppercased()
        let matched = ordered.count - letterViolations
        notes.append(matched == 0 ? "None of these start with “\(upper)” — the model suggested close matches instead." : "\(matched) of \(ordered.count) start with “\(upper)” (ranked first).")
    }
    if let syllables, syllableViolations > 0 {
        let matched = ordered.count - syllableViolations
        let label = syllables == .one ? "1 beat" : syllables == .two ? "2 beats" : "3+ beats"
        notes.append(matched == 0 ? "None match \(label) — close alternatives shown." : "\(matched) of \(ordered.count) match \(label).")
    }
    return ConstraintCheck(items: ordered, cands: ordered.map(\.word), letterViolations: letterViolations, syllableViolations: syllableViolations, note: notes.joined(separator: " "))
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

// MARK: My words (web/src/mywords.ts)

/// Everything private the person saved: My words, how they described each one, practice, and Emergency ID.
public struct Saved: Codable, Equatable, Sendable {
    public private(set) var words: [String] = []
    public private(set) var practice: [String: Practice] = [:]
    public var emergency: [String: String] = [:]
    public init() {}

    /// A line for the people the person talks with, printed on their card. Optional, so older files still open.
    public var cardNote: String?

    public mutating func add(_ w: String, cue: String = "", category: Category? = nil, day: String = localDay(Date().timeIntervalSince1970 * 1000)) {
        let word = w.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard !word.isEmpty else { return }
        if !words.contains(word) { words.append(word) }
        var p = practice[word] ?? Practice()
        if !cue.isEmpty { p.cue = cue }
        if let category { p.category = category.rawValue }
        p.savedAt = p.savedAt ?? day
        practice[word] = p
    }
    public mutating func remove(_ w: String) {
        let word = w.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        words.removeAll { $0 == word }
        practice[word] = nil
    }
    public mutating func setPhoto(_ word: String, _ photo: Data?) {
        if words.contains(word) { practice[word, default: Practice()].photo = photo }
    }
    public mutating func keep(_ phrases: [String], for word: String) {
        guard words.contains(word) else { return }
        var p = practice[word] ?? Practice()
        for t in phrases where !t.isEmpty && !p.phrases.contains(t) { p.phrases.append(t) }
        practice[word] = p
    }
    /// Adds what a backup holds. Practice done since the backup stays.
    public mutating func restore(_ entries: [Entry]) {
        for e in entries {
            if !words.contains(e.word) { words.append(e.word) }
            practice[e.word] = merged(practice[e.word], e.about)
        }
    }
    public mutating func clearWords() { words = []; practice = [:] }
    public mutating func practised(_ word: String, saidIt: Bool, hints: Int, now: Double) -> Practice {
        let p = WordbridgeCore.practised(practice[word], saidIt: saidIt, hints: hints, now: now)
        practice[word] = p
        return p
    }
}

/// One file on this device, left out of iCloud and computer backups. UserDefaults, used before, is backed up.
public struct PrivateFile {
    let url: URL, old: UserDefaults
    static let oldWords = "wordbridge.mywords"
    static let oldEmergency = ["name": "wb.emg.name", "contact": "wb.emg.contact", "allergies": "wb.emg.allergies", "meds": "wb.emg.meds"]
    public init(url: URL = URL.applicationSupportDirectory.appending(path: "private.json"), old: UserDefaults = .standard) { self.url = url; self.old = old }

    /// Throws when a file is there but can't be read, so the caller never saves over it.
    public func load() throws -> Saved {
        if FileManager.default.fileExists(atPath: url.path) { return try JSONDecoder().decode(Saved.self, from: Data(contentsOf: url)) }
        var s = Saved()
        (old.stringArray(forKey: Self.oldWords) ?? []).forEach { s.add($0) }
        for (field, key) in Self.oldEmergency { if let v = old.string(forKey: key), !v.isEmpty { s.emergency[field] = v } }
        guard s != Saved() else { return s }
        try save(s) // the old copy goes only once the new one is written
        ([Self.oldWords] + Self.oldEmergency.values).forEach(old.removeObject(forKey:))
        return s
    }
    public func save(_ s: Saved) throws {
        try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        try JSONEncoder().encode(s).write(to: url, options: .atomic)
        var u = url, values = URLResourceValues()
        values.isExcludedFromBackup = true // set every time: an atomic write makes a new file
        try u.setResourceValues(values)
    }
}

/// No-AI fallback: words starting with the chosen letter or sharing a word with the cue.
public func searchMyWords(_ words: [String], cue: String, firstLetter: Character? = nil) -> [String] {
    let cueWords = Set(cue.lowercased().split(whereSeparator: { !$0.isLetter && !$0.isNumber }).map(String.init))
    return Array(words.filter { w in
        (firstLetter.map { matchesFirstSound(w, $0) } ?? false) ||
            w.split(whereSeparator: { !$0.isLetter && !$0.isNumber }).contains { cueWords.contains(String($0)) }
    }.prefix(5))
}

/// Saved words as whole words, any case or punctuation, with an optional -s/-es plural.
/// Regex for a word or phrase as a whole word, any case or punctuation ("" if it has no letters), for NFC text.
/// Scripts written without spaces have no word boundaries, so there it matches anywhere: hiding too much is the safe side.
func wholeWord(_ word: String) -> String {
    let nfc = word.precomposedStringWithCanonicalMapping.lowercased()
    let parts = nfc.replacingOccurrences(of: #"[^\p{L}\p{M}\p{N}]+"#, with: " ", options: .regularExpression)
        .split(separator: " ").map { NSRegularExpression.escapedPattern(for: String($0)) }
    guard !parts.isEmpty else { return "" }
    func has(_ script: String) -> Bool { nfc.range(of: script, options: .regularExpression) != nil }
    // A phone number, however it is spaced and with or without its country code.
    let digits = nfc.filter { ("0"..."9").contains($0) }
    if digits.count >= 6, nfc.range(of: #"^[0-9\s\-().+]+$"#, options: .regularExpression) != nil {
        return #"(?<![\p{L}\p{M}\p{N}])(?:\+?[0-9]{1,3}[^\p{L}\p{M}\p{N}]{0,3})?"# + digits.map(String.init).joined(separator: #"[^\p{L}\p{M}\p{N}]{0,3}"#) + #"(?![\p{L}\p{M}\p{N}])"#
    }
    if has(#"[\p{Han}\p{Hiragana}\p{Katakana}\p{Thai}\p{Lao}\p{Khmer}\p{Myanmar}]"#) { return parts.joined(separator: #"[^\p{L}\p{M}\p{N}]*"#) }
    // Arabic joins "and/to/by/the" to the next word. Hindi may join the honorific "ji" to a name.
    let joined = has(#"\p{Arabic}"#) ? "[وفبكل]{0,3}(?:ال)?" : ""
    // shortcut: regular plurals only (knifes, boxes); irregular ones like "knives" are not matched.
    return #"(?<![\p{L}\p{M}\p{N}])"# + joined + parts.joined(separator: #"[^\p{L}\p{M}\p{N}]+"#) + #"(?:e?s|जी)?(?![\p{L}\p{M}\p{N}])"#
}

private func savedWordsRegex(_ mine: [String]) -> NSRegularExpression? {
    let alts = mine.sorted { $0.count > $1.count }.map(wholeWord).filter { !$0.isEmpty } // longest first: "meera sharma" before "meera"
    return alts.isEmpty ? nil : try? NSRegularExpression(pattern: alts.joined(separator: "|"), options: [.caseInsensitive])
}

/// Drops anything that is or contains a saved word: on-device guesses can echo My words, and those must not reach the cloud.
public func withoutMyWords(_ items: [String], _ mine: [String]) -> [String] {
    guard let re = savedWordsRegex(mine) else { return items }
    return items.filter { item in
        let nfc = item.precomposedStringWithCanonicalMapping
        return re.firstMatch(in: nfc, range: NSRange(nfc.startIndex..., in: nfc)) == nil
    }
}

/// Replaces saved words in text bound for the cloud with "…".
public func redactMyWords(_ text: String, _ mine: [String]) -> String {
    guard let re = savedWordsRegex(mine) else { return text }
    let nfc = text.precomposedStringWithCanonicalMapping // "é" can be one character or two
    return re.stringByReplacingMatches(in: nfc, range: NSRange(nfc.startIndex..., in: nfc), withTemplate: "…")
}

// MARK: Prompts per route (the privacy rule lives here so it is tested)

/// The first guess. Only a device-only plan may carry My words or the words found earlier; a cloud-capable (hybrid) prompt has saved words
/// redacted from the description and dropped from the rejected list.
public func guessPrompt(_ cue: String, plan: GuessPlan, myWords: [String], rejected: [String], close: [String] = [], found: [String] = []) -> String {
    switch plan {
    case .deviceOnly(let include): return fillPrompt(cue, myWords: include ? myWords : [], rejected: rejected, close: close, found: found)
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

// MARK: Write a message (web/src/message.ts)

/// Must equal shared/message-prompt.txt (pinned by a test).
let messageTemplate = """
A person with aphasia wants to send a message. They know what they mean but can only write a few words:
"{words}"
Turn these words into a real message, in three ways.
Write full, correct sentences. Add the small words and the grammar that are missing, and put the words in a natural order. Never just repeat their list of words.
Do not add anything they did not say: no new names, times, numbers, reasons, feelings or medical details. If you are not sure how two things are connected, say them in separate sentences.
Use plain everyday words and at most two short sentences. Write in the same language and script they used. Never tell anyone to take a medicine.
Square brackets like [word1] hide a private word. It can be a person, a place or a thing: work out which from the other words. Copy it exactly, brackets included.
Example words: "sister cake bring sunday"
Example answer: "Can you bring the cake on Sunday, sister?"
Reply in this exact plain-text format, with nothing else:
SHORT: <the shortest clear message>
FRIENDLY: <for family or a friend>
POLITE: <for a doctor, an office or someone they do not know>
"""

/// `names` stays on this device: the prompt has [word1], [word2]… in their place.
public struct MessageRequest: Equatable, Sendable { public let prompt: String, words: String, said: String, names: [String] }
public struct MessageOption: Equatable, Sendable { public let label: String, text: String, addedNumber: Bool }

/// Pass no saved words for a device-only request.
public func messageRequest(_ text: String, myWords: [String]) -> MessageRequest {
    let clean = text.split(whereSeparator: \.isWhitespace).joined(separator: " ").precomposedStringWithCanonicalMapping
    var names: [String] = [], said = clean
    if let re = savedWordsRegex(myWords) {
        let found = re.matches(in: clean, range: NSRange(clean.startIndex..., in: clean)).compactMap { Range($0.range, in: clean) }
        let numbers = found.map { range -> Int in
            let name = String(clean[range])
            if let i = names.firstIndex(where: { $0.lowercased() == name.lowercased() }) { return i + 1 }
            names.append(name)
            return names.count
        }
        for (range, n) in zip(found, numbers).reversed() { said.replaceSubrange(range, with: "[word\(n)]") }
    }
    // With nothing hidden, the line about brackets only makes a small on-device model invent some.
    let ask = names.isEmpty ? messageTemplate.replacingOccurrences(of: "Square brackets.*\n", with: "", options: .regularExpression) : messageTemplate
    return MessageRequest(prompt: ask.replacingOccurrences(of: "{words}", with: said), words: clean, said: said, names: names)
}

private func letters(_ t: String) -> String { t.lowercased().replacingOccurrences(of: #"[^\p{L}\p{M}\p{N}]+"#, with: "", options: .regularExpression) }
private func numbers(_ t: String) -> Set<String> { Set(t.split { !$0.isNumber }.map(String.init)) }

/// Up to three messages. One that lost a hidden name, or made one up, would say the wrong thing, so it is dropped. So is one that only repeats their words.
public func parseMessages(_ text: String, _ r: MessageRequest) -> [MessageOption] {
    let lines = text.split(whereSeparator: \.isNewline).map {
        $0.replacingOccurrences(of: #"^[\s\-*•#]+"#, with: "", options: .regularExpression).replacingOccurrences(of: "*", with: "")
    }
    var out: [MessageOption] = []
    for label in ["Short", "Friendly", "Polite"] {
        guard let line = lines.first(where: { $0.lowercased().hasPrefix(label.lowercased() + ":") }) else { continue }
        var got = line.dropFirst(label.count + 1).trimmingCharacters(in: .whitespaces.union(CharacterSet(charactersIn: "\"“”")))
        guard !got.isEmpty, r.names.indices.allSatisfy({ got.range(of: "[word\($0 + 1)]", options: .caseInsensitive) != nil }) else { continue }
        for (i, name) in r.names.enumerated() { got = got.replacingOccurrences(of: "[word\(i + 1)]", with: name, options: .caseInsensitive) }
        got = got.prefix(1).uppercased() + got.dropFirst()
        guard !got.contains("[") || r.words.contains("["), !out.contains(where: { $0.text == got }) else { continue }
        out.append(MessageOption(label: label, text: got, addedNumber: !numbers(got).isSubset(of: numbers(r.words))))
    }
    return out.filter { letters($0.text) != letters(r.words) }
}

// MARK: Conversation Phrase Builder (web/src/phrases.ts)

/// Stands in for a private word: the cloud writes around this blank and this device puts the word back.
private let blank = "[word]"

public struct PhraseRequest: Equatable, Sendable {
    public let prompt: String, word: String, context: String, hidden: Bool
}

public func phraseBuilderRequest(word: String, context: String, myWords: [String]) -> PhraseRequest {
    let cleanWord = word.trimmingCharacters(in: .whitespacesAndNewlines)
    let cleanCtx = context.trimmingCharacters(in: .whitespacesAndNewlines)
    let safeWord = redactMyWords(cleanWord, myWords) == cleanWord ? cleanWord : blank
    let safeCtx = redactMyWords(cleanCtx, myWords)
    var lines = [
        "A person with word-finding difficulty just found the word they needed: \"\(safeWord)\".",
    ]
    if !safeCtx.isEmpty { lines.append("Context from what they described: \"\(safeCtx)\".") }
    if safeWord == blank { lines.append("The word itself is private. Write \(blank) exactly where it belongs in each sentence.") }
    lines += [
        "Use only what they said above. Do not invent events, people, symptoms, or medical details: they will say these sentences as their own. Never tell anyone to take a medicine.",
        "Help them use this word naturally in conversation. Reply in this exact plain-text format (no markdown, no extra commentary):",
        "SHORT: <one very short, clear sentence using the word>",
        "POLITE: <one polite everyday sentence using the word>",
        "DETAILED: <one slightly more detailed sentence using the word>",
        "BACKUP: <one simple plain-language way to express the same idea if they forget the word again>",
        "FOLLOWUPS: <2 or 3 likely follow-up words the listener might ask about, separated by commas>",
    ]
    return PhraseRequest(prompt: lines.joined(separator: "\n"), word: safeWord, context: safeCtx, hidden: safeWord != cleanWord || safeCtx != cleanCtx)
}

public struct PhrasePack: Equatable, Sendable {
    public let short: String, polite: String, detailed: String, backup: String, followUps: [String]
}

/// Puts `word` back wherever the cloud left "[word]". With `hidden`, a sentence that lost the blank would not say
/// the person's word, so a local template replaces it.
public func parsePhrasePack(_ text: String, word: String = "", hidden: Bool = false) -> PhrasePack {
    let lines = text.split(whereSeparator: \.isNewline).map {
        String($0)
            .replacingOccurrences(of: #"^\s*(?:[-*•]+|\d+[.):])\s*"#, with: "", options: .regularExpression)
            .replacingOccurrences(of: #"[*_`]+"#, with: "", options: .regularExpression)
            .trimmingCharacters(in: .whitespaces)
    }.filter { !$0.isEmpty }
    func get(_ prefix: String) -> String {
        guard let line = lines.first(where: { $0.range(of: #"^\#(prefix)\s*:"#, options: [.regularExpression, .caseInsensitive]) != nil }) else { return "" }
        return line.replacingOccurrences(of: #"^\#(prefix)\s*:\s*"#, with: "", options: [.regularExpression, .caseInsensitive])
            .replacingOccurrences(of: #"^["'“”]+|["'“”]+$"#, with: "", options: .regularExpression)
            .trimmingCharacters(in: .whitespaces)
    }
    func fill(_ t: String) -> String { word.isEmpty ? t : t.replacingOccurrences(of: blank, with: word, options: .caseInsensitive) }
    func sentence(_ prefix: String, _ fallback: String) -> String {
        let t = get(prefix)
        if !t.isEmpty, !hidden || t.range(of: blank, options: .caseInsensitive) != nil { return fill(t) }
        return word.isEmpty ? "" : fallback
    }
    let backup = fill(get("BACKUP"))
    var seen = Set<String>(), followUps: [String] = []
    for raw in fill(get("FOLLOWUPS")).split(whereSeparator: { ",;•|".contains($0) }) {
        let item = raw.trimmingCharacters(in: .whitespaces).lowercased()
        if !item.isEmpty, seen.insert(item).inserted { followUps.append(item) }
    }
    return PhrasePack(short: sentence("SHORT", "I mean \(word)."),
                      polite: sentence("POLITE", "Could you please help me with \(word)?"),
                      detailed: sentence("DETAILED", "I was trying to say “\(word)” earlier."),
                      backup: backup.isEmpty && !word.isEmpty ? "The word I want is \(word)." : backup,
                      followUps: Array(followUps.prefix(3)))
}

// MARK: Speech

/// True when every peak in the last `windowSeconds` is 0 (the physical iPad's blocked mic).
public func isSilent(peaks: [Float], windowSeconds: Double = 2, bufferSeconds: Double) -> Bool {
    let n = Int((windowSeconds / bufferSeconds).rounded(.up))
    return peaks.count >= n && peaks.suffix(n).allSatisfy { $0 == 0 }
}
