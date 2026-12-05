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

enum class ChatMode(val title: String) { CHAT("Chat"), PLAN("Plan"), AGENT("Agent") }

/** One row in the Brain tab: the user's message, a tool step, or the agent's answer. */
data class AgentRow(
    val id: Long, val kind: Kind, val text: String,
    val tool: String = "", val agent: String = "", val running: Boolean = false,
    val sources: List<WebResult> = emptyList(), val callId: String = "",
    val attachments: List<String> = emptyList(),
    /** Pictures in this row (absolute paths): images the agent generated. */
    val images: List<String> = emptyList(),
) {
    fun toJson(): JSONObject = JSONObject().put("id", id).put("kind", kind.name).put("text", text).put("tool", tool).put("agent", agent)
        .put("attachments", JSONArray(attachments)).put("images", JSONArray(images))
        .put("sources", JSONArray(sources.map { JSONObject().put("t", it.title).put("u", it.url).put("s", it.source) }))

    companion object {
        fun fromJson(o: JSONObject) = AgentRow(o.getLong("id"), Kind.valueOf(o.getString("kind")), o.optString("text"), o.optString("tool"), o.optString("agent"),
            sources = o.optJSONArray("sources")?.let { a -> (0 until a.length()).map { a.getJSONObject(it).let { s -> WebResult(s.optString("t"), s.optString("u"), "", "", s.optString("s")) } } }.orEmpty(),
            attachments = o.optJSONArray("attachments")?.let { a -> (0 until a.length()).map { a.getString(it) } }.orEmpty(),
            images = o.optJSONArray("images")?.let { a -> (0 until a.length()).map { a.getString(it) } }.orEmpty())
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
    private val privateRoot = File(dir, "workspace")
    /** With full access the workspace is a normal folder he can open in any file manager (and Termux can reach). */
    val sharedRoot = File(Workspace.SHARED_ROOT, "Muse")
    private var wsCache: Workspace? = null
    val allFilesGranted get() = runCatching { android.os.Environment.isExternalStorageManager() }.getOrDefault(false)
    val fullAccessActive get() = settings().fullAccess && allFilesGranted
    val workspace: Workspace get() {
        val full = fullAccessActive
        wsCache?.let { if (it.fullAccess == full) return it }
        val root = if (full) sharedRoot.also { it.mkdirs() } else privateRoot
        if (full) scope.launch(kotlinx.coroutines.Dispatchers.IO) { migrate(root) }
        return Workspace(root, full).also { wsCache = it }
    }

    /** First switch to the shared folder: bring the private workspace along. */
    private fun migrate(to: File) {
        // runs off the main thread: copying a big private workspace used to freeze the screen right after granting access
        if (to.list()?.isNotEmpty() == true) return
        runCatching { if (privateRoot.isDirectory) privateRoot.copyRecursively(to, overwrite = false) else to.mkdirs() }
    }

    private fun shells(ws: Workspace): Map<String, Shell> {
        if (!settings().fullAccess) return emptyMap()
        val local = LocalShell(env = mapOf("HOME" to ws.root.path, "TMPDIR" to app.cacheDir.path))
        return if (TermuxShell.ready(app)) mapOf("termux" to TermuxShell(app), "phone" to local) else mapOf("phone" to local)
    }
    private val chatsDir = File(dir, "chats").apply { mkdirs() }

    val rows = mutableStateListOf<AgentRow>()
    val attachments = mutableStateListOf<Attachment>()
    val chats = mutableStateListOf<ChatSummary>()
    var mode by mutableStateOf(ChatMode.AGENT)
    var running by mutableStateOf(false); private set
    var taskSpent by mutableStateOf(0.0); private set
    var error by mutableStateOf(""); private set
    var uploading by mutableStateOf(false); private set
    /** Installed Claude Code plugins (skills, commands, subagents, MCP servers). */
    val plugins = PluginStore(File(dir, "plugins"))
    /** His documents, searchable offline (Knowledge page). */
    val knowledge = KnowledgeBase(File(dir, "knowledge"))
    var knowledgeVersion by androidx.compose.runtime.mutableIntStateOf(0)
    /** Roleplay characters (SillyTavern cards). */
    val characters = CharacterStore(File(dir, "characters"))
    var charactersVersion by androidx.compose.runtime.mutableIntStateOf(0)
    /** The character this chat is with, or null for Muse itself. */
    var character by mutableStateOf<CharacterCard?>(null)
    /** The agent's live checklist (todo_write). */
    val todos = mutableStateListOf<Todo>()
    /** Plan mode: a plan waiting for approval. */
    var pendingPlan by mutableStateOf<String?>(null); private set
    var installing by mutableStateOf(""); private set
    var pluginMsg by mutableStateOf("")
    var pluginsVersion by mutableStateOf(0); private set
    var showPlugins by mutableStateOf(false)
    /** Text shared into Muse from another app, picked up by the composer. */
    var draft by mutableStateOf("")
    private var imagePrices: Map<String, Double> = emptyMap()
    private var hub: McpHub? = null
    private var hubKey = ""
    /** Bumped whenever workspace files change, so the file browser refreshes. */
    var filesVersion by mutableStateOf(0); private set

    var chatId by mutableStateOf(System.currentTimeMillis()); private set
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
    internal fun preview(rowsIn: List<AgentRow>, runningIn: Boolean, errorIn: String = "", spent: Double = 0.0,
                         todosIn: List<Todo> = emptyList(), plan: String? = null) {
        rows.clear(); rows.addAll(rowsIn); running = runningIn; error = errorIn; taskSpent = spent
        todos.clear(); todos.addAll(todosIn); pendingPlan = plan; pluginsVersion++
        lastTurn = Turn(rowsIn.lastOrNull { it.kind == Kind.USER }?.text.orEmpty(), emptyList(), emptyList(), mode)
    }

    fun newChat() {
        if (running) return
        lastTurn = null; todos.clear(); pendingPlan = null
        rows.clear(); history = emptyList(); taskSpent = 0.0; error = ""; attachments.clear(); chatId = System.currentTimeMillis()
        character = null
    }

    // ------------------------------------------------------------ characters and documents

    fun greetings(card: CharacterCard) = (listOf(card.firstMes) + card.alternateGreetings).filter { it.isNotBlank() }

    /** New chat with a character; it opens with its greeting (alternate greetings via [nextGreeting]). */
    fun startCharacter(card: CharacterCard, greeting: Int = 0) {
        if (running) return
        newChat(); character = card; mode = ChatMode.CHAT
        val g = greetings(card).getOrNull(greeting)?.let { Cards.fill(it, card, settings().userName) }.orEmpty()
        if (g.isNotBlank()) { rows.add(AgentRow(nextId++, Kind.MUSE, g, agent = card.name)); history = listOf(ChatMsg("assistant", g)) }
    }

    /** Swipe to the card's next greeting before the first message. */
    fun nextGreeting() {
        val card = character ?: return
        if (running || rows.any { it.kind == Kind.USER }) return
        val all = greetings(card); if (all.size < 2) return
        val cur = all.indexOfFirst { Cards.fill(it, card, settings().userName) == rows.firstOrNull()?.text }
        val next = all[(cur + 1).mod(all.size)].let { Cards.fill(it, card, settings().userName) }
        rows.clear(); rows.add(AgentRow(nextId++, Kind.MUSE, next, agent = card.name)); history = listOf(ChatMsg("assistant", next))
    }

    fun importCharacter(uri: Uri): String = runCatching {
        val bytes = app.contentResolver.openInputStream(uri)!!.use { it.readBytes() }
        val name = displayName(uri)
        characters.import(bytes, name)?.also { charactersVersion++ }?.let { "Added ${it.name}" } ?: "That file isn't a character card (PNG or JSON)."
    }.getOrElse { "Could not read it: ${it.message}" }

    fun deleteCharacter(id: String) { characters.delete(id); charactersVersion++ }

    fun saveCharacter(card: CharacterCard) { characters.save(card); charactersVersion++ }

    /** Adds documents to Knowledge; returns a short report. */
    fun addKnowledge(uris: List<Uri>, done: (String) -> Unit) {
        scope.launch(Dispatchers.IO) {
            val report = uris.map { uri ->
                runCatching {
                    val name = displayName(uri)
                    val n = knowledge.add(name, app.contentResolver.openInputStream(uri)!!.use { it.readBytes() })
                    if (n == 0) "$name: no text found" else "$name: $n passages"
                }.getOrElse { "error: ${it.message}" }
            }.joinToString("\n")
            withContext(Dispatchers.Main) { knowledgeVersion++; done(report) }
        }
    }

    fun removeKnowledge(name: String) { scope.launch(Dispatchers.IO) { knowledge.remove(name); withContext(Dispatchers.Main) { knowledgeVersion++ } } }

    private fun displayName(uri: Uri): String = runCatching {
        app.contentResolver.query(uri, arrayOf(android.provider.OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c -> if (c.moveToFirst()) c.getString(0) else null }
    }.getOrNull() ?: uri.lastPathSegment?.substringAfterLast('/') ?: "file"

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
        if (running || (text.isBlank() && attachments.isEmpty())) return false
        var prompt = text.trim()
        if (prompt.startsWith("/")) {
            when (val r = slash(prompt)) {
                null -> return true
                else -> prompt = r
            }
        }
        val s = settings()
        if (s.cloudKey.isBlank()) { error = "Add your API key in Settings → Brain (cloud) first."; return false }
        val left = s.monthlyCap - s.spentThisMonth(month)
        if (left <= 0.005f) { error = "Monthly cap of \$%.2f reached. Raise it in Settings.".format(java.util.Locale.ROOT, s.monthlyCap); return false }
        error = ""; cancel = false; running = true; taskSpent = 0.0
        val myGen = ++gen
        val atts = attachments.toList(); attachments.clear()
        val shown = text.trim().ifEmpty { "(see attached)" }
        prompt = prompt.ifEmpty { shown }
        pendingPlan = null
        lastTurn = Turn(shown, atts, history, mode)
        rows.add(AgentRow(nextId++, Kind.USER, shown, attachments = atts.map { it.name }))
        val m = mode
        val card = character
        val recentText = history.takeLast(6).joinToString("\n") { it.content } + "\n" + prompt
        val budget = Budget(minOf(if (m == ChatMode.CHAT) minOf(s.taskBudget, 0.10f) else s.taskBudget, left).toDouble())
        scope.launch {
            try {
                val (msg, images) = withContext(Dispatchers.IO) { packAttachments(prompt, atts) }
                val http = RealHttp
                if (prices.isEmpty() && s.cloudBaseUrl.contains("venice.ai")) prices = withContext(Dispatchers.IO) {
                    http.get(s.cloudBaseUrl.trimEnd('/') + "/models")?.second?.let(CloudClient::parseVenicePrices).orEmpty()
                }
                val client = CloudClient(s.cloudBaseUrl, s.cloudKey, http, prices)
                val research = withContext(Dispatchers.IO) { Research(http, client, s.researchConfig(), budget, index) }   // index loads from disk
                val mcpHub = if (m == ChatMode.CHAT || card != null) null else mcpHub(s, http)
                val memory = withContext(Dispatchers.IO) { readMemory() }
                val ws = withContext(Dispatchers.IO) { workspace }
                if (imagePrices.isEmpty() && s.cloudBaseUrl.contains("venice.ai")) imagePrices = withContext(Dispatchers.IO) {
                    http.get(s.cloudBaseUrl.trimEnd('/') + "/models?type=image")?.second?.let(::parseImagePrices).orEmpty()
                }
                val phone = if (m == ChatMode.PLAN) null else AndroidPhone(app, { workspace }, s.cloudBaseUrl, s.cloudKey, http, imagePrices)
                if (m != ChatMode.CHAT) MuseRunService.start(app, shown.lineSequence().first().take(100))
                val agent = Agent(client, research, s.roles(), budget, FileNotes(File(dir, "agent-notes")),
                    onEvent = { e ->
                        if (gen != myGen) return@Agent
                        if (e is AgentEvent.Delta) appendStream(e.text) else scope.launch(Dispatchers.Main) { if (gen == myGen) onEvent(e) }
                    },
                    cancelled = { cancel || gen != myGen },
                    maxSteps = if (card != null) 4 else when (m) { ChatMode.CHAT -> 6; ChatMode.PLAN -> 20; ChatMode.AGENT -> 40 },
                    toolset = if (card != null) setOf("web_search", "read_page") else when (m) { ChatMode.CHAT -> Agent.CHAT_TOOLS; ChatMode.PLAN -> Agent.PLAN_TOOLS; ChatMode.AGENT -> Agent.FULL_TOOLS },
                    systemPrompt = if (card != null) Cards.systemPrompt(card, s.userName, recentText) else if (m == ChatMode.CHAT) Agent.CHAT else Agent.SYSTEM,
                    persona = card != null, knowledge = knowledge, name = "Muse",
                    workspace = ws, runner = runner, imageLoader = AndroidTools::imageDataUrl,
                    plugins = if (card != null) null else plugins, mcp = mcpHub, memory = if (card != null) "" else memory, shells = if (m == ChatMode.AGENT) shells(ws) else emptyMap(),
                    phone = if (m == ChatMode.AGENT) phone else null, imageModel = s.roleImage)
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
                    MuseRunService.stop(app)
                    if (gen == myGen && !MainActivity.visible) {
                        val last = rows.lastOrNull { it.kind == Kind.MUSE && it.text.isNotBlank() }?.text
                        AndroidPhone.notify(app, if (error.isNotEmpty()) "Muse hit a problem" else "Muse finished", error.ifEmpty { last?.take(300) ?: "Done." }, 4208)
                    }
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
            is AgentEvent.Todos -> { todos.clear(); todos.addAll(e.items) }
            is AgentEvent.Plan -> pendingPlan = e.text
            is AgentEvent.Image -> { flushStream(); dropEmptyStream(); rows.add(AgentRow(nextId++, Kind.MUSE, "", images = listOf(e.path))); filesVersion++ }
        }
    }

    // ------------------------------------------------------------ sharing into Muse

    /** Text or files shared from another app (share sheet, or "Ask Muse" on selected text). */
    fun receive(intent: android.content.Intent) {
        val text = intent.getCharSequenceExtra(android.content.Intent.EXTRA_PROCESS_TEXT)?.toString()
            ?: intent.getStringExtra(android.content.Intent.EXTRA_TEXT)
        val subject = intent.getStringExtra(android.content.Intent.EXTRA_SUBJECT)
        val uris = when (intent.action) {
            android.content.Intent.ACTION_SEND -> listOfNotNull(intent.getParcelableExtra(android.content.Intent.EXTRA_STREAM, Uri::class.java))
            android.content.Intent.ACTION_SEND_MULTIPLE -> intent.getParcelableArrayListExtra(android.content.Intent.EXTRA_STREAM, Uri::class.java).orEmpty()
            else -> emptyList()
        }
        if (running) { error = "Muse is busy; shared item kept in the box once it finishes." }
        if (uris.isNotEmpty()) attach(uris)
        val t = listOfNotNull(subject, text).joinToString("\n").trim()
        if (t.isNotEmpty()) draft = if (intent.action == android.content.Intent.ACTION_PROCESS_TEXT) "\"$t\"\n\n" else t
    }

    // ------------------------------------------------------------ plan mode

    fun approvePlan() {
        if (running || pendingPlan == null) return
        pendingPlan = null; mode = ChatMode.AGENT
        send("Plan approved. Execute it now, step by step, tracking progress with todo_write.")
    }

    fun rejectPlan() { pendingPlan = null; mode = ChatMode.PLAN }

    // ------------------------------------------------------------ memory (MUSE.md, like CLAUDE.md)

    private val memoryFile get() = workspace.resolve("MUSE.md")
    private fun readMemory() = runCatching { memoryFile.takeIf { it.isFile }?.readText() }.getOrNull().orEmpty()

    // ------------------------------------------------------------ MCP

    private suspend fun mcpHub(s: Settings, http: Http): McpHub = withContext(Dispatchers.IO) {
        val servers = (if (s.mcpBuiltins) PluginStore.BUILTIN_MCP else emptyList()) + plugins.mcpServers() + Mcp.parseUserServers(s.mcpUrls)
        val key = servers.joinToString("|") { it.url }
        hub?.takeIf { key == hubKey } ?: McpHub(http, servers).also { hub = it; hubKey = key }
    }

    // ------------------------------------------------------------ plugins

    fun installPlugin(input: String) {
        val id = PluginStore.repoId(input)
        if (id == null) { pluginMsg = "Enter a GitHub repo, like obra/superpowers or a github.com link."; return }
        if (installing.isNotEmpty()) return
        installing = id; pluginMsg = ""
        scope.launch(Dispatchers.IO) {
            val msg = runCatching {
                val c = java.net.URL("https://codeload.github.com/$id/zip/HEAD").openConnection() as java.net.HttpURLConnection
                c.connectTimeout = 20_000; c.readTimeout = 90_000; c.instanceFollowRedirects = true
                c.setRequestProperty("User-Agent", RealHttp.UA)
                if (c.responseCode != 200) error(if (c.responseCode == 404) "repo not found (private or misspelled)" else "GitHub returned ${c.responseCode}")
                val p = c.inputStream.buffered(256 * 1024).use { plugins.installZip(id, "https://github.com/$id", it) }
                val agents = p.plugins.sumOf { it.agents.size }; val cmds = p.plugins.sumOf { it.commands.size }; val mcp = p.plugins.sumOf { it.mcp.size }
                "Installed $id: ${p.skillCount} skills, $cmds commands, $agents agents" + (if (mcp > 0) ", $mcp MCP servers" else "") +
                    (if (p.plugins.size > 1) " in ${p.plugins.size} plugins" else "") + "."
            }.getOrElse { "Install failed: ${it.message}" }
            withContext(Dispatchers.Main) { installing = ""; pluginMsg = msg; pluginsVersion++ }
        }
    }

    fun removePack(id: String) { plugins.remove(id); pluginsVersion++ }
    fun togglePlugin(id: String, name: String, on: Boolean) { plugins.setEnabled(id, name, on); pluginsVersion++ }

    // ------------------------------------------------------------ slash commands

    data class SlashItem(val name: String, val hint: String, val description: String)

    val builtinCommands = listOf(
        SlashItem("help", "", "What Muse can do"), SlashItem("plan", "[task]", "Plan mode: research and propose a plan before changing anything"),
        SlashItem("agent", "[task]", "Agent mode: full tools"), SlashItem("chat", "[message]", "Chat mode: fast conversation"),
        SlashItem("clear", "", "Start a new conversation"), SlashItem("compact", "", "Shrink old tool output to free context"),
        SlashItem("plugins", "", "Install and manage plugins"), SlashItem("skills", "", "List installed skills"),
        SlashItem("agents", "", "List subagents"), SlashItem("mcp", "", "MCP servers and their tools"),
        SlashItem("memory", "", "Show MUSE.md, your standing instructions"), SlashItem("remember", "<text>", "Add a line to MUSE.md"),
        SlashItem("init", "", "Have the agent write MUSE.md from your workspace"),
        SlashItem("model", "[id]", "Show or change the brain model"), SlashItem("cost", "", "Spending so far"),
    )

    /** Commands matching what he is typing after "/": built-ins, plugin commands, then skills. */
    fun slashSuggestions(input: String): List<SlashItem> {
        if (!input.startsWith("/") || input.contains(' ') || input.contains('\n')) return emptyList()
        val q = input.removePrefix("/").lowercase()
        val all = builtinCommands + plugins.commands().map { SlashItem(it.name, it.argHint, it.description.ifBlank { "from ${it.plugin}" }) } +
            plugins.skills().map { SlashItem(it.name, "", "skill · " + it.description) }
        return all.distinctBy { it.name }.filter { it.name.lowercase().startsWith(q) }.take(30) +
            all.distinctBy { it.name }.filter { !it.name.lowercase().startsWith(q) && q.length >= 2 && it.name.lowercase().contains(q) }.take(10)
    }

    private fun local(text: String) { rows.add(AgentRow(nextId++, Kind.MUSE, text)) }

    /** Runs a slash command. Returns null when it was handled on the phone, or the prompt to send to the agent. */
    private fun slash(input: String): String? {
        val name = input.removePrefix("/").substringBefore(' ').substringBefore('\n').lowercase()
        val args = input.removePrefix("/").drop(name.length).trim()
        when (name) {
            "help" -> local(buildString {
                append("**Muse 5**: a Claude Code-style agent on pay-as-you-go models.\n\n")
                append("**Modes**: Chat (fast), Plan (research, then a plan you approve), Agent (does the work).\n\n**Commands**\n")
                builtinCommands.forEach { append("- `/${it.name}${if (it.hint.isNotEmpty()) " " + it.hint else ""}`: ${it.description}\n") }
                val pc = plugins.commands(); if (pc.isNotEmpty()) append("\n**Plugin commands**: ").append(pc.take(40).joinToString(", ") { "`/${it.name}`" }).append('\n')
                append("\n${plugins.skills().size} skills, ${plugins.agents().size} subagents installed. Type `/` for the full list.")
            })
            "clear", "new" -> newChat()
            "chat", "agent", "plan" -> {
                mode = ChatMode.valueOf(name.uppercase())
                if (args.isNotEmpty()) return args
            }
            "plugins", "plugin" -> {
                if (args.startsWith("install ")) installPlugin(args.removePrefix("install ").trim()) else showPlugins = true
            }
            "skills" -> local(plugins.skills().let { sk ->
                if (sk.isEmpty()) "No skills yet. Open `/plugins` and install one." else "**${sk.size} skills**\n\n" +
                    sk.take(150).joinToString("\n") { "- **${it.name}** (${it.plugin}): ${it.description.take(120)}" } + if (sk.size > 150) "\n- … ${sk.size - 150} more" else ""
            })
            "agents" -> local(plugins.agents().let { ag ->
                "**Subagents**\n\n- **general-purpose**: built in\n" + ag.take(150).joinToString("\n") { "- **${it.name}** (${it.plugin}): ${it.description.take(120)}" }
            })
            "mcp" -> {
                val s = settings()
                local("Connecting to MCP servers…")
                scope.launch {
                    val h = mcpHub(s, RealHttp)
                    val txt = withContext(Dispatchers.IO) { h.connectAll(); h.status() + "\n\n" + h.tools().joinToString("\n") { "- `${it.exposed}`: ${it.description.take(100)}" } }
                    local("**MCP servers**\n\n" + txt.ifBlank { "None configured." })
                }
            }
            "memory" -> local(readMemory().ifBlank { "MUSE.md is empty. Add standing instructions with `/remember …` or run `/init`." }.let { "**MUSE.md**\n\n$it" })
            "remember" -> {
                if (args.isEmpty()) { error = "Usage: /remember <what Muse should always know>"; return null }
                val f = memoryFile; val old = readMemory()
                f.writeText((if (old.isBlank()) "# MUSE.md\n\n" else old.trimEnd() + "\n") + "- $args\n"); filesVersion++
                local("Saved to MUSE.md: $args")
            }
            "init" -> return "Explore my workspace (list_files, read the important files) and write MUSE.md at the workspace root: who I am and what I work on as far as the files show, key files and folders, conventions, and standing instructions for future sessions. Keep it under 80 lines. If MUSE.md exists, improve it instead of replacing what I wrote."
            "compact" -> {
                val before = history.sumOf { it.content.length }
                history = Agent.compact(history, 20_000)
                local("Compacted: ${before / 1000}k → ${history.sumOf { it.content.length } / 1000}k characters of context (old tool output trimmed).")
            }
            "model" -> {
                if (args.isEmpty()) local("Brain model: `${settings().roleBrain}`. Change with `/model <venice-model-id>`.")
                else { saveSettings(settings().copy(roleBrain = args)); local("Brain model set to `$args`.") }
            }
            "cost" -> local("This task: \$%.4f · This month: \$%.2f of \$%.2f cap.".format(java.util.Locale.ROOT, taskSpent, monthSpent, settings().monthlyCap))
            else -> {
                plugins.findCommand(name)?.let { return plugins.commandBody(it, args) }
                plugins.findSkill(name)?.let { sk -> return "Use the skill \"${sk.name}\": call skill(\"${sk.name}\") first and follow it." + if (args.isNotEmpty()) "\n\nTask: $args" else "" }
                error = "Unknown command /$name. Type / to see commands."
            }
        }
        saveChat()
        return null
    }

    // ------------------------------------------------------------ saved chats

    private fun chatFile(id: Long) = File(chatsDir, "$id.json")

    private fun saveChat() {
        if (rows.isEmpty()) return
        val firstLine = rows.firstOrNull { it.kind == Kind.USER }?.text?.lineSequence()?.firstOrNull().orEmpty()
        val title = (character?.let { "${it.name}: " }.orEmpty() + firstLine).take(70)
        val id = chatId; val m = mode; val rs = rows.toList(); val h = history; val cid = character?.id
        scope.launch(Dispatchers.IO) {
            runCatching {
                val o = JSONObject().put("id", id).put("title", title).put("time", System.currentTimeMillis()).put("mode", m.name)
                    .put("rows", JSONArray(rs.map { it.toJson() })).put("history", JSONArray(h.map { it.toStore() }))
                if (cid != null) o.put("character", cid)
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
        character = o.optString("character").takeIf { it.isNotBlank() }?.let { characters.get(it) }
        nextId = maxOf(nextId, (rows.maxOfOrNull { it.id } ?: 0) + 1)
    }

    fun deleteChat(id: Long) {
        chatFile(id).delete(); chats.removeAll { it.id == id }
        if (id == chatId) newChat()
    }
}

/** Venice image model prices (1K or flat generation price, USD). */
fun parseImagePrices(json: String): Map<String, Double> = runCatching {
    val arr = JSONObject(json).getJSONArray("data")
    (0 until arr.length()).mapNotNull { i ->
        val m = arr.getJSONObject(i); val p = m.optJSONObject("model_spec")?.optJSONObject("pricing") ?: return@mapNotNull null
        val usd = p.optJSONObject("generation")?.optDouble("usd")?.takeIf { !it.isNaN() }
            ?: p.optJSONObject("resolutions")?.optJSONObject("1K")?.optDouble("usd")?.takeIf { !it.isNaN() } ?: return@mapNotNull null
        m.getString("id") to usd
    }.toMap()
}.getOrDefault(emptyMap())
