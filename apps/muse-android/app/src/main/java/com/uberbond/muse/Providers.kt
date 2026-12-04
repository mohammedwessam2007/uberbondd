package com.uberbond.muse

import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp

/** A preset API. [model] is filled into every role when you switch to it (blank = keep yours). */
data class Provider(val name: String, val url: String, val keyHint: String, val model: String = "", val note: String = "")

object Providers {
    val LIST = listOf(
        Provider("Venice", "https://api.venice.ai/api/v1", "venice.ai › API", note = "Uncensored models, images, pay as you go"),
        Provider("OpenRouter", "https://openrouter.ai/api/v1", "openrouter.ai › Keys", note = "Hundreds of models, one key"),
        Provider("Claude", "https://api.anthropic.com/v1", "platform.claude.com › API keys", Claude.DEFAULT_MODEL, "Anthropic's own API through their official SDK"),
        Provider("Gemini", "https://generativelanguage.googleapis.com/v1beta/openai", "aistudio.google.com › API key", note = "Google's OpenAI-compatible endpoint"),
        Provider("DeepSeek", "https://api.deepseek.com/v1", "platform.deepseek.com", note = "DeepSeek's own API"),
        Provider("Groq", "https://api.groq.com/openai/v1", "console.groq.com", note = "Very fast open models"),
        Provider("xAI", "https://api.x.ai/v1", "console.x.ai", note = "Grok models"),
        Provider("Mistral", "https://api.mistral.ai/v1", "console.mistral.ai", note = "Mistral models"),
        Provider("Local", "http://192.168.1.2:11434/v1", "any text; Ollama and LM Studio ignore it",
            note = "Ollama or LM Studio on a computer on your Wi-Fi. Change the address to that computer's IP (LM Studio uses port 1234)."),
    )

    fun of(url: String): Provider? = LIST.firstOrNull { p -> p.name != "Local" && url.trimEnd('/').startsWith(p.url) }
        ?: LIST.last().takeIf { isLocal(url) }

    /** Private-network address over plain http (home Wi-Fi). */
    fun isLocal(url: String): Boolean {
        val host = url.removePrefix("http://").removePrefix("https://").substringBefore('/').substringBefore(':')
        return host == "localhost" || host.startsWith("127.") || host.startsWith("10.") || host.startsWith("192.168.") ||
            Regex("^172\\.(1[6-9]|2\\d|3[01])\\.").containsMatchIn(host) || host.endsWith(".local")
    }

    /** Plain http to a public host would send your key unencrypted. */
    fun insecure(url: String) = url.startsWith("http://") && !isLocal(url)
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ProviderPicker(vm: MuseViewModel) {
    val s = vm.settings
    val current = Providers.of(s.cloudBaseUrl)
    var open by remember { mutableStateOf(false) }
    Text("Provider", style = MaterialTheme.typography.labelLarge, modifier = Modifier.padding(top = 8.dp))
    ExposedDropdownMenuBox(open, { open = it }) {
        OutlinedTextField(current?.name ?: "Custom", {}, readOnly = true, singleLine = true,
            modifier = Modifier.fillMaxWidth().menuAnchor(ExposedDropdownMenuAnchorType.PrimaryNotEditable),
            trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(open) },
            supportingText = { Text(current?.note ?: "Any OpenAI-compatible API") })
        ExposedDropdownMenu(open, { open = false }) {
            (Providers.LIST + Provider("Custom", "", "")).forEach { p ->
                DropdownMenuItem(text = { Column { Text(p.name); if (p.note.isNotEmpty()) Text(p.note, style = MaterialTheme.typography.bodySmall) } }, onClick = {
                    open = false
                    var n = s.copy(cloudBaseUrl = p.url)
                    if (p.model.isNotEmpty()) n = n.copy(roleBrain = p.model, roleCoder = p.model, roleScientist = p.model, roleWriter = p.model, roleCritic = p.model, roleSwarm = p.model)
                    else if (p.name == "Venice") Settings().let { d -> n = n.copy(roleBrain = d.roleBrain, roleCoder = d.roleCoder, roleScientist = d.roleScientist, roleWriter = d.roleWriter, roleCritic = d.roleCritic, roleSwarm = d.roleSwarm) }
                    vm.update(n)
                })
            }
        }
    }
    if (current == null || current.name == "Local") OutlinedTextField(s.cloudBaseUrl, { vm.update(s.copy(cloudBaseUrl = it.trim())) }, Modifier.fillMaxWidth(), singleLine = true,
        label = { Text("API address") }, placeholder = { Text("https://api.example.com/v1") },
        isError = Providers.insecure(s.cloudBaseUrl),
        supportingText = { Text(if (Providers.insecure(s.cloudBaseUrl)) "Plain http to the internet would send your key unencrypted. Use https." else "Any OpenAI-compatible API. Tap the list icon by a model field to browse its models.") })
    if (current != null && current.name !in setOf("Venice", "Claude", "Local"))
        Text("Pick models with the list icon next to each field below.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
    current?.keyHint?.takeIf { it.isNotEmpty() }?.let { Text("Key from: $it", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant) }
}
