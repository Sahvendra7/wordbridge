import XCTest
@testable import WordbridgeCore

// Same cases as web/src/*.test.ts so both platforms keep the same rules.
final class CoreTests: XCTestCase {
    func testPromptMatchesSharedFile() throws {
        let url = URL(fileURLWithPath: #filePath).appendingPathComponent("../../../../../shared/prompt.txt").standardized
        XCTAssertEqual(promptTemplate, try String(contentsOf: url, encoding: .utf8))
    }
    func testPromptLines() {
        XCTAssertTrue(fillPrompt("x", myWords: ["Meera", "metformin"]).hasSuffix("\nWords this person often needs: Meera, metformin."))
        XCTAssertTrue(fillPrompt("x", rejected: ["fork", "spoon"]).hasSuffix("\nThey already rejected: fork, spoon. Do not suggest these again."))
        XCTAssertEqual(fillPrompt("x", myWords: [], rejected: []), fillPrompt("x"))
    }
    func testComposeCue() {
        XCTAssertEqual(composeCue(text: "you cut bread", category: .thing, firstLetter: "k"), #"you cut bread (it's a thing) (starts with "K")"#)
        XCTAssertEqual(composeCue(text: "", category: .food), "(it's a food)")
    }
    func testParse() {
        XCTAssertEqual(parseCandidates("1. Knife\n- \"Bread knife\".\n• fork"), ["knife", "bread knife", "fork"])
        XCTAssertEqual(parseCandidates("key\nkey\nzip\ncoin\ntoll\nlock\ndoor"), ["key", "zip", "coin", "toll", "lock"])
        XCTAssertEqual(parseCandidates("\n \n"), [])
        XCTAssertTrue(isHit(["bread knife"], ["knife"]))
        XCTAssertFalse(isHit(["knifes"], ["knife"]))
    }
    func testNoConsentIsNeverCloudCapable() {
        for online in [true, false] { for ready in [true, false] { for mine in [true, false] {
            XCTAssertNotEqual(guessPlan(consent: false, online: online, modelReady: ready, hasMyWords: mine), .hybrid)
        } } }
    }
    func testMyWordsOnlyInDeviceOnlyPlan() {
        XCTAssertEqual(guessPlan(consent: true, online: true, modelReady: true, hasMyWords: true), .deviceOnly(includeMyWords: true))
        XCTAssertEqual(guessPlan(consent: true, online: true, modelReady: true, hasMyWords: false), .hybrid)
        XCTAssertEqual(guessPlan(consent: false, online: true, modelReady: true, hasMyWords: false), .deviceOnly(includeMyWords: false))
    }
    func testNoLocalModel() {
        XCTAssertEqual(guessPlan(consent: true, online: true, modelReady: false, hasMyWords: true), .hybrid)
        XCTAssertEqual(guessPlan(consent: false, online: true, modelReady: false, hasMyWords: true), .localUnavailable)
        XCTAssertEqual(guessPlan(consent: true, online: false, modelReady: false, hasMyWords: false), .localUnavailable)
    }
    func testNotIt() {
        XCTAssertEqual(nextAfterNotIt(notItCount: 1, consent: true, online: true), .escalate)
        XCTAssertEqual(nextAfterNotIt(notItCount: 1, consent: false, online: true), .describeAgain)
        XCTAssertEqual(nextAfterNotIt(notItCount: 1, consent: true, online: false), .offline)
        XCTAssertEqual(nextAfterNotIt(notItCount: 2, consent: true, online: true), .describeAgain)
    }
    func testSource() {
        XCTAssertEqual(source(modelVersion: "apple-foundation-models-system-language-model"), .onDevice)
        XCTAssertEqual(source(modelVersion: "gemini-3.5-flash-lite"), .cloud)
    }
    func testMedicine() {
        XCTAssertTrue(isMedicineCue("the white pills for headache"))
        XCTAssertTrue(isMedicineCue("eye Drops"))
        XCTAssertTrue(isMedicineCue("small and round", category: .medicine))
        XCTAssertFalse(isMedicineCue("you cut bread with it"))
        XCTAssertFalse(isMedicineCue("ice cream"))
    }
    func testMyWordsStore() {
        let d = UserDefaults(suiteName: "wb-test-\(UUID())")!
        let m = MyWords(defaults: d)
        m.add(" Meera "); m.add("meera"); m.add("knife")
        XCTAssertEqual(m.list(), ["meera", "knife"])
        m.remove("meera")
        XCTAssertEqual(m.list(), ["knife"])
        m.clear()
        XCTAssertEqual(m.list(), [])
    }
    func testSearchMyWords() {
        XCTAssertEqual(searchMyWords(["meera", "metformin", "ravi"], cue: "my daughter", firstLetter: "m"), ["meera", "metformin"])
    }
    func testMyWordsNeverInCloudText() {
        XCTAssertEqual(withoutMyWords(["Meera", "key", "Aunt Meera", "dr. patel", "lock", "meerut"], ["meera", "dr patel"]), ["key", "lock", "meerut"])
        XCTAssertEqual(withoutMyWords(["KNIFE.", "knifes", "bread knife", "penknife", "knifepoint", "Keys", "boxes", "Meera's bag", "Dr  Patel"],
                                      ["knife", "key", "box", "meera", "dr. patel"]), ["penknife", "knifepoint"])
        XCTAssertEqual(withoutMyWords(["lock"], ["!!"]), ["lock"])
        XCTAssertEqual(redactMyWords("Meera's keys, near Dr. Patel … the boxes", ["meera", "key", "dr patel", "box"]), "…'s …, near … … the …")
        XCTAssertEqual(redactMyWords("the thing you cut bread with", []), "the thing you cut bread with")
        XCTAssertEqual(redactMyWords("ask Meera Sharma", ["meera", "meera sharma"]), "ask …")
    }
    func testCloudCapablePromptsNeverHoldMyWords() {
        let mine = ["meera", "padlock", "dr patel"]
        let rejected = ["Meera", "key", "padlocks", "lock"]
        let hybrid = guessPrompt("ask Meera about the padlock", plan: .hybrid, myWords: mine, rejected: rejected)
        let escalation = escalationPrompt(parts: ["ask Meera about the padlock", "Dr. Patel said"], myWords: mine, rejected: rejected)
        for p in [hybrid, escalation] {
            XCTAssertEqual(withoutMyWords([p], mine), [p], p) // no saved word anywhere in the text
            XCTAssertFalse(p.contains("Words this person often needs"))
            XCTAssertTrue(p.contains("They already rejected: key, lock."))
        }
        XCTAssertTrue(escalation.contains("ask … about the … … … said"))
    }
    func testDeviceOnlyPromptMayHoldMyWords() {
        let p = guessPrompt("ask Meera", plan: .deviceOnly(includeMyWords: true), myWords: ["meera"], rejected: [])
        XCTAssertTrue(p.contains("Words this person often needs: meera."))
        XCTAssertTrue(p.contains("ask Meera"))
    }
    func testSilence() {
        XCTAssertTrue(isSilent(peaks: Array(repeating: 0, count: 25), windowSeconds: 2, bufferSeconds: 0.085))
        XCTAssertFalse(isSilent(peaks: Array(repeating: 0, count: 24) + [0.02], windowSeconds: 2, bufferSeconds: 0.085))
    }
}
