package com.uberbond.muse

import android.content.Context
import android.graphics.BitmapFactory
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import java.io.File
import java.util.Locale

/** Read-aloud with the phone's own voices (free, offline when the voice pack is installed). */
object Speaker {
    private var tts: TextToSpeech? = null
    private var ready = false
    private var pending: Pair<String, String>? = null
    /** Id of the message being read, or "" when silent. */
    var speaking by mutableStateOf("")

    fun toggle(ctx: Context, id: String, markdown: String) {
        if (speaking == id) { stop(); return }
        val text = plain(markdown)
        val t = tts
        if (t == null) {
            pending = id to text
            tts = TextToSpeech(ctx.applicationContext) { status ->
                ready = status == TextToSpeech.SUCCESS
                tts?.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
                    override fun onStart(u: String?) {}
                    override fun onDone(u: String?) { if (u == "last") speaking = "" }
                    @Deprecated("Deprecated in Java") override fun onError(u: String?) { speaking = "" }
                })
                pending?.let { (i, s) -> pending = null; if (ready) say(i, s) }
            }
        } else if (ready) say(id, text)
    }

    private fun say(id: String, text: String) {
        val t = tts ?: return
        t.stop()
        t.language = if (isArabic(text)) Locale("ar") else Locale.getDefault().takeIf { it.language != "ar" } ?: Locale.US
        speaking = id
        val parts = chunks(text)
        parts.forEachIndexed { i, p -> t.speak(p, if (i == 0) TextToSpeech.QUEUE_FLUSH else TextToSpeech.QUEUE_ADD, null, if (i == parts.lastIndex) "last" else "p$i") }
    }

    fun stop() { tts?.stop(); speaking = "" }

    fun isArabic(s: String): Boolean {
        val letters = s.count { it.isLetter() }
        return letters > 0 && s.count { it in '؀'..'ۿ' } * 2 >= letters
    }

    /** Markdown to speakable text: no code blocks, symbols, links or table pipes. */
    fun plain(md: String): String = Md.parse(md).joinToString("\n") { b ->
        when (b) {
            is MdBlock.Heading -> b.text; is MdBlock.Para -> b.text; is MdBlock.Item -> b.text; is MdBlock.Quote -> b.text
            is MdBlock.Table -> (listOf(b.header) + b.rows).joinToString(". ") { it.joinToString(", ") }
            is MdBlock.Code -> "(code block)"; is MdBlock.Math -> Md.texToUnicode(b.tex); MdBlock.Rule -> ""
        }
    }.let { Md.inlineMath(it) }
        .replace(Regex("\\[([^\\]]+)]\\([^)]+\\)"), "$1").replace(Regex("https?://\\S+"), "link")
        .replace(Regex("[*_`#>|]"), "").replace(Regex("\n{2,}"), "\n").trim()

    /** TTS engines cap one utterance (~4000 chars); split on sentence ends. */
    fun chunks(s: String, max: Int = 3500): List<String> {
        val out = mutableListOf<String>(); var rest = s
        while (rest.length > max) {
            val cut = rest.lastIndexOfAny(charArrayOf('.', '!', '?', '\n', '؟'), max).takeIf { it > max / 2 } ?: max
            out += rest.substring(0, cut + 1); rest = rest.substring(cut + 1)
        }
        if (rest.isNotBlank()) out += rest
        return out
    }
}

/** Decodes a phone image at roughly [maxPx] wide without loading the full bitmap. */
fun loadPreview(path: String, maxPx: Int = 1080): ImageBitmap? = runCatching {
    val f = File(path); if (!f.exists()) return null
    val o = BitmapFactory.Options().apply { inJustDecodeBounds = true }; BitmapFactory.decodeFile(path, o)
    var sample = 1; while (o.outWidth / (sample * 2) >= maxPx) sample *= 2
    BitmapFactory.decodeFile(path, BitmapFactory.Options().apply { inSampleSize = sample })?.asImageBitmap()
}.getOrNull()
