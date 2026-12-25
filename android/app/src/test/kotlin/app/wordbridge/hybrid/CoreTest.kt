package app.wordbridge.hybrid

import android.speech.SpeechRecognizer
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

/** Same cases as the web tests and the iOS CoreTests, so all platforms keep the same rules. */
class CoreTest {
    @Test fun promptAndCue() {
        assertTrue(promptTemplate.contains("{cue}") && promptTemplate.contains("aphasia"))
        assertTrue(fillPrompt("x", rejected = listOf("fork", "spoon")).endsWith("\nThey already rejected: fork, spoon. Do not suggest these again."))
        assertEquals("""you cut bread (it's a thing) (starts with "K")""", composeCue("you cut bread", Category.thing, 'k'))
        assertEquals("(it's a food)", composeCue("", Category.food))
        assertEquals("tea (has 2 syllables) (prefer everyday Hindi or Hinglish words)", composeCue("tea", beats = Beats.Two, language = Language.Hindi))
        for (l in Language.entries) assertEquals("chai (it's a food)", ownWords(composeCue("chai", Category.food, language = l)))
    }
    @Test fun parse() {
        assertEquals(listOf("knife", "bread knife", "fork"), parseCandidates("1. Knife\n- \"Bread knife\".\n• fork"))
        assertEquals(listOf("key", "zip", "coin", "toll", "lock"), parseCandidates("key\nkey\nzip\ncoin\ntoll\nlock\ndoor"))
        assertEquals(emptyList<String>(), parseCandidates("\n \n"))
        assertEquals(listOf("knife", "kettle", "fork"), rankByHints(listOf("fork", "knife", "kettle"), 'K', null))
    }
    @Test fun withoutConsentNothingIsCloudCapable() {
        for (online in listOf(true, false)) for (ready in listOf(true, false)) for (mine in listOf(true, false))
            assertTrue(guessRoute(false, online, ready, mine) in listOf(null, Route.DeviceOnly))
    }
    @Test fun routes() {
        assertEquals(Route.DeviceOnly, guessRoute(true, true, true, true))
        assertEquals(Route.Hybrid, guessRoute(true, true, true, false))
        assertEquals(Route.Hybrid, guessRoute(true, true, false, true))
        assertNull(guessRoute(true, false, false, false))
    }
    @Test fun notIt() {
        assertEquals(AfterNotIt.Escalate, nextAfterNotIt(false, CloudMode.Always, true))
        assertEquals(AfterNotIt.Confirm, nextAfterNotIt(false, CloudMode.Ask, true))
        assertEquals(AfterNotIt.DescribeAgain, nextAfterNotIt(false, CloudMode.Never, true))
        assertEquals(AfterNotIt.Offline, nextAfterNotIt(false, CloudMode.Ask, false))
        for (m in CloudMode.entries) assertEquals(AfterNotIt.DescribeAgain, nextAfterNotIt(true, m, true))
        assertEquals(listOf("a"), addingCue("a", listOf("a")))
    }
    @Test fun myWordsNeverInCloudText() {
        assertEquals(listOf("key", "lock", "meerut"), withoutMyWords(listOf("Meera", "key", "Aunt Meera", "dr. patel", "lock", "meerut"), listOf("meera", "dr patel")))
        assertEquals(listOf("penknife", "knifepoint"), withoutMyWords(listOf("KNIFE.", "knifes", "bread knife", "penknife", "knifepoint", "Keys", "boxes", "Meera's bag", "Dr  Patel"),
            listOf("knife", "key", "box", "meera", "dr. patel")))
        assertEquals(listOf("lock"), withoutMyWords(listOf("lock"), listOf("!!")))
        assertEquals("…'s …, near … … the …", redactMyWords("Meera's keys, near Dr. Patel … the boxes", listOf("meera", "key", "dr patel", "box")))
        assertEquals("ask …", redactMyWords("ask Meera Sharma", listOf("meera", "meera sharma")))
        assertEquals("the thing", redactMyWords("the thing", emptyList()))
    }
    @Test fun namesAreHiddenInEveryScript() {
        for ((text, name, want) in listOf(
            Triple("田中さんに電話したい", "田中", "…さんに電話したい"), Triple("我想见王芳医生", "王芳", "我想见…医生"),
            Triple("मुझे मीरा से मिलना है", "मीरा", "मुझे … से मिलना है"), Triple("मीराजी को बुलाओ", "मीरा", "… को बुलाओ"),
            Triple("اتصل بمريم", "مريم", "اتصل …"), Triple("call Jose\u0301", "jos\u00e9", "call …"), Triple("ZOË called", "zoë", "… called"))) {
            assertEquals(want, redactMyWords(text, listOf(name)))
            assertEquals(emptyList<String>(), withoutMyWords(listOf(text), listOf(name)))
        }
    }
    @Test fun cloudCapablePromptsNeverHoldMyWords() {
        val mine = listOf("meera", "padlock", "dr patel")
        val rejected = listOf("Meera", "key", "padlocks", "lock")
        val rescue = rescueRequest(listOf("ask Meera about the padlock", "Dr. Patel said"), mine, rejected, listOf("padlock"))
        for (p in listOf(rescue.prompt, guessPrompt("ask Meera about the padlock", Route.Hybrid, mine, rejected), guessPrompt("ask Meera about the padlock", Route.CloudOnly, mine, rejected))) {
            assertEquals(listOf(p), withoutMyWords(listOf(p), mine))
            assertFalse(p.contains("Words this person often needs"))
            assertTrue(p.contains("They already rejected: key, lock."))
        }
        assertTrue(rescue.hidden)
        assertTrue(rescue.shown.all { rescue.prompt.contains(it.second) })
        assertFalse(rescueRequest(listOf("sweet stuff"), emptyList(), listOf("milk")).hidden)
        assertTrue(guessPrompt("ask Meera", Route.DeviceOnly, listOf("meera"), emptyList()).contains("Words this person often needs: meera."))
    }
    @Test fun phrases() {
        val r = phraseRequest("meera", "my daughter Meera", listOf("meera"))
        assertFalse(r.prompt.contains("meera", ignoreCase = true))
        assertTrue(r.hidden)
        assertTrue(r.prompt.contains("Never tell anyone to take a medicine."))
        val pack = parsePhrases("SHORT: Call [word].\nPOLITE: Could you help me?", "meera", hidden = true)
        assertEquals("Call meera.", pack.sentences[0])
        assertEquals("Could you please help me with meera?", pack.sentences[1])
        assertEquals("The word I want is meera.", pack.backup)
        val whole = parsePhrases("SHORT: The knife, please.\nPOLITE: Could you pass the knife?\nDETAILED: I need the knife for bread.\nBACKUP: It cuts bread.\nFOLLOWUPS: Fork, plate, fork, bread, cup", "knife", hidden = false)
        assertEquals("It cuts bread.", whole.backup)
        assertEquals(listOf("fork", "plate", "bread"), whole.next)
        assertEquals("I need a knife.", parsePhrases("**SHORT:** \"I need a knife.\"", "knife", hidden = false).sentences[0])
        assertEquals("I mean meera.", parsePhrases("SHORT: I need them.", "meera", hidden = true).sentences[0])
        assertFalse(phraseRequest("knife", "cuts bread", listOf("meera")).hidden)
    }
    @Test fun messages() {
        val mine = listOf("meera", "dr patel")
        val r = messageRequest("  tell Meera\n late, Dr. Patel, meera wait ", mine)
        assertEquals("tell [word1] late, [word2], [word1] wait", r.said)
        assertEquals(listOf(r.prompt), withoutMyWords(listOf(r.prompt), mine))
        assertEquals(listOf(MessageOption("Short", "Meera, I'm late for Dr. Patel.", false)),
            parseMessages("**SHORT:** \"[word1], I'm late for [Word2].\"\nFRIENDLY: Hi, I'm late.\nPOLITE: [word1] and [word2] and [word3], hello.", r))
        val n = messageRequest("doctor 10 tomorrow", emptyList())
        assertEquals(listOf("Short" to false, "Friendly" to true), parseMessages("SHORT: Doctor at 10 tomorrow.\nFRIENDLY: Doctor at 10:30 tomorrow.\nPOLITE: Doctor at 10 tomorrow.", n).map { it.label to it.addedNumber })
        val hi = messageRequest("मीरा कल \$& नहीं", listOf("मीरा"))
        assertTrue(hi.prompt.contains("\"[word1] कल \$& नहीं\""))
        assertTrue("Square brackets" in r.prompt)
        val plain = messageRequest("late bus doctor", emptyList())
        assertTrue("[" !in plain.prompt)
        assertEquals(listOf("Polite"), parseMessages("SHORT: [late bus] sorry doctor.\nPOLITE: Doctor, the bus is late.", plain).map { it.label })
        val echo = messageRequest("sister bring cake", emptyList())
        assertEquals(listOf("Friendly"), parseMessages("SHORT: Sister, bring cake.\nFRIENDLY: Can you bring cake?", echo).map { it.label })
        assertEquals(emptyList<MessageOption>(), parseMessages("SHORT: Sister, bring cake.", echo))
        assertEquals("मीरा, कल नहीं आना।", parseMessages("SHORT: [word1], कल नहीं आना।", hi).single().text)
    }
    /** The web app's answers (web/scripts/tool-vectors.ts writes them). iPhone checks the same file. */
    private val v = JSONObject(checkNotNull(javaClass.getResource("/tool-vectors.json")).readText())
    private fun cases(name: String) = v.getJSONArray(name).let { a -> List(a.length()) { a.getJSONObject(it) } }
    private fun JSONArray.words() = List(length()) { getString(it) }
    private fun practiceOf(o: JSONObject) = readPractice(o)
    private fun entries(from: JSONObject) = readEntries(JSONObject().put("entries", from.getJSONArray("entries")).toString())

    @Test fun relatedWordsMatchTheWeb() {
        val r = v.getJSONObject("related"); val about = r.getJSONObject("saved")
        val saved = listOf("umbrella", "kettle", "meera", "mulberry road", "padlock", "चाय")
        assertEquals(saved.toSet(), about.keys().asSequence().toSet())
        val known = saved.associateWith { w -> about.getJSONObject(w).let { Practice(cue = it.optString("cue"), category = it.optString("category").ifEmpty { null }) } }
        val cases = r.getJSONArray("cases")
        for (i in 0 until cases.length()) cases.getJSONObject(i).let { c ->
            assertEquals("$c", c.getJSONArray("out").words(), relatedWords(saved, c.getString("cue"), known, c.optString("letter").firstOrNull(), c.optString("category").ifEmpty { null }))
        }
    }

    @Test fun hintsAndSoundsMatchTheWeb() {
        for (c in cases("words")) c.getString("word").let { w ->
            val card = c.getJSONObject("card")
            assertEquals(w, PracticeCard(card.getString("clue"), card.getJSONArray("hints").words()), practiceCard(w))
            assertEquals(w, listOf("first", "letters", "hear", "other").map(c::getString), listOf(firstHint(w), lettersHint(w), spokenCue(w, true), spokenCue(w, false)))
        }
        for (c in cases("sounds")) assertEquals("$c", c.getBoolean("match"), matchesFirstSound(c.getString("word"), c.getString("letter")[0]))
        for (c in cases("ranked")) assertEquals("$c", c.getJSONArray("out").words(),
            rankByHints(c.getJSONArray("list").words(), c.optString("letter").firstOrNull(), mapOf("1" to Beats.One, "2" to Beats.Two, "3+" to Beats.More)[c.optString("beats")]))
    }
    @Test fun practiceMatchesTheWeb() {
        for (c in cases("practice")) {
            val steps = c.getJSONArray("steps")
            val got = (0 until steps.length()).map(steps::getJSONObject).fold(null as Practice?) { p, s -> practised(p, s.getBoolean("ok"), s.getInt("hints"), s.getLong("now")) }!!
            val want = practiceOf(c.getJSONObject("out"))
            assertEquals(want.ease, got.ease, 1e-9)
            assertEquals(want, got.copy(ease = want.ease))
        }
        val o = v.getJSONObject("order")
        val progress = o.getJSONObject("progress").let { p -> p.keys().asSequence().associateWith { practiceOf(p.getJSONObject(it)) } }
        assertEquals(o.getJSONArray("out").words(), practiceOrder(o.getJSONArray("words").words(), progress, o.getLong("now")))
        val (rows, days) = practiceSummary(o.getJSONArray("words").words(), progress)
        val want = v.getJSONObject("summary")
        assertEquals(want.getJSONArray("days").words(), days)
        assertEquals(want.getJSONArray("rows").let { a -> List(a.length()) { a.getJSONObject(it).run { SummaryRow(getString("word"), getInt("alone"), getInt("helped"), getInt("missed"), getString("last")) } } }, rows)
        assertTrue(summaryText(rows, days).contains("knife: said alone 4, with a hint 0, not yet 0. Last practised 2026-06-27."))
        assertEquals(PracticeCard("you cut bread with a …", listOf("1 beat, starts with N (kn-)", "kn…")), practiceCard("knife", "you cut bread with a knife (it's a thing) (starts with \"K\")"))
        assertEquals("", practiceCard("knife", photo = true).clue) // the photo is the clue
        assertEquals("cue", practised(Practice("cue"), true, 0, 7).cue)
    }
    @Test fun talkAndPicturesMatchTheWeb() {
        for (c in cases("numbers")) assertEquals(listOf(c.getString("spaced"), c.getString("speech")), listOf(spacedNumber(c.getString("text")), spokenNumber(c.getString("text"))))
        for (c in cases("pain")) assertEquals(c.getString("out"), painSentence(painLevels.first { it.id == c.getString("level") }, bodyAreas.firstOrNull { it.id == c.getString("area") }))
        for (c in cases("notes")) {
            val got = shortNotes(c.getString("text"))
            fun points(name: String, text: String) = c.getJSONArray(name).let { a -> List(a.length()) { a.getJSONObject(it).run { Point(getString("icon"), getString(text)) } } }
            assertEquals(c.getString("text"), Notes(points("points", "text"), points("facts", "label"), c.getBoolean("more")), got)
        }
        val fields = mapOf("name" to "Name", "conditions" to "Conditions", "allergies" to "Allergies", "medications" to "Medicines", "bloodType" to "Blood type", "emergencyContact" to "Emergency contact", "notes" to HELP_NOTE)
        for (c in cases("emergency")) assertEquals(c.getString("out"), emergencySpeech(fields.entries.associate { (web, mine) -> mine to c.getJSONObject("profile").getString(web) }))
    }
    @Test fun wordsFoundEarlierStayOnThisDevice() {
        assertTrue(fillPrompt("for tea", listOf("meera"), listOf("pot"), found = listOf("kettle", "cup")).endsWith(v.getString("found").removePrefix("for tea")))
        for (r in listOf(Route.Hybrid, Route.CloudOnly)) assertFalse("kettle" in guessPrompt("for tea", r, emptyList(), emptyList(), found = listOf("kettle")))
        assertEquals(listOf("meera", "metformin"), liveMatches(listOf("meera", "metformin", "ravi"), "I need me"))
    }
    @Test fun backupsOpenOnEveryPlatform() {
        val b = v.getJSONObject("backup"); val pass = b.getString("passphrase")
        fun List<Entry>.plain() = map { Triple(it.word, it.about, it.photo?.toList()) }
        val want = entries(b)
        assertEquals("my daughter", want[0].about.cue)
        assertEquals(want.plain(), openBackup(b.getString("file"), pass).plain())
        assertEquals(want.plain(), openBackup(b.getString("file"), " neela cafe\u0301 केतली 42 ").plain()) // typed on another keyboard
        assertEquals(want.plain(), openBackup(sealBackup(want, pass), pass).plain())
        fun refused(file: String, p: String = pass) = assertThrows(BackupException::class.java) { openBackup(file, p) }.message!!
        assertTrue(refused(b.getString("file"), "wrong passphrase").startsWith("That passphrase"))
        assertTrue(refused("{}").startsWith("That file isn't"))
        assertThrows(BackupException::class.java) { sealBackup(want, "short") }
        for (bad in listOf("""{"entries":[{"word":"A","meta":{}}]}""", """{"entries":[{"word":"a","meta":{}},{"word":"a","meta":{}}]}""", """{"entries":[{"word":"a","meta":{"photo":"https://x.y/z.jpg"}}]}""", """{"entries":[{"word":"a","meta":{"practice":{"known":-1}}}]}"""))
            assertThrows(bad, BackupException::class.java) { readEntries(bad) }
        val mine = Practice("mine", known = 4, last = want[0].about.last + 1)
        assertEquals(4, merged(mine, want[0].about).known) // practice done since the backup stays
        val c = v.getJSONObject("card")
        assertEquals(c.getString("out"), cardText(want.map { it.word }, want.associate { it.word to it.about }, c.getString("note"), c.getString("day")))
    }
    @Test fun safety() {
        for (c in listOf("the white pills for headache", "eye Drops", "daily metformin", "digoxin", "subah ki dawai", "सुबह की दवाई", "la pastilla para la presión", "دواء الضغط", "薬を飲む", "我要吃药", "my blood pressure thing", "el inhalador azul", "ब्लड प्रेशर की मशीन", "الأقراص بعد الأكل", "青い吸入器", "去医院打针"))
            assertEquals(c, SafetyLevel.Medicine, assessSafety(c))
        for (c in listOf("sharp chest pain and ambulance", "heart attack", "I can’t breathe", "me duele el pecho", "सीने में दर्द", "ألم في الصدر", "胸が痛い", "胸口疼", "numbness down one side", "tightness in my chest", "tengo falta de aire", "छाती में दर्द", "ألم الصدر", "لضيق التنفس", "胸が苦しい", "胸闷"))
            assertEquals(c, SafetyLevel.Emergency, assessSafety(c))
        for (c in listOf("you cut bread with it", "ice cream", "daily zorbexol", "चाय का कप", "el gato negro", "قهوة", "赤い車"))
            assertEquals(c, SafetyLevel.None, assessSafety(c))
        assertEquals(SafetyLevel.Medicine, assessSafety("small and round", Category.medicine))
    }
    /** The same descriptions and answers are checked on the web and iPhone (web/scripts/safety-vectors.ts writes them). */
    @Test fun safetyMatchesWebAndIphone() {
        val vectors = JSONObject(checkNotNull(javaClass.getResource("/safety-vectors.json")).readText()).getJSONArray("vectors")
        assertTrue(vectors.length() > 600)
        for (i in 0 until vectors.length()) {
            val v = vectors.getJSONObject(i); val cue = v.getString("cue")
            assertEquals(cue, v.getString("note"), assessSafety(cue).name.lowercase())
            assertEquals(cue, v.getDouble("english"), safetyProbability(cue), 1e-4)
            assertEquals(cue, if (v.isNull("multilingual")) Double.NEGATIVE_INFINITY else v.getDouble("multilingual"), multilingualScore(cue), 1e-4)
        }
        assertEquals(SafetyLevel.Emergency, assessSafety("can't... you know, breathe..."))
    }
    @Test fun savedWordSearchBoardAndEmergency() {
        assertEquals(listOf("meera", "metformin"), searchMyWords(listOf("meera", "metformin", "ravi"), "my daughter", 'm'))
        assertTrue(boardPacks.size == 5 && boardPacks.all { p -> p.tiles.isNotEmpty() && p.tiles.all { it.spoken.isNotBlank() } })
        assertTrue(emergencySpeech(mapOf("Name" to "Asha", "Allergies" to " ")).endsWith("My name is Asha."))
    }

    @Test fun everyIconHasADrawing() {
        val names = Glyph.entries.map { it.key } + boardPacks.flatMap { p -> p.tiles.map { it.icon } + p.icon } + painLevels.map { it.icon } + listOf("pill", "clock", "calendar", "mapPin", "alert", "check")
        assertEquals(emptyList<String>(), names.filter { iconLayers(it).size != 3 })
    }

    @Test fun stoppingTwiceIsNotAListeningProblem() {
        assertEquals(null, listenProblem(SpeechRecognizer.ERROR_CLIENT, stopped = true))
        assertTrue(listenProblem(SpeechRecognizer.ERROR_CLIENT, stopped = false)!!.startsWith("Listening isn't working"))
        assertTrue(listenProblem(SpeechRecognizer.ERROR_NO_MATCH, stopped = true)!!.startsWith("No words were heard"))
    }

    @Test fun emergencyDetailsAreHiddenLikeTheWeb() {
        val fields = mapOf("name" to "Name", "conditions" to "Conditions", "allergies" to "Allergies", "medications" to "Medicines", "emergencyContact" to "Emergency contact")
        for (c in cases("emergencyHidden")) {
            val terms = emergencyPrivateTerms(fields.entries.associate { (web, mine) -> mine to c.getJSONObject("profile").getString(web) })
            assertEquals(c.getString("out"), redactMyWords(c.getString("text"), terms))
        }
        assertEquals(emptyList<String>(), emergencyPrivateTerms(emptyMap()))
    }
}
