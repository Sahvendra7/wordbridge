package app.wordbridge.hybrid

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.addPathNodes
import androidx.compose.ui.unit.dp

/** The icons this app names itself. The picture board names its own in shared/board.json. */
enum class Glyph {
    Add, Alert, Back, Book, Camera, Check, Close, Cloud, CloudOff, Copy, Device, Download, Emergency, Expand, Eye, Info, Lightbulb, Message, Mic, Offline, Pencil,
    Pictures, Practice, Search, Send, Sentence, Settings, Share, Shield, Speaker, Stop, Talk, Target, Thing, Person, MapPin, Utensils, Action, Feeling, Pill, Pain, Hash, Card, Globe, Rotate;
    val key = name.replaceFirstChar(Char::lowercase)
    val line get() = glyph(key, Look.Line)
    val soft get() = glyph(key, Look.Soft)
    val solid get() = glyph(key, Look.Solid)
}
/** Line for buttons and text, Soft for large pictures, Solid for what is chosen or urgent. */
enum class Look { Line, Soft, Solid }

private val made = HashMap<Pair<String, Look>, ImageVector>()

/** One icon from the set all three apps share. An unknown name draws nothing, and CoreTest makes sure there is none. */
fun glyph(name: String, look: Look): ImageVector = made.getOrPut(name to look) {
    val layers = iconLayers(name)
    fun ImageVector.Builder.layer(i: Int, alpha: Float = 1f) = layers.getOrNull(i)?.let { addPath(addPathNodes(it), fill = SolidColor(Color.Black), fillAlpha = alpha) }
    ImageVector.Builder(name, 24.dp, 24.dp, 256f, 256f).apply {
        if (look == Look.Soft) layer(0, 0.2f)
        layer(if (look == Look.Solid) 2 else 1)
    }.build()
}
