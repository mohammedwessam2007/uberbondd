package com.uberbond.muse

import android.app.Application
import android.content.Intent
import android.net.Uri
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import java.time.LocalDate

enum class Kind { USER, MUSE, NOTE }

/** Outlives the screen: an agent task keeps going (with MuseRunService) after he leaves the app. */
object AppScope { val scope = kotlinx.coroutines.CoroutineScope(kotlinx.coroutines.SupervisorJob() + Dispatchers.Main.immediate) }

data class FeedItem(
    val id: Long, val kind: Kind, val mode: Mode, val label: String, val text: String,
    val topic: String = "", val done: Boolean = true, val sources: List<WebResult> = emptyList(),
)

class MuseViewModel(app: Application) : AndroidViewModel(app) {
    private val store = Store(app)
    var settings by mutableStateOf(store.loadSettings()); private set
    val feed = mutableStateListOf<FeedItem>()
    val vault = mutableStateListOf<SavedIdea>().apply { addAll(store.loadVault()) }
    var mode by mutableStateOf(Mode.STORM)
    var generating by mutableStateOf(false); private set
    var modelName by mutableStateOf(""); private set
    var modelBusy by mutableStateOf(false); private set
    var status by mutableStateOf(""); private set
    var speed by mutableStateOf(""); private set
    /** Non-null while the user is asked to approve/edit a search query. */
    var pendingQuery by mutableStateOf<String?>(null); private set
    private var queryAnswer: CompletableDeferred<String?>? = null

    fun answerQuery(q: String?) { pendingQuery = null; queryAnswer?.complete(q?.trim()?.ifBlank { null }) }

    fun cycleWebMode() {
        val next = WebMode.entries[(settings.webMode.ordinal + 1) % WebMode.entries.size]
        update(settings.copy(webMode = next))
    }

    @Volatile private var cancel = false
    /** Which model file is currently in the engine (main or critic). */
    private var loadedKey = ""
    private var nextId = System.currentTimeMillis()

    init {
        if (settings.modelUri.isNotEmpty() || settings.modelPath.isNotEmpty()) reloadModel()
    }

    fun update(s: Settings) { settings = s; store.saveSettings(s) }
    /** Set when something is shared in: the app jumps to the chat screen. */
    var openChat by mutableStateOf(false)

    /** Pay-as-you-go research agent (Brain tab). */
    val agent = AgentSession(app, AppScope.scope, { settings }, ::update)

    fun saveText(label: String, topic: String, text: String) {
        if (text.isBlank() || vault.any { it.text == text }) return
        vault.add(0, SavedIdea(nextId++, System.currentTimeMillis(), label, topic, text)); store.saveVault(vault)
    }

    // ---------- model ----------

    fun pickCritic(uri: Uri?) {
        if (uri != null) try {
            getApplication<Application>().contentResolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION)
        } catch (_: SecurityException) { }
        update(settings.copy(criticUri = uri?.toString() ?: ""))
    }

    fun pickModel(uri: Uri) {
        try {
            getApplication<Application>().contentResolver
                .takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION)
        } catch (_: SecurityException) { }
        update(settings.copy(modelUri = uri.toString(), modelPath = ""))
        reloadModel()
    }

    fun reloadModel() {
        if (modelBusy || generating) return
        modelBusy = true
        status = "Loading model…"
        viewModelScope.launch {
            val s = settings
            val err = if (s.modelPath.isNotEmpty()) NativeEngine.loadPath(s.modelPath, s.contextSize, s.threads)
            else NativeEngine.loadUri(getApplication(), Uri.parse(s.modelUri), s.contextSize, s.threads)
            modelName = if (err.isEmpty()) NativeEngine.describe() else ""
            loadedKey = if (err.isEmpty()) s.modelPath.ifEmpty { s.modelUri } else ""
            status = if (err.isEmpty()) "Ready" else err
            modelBusy = false
        }
    }

    /** Fallback for file managers whose files can't be memory-mapped in place. */
    fun copyModelIntoApp() {
        val uri = settings.modelUri.takeIf { it.isNotEmpty() } ?: return
        if (modelBusy || generating) return
        modelBusy = true
        viewModelScope.launch {
            val dest = File(getApplication<Application>().filesDir, "models/model.gguf")
            val err = withContext(Dispatchers.IO) {
                try {
                    dest.parentFile!!.mkdirs()
                    val cr = getApplication<Application>().contentResolver
                    val total = cr.openFileDescriptor(Uri.parse(uri), "r")?.use { it.statSize } ?: -1L
                    cr.openInputStream(Uri.parse(uri))!!.use { input ->
                        dest.outputStream().use { out ->
                            val buf = ByteArray(8 shl 20)
                            var done = 0L
                            while (true) {
                                val n = input.read(buf)
                                if (n < 0) break
                                out.write(buf, 0, n)
                                done += n
                                val pct = if (total > 0) " ${done * 100 / total}%" else ""
                                withContext(Dispatchers.Main) { status = "Copying model$pct…" }
                            }
                        }
                    }
                    ""
                } catch (e: Exception) { dest.delete(); "Copy failed: ${e.message}" }
            }
            modelBusy = false
            if (err.isNotEmpty()) { status = err; return@launch }
            update(settings.copy(modelPath = dest.path))
            reloadModel()
        }
    }

    // ---------- generation ----------

    fun stop() { cancel = true; if (pendingQuery != null) answerQuery(null) }

    fun send(input: String) {
        val text = input.trim()
        if (text.isEmpty() || generating) return
        if (modelName.isEmpty()) { status = "Load a model first (Settings)"; return }
        val m = mode
        val history = if (m == Mode.CHAT) feed.filter { it.mode == Mode.CHAT && it.kind != Kind.NOTE }
            .map { Turn(if (it.kind == Kind.USER) "user" else "assistant", it.text) } else emptyList()
        feed += FeedItem(nextId++, Kind.USER, m, m.title, text, topic = text)
        var steps = Prompts.build(m, text, settings.persona, settings.customDomains, history)
        generating = true
        cancel = false
        viewModelScope.launch {
            val web = if (settings.webMode == WebMode.OFF) null else webResearch(text)
            if (m == Mode.EVOLVE) { runEvolve(text, web); generating = false; return@launch }
            if (web != null && web.sources.isNotEmpty()) steps = steps.map { st ->
                if (st.label == "Synthesis") st else st.copy(turns = st.turns.dropLast(1) +
                    st.turns.last().copy(content = WebSearch.augment(st.turns.last().content, web, LocalDate.now())))
            }
            val notes = mutableListOf<Pair<String, String>>()
            for (raw in steps) {
                if (cancel) break
                val step = if (m == Mode.COUNCIL && raw.label == "Synthesis") Prompts.fillCouncilNotes(raw, notes) else raw
                val out = runStep(step, m, text)
                notes += step.label to out
            }
            generating = false
        }
    }

    private suspend fun runEvolve(topic: String, web: WebContext?) {
        val noteId = nextId++
        feed += FeedItem(noteId, Kind.NOTE, Mode.EVOLVE, "Evolve", "Starting evolution…", done = false)
        val cfg = settings.evolveConfig()
        val mainKey = settings.modelPath.ifEmpty { settings.modelUri }
        val criticKey = settings.criticUri
        suspend fun use(key: String) {
            if (key.isEmpty() || key == loadedKey) return
            status = "Switching model…"
            val err = if (key.startsWith("/")) NativeEngine.loadPath(key, settings.contextSize, settings.threads)
                      else NativeEngine.loadUri(getApplication(), Uri.parse(key), settings.contextSize, settings.threads)
            loadedKey = if (err.isEmpty()) key else ""
        }
        fun gen(key: String): Llm = { turns, sampling, max ->
            use(key)
            val sb = StringBuilder()
            NativeEngine.generate(turns, sampling, max) { sb.append(it); !cancel }
            sb.toString()
        }
        val llm = gen(mainKey)
        val judge = if (criticKey.isNotEmpty()) gen(criticKey) else llm
        val evidence = web?.takeIf { it.sources.isNotEmpty() }?.let { WebSearch.augment("", it, LocalDate.now()).trim() } ?: ""
        val cfgWeb = settings.webConfig()
        val prior: (suspend (String) -> String)? = if (settings.webMode != WebMode.OFF && settings.priorArtCheck) { q ->
            withContext(Dispatchers.IO) {
                runCatching { WebSearch.gather(q, cfgWeb) }.getOrNull()?.takeIf { it.sources.isNotEmpty() }
                    ?.text?.take(2500) ?: ""
            }
        } else null
        val r = Evolve.run(topic, settings.persona.ifBlank { Prompts.DEFAULT_PERSONA }, settings.sampling().copy(banned = settings.bans(topic)),
            cfg, llm, settings.customDomains, evidence, cancelled = { cancel }, judgeLlm = judge, priorArt = prior, progress = { msg ->
            viewModelScope.launch(Dispatchers.Main) { replace(noteId) { it.copy(text = msg) }; status = msg.substringBefore(" ·") }
        })
        use(mainKey)
        replace(noteId) { it.copy(text = "Evolution ${if (cancel) "stopped" else "done"} · ${r.archiveSize} ideas explored", done = true) }
        feed += FeedItem(nextId++, Kind.MUSE, Mode.EVOLVE, "Evolve: champion", Evolve.report(topic, r, cfg), topic)
        status = "Ready"
    }

    /** Lets the on-phone model decide whether to search, then fetches and reads results. */
    private suspend fun webResearch(text: String): WebContext? {
        val decide = StringBuilder()
        status = "Thinking about searching…"
        NativeEngine.generate(WebSearch.decisionPrompt(text, LocalDate.now()),
            Sampling(0.2f, 0.05f, 1f, 0f, 0.1f, 1.0f, 0f), 256) { decide.append(it); !cancel }
        var query = WebSearch.parseDecision(decide.toString())
        if (query == null && settings.webMode == WebMode.ALWAYS) query = text.take(150)
        if (query == null || cancel) { status = "Ready"; return null }
        if (settings.askBeforeSearch) {
            val answer = CompletableDeferred<String?>()
            queryAnswer = answer
            pendingQuery = query
            query = answer.await() ?: run { status = "Ready"; return null }
        }
        val id = nextId++
        feed += FeedItem(id, Kind.NOTE, mode, "Web", "Searching: $query", done = false)
        status = "Searching the web…"
        val ctx = withContext(Dispatchers.IO) { runCatching { WebSearch.gather(query, settings.webConfig()) }.getOrNull() }
        val found = ctx?.sources.orEmpty()
        replace(id) { it.copy(text = if (found.isEmpty()) "Searched: $query (no results or offline, answering from memory)"
            else "Searched: $query · read ${found.size} sources", done = true, sources = found) }
        status = "Ready"
        return ctx
    }

    private suspend fun runStep(step: Step, m: Mode, topic: String): String {
        val id = nextId++
        feed += FeedItem(id, Kind.MUSE, m, step.label, "", topic, done = false)
        val sb = StringBuilder()
        var chunks = 0
        val t0 = System.nanoTime()
        val err = NativeEngine.generate(step.turns, settings.sampling().copy(banned = settings.bans(topic)), settings.maxTokens) { piece ->
            sb.append(piece)
            chunks++
            val snapshot = sb.toString()
            val secs = (System.nanoTime() - t0) / 1e9
            viewModelScope.launch(Dispatchers.Main) {
                replace(id) { it.copy(text = snapshot) }
                if (secs > 0.5) speed = "%.1f tok/s".format(java.util.Locale.ROOT, chunks / secs)
            }
            !cancel
        }
        val final = sb.toString()
        withContext(Dispatchers.Main) {
            replace(id) { it.copy(text = final + if (err.isNotEmpty()) "\n\n⚠ $err" else "", done = true) }
        }
        return final
    }

    private fun replace(id: Long, f: (FeedItem) -> FeedItem) {
        val i = feed.indexOfFirst { it.id == id }
        if (i >= 0) feed[i] = f(feed[i])
    }

    fun clearFeed() { if (!generating) feed.clear() }

    // ---------- vault ----------

    fun save(item: FeedItem) {
        if (vault.any { it.text == item.text }) return
        vault.add(0, SavedIdea(nextId++, System.currentTimeMillis(), item.label, item.topic, item.text))
        store.saveVault(vault)
    }

    fun delete(idea: SavedIdea) { vault.remove(idea); store.saveVault(vault) }

    fun vaultAsText(): String = vault.joinToString("\n\n---\n\n") { "[${it.mode}] ${it.topic}\n\n${it.text}" }
}
