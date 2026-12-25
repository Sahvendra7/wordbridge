package app.wordbridge.hybrid

import androidx.compose.animation.core.*
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.*
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.dp

/** A dashed plank is a word still to find, an amber one is a word that was said, and a blue one with a prop needed some help (web/src/bridge.ts). */
enum class Plank { Said, Helped, Gap }

val Amber = Color(0xFFE8A631)
val AmberEdge = Color(0xFFB58226)
val Ink = Color(0xFF1E2430)

/** The same arch as the web drawing, 480 wide, cut into planks that follow its curve. */
private class Deck(n: Int, wide: Int) {
    class Part(val outline: Path, val line: Path, val x: Float, val y: Float, val width: Float)
    private val height = 14f * (n - 1).coerceIn(0, 4) // fewer planks, flatter arch, so it always meets the banks
    private fun y(x: Float): Float { val t = (x - LEFT) / SPAN; return 118 - 4 * height * t * (1 - t) }
    private fun slope(x: Float) = -4 * height * (1 - 2 * (x - LEFT) / SPAN) / SPAN
    private fun Path.curve(a: Float, b: Float, by: Float): Path {
        val mid = (a + b) / 2
        if (isEmpty) moveTo(a, y(a) + by) else lineTo(a, y(a) + by)
        quadraticTo(mid, y(a) + slope(a) * (mid - a) + by, b, y(b) + by); return this
    }
    private val weights = List(n) { if (it == wide) 2.2f else 1f }
    private val ends = weights.runningFold(LEFT) { x, w -> x + SPAN * w / weights.sum() }
    val parts = weights.indices.map { i ->
        val a = ends[i] + 2.5f; val b = ends[i + 1] - 2.5f; val x = (a + b) / 2
        Part(Path().curve(a, b, -THICK / 2).curve(b, a, THICK / 2).apply { close() }, Path().curve(a, b, 0f), x, y(x), b - a)
    }
    val joints = ends.map { Offset(it, y(it)) }
    val beam = Path().curve(LEFT - 8, LEFT + SPAN + 8, THICK / 2 + 5)
    private companion object { const val LEFT = 60f; const val SPAN = 360f; const val THICK = 17f }
}
private fun path(d: String) = PathParser().parsePathString(d).toPath()
private val hillFar by lazy { path("M-3000 104C-900 60 -500 70 -260 92C-60 110 20 62 130 88C240 114 330 62 420 84C510 106 700 52 900 78C1500 100 2400 80 3000 100V178H-3000Z") }
private val hillNear by lazy { path("M-3000 128C-700 96 -300 118 -120 104C-20 96 90 122 240 118C340 115 420 104 560 108C760 114 900 92 3000 126V178H-3000Z") }
private val ripples by lazy { path("M96 153h46M168 164h78M286 152h34M338 165h58M-150 158h70M-330 150h52M560 160h74M740 151h50") }

/**
 * Decoration only: the text beside it always says the same thing. [word]: the middle plank is longer and shows it.
 * [scene]: water and hills that run to the edges, for the indigo top of Home. [laying]: waiting for an answer. [drop]: the last gap was just filled.
 */
@Composable fun Bridge(planks: List<Plank>, modifier: Modifier = Modifier, word: String? = null, scene: Boolean = false, laying: Boolean = false, drop: Boolean = false) {
    val wave = if (laying) rememberInfiniteTransition(label = "laying").animateFloat(0f, 1f, infiniteRepeatable(tween(2400, easing = LinearEasing)), label = "wave").value else 1f
    val fall = remember { Animatable(if (drop) 0f else 1f) }
    LaunchedEffect(Unit) { fall.animateTo(1f, spring(0.72f, 210f)) }
    val middle = planks.size / 2
    val deck = remember(planks.size, word == null) { Deck(planks.size, if (word == null) -1 else middle) }
    val colors = MaterialTheme.colorScheme
    val primary = if (scene) Color.White else colors.primary
    val water = Color(if (isSystemInDarkTheme()) 0xFF3C5A8F else 0xFF284781)
    val type = TextStyle(fontFamily = Atkinson, fontWeight = FontWeight.ExtraBold, color = Ink)
    val measurer = rememberTextMeasurer()
    // On Home the card below covers the last 34.
    val box = if (scene) modifier.fillMaxWidth().height(184.dp) else modifier.widthIn(max = 440.dp).fillMaxWidth().aspectRatio(480f / 134f)
    Canvas(box.clipToBounds()) {
        val u = if (scene) 150.dp.toPx() / 178 else size.width / 480
        withTransform({ translate((size.width - 480 * u) / 2, if (scene) 0f else -24 * u); scale(u, u, Offset.Zero) }) {
            land(deck, scene, if (scene) Color(0xFF1B2540) else colors.primary, primary, water)
            planks.forEachIndexed { i, p ->
                val part = deck.parts[i]
                val landed = if (drop && i == middle) fall.value else 1f
                // Planks appear one after another and stay, so a still picture (animations off) shows them all.
                val alpha = landed.coerceIn(0f, 1f) * if (laying) (wave * (planks.size + 1) - i).coerceIn(0.25f, 1f) else 1f
                withTransform({ translate(0f, -44 * (1 - landed)) }) {
                    if (p == Plank.Said) {
                        drawPath(part.outline, Amber, alpha); drawPath(part.outline, AmberEdge, alpha, Stroke(2.5f, join = StrokeJoin.Round))
                        if (word == null || i != middle) drawPath(part.line, Color.Black, alpha * 0.16f, Stroke(1.5f, pathEffect = PathEffect.dashPathEffect(floatArrayOf(26f, 9f))))
                        else {
                            // Fits the word on its plank. The text beside the picture says it in full size.
                            val text = measurer.measure(word, type.copy(fontSize = minOf(19f, (part.width - 12) / (word.length.coerceAtLeast(1) * 0.56f)).toSp()), maxLines = 1, softWrap = false)
                            drawText(text, topLeft = Offset(part.x - text.size.width / 2f, part.y - text.size.height / 2f), alpha = alpha)
                        }
                    }
                    if (p == Plank.Helped) {
                        val prop = Path().apply { moveTo(part.x - 15, part.y + 12); lineTo(part.x, part.y + 34); lineTo(part.x + 15, part.y + 12) }
                        drawPath(prop, primary, style = Stroke(4f, cap = StrokeCap.Round, join = StrokeJoin.Round))
                        drawPath(part.outline, colors.surfaceContainerLowest); drawPath(part.outline, primary, 0.3f); drawPath(part.outline, primary, style = Stroke(2.5f, join = StrokeJoin.Round))
                    }
                    if (p == Plank.Gap) {
                        if (scene) drawPath(part.outline, Color.White, 0.1f)
                        drawPath(part.outline, if (scene) Color.White else colors.onSurfaceVariant, style = Stroke(2.5f, join = StrokeJoin.Round, pathEffect = PathEffect.dashPathEffect(floatArrayOf(7f, 5f))))
                    }
                }
            }
        }
    }
}

private fun DrawScope.land(deck: Deck, scene: Boolean, bank: Color, line: Color, water: Color) {
    if (scene) {
        drawPath(hillFar, Color.White, 0.07f); drawPath(hillNear, Color.White, 0.08f)
        drawRect(water, Offset(-3000f, 140f), Size(6000f, 200f))
        drawPath(ripples, Color.White, 0.32f, Stroke(2.5f, cap = StrokeCap.Round))
    }
    val out = if (scene) 3000 else 0; val foot = if (scene) 260 else 158; val lean = if (scene) 70 else 60
    drawPath(path("M${-out} 109H42q12 0 14 12L$lean ${foot}H${-out}Z"), bank)
    drawPath(path("M${480 + out} 109H438q-12 0-14 12L${480 - lean} ${foot}H${480 + out}Z"), bank)
    drawPath(deck.beam, line, if (scene) 0.34f else 0.6f, Stroke(5f, cap = StrokeCap.Round))
    val rope = if (scene) 0.62f else 0.55f
    val ropes = Path().apply {
        deck.joints.forEachIndexed { i, j ->
            if (i == 0) moveTo(j.x, j.y - 33) else deck.joints[i - 1].let { q -> quadraticTo((q.x + j.x) / 2, (q.y + j.y) / 2 - 25, j.x, j.y - 33) }
        }
    }
    drawPath(ropes, line, rope, Stroke(2f))
    deck.joints.forEach { drawLine(line, Offset(it.x, it.y - 6), Offset(it.x, it.y - 36), 4f, StrokeCap.Round, alpha = rope) }
}
