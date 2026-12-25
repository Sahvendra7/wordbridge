import CommonCrypto
import CryptoKit
import Foundation

// The tools that need no AI and no connection. The same rules as web/src and the Android app's Tools.kt:
// all three are checked against shared/tool-vectors.json.

private struct Tools: Decodable {
    struct Answer: Decodable { let label, spoken: String }
    struct Simplify: Decodable { let facts: [[String]]; let sentences, clauses, fillers: String }
    let painLevels: [PainLevel], bodyAreas: [BodyArea], answers: [Answer], waysToHelp: [WayToHelp], whenStuck: [String]
    let emergencyCommonWords: Set<String>, letterSounds: [String: [String]], soundLabels: [String: String], simplify: Simplify
}
private let tools: Tools = shared("tools")

private func matches(_ t: String, _ pattern: String) -> Bool { t.range(of: pattern, options: .regularExpression) != nil }
private func replacing(_ t: String, _ pattern: String, _ with: String) -> String { t.replacingOccurrences(of: pattern, with: with, options: [.regularExpression, .caseInsensitive]) }
private func wordsIn(_ t: String) -> [String] { t.split(whereSeparator: \.isWhitespace).map(String.init) }

// MARK: Beats and first sounds (web/src/phonetics.ts, cueing.ts). English only: other scripts get the first letter.

private struct Sounds: Decodable { let syllables: [String: [Int]], firstPhoneme: [String: [String]] }
private let sounds: Sounds = shared("phoneticsData")

/// How many beats a word or phrase can have. A few words have two answers. Never empty.
public func syllableCounts(_ phrase: String) -> [Int] {
    wordsIn(replacing(phrase.lowercased(), #"[^a-z\s]"#, " ")).map { w -> [Int] in
        if let known = sounds.syllables[w] { return known }
        if w.count <= 3 { return [1] }
        let core = replacing(replacing(w, "(?:[^laeiouy]es|ed|[^laeiouy]e)$", ""), "^y", "")
        let vowels = try! NSRegularExpression(pattern: "[aeiouy]{1,2}")
        return [max(1, vowels.numberOfMatches(in: core, range: NSRange(core.startIndex..., in: core)))]
    }.reduce([0]) { totals, counts in Set(totals.flatMap { t in counts.map { t + $0 } }).sorted() }
}

private func firstPhonemes(_ word: String) -> [String] {
    let w = word.lowercased().filter { ("a"..."z").contains($0) }
    if w.isEmpty { return [] }
    if let known = sounds.firstPhoneme[w] { return known }
    switch w.prefix(2) {
    case "ph": return ["F"]
    case "kn", "gn", "pn": return ["N"]
    case "wr": return ["R"]
    case "ps": return ["S"]
    case "ch": return ["CH"]
    case "sh": return ["SH"]
    case "th": return ["TH", "DH"]
    default: return tools.letterSounds[String(w.prefix(1))] ?? []
    }
}

/// True for the letter or its sound: "f" fits phone, "n" fits knife.
public func matchesFirstSound(_ word: String, _ letter: Character) -> Bool {
    let l = letter.lowercased(), clean = word.trimmingCharacters(in: .whitespacesAndNewlines)
    if clean.lowercased().hasPrefix(l) { return true }
    guard let wanted = tools.letterSounds[l], let first = wordsIn(clean).first else { return false }
    return firstPhonemes(first).contains(where: wanted.contains)
}

private func beats(_ word: String) -> String {
    guard matches(word, #"^[\p{Latin}\p{M}\s'’-]+$"#) else { return "" }
    let n = max(1, syllableCounts(word)[0])
    return "\(n) beat\(n == 1 ? "" : "s")"
}

/// "1 beat, starts with N (kn-)"
public func firstHint(_ word: String) -> String {
    let w = word.trimmingCharacters(in: .whitespacesAndNewlines), n = beats(w)
    let label = tools.soundLabels[String(w.lowercased().prefix(2))] ?? w.first?.uppercased() ?? "?"
    return (n.isEmpty ? "Starts" : "\(n), starts") + " with \(label)"
}

/// "ke _ _ _ _": the start of each word, and a line for each letter that is missing.
public func lettersHint(_ word: String) -> String {
    wordsIn(word).map { part in
        let show = part.count >= 6 ? 2 : 1
        return part.prefix(show) + String(repeating: " _", count: min(max(part.count - show, 0), 8))
    }.joined(separator: "   ")
}

/// A sound a voice can say by itself ("kuh"), or "" when the spelling leaves more than one: a wrong first sound is worse than none.
private func firstSound(_ word: String) -> String {
    let w = word.lowercased(), all = firstPhonemes(w)
    let p = w.hasPrefix("ch") && all.first == "CH" ? ""
        : all.count == 1 ? all[0]
        : matches(w, "^c[aoulr]") ? "K"
        : matches(w, "^s(?!u)") ? "S"
        : w.hasPrefix("th") ? "TH"
        : matches(w, "^t(?!s)") ? "T"
        : w.hasPrefix("wh") ? "W" : ""
    guard let c = p.first, !"AEIOU".contains(c) else { return "" }
    return (["HH": "h", "JH": "j"][p] ?? p.lowercased()) + "uh"
}

/// The cue to hear: beats and "nuh" for knife, or "the letter I" for ice. In other languages, the first letter as it is written.
public func spokenCue(_ word: String, english: Bool) -> String {
    let clean = word.trimmingCharacters(in: .whitespacesAndNewlines), letter = String(clean.prefix(1))
    guard english, let c = clean.lowercased().unicodeScalars.first, ("a"..."z").contains(c), let first = wordsIn(clean).first else { return letter }
    let sound = firstSound(first)
    return "\(beats(clean)). It starts with \(sound.isEmpty ? "the letter \(letter.uppercased())" : sound)."
}

/// Saved words that fit what is being typed: the word itself is started, or it shares a word with the text.
public func liveMatches(_ saved: [String], _ draft: String) -> [String] {
    func parts(_ t: String) -> [String] { t.lowercased().split { !$0.isLetter && !$0.isNumber }.map(String.init) }
    guard let last = parts(draft).last, last.count >= 2 else { return [] }
    var out: [String] = []
    for w in saved.filter({ parts($0).contains { $0.hasPrefix(last) } }) + searchMyWords(saved, cue: draft) where !out.contains(w) { out.append(w) }
    return Array(out.prefix(3))
}

private let hintNotes = #"\s*\((?:it's a|starts with|has \d|prefer|may mix)[^)]*\)"#
private let common: Set = ["that", "this", "thing", "things", "something", "with", "when", "what", "where", "your", "they", "have", "used", "like", "from", "into", "some", "person", "place"]
/// The saved words worth telling the on-device model about: at most 3 that share a word with what was said, or with how the
/// person described them before, start with the chosen sound, or are the kind of name asked for. Given the whole list, a small model just repeats it.
public func relatedWords(_ saved: [String], cue: String, about: [String: Practice], firstLetter: Character? = nil, category: String? = nil) -> [String] {
    func keys(_ t: String) -> [String] {
        replacing(t, hintNotes, "").lowercased().split { !$0.isLetter && !$0.isNumber }.map(String.init).filter { $0.utf16.count >= 4 && !common.contains($0) }
    }
    let said = Set(keys(cue))
    let before = saved.filter { !said.isDisjoint(with: keys(about[$0]?.cue ?? "")) }
    let names = category == "person" || category == "place" ? saved.filter { about[$0]?.category == category } : []
    var out: [String] = []
    for w in searchMyWords(saved, cue: replacing(cue, hintNotes, ""), firstLetter: firstLetter) + before + names where !out.contains(w) { out.append(w) }
    return Array(out.prefix(3))
}

// MARK: Practise my words (web/src/practice.ts). No AI, nothing sent.

private let day = 86_400_000.0, daysKept = 12

/// What is kept about a saved word. Times are in milliseconds, as in the web and Android apps, so a backup opens in all three.
/// `cue`: how the person described it. `known`: times in a row said with no hint. `due`, `gap` and `ease` space the practice.
public struct Practice: Codable, Equatable, Sendable {
    public var cue = "", known = 0, last = 0.0
    public var due: Double?, gap = 3.0, ease = 2.5, alone = 0, helped = 0, missed = 0
    /// The last days it was practised, oldest first.
    public var days: [String] = []
    public var phrases: [String] = [], category: String?, savedAt: String?
    /// The person's own small picture. Never sent.
    public var photo: Data?
    public init(cue: String = "", known: Int = 0, last: Double = 0) { self.cue = cue; self.known = known; self.last = last }

    /// Files saved by earlier versions have only some of these, and times in seconds.
    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        func get<T: Decodable>(_ k: CodingKeys, _ missing: T) throws -> T { try c.decodeIfPresent(T.self, forKey: k) ?? missing }
        cue = try get(.cue, ""); known = try get(.known, 0); last = try get(.last, 0)
        if last > 0, last < 100_000_000_000 { last *= 1000 }
        due = try c.decodeIfPresent(Double.self, forKey: .due); gap = try get(.gap, 3); ease = try get(.ease, 2.5)
        alone = try get(.alone, 0); helped = try get(.helped, 0); missed = try get(.missed, 0)
        days = try get(.days, []); phrases = try get(.phrases, [])
        category = try c.decodeIfPresent(String.self, forKey: .category); savedAt = try c.decodeIfPresent(String.self, forKey: .savedAt)
        photo = try c.decodeIfPresent(Data.self, forKey: .photo)
    }
}

/// Five a session: overdue words first, then new ones, then the ones due soonest.
public func practiceOrder(_ words: [String], _ progress: [String: Practice], now: Double) -> [String] {
    func due(_ w: String) -> Double { progress[w].flatMap { $0.last > 0 ? $0.due ?? $0.last : nil } ?? now }
    return Array(words.enumerated().sorted { (due($0.element), $0.offset) < (due($1.element), $1.offset) }.map(\.element).prefix(5))
}

/// Their own description with the word hidden, then beats and first sound, then half of it. With no description and no photo, the first hint is the clue.
public func practiceCard(_ word: String, cue: String = "", photo: Bool = false) -> (clue: String, hints: [String]) {
    let plain = replacing(cue, hintNotes, "")
    let clue = redactMyWords(plain.trimmingCharacters(in: .whitespacesAndNewlines), [word])
    let half = word.count / 2
    let hints = [firstHint(word)] + (half > 1 ? ["\(word.prefix(half))…"] : [])
    if clue.contains(where: { $0.isLetter || $0.isNumber }) { return (clue, hints) }
    return photo ? ("", hints) : (hints[0], Array(hints.dropFirst()))
}

public func localDay(_ ms: Double) -> String {
    let d = Calendar(identifier: .gregorian).dateComponents([.year, .month, .day], from: Date(timeIntervalSince1970: ms / 1000))
    return String(format: "%04d-%02d-%02d", d.year!, d.month!, d.day!)
}

/// SM-2 spacing. Said with no hint: it comes back after 1 day, then 3, then longer each time. Said with a hint: tomorrow.
/// Not said: straight away. A word practised again before it was due keeps its place, so repeating doesn't push it out of reach.
public func practised(_ before: Practice?, saidIt: Bool, hints: Int, now: Double) -> Practice {
    var p = before ?? Practice()
    let alone = saidIt && hints == 0, short = alone ? 0.0 : saidIt ? 2.0 : 4.0
    if !(alone && p.known > 0 && now < (p.due ?? 0)) {
        p.ease = max(1.3, p.ease + 0.1 - short * (0.08 + short * 0.02))
        p.gap = alone ? (p.known == 0 ? 1 : p.known == 1 ? 3 : min(180, (p.gap * p.ease).rounded())) : saidIt ? 1 : 0
        p.known = alone ? p.known + 1 : 0
        p.due = now + p.gap * day
    }
    p.last = now
    if alone { p.alone += 1 } else if saidIt { p.helped += 1 } else { p.missed += 1 }
    let today = localDay(now)
    if !p.days.contains(today) { p.days = (p.days + [today]).suffix(daysKept) }
    return p
}

public struct SummaryRow: Equatable, Sendable, Decodable { public let word: String, alone: Int, helped: Int, missed: Int, last: String }

/// For a speech therapist: counts per word and the recent days. Only words that were practised since counting began.
public func practiceSummary(_ words: [String], _ progress: [String: Practice]) -> (rows: [SummaryRow], days: [String]) {
    let seen = words.compactMap { w in progress[w].flatMap { p in p.days.last.map { (w, p, $0) } } }
    return (seen.map { SummaryRow(word: $0.0, alone: $0.1.alone, helped: $0.1.helped, missed: $0.1.missed, last: $0.2) }.sorted { $0.last == $1.last ? $0.word < $1.word : $0.last > $1.last },
            Array(Set(seen.flatMap(\.1.days)).sorted(by: >).prefix(daysKept)))
}

public func summaryText(_ rows: [SummaryRow], _ days: [String]) -> String {
    (["My word practice", ""] + rows.map { "\($0.word): said alone \($0.alone), with a hint \($0.helped), not yet \($0.missed). Last practised \($0.last)." }
        + ["", "Practice days: \(days.joined(separator: ", "))", "I marked each word myself. This is a record of practice at home, not a test or a diagnosis."]).joined(separator: "\n")
}

/// Words, how the person describes them and their sentences, to share or print (web/src/card.ts).
public func cardText(_ words: [String], _ saved: [String: Practice], note: String, day: String) -> String {
    let note = note.trimmingCharacters(in: .whitespacesAndNewlines)
    var out = ["My communication card (\(day))", "Made on my own device with Wordbridge.", ""]
    if !note.isEmpty { out += ["How to help me: \(note)", ""] }
    for w in words {
        let p = saved[w] ?? Practice()
        out.append(p.category.map { "\(w) (\($0))" } ?? w)
        if !p.cue.isEmpty { out.append("  It means: \(p.cue)") }
        out += p.phrases.map { "  Say: \($0)" }
    }
    return out.joined(separator: "\n")
}

// MARK: Pictures (web/src/board.ts)

public struct Tile: Decodable, Identifiable, Hashable, Sendable { public let id, icon, label, spoken: String; public let cue: String?, urgent: Bool? }
public struct Pack: Decodable, Identifiable, Sendable { public let id, icon, label: String; public let tiles: [Tile] }
public let boardPacks: [Pack] = shared("board")

public struct PainLevel: Decodable, Identifiable, Equatable, Sendable { public let id, icon, scale, label, phrase: String }
/// `at`: where the mark goes on a small figure of a person, 24 wide.
public struct BodyArea: Decodable, Identifiable, Equatable, Sendable { public let id, label, spoken: String; public let at: [Double] }
public let painLevels = tools.painLevels, bodyAreas = tools.bodyAreas

public func painSentence(_ level: PainLevel, _ area: BodyArea?) -> String {
    level.id == "none" ? "I have no pain right now." : area.map { "I have \(level.phrase) in my \($0.spoken)." } ?? "I have \(level.phrase) right now."
}

// MARK: Talk with me (web/src/emergency.ts, simplify.ts)

public struct WayToHelp: Decodable, Sendable { public let title, detail: String }
public let quickAnswers = tools.answers.map { (label: $0.label, spoken: $0.spoken) }
public let waysToHelp = tools.waysToHelp, whenStuck = tools.whenStuck

/// A code or PIN in groups of three, so nobody has to repeat it from memory. Anything else stays as it is.
public func spacedNumber(_ text: String) -> String {
    let t = wordsIn(text).joined(separator: " ")
    guard matches(t, "^[0-9]{4,12}$") else { return t }
    let digits = t.map(String.init)
    return stride(from: 0, to: digits.count, by: 3).map { digits[$0..<min($0 + 3, digits.count)].joined(separator: " ") }.joined(separator: "  ·  ")
}
/// One digit at a time.
public func spokenNumber(_ text: String) -> String {
    let t = text.trimmingCharacters(in: .whitespacesAndNewlines)
    return matches(t, #"^[0-9\s\-+()]+$"#) ? t.filter { ("0"..."9").contains($0) }.map(String.init).joined(separator: ", ") : t
}

public struct Point: Equatable, Hashable, Sendable { public let icon: String, text: String }

private func find(_ pattern: String, in t: String) -> [Range<String.Index>] {
    let re = try! NSRegularExpression(pattern: pattern, options: .caseInsensitive) // from shared/tools.json, checked by the tests
    return re.matches(in: t, range: NSRange(t.startIndex..., in: t)).compactMap { Range($0.range, in: t) }
}
private func split(_ t: String, _ pattern: String) -> [String] {
    var out: [String] = [], at = t.startIndex
    for r in find(pattern, in: t) { out.append(String(t[at..<r.lowerBound])); at = r.upperBound }
    return out + [String(t[at...])]
}

/// Long instructions as short points with one idea each, and the doses, times and places in them.
public func shortNotes(_ input: String) -> (points: [Point], facts: [Point], more: Bool) {
    let rules = tools.simplify
    let text = replacing(input, "\r\n?", "\n").trimmingCharacters(in: .whitespacesAndNewlines)
    func unique(_ list: [Point]) -> [Point] { var seen = Set<String>(); return list.filter { seen.insert($0.text.lowercased()).inserted } }
    let points = split(text, rules.sentences).flatMap { wordsIn($0).count > 11 ? split($0, rules.clauses) : [$0] }.compactMap { raw -> Point? in
        var t = wordsIn(raw).joined(separator: " ")
        for (pattern) in [rules.fillers, #"^[,;:\-–—]+\s*"#, #"[,;:\-–—]+$"#] { t = replacing(t, pattern, "").trimmingCharacters(in: .whitespaces) }
        guard !t.isEmpty else { return nil }
        return Point(icon: rules.facts.first { !find($0[1], in: t).isEmpty }?[0] ?? "check", text: t.prefix(1).uppercased() + t.dropFirst())
    }
    let facts = rules.facts.flatMap { rule in find(rule[1], in: text).map { Point(icon: rule[0], text: text[$0].trimmingCharacters(in: .whitespaces)) } }
    return (Array(unique(points).prefix(8)), Array(unique(facts).prefix(8)), unique(points).count > 8)
}

// MARK: Emergency ID (web/src/emergency.ts)

/// Where each detail is kept, its name on screen, and the words spoken before it. Kept on this device only.
public let emergencyFields: [(key: String, name: String, say: String)] = [
    ("name", "Name", "My name is"), ("conditions", "Conditions", "Medical condition:"), ("allergies", "Allergies", "Allergies:"), ("meds", "Medicines", "Medications:"),
    ("bloodType", "Blood type", "Blood type:"), ("contact", "Emergency contact", "Please contact"), ("notes", "How to help me", ""),
]
public func emergencySpeech(_ details: [String: String]) -> String {
    (["Hello. I have aphasia, a language condition. I understand more than I can say. Please give me a moment and read my screen."] + emergencyFields.compactMap { f in
        let v = (details[f.key] ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        return v.isEmpty ? nil : f.say.isEmpty ? v : "\(f.say) \(v)."
    }).joined(separator: " ")
}

private let phoneSpan = #"\+?[0-9][0-9\s\-().]{4,}[0-9]"#

/// Private terms from Emergency ID that are also hidden before any cloud call (web/src/emergency.ts).
/// Names, contacts, medicines and allergies are hidden word by word, conditions only as a whole ("high blood pressure").
public func emergencyPrivateTerms(_ details: [String: String]) -> [String] {
    enum Kind { case name, contact, words, whole }
    var seen = Set<String>(), out: [String] = []
    func add(_ t: String) { if seen.insert(t).inserted { out.append(t) } }
    func addField(_ key: String, _ kind: Kind) {
        for part in (details[key] ?? "").split(whereSeparator: { ",;\n/".contains($0) }) {
            let chunk = wordsIn(String(part)).joined(separator: " ")
            let words = replacing(chunk.lowercased(), #"[^\p{L}\p{M}\p{N}]+"#, " ").split(separator: " ").map(String.init)
            let telling = kind == .name ? words : words.filter { !tools.emergencyCommonWords.contains($0) }
            if chunk.count < 2 || telling.isEmpty { continue } // "None", "No known allergies"
            add(chunk)
            let plain = wordsIn(replacing(chunk, #"\([^)]*\)"#, " ")).joined(separator: " ")
            if plain.count >= 2 { add(plain) }
            // Two letters are enough in scripts such as Chinese, but not in "Jo" or "Li".
            if kind != .whole { for w in telling where !matches(w, #"\p{N}"#) && w.unicodeScalars.count >= (matches(w, "^[a-z]+$") ? 3 : 2) { add(w) } }
            if kind == .name || kind == .contact {
                for r in find(phoneSpan, in: chunk) {
                    let digits = chunk[r].filter { ("0"..."9").contains($0) }
                    add(String(chunk[r]))
                    // The same number is often said without its country or area code.
                    if digits.count >= 10 { add(String(digits.suffix(10))); add(String(digits.suffix(7))) }
                }
            }
        }
    }
    addField("name", .name); addField("contact", .contact); addField("meds", .words); addField("allergies", .words); addField("conditions", .whole)
    return out
}

// MARK: Back up my words (web/src/backup.ts): one locked file that the web, iPhone and Android apps can all open.

public struct Entry: Equatable, Sendable {
    public let word: String, about: Practice
    public init(word: String, about: Practice) { self.word = word; self.about = about }
}
public struct BackupError: LocalizedError { public let errorDescription: String? }
private let invalid = BackupError(errorDescription: "That file isn't a Wordbridge backup, or it is damaged. Nothing was changed.")
private let locked = BackupError(errorDescription: "That passphrase doesn't open this backup. Check it and try again. Nothing was changed.")

private struct Box: Codable { let format: String, version: Int, kdf: String, iterations: Int, cipher: String, salt: Data, iv: Data, data: Data }
private struct Inside: Codable {
    struct Item: Codable { let word: String, meta: Meta }
    struct Meta: Codable { var category, cue, savedAt, photo: String?, phrases: [String]?, practice: Progress? }
    struct Progress: Codable { let known: Int, last: Double; var due, gap, ease: Double?, alone, helped, missed: Int?, days: [String]? }
    let entries: [Item]
}

private func key(_ passphrase: String, _ salt: Data, _ iterations: Int) throws -> SymmetricKey {
    // The same words typed on another keyboard can be other characters, so é is always one character here.
    let words = Array(passphrase.trimmingCharacters(in: .whitespacesAndNewlines).precomposedStringWithCompatibilityMapping.utf8).map(CChar.init(bitPattern:))
    var out = [UInt8](repeating: 0, count: 32)
    let status = CCKeyDerivationPBKDF(CCPBKDFAlgorithm(kCCPBKDF2), words, words.count, Array(salt), salt.count, CCPseudoRandomAlgorithm(kCCPRFHmacAlgSHA256), UInt32(iterations), &out, out.count)
    guard status == kCCSuccess else { throw locked }
    return SymmetricKey(data: out)
}

public func sealBackup(_ entries: [Entry], passphrase: String) throws -> Data {
    guard passphrase.trimmingCharacters(in: .whitespacesAndNewlines).count >= 8 else { throw BackupError(errorDescription: "Use a passphrase of 8 letters or more.") }
    let inside = Inside(entries: entries.map { e in
        let p = e.about
        return .init(word: e.word, meta: .init(
            category: p.category, cue: p.cue.isEmpty ? nil : p.cue, savedAt: p.savedAt, photo: p.photo.map { "data:image/jpeg;base64,\($0.base64EncodedString())" },
            phrases: p.phrases.isEmpty ? nil : p.phrases,
            practice: p.last > 0 ? .init(known: p.known, last: p.last.rounded(), due: p.due?.rounded(), gap: p.gap, ease: p.ease, alone: p.alone, helped: p.helped, missed: p.missed, days: p.days) : nil))
    })
    var random = SystemRandomNumberGenerator()
    let salt = Data((0..<16).map { _ in UInt8.random(in: 0...255, using: &random) }), nonce = AES.GCM.Nonce(), rounds = 600_000
    let box = try AES.GCM.seal(JSONEncoder().encode(inside), using: key(passphrase, salt, rounds), nonce: nonce)
    return try JSONEncoder().encode(Box(format: "wordbridge-backup", version: 1, kdf: "PBKDF2-SHA-256", iterations: rounds, cipher: "AES-256-GCM", salt: salt, iv: Data(nonce), data: box.ciphertext + box.tag))
}

public func openBackup(_ file: Data, passphrase: String) throws -> [Entry] {
    guard let box = try? JSONDecoder().decode(Box.self, from: file), box.format == "wordbridge-backup", box.version == 1,
          (100_000...5_000_000).contains(box.iterations), box.salt.count == 16, box.iv.count == 12, box.data.count >= 16 else { throw invalid }
    guard let sealed = try? AES.GCM.SealedBox(combined: box.iv + box.data), let text = try? AES.GCM.open(sealed, using: key(passphrase, box.salt, box.iterations)) else { throw locked }
    return try readEntries(text)
}

/// Checks the opened contents. One wrong entry refuses the whole file.
public func readEntries(_ json: Data) throws -> [Entry] {
    guard let inside = try? JSONDecoder().decode(Inside.self, from: json), inside.entries.count <= 20_000, Set(inside.entries.map(\.word)).count == inside.entries.count else { throw invalid }
    let isDay = #"^\d{4}-\d\d-\d\d$"#
    return try inside.entries.map { e in
        let m = e.meta, r = m.practice
        var p = Practice(cue: m.cue ?? "", known: r?.known ?? 0, last: r?.last ?? 0)
        p.category = m.category; p.savedAt = m.savedAt; p.phrases = m.phrases ?? []
        p.due = r?.due; p.gap = r?.gap ?? 3; p.ease = r?.ease ?? 2.5; p.alone = r?.alone ?? 0; p.helped = r?.helped ?? 0; p.missed = r?.missed ?? 0; p.days = r?.days ?? []
        if let photo = m.photo {
            guard photo.count <= 5_000_000, matches(photo, "^data:image/(?:jpeg|png|webp);base64,."), let data = Data(base64Encoded: String(photo[photo.index(after: photo.firstIndex(of: ",")!)...])) else { throw invalid }
            p.photo = data
        }
        guard !e.word.isEmpty, e.word.count <= 5000, e.word == e.word.trimmingCharacters(in: .whitespacesAndNewlines).lowercased(), p.cue.count <= 5000,
              p.category.map({ Category(rawValue: $0) != nil }) ?? true, p.savedAt.map({ matches($0, isDay) }) ?? true,
              p.phrases.count <= 200, p.phrases.allSatisfy({ !$0.isEmpty && $0.count <= 5000 }), p.days.count <= 50, p.days.allSatisfy({ matches($0, isDay) }),
              p.known >= 0, p.last >= 0, p.gap >= 0, p.ease > 0, p.alone >= 0, p.helped >= 0, p.missed >= 0 else { throw invalid }
        return Entry(word: e.word, about: p)
    }
}

/// What a backup says about a word wins, except for practice done since.
public func merged(_ mine: Practice?, _ backup: Practice) -> Practice {
    guard let mine else { return backup }
    var p = mine.last > backup.last ? mine : backup
    p.cue = backup.cue.isEmpty ? mine.cue : backup.cue
    p.phrases = mine.phrases + backup.phrases.filter { !mine.phrases.contains($0) }
    p.category = backup.category ?? mine.category; p.savedAt = backup.savedAt ?? mine.savedAt; p.photo = backup.photo ?? mine.photo
    return p
}
