import Foundation

// Safety check (web/src/safety.ts, safetyMl.ts and withoutPauses in phonetics.ts).
// Its word lists, pause rules and model are copied from shared/ by scripts/sync-shared.mjs.

/// `health`: the model thinks the description sounds medical but can't tell how urgent it is.
public enum SafetyLevel: String, Equatable, Sendable { case none, medicine, health, emergency }

public struct SafetyAssessment: Equatable, Sendable {
    public let level: SafetyLevel
    public let warning: String
    public let matchedKeywords: [String]
}

func shared<T: Decodable>(_ name: String) -> T {
    // Built into the app, so a missing or broken file is a build mistake the tests catch.
    try! JSONDecoder().decode(T.self, from: Data(contentsOf: Bundle.module.url(forResource: name, withExtension: "json")!))
}

private struct Terms: Decodable { let medicine, emergency: [String] }
private struct Lexicon: Decodable { let drugs: Set<String> }
private struct PauseRules: Decodable { let rules: [[String]] }
private struct Model: Decodable {
    struct Multilingual: Decodable { let bias: Double; let weights: [String: Double] }
    let threshold, bias: Double
    let patterns: [String: String]
    let stopwords: Set<String>
    /// name: [idf, weight]
    let features: [String: [Double]]
    let multilingual: Multilingual?
}
private let terms: Terms = shared("safety-terms")
private let drugLexicon = (shared("drugLexicon") as Lexicon).drugs
private let pauseRules = (shared("pause-rules") as PauseRules).rules
private let model: Model = shared("safetyModel")

/// One pattern for the whole list, made once: this check runs while the person types.
private func anyOf(_ words: [String]) -> NSRegularExpression {
    let patterns = words.map { $0.trimmingCharacters(in: .whitespacesAndNewlines).lowercased() }
        .map { w in !w.isEmpty && w.allSatisfy(\.isNumber) ? #"(?<!\d)\#(w)(?!\d)"# : wholeWord(w) }.filter { !$0.isEmpty }
    // wholeWord keeps only letters and digits from the words, so this always compiles. "(?!)" never matches.
    return try! NSRegularExpression(pattern: patterns.isEmpty ? "(?!)" : patterns.joined(separator: "|"), options: .caseInsensitive)
}
private let emergencyTerms = anyOf(terms.emergency)
private let medicineTerms = anyOf(terms.medicine)

/// The cue without "...", fillers ("um", "you know") and words said twice in a row.
public func withoutPauses(_ text: String) -> String {
    pauseRules.reduce(text) { $0.replacingOccurrences(of: $1[0], with: $1[1], options: [.regularExpression, .caseInsensitive]) }
}

public func assessSafety(_ cue: String, category: Category? = nil, extraMedicineWords: [String] = []) -> SafetyAssessment {
    let text = cue.precomposedStringWithCanonicalMapping.lowercased()
        .replacingOccurrences(of: "’", with: "'")
        .replacingOccurrences(of: #"\bice cream\b"#, with: "", options: .regularExpression)
    // Words are looked for with and without the pauses, so cleaning can add a warning but never take one away.
    let smooth = withoutPauses(text), texts = smooth == text ? [text] : [text, smooth]
    func hits(_ regex: NSRegularExpression) -> [String] {
        texts.flatMap { t in regex.matches(in: t, range: NSRange(t.startIndex..., in: t)).compactMap { Range($0.range, in: t).map { String(t[$0]) } } }
    }
    let emergencyHits = hits(emergencyTerms)
    if !emergencyHits.isEmpty {
        return SafetyAssessment(level: .emergency, warning: "If this is a medical emergency or severe allergic reaction, call emergency services right away.", matchedKeywords: emergencyHits)
    }
    let drugs = texts.joined(separator: " ").split(whereSeparator: { !("a"..."z").contains($0) }).map(String.init).filter(drugLexicon.contains)
    let medHits = hits(medicineTerms) + (extraMedicineWords.isEmpty ? [] : hits(anyOf(extraMedicineWords))) + drugs
    if category == .medicine || !medHits.isEmpty {
        return SafetyAssessment(level: .medicine, warning: "Check with your doctor or pharmacist", matchedKeywords: medHits.isEmpty ? ["category:medicine"] : medHits)
    }
    if safetyProbability(smooth) >= model.threshold {
        return SafetyAssessment(level: .medicine, warning: "Check with your doctor or pharmacist", matchedKeywords: ["ml:safety-ml-v3"])
    }
    if multilingualScore(smooth) > 0 {
        return SafetyAssessment(level: .health, warning: "If this is happening to you now, call emergency services. Otherwise, check with your doctor or pharmacist.", matchedKeywords: ["ml:safety-ml-v4"])
    }
    return SafetyAssessment(level: .none, warning: "", matchedKeywords: [])
}

public func isMedicineCue(_ cue: String, category: Category? = nil, extraMedicineWords: [String] = []) -> Bool {
    assessSafety(cue, category: category, extraMedicineWords: extraMedicineWords).level != .none
}

private func features(_ text: String) -> [String: Double] {
    let low = text.lowercased()
        .replacingOccurrences(of: #"\bice cream\b"#, with: " ", options: .regularExpression)
        .replacingOccurrences(of: #"\b(?:subject|message)\s*:"#, with: " ", options: .regularExpression)
    func has(_ name: String, _ s: String) -> Bool { s.range(of: model.patterns[name]!, options: .regularExpression) != nil }
    var counts: [String: Double] = [:]
    if has("dosage", low) { counts["m:dosage_unit"] = 2 }
    if has("inn", low) { counts["m:inn_stem"] = 2 }
    if has("intent", low) { counts["m:med_intent"] = 2 }
    if has("definition", low.trimmingCharacters(in: .whitespacesAndNewlines)) { counts["m:def_style"] = 2 }
    if text.contains("?") { counts["m:question"] = 1 }
    let words = low.replacingOccurrences(of: model.patterns["dosage"]!, with: " __dosage_unit__ ", options: .regularExpression)
        .unicodeScalars.split { !("a"..."z").contains($0) && $0 != "_" }.map { String($0) }
        .filter { $0.count >= 2 && !model.stopwords.contains($0) }
    for (i, w) in words.enumerated() {
        counts["w:" + w, default: 0] += 1
        if i + 1 < words.count { counts["b:\(w)_\(words[i + 1])", default: 0] += 1 }
        guard w.count >= 4, !w.hasPrefix("__") else { continue }
        let padded = Array("<\(w)>")
        for n in [4, 5] where padded.count >= n {
            for j in 0...(padded.count - n) { counts["c:" + String(padded[j..<(j + n)]), default: 0] += 1 }
        }
    }
    return counts
}

/// English, learned from written medical questions.
func safetyProbability(_ text: String) -> Double {
    let known = features(text).compactMap { name, n in model.features[name].map { (value: (1 + log(n)) * $0[0], weight: $0[1]) } }
    guard !known.isEmpty else { return 0 }
    let size = known.reduce(0) { $0 + $1.value * $1.value }.squareRoot()
    return 1 / (1 + exp(-known.reduce(model.bias) { $0 + $1.value / (size == 0 ? 1 : size) * $1.weight }))
}

/// Words, word pairs and short letter runs in any script. Must match pieces() in web/src/safetyMl.ts.
func pieces(_ text: String) -> Set<String> {
    let tokens = text.precomposedStringWithCompatibilityMapping.lowercased().unicodeScalars
        .split { !isLetterOrMark($0) }.map { Array($0) }
    var out = Set<String>()
    func string(_ s: some Sequence<Unicode.Scalar>) -> String { var v = String.UnicodeScalarView(); v.append(contentsOf: s); return String(v) }
    func runs(_ chars: [Unicode.Scalar], _ sizes: ClosedRange<Int>) {
        for n in sizes where chars.count >= n { for j in 0...(chars.count - n) { out.insert(string(chars[j..<(j + n)])) } }
    }
    for (i, t) in tokens.enumerated() {
        if t.contains(where: { (0x3040...0x30ff).contains($0.value) || (0x3400...0x9fff).contains($0.value) }) { runs(t, 1...3); continue }
        let padded = ["<"] + t + [">"]
        out.insert(string(padded))
        runs(padded, 3...5)
        if i + 1 < tokens.count { out.insert(string(t + [" "] + tokens[i + 1])) }
    }
    return out
}
private func isLetterOrMark(_ c: Unicode.Scalar) -> Bool {
    switch c.properties.generalCategory {
    case .uppercaseLetter, .lowercaseLetter, .titlecaseLetter, .modifierLetter, .otherLetter, .nonspacingMark, .spacingMark, .enclosingMark: true
    default: false
    }
}

/// Six languages, learned from short spoken descriptions. Above 0 means it sounds like a medicine, a symptom or an emergency.
func multilingualScore(_ cue: String) -> Double {
    guard let m = model.multilingual else { return -.infinity }
    let known = pieces(cue).compactMap { m.weights[$0] }
    return known.isEmpty ? -.infinity : m.bias + known.reduce(0, +) / Double(known.count).squareRoot()
}
