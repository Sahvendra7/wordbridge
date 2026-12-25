package app.wordbridge.hybrid

import org.json.JSONArray
import org.json.JSONObject
import java.text.Normalizer
import kotlin.math.exp
import kotlin.math.ln
import kotlin.math.sqrt

// The rules shared with web/src and ios/WordbridgeCore. No Android classes here, so every rule is tested.

internal fun shared(name: String): String =
    checkNotNull(object {}.javaClass.getResourceAsStream("/wordbridge/$name")) { "missing shared file $name" }
        .bufferedReader().use { it.readText() }
internal fun JSONArray.strings() = List(length()) { getString(it) }

// Prompt (web/src/prompt.ts)

val promptTemplate: String = shared("prompt.txt")

enum class Category { thing, person, place, food, action, feeling, medicine }

fun fillPrompt(cue: String, myWords: List<String> = emptyList(), rejected: List<String> = emptyList(), close: List<String> = emptyList(), found: List<String> = emptyList()): String = buildString {
    append(promptTemplate.replace("{cue}", cue))
    if (myWords.isNotEmpty()) append("\nWords this person often needs: ${myWords.joinToString(", ")}.")
    if (found.isNotEmpty()) append("\nWords they found earlier in this conversation: ${found.joinToString(", ")}. The new word may be about the same topic.")
    if (rejected.isNotEmpty()) append("\nThey already rejected: ${rejected.joinToString(", ")}. Do not suggest these again.")
    if (close.isNotEmpty()) append("\nTheir word is close to \"${close.joinToString("\", \"")}\" but is not it: suggest other whole words with a similar meaning or sound (not parts of it).")
}

enum class Beats(val label: String, val note: String) { One("1 beat", "(has 1 syllable)"), Two("2 beats", "(has 2 syllables)"), More("3+ beats", "(has 3 or more syllables)") }

/** The language the person speaks: what the voice, the microphone and the guesses use. */
enum class Language(val label: String, val tag: String, val note: String?) {
    English("English", "en-US", null),
    Mixed("I mix languages", "en-IN", "(may mix languages or code-switch; reply with everyday words in the same language)"),
    Hindi("Hindi / Hinglish (हिन्दी)", "hi-IN", "(prefer everyday Hindi or Hinglish words)"),
    Spanish("Spanish (Español)", "es-ES", "(prefer everyday Spanish words)"),
    Arabic("Arabic (العربية)", "ar-SA", "(prefer everyday spoken Arabic words)"),
    Japanese("Japanese (日本語)", "ja-JP", "(prefer everyday Japanese words with simple hiragana reading)"),
    Chinese("Chinese (中文)", "zh-CN", "(prefer everyday Mandarin Chinese words)");
    val english get() = tag.startsWith("en")
}

fun composeCue(text: String, category: Category? = null, firstLetter: Char? = null, beats: Beats? = null, language: Language = Language.English): String = listOfNotNull(
    text.trim().ifEmpty { null },
    category?.let { "(it's a ${it.name})" },
    firstLetter?.let { "(starts with \"${it.uppercaseChar()}\")" },
    beats?.note, language.note,
).joinToString(" ")

/** The cue as the person gave it. The language note is for the model, not something they said. */
fun ownWords(cue: String): String = Language.entries.mapNotNull { it.note }.fold(cue) { c, note -> c.replace(note, "") }.trim()

// Parse and first-letter check (web/src/parse.ts)

private val bullet = Regex("""^\s*(?:[-*•]+|\d+[.):])\s*""")
private val prose = Regex("""^(here are|sure|certainly|possible words|suggestions|candidates)\b""")

/** Model text to at most 5 clean, unique, lower-case candidates. */
fun parseCandidates(text: String): List<String> = text.lines().map {
    it.replace(bullet, "")
        .replace(Regex("[*_`~]+"), "")
        .replace(Regex("""\s+(?:—|–|-|:)\s+.+$"""), "")
        .replace(Regex("""^["'“”‘’]+|[."'“”‘’]+$"""), "")
        .trim().lowercase()
}.filter { it.isNotEmpty() && !prose.containsMatchIn(it) }.distinct().take(5)

/** Words with the chosen first sound come first, then those with the chosen beats; the model does not always obey them. */
fun rankByHints(words: List<String>, letter: Char?, beats: Beats?): List<String> = words.sortedByDescending { w ->
    (if (letter == null || matchesFirstSound(w, letter)) 2 else 0) +
        (if (beats == null || syllableCounts(w).any { n -> when (beats) { Beats.One -> n == 1; Beats.Two -> n == 2; Beats.More -> n >= 3 } }) 1 else 0)
}

// Route (web/src/route.ts)

enum class Route { DeviceOnly, Hybrid, CloudOnly }

/** A hybrid call can reach the cloud by itself, so it needs standing consent, and a prompt holding My words is device-only. Null: nothing may run. */
fun guessRoute(consent: Boolean, online: Boolean, modelReady: Boolean, hasMyWords: Boolean): Route? = when {
    modelReady -> if (hasMyWords || !consent) Route.DeviceOnly else Route.Hybrid
    consent && online -> Route.Hybrid
    else -> null
}

enum class CloudMode { Ask, Always, Never }
enum class AfterNotIt { Escalate, Confirm, DescribeAgain, Offline }

/** One cloud rescue per word. */
fun nextAfterNotIt(rescued: Boolean, mode: CloudMode, online: Boolean): AfterNotIt = when {
    rescued || mode == CloudMode.Never -> AfterNotIt.DescribeAgain
    !online -> AfterNotIt.Offline
    mode == CloudMode.Always -> AfterNotIt.Escalate
    else -> AfterNotIt.Confirm
}

fun addingCue(cue: String, parts: List<String>): List<String> = if (parts.lastOrNull() == cue) parts else parts + cue

// Whole-word matching and My words (web/src/mywords.ts)

private fun nfc(s: String): String = Normalizer.normalize(s, Normalizer.Form.NFC)
private val nonWord = Regex("""[^\p{L}\p{M}\p{N}]+""")
internal fun words(s: String): List<String> = s.lowercase().split(nonWord).filter { it.isNotEmpty() }
private val unspaced = Regex("""[\p{IsHan}\p{IsHiragana}\p{IsKatakana}\p{IsThai}\p{IsLao}\p{IsKhmer}\p{IsMyanmar}]""")
private val phoneOnly = Regex("""[0-9\s\-().+]+""")
private val arabic = Regex("""\p{IsArabic}""")

/**
 * Regex for a word or phrase as a whole word, any case or punctuation ("" if it has no letters), for NFC text.
 * Scripts written without spaces have no word boundaries, so there it matches anywhere: hiding too much is the safe side.
 */
fun wholeWord(word: String): String {
    val n = nfc(word)
    val parts = words(n) // letters, marks and digits only, so nothing to escape
    if (parts.isEmpty()) return ""
    // A phone number, however it is spaced and with or without its country code.
    val digits = n.filter { it in '0'..'9' }
    if (digits.length >= 6 && phoneOnly.matches(n)) return """(?<![\p{L}\p{M}\p{N}])(?:\+?[0-9]{1,3}[^\p{L}\p{M}\p{N}]{0,3})?""" +
        digits.toList().joinToString("""[^\p{L}\p{M}\p{N}]{0,3}""") + """(?![\p{L}\p{M}\p{N}])"""
    if (unspaced.containsMatchIn(n)) return parts.joinToString("""[^\p{L}\p{M}\p{N}]*""")
    // Arabic joins "and/to/by/the" to the next word. Hindi may join the honorific "ji" to a name.
    val joined = if (arabic.containsMatchIn(n)) "[وفبكل]{0,3}(?:ال)?" else ""
    // shortcut: regular plurals only (knifes, boxes); irregular ones like "knives" are not matched.
    return """(?<![\p{L}\p{M}\p{N}])""" + joined + parts.joinToString("""[^\p{L}\p{M}\p{N}]+""") + """(?:e?s|जी)?(?![\p{L}\p{M}\p{N}])"""
}

private fun savedWords(mine: List<String>): Regex? =
    mine.sortedByDescending { it.length }.map(::wholeWord).filter { it.isNotEmpty() } // longest first: "meera sharma" before "meera"
        .takeIf { it.isNotEmpty() }?.let { Regex(it.joinToString("|"), RegexOption.IGNORE_CASE) }

/** Drops anything that is or contains a saved word: on-device guesses can echo My words, and those must not reach the cloud. */
fun withoutMyWords(items: List<String>, mine: List<String>): List<String> {
    val re = savedWords(mine) ?: return items
    return items.filterNot { re.containsMatchIn(nfc(it)) }
}

/** Replaces saved words in text bound for the cloud with "…". */
fun redactMyWords(text: String, mine: List<String>): String = savedWords(mine)?.replace(nfc(text), "…") ?: text

/** No-AI fallback: words starting with the chosen letter or sharing a word with the cue. */
fun searchMyWords(saved: List<String>, cue: String, firstLetter: Char? = null): List<String> {
    val cueWords = words(cue).toSet()
    return saved.filter { w -> (firstLetter != null && matchesFirstSound(w, firstLetter)) || words(w).any { it in cueWords } }.take(5)
}

/** Saved words that fit what is being typed: the word itself is started, or it shares a word with the text. */
fun liveMatches(saved: List<String>, draft: String): List<String> {
    val last = words(draft).lastOrNull()?.takeIf { it.length >= 2 } ?: return emptyList()
    return (saved.filter { w -> words(w).any { it.startsWith(last) } } + searchMyWords(saved, draft)).distinct().take(3)
}

// What each route may send. The privacy rule lives here so it is tested.

/** Only a device-only prompt may carry My words, or the words found earlier. */
fun guessPrompt(cue: String, route: Route, myWords: List<String>, rejected: List<String>, close: List<String> = emptyList(), found: List<String> = emptyList()): String =
    if (route == Route.DeviceOnly) fillPrompt(cue, myWords, rejected, close, found)
    else fillPrompt(redactMyWords(cue, myWords), rejected = withoutMyWords(rejected, myWords), close = withoutMyWords(close, myWords))

/** One cloud request. The preview shows these fields and Send passes this same [prompt]. */
data class CloudRequest(val prompt: String, val shown: List<Pair<String, String>>, val hidden: Boolean, val phraseFor: String? = null, val message: MessageRequest? = null)

fun rescueRequest(parts: List<String>, myWords: List<String>, rejected: List<String>, close: List<String> = emptyList()): CloudRequest {
    val raw = parts.joinToString(" … ")
    val said = redactMyWords(raw, myWords)
    val turnedDown = withoutMyWords(rejected, myWords)
    val near = withoutMyWords(close, myWords)
    return CloudRequest(
        prompt = fillPrompt(said, rejected = turnedDown, close = near),
        shown = listOf("What you said" to said, "Turned down" to turnedDown.joinToString(", "), "Close to your word" to near.joinToString(", ")).filter { it.second.isNotEmpty() },
        hidden = said != nfc(raw) || turnedDown.size != rejected.size || near.size != close.size,
    )
}

// Sentences (web/src/phrases.ts)

/** Stands in for a private word: the cloud writes around this blank and this device puts the word back. */
const val BLANK = "[word]"

fun phraseRequest(word: String, context: String, myWords: List<String>): CloudRequest {
    val cleanWord = word.trim()
    val cleanContext = nfc(context.trim())
    val privateWord = redactMyWords(cleanWord, myWords) != nfc(cleanWord)
    val safeWord = if (privateWord) BLANK else cleanWord
    val safeContext = redactMyWords(cleanContext, myWords)
    val prompt = listOfNotNull(
        "A person with word-finding difficulty just found the word they needed: \"$safeWord\".",
        if (safeContext.isEmpty()) null else "Context from what they described: \"$safeContext\".",
        if (privateWord) "The word itself is private. Write $BLANK exactly where it belongs in each sentence." else null,
        "Use only what they said above. Do not invent events, people, symptoms, or medical details: they will say these sentences as their own. Never tell anyone to take a medicine.",
        "Help them use this word naturally in conversation. Reply in this exact plain-text format (no markdown, no extra commentary):",
        "SHORT: <one very short, clear sentence using the word>",
        "POLITE: <one polite everyday sentence using the word>",
        "DETAILED: <one slightly more detailed sentence using the word>",
        "BACKUP: <one simple plain-language way to express the same idea if they forget the word again>",
        "FOLLOWUPS: <2 or 3 likely follow-up words the listener might ask about, separated by commas>",
    ).joinToString("\n")
    return CloudRequest(prompt, listOf("Word" to safeWord, "What you said" to safeContext).filter { it.second.isNotEmpty() },
        hidden = privateWord || safeContext != cleanContext, phraseFor = cleanWord)
}

data class Phrases(val sentences: List<String>, val backup: String, val next: List<String>)

/** Three sentences, a way round the word, and words that may come next. If a private word's blank was lost, a local sentence is used instead. */
fun parsePhrases(text: String, word: String, hidden: Boolean): Phrases {
    val lines = text.lines().map { it.replace(bullet, "").replace(Regex("[*_`]+"), "").trim() }
    fun got(key: String) = lines.firstOrNull { it.startsWith("$key:", ignoreCase = true) }?.substringAfter(":")?.trim()?.trim('"', '\'', '“', '”').orEmpty()
    fun fill(t: String) = t.replace(BLANK, word, ignoreCase = true)
    fun sentence(key: String, fallback: String) = got(key).let { if (it.isNotEmpty() && (!hidden || it.contains(BLANK, ignoreCase = true))) fill(it) else fallback }
    return Phrases(
        listOf(sentence("SHORT", "I mean $word."), sentence("POLITE", "Could you please help me with $word?"), sentence("DETAILED", "I was trying to say “$word” earlier.")).distinct(),
        fill(got("BACKUP")).ifEmpty { "The word I want is $word." },
        fill(got("FOLLOWUPS")).split(',', ';', '•', '|').map { it.trim().lowercase() }.filter { it.isNotEmpty() }.distinct().take(3),
    )
}

// Write a message (web/src/message.ts)

private val messageTemplate: String = shared("message-prompt.txt")

/** [names] stays on this device: the prompt has [word1], [word2]… in their place. */
data class MessageRequest(val prompt: String, val words: String, val said: String, val names: List<String>)
data class MessageOption(val label: String, val text: String, val addedNumber: Boolean)

/** Pass no saved words for a device-only request. */
fun messageRequest(text: String, myWords: List<String>): MessageRequest {
    val clean = text.trim().replace(Regex("\\s+"), " ")
    val names = mutableListOf<String>()
    val said = savedWords(myWords)?.replace(nfc(clean)) { found ->
        if (names.none { it.equals(found.value, ignoreCase = true) }) names += found.value
        "[word${names.indexOfFirst { it.equals(found.value, ignoreCase = true) } + 1}]"
    } ?: clean
    // With nothing hidden, the line about brackets only makes a small on-device model invent some.
    val ask = if (names.isEmpty()) messageTemplate.replace(Regex("Square brackets.*\n"), "") else messageTemplate
    return MessageRequest(ask.replace("{words}", said), clean, said, names)
}
fun cloudRequest(r: MessageRequest) = CloudRequest(r.prompt, listOf("Your words" to r.said), r.names.isNotEmpty(), message = r)

private fun numbers(t: String) = Regex("""\p{Nd}+""").findAll(t).map { it.value }.toSet()

/** Up to three messages. One that lost a hidden name, or made one up, would say the wrong thing, so it is dropped. So is one that only repeats their words. */
fun parseMessages(text: String, r: MessageRequest): List<MessageOption> {
    val lines = text.lines().map { it.replace(Regex("""^[\s\-*•#]+"""), "").replace("*", "") }
    return listOf("Short", "Friendly", "Polite").mapNotNull { label ->
        val got = lines.firstOrNull { it.startsWith("$label:", ignoreCase = true) }?.substringAfter(":")?.trim()?.trim('"', '“', '”')?.trim().orEmpty()
        if (got.isEmpty() || r.names.indices.any { !got.contains("[word${it + 1}]", ignoreCase = true) }) return@mapNotNull null
        val full = r.names.foldIndexed(got) { i, t, name -> t.replace("[word${i + 1}]", name, ignoreCase = true) }.replaceFirstChar { it.uppercase() }
        if ("[" in full && "[" !in r.words) null
        else MessageOption(label, full, addedNumber = (numbers(full) - numbers(r.words)).isNotEmpty())
    }.distinctBy { it.text }.filter { letters(it.text) != letters(r.words) }
}

private fun letters(t: String) = t.lowercase().replace(Regex("""[^\p{L}\p{M}\p{N}]+"""), "")

// Safety (web/src/safety.ts, safetyMl.ts and withoutPauses in phonetics.ts)

/** Health: the model thinks the description sounds medical but can't tell how urgent it is. */
enum class SafetyLevel { None, Medicine, Health, Emergency }

private val terms = JSONObject(shared("safety-terms.json"))
private fun termsRegex(key: String): Regex = Regex(
    terms.getJSONArray(key).strings().map { w -> if (w.all(Char::isDigit)) """(?<!\d)$w(?!\d)""" else wholeWord(w) }
        .filter { it.isNotEmpty() }.joinToString("|"), RegexOption.IGNORE_CASE)
private val emergencyTerms = termsRegex("emergency")
private val medicineTerms = termsRegex("medicine")
private val drugs: Set<String> = JSONObject(shared("drugLexicon.json")).getJSONArray("drugs").strings().toSet()

private val pauseRules = JSONObject(shared("pause-rules.json")).getJSONArray("rules").let { a ->
    List(a.length()) { Regex(a.getJSONArray(it).getString(0), RegexOption.IGNORE_CASE) to a.getJSONArray(it).getString(1) }
}
/** The cue without "...", fillers ("um", "you know") and words said twice in a row. */
fun withoutPauses(text: String): String = pauseRules.fold(text) { t, (find, put) -> find.replace(t, put) }

fun assessSafety(cue: String, category: Category? = null): SafetyLevel {
    val text = nfc(cue).lowercase().replace('’', '\'').replace(Regex("""\bice cream\b"""), "")
    // Words are looked for with and without the pauses, so cleaning can add a warning but never take one away.
    val smooth = withoutPauses(text)
    val texts = setOf(text, smooth)
    return when {
        texts.any(emergencyTerms::containsMatchIn) -> SafetyLevel.Emergency
        category == Category.medicine || texts.any(medicineTerms::containsMatchIn) || texts.any { it.split(Regex("[^a-z]+")).any(drugs::contains) } -> SafetyLevel.Medicine
        safetyProbability(smooth) >= model.getDouble("threshold") -> SafetyLevel.Medicine
        multilingualScore(smooth) > 0 -> SafetyLevel.Health
        else -> SafetyLevel.None
    }
}

private val model = JSONObject(shared("safetyModel.json"))
private val modelFeatures = model.getJSONObject("features")
private val modelPatterns = model.getJSONObject("patterns").let { p -> p.keys().asSequence().associateWith { Regex(p.getString(it)) } }
private val stopwords = model.getJSONArray("stopwords").strings().toSet()

private fun features(text: String): Map<String, Double> {
    val low = text.lowercase().replace(Regex("""\bice cream\b"""), " ").replace(Regex("""\b(?:subject|message)\s*:"""), " ")
    fun has(name: String, s: String) = modelPatterns.getValue(name).containsMatchIn(s)
    val counts = HashMap<String, Double>()
    fun bump(name: String, by: Double = 1.0) { counts[name] = (counts[name] ?: 0.0) + by }
    if (has("dosage", low)) bump("m:dosage_unit", 2.0)
    if (has("inn", low)) bump("m:inn_stem", 2.0)
    if (has("intent", low)) bump("m:med_intent", 2.0)
    if (has("definition", low.trim())) bump("m:def_style", 2.0)
    if ('?' in text) bump("m:question")
    val words = low.replace(modelPatterns.getValue("dosage"), " __dosage_unit__ ").split(Regex("[^a-z_]+")).filter { it.length >= 2 && it !in stopwords }
    words.forEachIndexed { i, w ->
        bump("w:$w")
        if (i + 1 < words.size) bump("b:${w}_${words[i + 1]}")
        if (w.length >= 4 && !w.startsWith("__")) for (n in 4..5) "<$w>".windowed(n).forEach { bump("c:$it") }
    }
    return counts
}

/** English, learned from written medical questions. */
internal fun safetyProbability(text: String): Double {
    val known = features(text).mapNotNull { (name, n) -> modelFeatures.optJSONArray(name)?.let { (1 + ln(n)) * it.getDouble(0) to it.getDouble(1) } }
    if (known.isEmpty()) return 0.0
    val size = sqrt(known.sumOf { (value, _) -> value * value }).let { if (it == 0.0) 1.0 else it }
    return 1 / (1 + exp(-(model.getDouble("bias") + known.sumOf { (value, weight) -> value / size * weight })))
}

private val letters = Regex("""[\p{L}\p{M}]+""")
/** Words, word pairs and short letter runs in any script. Must match pieces() in web/src/safetyMl.ts. */
internal fun pieces(text: String): Set<String> {
    val tokens = letters.findAll(Normalizer.normalize(text, Normalizer.Form.NFKC).lowercase()).map { it.value }.toList()
    val out = HashSet<String>()
    fun runs(s: String, sizes: IntRange) {
        val chars = s.codePoints().toArray()
        for (n in sizes) for (j in 0..chars.size - n) out += String(chars, j, n)
    }
    tokens.forEachIndexed { i, t ->
        if (t.any { it in '\u3040'..'\u30ff' || it in '\u3400'..'\u9fff' }) return@forEachIndexed runs(t, 1..3)
        out += "<$t>"
        runs("<$t>", 3..5)
        if (i + 1 < tokens.size) out += "$t ${tokens[i + 1]}"
    }
    return out
}

/** Six languages, learned from short spoken descriptions. Above 0 means it sounds like a medicine, a symptom or an emergency. */
internal fun multilingualScore(cue: String): Double {
    val m = model.optJSONObject("multilingual") ?: return Double.NEGATIVE_INFINITY
    val weights = m.getJSONObject("weights")
    val known = pieces(cue).filter(weights::has).map(weights::getDouble)
    return if (known.isEmpty()) Double.NEGATIVE_INFINITY else m.getDouble("bias") + known.sum() / sqrt(known.size.toDouble())
}

// Picture board (shared/board.json)

data class Tile(val icon: String, val label: String, val spoken: String, val urgent: Boolean, val cue: String)
data class Pack(val label: String, val icon: String, val tiles: List<Tile>)

val boardPacks: List<Pack> by lazy {
    JSONArray(shared("board.json")).let { a -> List(a.length()) { a.getJSONObject(it) } }.map { p ->
        val t = p.getJSONArray("tiles")
        Pack(p.getString("label"), p.getString("icon"), List(t.length()) { t.getJSONObject(it) }.map { Tile(it.getString("icon"), it.getString("label"), it.getString("spoken"), it.optBoolean("urgent"), it.optString("cue")) })
    }
}

private val icons by lazy { JSONObject(shared("icons.json")) }
/** Soft layer, line and solid drawing of an icon (shared/icons.json), or nothing for a name that isn't there. */
fun iconLayers(name: String): List<String> = icons.optJSONArray(name)?.strings().orEmpty()
