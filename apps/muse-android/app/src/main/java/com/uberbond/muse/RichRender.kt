package com.uberbond.muse

import android.annotation.SuppressLint
import android.view.ViewGroup
import android.webkit.JavascriptInterface
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties

/** Pages for the bundled offline renderers (KaTeX, Mermaid). Pure so they can be tested. */
object Rich {
    const val BASE = "file:///android_asset/render/"

    fun esc(s: String) = s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")

    private fun page(head: String, body: String, fg: String, dark: Boolean) = """<!doctype html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">$head
<style>html,body{margin:0;padding:0;background:transparent;color:$fg;font-family:sans-serif}
#c{padding:6px 2px;overflow-x:auto}.katex-display{margin:0;overflow-x:auto;overflow-y:hidden}</style></head>
<body><div id="c">$body</div><script>
function h(){try{Muse.height(document.documentElement.scrollHeight)}catch(e){}}
window.addEventListener('load',function(){setTimeout(h,50);setTimeout(h,600)});</script></body></html>"""

    fun mathPage(tex: String, fg: String, dark: Boolean) = page(
        """<link rel="stylesheet" href="katex.min.css"><script src="katex.min.js"></script>""",
        """<div id="m"></div><script>try{katex.render(${quote(tex)},document.getElementById('m'),{displayMode:true,throwOnError:false})}
catch(e){document.getElementById('m').textContent=${quote(tex)}}</script>""", fg, dark)

    fun mermaidPage(src: String, fg: String, dark: Boolean) = page(
        """<script src="mermaid.min.js"></script>""",
        """<pre class="mermaid">${esc(src)}</pre><script>mermaid.initialize({startOnLoad:false,theme:'${if (dark) "dark" else "default"}',securityLevel:'strict'});
mermaid.run({querySelector:'.mermaid'}).then(h).catch(function(e){document.getElementById('c').textContent='Diagram error: '+e.message;h()})</script>""", fg, dark)

    /** JS string literal. */
    fun quote(s: String): String = "\"" + s.replace("\\", "\\\\").replace("\"", "\\\"").replace("\n", "\\n").replace("\r", "")
        .replace("</", "<\\/") + "\""

    fun previewable(lang: String) = lang.lowercase() in setOf("html", "svg", "xml+svg")
    fun isMermaid(lang: String) = lang.lowercase() == "mermaid"
}

private class HeightBridge(val onHeight: (Int) -> Unit) {
    @JavascriptInterface fun height(px: Int) { onHeight(px) }
}

/** Offline WebView block that sizes itself to its content. Network is blocked; only bundled assets load. */
@SuppressLint("SetJavaScriptEnabled")
@Composable
fun RichWebBlock(html: String, key: String) {
    var heightPx by remember(key) { mutableIntStateOf(0) }
    val density = LocalDensity.current
    val h = with(density) { heightPx.toDp() }.coerceIn(36.dp, 900.dp)
    AndroidView(
        factory = { c ->
            WebView(c).apply {
                layoutParams = ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
                setBackgroundColor(0)
                settings.javaScriptEnabled = true
                settings.blockNetworkLoads = true
                settings.allowFileAccess = false
                settings.allowContentAccess = false
                isVerticalScrollBarEnabled = false
                addJavascriptInterface(HeightBridge { px -> post { heightPx = (px * resources.displayMetrics.density).toInt() } }, "Muse")
                webViewClient = object : WebViewClient() {
                    override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) = true
                }
                loadDataWithBaseURL(Rich.BASE, html, "text/html", "utf-8", null)
                tag = html
            }
        },
        update = { w -> if (w.tag != html) { w.tag = html; w.loadDataWithBaseURL(Rich.BASE, html, "text/html", "utf-8", null) } },
        modifier = Modifier.fillMaxWidth().height(h),
    )
}

@Composable
fun MathBlock(tex: String) {
    val fg = MaterialTheme.colorScheme.onSurface
    val dark = MaterialTheme.colorScheme.surface.luminance() < 0.5f
    val html = remember(tex, dark) { Rich.mathPage(tex, cssColor(fg.toArgb()), dark) }
    Box(Modifier.fillMaxWidth().padding(vertical = 4.dp)) { RichWebBlock(html, "m$tex$dark") }
}

@Composable
fun MermaidBlock(src: String) {
    val fg = MaterialTheme.colorScheme.onSurface
    val dark = MaterialTheme.colorScheme.surface.luminance() < 0.5f
    val html = remember(src, dark) { Rich.mermaidPage(src, cssColor(fg.toArgb()), dark) }
    Surface(color = MaterialTheme.colorScheme.surfaceContainer, shape = RoundedCornerShape(10.dp), modifier = Modifier.fillMaxWidth().padding(vertical = 6.dp)) {
        Box(Modifier.padding(8.dp)) { RichWebBlock(html, "d$src$dark") }
    }
}

/** Full-screen preview of an HTML/SVG answer. Runs scripts; can load the web (it's the model's page, shown sandboxed). */
@SuppressLint("SetJavaScriptEnabled")
@Composable
fun HtmlPreviewDialog(code: String, lang: String, close: () -> Unit) {
    val html = if (lang.lowercase().contains("svg") && !code.contains("<html", true))
        "<!doctype html><meta name=viewport content='width=device-width'><body style='margin:0;background:#fff'>$code</body>" else code
    Dialog(onDismissRequest = close, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        Surface(Modifier.fillMaxSize()) {
            Column {
                Row(Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 4.dp), verticalAlignment = androidx.compose.ui.Alignment.CenterVertically) {
                    Text("Preview", Modifier.weight(1f).padding(start = 8.dp), style = MaterialTheme.typography.titleMedium)
                    IconButton(onClick = close) { Icon(Icons.Filled.Close, "Close preview") }
                }
                AndroidView(factory = { c -> WebView(c).apply {
                    settings.javaScriptEnabled = true
                    settings.allowFileAccess = false
                    settings.allowContentAccess = false
                    settings.domStorageEnabled = true
                    webViewClient = WebViewClient()
                    loadDataWithBaseURL("https://preview.muse.invalid/", html, "text/html", "utf-8", null)
                } }, modifier = Modifier.fillMaxSize())
            }
        }
    }
}

@Composable
fun PreviewButton(onClick: () -> Unit) {
    TextButton(onClick = onClick, contentPadding = PaddingValues(horizontal = 8.dp)) {
        Icon(Icons.Filled.PlayArrow, null, Modifier.size(16.dp)); Spacer(Modifier.width(4.dp)); Text("Preview")
    }
}

fun cssColor(argb: Int) = String.format("#%06X", argb and 0xFFFFFF)

private fun androidx.compose.ui.graphics.Color.luminance() = 0.2126f * red + 0.7152f * green + 0.0722f * blue
