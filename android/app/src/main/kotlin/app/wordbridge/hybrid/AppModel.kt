package app.wordbridge.hybrid

import android.app.Application
import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.Uri
import android.os.Build
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.ImageDecoder
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.core.content.edit
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.google.firebase.ai.type.QuotaExceededException
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.UUID

enum class Screen { Home, Guesses, Preview, Word, Talk, Pictures, MyWords, Card, Emergency, Settings, Message, Practice, Summary }

/** One word lookup plus the person's settings. The routing and privacy rules are in Core.kt (tested). */
class AppModel(app: Application) : AndroidViewModel(app) {
    private val ai = AiService()
    val speaker = Speaker(app)
    val listener = Listener(app)

    var screen by mutableStateOf(Screen.Home)
    var online by mutableStateOf(false); private set
    var model by mutableStateOf(ModelState.Checking); private set

    // Settings and saved words: private storage on this device, left out of backups.
    private val prefs = app.getSharedPreferences("wordbridge", Context.MODE_PRIVATE)
    var cloudMode by mutableStateOf(CloudMode.entries.firstOrNull { it.name == prefs.getString("cloudMode", null) } ?: CloudMode.Ask); private set
    var words by mutableStateOf(prefs.getString("words", null)?.let { JSONArray(it) }?.let { a -> List(a.length()) { a.getString(it) } } ?: emptyList()); private set
    var emergency by mutableStateOf(prefs.getString("emergency", null)?.let { JSONObject(it) }?.let { o -> o.keys().asSequence().associateWith { o.getString(it) } } ?: emptyMap()); private set
    /** How the person described each saved word, and how practice is going. */
    var progress by mutableStateOf(prefs.getString("practice", null)?.let { JSONObject(it) }?.let { o -> o.keys().asSequence().associateWith { w -> readSaved(o.getJSONObject(w)) } } ?: emptyMap()); private set
    /** The person's own photos of saved words: small files in private storage, never sent. */
    private val photoDir = File(app.filesDir, "photos")
    private fun photoFile(word: String) = File(photoDir, "${UUID.nameUUIDFromBytes(word.toByteArray())}.jpg")
    var photos by mutableStateOf(emptyMap<String, ImageBitmap>()); private set
    /** A line for the people the person talks with, printed on their card. */
    var cardNote by mutableStateOf(prefs.getString("cardNote", null).orEmpty()); private set
    var language by mutableStateOf(Language.entries.firstOrNull { it.name == prefs.getString("language", null) } ?: Language.English); private set
    var aiNote by mutableStateOf(prefs.getBoolean("aiNote", false)); private set

    // The current lookup: in memory only, cleared when it ends.
    var text by mutableStateOf("")
    var category by mutableStateOf<Category?>(null)
    var letter by mutableStateOf<Char?>(null)
    var beats by mutableStateOf<Beats?>(null)
    /** Guesses as clues: first sound, then letters, then the word. How far each word has been opened. */
    var clues by mutableStateOf(false); private set
    var opened by mutableStateOf(emptyMap<String, Int>()); private set
    var guesses by mutableStateOf(emptyList<String>()); private set
    var source by mutableStateOf(""); private set
    var picked by mutableStateOf<String?>(null)
    var closing by mutableStateOf(false)
    var busy by mutableStateOf<String?>(null); private set
    var message by mutableStateOf<String?>(null); private set
    var canAskCloud by mutableStateOf(false); private set
    var pending by mutableStateOf<CloudRequest?>(null); private set
    var found by mutableStateOf(""); private set
    var phrases by mutableStateOf<Phrases?>(null); private set
    /** The last words found in this conversation: in memory only, given only to the model on this device. */
    var earlier by mutableStateOf(emptyList<String>()); private set

    var msg by mutableStateOf("")
    var messages by mutableStateOf(emptyList<MessageOption>()); private set
    var messageWords by mutableStateOf(""); private set
    var messageOnDevice by mutableStateOf(false); private set

    var session by mutableStateOf(emptyList<String>()); private set
    var at by mutableStateOf(0); private set
    var hints by mutableStateOf(0); private set
    var revealed by mutableStateOf(false); private set
    var said by mutableStateOf(false); private set

    /** Every description in this lookup. State, so the safety notice and "Start a new word" follow it. */
    private var parts by mutableStateOf(emptyList<String>())
    val started: Boolean get() = parts.isNotEmpty() && busy == null
    private var rejected = emptyList<String>()
    private var close = emptyList<String>()
    private var rescued = false
    /** Changes when a lookup ends, so an answer that arrives later is dropped. */
    private var lookup = 0

    private val network = app.getSystemService(ConnectivityManager::class.java)
    private val watcher = object : ConnectivityManager.NetworkCallback() {
        override fun onCapabilitiesChanged(n: Network, c: NetworkCapabilities) { online = c.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED) }
        override fun onLost(n: Network) { online = false }
    }

    init {
        speaker.use(language); listener.language = language
        network.registerDefaultNetworkCallback(watcher)
        checkModel()
        viewModelScope.launch {
            val saved = withContext(Dispatchers.IO) { words.mapNotNull { w -> BitmapFactory.decodeFile(photoFile(w).path)?.let { w to it.asImageBitmap() } } }
            photos = saved.toMap() + photos
        }
    }
    override fun onCleared() { network.unregisterNetworkCallback(watcher); speaker.close(); listener.close() }

    private fun checkModel() = viewModelScope.launch {
        model = try { ai.status() } catch (e: CancellationException) { throw e } catch (_: Exception) { ModelState.Unavailable }
    }
    fun downloadModel() {
        if (model != ModelState.Downloadable) return
        model = ModelState.Downloading
        viewModelScope.launch {
            try { ai.download() } catch (e: CancellationException) { throw e } catch (_: Exception) {}
            checkModel()
        }
    }

    val safety: SafetyLevel get() = assessSafety((parts + text).joinToString(" "), category)
    val canClose: Boolean get() = model == ModelState.Ready && guesses.size > 1
    val willAskCloud: AfterNotIt get() = nextAfterNotIt(rescued, cloudMode, online)
    val status: String get() = when {
        model == ModelState.Ready -> "Finds words on this device"
        !online -> "Offline. My words and the tools above still work."
        cloudMode == CloudMode.Ask -> "Uses Cloud help, and asks you first"
        cloudMode == CloudMode.Always -> "Uses Cloud help"
        else -> "Nothing leaves this device. Only My words are searched."
    }

    private fun related() = relatedWords(words, parts.joinToString(" "), progress, letter, category?.name)
    /** Every private word to hide before any cloud call: My words plus Emergency ID details. */
    private fun privateWords(): List<String> = (words + emergencyPrivateTerms(emergency)).distinct()
    fun find() {
        val cue = composeCue(text, category, letter, beats, language)
        if (cue.isEmpty()) { message = "Say or type something about the word first."; return }
        if (busy != null) return
        listener.stop()
        message = null
        parts = addingCue(cue, parts)
        when (val route = guessRoute(cloudMode == CloudMode.Always, online, model == ModelState.Ready, words.isNotEmpty())) {
            null -> {
                val mine = searchMyWords(words, cue, letter)
                when {
                    mine.isNotEmpty() -> show(mine, "From My words. Nothing sent.")
                    willAskCloud == AfterNotIt.Confirm -> preview(rescue())
                    else -> message = if (cloudMode == CloudMode.Never) "Nothing in My words matches. Try another way to say it, or turn on Cloud help in Settings."
                        else if (!online) "No connection, and nothing in My words matches. Try describing it another way."
                        else "Try describing it another way."
                }
            }
            else -> ask(guessPrompt(cue, route, if (route == Route.DeviceOnly) related() else privateWords(), rejected, close, earlier), route)
        }
    }

    fun notIt() {
        turnDown(guesses)
        when (willAskCloud) {
            AfterNotIt.Escalate -> send(rescue())
            AfterNotIt.Confirm -> preview(rescue())
            AfterNotIt.Offline -> again("No connection. Try describing it another way.")
            AfterNotIt.DescribeAgain -> again("Try describing it another way, or add a hint.")
        }
    }
    /** "One is close": looks near that word on this device only. */
    fun closeTo(word: String) {
        close = listOf(word)
        turnDown(guesses - word)
        ask(fillPrompt(parts.joinToString(" … "), related(), rejected, close, earlier), Route.DeviceOnly)
    }
    fun askCloud() { val r = rescue(); if (cloudMode == CloudMode.Always) send(r) else preview(r) }
    fun askSentences() {
        val r = phraseRequest(found, parts.joinToString(" … "), privateWords())
        if (cloudMode == CloudMode.Always) send(r) else preview(r)
    }

    private fun rescue() = rescueRequest(parts, privateWords(), rejected, close)
    private fun turnDown(list: List<String>) { rejected = (rejected + (list - close.toSet())).distinct(); closing = false; picked = null }
    private fun preview(r: CloudRequest) { pending = r; message = null; screen = Screen.Preview }
    private fun show(list: List<String>, from: String) { guesses = list; source = from; picked = null; closing = false; opened = emptyMap(); canAskCloud = false; screen = Screen.Guesses }
    private fun again(why: String) { message = why; screen = Screen.Home }

    /** Sends exactly the text the preview showed. */
    fun send(r: CloudRequest) {
        if (r.message != null) launchAsk("Writing your message…", Route.CloudOnly, r.prompt) { answered(it, r.message) }
        else if (r.phraseFor == null) ask(r.prompt, Route.CloudOnly) else launchAsk("Writing sentences…", Route.CloudOnly, r.prompt) {
            phrases = parsePhrases(it.text, r.phraseFor, hidden = BLANK in r.prompt); pending = null; screen = Screen.Word
        }
    }
    fun decline() {
        val forWord = pending?.phraseFor != null
        val forMessage = pending?.message != null
        pending = null
        if (forMessage) { message = "Nothing was sent."; screen = Screen.Message } else if (forWord) screen = Screen.Word else again("Nothing was sent. Try describing it another way.")
    }

    private fun ask(prompt: String, route: Route) = launchAsk(if (route == Route.CloudOnly) "Asking Cloud help…" else "Finding your word…", route, prompt) { a ->
        if (!a.onDevice) rescued = true
        pending = null
        val list = rankByHints(parseCandidates(a.text).filter { it !in rejected && it !in close }, letter, beats)
        val seconds = "%.1f s".format(a.ms / 1000.0)
        if (list.isEmpty()) again("No new guesses. Try describing it another way.")
        else show(list, if (a.onDevice) "On this device in $seconds. Nothing sent." else "Cloud help, sent once ($seconds)")
    }

    /** On this device when it can (names stay in, nothing is sent). Otherwise Cloud help, with the same consent as guesses. */
    fun writeMessage() {
        if (busy != null) return
        if (msg.isBlank()) { message = "Write or say a few words first."; return }
        listener.stop(); messages = emptyList(); message = null
        if (model != ModelState.Ready) return cloudMessage()
        val r = messageRequest(msg, emptyList())
        launchAsk("Writing your message…", Route.DeviceOnly, r.prompt, { cloudMessage() }) { answered(it, r) }
    }
    private fun cloudMessage() {
        val r = cloudRequest(messageRequest(msg, privateWords()))
        when {
            cloudMode == CloudMode.Never -> message = "This needs Cloud help, and it is set to Never in Settings."
            !online -> message = "No connection, so Cloud help can't write this. Try again later."
            cloudMode == CloudMode.Always -> send(r)
            else -> preview(r)
        }
    }
    private fun answered(a: Answer, r: MessageRequest) {
        val got = parseMessages(a.text, r)
        if (got.isEmpty() && a.onDevice) return cloudMessage()
        pending = null; messages = got; messageWords = r.words; messageOnDevice = a.onDevice; screen = Screen.Message
        if (got.isEmpty()) message = "Cloud help's answer didn't match your words. Try adding a word or two."
    }
    fun toggleAiNote() { aiNote = !aiNote; prefs.edit { putBoolean("aiNote", aiNote) } }

    fun startPractice() { session = practiceOrder(words, progress, System.currentTimeMillis()); at = 0; hints = 0; revealed = false; open(Screen.Practice) }
    val card: PracticeCard get() = session[at].let { practiceCard(it, progress[it]?.cue.orEmpty(), it in photos) }
    fun saidAlone(word: String) = (progress[word]?.known ?: 0) > 0
    /** How they described a saved word, or nothing. */
    fun clue(word: String) = practiceCard(word, progress[word]?.cue.orEmpty(), photo = true).clue
    fun stopPractice() { if (at == 0) back() else session = session.take(at) }
    fun hint() { hints++ }
    fun reveal(saidIt: Boolean) { said = saidIt; revealed = true }
    fun next(saidIt: Boolean) {
        val now = practised(progress[session[at]], saidIt, hints, System.currentTimeMillis())
        saveProgress(progress + (session[at] to now))
        at++; hints = 0; revealed = false
    }

    private fun launchAsk(label: String, route: Route, prompt: String, onFail: ((Throwable) -> Unit)? = null, done: (Answer) -> Unit) {
        if (busy != null) return // one request at a time: a double tap must not send twice
        busy = label; message = null
        val id = lookup
        viewModelScope.launch {
            val result = try { Result.success(ai.ask(prompt, route)) }
                catch (e: TimeoutCancellationException) { Result.failure(e) }
                catch (e: CancellationException) { throw e }
                catch (e: Exception) { Result.failure(e) }
            if (id != lookup) return@launch // they started over meanwhile
            busy = null
            result.onSuccess(done).onFailure { onFail?.invoke(it) ?: failed(it, route) }
        }
    }

    private fun failed(e: Throwable, route: Route) {
        if (BuildConfig.DEBUG) android.util.Log.w("WBROUTE", "route=$route failed=${e.javaClass.simpleName}")
        val detail = generateSequence(e) { it.cause }.joinToString(" ") { it.message.orEmpty() }
        val why = when {
            route == Route.DeviceOnly -> "This device couldn't guess that one."
            e is QuotaExceededException || "429" in detail -> "Cloud help is busy. Try again in a minute."
            !online -> "No connection. Try describing it another way."
            "App Check" in detail || "attestation" in detail || "401" in detail || "403" in detail -> "Cloud help couldn't confirm this app is genuine, so it didn't answer."
            else -> "Cloud help couldn't answer this time. Try again in a minute."
        }
        // On the preview and word screens the message shows in place, so Send can be tried again.
        if (screen in listOf(Screen.Preview, Screen.Word, Screen.Message)) message = why else again(why)
        canAskCloud = route == Route.DeviceOnly && willAskCloud in listOf(AfterNotIt.Confirm, AfterNotIt.Escalate)
    }

    // The word is found

    fun confirm(word: String) {
        found = word; phrases = null; earlier = (earlier - word + word).takeLast(3)
        addWord(word, ownWords(parts.lastOrNull().orEmpty()), category); message = null; screen = Screen.Word
    }
    fun forgetEarlier() { earlier = emptyList(); reset() }
    fun showClues(on: Boolean) { clues = on; opened = emptyMap(); picked = null }
    /** One tap on a guess: the next clue, or the word itself. */
    fun tap(word: String) {
        if (closing) closeTo(word)
        else if (!isCovered(word)) picked = word
        else { opened = opened + (word to clueStep(word) + 1); if (!isCovered(word)) picked = word }
    }
    fun clueStep(word: String) = opened[word] ?: 0
    fun isCovered(word: String) = clues && !closing && clueStep(word) < 2
    /** A saved word chosen while typing: nothing is asked and nothing is sent. */
    fun pickSaved(word: String) { parts = addingCue(text.trim(), parts); show(listOf(word), "From My words. Nothing sent."); picked = word }
    fun keepSentences() {
        val p = phrases ?: return
        addWord(found, ownWords(parts.lastOrNull().orEmpty()), category)
        saveProgress(progress + (found to (progress[found] ?: Practice()).let { it.copy(phrases = (it.phrases + p.sentences.take(2) + p.backup).distinct()) }))
        message = "Saved with “$found” in My words, on this device only."
    }
    fun reset() {
        lookup++; busy = null; text = ""; category = null; letter = null; beats = null; guesses = emptyList(); source = ""; picked = null; closing = false
        message = null; canAskCloud = false; pending = null; found = ""; phrases = null; parts = emptyList(); rejected = emptyList(); close = emptyList(); rescued = false
        screen = Screen.Home
    }
    fun back() {
        when (screen) {
            Screen.Preview -> if (busy == null) decline() else { lookup++; busy = null; decline() }
            Screen.Word -> reset()
            Screen.Message -> { lookup++; busy = null; listener.stop(); msg = ""; messages = emptyList(); message = null; screen = Screen.Home }
            Screen.Card -> open(Screen.MyWords)
            Screen.Summary -> open(Screen.Practice)
            else -> { message = null; screen = Screen.Home }
        }
    }
    fun open(to: Screen) { message = null; screen = to }

    // Stored on this device

    fun chooseCloudMode(m: CloudMode) { cloudMode = m; prefs.edit { putString("cloudMode", m.name) }; if (m != CloudMode.Never) ensureAppCheckInstalled() }
    fun chooseLanguage(l: Language) { language = l; prefs.edit { putString("language", l.name) }; speaker.use(l); listener.language = l }
    fun saveCardNote(t: String) { cardNote = t.take(300); prefs.edit { putString("cardNote", cardNote) } }
    fun addWord(w: String, cue: String = "", kind: Category? = null) {
        val word = w.trim().lowercase()
        if (word.isEmpty()) return
        if (word !in words) saveWords(words + word)
        val before = progress[word] ?: Practice()
        saveProgress(progress + (word to before.copy(cue = cue.ifEmpty { before.cue }, category = kind?.name ?: before.category, savedAt = before.savedAt ?: localDay(System.currentTimeMillis()))))
    }
    fun removeWord(w: String) { removePhoto(w); saveWords(words - w) }
    fun clearWords() { photoDir.deleteRecursively(); photos = emptyMap(); saveWords(emptyList()) }
    /** Android 8 can't turn a photo the right way up by itself, so it isn't offered there. */
    val canAddPhotos = Build.VERSION.SDK_INT >= 28
    fun addPhoto(word: String, from: Uri) {
        if (Build.VERSION.SDK_INT < 28) return
        viewModelScope.launch {
            try {
                val small = withContext(Dispatchers.IO) {
                    val bitmap = ImageDecoder.decodeBitmap(ImageDecoder.createSource(getApplication<Application>().contentResolver, from)) { d, info, _ ->
                        val scale = minOf(1f, 480f / maxOf(info.size.width, info.size.height))
                        d.setTargetSize((info.size.width * scale).toInt().coerceAtLeast(1), (info.size.height * scale).toInt().coerceAtLeast(1))
                    }
                    photoDir.mkdirs()
                    photoFile(word).outputStream().use { bitmap.compress(Bitmap.CompressFormat.JPEG, 85, it) }
                    bitmap.asImageBitmap()
                }
                if (word in words) { photos = photos + (word to small); message = null } else photoFile(word).delete() // removed meanwhile
            } catch (e: CancellationException) { throw e } catch (_: Exception) { photoFile(word).delete(); photos = photos - word; message = "Couldn't use that picture. Try another one." }
        }
    }
    fun removePhoto(word: String) { photoFile(word).delete(); photos = photos - word }
    private fun saveWords(list: List<String>) { words = list; prefs.edit { putString("words", JSONArray(list).toString()) }; saveProgress(progress.filterKeys { it in list }) }
    private fun saveProgress(map: Map<String, Practice>) {
        progress = map
        prefs.edit { putString("practice", JSONObject(map.mapValues { (_, p) -> practiceJson(p).put("cue", p.cue).put("phrases", JSONArray(p.phrases)).putOpt("category", p.category).putOpt("savedAt", p.savedAt) }).toString()) }
    }
    /** What was kept about a word. A part that can't be read is left out: a damaged entry must not stop the app from opening. */
    private fun readSaved(o: JSONObject): Practice = (runCatching { readPractice(o) }.getOrNull() ?: Practice()).copy(
        cue = o.optString("cue"), phrases = o.optJSONArray("phrases")?.strings().orEmpty(), category = o.optString("category").ifEmpty { null }, savedAt = o.optString("savedAt").ifEmpty { null })

    /** One locked file with the words, clues, photos and practice. The web and iPhone apps can open it too. */
    fun saveBackup(to: Uri, passphrase: String) = backup("Locking…") {
        val file = sealBackup(words.map { w -> Entry(w, progress[w] ?: Practice(), photoFile(w).takeIf { it.exists() }?.readBytes()) }, passphrase)
        checkNotNull(getApplication<Application>().contentResolver.openOutputStream(to, "wt")).use { it.write(file.toByteArray()) }
        "Backup saved. You need the passphrase to open it. Wordbridge can't recover it."
    }
    fun restoreBackup(from: Uri, passphrase: String) = backup("Opening…") {
        val text = checkNotNull(getApplication<Application>().contentResolver.openInputStream(from)).use { String(it.readBytes()) }
        val entries = openBackup(text, passphrase)
        val pictures = entries.mapNotNull { e -> e.photo?.let { b -> BitmapFactory.decodeByteArray(b, 0, b.size)?.let { Triple(e.word, b, it.asImageBitmap()) } } }
        photoDir.mkdirs()
        pictures.forEach { (w, bytes, _) -> photoFile(w).writeBytes(bytes) }
        withContext(Dispatchers.Main) {
            saveWords((words + entries.map { it.word }).distinct())
            saveProgress(progress + entries.associate { it.word to merged(progress[it.word], it.about) })
            photos = photos + pictures.associate { it.first to it.third }
        }
        "Restored ${entries.size} word${if (entries.size == 1) "" else "s"} on this device."
    }
    /** The lock is slow on purpose, so this runs away from the screen. Nothing on the device changes unless the whole file is good. */
    private fun backup(label: String, job: suspend () -> String) {
        if (busy != null) return
        busy = label; message = null
        viewModelScope.launch {
            message = try { withContext(Dispatchers.IO) { job() } } catch (e: CancellationException) { throw e } catch (e: BackupException) { e.message } catch (_: Exception) { "That file couldn't be read or saved. Nothing was changed." }
            busy = null
        }
    }
    fun saveEmergency(field: String, value: String) {
        emergency = emergency + (field to value.take(180))
        prefs.edit { putString("emergency", JSONObject(emergency).toString()) }
    }
}
