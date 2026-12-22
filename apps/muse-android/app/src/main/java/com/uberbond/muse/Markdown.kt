package com.uberbond.muse

import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.ContentCopy
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.LinkAnnotation
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextLinkStyles
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.withLink
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay

/** Markdown blocks the chat renders. Parsing is pure so it can be unit-tested. */
sealed interface MdBlock {
    data class Heading(val level: Int, val text: String) : MdBlock
    data class Para(val text: String) : MdBlock
    data class Item(val marker: String, val indent: Int, val text: String) : MdBlock
    data class Code(val lang: String, val code: String, val closed: Boolean) : MdBlock
    data class Quote(val text: String) : MdBlock
    data class Table(val header: List<String>, val rows: List<List<String>>) : MdBlock
    data class Math(val tex: String) : MdBlock
    data object Rule : MdBlock
}

object Md {
    private val ITEM = Regex("^(\\s*)([-*+]|\\d+[.)])\\s+(.*)$")
    private val TABLE_SEP = Regex("^\\s*\\|?\\s*:?-{2,}:?\\s*(\\|\\s*:?-{2,}:?\\s*)*\\|?\\s*$")

    fun cells(l: String) = l.trim().removePrefix("|").removeSuffix("|").split("|").map { it.trim() }

    fun parse(md: String): List<MdBlock> {
        val out = mutableListOf<MdBlock>()
        val lines = md.replace("\r", "").lines()
        val para = StringBuilder()
        fun flush() { if (para.isNotBlank()) out += MdBlock.Para(para.toString().trim()); para.setLength(0) }
        var i = 0
        while (i < lines.size) {
            val l = lines[i]; val t = l.trim()
            when {
                t.startsWith("```") -> {
                    flush(); val lang = t.removePrefix("```").trim(); val code = StringBuilder(); i++
                    var closed = false
                    while (i < lines.size) { if (lines[i].trim().startsWith("```")) { closed = true; break }; code.appendLine(lines[i]); i++ }
                    out += MdBlock.Code(lang, code.toString().trimEnd('\n'), closed)
                }
                t.startsWith("$$") || t.startsWith("\\[") -> {
                    flush(); val close = if (t.startsWith("$$")) "$$" else "\\]"
                    val first = t.drop(2)
                    if (first.trimEnd().endsWith(close) && first.trim().length > close.length) out += MdBlock.Math(first.trimEnd().removeSuffix(close).trim())
                    else {
                        val tex = StringBuilder(first); i++
                        while (i < lines.size) { val x = lines[i].trimEnd(); if (x.endsWith(close)) { tex.appendLine().append(x.removeSuffix(close)); break }; tex.appendLine().append(x); i++ }
                        out += MdBlock.Math(tex.toString().trim())
                    }
                }
                t.startsWith("|") && i + 1 < lines.size && TABLE_SEP.matches(lines[i + 1]) -> {
                    flush(); val header = cells(t); i += 2
                    val rows = mutableListOf<List<String>>()
                    while (i < lines.size && lines[i].trim().startsWith("|")) { rows += cells(lines[i]).let { r -> List(header.size) { r.getOrElse(it) { "" } } }; i++ }
                    out += MdBlock.Table(header, rows); continue
                }
                Regex("^#{1,6}\\s").containsMatchIn(t) -> { flush(); val lv = t.takeWhile { it == '#' }.length; out += MdBlock.Heading(lv, t.drop(lv).trim()) }
                t.matches(Regex("^(-{3,}|\\*{3,}|_{3,})$")) -> { flush(); out += MdBlock.Rule }
                t.startsWith(">") -> { flush(); out += MdBlock.Quote(t.removePrefix(">").trim()) }
                ITEM.matches(l) -> {
                    flush(); val m = ITEM.find(l)!!
                    out += MdBlock.Item(m.groupValues[2].let { if (it[0].isDigit()) it.trimEnd(')').trimEnd('.') + "." else "•" },
                        m.groupValues[1].replace("\t", "    ").length / 2, m.groupValues[3])
                }
                t.isEmpty() -> flush()
                else -> { if (para.isNotEmpty()) para.append('\n'); para.append(t) }
            }
            i++
        }
        flush()
        return out
    }

    private val GREEK = listOf("alpha" to "α","beta" to "β","gamma" to "γ","delta" to "δ","epsilon" to "ε","varepsilon" to "ε","zeta" to "ζ","eta" to "η",
        "theta" to "θ","iota" to "ι","kappa" to "κ","lambda" to "λ","mu" to "μ","nu" to "ν","xi" to "ξ","pi" to "π","rho" to "ρ","sigma" to "σ","tau" to "τ",
        "upsilon" to "υ","phi" to "φ","varphi" to "φ","chi" to "χ","psi" to "ψ","omega" to "ω","Gamma" to "Γ","Delta" to "Δ","Theta" to "Θ","Lambda" to "Λ",
        "Xi" to "Ξ","Pi" to "Π","Sigma" to "Σ","Phi" to "Φ","Psi" to "Ψ","Omega" to "Ω","infty" to "∞","times" to "×","cdot" to "·","div" to "÷","pm" to "±",
        "mp" to "∓","leq" to "≤","le" to "≤","geq" to "≥","ge" to "≥","neq" to "≠","ne" to "≠","approx" to "≈","equiv" to "≡","sim" to "∼","propto" to "∝",
        "to" to "→","rightarrow" to "→","leftarrow" to "←","Rightarrow" to "⇒","iff" to "⇔","Leftrightarrow" to "⇔","in" to "∈","notin" to "∉","subset" to "⊂",
        "subseteq" to "⊆","cup" to "∪","cap" to "∩","emptyset" to "∅","forall" to "∀","exists" to "∃","partial" to "∂","nabla" to "∇","sum" to "∑","prod" to "∏",
        "int" to "∫","sqrt" to "√","ldots" to "…","cdots" to "⋯","dots" to "…","circ" to "∘","degree" to "°","neg" to "¬","land" to "∧","lor" to "∨","quad" to " ",
        "qquad" to "  ", "," to " ").sortedByDescending { it.first.length }
    private const val SUP = "⁰¹²³⁴⁵⁶⁷⁸⁹+-=()ni"; private const val SUP_SRC = "0123456789+-=()ni"
    private const val SUB = "₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎ₐₑᵢₒₓₙₖₘₜ"; private const val SUB_SRC = "0123456789+-=()aeioxnkmt"

    private fun script(body: String, src: String, dst: String, mark: String): String =
        if (body.all { it in src }) body.map { dst[src.indexOf(it)] }.joinToString("") else "$mark($body)"

    /** Turns a small LaTeX fragment into readable Unicode (x^2 -> x², \\frac{a}{b} -> (a)/(b), \\alpha -> α). */
    fun texToUnicode(tex: String): String {
        var s = tex
        repeat(3) { s = Regex("\\\\[dt]?frac\\{([^{}]*)}\\{([^{}]*)}").replace(s) { m -> val (a, b) = m.destructured
            (if (a.length > 1) "($a)" else a) + "/" + (if (b.length > 1) "($b)" else b) } }
        s = Regex("\\\\sqrt\\{([^{}]*)}").replace(s) { "√(" + it.groupValues[1] + ")" }
        s = Regex("\\\\(?:text|mathrm|mathbf|mathit|operatorname)\\{([^{}]*)}").replace(s) { it.groupValues[1] }
        for ((k, v) in GREEK) s = Regex("\\\\" + Regex.escape(k) + "(?![A-Za-z])" + if (v[0].isLetter()) " ?" else "").replace(s, Regex.escapeReplacement(v))
        s = Regex("\\^\\{([^{}]*)}|\\^(\\S)").replace(s) { m -> script(m.groupValues[1].ifEmpty { m.groupValues[2] }, SUP_SRC, SUP, "^") }
        s = Regex("_\\{([^{}]*)}|_(\\w)").replace(s) { m -> script(m.groupValues[1].ifEmpty { m.groupValues[2] }, SUB_SRC, SUB, "_") }
        return s.replace("\\left", "").replace("\\right", "").replace("\\{", "{").replace("\\}", "}").replace(Regex("[{}]"), "")
    }

    // \\( x \\) always; $x$ only when it looks like maths, so "$5 and $10" stays money
    private val INLINE_MATH = Regex("\\\\\\((.+?)\\\\\\)|(?<![\\w$\\\\])\\$(?![\\s\\d$])([^$\\n]{1,120}?)(?<!\\s)\\$(?![\\d$])")

    /** Replaces inline maths with Unicode text, leaving code spans alone. */
    fun inlineMath(s: String): String {
        if ('$' !in s && "\\(" !in s) return s
        return s.split("`").mapIndexed { i, part -> if (i % 2 == 1) part else INLINE_MATH.replace(part) { m ->
            val body = m.groupValues[1].ifEmpty { m.groupValues[2] }
            if (m.groupValues[1].isEmpty() && !Regex("[\\\\^_=+]|^[A-Za-z]$|[A-Za-z]\\d").containsMatchIn(body)) m.value else texToUnicode(body)
        } }.joinToString("`")
    }

    private val INLINE = Regex("""\*\*(.+?)\*\*|__(.+?)__|(?<![*\w])\*(?!\s)([^*\n]+?)\*(?!\w)|`([^`]+)`|\[([^\]]+)]\((https?://[^)\s]+)\)|(https?://[^\s)\]]+)""")

    /** Inline spans as (kind, text, url) for testing; kinds: t, b, i, c, l. */
    fun spans(s: String): List<Triple<Char, String, String>> {
        val out = mutableListOf<Triple<Char, String, String>>(); var at = 0
        for (m in INLINE.findAll(s)) {
            if (m.range.first > at) out += Triple('t', s.substring(at, m.range.first), "")
            val g = m.groupValues
            out += when {
                g[1].isNotEmpty() -> Triple('b', g[1], ""); g[2].isNotEmpty() -> Triple('b', g[2], "")
                g[3].isNotEmpty() -> Triple('i', g[3], ""); g[4].isNotEmpty() -> Triple('c', g[4], "")
                g[5].isNotEmpty() -> Triple('l', g[5], g[6]); else -> Triple('l', g[7], g[7])
            }
            at = m.range.last + 1
        }
        if (at < s.length) out += Triple('t', s.substring(at), "")
        return out
    }
}

@Composable
fun linked(s: String): AnnotatedString {
    val link = MaterialTheme.colorScheme.primary
    val codeBg = MaterialTheme.colorScheme.surfaceVariant
    return buildAnnotatedString {
        Md.spans(Md.inlineMath(s)).forEach { (k, t, u) ->
            when (k) {
                'b' -> withStyle(SpanStyle(fontWeight = FontWeight.SemiBold)) { append(t) }
                'i' -> withStyle(SpanStyle(fontStyle = FontStyle.Italic)) { append(t) }
                'c' -> withStyle(SpanStyle(fontFamily = FontFamily.Monospace, background = codeBg, fontSize = 14.sp)) { append(" $t ") }
                'l' -> withLink(LinkAnnotation.Url(u, TextLinkStyles(SpanStyle(color = link, textDecoration = TextDecoration.Underline)))) { append(t) }
                else -> append(t)
            }
        }
    }
}

/** Claude-style rendering: readable body text, real tables, code blocks with a copy button. */
@Composable
fun Markdown(md: String, streaming: Boolean = false, onCopyCode: (String) -> Unit = {}) {
    val blocks = remember(md) { Md.parse(md) }
    val body = MaterialTheme.typography.bodyLarge.copy(lineHeight = 24.sp)
    Column {
        blocks.forEachIndexed { idx, b ->
            val last = idx == blocks.lastIndex
            val tail = if (streaming && last && b !is MdBlock.Code && b !is MdBlock.Table && b !is MdBlock.Math) " ▍" else ""
            when (b) {
                is MdBlock.Heading -> Text(linked(b.text + tail), Modifier.padding(top = 14.dp, bottom = 4.dp),
                    style = when (b.level) { 1 -> MaterialTheme.typography.titleLarge; 2 -> MaterialTheme.typography.titleMedium; else -> MaterialTheme.typography.titleSmall },
                    fontWeight = FontWeight.SemiBold)
                is MdBlock.Para -> Text(linked(b.text + tail), Modifier.padding(vertical = 4.dp), style = body)
                is MdBlock.Item -> Row(Modifier.padding(start = (4 + b.indent * 16).dp, top = 2.dp, bottom = 2.dp)) {
                    Text(b.marker, Modifier.width(if (b.marker == "•") 16.dp else 24.dp), style = body)
                    Text(linked(b.text + tail), style = body)
                }
                is MdBlock.Quote -> Row(Modifier.padding(vertical = 4.dp).height(IntrinsicSize.Min)) {
                    Box(Modifier.width(3.dp).fillMaxHeight().background(MaterialTheme.colorScheme.outline))
                    Text(linked(b.text + tail), Modifier.padding(start = 10.dp), style = body, fontStyle = FontStyle.Italic,
                        color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                is MdBlock.Code -> if (Rich.isMermaid(b.lang) && b.closed) MermaidBlock(b.code) else CodeBlock(b, onCopyCode)
                is MdBlock.Math -> MathBlock(b.tex)
                is MdBlock.Table -> TableBlock(b)
                MdBlock.Rule -> HorizontalDivider(Modifier.padding(vertical = 10.dp))
            }
        }
        if (streaming && blocks.isEmpty()) Text("▍", style = body)
    }
}

@Composable
private fun CodeBlock(b: MdBlock.Code, onCopy: (String) -> Unit) {
    var copied by remember { mutableStateOf(false) }
    var preview by remember { mutableStateOf(false) }
    if (preview) HtmlPreviewDialog(b.code, b.lang) { preview = false }
    LaunchedEffect(copied) { if (copied) { delay(1500); copied = false } }
    Surface(color = MaterialTheme.colorScheme.surfaceContainerHighest, shape = RoundedCornerShape(10.dp), modifier = Modifier.fillMaxWidth().padding(vertical = 6.dp)) {
        Column {
            Row(Modifier.fillMaxWidth().padding(start = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                Text(b.lang.ifEmpty { "code" }, Modifier.weight(1f), style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                if (b.closed && Rich.previewable(b.lang)) PreviewButton { preview = true }
                IconButton(onClick = { onCopy(b.code); copied = true }, Modifier.size(36.dp)) {
                    Icon(if (copied) Icons.Filled.Check else Icons.Filled.ContentCopy, "Copy code", Modifier.size(16.dp))
                }
            }
            Text(b.code, Modifier.horizontalScroll(rememberScrollState()).padding(start = 12.dp, end = 12.dp, bottom = 12.dp),
                fontFamily = FontFamily.Monospace, fontSize = 13.sp, lineHeight = 19.sp, softWrap = false)
        }
    }
}

@Composable
private fun TableBlock(b: MdBlock.Table) {
    val line = MaterialTheme.colorScheme.outlineVariant
    Surface(shape = RoundedCornerShape(8.dp), border = androidx.compose.foundation.BorderStroke(1.dp, line), modifier = Modifier.padding(vertical = 6.dp)) {
        Column(Modifier.horizontalScroll(rememberScrollState()).width(IntrinsicSize.Max)) {
            val all = listOf(b.header) + b.rows
            // one width per column so every row lines up (estimated from the longest cell, wrapped above ~30 chars)
            val widths = b.header.indices.map { c -> (all.maxOf { Md.spans(it.getOrElse(c) { "" }).sumOf { s -> s.second.length } } * 8.6f + 22f).coerceIn(64f, 280f).dp }
            all.forEachIndexed { r, row ->
                Row(if (r == 0) Modifier.fillMaxWidth().background(MaterialTheme.colorScheme.surfaceVariant) else Modifier) {
                    row.forEachIndexed { c, cell ->
                        Text(linked(cell), Modifier.width(widths.getOrElse(c) { 120.dp }).padding(horizontal = 10.dp, vertical = 8.dp),
                            style = MaterialTheme.typography.bodyMedium, fontWeight = if (r == 0) FontWeight.SemiBold else null)
                    }
                }
                if (r < all.lastIndex) HorizontalDivider(color = line)
            }
        }
    }
}
