import XCTest
@testable import WordbridgeCore

/// The web app's answers (web/scripts/tool-vectors.ts writes them). Android checks the same file.
final class ToolTests: XCTestCase {
    private struct Card: Decodable { let clue: String, hints: [String] }
    private struct Word: Decodable { let word: String, card: Card, first, letters, hear, other: String }
    private struct Sound: Decodable { let word, letter: String, match: Bool }
    private struct Ranked: Decodable { let list: [String], letter, beats: String?, out: [String] }
    private struct Step: Decodable { let ok: Bool, hints: Int, now: Double }
    private struct Run: Decodable { let steps: [Step], out: Practice }
    private struct Order: Decodable { let now: Double, progress: [String: Practice], words, out: [String] }
    private struct Summary: Decodable { let rows: [SummaryRow], days: [String] }
    private struct Number: Decodable { let text, spaced, speech: String }
    private struct Pain: Decodable { let level, area, out: String }
    private struct Fact: Decodable { let icon: String, text, label: String? }
    private struct Note: Decodable { let text: String, points, facts: [Fact], more: Bool }
    private struct Emergency: Decodable { let profile: [String: String], out: String }
    private struct Hidden: Decodable { let profile: [String: String], text, out: String }
    private struct CardText: Decodable { let note, day, out: String }
    private struct Related: Decodable { struct Case: Decodable { let cue: String, letter, category: String?, out: [String] }; let saved: [String: Practice], cases: [Case] }
    private struct Backup: Decodable { let passphrase, file: String }
    private struct Vectors: Decodable {
        let words: [Word], sounds: [Sound], ranked: [Ranked], practice: [Run], order: Order, summary: Summary, numbers: [Number], pain: [Pain], notes: [Note]
        let emergency: [Emergency], emergencyHidden: [Hidden], found: String, card: CardText, related: Related, backup: Backup
    }
    private static let data = try! Data(contentsOf: URL(fileURLWithPath: #filePath).appendingPathComponent("../../../../../shared/tool-vectors.json").standardized)
    private let v = try! JSONDecoder().decode(Vectors.self, from: data)
    /// The backup's plain contents, read by the same checks as a real one.
    private func entries() throws -> [Entry] {
        let backup = (try JSONSerialization.jsonObject(with: Self.data) as! [String: Any])["backup"] as! [String: Any]
        return try readEntries(JSONSerialization.data(withJSONObject: ["entries": backup["entries"]!]))
    }

    func testHintsAndSoundsMatchTheWeb() {
        for w in v.words {
            let card = practiceCard(w.word)
            XCTAssertEqual(card.clue, w.card.clue, w.word); XCTAssertEqual(card.hints, w.card.hints, w.word)
            XCTAssertEqual([firstHint(w.word), lettersHint(w.word), spokenCue(w.word, english: true), spokenCue(w.word, english: false)], [w.first, w.letters, w.hear, w.other], w.word)
        }
        for s in v.sounds { XCTAssertEqual(matchesFirstSound(s.word, Character(s.letter)), s.match, "\(s.word) \(s.letter)") }
        for r in v.ranked { XCTAssertEqual(verifyConstraints(r.list, firstLetter: r.letter.map(Character.init), syllables: r.beats.flatMap(SyllableHint.init)).cands, r.out) }
    }
    func testRelatedWordsMatchTheWeb() {
        let saved = ["umbrella", "kettle", "meera", "mulberry road", "padlock", "चाय"]
        XCTAssertEqual(Set(saved), Set(v.related.saved.keys))
        for c in v.related.cases { XCTAssertEqual(relatedWords(saved, cue: c.cue, about: v.related.saved, firstLetter: c.letter?.first, category: c.category), c.out, c.cue) }
    }
    func testPracticeMatchesTheWeb() {
        for r in v.practice {
            var got = r.steps.reduce(Practice?.none) { practised($0, saidIt: $1.ok, hints: $1.hints, now: $1.now) }!
            XCTAssertEqual(got.ease, r.out.ease, accuracy: 1e-9)
            got.ease = r.out.ease
            XCTAssertEqual(got, r.out)
        }
        XCTAssertEqual(practiceOrder(v.order.words, v.order.progress, now: v.order.now), v.order.out)
        let got = practiceSummary(v.order.words, v.order.progress)
        XCTAssertEqual(got.rows, v.summary.rows); XCTAssertEqual(got.days, v.summary.days)
        XCTAssertTrue(summaryText(got.rows, got.days).contains("knife: said alone 4, with a hint 0, not yet 0. Last practised 2026-06-27."))
    }
    func testTalkAndPicturesMatchTheWeb() {
        for n in v.numbers { XCTAssertEqual([spacedNumber(n.text), spokenNumber(n.text)], [n.spaced, n.speech]) }
        for p in v.pain { XCTAssertEqual(painSentence(painLevels.first { $0.id == p.level }!, bodyAreas.first { $0.id == p.area }), p.out) }
        for n in v.notes {
            let got = shortNotes(n.text)
            XCTAssertEqual(got.points, n.points.map { Point(icon: $0.icon, text: $0.text!) }, n.text)
            XCTAssertEqual(got.facts, n.facts.map { Point(icon: $0.icon, text: $0.label!) }, n.text)
            XCTAssertEqual(got.more, n.more)
        }
        let keys = ["medications": "meds", "emergencyContact": "contact"]
        for e in v.emergency { XCTAssertEqual(emergencySpeech(Dictionary(uniqueKeysWithValues: e.profile.map { (keys[$0.key] ?? $0.key, $0.value) })), e.out) }
        XCTAssertEqual(boardPacks.count, 5)
        XCTAssertTrue(boardPacks.allSatisfy { !$0.tiles.isEmpty && $0.tiles.allSatisfy { !$0.spoken.isEmpty } })
    }
    func testWordsFoundEarlierStayOnThisDevice() {
        XCTAssertTrue(fillPrompt("for tea", myWords: ["meera"], rejected: ["pot"], found: ["kettle", "cup"]).hasSuffix(v.found.dropFirst("for tea".count)))
        for plan in [GuessPlan.hybrid, .localUnavailable] { XCTAssertFalse(guessPrompt("for tea", plan: plan, myWords: [], rejected: [], found: ["kettle"]).contains("kettle")) }
        XCTAssertEqual(liveMatches(["meera", "metformin", "ravi"], "I need me"), ["meera", "metformin"])
    }
    func testBackupsOpenOnEveryPlatform() throws {
        let want = try entries(), file = Data(v.backup.file.utf8), pass = v.backup.passphrase
        XCTAssertEqual(want[0].about.cue, "my daughter")
        XCTAssertEqual(try openBackup(file, passphrase: pass), want)
        XCTAssertEqual(try openBackup(file, passphrase: " neela cafe\u{301} केतली 42 "), want) // typed on another keyboard
        XCTAssertEqual(try openBackup(sealBackup(want, passphrase: pass), passphrase: pass), want)
        XCTAssertThrowsError(try openBackup(file, passphrase: "wrong passphrase")) { XCTAssertTrue($0.localizedDescription.hasPrefix("That passphrase")) }
        XCTAssertThrowsError(try openBackup(Data("{}".utf8), passphrase: pass)) { XCTAssertTrue($0.localizedDescription.hasPrefix("That file isn't")) }
        XCTAssertThrowsError(try sealBackup(want, passphrase: "short"))
        for bad in [#"{"entries":[{"word":"A","meta":{}}]}"#, #"{"entries":[{"word":"a","meta":{}},{"word":"a","meta":{}}]}"#, #"{"entries":[{"word":"a","meta":{"photo":"https://x.y/z.jpg"}}]}"#, #"{"entries":[{"word":"a","meta":{"practice":{"known":-1,"last":0}}}]}"#] {
            XCTAssertThrowsError(try readEntries(Data(bad.utf8)), bad)
        }
        var s = Saved()
        s.add("meera", cue: "mine")
        s.restore(want)
        XCTAssertEqual(s.words, ["meera", "चाय"]); XCTAssertEqual(s.practice["meera"]?.known, 4)
        let mine = practised(s.practice["meera"], saidIt: false, hints: 0, now: want[0].about.last + 1)
        XCTAssertEqual(merged(mine, want[0].about).known, 0) // practice done since the backup stays
        XCTAssertEqual(cardText(want.map(\.word), Dictionary(uniqueKeysWithValues: want.map { ($0.word, $0.about) }), note: v.card.note, day: v.card.day), v.card.out)
    }
    func testEmergencyDetailsAreHiddenLikeTheWeb() {
        let keys = ["medications": "meds", "emergencyContact": "contact"]
        for c in v.emergencyHidden {
            let terms = emergencyPrivateTerms(Dictionary(uniqueKeysWithValues: c.profile.map { (keys[$0.key] ?? $0.key, $0.value) }))
            XCTAssertEqual(redactMyWords(c.text, terms), c.out)
        }
        XCTAssertEqual(emergencyPrivateTerms([:]), [])
    }
}
