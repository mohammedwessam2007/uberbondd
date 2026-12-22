package com.uberbond.muse

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.List
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.util.Locale

/** One model from a provider's /models list. Price is USD per million input/output tokens, or per image. */
data class ModelInfo(val id: String, val name: String, val note: String)

object Models {
    /** Parses OpenAI-style /models replies (Venice, OpenRouter, Groq, Together, LM Studio, Ollama…). */
    fun parse(json: String): List<ModelInfo> = runCatching {
        val arr = JSONObject(json).getJSONArray("data")
        (0 until arr.length()).map { i ->
            val m = arr.getJSONObject(i); val id = m.getString("id")
            val spec = m.optJSONObject("model_spec")
            val name = m.optString("name").ifBlank { spec?.optString("name").orEmpty() }.ifBlank { id }
            val notes = mutableListOf<String>()
            // Venice: model_spec.pricing; OpenRouter: pricing.prompt (USD per token, as a string)
            spec?.optJSONObject("pricing")?.let { p ->
                p.optJSONObject("input")?.optDouble("usd")?.takeIf { !it.isNaN() }?.let { inp ->
                    notes += "$%s / $%s per 1M".format(Locale.ROOT, fmt(inp), fmt(p.optJSONObject("output")?.optDouble("usd") ?: inp)) }
                (p.optJSONObject("generation")?.optDouble("usd")?.takeIf { !it.isNaN() }
                    ?: p.optJSONObject("resolutions")?.optJSONObject("1K")?.optDouble("usd")?.takeIf { !it.isNaN() })?.let { notes += "$${fmt(it)} / image" }
            }
            m.optJSONObject("pricing")?.let { p ->
                val inp = p.optString("prompt").toDoubleOrNull(); val out = p.optString("completion").toDoubleOrNull()
                if (inp != null) notes += "$%s / $%s per 1M".format(Locale.ROOT, fmt(inp * 1e6), fmt((out ?: inp) * 1e6))
            }
            (spec?.optInt("availableContextTokens", 0) ?: 0).takeIf { it > 0 }?.let { notes += "${it / 1000}k context" }
            m.optInt("context_length", 0).takeIf { it > 0 }?.let { notes += "${it / 1000}k context" }
            spec?.optJSONObject("traits")?.let { t -> t.keys().asSequence().toList().takeIf { it.isNotEmpty() }?.let { notes += it.joinToString(", ") } }
            spec?.optJSONArray("traits")?.let { t -> (0 until t.length()).map { t.getString(it) }.takeIf { it.isNotEmpty() }?.let { notes += it.joinToString(", ") } }
            ModelInfo(id, name, notes.joinToString(" · "))
        }.sortedBy { it.id }
    }.getOrDefault(emptyList())

    private fun fmt(d: Double) = if (d >= 1) "%.2f".format(Locale.ROOT, d).trimEnd('0').trimEnd('.') else "%.3f".format(Locale.ROOT, d).trimEnd('0').trimEnd('.')

    fun url(base: String, type: String) = base.trimEnd('/') + "/models" + if (type.isNotEmpty() && base.contains("venice.ai")) "?type=$type" else ""

    fun filter(all: List<ModelInfo>, q: String): List<ModelInfo> {
        val words = q.lowercase().split(Regex("\\s+")).filter { it.isNotEmpty() }
        return all.filter { m -> words.all { w -> m.id.lowercase().contains(w) || m.name.lowercase().contains(w) || m.note.lowercase().contains(w) } }
    }
}

/** Text field for a model id with a button that browses the provider's live model list. */
@Composable
fun ModelField(label: String, value: String, base: String, key: String, type: String = "text", http: Http = RealHttp, onChange: (String) -> Unit) {
    var open by remember { mutableStateOf(false) }
    OutlinedTextField(value, onChange, Modifier.fillMaxWidth().padding(vertical = 2.dp), singleLine = true, label = { Text(label) },
        trailingIcon = { IconButton(onClick = { open = true }) { Icon(Icons.AutoMirrored.Filled.List, "Browse models") } })
    if (open) ModelBrowser(base, key, type, http, close = { open = false }) { onChange(it); open = false }
}

@Composable
fun ModelBrowser(base: String, key: String, type: String, http: Http, close: () -> Unit, pick: (String) -> Unit) {
    var all by remember { mutableStateOf<List<ModelInfo>?>(null) }
    var error by remember { mutableStateOf("") }
    var q by remember { mutableStateOf("") }
    LaunchedEffect(base, type) {
        if (Claude.isClaude(base)) {
            withContext(Dispatchers.IO) { runCatching { ClaudeBackend(key).listModels() } }
                .onSuccess { if (it.isEmpty()) error = "No models in the reply" else all = it }.onFailure { error = it.message ?: "Could not list Claude models" }
            return@LaunchedEffect
        }
        val r = withContext(Dispatchers.IO) { runCatching { http.get(Models.url(base, type), if (key.isBlank()) emptyMap() else mapOf("Authorization" to "Bearer $key"), 4_000_000, 20_000) }.getOrNull() }
        if (r == null) error = "Could not reach $base"
        else if (r.first !in 200..299) error = "HTTP ${r.first}: ${r.second.take(160)}"
        else Models.parse(r.second).let { if (it.isEmpty()) error = "No models in the reply" else all = it }
    }
    AlertDialog(onDismissRequest = close, confirmButton = { TextButton(onClick = close) { Text("Close") } },
        title = { Text("Models") },
        text = {
            Column(Modifier.heightIn(max = 520.dp)) {
                OutlinedTextField(q, { q = it }, Modifier.fillMaxWidth(), singleLine = true, placeholder = { Text("Search, e.g. uncensored, code, vision") })
                Spacer(Modifier.height(8.dp))
                when {
                    error.isNotEmpty() -> Text(error, color = MaterialTheme.colorScheme.error)
                    all == null -> Box(Modifier.fillMaxWidth().padding(24.dp)) { CircularProgressIndicator() }
                    else -> {
                        val shown = remember(all, q) { Models.filter(all!!, q) }
                        Text("${shown.size} of ${all!!.size}", style = MaterialTheme.typography.labelSmall)
                        LazyColumn { items(shown, key = { it.id }) { m ->
                            Column(Modifier.fillMaxWidth().clickable { pick(m.id) }.padding(vertical = 8.dp)) {
                                Text(m.name, fontWeight = FontWeight.SemiBold, style = MaterialTheme.typography.bodyMedium)
                                Text(m.id + if (m.note.isNotEmpty()) " · " + m.note else "", style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 2)
                            }
                            HorizontalDivider()
                        } }
                    }
                }
            }
        })
}
