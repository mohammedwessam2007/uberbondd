package com.uberbond.muse

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.*
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Article
import androidx.compose.material.icons.automirrored.filled.NoteAdd
import androidx.compose.material.icons.automirrored.filled.Notes
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.launch

private val TOOL_ICON: Map<String, ImageVector> = mapOf(
    "web_search" to Icons.Filled.Search, "read_page" to Icons.AutoMirrored.Filled.Article, "crawl" to Icons.Filled.TravelExplore,
    "deep_research" to Icons.Filled.Hub, "ask_specialist" to Icons.Filled.Psychology, "brainstorm" to Icons.Filled.AutoAwesome,
    "save_note" to Icons.Filled.Bookmark, "read_notes" to Icons.AutoMirrored.Filled.Notes,
    "list_files" to Icons.Filled.FolderOpen, "read_file" to Icons.Filled.Description, "write_file" to Icons.AutoMirrored.Filled.NoteAdd,
    "edit_file" to Icons.Filled.Edit, "search_files" to Icons.Filled.FindInPage, "delete_file" to Icons.Filled.Delete,
    "view_image" to Icons.Filled.Image, "run_code" to Icons.Filled.Terminal,
    "skill" to Icons.Filled.Extension, "find_skill" to Icons.Filled.Extension, "read_skill_file" to Icons.Filled.Description,
    "task" to Icons.Filled.Groups, "todo_write" to Icons.Filled.Checklist, "exit_plan_mode" to Icons.Filled.Map, "bash" to Icons.Filled.Terminal,
)

private fun toolIcon(t: String?) = TOOL_ICON[t] ?: if (t?.startsWith("mcp__") == true) Icons.Filled.Cable else null
private fun toolVerb(t: String?) = TOOL_VERB[t] ?: if (t?.startsWith("mcp__") == true) "MCP ${t.removePrefix("mcp__").substringBefore("__")}:" else null
private fun toolIng(t: String?) = TOOL_ING[t] ?: toolVerb(t)

private val TOOL_VERB = mapOf(
    "web_search" to "Searched", "read_page" to "Read", "crawl" to "Crawled", "deep_research" to "Deep research", "ask_specialist" to "Asked",
    "brainstorm" to "Brainstormed", "save_note" to "Saved note", "read_notes" to "Checked notes", "list_files" to "Listed", "read_file" to "Read",
    "write_file" to "Wrote", "edit_file" to "Edited", "search_files" to "Searched files", "delete_file" to "Deleted", "view_image" to "Looked at",
    "run_code" to "Ran code", "skill" to "Used skill", "find_skill" to "Found skills for", "read_skill_file" to "Read",
    "task" to "Subagent", "todo_write" to "Todos", "exit_plan_mode" to "Plan ready", "bash" to "Ran",
)

private val TOOL_ING = mapOf(
    "web_search" to "Searching", "read_page" to "Reading", "crawl" to "Crawling", "deep_research" to "Running", "ask_specialist" to "Asking",
    "brainstorm" to "Brainstorming", "save_note" to "Saving note", "read_notes" to "Checking notes", "list_files" to "Listing", "read_file" to "Reading",
    "write_file" to "Writing", "edit_file" to "Editing", "search_files" to "Searching files", "delete_file" to "Deleting", "view_image" to "Looking at",
    "run_code" to "Running code", "skill" to "Loading skill", "find_skill" to "Finding skills for", "read_skill_file" to "Reading",
    "task" to "Subagent working:", "todo_write" to "Todos", "exit_plan_mode" to "Writing plan", "bash" to "Running",
)

/** What the chat list shows: a message, or a folded group of consecutive tool steps (like the Claude app). */
sealed interface ChatItem {
    val key: Long
    data class Message(val row: AgentRow) : ChatItem { override val key get() = row.id }
    data class Steps(val rows: List<AgentRow>) : ChatItem { override val key get() = rows.first().id }
}

fun groupRows(rows: List<AgentRow>): List<ChatItem> {
    val out = mutableListOf<ChatItem>(); var steps = mutableListOf<AgentRow>()
    fun flush() { if (steps.isNotEmpty()) { out += ChatItem.Steps(steps); steps = mutableListOf() } }
    for (r in rows) if (r.kind == Kind.NOTE) steps += r else { flush(); out += ChatItem.Message(r) }
    flush()
    return out
}

private val SUGGESTIONS_AGENT = listOf(
    "Research the newest breakthroughs in longevity and rank them by evidence",
    "Read the file I attach and pull out every number into a table",
    "Brainstorm 10 strange business ideas nobody has tried",
)
private val SUGGESTIONS_CHAT = listOf("Tell me something wild that happened this week", "Roast my business idea", "Explain quantum computing like I'm 12")

@OptIn(ExperimentalFoundationApi::class)
@Composable
fun BrainScreen(vm: MuseViewModel, openSettings: () -> Unit) {
    val a = vm.agent
    val ctx = androidx.compose.ui.platform.LocalContext.current
    var input by rememberSaveable { mutableStateOf("") }
    val s = vm.settings
    var showChats by remember { mutableStateOf(false) }
    var showFiles by remember { mutableStateOf(false) }
    val picker = rememberLauncherForActivityResult(ActivityResultContracts.OpenMultipleDocuments()) { uris -> a.attach(uris) }
    if (showChats) ChatsDialog(vm) { showChats = false }
    if (showFiles) FilesDialog(vm) { showFiles = false }
    if (a.showPlugins) PluginsScreen(vm) { a.showPlugins = false }

    val items = remember(a.rows.toList()) { groupRows(a.rows) }
    val list = rememberLazyListState()
    val scope = rememberCoroutineScope()
    // follow the stream only while the user is at the bottom (scrolling up to read is never yanked back)
    val atBottom by remember { derivedStateOf { val l = list.layoutInfo; val last = l.visibleItemsInfo.lastOrNull(); last == null || (last.index >= l.totalItemsCount - 1 && last.offset + last.size <= l.viewportEndOffset + 80) } }
    val lastLen = a.rows.lastOrNull()?.text?.length ?: 0
    LaunchedEffect(items.size, lastLen) { if (atBottom && items.isNotEmpty()) list.scrollToItem(items.size - 1, Int.MAX_VALUE / 2) }
    LaunchedEffect(a.running) { if (a.running && items.isNotEmpty()) list.animateScrollToItem(items.size - 1, Int.MAX_VALUE / 2) }

    Column(Modifier.fillMaxSize()) {
        // ---- top bar
        Row(Modifier.fillMaxWidth().padding(start = 4.dp, end = 4.dp, top = 4.dp), verticalAlignment = Alignment.CenterVertically) {
            IconButton(onClick = { showChats = true }) { Icon(Icons.Filled.Menu, "Chats") }
            SingleChoiceSegmentedButtonRow(Modifier.weight(1f).padding(horizontal = 4.dp)) {
                ChatMode.entries.forEachIndexed { i, m ->
                    SegmentedButton(selected = a.mode == m, onClick = { a.mode = m }, enabled = !a.running,
                        shape = SegmentedButtonDefaults.itemShape(i, ChatMode.entries.size),
                        icon = {}) { Text(m.title, maxLines = 1) }
                }
            }
            IconButton(onClick = { a.showPlugins = true }) { Icon(Icons.Filled.Extension, "Plugins") }
            IconButton(onClick = { showFiles = true }) { Icon(Icons.Filled.FolderOpen, "Workspace files") }
            IconButton(onClick = { a.newChat(); input = "" }, enabled = !a.running) { Icon(Icons.Filled.EditNote, "New chat") }
        }

        Box(Modifier.weight(1f).fillMaxWidth()) {
            LazyColumn(Modifier.fillMaxSize(), state = list, contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 8.dp, bottom = 16.dp)) {
                if (items.isEmpty()) item("empty") { EmptyState(a.mode, s.cloudKey.isBlank(), openSettings) { input = it } }
                items(items, key = { it.key }) { item ->
                    when (item) {
                        is ChatItem.Steps -> StepsGroup(item.rows, a.running && item.rows.any { it.running })
                        is ChatItem.Message -> when (item.row.kind) {
                            Kind.USER -> UserBubble(item.row, isLast = item.row.id == a.rows.lastOrNull { it.kind == Kind.USER }?.id && a.canRetry,
                                onCopy = { copyText(ctx, item.row.text) }, onEdit = { input = a.editLast() })
                            else -> if (item.row.running && item.row.text.isEmpty()) Unit else AssistantMessage(item.row,
                                isLast = item === items.lastOrNull(), canRetry = a.canRetry,
                                onCopy = { copyText(ctx, it) },
                                onSave = { vm.saveText("Brain", a.rows.lastOrNull { r -> r.kind == Kind.USER && r.id < item.row.id }?.text.orEmpty(), item.row.text) },
                                onShare = { handoff(ctx, item.row.text) }, onRetry = a::retry)
                        }
                    }
                }
                // dots only until something visible happens (a step, or the first words of the reply)
                if (a.running && a.rows.lastOrNull()?.let { it.kind == Kind.USER || (it.kind == Kind.MUSE && it.running && it.text.isEmpty()) } == true)
                    item("thinking") { ThinkingDots() }
                if (a.error.isNotEmpty() && !a.running) item("error") { ErrorCard(a.error, a.canRetry, a::retry, openSettings) }
            }
            androidx.compose.animation.AnimatedVisibility(!atBottom && items.isNotEmpty(), Modifier.align(Alignment.BottomCenter).padding(bottom = 8.dp), enter = fadeIn(), exit = fadeOut()) {
                SmallFloatingActionButton(onClick = { scope.launch { list.animateScrollToItem(items.size - 1, Int.MAX_VALUE / 2) } }, shape = CircleShape) {
                    Icon(Icons.Filled.KeyboardArrowDown, "Scroll to bottom")
                }
            }
        }

        AccessBanner(vm)
        // ---- plan approval (Plan mode) and the live checklist (todo_write), like Claude Code
        a.pendingPlan?.let { if (!a.running) PlanCard(onApprove = a::approvePlan, onRevise = a::rejectPlan) }
        if (a.todos.isNotEmpty()) TodoPanel(a.todos)

        // ---- composer
        Surface(Modifier.fillMaxWidth().padding(horizontal = 10.dp, vertical = 8.dp), shape = RoundedCornerShape(24.dp),
            color = MaterialTheme.colorScheme.surfaceContainerHigh, tonalElevation = 2.dp) {
            Column(Modifier.padding(start = 6.dp, end = 6.dp, top = 6.dp, bottom = 4.dp)) {
                if (a.attachments.isNotEmpty() || a.uploading) Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(horizontal = 6.dp)) {
                    a.attachments.forEach { att ->
                        InputChip(selected = false, onClick = { a.removeAttachment(att) }, label = { Text(att.name.take(26), maxLines = 1) },
                            leadingIcon = { Icon(if (att.image) Icons.Filled.Image else Icons.Filled.Description, null, Modifier.size(16.dp)) },
                            trailingIcon = { Icon(Icons.Filled.Close, "Remove", Modifier.size(16.dp)) }, modifier = Modifier.padding(end = 6.dp))
                    }
                    if (a.uploading) CircularProgressIndicator(Modifier.size(20.dp).align(Alignment.CenterVertically), strokeWidth = 2.dp)
                }
                val suggestions = remember(input, a.pluginsVersion) { a.slashSuggestions(input) }
                if (suggestions.isNotEmpty()) SlashMenu(suggestions) { input = "/${it.name} " }
                TextField(input, { input = it }, Modifier.fillMaxWidth().heightIn(min = 48.dp, max = 180.dp),
                    placeholder = { Text(when (a.mode) { ChatMode.CHAT -> "Message Muse"; ChatMode.PLAN -> "Describe the task; Muse plans first"; ChatMode.AGENT -> "Ask Muse anything · / for commands" }) },
                    colors = TextFieldDefaults.colors(focusedContainerColor = androidx.compose.ui.graphics.Color.Transparent,
                        unfocusedContainerColor = androidx.compose.ui.graphics.Color.Transparent,
                        focusedIndicatorColor = androidx.compose.ui.graphics.Color.Transparent, unfocusedIndicatorColor = androidx.compose.ui.graphics.Color.Transparent))
                Row(verticalAlignment = Alignment.CenterVertically) {
                    IconButton(onClick = { picker.launch(arrayOf("*/*")) }, enabled = !a.running) { Icon(Icons.Filled.Add, "Attach files") }
                    Text(costLine(a.taskSpent, a.monthSpent, s.monthlyCap, a.running), Modifier.weight(1f),
                        style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1)
                    if (a.running) FilledIconButton(onClick = a::stop, shape = CircleShape) { Icon(Icons.Filled.Stop, "Stop") }
                    else FilledIconButton(onClick = { if (a.send(input)) input = "" }, enabled = input.isNotBlank() || a.attachments.isNotEmpty(), shape = CircleShape) {
                        Icon(Icons.Filled.ArrowUpward, "Send")
                    }
                }
            }
        }
    }
}

@Composable
private fun PlanCard(onApprove: () -> Unit, onRevise: () -> Unit) {
    Card(Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 4.dp), colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.secondaryContainer)) {
        Row(Modifier.padding(start = 14.dp, end = 8.dp, top = 8.dp, bottom = 8.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon(Icons.Filled.Map, null, Modifier.size(20.dp), tint = MaterialTheme.colorScheme.onSecondaryContainer)
            Text("Plan ready. Run it?", Modifier.weight(1f).padding(start = 10.dp), style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.onSecondaryContainer)
            TextButton(onClick = onRevise) { Text("Keep planning", color = MaterialTheme.colorScheme.onSecondaryContainer) }
            Button(onClick = onApprove) { Text("Approve") }
        }
    }
}

@Composable
private fun TodoPanel(todos: List<Todo>) {
    var open by rememberSaveable { mutableStateOf(true) }
    val done = todos.count { it.done }
    Surface(Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 2.dp), shape = RoundedCornerShape(14.dp), color = MaterialTheme.colorScheme.surfaceContainer) {
        Column(Modifier.clickable { open = !open }.padding(horizontal = 12.dp, vertical = 8.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Filled.Checklist, null, Modifier.size(16.dp), tint = MaterialTheme.colorScheme.primary)
                Text("Tasks $done/${todos.size}" + (todos.firstOrNull { it.active }?.let { " · ${it.content}" } ?: ""), Modifier.weight(1f).padding(start = 8.dp),
                    style = MaterialTheme.typography.labelLarge, maxLines = 1)
                Icon(if (open) Icons.Filled.ExpandLess else Icons.Filled.ExpandMore, if (open) "Hide tasks" else "Show tasks", Modifier.size(18.dp))
            }
            if (open) Column(Modifier.heightIn(max = 160.dp).verticalScroll(rememberScrollState()).padding(top = 4.dp)) {
                todos.forEach { t ->
                    Row(Modifier.padding(vertical = 2.dp), verticalAlignment = Alignment.CenterVertically) {
                        when {
                            t.done -> Icon(Icons.Filled.CheckCircle, "done", Modifier.size(16.dp), tint = MaterialTheme.colorScheme.primary)
                            t.active -> CircularProgressIndicator(Modifier.size(14.dp).padding(1.dp), strokeWidth = 2.dp)
                            else -> Icon(Icons.Filled.RadioButtonUnchecked, "pending", Modifier.size(16.dp), tint = MaterialTheme.colorScheme.outline)
                        }
                        Text(t.content, Modifier.padding(start = 8.dp), style = MaterialTheme.typography.bodySmall,
                            color = if (t.done) MaterialTheme.colorScheme.onSurfaceVariant else MaterialTheme.colorScheme.onSurface,
                            textDecoration = if (t.done) androidx.compose.ui.text.style.TextDecoration.LineThrough else null,
                            fontWeight = if (t.active) FontWeight.SemiBold else FontWeight.Normal)
                    }
                }
            }
        }
    }
}

@Composable
private fun SlashMenu(items: List<AgentSession.SlashItem>, pick: (AgentSession.SlashItem) -> Unit) {
    Column(Modifier.fillMaxWidth().heightIn(max = 240.dp).verticalScroll(rememberScrollState()).padding(horizontal = 4.dp, vertical = 2.dp)) {
        items.forEach { c ->
            Row(Modifier.fillMaxWidth().clickable { pick(c) }.padding(horizontal = 10.dp, vertical = 7.dp)) {
                Text("/${c.name}", fontFamily = FontFamily.Monospace, fontWeight = FontWeight.SemiBold, style = MaterialTheme.typography.bodyMedium, maxLines = 1)
                if (c.hint.isNotEmpty()) Text(" ${c.hint}", fontFamily = FontFamily.Monospace, style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1)
                Text("  ${c.description}", Modifier.weight(1f), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1,
                    overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis)
            }
        }
    }
    HorizontalDivider(Modifier.padding(horizontal = 8.dp))
}

private fun costLine(task: Double, month: Double, cap: Float, running: Boolean) =
    (if (task > 0 || running) "This reply \$%.3f · ".format(java.util.Locale.ROOT, task) else "") + "Month \$%.2f of \$%.0f".format(java.util.Locale.ROOT, month, cap)

@Composable
private fun EmptyState(mode: ChatMode, needsKey: Boolean, openSettings: () -> Unit, pick: (String) -> Unit) {
    Column(Modifier.fillMaxWidth().padding(top = 48.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        Icon(Icons.Filled.AutoAwesome, null, Modifier.size(40.dp), tint = MaterialTheme.colorScheme.primary)
        Spacer(Modifier.height(12.dp))
        Text(if (mode == ChatMode.CHAT) "What's on your mind?" else "What should we work on?", style = MaterialTheme.typography.headlineSmall)
        Spacer(Modifier.height(6.dp))
        Text(if (mode == ChatMode.CHAT) "Fast, uncensored conversation. Looks things up when it needs to."
            else "Researches the web for free, reads any file, writes and edits files, runs code, and brainstorms with a swarm of uncensored models.",
            style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant,
            textAlign = androidx.compose.ui.text.style.TextAlign.Center, modifier = Modifier.padding(horizontal = 16.dp))
        Spacer(Modifier.height(20.dp))
        if (needsKey) Button(onClick = openSettings) { Text("Add your Venice API key") }
        else (if (mode == ChatMode.CHAT) SUGGESTIONS_CHAT else SUGGESTIONS_AGENT).forEach { sug ->
            OutlinedCard(onClick = { pick(sug) }, Modifier.fillMaxWidth().padding(vertical = 4.dp)) {
                Text(sug, Modifier.padding(14.dp), style = MaterialTheme.typography.bodyMedium)
            }
        }
    }
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun UserBubble(r: AgentRow, isLast: Boolean, onCopy: () -> Unit, onEdit: () -> Unit) {
    var menu by remember { mutableStateOf(false) }
    Row(Modifier.fillMaxWidth().padding(top = 14.dp, bottom = 6.dp), horizontalArrangement = Arrangement.End) {
        Box {
            Surface(shape = RoundedCornerShape(20.dp, 20.dp, 6.dp, 20.dp), color = MaterialTheme.colorScheme.secondaryContainer,
                modifier = Modifier.widthIn(max = 320.dp).combinedClickable(onClick = {}, onLongClick = { menu = true })) {
                Column(Modifier.padding(horizontal = 14.dp, vertical = 10.dp)) {
                    r.attachments.forEach { n ->
                        Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(bottom = 4.dp)) {
                            Icon(Icons.Filled.AttachFile, null, Modifier.size(14.dp)); Spacer(Modifier.width(4.dp))
                            Text(n, style = MaterialTheme.typography.labelMedium, maxLines = 1)
                        }
                    }
                    Text(r.text, style = MaterialTheme.typography.bodyLarge)
                }
            }
            DropdownMenu(menu, { menu = false }) {
                DropdownMenuItem(text = { Text("Copy") }, onClick = { menu = false; onCopy() }, leadingIcon = { Icon(Icons.Filled.ContentCopy, null) })
                if (isLast) DropdownMenuItem(text = { Text("Edit and resend") }, onClick = { menu = false; onEdit() }, leadingIcon = { Icon(Icons.Filled.Edit, null) })
            }
        }
    }
}

@Composable
private fun AssistantMessage(r: AgentRow, isLast: Boolean, canRetry: Boolean, onCopy: (String) -> Unit, onSave: () -> Unit, onShare: () -> Unit, onRetry: () -> Unit) {
    Column(Modifier.fillMaxWidth().padding(vertical = 4.dp)) {
        SelectionContainer { Markdown(r.text, streaming = r.running, onCopyCode = onCopy) }
        if (!r.running && isLast) Row(Modifier.padding(top = 2.dp), verticalAlignment = Alignment.CenterVertically) {
            SmallAction(Icons.Filled.ContentCopy, "Copy") { onCopy(r.text) }
            if (canRetry) SmallAction(Icons.Filled.Refresh, "Retry", onRetry)
            SmallAction(Icons.Filled.StarBorder, "Save to Vault", onSave)
            SmallAction(Icons.Filled.IosShare, "Share", onShare)
        }
    }
}

@Composable
private fun SmallAction(icon: ImageVector, label: String, onClick: () -> Unit) {
    IconButton(onClick = onClick, Modifier.size(36.dp)) { Icon(icon, label, Modifier.size(18.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant) }
}

/** Folded tool activity: one line ("Searched, read 4 pages…"), tap to see every step and its sources. */
@Composable
private fun StepsGroup(steps: List<AgentRow>, live: Boolean) {
    var open by rememberSaveable(steps.first().id) { mutableStateOf(false) }
    val tools = steps.filter { it.tool.isNotEmpty() }
    val current = steps.lastOrNull { it.running } ?: steps.last()
    val title = if (live) ((if (current.running) toolIng(current.tool) else toolVerb(current.tool)) ?: "Working") + " " + current.text.take(60)
    else "Used ${tools.size} tool${if (tools.size == 1) "" else "s"}" + tools.sumOf { it.sources.size }.let { n -> if (n == 0) "" else " · $n source${if (n == 1) "" else "s"}" }
    Surface(shape = RoundedCornerShape(12.dp), color = MaterialTheme.colorScheme.surfaceContainer, modifier = Modifier.fillMaxWidth().padding(vertical = 6.dp)) {
        Column {
            Row(Modifier.fillMaxWidth().clickable { open = !open }.padding(horizontal = 12.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                if (live) CircularProgressIndicator(Modifier.size(14.dp), strokeWidth = 2.dp)
                else Icon(toolIcon(tools.lastOrNull()?.tool) ?: Icons.Filled.Build, null, Modifier.size(16.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
                Spacer(Modifier.width(10.dp))
                Text(title, Modifier.weight(1f), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1)
                Icon(if (open) Icons.Filled.ExpandLess else Icons.Filled.ExpandMore, if (open) "Hide steps" else "Show steps", Modifier.size(18.dp))
            }
            if (open) Column(Modifier.padding(start = 12.dp, end = 12.dp, bottom = 10.dp)) { steps.forEach { StepLine(it) } }
        }
    }
}

@Composable
private fun StepLine(r: AgentRow) {
    var open by remember { mutableStateOf(false) }
    Column(Modifier.padding(vertical = 3.dp)) {
        Row(verticalAlignment = Alignment.Top, modifier = Modifier.clickable(enabled = r.sources.isNotEmpty()) { open = !open }) {
            Icon(if (r.tool.isEmpty()) Icons.Filled.ChatBubbleOutline else toolIcon(r.tool) ?: Icons.Filled.Build, null, Modifier.size(15.dp).padding(top = 2.dp))
            Spacer(Modifier.width(8.dp))
            val who = if (r.agent.isNotEmpty() && r.agent != "Muse") "${r.agent} · " else ""
            Text(who + (toolVerb(r.tool)?.let { "$it " } ?: "") + r.text, Modifier.weight(1f), style = MaterialTheme.typography.bodySmall, maxLines = if (open) 12 else 2)
            if (r.running) CircularProgressIndicator(Modifier.size(12.dp), strokeWidth = 1.5.dp)
            else if (r.sources.isNotEmpty()) Text("${r.sources.size}", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.primary)
        }
        if (open) r.sources.take(15).forEach { w ->
            Text(linked("[${w.title.take(90).replace("[", "(").replace("]", ")")}](${w.url})"), Modifier.padding(start = 23.dp, top = 2.dp), style = MaterialTheme.typography.bodySmall)
        }
    }
}

@Composable
private fun ThinkingDots() {
    val t = rememberInfiniteTransition(label = "dots")
    Row(Modifier.padding(vertical = 12.dp), verticalAlignment = Alignment.CenterVertically) {
        repeat(3) { i ->
            val alpha by t.animateFloat(0.2f, 1f, infiniteRepeatable(tween(600, delayMillis = i * 180), RepeatMode.Reverse), label = "d$i")
            Surface(shape = CircleShape, color = MaterialTheme.colorScheme.primary, modifier = Modifier.size(8.dp).alpha(alpha)) {}
            Spacer(Modifier.width(6.dp))
        }
    }
}

@Composable
private fun ErrorCard(error: String, canRetry: Boolean, onRetry: () -> Unit, openSettings: () -> Unit) {
    val friendly = when {
        error.contains("401") || error.contains("403") -> "Your API key was rejected. Check it in Settings."
        error.contains("402") || error.contains("insufficient", true) || error.contains("balance", true) -> "Your Venice balance is empty. Top it up, then retry."
        error.contains("429") -> "The model is busy (rate limited). Wait a moment and retry."
        error.startsWith("Network") -> "No connection. Check your internet and retry."
        else -> error
    }
    Surface(shape = RoundedCornerShape(12.dp), color = MaterialTheme.colorScheme.errorContainer, modifier = Modifier.fillMaxWidth().padding(vertical = 8.dp)) {
        Row(Modifier.padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon(Icons.Filled.ErrorOutline, null, tint = MaterialTheme.colorScheme.onErrorContainer)
            Spacer(Modifier.width(10.dp))
            Text(friendly, Modifier.weight(1f), color = MaterialTheme.colorScheme.onErrorContainer, style = MaterialTheme.typography.bodyMedium)
            val c = ButtonDefaults.textButtonColors(contentColor = MaterialTheme.colorScheme.onErrorContainer)
            if (friendly.contains("Settings")) TextButton(onClick = openSettings, colors = c) { Text("Settings", fontWeight = FontWeight.Bold) }
            else if (canRetry) TextButton(onClick = onRetry, colors = c) { Text("Retry", fontWeight = FontWeight.Bold) }
        }
    }
}

@Composable
private fun ChatsDialog(vm: MuseViewModel, close: () -> Unit) {
    val a = vm.agent
    AlertDialog(onDismissRequest = close, confirmButton = { TextButton(onClick = close) { Text("Close") } },
        title = { Text("Saved chats") },
        text = {
            if (a.chats.isEmpty()) Text("No saved chats yet. Chats save automatically.")
            else LazyColumn(Modifier.heightIn(max = 480.dp)) {
                items(a.chats, key = { it.id }) { c ->
                    Row(Modifier.fillMaxWidth().clickable { a.openChat(c.id); close() }.padding(vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                        Icon(if (c.mode == ChatMode.CHAT) Icons.Filled.ChatBubbleOutline else Icons.Filled.SmartToy, null, Modifier.size(18.dp))
                        Spacer(Modifier.width(8.dp))
                        Column(Modifier.weight(1f)) {
                            Text(c.title.ifBlank { "(untitled)" }, maxLines = 2)
                            Text(java.text.DateFormat.getDateTimeInstance(java.text.DateFormat.SHORT, java.text.DateFormat.SHORT).format(java.util.Date(c.time)),
                                style = MaterialTheme.typography.labelSmall)
                        }
                        IconButton(onClick = { a.deleteChat(c.id) }) { Icon(Icons.Filled.DeleteOutline, "Delete") }
                    }
                }
            }
        })
}

@Composable
private fun FilesDialog(vm: MuseViewModel, close: () -> Unit) {
    val a = vm.agent
    val ctx = androidx.compose.ui.platform.LocalContext.current
    var viewing by remember { mutableStateOf<java.io.File?>(null) }
    var exporting by remember { mutableStateOf<java.io.File?>(null) }
    val importer = rememberLauncherForActivityResult(ActivityResultContracts.OpenMultipleDocuments()) { uris -> a.attach(uris) }
    val exporter = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("*/*")) { uri ->
        val f = exporting; exporting = null
        if (uri != null && f != null) runCatching { ctx.contentResolver.openOutputStream(uri)!!.use { out -> f.inputStream().use { it.copyTo(out) } } }
    }
    val files = remember(a.filesVersion) {
        a.workspace.root.walkTopDown().filter { it.isFile }.sortedByDescending { it.lastModified() }.take(300).toList()
    }
    viewing?.let { f ->
        val text = remember(f) { runCatching { Workspace.extractText(f) }.getOrElse { "Could not read: ${it.message}" } }
        AlertDialog(onDismissRequest = { viewing = null }, confirmButton = { TextButton(onClick = { viewing = null }) { Text("Back") } },
            dismissButton = { TextButton(onClick = { exporting = f; exporter.launch(f.name) }) { Text("Save to phone") } },
            title = { Text(a.workspace.rel(f), maxLines = 2) },
            text = { SelectionContainer { Text(text.take(200_000), Modifier.verticalScroll(rememberScrollState()), fontFamily = FontFamily.Monospace, fontSize = 12.sp) } })
        return
    }
    AlertDialog(onDismissRequest = close, confirmButton = { TextButton(onClick = close) { Text("Close") } },
        dismissButton = { TextButton(onClick = { importer.launch(arrayOf("*/*")) }) { Text("Add files") } },
        title = { Text("Workspace") },
        text = {
            Column {
                Text("Your uploads and everything the agent creates. Tap a file to view or save it to your phone.", style = MaterialTheme.typography.bodySmall)
                if (files.isEmpty()) Text("Empty.", Modifier.padding(top = 12.dp))
                LazyColumn(Modifier.heightIn(max = 460.dp)) {
                    items(files, key = { it.path }) { f ->
                        Row(Modifier.fillMaxWidth().clickable { viewing = f }.padding(vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                            Icon(if (f.extension.lowercase() in Workspace.IMAGE) Icons.Filled.Image else Icons.Filled.Description, null, Modifier.size(18.dp))
                            Spacer(Modifier.width(8.dp))
                            Column(Modifier.weight(1f)) {
                                Text(a.workspace.rel(f), maxLines = 2)
                                Text(Workspace.human(f.length()), style = MaterialTheme.typography.labelSmall)
                            }
                        }
                    }
                }
            }
        })
}

private fun copyText(ctx: Context, text: String) {
    (ctx.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager).setPrimaryClip(ClipData.newPlainText("Muse", text))
}

/** Send to another app (Claude / ChatGPT apps use your subscription, so heavy coding costs nothing extra). */
private fun handoff(ctx: Context, text: String) {
    val send = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text)
    ctx.startActivity(Intent.createChooser(send, "Continue in…"))
}


