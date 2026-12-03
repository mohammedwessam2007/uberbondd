package com.uberbond.muse

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.LinkAnnotation
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextLinkStyles
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.withLink
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

private val TOOL_ICON = mapOf(
    "web_search" to Icons.Filled.Search, "read_page" to Icons.Filled.Article, "crawl" to Icons.Filled.TravelExplore,
    "deep_research" to Icons.Filled.Hub, "ask_specialist" to Icons.Filled.Psychology, "brainstorm" to Icons.Filled.AutoAwesome,
    "save_note" to Icons.Filled.Bookmark, "read_notes" to Icons.Filled.Notes,
)

@Composable
fun BrainScreen(vm: MuseViewModel, openSettings: () -> Unit) {
    val a = vm.agent
    val ctx = androidx.compose.ui.platform.LocalContext.current
    var input by rememberSaveable { mutableStateOf("") }
    val list = rememberLazyListState()
    LaunchedEffect(a.rows.size) { if (a.rows.isNotEmpty()) list.animateScrollToItem(a.rows.size - 1) }
    val s = vm.settings

    Column(Modifier.fillMaxSize()) {
        // cost meter
        Row(Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text("Brain · ${s.roleBrain}", style = MaterialTheme.typography.labelMedium, maxLines = 1)
                Text("This task \$%.3f / \$%.2f · month \$%.2f / \$%.0f".format(a.taskSpent, s.taskBudget, a.monthSpent, s.monthlyCap),
                    style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            IconButton(onClick = a::newChat, enabled = !a.running) { Icon(Icons.Filled.AddComment, "New chat") }
        }
        if (a.running) LinearProgressIndicator(Modifier.fillMaxWidth())

        LazyColumn(Modifier.weight(1f).fillMaxWidth(), state = list, contentPadding = PaddingValues(12.dp)) {
            if (a.rows.isEmpty()) item {
                Column(Modifier.padding(top = 32.dp)) {
                    Text("Ask anything.", style = MaterialTheme.typography.headlineSmall)
                    Text("The brain searches the web, papers, code and forums, reads and crawls sources, runs parallel researchers, " +
                        "hands coding to a coder model and science to a scientist model, and brainstorms with a swarm of uncensored models. " +
                        "Every answer is cited. You pay per use; caps are in Settings.",
                        style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    if (s.cloudKey.isBlank()) TextButton(onClick = openSettings) { Text("Add your API key →") }
                }
            }
            items(a.rows, key = { it.id }) { r ->
                when (r.kind) {
                    Kind.USER -> Row(Modifier.fillMaxWidth().padding(vertical = 6.dp), horizontalArrangement = Arrangement.End) {
                        Surface(shape = RoundedCornerShape(16.dp), color = MaterialTheme.colorScheme.primaryContainer) {
                            SelectionContainer { Text(r.text, Modifier.padding(12.dp)) }
                        }
                    }
                    Kind.NOTE -> ToolRow(r)
                    Kind.MUSE -> AnswerCard(r.text,
                        onCopy = { copyText(ctx, r.text) },
                        onSave = { vm.saveText("Brain", a.rows.lastOrNull { it.kind == Kind.USER && it.id < r.id }?.text.orEmpty(), r.text) },
                        onHandoff = { handoff(ctx, r.text) })
                }
            }
        }
        if (a.error.isNotEmpty()) Text(a.error, color = MaterialTheme.colorScheme.error, modifier = Modifier.padding(horizontal = 12.dp))
        Row(Modifier.fillMaxWidth().padding(8.dp), verticalAlignment = Alignment.Bottom) {
            OutlinedTextField(input, { input = it }, Modifier.weight(1f).heightIn(max = 160.dp),
                placeholder = { Text("Research, code, brainstorm…") })
            Spacer(Modifier.width(6.dp))
            if (a.running) FilledIconButton(onClick = a::stop) { Icon(Icons.Filled.Stop, "Stop") }
            else FilledIconButton(onClick = { a.send(input); if (a.error.isEmpty()) input = "" }, enabled = input.isNotBlank()) {
                Icon(Icons.Filled.Send, "Send")
            }
        }
    }
}

@Composable
private fun ToolRow(r: AgentRow) {
    var open by remember { mutableStateOf(false) }
    Column(Modifier.fillMaxWidth().padding(vertical = 2.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            if (r.tool.isEmpty()) Icon(Icons.Filled.ChatBubbleOutline, null, Modifier.size(16.dp))
            else Icon(TOOL_ICON[r.tool] ?: Icons.Filled.Build, null, Modifier.size(16.dp))
            Spacer(Modifier.width(6.dp))
            val who = if (r.agent.isNotEmpty() && r.agent != "Muse") "${r.agent} · " else ""
            Text(who + r.text, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = if (open) 20 else 2, modifier = Modifier.weight(1f))
            if (r.running) CircularProgressIndicator(Modifier.size(14.dp), strokeWidth = 2.dp)
            else if (r.sources.isNotEmpty()) TextButton(onClick = { open = !open }, contentPadding = PaddingValues(4.dp)) {
                Text("${r.sources.size} src", fontSize = 11.sp)
            }
        }
        if (open) r.sources.take(12).forEach { w ->
            Text(linked("• [${w.title.take(90)}](${w.url})"), style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(start = 22.dp))
        }
    }
}

@Composable
private fun AnswerCard(text: String, onCopy: () -> Unit, onSave: () -> Unit, onHandoff: () -> Unit) {
    Card(Modifier.fillMaxWidth().padding(vertical = 8.dp)) {
        Column(Modifier.padding(14.dp)) {
            SelectionContainer { Markdown(text) }
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                IconButton(onClick = onCopy) { Icon(Icons.Filled.ContentCopy, "Copy") }
                IconButton(onClick = onSave) { Icon(Icons.Filled.StarBorder, "Save to Vault") }
                IconButton(onClick = onHandoff) { Icon(Icons.Filled.Share, "Hand off to another app (Claude, ChatGPT…)") }
            }
        }
    }
}

/** Small markdown renderer: headings, bullets, code fences, **bold**, `code`, [text](url) links. */
@Composable
fun Markdown(md: String) {
    val lines = md.lines()
    var i = 0
    Column {
        while (i < lines.size) {
            val l = lines[i]
            when {
                l.trimStart().startsWith("```") -> {
                    val code = StringBuilder(); i++
                    while (i < lines.size && !lines[i].trimStart().startsWith("```")) { code.appendLine(lines[i]); i++ }
                    Surface(color = MaterialTheme.colorScheme.surfaceVariant, shape = RoundedCornerShape(8.dp), modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp)) {
                        Text(code.toString().trimEnd(), Modifier.padding(10.dp), fontFamily = FontFamily.Monospace, fontSize = 12.sp)
                    }
                }
                l.startsWith("#") -> {
                    val level = l.takeWhile { it == '#' }.length
                    Text(linked(l.drop(level).trim()), Modifier.padding(top = 10.dp, bottom = 4.dp),
                        style = if (level <= 2) MaterialTheme.typography.titleMedium else MaterialTheme.typography.titleSmall)
                }
                Regex("^\\s*([-*]|\\d+\\.)\\s+").containsMatchIn(l) -> {
                    val indent = l.takeWhile { it == ' ' }.length / 2
                    val m = Regex("^\\s*([-*]|\\d+\\.)\\s+").find(l)!!
                    val bullet = if (m.groupValues[1].first().isDigit()) m.groupValues[1] else "•"
                    Row(Modifier.padding(start = (indent * 12).dp, top = 2.dp)) {
                        Text("$bullet ", style = MaterialTheme.typography.bodyMedium)
                        Text(linked(l.substring(m.range.last + 1)), style = MaterialTheme.typography.bodyMedium)
                    }
                }
                l.isBlank() -> Spacer(Modifier.height(6.dp))
                else -> Text(linked(l), style = MaterialTheme.typography.bodyMedium)
            }
            i++
        }
    }
}

private val INLINE = Regex("""\*\*(.+?)\*\*|`([^`]+)`|\[([^\]]+)]\((https?://[^)\s]+)\)""")

@Composable
fun linked(s: String): AnnotatedString {
    val linkColor = MaterialTheme.colorScheme.primary
    return buildAnnotatedString {
        var at = 0
        for (m in INLINE.findAll(s)) {
            append(s.substring(at, m.range.first))
            val (bold, code, label, url) = m.destructured
            when {
                bold.isNotEmpty() -> withStyle(SpanStyle(fontWeight = FontWeight.Bold)) { append(bold) }
                code.isNotEmpty() -> withStyle(SpanStyle(fontFamily = FontFamily.Monospace)) { append(code) }
                else -> withLink(LinkAnnotation.Url(url, TextLinkStyles(SpanStyle(color = linkColor, textDecoration = TextDecoration.Underline)))) { append(label) }
            }
            at = m.range.last + 1
        }
        append(s.substring(at))
    }
}

private fun copyText(ctx: Context, text: String) {
    (ctx.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager).setPrimaryClip(ClipData.newPlainText("Muse", text))
}

/** Send to another app (Claude / ChatGPT apps use your subscription, so heavy coding costs nothing extra). */
private fun handoff(ctx: Context, text: String) {
    val send = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text)
    ctx.startActivity(Intent.createChooser(send, "Continue in…"))
}

@Suppress("unused") private fun open(ctx: Context, url: String) = ctx.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
