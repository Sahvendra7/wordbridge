package app.wordbridge.hybrid

import android.Manifest
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Intent
import android.content.pm.PackageManager
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.core.content.ContextCompat
import androidx.core.view.WindowCompat
import androidx.activity.compose.LocalActivity

// Colours match web/src/app/tokens.css. Amber always means "the word".
private val Indigo = Color(0xFF2B3A67)
private val light = lightColorScheme(
    primary = Indigo, onPrimary = Color.White, background = Color(0xFFF1F3F8), onBackground = Ink, surface = Color(0xFFF1F3F8), onSurface = Ink,
    surfaceContainerLowest = Color.White, onSurfaceVariant = Color(0xFF4A5263), outline = Color(0xFF7D828D), outlineVariant = Color(0xFFCDD1DB),
    error = Color(0xFFA62B2B), errorContainer = Color(0xFFFCEAEA), onErrorContainer = Color(0xFFA62B2B),
    tertiary = Color(0xFFA15C07), tertiaryContainer = Color(0xFFFCEFD2), onTertiaryContainer = Color(0xFF5C3300),
)
private val dark = darkColorScheme(
    primary = Color(0xFF9DB4EE), onPrimary = Color(0xFF151821), background = Color(0xFF151821), onBackground = Color(0xFFE4E1D9), surface = Color(0xFF151821),
    onSurface = Color(0xFFE4E1D9), surfaceContainerLowest = Color(0xFF1E2330), onSurfaceVariant = Color(0xFFBDBAB0), outline = Color(0xFF797A7E), outlineVariant = Color(0xFF3A404E),
    error = Color(0xFFF59898), errorContainer = Color(0xFF3B1A1F), onErrorContainer = Color(0xFFF59898),
    tertiary = Color(0xFFE8B35C), tertiaryContainer = Color(0xFF332714), onTertiaryContainer = Color(0xFFF7D799),
)
/** One colour per tool, always beside its name (light, dark). */
private enum class Hue(val light: Long, val dark: Long) {
    Blue(0xFF2459A8, 0xFF8DB8F5), Green(0xFF1F6F4A, 0xFF7FD1A6), Plum(0xFF87376F, 0xFFEBA3D3), Teal(0xFF14646C, 0xFF7CCBD4), Violet(0xFF5B49A8, 0xFFBDAEF7)
}
private val Hue.color @Composable get() = Color(if (isSystemInDarkTheme()) dark else light)
private val Hue.tint @Composable get() = color.copy(alpha = if (isSystemInDarkTheme()) 0.2f else 0.12f).compositeOver(scheme.surfaceContainerLowest)
/** Made by the Braille Institute so that letters are hard to mix up. The web and iPhone apps use it too. */
val Atkinson = FontFamily(Font(R.font.atkinson_regular), Font(R.font.atkinson_semibold, FontWeight.SemiBold), Font(R.font.atkinson_bold, FontWeight.Bold), Font(R.font.atkinson_extrabold, FontWeight.ExtraBold))
private val round = RoundedCornerShape(16.dp)
private val scheme @Composable get() = MaterialTheme.colorScheme
private val type @Composable get() = MaterialTheme.typography

@Composable fun WordbridgeTheme(content: @Composable () -> Unit) {
    val t = Typography(Atkinson)
    MaterialTheme(if (isSystemInDarkTheme()) dark else light, typography = Typography(
        headlineLarge = t.headlineLarge.copy(fontSize = 32.sp, lineHeight = 38.sp, fontWeight = FontWeight.Bold),
        titleLarge = t.titleLarge.copy(fontSize = 23.sp, lineHeight = 29.sp, fontWeight = FontWeight.Bold),
        titleMedium = t.titleMedium.copy(fontSize = 18.sp, lineHeight = 24.sp, fontWeight = FontWeight.Bold),
        bodyLarge = t.bodyLarge.copy(fontSize = 18.sp, lineHeight = 26.sp, letterSpacing = 0.sp),
        bodyMedium = t.bodyMedium.copy(fontSize = 16.sp, lineHeight = 23.sp, letterSpacing = 0.sp),
        labelLarge = t.labelLarge.copy(fontSize = 17.sp, lineHeight = 22.sp, fontWeight = FontWeight.SemiBold, letterSpacing = 0.sp),
    ), content = content)
}

@Composable fun WordbridgeScreens(m: AppModel) {
    var large by remember { mutableStateOf<String?>(null) }
    BackHandler(enabled = m.screen != Screen.Home) { m.back() }
    val home = m.screen == Screen.Home
    val night = isSystemInDarkTheme()
    val window = LocalActivity.current?.window
    val view = LocalView.current
    // The top of Home is indigo in both themes, so the clock there is always white.
    SideEffect { window?.let { WindowCompat.getInsetsController(it, view).isAppearanceLightStatusBars = !home && !night } }
    Surface(Modifier.fillMaxSize(), color = scheme.background) {
        Column(Modifier.fillMaxSize().windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Horizontal + WindowInsetsSides.Bottom)), horizontalAlignment = Alignment.CenterHorizontally) {
            Spacer(Modifier.fillMaxWidth().background(if (home) Indigo else scheme.background).windowInsetsTopHeight(WindowInsets.safeDrawing))
            key(m.screen, if (m.screen == Screen.Practice) m.at to m.session.size else null) { // each screen and practice card starts at the top
                if (home) Column(Modifier.weight(1f).verticalScroll(rememberScrollState()), horizontalAlignment = Alignment.CenterHorizontally) { Home(m) }
                else Column(
                    Modifier.widthIn(max = 640.dp).weight(1f).verticalScroll(rememberScrollState()).padding(horizontal = 16.dp, vertical = 12.dp),
                    verticalArrangement = Arrangement.spacedBy(16.dp),
                ) {
                    TextButton(m::back, Modifier.heightIn(min = 48.dp), contentPadding = PaddingValues(horizontal = 4.dp)) { Label(if (m.screen == Screen.Word) "Find another word" else "Back", Glyph.Back.line) }
                    when (m.screen) {
                        Screen.Home -> Unit
                        Screen.Guesses -> Guesses(m)
                        Screen.Preview -> Preview(m)
                        Screen.Word -> Word(m) { large = it }
                        Screen.Talk -> Talk(m) { large = it }
                        Screen.Pictures -> Pictures(m) { large = it }
                        Screen.MyWords -> SavedWords(m) { large = it }
                        Screen.Emergency -> Emergency(m) { large = it }
                        Screen.Settings -> Settings(m)
                        Screen.Message -> WriteMessage(m) { large = it }
                        Screen.Practice -> Practise(m)
                        Screen.Summary -> Summary(m)
                        Screen.Card -> MyCard(m)
                    }
                }
            }
        }
    }
    large?.let { text -> ShowLarge(text, { m.speaker.speak(text) }) { large = null } }
}

// Pieces

@Composable private fun Title(text: String, sub: String? = null) = Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
    Text(text, Modifier.semantics { heading() }, style = type.headlineLarge)
    if (sub != null) Text(sub, style = type.bodyLarge, color = scheme.onSurfaceVariant)
}
@Composable private fun Heading(text: String, icon: Glyph? = null) = Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
    if (icon != null) Icon(icon.line, null, tint = scheme.primary)
    Text(text, Modifier.semantics { heading() }, style = type.titleLarge)
}

/** A raised plank: the darker lower edge goes flat when it is pressed. */
@Composable private fun PlankButton(text: String, modifier: Modifier, icon: ImageVector?, enabled: Boolean, fill: Color, ink: Color, edge: Color?, onClick: () -> Unit) {
    val touch = remember { MutableInteractionSource() }
    val pressed by touch.collectIsPressedAsState()
    Surface(onClick, modifier.semantics { role = Role.Button }, enabled, round, if (enabled) fill else scheme.outlineVariant, if (enabled) ink else scheme.onSurfaceVariant,
        border = edge?.takeIf { enabled }?.let { BorderStroke(1.5.dp, it) }, interactionSource = touch) {
        Row(Modifier.heightIn(min = 60.dp).drawBehind { if (enabled && !pressed) drawRect(Color.Black, Offset(0f, size.height - 4.dp.toPx()), Size(size.width, 4.dp.toPx()), 0.2f) }
            .padding(horizontal = 18.dp, vertical = 10.dp), Arrangement.Center, Alignment.CenterVertically) { Label(text, icon, type.titleMedium) }
    }
}
@Composable private fun Primary(text: String, modifier: Modifier = Modifier, icon: ImageVector? = null, enabled: Boolean = true, onClick: () -> Unit) =
    PlankButton(text, modifier, icon, enabled, scheme.primary, scheme.onPrimary, null, onClick)
/** Amber: the one button that goes and finds the word. */
@Composable private fun Find(text: String, icon: ImageVector, onClick: () -> Unit) = PlankButton(text, Modifier.fillMaxWidth(), icon, true, Amber, Ink, AmberEdge, onClick)
@Composable private fun Plain(text: String, modifier: Modifier = Modifier, icon: ImageVector? = null, enabled: Boolean = true, onClick: () -> Unit) =
    OutlinedButton(onClick, modifier.heightIn(min = 56.dp), enabled, round, border = BorderStroke(1.5.dp, scheme.outline), contentPadding = PaddingValues(horizontal = 14.dp, vertical = 8.dp),
        colors = ButtonDefaults.outlinedButtonColors(containerColor = scheme.surfaceContainerLowest, contentColor = scheme.onSurface)) { Label(text, icon) }
@Composable private fun Label(text: String, icon: ImageVector?, style: TextStyle = LocalTextStyle.current) {
    if (icon != null) { Icon(icon, null); Spacer(Modifier.width(10.dp)) }
    Text(text, style = style, textAlign = TextAlign.Center)
}
@Composable private fun Panel(border: Color = scheme.outlineVariant, fill: Color = scheme.surfaceContainerLowest, modifier: Modifier = Modifier, content: @Composable ColumnScope.() -> Unit) =
    Surface(modifier.fillMaxWidth(), RoundedCornerShape(20.dp), fill, border = BorderStroke(1.5.dp, border)) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp), content = content)
    }

@Composable private fun Message(m: AppModel) {
    val text = m.message ?: return
    Panel(scheme.tertiary, scheme.tertiaryContainer, Modifier.semantics { liveRegion = LiveRegionMode.Polite }) {
        Text(text, style = type.bodyLarge, color = scheme.onTertiaryContainer)
        if (m.canAskCloud) Plain("Ask Cloud help", icon = Glyph.Cloud.line, onClick = m::askCloud)
    }
}
@Composable private fun Safety(m: AppModel, level: SafetyLevel = m.safety) = when (level) {
    SafetyLevel.None -> Unit
    SafetyLevel.Medicine, SafetyLevel.Health -> Panel(scheme.tertiary, scheme.tertiaryContainer) {
        Text(if (level == SafetyLevel.Health) "If this is happening to you now, call emergency services. Otherwise, check with your doctor or pharmacist." else "Check with your doctor or pharmacist before you take any medicine.", style = type.bodyLarge, color = scheme.onTertiaryContainer)
    }
    SafetyLevel.Emergency -> Panel(scheme.error, scheme.errorContainer, Modifier.semantics { liveRegion = LiveRegionMode.Assertive }) {
        Text("If this is an emergency, call emergency services right away.", style = type.titleMedium, color = scheme.onErrorContainer)
        Plain("Open Emergency ID", icon = Glyph.Emergency.solid) { m.open(Screen.Emergency) }
    }
}
@Composable private fun Busy(text: String) = Row(Modifier.fillMaxWidth().heightIn(min = 56.dp).semantics { liveRegion = LiveRegionMode.Polite }, Arrangement.Center, Alignment.CenterVertically) {
    CircularProgressIndicator(Modifier.size(24.dp), color = LocalContentColor.current, strokeWidth = 3.dp); Spacer(Modifier.width(12.dp)); Text(text, style = type.titleMedium)
}

/** The word filled with amber, wherever the person has chosen it. */
@Composable private fun WordRow(word: String, chosen: Boolean, onPick: () -> Unit, onSpeak: (() -> Unit)?) =
    Surface(shape = round, color = if (chosen) scheme.tertiaryContainer else scheme.surfaceContainerLowest, border = BorderStroke(if (chosen) 3.dp else 1.5.dp, if (chosen) scheme.tertiary else scheme.outline)) {
        Row(Modifier.fillMaxWidth().heightIn(min = 68.dp).height(IntrinsicSize.Min), verticalAlignment = Alignment.CenterVertically) {
            Row(Modifier.weight(1f).fillMaxHeight().selectable(chosen, role = Role.RadioButton, onClick = onPick).padding(horizontal = 16.dp, vertical = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                Text(word, Modifier.weight(1f), style = type.titleLarge, color = if (chosen) scheme.onTertiaryContainer else scheme.onSurface)
                if (chosen) Icon(Glyph.Check.line, null, tint = scheme.onTertiaryContainer)
            }
            if (onSpeak != null) {
                VerticalDivider(color = scheme.outlineVariant)
                IconButton(onSpeak, Modifier.width(64.dp).fillMaxHeight()) { Icon(Glyph.Speaker.line, "Hear $word") }
            }
        }
    }

@Composable private fun ShowLarge(text: String, speak: () -> Unit, close: () -> Unit) = Dialog(close, DialogProperties(usePlatformDefaultWidth = false)) {
    var turned by remember { mutableStateOf(false) } // so someone across a table can read it
    Column(Modifier.fillMaxSize().background(Indigo).safeDrawingPadding().padding(24.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
        Box(Modifier.weight(1f).fillMaxWidth().rotate(if (turned) 180f else 0f).verticalScroll(rememberScrollState()), Alignment.Center) {
            val size = if (text.length < 14) 64 else if (text.length < 60) 44 else 30
            Text(text, color = Color.White, fontSize = size.sp, lineHeight = (size * 1.2).sp, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center)
        }
        Find("Speak", Glyph.Speaker.solid, speak)
        Row(Modifier.height(IntrinsicSize.Min), Arrangement.spacedBy(10.dp)) {
            Plain("Turn it around", Modifier.weight(1f).fillMaxHeight(), Glyph.Rotate.line) { turned = !turned }
            Plain("Close", Modifier.weight(1f).fillMaxHeight(), Glyph.Close.line, onClick = close)
        }
    }
}

/** A saved word: the person's own photo, or its first letter on amber. */
@Composable private fun WordFace(word: String, photo: ImageBitmap?, modifier: Modifier = Modifier) = modifier.aspectRatio(4f / 3f).clip(RoundedCornerShape(12.dp)).let { box ->
    if (photo != null) Image(photo, null, box, contentScale = ContentScale.Crop)
    else Box(box.background(scheme.tertiaryContainer).clearAndSetSemantics {}, Alignment.Center) {
        Text(splitLetters(word).firstOrNull().orEmpty().uppercase(), fontSize = 32.sp, fontWeight = FontWeight.Bold, color = scheme.onTertiaryContainer)
    }
}
@Composable private fun Shelf(m: AppModel, words: List<String>) {
    val columns = if (LocalDensity.current.fontScale > 1.3f) 2 else 3
    words.chunked(columns).forEach { row -> Row(Modifier.height(IntrinsicSize.Min), Arrangement.spacedBy(10.dp)) {
        row.forEach { w -> Surface({ m.speaker.speak(w) }, Modifier.weight(1f).fillMaxHeight().semantics { role = Role.Button; onClick("Hear") { m.speaker.speak(w); true } }, shape = RoundedCornerShape(18.dp), color = scheme.surfaceContainerLowest, border = BorderStroke(1.5.dp, scheme.outline)) {
            Column(Modifier.padding(8.dp), Arrangement.spacedBy(8.dp), Alignment.CenterHorizontally) {
                WordFace(w, m.photos[w], Modifier.fillMaxWidth()); Text(w, style = type.labelLarge, textAlign = TextAlign.Center)
            }
        } }
        repeat(columns - row.size) { Spacer(Modifier.weight(1f)) }
    } }
}

/** The microphone button. Shown only when speech stays on this device. */
@Composable private fun Mic(m: AppModel, onText: (String) -> Unit) {
    val context = LocalContext.current
    val listen = { m.listener.start(onText) }
    val permission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { if (it) listen() }
    if (m.listener.available) {
        val on = m.listener.listening
        OutlinedButton({
            if (on) m.listener.stop()
            else if (ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) listen()
            else permission.launch(Manifest.permission.RECORD_AUDIO)
        }, Modifier.fillMaxWidth().heightIn(min = 64.dp), shape = round, border = BorderStroke(2.5.dp, if (on) scheme.tertiary else scheme.primary),
            colors = ButtonDefaults.outlinedButtonColors(if (on) scheme.tertiaryContainer else scheme.surfaceContainerLowest, if (on) scheme.onTertiaryContainer else scheme.primary)) {
            Label(if (on) "Listening. Tap to stop" else "Tap and talk", if (on) Glyph.Stop.solid else Glyph.Mic.solid, type.titleLarge)
        }
        m.listener.problem?.let { Text(it, Modifier.semantics { liveRegion = LiveRegionMode.Polite }) }
    }
}
@Composable private fun WordsField(value: String, onChange: (String) -> Unit, name: String, example: String, go: () -> Unit) =
    OutlinedTextField(value, onChange, Modifier.fillMaxWidth().semantics { contentDescription = name }, placeholder = { Text(example, style = type.bodyLarge) },
        textStyle = type.titleLarge.copy(fontWeight = FontWeight.Normal), minLines = 2, shape = round,
        keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search), keyboardActions = KeyboardActions(onSearch = { go() }),
        colors = OutlinedTextFieldDefaults.colors(focusedContainerColor = scheme.surfaceContainerLowest, unfocusedContainerColor = scheme.surfaceContainerLowest,
            focusedTextColor = scheme.onSurface, unfocusedTextColor = scheme.onSurface, focusedPlaceholderColor = scheme.onSurfaceVariant, unfocusedPlaceholderColor = scheme.onSurfaceVariant,
            focusedBorderColor = scheme.primary, unfocusedBorderColor = scheme.outline, cursorColor = scheme.primary))

// Screens

@OptIn(ExperimentalLayoutApi::class)
@Composable private fun Home(m: AppModel) {
    var hints by rememberSaveableFlag(m.category != null || m.letter != null || m.beats != null)
    Column(Modifier.fillMaxWidth().background(Indigo), horizontalAlignment = Alignment.CenterHorizontally) {
        Row(Modifier.widthIn(max = 640.dp).fillMaxWidth().padding(start = 16.dp, end = 8.dp, top = 4.dp), Arrangement.spacedBy(8.dp), Alignment.CenterVertically) {
            val name = LocalDensity.current.fontScale <= 1.3f // very large text leaves room for the mark only
            Image(painterResource(R.drawable.ic_logo), if (name) null else "Wordbridge", Modifier.height(30.dp))
            Text(if (name) "Wordbridge" else "", Modifier.weight(1f), style = type.titleMedium, color = Color.White)
            TextButton({ m.open(Screen.Settings) }, Modifier.heightIn(min = 48.dp), colors = ButtonDefaults.textButtonColors(contentColor = Color.White)) { Label("Settings", Glyph.Settings.line) }
        }
        Text("Find the word you mean", Modifier.padding(horizontal = 20.dp, vertical = 8.dp).semantics { heading() }, style = type.headlineLarge, color = Color.White, textAlign = TextAlign.Center)
        Bridge(List(5) { if (it == 2 && m.busy == null) Plank.Gap else Plank.Said }, scene = true, laying = m.busy != null)
    }
    Column(Modifier.offset(y = (-34).dp).widthIn(max = 640.dp).fillMaxWidth().padding(horizontal = 16.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
        Panel {
            Message(m)
            if (m.started) Plain("Start a new word", Modifier.fillMaxWidth(), onClick = m::reset)
            Mic(m) { m.text = it }
            Text("What is it like? What is it for?", style = type.titleLarge)
            WordsField(m.text, { m.text = it }, "Describe the word", "the thing… you cut bread with", m::find)
            val matches = liveMatches(m.words, m.text)
            if (matches.isNotEmpty() && m.busy == null) {
                Text("From My words. Tap one if it is right.", style = type.bodyMedium, color = scheme.onSurfaceVariant)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) { matches.forEach { w -> Chip(w, false, Glyph.Book.key) { m.pickSaved(w) } } }
            }
            m.busy?.let { Busy(it) } ?: Find("Find my word", Glyph.Search.line, m::find)
            TextButton({ if (hints) { m.category = null; m.letter = null; m.beats = null }; hints = !hints }, Modifier.align(Alignment.CenterHorizontally).heightIn(min = 48.dp)) {
                Text(if (hints) "Remove hints" else "Add a hint", textDecoration = TextDecoration.Underline)
            }
            if (m.earlier.isNotEmpty() && m.busy == null) {
                Text("Found so far: ${m.earlier.joinToString(", ")}. These help this device guess your next word. They are never sent.", style = type.bodyMedium, color = scheme.onSurfaceVariant)
                Plain("Start over", Modifier.fillMaxWidth(), onClick = m::forgetEarlier)
            }
            if (hints) Hints(m) // below the button, so "Find my word" stays in view
        }
        Safety(m)
        Tools(m)
        if (m.words.isNotEmpty()) { Heading("My words"); Shelf(m, m.words.takeLast(6).reversed()) }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Icon((if (m.model == ModelState.Ready) Glyph.Shield else if (m.online) Glyph.Cloud else Glyph.Offline).line, null, Modifier.size(20.dp), scheme.onSurfaceVariant)
            Text(m.status, style = type.bodyMedium, color = scheme.onSurfaceVariant)
        }
    }
}

@Composable private fun Tools(m: AppModel) {
    val tools = listOf(
        listOf(Tool("Write a message", Glyph.Message, Hue.Blue) { m.open(Screen.Message) }, Tool("Practise my words", Glyph.Practice, Hue.Green, m::startPractice)),
        listOf(Tool("Pictures", Glyph.Pictures, Hue.Plum) { m.open(Screen.Pictures) }, Tool("Talk with me", Glyph.Talk, Hue.Teal) { m.open(Screen.Talk) }, Tool("My words", Glyph.Book, Hue.Violet) { m.open(Screen.MyWords) }),
    )
    val large = LocalDensity.current.fontScale > 1.3f
    (if (large) tools.flatten().map(::listOf) else tools).forEachIndexed { i, row -> Row(Modifier.height(IntrinsicSize.Min), Arrangement.spacedBy(12.dp)) {
        val wide = i == 0 || large
        row.forEach { t ->
            Surface(t.open, Modifier.weight(1f).fillMaxHeight().heightIn(min = 108.dp).semantics { role = Role.Button }, shape = RoundedCornerShape(20.dp), color = t.hue.tint, contentColor = t.hue.color, border = BorderStroke(1.5.dp, t.hue.color.copy(alpha = 0.55f))) {
                Column(Modifier.padding(if (wide) 16.dp else 8.dp), Arrangement.spacedBy(10.dp, if (wide) Alignment.Top else Alignment.CenterVertically), if (wide) Alignment.Start else Alignment.CenterHorizontally) {
                    Icon(t.icon.soft, null, Modifier.size(36.dp)); Text(t.name, style = if (wide) type.titleMedium else type.labelLarge, textAlign = if (wide) TextAlign.Start else TextAlign.Center)
                }
            }
        }
    } }
    Button({ m.open(Screen.Emergency) }, Modifier.fillMaxWidth().heightIn(min = 60.dp), shape = round, border = BorderStroke(2.dp, scheme.error),
        colors = ButtonDefaults.buttonColors(scheme.errorContainer, scheme.onErrorContainer)) { Label("Emergency ID", Glyph.Emergency.solid, type.titleMedium) }
}
private class Tool(val name: String, val icon: Glyph, val hue: Hue, val open: () -> Unit)
@Composable private fun rememberSaveableFlag(start: Boolean) = androidx.compose.runtime.saveable.rememberSaveable { mutableStateOf(start) }

private val categoryIcons = mapOf(Category.thing to Glyph.Thing, Category.person to Glyph.Person, Category.place to Glyph.MapPin, Category.food to Glyph.Utensils,
    Category.action to Glyph.Action, Category.feeling to Glyph.Feeling, Category.medicine to Glyph.Pill)
@Composable private fun Chip(text: String, on: Boolean, icon: String?, click: () -> Unit) = FilterChip(on, click, { Text(text, style = type.labelLarge) }, Modifier.heightIn(min = 48.dp), shape = CircleShape,
    leadingIcon = icon?.let { { Icon(glyph(it, if (on) Look.Solid else Look.Line), null, Modifier.size(22.dp)) } },
    colors = FilterChipDefaults.filterChipColors(containerColor = scheme.surfaceContainerLowest, labelColor = scheme.onSurface, iconColor = scheme.onSurface,
        selectedContainerColor = scheme.primary, selectedLabelColor = scheme.onPrimary, selectedLeadingIconColor = scheme.onPrimary),
    border = BorderStroke(1.5.dp, if (on) scheme.primary else scheme.outline))

private val starters = listOf("Found in…" to "you find it in ", "Used for…" to "it is used for ", "Looks like…" to "it looks like ", "Goes with…" to "it goes with ", "Sounds like…" to "it sounds like ")
@OptIn(ExperimentalLayoutApi::class)
@Composable private fun Hints(m: AppModel) {
    Text("Start with…", style = type.titleMedium)
    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        starters.forEach { (name, words) -> Chip(name, false, null) { m.text = (m.text.trimEnd() + " " + words).trimStart() } }
    }
    Text("It's a…", style = type.titleMedium)
    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) { Category.entries.forEach { c -> Chip(c.name, m.category == c, categoryIcons[c]?.key) { m.category = if (m.category == c) null else c } } }
    Text("It starts with…", style = type.titleMedium)
    FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) { ('A'..'Z').forEach { l -> Chip("$l", m.letter == l, null) { m.letter = if (m.letter == l) null else l } } }
    Text("How many beats?", style = type.titleMedium)
    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) { Beats.entries.forEach { b -> Chip(b.label, m.beats == b, null) { m.beats = if (m.beats == b) null else b } } }
}

/** A guess that is still a clue, so the person can find the word themselves. */
@Composable private fun ClueRow(clue: String, next: String, open: () -> Unit) =
    Surface(open, Modifier.fillMaxWidth().semantics { role = Role.Button; liveRegion = LiveRegionMode.Polite }, shape = round, color = scheme.surfaceContainerLowest, border = BorderStroke(1.5.dp, scheme.primary)) {
        Row(Modifier.heightIn(min = 76.dp).padding(horizontal = 16.dp, vertical = 12.dp), Arrangement.spacedBy(12.dp), Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) { Text(clue, style = type.titleLarge); Text(next, style = type.bodyMedium, color = scheme.onSurfaceVariant) }
            Icon(Glyph.Lightbulb.soft, null, tint = scheme.primary)
        }
    }

@Composable private fun Guesses(m: AppModel) {
    Title(if (m.closing) "Which one is close?" else "Is it one of these?", m.text.trim().ifEmpty { null }?.let { "“$it”" })
    Text(m.source, style = type.bodyMedium, color = scheme.onSurfaceVariant)
    Safety(m)
    if (!m.closing && m.busy == null) {
        if (m.clues) Text("Tap a card for its letters, then the word.", style = type.bodyLarge)
        Plain(if (m.clues) "Show the words" else "Give me clues instead", Modifier.fillMaxWidth(), (if (m.clues) Glyph.Eye else Glyph.Lightbulb).line) { m.showClues(!m.clues) }
    }
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        m.guesses.forEach { w ->
            if (m.isCovered(w)) ClueRow(if (m.clueStep(w) == 0) firstHint(w) else lettersHint(w), if (m.clueStep(w) == 0) "Tap for its letters" else "Tap for the word") { m.tap(w) }
            else WordRow(w, m.picked == w, { m.tap(w) }, if (m.speaker.ready) ({ m.speaker.speak(w) }) else null)
        }
    }
    m.busy?.let { Busy(it); return }
    if (m.closing) { Plain("Cancel", Modifier.fillMaxWidth()) { m.closing = false }; return }
    Primary(if (m.picked == null) "Tap your word first" else "That's it", Modifier.fillMaxWidth(), if (m.picked == null) null else Glyph.Check.line, m.picked != null) { m.picked?.let(m::confirm) }
    Plain("Not it", Modifier.fillMaxWidth(), Glyph.Close.line, onClick = m::notIt)
    if (m.canClose) Plain("One is close", Modifier.fillMaxWidth(), Glyph.Target.line) { m.closing = true }
    if (m.willAskCloud == AfterNotIt.Confirm) Text("“Not it” shows you what Cloud help would get. You decide whether to send it.", style = type.bodyMedium, color = scheme.onSurfaceVariant)
    if (m.willAskCloud == AfterNotIt.Escalate) Text("“Not it” asks Cloud help once.", style = type.bodyMedium, color = scheme.onSurfaceVariant)
}

@Composable private fun ColumnScope.Preview(m: AppModel) {
    val r = m.pending ?: return
    var full by remember { mutableStateOf(false) }
    Title(if (r.message != null) "Ask Cloud help to write it?" else if (r.phraseFor == null) "Ask Cloud help once?" else "Ask Cloud help for sentences?", "This text goes to Google's Gemini once.")
    Message(m)
    Safety(m, if (r.message != null) assessSafety(r.message.words) else m.safety)
    Panel(scheme.outline) {
        Heading("What will be sent", Glyph.Cloud)
        r.shown.forEach { (name, value) -> Column { Text(name, style = type.bodyMedium, color = scheme.onSurfaceVariant); Text(value, style = type.titleMedium) } }
        if (r.hidden) Text("A word from My words is hidden. This device keeps it.", style = type.bodyMedium)
        TextButton({ full = !full }, Modifier.heightIn(min = 48.dp), contentPadding = PaddingValues(0.dp)) { Text(if (full) "Hide full text" else "See full text") }
        if (full) Text(r.prompt, style = type.bodyMedium)
    }
    Text("My words and your voice are never sent. On this free service, Google may review what you send to improve its products. Don't send private details.", style = type.bodyMedium, color = scheme.onSurfaceVariant)
    m.busy?.let { Bridge(List(5) { Plank.Said }, Modifier.align(Alignment.CenterHorizontally), laying = true); Busy(it) } ?: Primary("Send this once", Modifier.fillMaxWidth(), Glyph.Send.line) { m.send(r) }
    Plain(if (m.busy == null) "Not now" else "Stop waiting", Modifier.fillMaxWidth(), onClick = m::back)
}

@Composable private fun ColumnScope.Word(m: AppModel, large: (String) -> Unit) {
    Bridge(List(5) { Plank.Said }, Modifier.align(Alignment.CenterHorizontally), word = m.found, drop = true)
    Panel(scheme.tertiary, scheme.tertiaryContainer) {
        Text("Your word", style = type.bodyMedium, color = scheme.onTertiaryContainer)
        Text(m.found, Modifier.semantics { heading() }, fontSize = 40.sp, lineHeight = 46.sp, fontWeight = FontWeight.Bold, color = scheme.onTertiaryContainer)
        Primary("Speak", Modifier.fillMaxWidth(), Glyph.Speaker.line, m.speaker.ready) { m.speaker.speak(m.found) }
        Plain("Speak slowly", Modifier.fillMaxWidth(), Glyph.Speaker.line, m.speaker.ready) { m.speaker.speak(m.found, slowly = true) }
        Plain("Show large", Modifier.fillMaxWidth(), Glyph.Expand.line) { large(m.found) }
    }
    Safety(m)
    Message(m)
    val p = m.phrases
    if (p == null) {
        m.busy?.let { Busy(it) } ?: if (m.cloudMode != CloudMode.Never && m.online) Plain("Help me say it in a sentence", Modifier.fillMaxWidth(), Glyph.Sentence.line, onClick = m::askSentences) else Unit
    } else {
        Heading("Ways to say it")
        Text("Check that a sentence is true for you before you use it.", style = type.bodyLarge, color = scheme.onSurfaceVariant)
        p.sentences.forEach { s -> SayRow(s, m, large) }
        Heading("If the word gets stuck")
        SayRow(p.backup, m, large)
        val kept = m.progress[m.found]?.phrases.orEmpty().containsAll(p.sentences.take(2) + p.backup) && m.found in m.words
        Plain(if (kept) "Sentences saved" else "Save these sentences", Modifier.fillMaxWidth(), (if (kept) Glyph.Check else Glyph.Add).line, !kept, m::keepSentences)
        if (p.next.isNotEmpty()) {
            Heading("Words that may come next")
            p.next.forEach { w -> WordRow(w, false, { m.speaker.speak(w); large(w) }, null) }
        }
    }
    Row(verticalAlignment = Alignment.CenterVertically) {
        val saved = m.found in m.words
        Text(if (saved) "Saved in My words on this device." else "Not saved.", Modifier.weight(1f), style = type.bodyMedium, color = scheme.onSurfaceVariant)
        TextButton({ if (saved) m.removeWord(m.found) else m.addWord(m.found) }, Modifier.heightIn(min = 48.dp)) { Text(if (saved) "Don't keep it" else "Save it") }
    }
}

@Composable private fun SayRow(text: String, m: AppModel, large: (String) -> Unit) = Panel(scheme.outline) {
    Text(text, style = type.titleMedium)
    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        Primary("Speak", Modifier.weight(1f), Glyph.Speaker.line, enabled = m.speaker.ready) { m.speaker.speak(text) }
        Plain("Show large", Modifier.weight(1f).heightIn(min = 60.dp), Glyph.Expand.line) { large(text) }
    }
}

private fun android.content.Context.share(text: String) = startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text), null))

@Composable private fun WriteMessage(m: AppModel, large: (String) -> Unit) {
    val context = LocalContext.current
    var copied by remember(m.messages) { mutableStateOf<String?>(null) }
    fun full(t: String) = if (m.aiNote) "$t\n\nWritten with AI help." else t
    Title("Write a message", "Put down any words you have. Order and spelling don't matter.")
    Message(m)
    Panel {
        Mic(m) { m.msg = it }
        WordsField(m.msg, { m.msg = it }, "Your words", "doctor tomorrow late bus sorry", m::writeMessage)
        m.busy?.let { Busy(it) } ?: Find("Write it for me", Glyph.Message.line, m::writeMessage)
    }
    if (m.messages.isEmpty()) return
    Safety(m, assessSafety((m.messages.map { it.text } + m.messageWords).joinToString(" ")))
    Heading("Is one of these right?")
    Text("You wrote: “${m.messageWords}”", style = type.bodyLarge)
    Text((if (m.messageOnDevice) "Written on this device. Nothing was sent." else "Written by Cloud help.") + " Read it before you send it. AI can get it wrong.", style = type.bodyMedium, color = scheme.onSurfaceVariant)
    m.messages.forEach { o -> Panel(scheme.outline) {
        Text(o.label, style = type.bodyMedium, color = scheme.onSurfaceVariant)
        Text(o.text, style = type.titleMedium)
        if (o.addedNumber) Text("This has a number you didn't write. Check it.", style = type.bodyLarge, color = scheme.tertiary)
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Primary(if (copied == o.text) "Copied" else "Copy", Modifier.weight(1f), (if (copied == o.text) Glyph.Check else Glyph.Copy).line) {
                context.getSystemService(ClipboardManager::class.java).setPrimaryClip(ClipData.newPlainText("Message", full(o.text))); copied = o.text
            }
            Plain("Share", Modifier.weight(1f).heightIn(min = 60.dp), Glyph.Share.line) { context.share(full(o.text)) }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Plain("Hear it", Modifier.weight(1f), Glyph.Speaker.line, enabled = m.speaker.ready) { m.speaker.speak(o.text) }
            Plain("Show large", Modifier.weight(1f), Glyph.Expand.line) { large(o.text) }
        }
    } }
    Row(Modifier.fillMaxWidth().toggleable(m.aiNote, role = Role.Switch) { m.toggleAiNote() }.heightIn(min = 56.dp), verticalAlignment = Alignment.CenterVertically) {
        Text("Add “Written with AI help.”", Modifier.weight(1f), style = type.bodyLarge); Switch(m.aiNote, null)
    }
}

@Composable private fun ColumnScope.Practise(m: AppModel) {
    Title("Practise my words")
    if (m.session.isEmpty()) {
        Text("Words you save show up here to practise.", style = type.bodyLarge)
        Primary("Find a word", Modifier.fillMaxWidth(), Glyph.Search.line, onClick = m::reset)
        Plain("Add my words", Modifier.fillMaxWidth(), Glyph.Add.line) { m.open(Screen.MyWords) }
        return
    }
    Bridge(m.session.mapIndexed { i, w -> if (i >= m.at) Plank.Gap else if (m.saidAlone(w)) Plank.Said else Plank.Helped }, Modifier.align(Alignment.CenterHorizontally))
    if (m.at >= m.session.size) {
        val (alone, again) = m.session.partition(m::saidAlone)
        val known = m.words.count(m::saidAlone)
        Text("You practised ${m.session.size} word${if (m.session.size == 1) "" else "s"}.", Modifier.semantics { liveRegion = LiveRegionMode.Polite }, style = type.titleMedium)
        if (alone.isNotEmpty()) { Heading("Said with no hint"); Shelf(m, alone) }
        if (again.isNotEmpty()) { Heading("Coming back next time"); Shelf(m, again) }
        Heading("All my words")
        Box(Modifier.fillMaxWidth().height(18.dp).clip(CircleShape).background(scheme.outlineVariant)) {
            Box(Modifier.fillMaxHeight().fillMaxWidth(known / m.words.size.coerceAtLeast(1).toFloat()).background(Amber))
        }
        Text("$known of ${m.words.size} said with no hint the last time you practised them.", style = type.bodyLarge)
        Plain("Summary for my therapist", Modifier.fillMaxWidth(), Glyph.Share.line) { m.open(Screen.Summary) }
        Text("This is practice, not speech therapy.", style = type.bodyMedium, color = scheme.onSurfaceVariant)
        Primary("Practise again", Modifier.fillMaxWidth(), Glyph.Practice.line, onClick = m::startPractice)
        Plain("Done", Modifier.fillMaxWidth(), onClick = m::back)
        return
    }
    val word = m.session[m.at]
    val card = m.card
    Text("Word ${m.at + 1} of ${m.session.size}", style = type.bodyMedium, color = scheme.onSurfaceVariant)
    Panel(Hue.Green.color, modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite }) {
        m.photos[word]?.let { Image(it, "Your photo for this word", Modifier.fillMaxWidth().heightIn(max = 260.dp).clip(round), contentScale = ContentScale.Fit) }
        Text("What is this word?", style = type.bodyMedium, color = scheme.onSurfaceVariant)
        if (card.clue.isNotEmpty()) Text(card.clue, style = type.headlineLarge)
        card.hints.take(m.hints).forEach { Text(it, style = type.titleLarge) }
        if (!m.revealed && (m.hints > 0 || card.clue == firstHint(word))) Plain("Hear the first sound", Modifier.fillMaxWidth(), Glyph.Speaker.line, m.speaker.ready) { m.speaker.speak(spokenCue(word, m.language.english), slowly = true) }
    }
    if (!m.revealed) {
        Primary("I said it", Modifier.fillMaxWidth(), Glyph.Check.line) { m.reveal(true) }
        if (m.hints < card.hints.size) Plain("Give me a hint", Modifier.fillMaxWidth(), Glyph.Lightbulb.line, onClick = m::hint) else Plain("Show the word", Modifier.fillMaxWidth(), Glyph.Eye.line) { m.reveal(false) }
        StopHere(m)
        return
    }
    Panel(scheme.tertiary, scheme.tertiaryContainer, Modifier.semantics { liveRegion = LiveRegionMode.Polite }) {
        Text(word, fontSize = 40.sp, lineHeight = 46.sp, fontWeight = FontWeight.Bold, color = scheme.onTertiaryContainer)
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Plain("Hear it", Modifier.weight(1f), Glyph.Speaker.line, m.speaker.ready) { m.speaker.speak(word) }
            Plain("Hear it slowly", Modifier.weight(1f), Glyph.Speaker.line, m.speaker.ready) { m.speaker.speak(word, slowly = true) }
        }
        Text("Now say it in a sentence.", style = type.bodyLarge, color = scheme.onTertiaryContainer)
        m.progress[word]?.phrases.orEmpty().take(2).forEach { t -> Plain(t, Modifier.fillMaxWidth(), Glyph.Speaker.line, m.speaker.ready) { m.speaker.speak(t) } }
    }
    if (m.said) {
        Primary("Yes, I said it", Modifier.fillMaxWidth(), Glyph.Check.line) { m.next(true) }
        Plain("Not quite", Modifier.fillMaxWidth()) { m.next(false) }
    } else Primary("Next", Modifier.fillMaxWidth()) { m.next(false) }
    StopHere(m)
}
@Composable private fun ColumnScope.StopHere(m: AppModel) = TextButton(m::stopPractice, Modifier.align(Alignment.CenterHorizontally).heightIn(min = 48.dp)) { Text("Stop here") }

@Composable private fun day(d: String): String = java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.US).parse(d)?.let { java.text.DateFormat.getDateInstance(java.text.DateFormat.MEDIUM).format(it) } ?: d

/** For a speech therapist. Made on this device; the person chooses who sees it. */
@Composable private fun Summary(m: AppModel) {
    val context = LocalContext.current
    val (rows, days) = practiceSummary(m.words, m.progress)
    Title("Practice summary", "Made on this device. Nothing is sent. You choose who sees it.")
    if (rows.isEmpty()) { Text("Nothing to show yet. Practise a word first.", style = type.bodyLarge); return }
    rows.forEach { r -> Panel(scheme.outline) {
        Text(r.word, style = type.titleLarge)
        Text("Said alone ${r.alone}, with a hint ${r.helped}, not yet ${r.missed}", style = type.bodyLarge)
        Text("Last practised ${day(r.last)}", style = type.bodyMedium, color = scheme.onSurfaceVariant)
    } }
    Heading("Recent practice days")
    Column { days.forEach { Text(day(it), style = type.bodyLarge) } }
    Text("You mark each word yourself. This is a record of practice at home, not a test or a diagnosis.", style = type.bodyMedium, color = scheme.onSurfaceVariant)
    Primary("Share as text", Modifier.fillMaxWidth(), Glyph.Share.line) { context.share(summaryText(rows, days)) }
}

@Composable private fun Talk(m: AppModel, large: (String) -> Unit) {
    Title("How to talk with me", "Show this screen to a doctor, clerk, or family member.")
    Heading("Tap to answer")
    quickAnswers.forEach { (label, say) -> Surface(onClick = { m.speaker.speak(say); large(label) }, modifier = Modifier.fillMaxWidth().heightIn(min = 72.dp), shape = round, color = scheme.surfaceContainerLowest, border = BorderStroke(1.5.dp, scheme.outline)) {
        Row(Modifier.padding(horizontal = 18.dp, vertical = 16.dp), verticalAlignment = Alignment.CenterVertically) { Text(label, Modifier.weight(1f), style = type.titleLarge); Icon(Glyph.Speaker.line, null, tint = scheme.primary) }
    } }
    Heading("Three ways to help")
    waysToHelp.forEach { (rule, why) -> Column { Text(rule, style = type.titleMedium); Text(why, style = type.bodyLarge, color = scheme.onSurfaceVariant) } }
    WriteItDown(m)
    HoldNumber(m, large)
    Plain("Open Emergency ID", Modifier.fillMaxWidth(), Glyph.Emergency.solid) { m.open(Screen.Emergency) }
}

/** Long instructions as short points. Kept in memory only while this screen is open. */
@OptIn(ExperimentalLayoutApi::class)
@Composable private fun WriteItDown(m: AppModel) = Panel {
    var said by remember { mutableStateOf("") }
    val notes = remember(said) { shortNotes(said) }
    Heading("Write it down for me", Glyph.Pencil)
    Text("Type or paste instructions here. Wordbridge splits them into short points on this device.", style = type.bodyLarge, color = scheme.onSurfaceVariant)
    OutlinedTextField(said, { said = it }, Modifier.fillMaxWidth().semantics { contentDescription = "Instructions" }, placeholder = { Text("Medicine dose, clinic room, follow-up time…") }, textStyle = type.bodyLarge, minLines = 3, shape = round)
    if (said.isEmpty()) TextButton({ said = "Take 2 tablets of metformin 500 mg after breakfast and dinner, and come back to the clinic next Tuesday if you feel dizzy." }, Modifier.heightIn(min = 48.dp)) { Text("Show an example") }
    else TextButton({ said = "" }, Modifier.heightIn(min = 48.dp)) { Text("Clear") }
    notes.points.forEach { p -> Surface({ m.speaker.speak(p.text, slowly = true) }, Modifier.fillMaxWidth().semantics { role = Role.Button }, shape = round, color = scheme.background, border = BorderStroke(1.5.dp, scheme.outline)) {
        Row(Modifier.heightIn(min = 60.dp).padding(horizontal = 14.dp, vertical = 10.dp), Arrangement.spacedBy(12.dp), Alignment.CenterVertically) {
            Icon(glyph(p.icon, Look.Soft), null, Modifier.size(30.dp), scheme.primary)
            Text(marked(p.text, notes.facts.map { it.text }), Modifier.weight(1f), style = type.bodyLarge)
            Icon(Glyph.Speaker.line, null, tint = scheme.primary)
        }
    } }
    if (notes.more) Text("Showing the first 8 points. Split very long instructions into two parts to see the rest.", style = type.bodyMedium)
    if (notes.points.isNotEmpty()) Text("Tap a point to hear it read slowly.", style = type.bodyMedium, color = scheme.onSurfaceVariant)
}
/** The doses, times and places in bold. */
private fun marked(text: String, facts: List<String>) = buildAnnotatedString {
    val find = facts.sortedByDescending { it.length }.joinToString("|") { Regex.escape(it) }
    var at = 0
    if (find.isNotEmpty()) Regex("(?<!\\w)(?:$find)(?!\\w)", RegexOption.IGNORE_CASE).findAll(text).forEach {
        append(text.substring(at, it.range.first)); withStyle(SpanStyle(fontWeight = FontWeight.ExtraBold)) { append(it.value) }; at = it.range.last + 1
    }
    append(text.substring(at))
}

@Composable private fun HoldNumber(m: AppModel, large: (String) -> Unit) = Panel {
    var number by remember { mutableStateOf("") }
    Heading("Hold a number", Glyph.Hash)
    Text("Type a phone number, code or address. See it large, or hear it one digit at a time.", style = type.bodyLarge, color = scheme.onSurfaceVariant)
    OutlinedTextField(number, { number = it }, Modifier.fillMaxWidth().semantics { contentDescription = "Number, code or address" }, placeholder = { Text("Example: 482910") }, textStyle = type.titleLarge, singleLine = true, shape = round)
    if (number.isNotBlank()) {
        Text(spacedNumber(number), Modifier.fillMaxWidth(), fontSize = 32.sp, lineHeight = 40.sp, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center)
        Primary("Read digit by digit", Modifier.fillMaxWidth(), Glyph.Speaker.line, m.speaker.ready) { m.speaker.speak(spokenNumber(number), slowly = true) }
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Plain("Show large", Modifier.weight(1f), Glyph.Expand.line) { large(spacedNumber(number).replace("  ·  ", "\n")) }
            Plain("Clear", Modifier.weight(1f)) { number = "" }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable private fun Pictures(m: AppModel, large: (String) -> Unit) {
    var pack by rememberSaveableInt()
    var said by remember { mutableStateOf<Tile?>(null) }
    Title("Pictures", "Tap a picture to say it out loud. Works offline.")
    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        boardPacks.forEachIndexed { i, p -> Chip(p.label, i == pack, p.icon) { pack = i; said = null } }
    }
    said?.let { t ->
        SayRow(t.spoken, m, large)
        if (t.cue.isNotEmpty()) Plain("Find a related word", Modifier.fillMaxWidth(), Glyph.Search.line) { m.reset(); m.text = t.cue }
    }
    boardPacks[pack].tiles.chunked(2).forEach { row ->
        Row(Modifier.height(IntrinsicSize.Min), Arrangement.spacedBy(10.dp)) {
            row.forEach { t ->
                Surface(selected = said == t, onClick = { said = t; m.speaker.speak(t.spoken) }, modifier = Modifier.weight(1f).fillMaxHeight().heightIn(min = 112.dp), shape = round,
                    color = if (said == t) scheme.tertiaryContainer else scheme.surfaceContainerLowest,
                    border = BorderStroke(if (said == t) 3.dp else 1.5.dp, if (said == t) scheme.tertiary else if (t.urgent) scheme.error else scheme.outline)) {
                    Column(Modifier.padding(10.dp), Arrangement.spacedBy(6.dp, Alignment.CenterVertically), Alignment.CenterHorizontally) {
                        Icon(glyph(t.icon, if (said == t) Look.Solid else Look.Soft), null, Modifier.size(44.dp), if (said == t) scheme.onTertiaryContainer else if (t.urgent) scheme.error else scheme.primary); Text(t.label, style = type.titleMedium, textAlign = TextAlign.Center)
                    }
                }
            }
        }
    }
    PainCheck(m, large)
}
/** How bad, then where: one sentence for the nurse or doctor. No AI, nothing sent. */
@OptIn(ExperimentalLayoutApi::class)
@Composable private fun PainCheck(m: AppModel, large: (String) -> Unit) = Panel {
    var level by remember { mutableStateOf<PainLevel?>(null) }
    var area by remember { mutableStateOf<BodyArea?>(null) }
    Heading("How bad is the pain?", Glyph.Pain)
    Text("Tap how it feels, then where. Wordbridge makes a sentence for the nurse or doctor.", style = type.bodyLarge, color = scheme.onSurfaceVariant)
    painLevels.chunked(2).forEach { row -> Row(Modifier.height(IntrinsicSize.Min), Arrangement.spacedBy(10.dp)) { row.forEach { l ->
        val on = level == l
        Surface(selected = on, onClick = { level = l; if (l.id == "none") area = null }, modifier = Modifier.weight(1f).fillMaxHeight().heightIn(min = 88.dp), shape = round, color = if (on) scheme.tertiaryContainer else scheme.background,
            border = BorderStroke(if (on) 3.dp else 1.5.dp, if (on) scheme.tertiary else scheme.outline)) {
            Column(Modifier.padding(8.dp), Arrangement.spacedBy(4.dp, Alignment.CenterVertically), Alignment.CenterHorizontally) {
                Icon(glyph(l.icon, if (on) Look.Solid else Look.Soft), null, Modifier.size(36.dp), if (on) scheme.onTertiaryContainer else scheme.primary)
                Text("${l.label} (${l.scale})", style = type.titleMedium, textAlign = TextAlign.Center)
            }
        }
    } } }
    val now = level ?: return@Panel
    if (now.id != "none") {
        Text("Where is it?", style = type.titleMedium)
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) { bodyAreas.forEach { b ->
            FilterChip(area == b, { area = if (area == b) null else b }, { Text(b.label, style = type.labelLarge) }, Modifier.heightIn(min = 52.dp), shape = CircleShape, leadingIcon = { BodyMark(b) },
                border = BorderStroke(if (area == b) 3.dp else 1.5.dp, if (area == b) scheme.tertiary else scheme.outline),
                colors = FilterChipDefaults.filterChipColors(containerColor = scheme.background, labelColor = scheme.onSurface, selectedContainerColor = scheme.tertiaryContainer, selectedLabelColor = scheme.onTertiaryContainer))
        } }
    }
    SayRow(painSentence(now, area), m, large)
}
/** A small figure with a mark on the part that hurts. */
@Composable private fun BodyMark(b: BodyArea) {
    val ink = LocalContentColor.current
    Canvas(Modifier.size(28.dp)) { scale(size.width / 24, Offset.Zero) {
        drawCircle(ink, 2.4f, Offset(12f, 3.8f), style = Stroke(1.5f))
        for ((x1, y1, x2, y2) in listOf(listOf(9.4f, 8.4f, 14.6f, 8.4f), listOf(9.4f, 8.4f, 6.2f, 13f), listOf(14.6f, 8.4f, 17.8f, 13f), listOf(9.4f, 8.4f, 9.4f, 22f), listOf(14.6f, 8.4f, 14.6f, 22f), listOf(9.4f, 14.5f, 14.6f, 14.5f)))
            drawLine(ink, Offset(x1, y1), Offset(x2, y2), 1.5f, StrokeCap.Round)
        drawCircle(Amber, 2.9f, Offset(b.x, b.y)); drawCircle(Ink, 2.9f, Offset(b.x, b.y), style = Stroke(0.8f))
    } }
}
@Composable private fun rememberSaveableInt() = androidx.compose.runtime.saveable.rememberSaveable { mutableIntStateOf(0) }

@Composable private fun SavedWords(m: AppModel, large: (String) -> Unit) {
    var draft by remember { mutableStateOf("") }
    var asking by remember { mutableStateOf(false) }
    val add = { m.addWord(draft); draft = "" }
    var photoFor by rememberSaveable { mutableStateOf("") }
    val pick = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { if (it != null) m.addPhoto(photoFor, it) }
    Title("My words", "Names, places and things you often need. A photo makes a word easier to find. Everything here stays on this device.")
    Message(m)
    OutlinedTextField(draft, { draft = it }, Modifier.fillMaxWidth(), label = { Text("Add a word or name") }, singleLine = true, shape = round, textStyle = type.titleMedium,
        keyboardOptions = KeyboardOptions(imeAction = ImeAction.Done), keyboardActions = KeyboardActions(onDone = { add() }))
    Primary("Add", Modifier.fillMaxWidth(), Glyph.Add.line, draft.isNotBlank(), add)
    if (m.words.isEmpty()) Text("No words yet. Words you confirm with “That's it” are saved here too.", style = type.bodyLarge, color = scheme.onSurfaceVariant)
    m.words.reversed().forEach { w ->
        val photo = m.photos[w]
        Row(Modifier.clickable(onClickLabel = "Show large") { large(w) }.padding(vertical = 4.dp), Arrangement.spacedBy(16.dp), Alignment.CenterVertically) {
            WordFace(w, photo, Modifier.width(104.dp))
            Column(Modifier.weight(1f)) { Text(w, style = type.titleLarge); m.clue(w).ifEmpty { null }?.let { Text(it, style = type.bodyMedium, color = scheme.onSurfaceVariant) } }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Plain("Hear", Modifier.weight(2f).semantics { contentDescription = "Hear $w" }, Glyph.Speaker.line, enabled = m.speaker.ready) { m.speaker.speak(w) }
            if (m.canAddPhotos) Plain(if (photo == null) "Add photo" else "Change photo", Modifier.weight(3f), Glyph.Camera.line) { photoFor = w; pick.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) }
        }
        Row {
            TextButton({ m.removeWord(w) }, Modifier.heightIn(min = 48.dp).semantics { contentDescription = "Remove $w" }) { Text("Remove word") }
            if (photo != null) TextButton({ m.removePhoto(w) }, Modifier.heightIn(min = 48.dp)) { Text("Remove photo") }
        }
        HorizontalDivider(color = scheme.outlineVariant)
    }
    if (m.words.isNotEmpty()) Plain("My communication card", Modifier.fillMaxWidth(), Glyph.Card.line) { m.open(Screen.Card) }
    BackUp(m)
    if (m.words.size > 1) Plain("Remove all words") { asking = true }
    if (asking) AlertDialog({ asking = false }, title = { Text("Remove all ${m.words.size} words?") }, text = { Text("They are only on this device, so they can't be brought back.") },
        confirmButton = { TextButton({ m.clearWords(); asking = false }) { Text("Remove all") } }, dismissButton = { TextButton({ asking = false }) { Text("Keep them") } })
}

/** The passphrase shows while it is typed: a typing slip would lock the backup for good. */
@Composable private fun BackUp(m: AppModel) = Panel {
    var open by rememberSaveableFlag(false)
    var pass by remember { mutableStateOf("") }
    val save = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("application/octet-stream")) { if (it != null) { m.saveBackup(it, pass); pass = "" } }
    val restore = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { if (it != null) { m.restoreBackup(it, pass); pass = "" } }
    Heading("Back up or move my words", Glyph.Shield)
    if (!open) { Plain("Back up or restore", Modifier.fillMaxWidth()) { open = true }; return@Panel }
    Text("Saves your words, clues, photos and practice in one locked file. Nothing is sent. The web and iPhone versions can open it too. Write the passphrase down: without it, nobody can open the file.", style = type.bodyLarge)
    OutlinedTextField(pass, { pass = it }, Modifier.fillMaxWidth(), label = { Text("Passphrase, 8 letters or more") }, singleLine = true, shape = round, textStyle = type.titleMedium,
        keyboardOptions = KeyboardOptions(autoCorrectEnabled = false, imeAction = ImeAction.Done))
    val ready = pass.trim().length >= 8 && m.busy == null
    m.busy?.let { Busy(it) }
    Message(m) // the one at the top of the screen is out of sight from here
    if (m.words.isNotEmpty()) Primary("Save a backup", Modifier.fillMaxWidth(), Glyph.Download.line, ready) { save.launch("my-words-${localDay(System.currentTimeMillis())}.wordbridge") }
    Plain("Restore a backup", Modifier.fillMaxWidth(), enabled = ready) { restore.launch(arrayOf("*/*")) }
}

@Composable private fun MyCard(m: AppModel) {
    val context = LocalContext.current
    Title("My communication card", "Kept on this device. It goes only where you share it.")
    OutlinedTextField(m.cardNote, m::saveCardNote, Modifier.fillMaxWidth(), label = { Text("How to help me") }, placeholder = { Text("Please give me time to find the word.") }, minLines = 2, shape = round, textStyle = type.titleMedium)
    m.words.forEach { w -> Panel(scheme.outline) {
        val p = m.progress[w]
        Row(horizontalArrangement = Arrangement.spacedBy(14.dp), verticalAlignment = Alignment.CenterVertically) {
            WordFace(w, m.photos[w], Modifier.width(88.dp))
            Column { Text(w, style = type.titleLarge); m.clue(w).ifEmpty { null }?.let { Text(it, style = type.bodyMedium, color = scheme.onSurfaceVariant) } }
        }
        p?.phrases.orEmpty().forEach { Text("“$it”", style = type.bodyLarge) }
    } }
    Heading("When a conversation gets stuck")
    whenStuck.forEach { t -> Plain(t, Modifier.fillMaxWidth(), Glyph.Speaker.line, m.speaker.ready) { m.speaker.speak(t) } }
    Primary("Share as text", Modifier.fillMaxWidth(), Glyph.Share.line) { context.share(cardText(m.words, m.progress, m.cardNote, localDay(System.currentTimeMillis()))) }
}

@Composable private fun Emergency(m: AppModel, large: (String) -> Unit) {
    val say = emergencySpeech(m.emergency)
    Title("Emergency ID", "Works offline. Kept on this device and never sent.")
    Panel(scheme.error, scheme.errorContainer) {
        Text("I have aphasia. My thinking is intact.", style = type.titleLarge, color = scheme.onErrorContainer)
        Text("I have trouble speaking or finding words. Please stay calm, give me extra time, and ask yes-or-no questions.", style = type.bodyLarge, color = scheme.onErrorContainer)
        (emergencyFields.map { it.first } + HELP_NOTE).forEach { field -> m.emergency[field]?.takeIf { it.isNotBlank() }?.let {
            Column { Text(field, style = type.bodyMedium, color = scheme.onErrorContainer); Text(it, style = type.titleMedium, color = scheme.onErrorContainer) }
        } }
    }
    Primary("Speak my message", Modifier.fillMaxWidth(), Glyph.Speaker.line, m.speaker.ready) { m.speaker.speak(say) }
    Plain("Show large", Modifier.fillMaxWidth(), Glyph.Expand.line) { large(say) }
    Heading("My details", Glyph.Pencil)
    Text("Fill in what you want people to see. It saves as you type.", style = type.bodyLarge, color = scheme.onSurfaceVariant)
    (emergencyFields.map { it.first } + HELP_NOTE).forEach { field ->
        OutlinedTextField(m.emergency[field].orEmpty(), { m.saveEmergency(field, it) }, Modifier.fillMaxWidth(), label = { Text(field) }, shape = round, textStyle = type.titleMedium)
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable private fun Settings(m: AppModel) {
    Title("Settings")
    Heading("Cloud help", Glyph.Cloud)
    Text("When this device can't find the word, Cloud help can ask Google's Gemini. My words are never sent.", style = type.bodyLarge, color = scheme.onSurfaceVariant)
    listOf(CloudMode.Ask to ("Ask each time" to "Shows what would be sent. Sends only when you tap."),
        CloudMode.Always to ("Always" to "Uses Cloud help when needed, without asking."),
        CloudMode.Never to ("Never" to "Nothing you say leaves this device.")).forEach { (mode, copy) ->
        val on = m.cloudMode == mode
        Surface(shape = round, color = scheme.surfaceContainerLowest, border = BorderStroke(if (on) 3.dp else 1.5.dp, if (on) scheme.primary else scheme.outline)) {
            Row(Modifier.fillMaxWidth().selectable(on, role = Role.RadioButton) { m.chooseCloudMode(mode) }.padding(16.dp), Arrangement.spacedBy(12.dp), Alignment.CenterVertically) {
                RadioButton(on, null)
                Column { Text(copy.first, style = type.titleMedium); Text(copy.second, style = type.bodyMedium, color = scheme.onSurfaceVariant) }
            }
        }
    }
    Heading("Language", Glyph.Globe)
    Text("For guesses, the voice and the microphone. You can always type in any language.", style = type.bodyLarge, color = scheme.onSurfaceVariant)
    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) { Language.entries.forEach { l -> Chip(l.label, m.language == l, null) { m.chooseLanguage(l) } } }
    if (m.speaker.ready && !m.speaker.hasLanguage) Text("This device has no offline voice for that language, so another voice is used. Add one in Android's text-to-speech settings.", style = type.bodyLarge)
    Heading("AI on this device", Glyph.Device)
    Text(when (m.model) {
        ModelState.Checking -> "Checking…"
        ModelState.Ready -> "Ready. Words are found on this device first."
        ModelState.Downloadable -> "This device can find words by itself after one download from Google. Use Wi-Fi if you can."
        ModelState.Downloading -> "Downloading. You can keep using Wordbridge."
        ModelState.Unavailable -> "This device doesn't have it. Wordbridge uses My words, and Cloud help if you allow it."
    }, Modifier.semantics { liveRegion = LiveRegionMode.Polite }, style = type.bodyLarge)
    if (m.model == ModelState.Downloadable) Plain("Download", icon = Glyph.Download.line, onClick = m::downloadModel)
    Heading("Voice", Glyph.Mic)
    Text(if (m.listener.available) "Your voice is turned into text on this device. It is never sent or stored." else "This device can't turn speech into text by itself, so Wordbridge doesn't use the microphone. You can type instead.", style = type.bodyLarge)
    if (!m.speaker.ready) Text("No offline voice is installed, so Wordbridge can't speak. Add one in Android's text-to-speech settings.", style = type.bodyLarge)
    Heading("About Wordbridge", Glyph.Info)
    val links = LocalUriHandler.current
    Text("Wordbridge helps you find words. It is not a medical device or speech therapy. AI can be wrong: check medicines and health questions with a doctor or pharmacist.", style = type.bodyLarge)
    Plain("Privacy policy", Modifier.fillMaxWidth()) { links.openUri("https://wordbridge-hybrid-cxeg.web.app/privacy.html") }
    Plain("Report a wrong or upsetting answer", Modifier.fillMaxWidth()) { links.openUri("https://github.com/Sahvendra7/wordbridge/issues/new") }
    Text("Reports open a public page on GitHub. Leave out names and health details.", style = type.bodyMedium, color = scheme.onSurfaceVariant)
    Text("Version ${BuildConfig.VERSION_NAME}", style = type.bodyMedium, color = scheme.onSurfaceVariant)
}
