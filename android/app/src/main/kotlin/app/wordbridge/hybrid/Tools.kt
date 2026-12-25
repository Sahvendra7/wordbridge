package app.wordbridge.hybrid

import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject
import java.security.GeneralSecurityException
import java.security.SecureRandom
import java.text.BreakIterator
import java.text.Normalizer
import java.text.SimpleDateFormat
import java.util.Base64
import java.util.Date
import java.util.Locale
import javax.crypto.Cipher
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.PBEKeySpec
import javax.crypto.spec.SecretKeySpec
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToLong

// The tools that need no AI and no connection. The same rules as web/src and ios/WordbridgeCore/Tools.swift:
// all three are checked against shared/tool-vectors.json.

private val tools = JSONObject(shared("tools.json"))
private fun JSONArray.objects() = List(length()) { getJSONObject(it) }

// Beats and first sounds (web/src/phonetics.ts, cueing.ts). English only: other scripts get the first letter.

private val sounds = JSONObject(shared("phoneticsData.json"))
private val beatsOf = sounds.getJSONObject("syllables")
private val firstOf = sounds.getJSONObject("firstPhoneme")
private val letterSounds = tools.getJSONObject("letterSounds")
private val soundLabels = tools.getJSONObject("soundLabels")
private val notLatin = Regex("[^a-z]")

/** How many beats a word or phrase can have. A few words have two answers. */
fun syllableCounts(phrase: String): List<Int> = phrase.lowercase().replace(Regex("""[^a-z\s]"""), " ").trim().split(Regex("""\s+""")).filter { it.isNotEmpty() }
    .map { w ->
        beatsOf.optJSONArray(w)?.let { a -> List(a.length()) { a.getInt(it) } }
            ?: listOf(if (w.length <= 3) 1 else max(1, Regex("[aeiouy]{1,2}").findAll(w.replace(Regex("(?:[^laeiouy]es|ed|[^laeiouy]e)$"), "").replace(Regex("^y"), "")).count()))
    }.fold(listOf(0)) { totals, counts -> totals.flatMap { t -> counts.map { t + it } }.distinct().sorted() }

private fun firstPhonemes(word: String): List<String> {
    val w = word.lowercase().replace(notLatin, "")
    if (w.isEmpty()) return emptyList()
    firstOf.optJSONArray(w)?.let { return it.strings() }
    return when (w.take(2)) {
        "ph" -> listOf("F"); "kn", "gn", "pn" -> listOf("N"); "wr" -> listOf("R"); "ps" -> listOf("S")
        "ch" -> listOf("CH"); "sh" -> listOf("SH"); "th" -> listOf("TH", "DH")
        else -> letterSounds.optJSONArray(w.take(1))?.strings().orEmpty()
    }
}

/** True for the letter or its sound: "f" fits phone, "n" fits knife. */
fun matchesFirstSound(word: String, letter: Char): Boolean {
    if (word.trim().startsWith(letter, ignoreCase = true)) return true
    val wanted = letterSounds.optJSONArray(letter.lowercase())?.strings() ?: return false
    return firstPhonemes(word.trim().split(Regex("""\s+""")).first()).any { it in wanted }
}

/** What a reader sees as letters: "मी" is one, not two. */
fun splitLetters(word: String): List<String> = BreakIterator.getCharacterInstance().run {
    setText(word)
    generateSequence { next().takeIf { it != BreakIterator.DONE } }.toList().let { ends -> ends.mapIndexed { i, end -> word.substring(if (i == 0) 0 else ends[i - 1], end) } }
}

private fun beats(word: String): String {
    if (!Regex("""[\p{IsLatin}\p{M}\s'’-]+""").matches(word)) return ""
    val n = max(1, syllableCounts(word).first())
    return "$n beat${if (n == 1) "" else "s"}"
}

/** "1 beat, starts with N (kn-)" */
fun firstHint(word: String): String {
    val w = word.trim()
    val label = soundLabels.optString(w.lowercase().take(2)).ifEmpty { splitLetters(w).firstOrNull()?.uppercase() ?: "?" }
    return beats(w).let { if (it.isEmpty()) "Starts" else "$it, starts" } + " with $label"
}

/** "ke _ _ _ _": the start of each word, and a line for each letter that is missing. */
fun lettersHint(word: String): String = word.trim().split(Regex("""\s+""")).joinToString("   ") { part ->
    val l = splitLetters(part)
    val show = if (l.size >= 6) 2 else 1
    l.take(show).joinToString("") + " _".repeat(min((l.size - show).coerceAtLeast(0), 8))
}

/** A sound a voice can say by itself ("kuh"), or "" when the spelling leaves more than one: a wrong first sound is worse than none. */
private fun firstSound(word: String): String {
    val w = word.lowercase()
    val all = firstPhonemes(w)
    val p = when {
        w.startsWith("ch") && all.firstOrNull() == "CH" -> ""
        all.size == 1 -> all[0]
        Regex("^c[aoulr]").containsMatchIn(w) -> "K"
        Regex("^s(?!u)").containsMatchIn(w) -> "S"
        w.startsWith("th") -> "TH"
        Regex("^t(?!s)").containsMatchIn(w) -> "T"
        w.startsWith("wh") -> "W"
        else -> ""
    }
    return if (p.isEmpty() || p[0] in "AEIOU") "" else (mapOf("HH" to "h", "JH" to "j")[p] ?: p.lowercase()) + "uh"
}

/** The cue to hear: beats and "nuh" for knife, or "the letter I" for ice. In other languages, the first letter as it is written. */
fun spokenCue(word: String, english: Boolean): String {
    val clean = word.trim()
    val letter = splitLetters(clean).firstOrNull().orEmpty()
    if (!english || clean.firstOrNull()?.lowercaseChar() !in 'a'..'z') return letter
    return "${beats(clean)}. It starts with ${firstSound(clean.split(Regex("""\s+""")).first()).ifEmpty { "the letter ${letter.uppercase()}" }}."
}

// Practise my words (web/src/practice.ts). No AI, nothing sent.

/**
 * [cue]: how the person described the word. [known]: times in a row said with no hint. [last]: when it was last practised.
 * [due], [gap] and [ease] space the practice. [alone], [helped] and [missed] count for the summary. [days] are the last ones, oldest first.
 */
data class Practice(
    val cue: String = "", val known: Int = 0, val last: Long = 0, val due: Long? = null, val gap: Long = 3, val ease: Double = 2.5,
    val alone: Int = 0, val helped: Int = 0, val missed: Int = 0, val days: List<String> = emptyList(),
    val phrases: List<String> = emptyList(), val category: String? = null, val savedAt: String? = null,
) {
    val practised get() = last > 0
}
data class PracticeCard(val clue: String, val hints: List<String>)
private const val DAY = 86_400_000L
private const val DAYS_KEPT = 12

/** Five a session: overdue words first, then new ones, then the ones due soonest. */
fun practiceOrder(words: List<String>, progress: Map<String, Practice>, now: Long): List<String> =
    words.sortedBy { w -> progress[w]?.takeIf { it.practised }?.let { it.due ?: it.last } ?: now }.take(5)

private val common = setOf("that", "this", "thing", "things", "something", "with", "when", "what", "where", "your", "they", "have", "used", "like", "from", "into", "some", "person", "place")
/**
 * The saved words worth telling the on-device model about: at most 3 that share a word with what was said, or with how the
 * person described them before, start with the chosen sound, or are the kind of name asked for. Given the whole list, a small model just repeats it.
 */
fun relatedWords(saved: List<String>, cue: String, about: Map<String, Practice>, firstLetter: Char? = null, category: String? = null): List<String> {
    fun keys(text: String) = words(text.replace(hintNotes, "")).filter { it.length >= 4 && it !in common }
    val said = keys(cue).toSet()
    val before = saved.filter { w -> keys(about[w]?.cue.orEmpty()).any { it in said } }
    val names = if (category == "person" || category == "place") saved.filter { about[it]?.category == category } else emptyList()
    return (searchMyWords(saved, cue.replace(hintNotes, ""), firstLetter) + before + names).distinct().take(3)
}

private val hintNotes = Regex("""\s*\((?:it's a|starts with|has \d|prefer|may mix)[^)]*\)""")

/** Their own description with the word hidden, then beats and first sound, then half of it. With no description and no photo, the first hint is the clue. */
fun practiceCard(word: String, cue: String = "", photo: Boolean = false): PracticeCard {
    val clue = redactMyWords(cue.replace(hintNotes, "").trim(), listOf(word)).takeIf { c -> c.any { it.isLetterOrDigit() } }.orEmpty()
    val l = splitLetters(word.trim())
    val half = l.size / 2
    val hints = listOf(firstHint(word)) + if (half > 1) listOf(l.take(half).joinToString("") + "…") else emptyList()
    return if (photo || clue.isNotEmpty()) PracticeCard(clue, hints) else PracticeCard(hints.first(), hints.drop(1))
}

fun localDay(ms: Long): String = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date(ms))

/**
 * SM-2 spacing. Said with no hint: it comes back after 1 day, then 3, then longer each time. Said with a hint: tomorrow.
 * Not said: straight away. A word practised again before it was due keeps its place, so repeating doesn't push it out of reach.
 */
fun practised(before: Practice?, saidIt: Boolean, hints: Int, now: Long): Practice {
    val p = before ?: Practice()
    val alone = saidIt && hints == 0
    val short = if (alone) 0 else if (saidIt) 2 else 4
    val ease = max(1.3, p.ease + 0.1 - short * (0.08 + short * 0.02))
    val early = alone && p.known > 0 && now < (p.due ?: 0)
    val gap = when {
        early -> p.gap
        alone -> if (p.known == 0) 1 else if (p.known == 1) 3 else min(180, (p.gap * ease).roundToLong())
        else -> if (saidIt) 1 else 0
    }
    return p.copy(
        known = if (early) p.known else if (alone) p.known + 1 else 0, last = now, due = if (early) p.due else now + gap * DAY, gap = gap, ease = if (early) p.ease else ease,
        alone = p.alone + if (alone) 1 else 0, helped = p.helped + if (saidIt && !alone) 1 else 0, missed = p.missed + if (saidIt) 0 else 1,
        days = (p.days + localDay(now)).distinct().takeLast(DAYS_KEPT),
    )
}

data class SummaryRow(val word: String, val alone: Int, val helped: Int, val missed: Int, val last: String)
/** For a speech therapist: counts per word and the recent days. Only words that were practised since counting began. */
fun practiceSummary(words: List<String>, progress: Map<String, Practice>): Pair<List<SummaryRow>, List<String>> {
    val seen = words.mapNotNull { w -> progress[w]?.takeIf { it.days.isNotEmpty() }?.let { w to it } }
    return seen.map { (w, p) -> SummaryRow(w, p.alone, p.helped, p.missed, p.days.last()) }.sortedWith(compareByDescending<SummaryRow> { it.last }.thenBy { it.word }) to
        seen.flatMap { it.second.days }.distinct().sortedDescending().take(DAYS_KEPT)
}
fun summaryText(rows: List<SummaryRow>, days: List<String>): String = (listOf("My word practice", "") +
    rows.map { "${it.word}: said alone ${it.alone}, with a hint ${it.helped}, not yet ${it.missed}. Last practised ${it.last}." } +
    listOf("", "Practice days: ${days.joinToString(", ")}", "I marked each word myself. This is a record of practice at home, not a test or a diagnosis.")).joinToString("\n")

/** Words, how the person describes them and their sentences, to share or print (web/src/card.ts). */
fun cardText(words: List<String>, saved: Map<String, Practice>, note: String, day: String): String = (
    listOf("My communication card ($day)", "Made on my own device with Wordbridge.", "") + (if (note.isBlank()) emptyList() else listOf("How to help me: ${note.trim()}", "")) +
        words.flatMap { w ->
            val p = saved[w]
            listOfNotNull(if (p?.category == null) w else "$w (${p.category})", p?.cue?.ifEmpty { null }?.let { "  It means: $it" }) + p?.phrases.orEmpty().map { "  Say: $it" }
        }).joinToString("\n")

// Pictures: the pain check (web/src/board.ts)

data class PainLevel(val id: String, val icon: String, val scale: String, val label: String, val phrase: String)
data class BodyArea(val id: String, val x: Float, val y: Float, val label: String, val spoken: String)
val painLevels = tools.getJSONArray("painLevels").objects().map { PainLevel(it.getString("id"), it.getString("icon"), it.getString("scale"), it.getString("label"), it.getString("phrase")) }
/** Where the mark goes on a small figure of a person, 24 wide. */
val bodyAreas = tools.getJSONArray("bodyAreas").objects().map { val at = it.getJSONArray("at"); BodyArea(it.getString("id"), at.getDouble(0).toFloat(), at.getDouble(1).toFloat(), it.getString("label"), it.getString("spoken")) }

fun painSentence(level: PainLevel, area: BodyArea?): String =
    if (level.id == "none") "I have no pain right now." else if (area == null) "I have ${level.phrase} right now." else "I have ${level.phrase} in my ${area.spoken}."

// Talk with me (web/src/emergency.ts, simplify.ts)

val quickAnswers = tools.getJSONArray("answers").objects().map { it.getString("label") to it.getString("spoken") }
val waysToHelp = tools.getJSONArray("waysToHelp").objects().map { it.getString("title") to it.getString("detail") }
val whenStuck = tools.getJSONArray("whenStuck").strings()

/** A code or PIN in groups of three, so nobody has to repeat it from memory. Anything else stays as it is. */
fun spacedNumber(text: String): String = text.trim().replace(Regex("""\s+"""), " ").let { t ->
    if (Regex("""[0-9]{4,12}""").matches(t)) t.chunked(3).joinToString("  ·  ") { it.toList().joinToString(" ") } else t
}
/** One digit at a time. */
fun spokenNumber(text: String): String = text.trim().let { t -> if (Regex("""[0-9\s\-+()]+""").matches(t)) t.filter { it in '0'..'9' }.toList().joinToString(", ") else t }

data class Point(val icon: String, val text: String)
data class Notes(val points: List<Point>, val facts: List<Point>, val more: Boolean)
private val rules = tools.getJSONObject("simplify")
private fun rule(text: String) = Regex(text, RegexOption.IGNORE_CASE)
private val factRules = rules.getJSONArray("facts").let { a -> List(a.length()) { a.getJSONArray(it).getString(0) to rule(a.getJSONArray(it).getString(1)) } }
private val sentences = rule(rules.getString("sentences"))
private val clauses = rule(rules.getString("clauses"))
private val fillers = rule(rules.getString("fillers"))

/** Long instructions as short points with one idea each, and the doses, times and places in them. */
fun shortNotes(input: String): Notes {
    val text = input.replace(Regex("\r\n?"), "\n").trim()
    if (text.isEmpty()) return Notes(emptyList(), emptyList(), false)
    val points = text.split(sentences).map { it.trim() }.filter { it.isNotEmpty() }
        .flatMap { if (it.split(Regex("""\s+""")).size > 11) it.split(clauses) else listOf(it) }
        .map { it.replace(Regex("""\s+"""), " ").trim().replace(fillers, "").trim().replace(Regex("""^[,;:\-–—]+\s*"""), "").replace(Regex("""[,;:\-–—]+$"""), "").trim() }
        .filter { it.isNotEmpty() }.map { it.replaceFirstChar(Char::uppercase) }.distinctBy { it.lowercase() }
    return Notes(
        points.take(8).map { p -> Point(factRules.firstOrNull { it.second.containsMatchIn(p) }?.first ?: "check", p) },
        factRules.flatMap { (icon, find) -> find.findAll(text).map { Point(icon, it.value.trim()) } }.distinctBy { it.text.lowercase() }.take(8),
        points.size > 8,
    )
}

// Emergency ID (web/src/emergency.ts)

/** Field name to the words spoken before it. Kept on this device only. */
val emergencyFields = listOf(
    "Name" to "My name is", "Conditions" to "Medical condition:", "Allergies" to "Allergies:", "Medicines" to "Medications:",
    "Blood type" to "Blood type:", "Emergency contact" to "Please contact",
)
const val HELP_NOTE = "How to help me"

fun emergencySpeech(details: Map<String, String>): String =
    (listOf("Hello. I have aphasia, a language condition. I understand more than I can say. Please give me a moment and read my screen.") +
        emergencyFields.mapNotNull { (field, say) -> details[field]?.trim()?.ifEmpty { null }?.let { "$say $it." } } +
        listOfNotNull(details[HELP_NOTE]?.trim()?.ifEmpty { null })).joinToString(" ")

private val parenNote = Regex("""\([^)]*\)""")
private val phoneSpan = Regex("""\+?[0-9][0-9\s\-().]{4,}[0-9]""")
private val spaces = Regex("""\s+""")
private val hasNumber = Regex("""\p{N}""")
private val latin = Regex("[a-z]+")
private val commonWords = tools.getJSONArray("emergencyCommonWords").strings().toSet()
private enum class Hide { Name, Contact, Words, Whole }

/**
 * Private terms from Emergency ID that are also hidden before any cloud call (web/src/emergency.ts).
 * Names, contacts, medicines and allergies are hidden word by word, conditions only as a whole ("high blood pressure").
 */
fun emergencyPrivateTerms(details: Map<String, String>): List<String> {
    val out = LinkedHashSet<String>()
    fun addField(field: String, kind: Hide) {
        for (part in details[field].orEmpty().split(',', ';', '\n', '/')) {
            val chunk = part.trim().replace(spaces, " ")
            val telling = words(chunk).let { all -> if (kind == Hide.Name) all else all.filter { it !in commonWords } }
            if (chunk.length < 2 || telling.isEmpty()) continue // "None", "No known allergies"
            out += chunk
            chunk.replace(parenNote, " ").replace(spaces, " ").trim().let { if (it.length >= 2) out += it }
            // Two letters are enough in scripts such as Chinese, but not in "Jo" or "Li".
            if (kind != Hide.Whole) out += telling.filter { !hasNumber.containsMatchIn(it) && it.length >= (if (latin.matches(it)) 3 else 2) }
            if (kind == Hide.Name || kind == Hide.Contact) for (phone in phoneSpan.findAll(chunk)) {
                val digits = phone.value.filter { it in '0'..'9' }
                out += phone.value
                // The same number is often said without its country or area code.
                if (digits.length >= 10) { out += digits.takeLast(10); out += digits.takeLast(7) }
            }
        }
    }
    addField("Name", Hide.Name); addField("Emergency contact", Hide.Contact); addField("Medicines", Hide.Words)
    addField("Allergies", Hide.Words); addField("Conditions", Hide.Whole)
    return out.toList()
}

// Back up my words (web/src/backup.ts): one locked file that the web, iPhone and Android apps can all open.

/** One saved word with everything about it. [photo] is a small picture, as the bytes of its file. */
data class Entry(val word: String, val about: Practice, val photo: ByteArray? = null)
class BackupException(message: String) : Exception(message)
private const val INVALID = "That file isn't a Wordbridge backup, or it is damaged. Nothing was changed."
private const val LOCKED = "That passphrase doesn't open this backup. Check it and try again. Nothing was changed."
private const val ITERATIONS = 600_000

private fun base64(b: ByteArray) = Base64.getEncoder().encodeToString(b)
private fun cipher(mode: Int, passphrase: String, salt: ByteArray, iv: ByteArray, iterations: Int): Cipher {
    // The same words typed on another keyboard can be other characters, so é is always one character here.
    val words = Normalizer.normalize(passphrase.trim(), Normalizer.Form.NFKC).toCharArray()
    val key = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(PBEKeySpec(words, salt, iterations, 256)).encoded
    return Cipher.getInstance("AES/GCM/NoPadding").apply { init(mode, SecretKeySpec(key, "AES"), GCMParameterSpec(128, iv)) }
}

fun sealBackup(entries: List<Entry>, passphrase: String): String {
    if (passphrase.trim().length < 8) throw BackupException("Use a passphrase of 8 letters or more.")
    val list = JSONArray(entries.map { e ->
        val p = e.about
        val meta = JSONObject().putOpt("category", p.category).putOpt("cue", p.cue.ifEmpty { null }).putOpt("savedAt", p.savedAt)
        if (p.phrases.isNotEmpty()) meta.put("phrases", JSONArray(p.phrases))
        if (p.practised) meta.put("practice", practiceJson(p))
        e.photo?.let { meta.put("photo", "data:image/jpeg;base64,${base64(it)}") }
        JSONObject().put("word", e.word).put("meta", meta)
    })
    val salt = ByteArray(16).also(SecureRandom()::nextBytes)
    val iv = ByteArray(12).also(SecureRandom()::nextBytes)
    val data = cipher(Cipher.ENCRYPT_MODE, passphrase, salt, iv, ITERATIONS).doFinal(JSONObject().put("entries", list).toString().toByteArray())
    return JSONObject().put("format", "wordbridge-backup").put("version", 1).put("kdf", "PBKDF2-SHA-256").put("iterations", ITERATIONS).put("cipher", "AES-256-GCM")
        .put("salt", base64(salt)).put("iv", base64(iv)).put("data", base64(data)).toString()
}

fun openBackup(file: String, passphrase: String): List<Entry> {
    val salt: ByteArray; val iv: ByteArray; val data: ByteArray; val iterations: Int
    try {
        val box = JSONObject(file)
        iterations = box.getInt("iterations")
        require(box.getString("format") == "wordbridge-backup" && box.getInt("version") == 1 && iterations in 100_000..5_000_000)
        fun bytes(name: String) = Base64.getDecoder().decode(box.getString(name))
        salt = bytes("salt"); iv = bytes("iv"); data = bytes("data")
        require(salt.size == 16 && iv.size == 12 && data.size >= 16)
    } catch (_: JSONException) { throw BackupException(INVALID) } catch (_: IllegalArgumentException) { throw BackupException(INVALID) }
    val text = try { String(cipher(Cipher.DECRYPT_MODE, passphrase, salt, iv, iterations).doFinal(data)) } catch (_: GeneralSecurityException) { throw BackupException(LOCKED) }
    return readEntries(text)
}

private val isDay = Regex("""\d{4}-\d\d-\d\d""")
/** Checks the opened contents. One wrong entry refuses the whole file. */
fun readEntries(json: String): List<Entry> = try {
    val list = JSONObject(json).getJSONArray("entries").objects()
    require(list.size <= 20_000)
    list.map { e ->
        val word = e.getString("word")
        val meta = e.getJSONObject("meta")
        require(word.isNotEmpty() && word.length <= 5000 && word == word.trim().lowercase())
        val category = meta.optString("category").ifEmpty { null }
        require(category == null || Category.entries.any { it.name == category })
        val savedAt = meta.optString("savedAt").ifEmpty { null }
        require(savedAt == null || isDay.matches(savedAt))
        val phrases = meta.optJSONArray("phrases")?.strings().orEmpty()
        require(phrases.size <= 200 && phrases.all { it.isNotBlank() && it.length <= 5000 })
        val cue = meta.optString("cue"); require(cue.length <= 5000)
        val photo = meta.optString("photo").ifEmpty { null }?.let {
            require(it.length <= 5_000_000 && Regex("""data:image/(?:jpeg|png|webp);base64,.+""").matches(it)); Base64.getDecoder().decode(it.substringAfter(','))
        }
        Entry(word, (meta.optJSONObject("practice")?.let(::readPractice) ?: Practice()).copy(cue = cue, phrases = phrases, category = category, savedAt = savedAt), photo)
    }.also { all -> require(all.distinctBy { it.word }.size == all.size) }
} catch (_: JSONException) { throw BackupException(INVALID) } catch (_: IllegalArgumentException) { throw BackupException(INVALID) }

fun practiceJson(p: Practice): JSONObject = JSONObject().put("known", p.known).put("last", p.last).putOpt("due", p.due).put("gap", p.gap).put("ease", p.ease)
    .put("alone", p.alone).put("helped", p.helped).put("missed", p.missed).put("days", JSONArray(p.days))
/** Also reads what earlier versions saved, which has only known and last. */
fun readPractice(o: JSONObject): Practice {
    fun count(name: String) = o.optInt(name).also { require(it >= 0) }
    val days = o.optJSONArray("days")?.strings().orEmpty()
    require(days.size <= 50 && days.all(isDay::matches))
    val ease = o.optDouble("ease", 2.5)
    require(ease.isFinite() && ease > 0)
    return Practice(known = count("known"), last = o.optLong("last").also { require(it >= 0) }, due = if (o.has("due")) o.getLong("due") else null, gap = o.optLong("gap", 3).also { require(it >= 0) }, ease = ease,
        alone = count("alone"), helped = count("helped"), missed = count("missed"), days = days)
}

/** What a backup says about a word wins, except for practice done since. */
fun merged(mine: Practice?, backup: Practice): Practice =
    if (mine == null || mine.last <= backup.last) backup.copy(cue = backup.cue.ifEmpty { mine?.cue.orEmpty() }, phrases = (mine?.phrases.orEmpty() + backup.phrases).distinct())
    else mine.copy(cue = backup.cue.ifEmpty { mine.cue }, phrases = (mine.phrases + backup.phrases).distinct(), category = backup.category ?: mine.category, savedAt = backup.savedAt ?: mine.savedAt)
