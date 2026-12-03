package com.uberbond.muse

import android.app.Application
import android.net.Uri
import android.provider.OpenableColumns
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.time.YearMonth

enum class ChatMode(val title: String) { CHAT("Chat"), AGENT("Agent") }

/** One row in the Brain tab: the user's message, a tool step, or the agent's answer. */
data class AgentRow(
    val id: Long, val kind: Kind, val text: String,
    val tool: String = "", val agent: String = "", val running: Boolean = false,
    val sources: List<WebResult> = emptyList(), val callId: String = "",
    val attachments: List<String> = emptyList(),
) {
    fun toJson(): JSONObject = JSONObject().put("id", id).put("kind", kind.name).put("text", text).put("tool", tool).put("agent", agent)
        .put("attachments", JSONArray(attachments))
        .put("sources", JSONArray(sources.map { JSONObject().put("t", it.title).put("u", it.url).put("s", it.source) }))

    companion object {
        fun fromJson(o: JSONObject) = AgentRow(o.getLong("id"), Kind.valueOf(o.getString("kind")), o.optString("text"), o.optString("tool"), o.optString("agent"),
            sources = o.optJSONArray("sources")?.let { a -> (0 until a.length()).map { a.getJSONObject(it).let { s -> WebResult(s.optString("t"), s.optString("u"), "", "", s.optString("s")) } } }.orEmpty(),
            attachments = o.optJSONArray("attachments")?.let { a -> (0 until a.length()).map { a.getString(it) } }.orEmpty())
    }
}

data class Attachment(val name: String, val path: String, val size: Long, val image: Boolean)
data class ChatSummary(val id: Long, val title: String, val time: Long, val mode: ChatMode)

/**
 * UI state + lifecycle for the pay-as-you-go agent: Chat and Agent modes, file uploads into the
 * workspace, saved conversations, and the per-task and monthly spend caps.
 */
class AgentSession(
    private val app: Application,
    private val scope: CoroutineScope,
    private val settings: () -> Settings,
    private val saveSettings: (Settings) -> Unit,
) {
    private val dir = app.filesDir
    val workspace = Workspace(File(dir, "workspace"))
    private val chatsDir = File(dir, "chats").apply { mkdirs() }

    val rows = mutableStateListOf<AgentRow>()
    val attachments = mutableStateListOf<Attachment>()
    val chats = mutableStateListOf<ChatSummary>()
    var mode by mutableStateOf(ChatMode.AGENT)
    var running by mutableStateOf(false); private set
    var taskSpent by mutableStateOf(0.0); private set
    var error by mutableStateOf(""); private set
    var uploading by mutableStateOf(false); private set
    /** Bumped whenever workspace files change, so the file browser refreshes. */
    var filesVersion by mutableStateOf(0); private set

    private var chatId = System.currentTimeMillis()
    private var history: List<ChatMsg> = emptyList()
    @Volatile private var cancel = false
    private var nextId = System.currentTimeMillis()
    private var prices: Map<String, Pair<Double, Double>> = emptyMap()
    /** Every page the agent reads, searchable offline. */
    private val index by lazy { LocalIndex(File(dir, "agent-index.jsonl")) }
    private val runner by lazy { AndroidTools.WebViewRunner(app) }

    private val month get() = YearMonth.now().toString()
    val monthSpent get() = settings().spentThisMonth(month).toDouble()

    init {
        scope.launch(Dispatchers.IO) {
            AndroidTools.init(app)
            val list = loadChatList()
            withContext(Dispatchers.Main) { chats.addAll(list); list.firstOrNull()?.let { openChat(it.id) } }
        }
    }

    /** Bumped on every send/stop/switch, so a stopped run's late events and results are ignored. */
    @Volatile private var gen = 0
    private data class Turn(val text: String, val atts: List<Attachment>, val historyBefore: List<ChatMsg>, val mode: ChatMode)
    private var lastTurn: Turn? = null
    private val streamBuf = StringBuilder()
    @Volatile private var flushScheduled = false
    private var streamingId = -1L

    /** Stops immediately: the screen is released at once; the background call is cut at its next chunk. */
    fun stop() {
        if (!running) return
        cancel = true; gen++
        flushStream(); dropEmptyStream()
        lastTurn?.let { t -> history = t.historyBefore + ChatMsg("user", t.text) + ChatMsg("assistant", "[stopped by the user before finishing]") }
        running = false
        rows.replaceAll { if (it.running) it.copy(running = false) else it }
        saveChat()
    }

    /** Re-runs the last question (after an error, a stop, or to get another answer). */
    fun retry() {
        val t = lastTurn ?: return
        if (running) return
        rollback(t); attachments.addAll(t.atts); mode = t.mode
        send(t.text)
    }

    /** Takes back the last question so it can be edited; returns its text. */
    fun editLast(): String {
        val t = lastTurn ?: return ""
        if (running) return ""
        rollback(t); attachments.addAll(t.atts); lastTurn = null; saveChat()
        return t.text
    }

    private fun rollback(t: Turn) {
        val i = rows.indexOfLast { it.kind == Kind.USER }
        if (i >= 0) rows.removeRange(i, rows.size)
        history = t.historyBefore; error = ""
    }

    val canRetry get() = !running && lastTurn != null

    /** For screenshot tests only: show a conversation in a given state without calling any API. */
    internal fun preview(rowsIn: List<AgentRow>, runningIn: Boolean, errorIn: String = "", spent: Double = 0.0) {
        rows.clear(); rows.addAll(rowsIn); running = runningIn; error = errorIn; taskSpent = spent
        lastTurn = Turn(rowsIn.lastOrNull { it.kind == Kind.USER }?.text.orEmpty(), emptyList(), emptyList(), mode)
    }

    fun newChat() {
        if (running) return
        lastTurn = null
        rows.clear(); history = emptyList(); taskSpent = 0.0; error = ""; attachments.clear(); chatId = System.currentTimeMillis()
    }

    // ------------------------------------------------------------ uploads

    fun attach(uris: List<Uri>) {
        if (uris.isEmpty()) return
        uploading = true
        scope.launch(Dispatchers.IO) {
            val added = uris.mapNotNull { uri -> runCatching { copyIn(uri) }.getOrNull() }
            withContext(Dispatchers.Main) {
                attachments.addAll(added); uploading = false; filesVersion++
                if (added.size < uris.size) error = "Some files could not be read."
            }
        }
    }

    private fun copyIn(uri: Uri): Attachment {
        val cr = app.contentResolver
        var name = cr.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c -> if (c.moveToFirst()) c.getString(0) else null }
            ?: uri.lastPathSegment?.substringAfterLast('/') ?: "file"
        name = name.replace(Regex("[\\\\/:*?\"<>|]"), "_")
        val up = workspace.resolve("uploads").apply { mkdirs() }
        var f = File(up, name); var n = 2
        while (f.exists()) { f = File(up, name.substringBeforeLast('.') + "-$n" + (if ('.' in name) "." + name.substringAfterLast('.') else "")); n++ }
        cr.openInputStream(uri)!!.use { input -> f.outputStream().use { input.copyTo(it) } }
        return Attachment(f.name, workspace.rel(f), f.length(), f.extension.lowercase() in Workspace.IMAGE)
    }

    fun removeAttachment(a: Attachment) { attachments.remove(a) }

    /** Message text + image data for the attachments: small documents are inlined, big ones are left for read_file. */
    private fun packAttachments(text: String, atts: List<Attachment>): Pair<String, List<String>> {
        if (atts.isEmpty()) return text to emptyList()
        val images = atts.filter { it.image }.mapNotNull { a -> AndroidTools.imageDataUrl(workspace.resolve(a.path)) }
        val sb = StringBuilder(text).append("\n\n[Attached files, saved in the workspace]")
        atts.forEach { a ->
            sb.append("\n- ${a.path} (${Workspace.human(a.size)})${if (a.image) " (image, shown below)" else ""}")
        }
        var inlined = 0
        atts.filter { !it.image }.forEach { a ->
            val body = runCatching { Workspace.extractText(workspace.resolve(a.path)) }.getOrDefault("")
            if (body.isNotBlank() && inlined + body.length <= 60_000) {
                sb.append("\n\n===== ${a.path} =====\n").append(body); inlined += body.length
            } else if (body.isNotBlank()) sb.append("\n(${a.path} is long: ${body.length} chars. Read it with read_file in pages.)")
        }
        return sb.toString() to images
    }

    // ------------------------------------------------------------ sending

    private fun recordSpend(usd: Double) {
        if (usd <= 0) return
        val s = settings(); val m = month
        saveSettings(s.copy(monthSpent = s.spentThisMonth(m) + usd.toFloat(), spentMonth = m))
    }

    fun send(text: String): Boolean {
        val s = settings()
        if (running || (text.isBlank() && attachments.isEmpty())) return false
        if (s.cloudKey.isBlank()) { error = "Add your API key in Settings → Brain (cloud) first."; return false }
        val left = s.monthlyCap - s.spentThisMonth(month)
        if (left <= 0.005f) { error = "Monthly cap of \$%.2f reached. Raise it in Settings.".format(java.util.Locale.ROOT, s.monthlyCap); return false }
        error = ""; cancel = false; running = true; taskSpent = 0.0
        val myGen = ++gen
        val atts = attachments.toList(); attachments.clear()
        val shown = text.trim().ifEmpty { "(see attached)" }
        lastTurn = Turn(shown, atts, history, mode)
        rows.add(AgentRow(nextId++, Kind.USER, shown, attachments = atts.map { it.name }))
        val m = mode
        val budget = Budget(minOf(if (m == ChatMode.CHAT) minOf(s.taskBudget, 0.10f) else s.taskBudget, left).toDouble())
        scope.launch {
            try {
                val (msg, images) = withContext(Dispatchers.IO) { packAttachments(shown, atts) }
                val http = RealHttp
                if (prices.isEmpty() && s.cloudBaseUrl.contains("venice.ai")) prices = withContext(Dispatchers.IO) {
                    http.get(s.cloudBaseUrl.trimEnd('/') + "/models")?.second?.let(CloudClient::parseVenicePrices).orEmpty()
                }
                val client = CloudClient(s.cloudBaseUrl, s.cloudKey, http, prices)
                val research = withContext(Dispatchers.IO) { Research(http, client, s.researchConfig(), budget, index) }   // index loads from disk
                val agent = Agent(client, research, s.roles(), budget, FileNotes(File(dir, "agent-notes")),
                    onEvent = { e ->
                        if (gen != myGen) return@Agent
                        if (e is AgentEvent.Delta) appendStream(e.text) else scope.launch(Dispatchers.Main) { if (gen == myGen) onEvent(e) }
                    },
                    cancelled = { cancel || gen != myGen },
                    maxSteps = if (m == ChatMode.CHAT) 6 else 30,
                    toolset = if (m == ChatMode.CHAT) Agent.CHAT_TOOLS else Agent.AGENT_TOOLS,
                    systemPrompt = if (m == ChatMode.CHAT) Agent.CHAT else Agent.SYSTEM,
                    workspace = workspace, runner = runner, imageLoader = AndroidTools::imageDataUrl)
                val result = agent.run(history, msg, images)
                withContext(Dispatchers.Main) {
                    recordSpend(budget.spent)
                    // a stopped run's late result is ignored: stop() already recorded the turn as stopped
                    if (gen == myGen) { history = result; taskSpent = budget.spent }
                }
            } catch (e: Exception) {
                withContext(Dispatchers.Main) { if (gen == myGen) error = e.message ?: e.toString(); recordSpend(budget.spent) }
            } finally {
                withContext(Dispatchers.Main) {
                    filesVersion++
                    if (gen == myGen) {
                        flushStream(); dropEmptyStream()
                        running = false
                        rows.replaceAll { if (it.running) it.copy(running = false) else it }
                        saveChat()
                    }
                }
            }
        }
        return true
    }

    // ------------------------------------------------------------ streaming (batched ~20 fps so long answers stay smooth)

    private fun appendStream(t: String) {
        synchronized(streamBuf) { streamBuf.append(t) }
        if (!flushScheduled) { flushScheduled = true; scope.launch(Dispatchers.Main) { delay(50); flushScheduled = false; flushStream() } }
    }

    private fun flushStream() {
        val t = synchronized(streamBuf) { streamBuf.toString().also { streamBuf.setLength(0) } }
        if (t.isEmpty()) return
        val i = rows.indexOfLast { it.id == streamingId }
        if (i >= 0) rows[i] = rows[i].copy(text = rows[i].text + t)
        else { streamingId = nextId++; rows.add(AgentRow(streamingId, Kind.MUSE, t, running = true)) }
    }

    private fun dropEmptyStream() {
        val i = rows.indexOfLast { it.id == streamingId }
        if (i >= 0 && rows[i].text.isBlank()) rows.removeAt(i)
        else if (i >= 0) rows[i] = rows[i].copy(running = false)
        streamingId = -1
    }

    private fun onEvent(e: AgentEvent) {
        when (e) {
            is AgentEvent.Delta -> appendStream(e.text)
            is AgentEvent.Thinking -> { flushStream(); dropEmptyStream(); streamingId = nextId++; rows.add(AgentRow(streamingId, Kind.MUSE, "", running = true)) }
            is AgentEvent.Say -> {
                flushStream()
                val i = rows.indexOfLast { it.id == streamingId }
                if (i >= 0 && e.agent == "Muse") { rows[i] = rows[i].copy(text = e.text, running = false); streamingId = -1 }
                else if (e.text.isNotBlank()) rows.add(AgentRow(nextId++, if (e.agent == "Muse") Kind.MUSE else Kind.NOTE, e.text, agent = e.agent))
            }
            is AgentEvent.ToolStart -> {
                if (e.agent == "Muse") { flushStream(); dropEmptyStream() }
                rows.add(AgentRow(nextId++, Kind.NOTE, e.summary, e.name, e.agent, running = true, callId = e.agent + e.id))
            }
            is AgentEvent.ToolDone -> {
                val i = rows.indexOfLast { it.callId == e.agent + e.id }
                val row = AgentRow(nextId++, Kind.NOTE, e.summary, e.name, e.agent, false, e.sources, e.agent + e.id)
                if (i >= 0) rows[i] = row.copy(id = rows[i].id) else rows.add(row)
                if (e.name in setOf("write_file", "edit_file", "delete_file")) filesVersion++
            }
            is AgentEvent.Spend -> taskSpent = e.usd
            is AgentEvent.Final -> {
                flushStream()
                val i = rows.indexOfLast { it.id == streamingId }
                if (i >= 0) rows[i] = rows[i].copy(text = e.text, running = false) else rows.add(AgentRow(nextId++, Kind.MUSE, e.text))
                streamingId = -1
            }
            is AgentEvent.Failed -> { flushStream(); dropEmptyStream(); if (e.error != "Stopped") error = e.error }
        }
    }

    // ------------------------------------------------------------ saved chats

    private fun chatFile(id: Long) = File(chatsDir, "$id.json")

    private fun saveChat() {
        if (rows.isEmpty()) return
        val title = rows.firstOrNull { it.kind == Kind.USER }?.text?.lineSequence()?.firstOrNull().orEmpty().take(70)
        val id = chatId; val m = mode; val rs = rows.toList(); val h = history
        scope.launch(Dispatchers.IO) {
            runCatching {
                val o = JSONObject().put("id", id).put("title", title).put("time", System.currentTimeMillis()).put("mode", m.name)
                    .put("rows", JSONArray(rs.map { it.toJson() })).put("history", JSONArray(h.map { it.toStore() }))
                chatFile(id).writeText(o.toString())
            }
        }
        chats.removeAll { it.id == id }; chats.add(0, ChatSummary(id, title, System.currentTimeMillis(), mode))
    }

    private fun loadChatList(): List<ChatSummary> = chatsDir.listFiles { f -> f.extension == "json" }.orEmpty().mapNotNull { f ->
        runCatching { val o = JSONObject(f.readText()); ChatSummary(o.getLong("id"), o.optString("title"), o.optLong("time"), ChatMode.valueOf(o.optString("mode", "AGENT"))) }.getOrNull()
    }.sortedByDescending { it.time }

    fun openChat(id: Long) {
        if (running) return
        lastTurn = null
        val o = runCatching { JSONObject(chatFile(id).readText()) }.getOrNull() ?: return
        rows.clear(); attachments.clear(); error = ""; taskSpent = 0.0
        o.optJSONArray("rows")?.let { a -> for (i in 0 until a.length()) rows.add(AgentRow.fromJson(a.getJSONObject(i))) }
        history = o.optJSONArray("history")?.let { a -> (0 until a.length()).map { chatMsgFromStore(a.getJSONObject(it)) } }.orEmpty()
        chatId = id; mode = ChatMode.valueOf(o.optString("mode", "AGENT"))
        nextId = maxOf(nextId, (rows.maxOfOrNull { it.id } ?: 0) + 1)
    }

    fun deleteChat(id: Long) {
        chatFile(id).delete(); chats.removeAll { it.id == id }
        if (id == chatId) newChat()
    }
}
