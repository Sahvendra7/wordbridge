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
        XCTAssertEqual(nextAfterNotIt(rescued: false, mode: .always, online: true), .escalate)
        XCTAssertEqual(nextAfterNotIt(rescued: false, mode: .ask, online: true), .confirm)
        XCTAssertEqual(nextAfterNotIt(rescued: false, mode: .never, online: true), .describeAgain)
        XCTAssertEqual(nextAfterNotIt(rescued: false, mode: .ask, online: false), .offline)
        XCTAssertEqual(nextAfterNotIt(rescued: false, mode: .never, online: false), .describeAgain)
        // One rescue per word, whatever the mode; a mode change mid-lookup still works (no first-tap-only rule).
        XCTAssertEqual(nextAfterNotIt(rescued: true, mode: .always, online: true), .describeAgain)
        XCTAssertEqual(nextAfterNotIt(rescued: true, mode: .ask, online: true), .describeAgain)
    }
    func testCloudModeMigration() {
        XCTAssertEqual(CloudMode.stored(nil, oldConsent: true), .always)
        XCTAssertEqual(CloudMode.stored(nil, oldConsent: false), .ask)
        XCTAssertEqual(CloudMode.stored("never", oldConsent: true), .never)
    }
    func testNeverBlocksCloudBenchmarks() {
        XCTAssertFalse(benchmarkAllowed(cloudCapable: true, mode: .never))
        XCTAssertTrue(benchmarkAllowed(cloudCapable: false, mode: .never))
        XCTAssertTrue(benchmarkAllowed(cloudCapable: true, mode: .ask))
        XCTAssertTrue(benchmarkAllowed(cloudCapable: true, mode: .always))
    }
    func testSameDescriptionIsSentOnce() {
        let parts = addingCue("the thing you cut bread with", to: addingCue("the thing you cut bread with", to: []))
        XCTAssertEqual(parts, ["the thing you cut bread with"])
        XCTAssertEqual(addingCue("for toast", to: parts), ["the thing you cut bread with", "for toast"])
        XCTAssertEqual(rescueRequest(parts: parts, myWords: [], rejected: []).said, "the thing you cut bread with")
    }
    func testRescueRequestShowsWhatIsSent() {
        let r = rescueRequest(parts: ["sweet stuff for tea", "white, in a bowl"], myWords: [], rejected: ["coffee", "milk"])
        XCTAssertEqual(r.prompt, escalationPrompt(parts: ["sweet stuff for tea", "white, in a bowl"], myWords: [], rejected: ["coffee", "milk"]))
        XCTAssertEqual(r.said, "sweet stuff for tea … white, in a bowl")
        XCTAssertEqual(r.turnedDown, ["coffee", "milk"])
        XCTAssertFalse(r.hidden)
        XCTAssertTrue(r.prompt.contains(r.said) && r.turnedDown.allSatisfy(r.prompt.contains))
    }
    func testRescueRequestHidesMyWords() {
        let r = rescueRequest(parts: ["my daughter Meera's house"], myWords: ["Meera"], rejected: ["meera", "home"])
        XCTAssertNil(r.prompt.range(of: "meera", options: .caseInsensitive))
        XCTAssertEqual(r.turnedDown, ["home"])
        XCTAssertTrue(r.hidden)
    }
    func testCloseLine() {
        XCTAssertTrue(fillPrompt("x", close: ["coffee"]).hasSuffix("\nTheir word is close to \"coffee\" but is not it: suggest other whole words with a similar meaning or sound (not parts of it)."))
        let r = rescueRequest(parts: ["x"], myWords: [], rejected: ["a"], close: ["coffee"])
        XCTAssertEqual(r.close, ["coffee"])
        XCTAssertTrue(r.prompt.contains("close to \"coffee\" but is not it"))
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
