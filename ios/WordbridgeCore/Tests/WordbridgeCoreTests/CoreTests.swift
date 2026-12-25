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
        XCTAssertEqual(composeCue(text: "chai banane ka bartan", language: .multilingual), "chai banane ka bartan (may mix languages or code-switch; reply with everyday words in the same language)")
        XCTAssertEqual(composeCue(text: "subah ki dawai", language: .hi), "subah ki dawai (prefer everyday Hindi or Hinglish words)")
        for l in LanguagePref.allCases { XCTAssertEqual(ownWords(composeCue(text: "chai", category: .food, language: l)), "chai (it's a food)") }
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
        XCTAssertEqual(assessSafety("sharp chest pain and ambulance").level, .emergency)
        XCTAssertEqual(assessSafety("daily metformin").level, .medicine)
        XCTAssertEqual(assessSafety("daily zorbexol").level, .none)
        XCTAssertEqual(assessSafety("daily zorbexol", extraMedicineWords: ["zorbexol"]).level, .medicine)
        for c in ["subah ki dawai", "सुबह की दवाई", "la pastilla para la presión", "دواء الضغط", "薬を飲む", "我要吃药", "my blood pressure thing", "el inhalador azul", "ब्लड प्रेशर की मशीन", "الأقراص بعد الأكل", "青い吸入器", "去医院打针"] { XCTAssertEqual(assessSafety(c).level, .medicine, c) }
        for c in ["heart attack", "I can’t breathe", "me duele el pecho", "सीने में दर्द", "ألم في الصدر", "胸が痛い", "胸口疼", "numbness down one side", "tightness in my chest", "tengo falta de aire", "छाती में दर्द", "ألم الصدر", "لضيق التنفس", "胸が苦しい", "胸闷"] { XCTAssertEqual(assessSafety(c).level, .emergency, c) }
        for c in ["चाय का कप", "el gato negro", "قهوة", "赤い車"] { XCTAssertEqual(assessSafety(c).level, .none, c) }
    }
    /// The same descriptions and answers are checked on the web and Android (web/scripts/safety-vectors.ts writes them).
    func testSafetyMatchesWebAndAndroid() throws {
        struct Vector: Decodable { let cue, note: String; let english: Double; let multilingual: Double? }
        struct File: Decodable { let vectors: [Vector] }
        let shared = URL(fileURLWithPath: #filePath).appendingPathComponent("../../../../../shared").standardized
        let vectors = try JSONDecoder().decode(File.self, from: Data(contentsOf: shared.appendingPathComponent("safety-vectors.json"))).vectors
        XCTAssertGreaterThan(vectors.count, 600)
        for v in vectors {
            XCTAssertEqual(assessSafety(v.cue).level.rawValue, v.note, v.cue)
            XCTAssertEqual(safetyProbability(v.cue), v.english, accuracy: 1e-4, v.cue)
            let score = multilingualScore(v.cue)
            XCTAssertEqual(score.isFinite ? score : nil, v.multilingual.map { _ in score }, v.cue)
            if let expected = v.multilingual { XCTAssertEqual(score, expected, accuracy: 1e-4, v.cue) }
        }
    }
    func testSafetyHearsThroughPauses() {
        XCTAssertEqual(assessSafety("can't... you know, breathe...").level, .emergency)
        XCTAssertEqual(withoutPauses("the... um, the thing for tea"), "the thing for tea")
    }
    func testConstraintVerifierAndPhraseBuilder() {
        let chk = verifyConstraints(["fork", "knife", "kettle"], firstLetter: "K")
        XCTAssertEqual(chk.cands, ["knife", "kettle", "fork"])
        XCTAssertEqual(chk.letterViolations, 1)
        let pr = phraseBuilderRequest(word: "clinic", context: "visit for Meera", myWords: ["meera"])
        XCTAssertTrue(pr.hidden)
        XCTAssertNil(pr.prompt.range(of: "meera", options: .caseInsensitive))
        let mine = phraseBuilderRequest(word: "meera", context: "my daughter", myWords: ["meera"])
        XCTAssertEqual(mine.word, "[word]")
        XCTAssertNil(mine.prompt.range(of: "meera", options: .caseInsensitive))
        let pack = parsePhrasePack("SHORT: Call [word].\nPOLITE: Could you help me?", word: "meera", hidden: true)
        XCTAssertEqual(pack.short, "Call meera.")
        XCTAssertEqual(pack.polite, "Could you please help me with meera?")
    }
    func testSavedWords() {
        var m = Saved()
        m.add(" Meera "); m.add("meera", cue: "my daughter"); m.add("knife", cue: "cuts bread"); m.add(" ")
        XCTAssertEqual(m.words, ["meera", "knife"])
        XCTAssertEqual(m.practice["meera"]?.cue, "my daughter")
        m.remove("Meera")
        XCTAssertEqual(m.words, ["knife"])
        XCTAssertNil(m.practice["meera"]) // removing a word removes what was said about it
        m.clearWords()
        XCTAssertEqual(m, Saved())
    }
    func testPrivateFileMovesOldDataAndStaysOutOfBackups() throws {
        let d = UserDefaults(suiteName: "wb-test-\(UUID())")!
        d.set(["meera"], forKey: PrivateFile.oldWords); d.set("Asha", forKey: "wb.emg.name")
        let url = URL.temporaryDirectory.appending(path: "\(UUID())/private.json")
        defer { try? FileManager.default.removeItem(at: url.deletingLastPathComponent()) }
        let file = PrivateFile(url: url, old: d)
        var s = try file.load()
        XCTAssertEqual(s.words, ["meera"]); XCTAssertEqual(s.emergency, ["name": "Asha"])
        XCTAssertNil(d.object(forKey: PrivateFile.oldWords)); XCTAssertNil(d.object(forKey: "wb.emg.name"))
        s.add("knife", cue: "cuts bread"); try file.save(s)
        XCTAssertEqual(try file.load(), s)
        XCTAssertEqual(try url.resourceValues(forKeys: [.isExcludedFromBackupKey]).isExcludedFromBackup, true)
        try Data("broken".utf8).write(to: url)
        XCTAssertThrowsError(try file.load())
    }
    func testMessagePromptMatchesSharedFile() throws {
        let url = URL(fileURLWithPath: #filePath).appendingPathComponent("../../../../../shared/message-prompt.txt").standardized
        XCTAssertEqual(messageTemplate, try String(contentsOf: url, encoding: .utf8))
    }
    func testMessages() {
        let mine = ["meera", "dr patel"]
        let r = messageRequest("  tell Meera\n late, Dr. Patel, meera wait ", myWords: mine)
        XCTAssertEqual(r.said, "tell [word1] late, [word2], [word1] wait")
        XCTAssertEqual(withoutMyWords([r.prompt], mine), [r.prompt])
        XCTAssertEqual(parseMessages("**SHORT:** \"[word1], I'm late for [Word2].\"\nFRIENDLY: Hi, I'm late.\nPOLITE: [word1] and [word2] and [word3], hello.", r),
                       [MessageOption(label: "Short", text: "Meera, I'm late for Dr. Patel.", addedNumber: false)])
        let n = messageRequest("doctor 10 tomorrow", myWords: [])
        XCTAssertEqual(parseMessages("SHORT: Doctor at 10 tomorrow.\nFRIENDLY: Doctor at 10:30 tomorrow.\nPOLITE: Doctor at 10 tomorrow.", n).map(\.addedNumber), [false, true])
        XCTAssertTrue(r.prompt.contains("Square brackets"))
        let plain = messageRequest("late bus doctor", myWords: [])
        XCTAssertFalse(plain.prompt.contains("["))
        XCTAssertEqual(parseMessages("SHORT: [late bus] sorry doctor.\nPOLITE: Doctor, the bus is late.", plain).map(\.label), ["Polite"])
        let echo = messageRequest("sister bring cake", myWords: [])
        XCTAssertEqual(parseMessages("SHORT: Sister, bring cake.\nFRIENDLY: Can you bring cake?", echo).map(\.label), ["Friendly"])
        XCTAssertEqual(parseMessages("SHORT: Sister, bring cake.", echo), [])
        let hi = messageRequest("मीरा कल $& नहीं", myWords: ["मीरा"])
        XCTAssertTrue(hi.prompt.contains("\"[word1] कल $& नहीं\""))
        XCTAssertEqual(parseMessages("SHORT: [word1], कल नहीं आना।", hi).first?.text, "मीरा, कल नहीं आना।")
    }
    func testPhotos() throws {
        var s = Saved()
        s.setPhoto("gone", Data([1])) // removed while the picture was loading
        XCTAssertTrue(s.practice.isEmpty)
        s.add("knife"); s.setPhoto("knife", Data([1]))
        XCTAssertEqual(s.practised("knife", saidIt: true, hints: 0, now: 1_781_506_800_000).photo, Data([1]))
        XCTAssertEqual(try JSONDecoder().decode(Saved.self, from: JSONEncoder().encode(s)), s)
        s.remove("knife")
        XCTAssertNil(s.practice["knife"])
        let old = #"{"words":["cup"],"practice":{"cup":{"cue":"for tea","known":1,"last":2}},"emergency":{}}"# // saved before photos
        XCTAssertEqual(try JSONDecoder().decode(Saved.self, from: Data(old.utf8)).practice["cup"], Practice(cue: "for tea", known: 1, last: 2000)) // seconds then, milliseconds now
    }

    func testPractice() throws {
        let knife = practiceCard("knife", cue: "you cut bread with a knife (it's a thing) (starts with \"K\")")
        XCTAssertEqual(knife.clue, "you cut bread with a …"); XCTAssertEqual(knife.hints, ["1 beat, starts with N (kn-)", "kn…"])
        XCTAssertEqual(practiceCard("knife", photo: true).clue, "") // the photo is the clue
        XCTAssertEqual(practised(Practice(cue: "c"), saidIt: true, hints: 0, now: 7).cue, "c")
        // A file from an earlier version: few fields, and seconds instead of milliseconds.
        let old = try JSONDecoder().decode(Practice.self, from: Data(#"{"cue":"c","known":2,"last":1781506800}"#.utf8))
        XCTAssertEqual(old.last, 1_781_506_800_000); XCTAssertEqual(old.known, 2); XCTAssertEqual(old.days, [])
        XCTAssertEqual(try JSONDecoder().decode(Practice.self, from: JSONEncoder().encode(old)), old)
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
    func testNamesAreHiddenInEveryScript() {
        for (text, name, want) in [("田中さんに電話したい", "田中", "…さんに電話したい"), ("我想见王芳医生", "王芳", "我想见…医生"),
                                   ("मुझे मीरा से मिलना है", "मीरा", "मुझे … से मिलना है"), ("मीराजी को बुलाओ", "मीरा", "… को बुलाओ"),
                                   ("اتصل بمريم", "مريم", "اتصل …"), ("call Jose\u{301}", "jos\u{e9}", "call …")] {
            XCTAssertEqual(redactMyWords(text, [name]), want)
            XCTAssertEqual(withoutMyWords([text], [name]), [])
        }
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
