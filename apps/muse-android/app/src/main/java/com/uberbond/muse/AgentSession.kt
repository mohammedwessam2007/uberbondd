package com.uberbond.muse

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import java.time.YearMonth

/** One row in the Brain tab: the user's message, a tool step, or the agent's answer. */
data class AgentRow(
    val id: Long, val kind: Kind, val text: String,
    val tool: String = "", val agent: String = "", val running: Boolean = false,
    val sources: List<WebResult> = emptyList(), val callId: String = "",
)

/**
 * UI state + lifecycle for the pay-as-you-go research agent. Owns the conversation history,
 * the per-task and monthly spend caps, and turns [AgentEvent]s into rows.
 */
class AgentSession(
    private val scope: CoroutineScope,
    private val dir: File,
    private val settings: () -> Settings,
    private val saveSettings: (Settings) -> Unit,
) {
    val rows = mutableStateListOf<AgentRow>()
    var running by mutableStateOf(false); private set
    var taskSpent by mutableStateOf(0.0); private set
    var error by mutableStateOf(""); private set
    private var history: List<ChatMsg> = emptyList()
    @Volatile private var cancel = false
    private var nextId = System.currentTimeMillis()
    private var prices: Map<String, Pair<Double, Double>> = emptyMap()
    /** Every page the agent reads, searchable offline. Loaded lazily off the main thread. */
    private val index by lazy { LocalIndex(File(dir, "agent-index.jsonl")) }

    private val month get() = YearMonth.now().toString()
    val monthSpent get() = settings().spentThisMonth(month).toDouble()

    fun stop() { cancel = true }
    fun newChat() { if (!running) { rows.clear(); history = emptyList(); taskSpent = 0.0; error = "" } }

    private fun recordSpend(usd: Double) {
        if (usd <= 0) return
        val s = settings(); val m = month
        saveSettings(s.copy(monthSpent = s.spentThisMonth(m) + usd.toFloat(), spentMonth = m))
    }

    fun send(text: String) {
        val s = settings()
        if (running || text.isBlank()) return
        if (s.cloudKey.isBlank()) { error = "Add your API key in Settings → Brain (cloud) first."; return }
        val left = s.monthlyCap - s.spentThisMonth(month)
        if (left <= 0.005f) { error = "Monthly cap of \$%.2f reached. Raise it in Settings.".format(s.monthlyCap); return }
        error = ""; cancel = false; running = true; taskSpent = 0.0
        rows.add(AgentRow(nextId++, Kind.USER, text.trim()))
        val budget = Budget(minOf(s.taskBudget, left).toDouble())
        scope.launch {
            try {
                val http = RealHttp
                val client0 = CloudClient(s.cloudBaseUrl, s.cloudKey, http)
                if (prices.isEmpty() && client0.isVenice) prices = withContext(Dispatchers.IO) {
                    http.get(s.cloudBaseUrl.trimEnd('/') + "/models")?.second?.let(CloudClient::parseVenicePrices).orEmpty()
                }
                val client = CloudClient(s.cloudBaseUrl, s.cloudKey, http, prices)
                val research = Research(http, client, s.researchConfig(), budget, index)
                var lastSpent = 0.0
                val agent = Agent(client, research, s.roles(), budget, FileNotes(File(dir, "agent-notes")),
                    onEvent = { e -> scope.launch(Dispatchers.Main) { onEvent(e) } },
                    cancelled = { cancel })
                history = agent.run(history, text.trim())
                lastSpent = budget.spent
                withContext(Dispatchers.Main) { taskSpent = lastSpent; recordSpend(lastSpent) }
            } catch (e: Exception) {
                withContext(Dispatchers.Main) { error = e.message ?: e.toString(); recordSpend(budget.spent) }
            } finally {
                withContext(Dispatchers.Main) { running = false; rows.replaceAll { if (it.running) it.copy(running = false) else it } }
            }
        }
    }

    private fun onEvent(e: AgentEvent) {
        when (e) {
            is AgentEvent.Say -> if (e.text.isNotBlank()) rows.add(AgentRow(nextId++, Kind.NOTE, e.text, agent = e.agent))
            is AgentEvent.ToolStart -> rows.add(AgentRow(nextId++, Kind.NOTE, e.summary, e.name, e.agent, running = true, callId = e.agent + e.id))
            is AgentEvent.ToolDone -> {
                val i = rows.indexOfLast { it.callId == e.agent + e.id }
                val row = AgentRow(nextId++, Kind.NOTE, e.summary, e.name, e.agent, false, e.sources, e.agent + e.id)
                if (i >= 0) rows[i] = row.copy(id = rows[i].id) else rows.add(row)
            }
            is AgentEvent.Spend -> taskSpent = e.usd
            is AgentEvent.Final -> rows.add(AgentRow(nextId++, Kind.MUSE, e.text))
            is AgentEvent.Failed -> error = e.error
        }
    }

    /** Plain-text transcript of the last answer, for copy / vault / handoff. */
    fun lastAnswer(): String = rows.lastOrNull { it.kind == Kind.MUSE }?.text.orEmpty()
}
