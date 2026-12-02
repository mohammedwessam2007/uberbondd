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
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File

enum class Kind { USER, MUSE, NOTE }

data class FeedItem(
    val id: Long, val kind: Kind, val mode: Mode, val label: String, val text: String,
    val topic: String = "", val done: Boolean = true,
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

    @Volatile private var cancel = false
    private var nextId = System.currentTimeMillis()

    init {
        if (settings.modelUri.isNotEmpty() || settings.modelPath.isNotEmpty()) reloadModel()
    }

    fun update(s: Settings) { settings = s; store.saveSettings(s) }

    // ---------- model ----------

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

    fun stop() { cancel = true }

    fun send(input: String) {
        val text = input.trim()
        if (text.isEmpty() || generating) return
        if (modelName.isEmpty()) { status = "Load a model first (Settings)"; return }
        val m = mode
        val history = if (m == Mode.CHAT) feed.filter { it.mode == Mode.CHAT && it.kind != Kind.NOTE }
            .map { Turn(if (it.kind == Kind.USER) "user" else "assistant", it.text) } else emptyList()
        feed += FeedItem(nextId++, Kind.USER, m, m.title, text, topic = text)
        val steps = Prompts.build(m, text, settings.persona, settings.customDomains, history)
        generating = true
        cancel = false
        viewModelScope.launch {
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

    private suspend fun runStep(step: Step, m: Mode, topic: String): String {
        val id = nextId++
        feed += FeedItem(id, Kind.MUSE, m, step.label, "", topic, done = false)
        val sb = StringBuilder()
        var chunks = 0
        val t0 = System.nanoTime()
        val err = NativeEngine.generate(step.turns, settings.sampling(), settings.maxTokens) { piece ->
            sb.append(piece)
            chunks++
            val snapshot = sb.toString()
            val secs = (System.nanoTime() - t0) / 1e9
            viewModelScope.launch(Dispatchers.Main) {
                replace(id) { it.copy(text = snapshot) }
                if (secs > 0.5) speed = "%.1f tok/s".format(chunks / secs)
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
