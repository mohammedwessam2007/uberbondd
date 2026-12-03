package com.uberbond.muse

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.util.Base64
import android.webkit.WebView
import com.tom_roush.pdfbox.android.PDFBoxResourceLoader
import com.tom_roush.pdfbox.pdmodel.PDDocument
import com.tom_roush.pdfbox.text.PDFTextStripper
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.File
import kotlin.coroutines.resume

/** Android-only helpers for the agent: offline JavaScript sandbox, PDF text, image shrinking. */
object AndroidTools {
    @Volatile private var pdfReady = false

    fun init(ctx: Context) {
        if (!pdfReady) { PDFBoxResourceLoader.init(ctx.applicationContext); pdfReady = true }
        Workspace.pdfExtractor = { f ->
            PDDocument.load(f).use { doc ->
                val pages = doc.numberOfPages
                val text = PDFTextStripper().apply { endPage = minOf(pages, 400) }.getText(doc)
                "[PDF, $pages pages]\n" + text.ifBlank { "(no text layer: this PDF is scanned images; ask him for photos of the pages to use view_image)" }
            }
        }
    }

    /** Downscale to at most 1600 px and JPEG-encode, so a phone photo costs a few hundred tokens' worth instead of megabytes. */
    fun imageDataUrl(f: File): String? {
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeFile(f.path, bounds)
        if (bounds.outWidth <= 0) return null
        var sample = 1
        while (maxOf(bounds.outWidth, bounds.outHeight) / (sample * 2) >= 1600) sample *= 2
        val bmp = BitmapFactory.decodeFile(f.path, BitmapFactory.Options().apply { inSampleSize = sample }) ?: return null
        val scale = 1600f / maxOf(bmp.width, bmp.height)
        val fitted = if (scale < 1f) Bitmap.createScaledBitmap(bmp, (bmp.width * scale).toInt(), (bmp.height * scale).toInt(), true) else bmp
        val out = ByteArrayOutputStream(); fitted.compress(Bitmap.CompressFormat.JPEG, 85, out)
        return "data:image/jpeg;base64," + Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
    }

    /** JavaScript in a WebView with network, file and content access all blocked. */
    class WebViewRunner(private val ctx: Context) : CodeRunner {
        @SuppressLint("SetJavaScriptEnabled")
        override suspend fun run(code: String, timeoutMs: Long): String = withContext(Dispatchers.Main) {
            val wv = WebView(ctx.applicationContext).apply {
                settings.javaScriptEnabled = true
                settings.blockNetworkLoads = true
                settings.allowFileAccess = false
                settings.allowContentAccess = false
                settings.domStorageEnabled = false
            }
            try {
                val raw = withTimeoutOrNull(timeoutMs) {
                    suspendCancellableCoroutine<String?> { cont -> wv.evaluateJavascript(wrap(code)) { cont.resume(it) } }
                }
                raw?.let(::decode) ?: "Timed out after ${timeoutMs / 1000} s (infinite loop or too much work)."
            } finally { wv.destroy() }
        }
    }

    fun wrap(code: String): String = """(function(){var __o=[];var __f=function(a){return Array.prototype.map.call(a,function(x){try{return typeof x==='object'?JSON.stringify(x):String(x)}catch(e){return String(x)}}).join(' ')};
console={log:function(){__o.push(__f(arguments))},info:function(){__o.push(__f(arguments))},warn:function(){__o.push('WARN '+__f(arguments))},error:function(){__o.push('ERROR '+__f(arguments))}};
try{var __r=(0,eval)(${JSONObject.quote(code)});return JSON.stringify({out:__o.join('\n'),result:(__r===undefined?null:(typeof __r==='object'?JSON.stringify(__r):String(__r)))})}
catch(e){return JSON.stringify({out:__o.join('\n'),error:String(e)})}})()"""

    /** evaluateJavascript hands back the returned string JSON-encoded. */
    fun decode(raw: String): String = runCatching {
        val inner = if (raw.startsWith("\"")) JSONObject("{\"v\":$raw}").getString("v") else raw
        val o = JSONObject(inner)
        buildString {
            val out = o.optString("out"); if (out.isNotEmpty()) append(out.take(6000))
            if (o.has("error")) append("\nError: ").append(o.getString("error"))
            else if (!o.isNull("result")) append("\n=> ").append(o.getString("result").take(3000))
        }.trim().ifEmpty { "(no output)" }
    }.getOrDefault(raw)
}
