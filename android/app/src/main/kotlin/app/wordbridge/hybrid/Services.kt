package app.wordbridge.hybrid

import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.speech.tts.TextToSpeech
import android.util.Log
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.google.firebase.Firebase
import com.google.firebase.ai.InferenceMode
import com.google.firebase.ai.InferenceSource
import com.google.firebase.ai.OnDeviceConfig
import com.google.firebase.ai.OnDeviceModelStatus
import com.google.firebase.ai.ai
import com.google.firebase.ai.type.GenerativeBackend
import com.google.firebase.ai.type.PublicPreviewAPI
import java.util.Locale
import kotlinx.coroutines.withTimeout

const val CLOUD_MODEL = "gemini-3.5-flash-lite"

enum class ModelState { Checking, Ready, Downloadable, Downloading, Unavailable }
data class Answer(val text: String, val onDevice: Boolean, val ms: Long)

/** Firebase AI Logic: Gemini Nano on this device, Gemini in the cloud, and Firebase's own choice between them. */
@OptIn(PublicPreviewAPI::class)
class AiService {
    private fun model(mode: InferenceMode) = Firebase.ai(backend = GenerativeBackend.googleAI())
        .generativeModel(modelName = CLOUD_MODEL, onDeviceConfig = OnDeviceConfig(mode = mode))
    // ONLY_ON_DEVICE throws when this device can't answer; it never falls back to the cloud.
    private val device by lazy { model(InferenceMode.ONLY_ON_DEVICE) }
    private val hybrid by lazy { model(InferenceMode.PREFER_ON_DEVICE) }
    private val cloud by lazy { model(InferenceMode.ONLY_IN_CLOUD) }

    suspend fun status(): ModelState = when (device.onDeviceExtension?.checkStatus()) {
        OnDeviceModelStatus.AVAILABLE -> ModelState.Ready
        OnDeviceModelStatus.DOWNLOADABLE -> ModelState.Downloadable
        OnDeviceModelStatus.DOWNLOADING -> ModelState.Downloading
        else -> ModelState.Unavailable
    }
    suspend fun download() { device.onDeviceExtension?.download()?.collect {} }

    suspend fun ask(prompt: String, route: Route): Answer {
        val start = System.nanoTime()
        val r = withTimeout(30_000) {
            when (route) { Route.DeviceOnly -> device; Route.Hybrid -> hybrid; Route.CloudOnly -> cloud }.generateContent(prompt)
        }
        val answer = Answer(r.text.orEmpty(), r.inferenceSource == InferenceSource.ON_DEVICE, (System.nanoTime() - start) / 1_000_000)
        if (BuildConfig.DEBUG) Log.d("WBROUTE", "route=$route onDevice=${answer.onDevice} ms=${answer.ms}") // never the person's words
        return answer
    }
}

/** Speaks with a voice stored on this device. A network voice would send private words away, so it is never used. */
class Speaker(context: Context) {
    var ready by mutableStateOf(false); private set
    /** False when the chosen language has no voice on this device, so another one is used. */
    var hasLanguage by mutableStateOf(true); private set
    private var chosen = Language.English
    private var tts: TextToSpeech? = null
    init { tts = TextToSpeech(context) { if (it == TextToSpeech.SUCCESS) choose() } }
    private fun choose() {
        val t = tts ?: return
        val region = Locale.forLanguageTag(chosen.tag)
        val here = Locale.getDefault()
        val language = region.language
        val local = t.voices.orEmpty().filter { !it.isNetworkConnectionRequired && TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED !in it.features }
        val fits = local.filter { it.locale.language == language }
        // The person's own accent first, when they have set one.
        val voice = t.defaultVoice?.takeIf { v -> fits.any { it.name == v.name } } ?: fits.firstOrNull { it.locale == if (here.language == language) here else region }
            ?: fits.firstOrNull() ?: local.firstOrNull { it.locale.language == "en" }
        hasLanguage = fits.isNotEmpty()
        ready = voice != null && t.setVoice(voice) == TextToSpeech.SUCCESS
    }
    fun use(language: Language) { chosen = language; choose() }
    fun speak(text: String, slowly: Boolean = false) {
        if (!ready) return
        tts?.setSpeechRate(if (slowly) 0.65f else 0.9f)
        tts?.speak(text, TextToSpeech.QUEUE_FLUSH, null, "say")
    }
    fun close() { tts?.shutdown() }
}

private const val NOT_LISTENING = "Listening isn't working right now. You can type instead."
/** What to tell the person. Null when they had already stopped: Android then reports ERROR_CLIENT though nothing went wrong. */
fun listenProblem(error: Int, stopped: Boolean): String? = when (error) {
    SpeechRecognizer.ERROR_NO_MATCH, SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> "No words were heard. Tap to try again, or type."
    SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> "The microphone is turned off for Wordbridge. You can type instead."
    SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED, SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE -> "This device can't listen in that language yet. You can type, or add the language in Android's settings."
    SpeechRecognizer.ERROR_CLIENT -> if (stopped) null else NOT_LISTENING
    else -> NOT_LISTENING
}

/** Speech to text that runs only on this device (Android 12+). Without it the microphone is not offered. */
class Listener(private val context: Context) {
    val available = Build.VERSION.SDK_INT >= 31 && SpeechRecognizer.isOnDeviceRecognitionAvailable(context)
    var listening by mutableStateOf(false); private set
    var problem by mutableStateOf<String?>(null); private set
    var language = Language.English
    private var recognizer: SpeechRecognizer? = null

    fun start(onText: (String) -> Unit) {
        if (Build.VERSION.SDK_INT < 31 || !available || listening) return
        problem = null
        val r = recognizer ?: SpeechRecognizer.createOnDeviceSpeechRecognizer(context).also { recognizer = it }
        r.setRecognitionListener(object : RecognitionListener {
            private fun heard(b: Bundle?) { b?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()?.takeIf { it.isNotBlank() }?.let(onText) }
            override fun onPartialResults(partial: Bundle?) = heard(partial)
            override fun onResults(results: Bundle?) { heard(results); listening = false }
            override fun onError(error: Int) {
                problem = listenProblem(error, stopped = !listening)
                listening = false
            }
            override fun onReadyForSpeech(params: Bundle?) {}
            override fun onBeginningOfSpeech() {}
            override fun onRmsChanged(rmsdB: Float) {}
            override fun onBufferReceived(buffer: ByteArray?) {}
            override fun onEndOfSpeech() {}
            override fun onEvent(eventType: Int, params: Bundle?) {}
        })
        r.startListening(Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
            .apply { if (language != Language.English) putExtra(RecognizerIntent.EXTRA_LANGUAGE, language.tag) } // English follows the device
            // Word-finding pauses are long: wait before deciding the person has finished.
            .putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 6000)
            .putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, 6000))
        listening = true
    }
    fun stop() {
        problem = null
        if (listening) recognizer?.stopListening() // Android reports an error when asked to stop twice
        listening = false
    }
    fun close() { recognizer?.destroy(); recognizer = null; listening = false }
}
