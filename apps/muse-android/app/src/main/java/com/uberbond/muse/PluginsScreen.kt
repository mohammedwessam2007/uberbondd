package com.uberbond.muse

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties

/** Claude Code-style plugin manager: install any GitHub plugin or marketplace, toggle plugins, MCP servers. */
@Composable
fun PluginsScreen(vm: MuseViewModel, close: () -> Unit) {
    Dialog(onDismissRequest = close, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        Surface(Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.surface) { PluginsContent(vm, close) }
    }
}

@Composable
fun PluginsContent(vm: MuseViewModel, close: () -> Unit) {
    val a = vm.agent
    val store = a.plugins
    @Suppress("UNUSED_VARIABLE") val v = a.pluginsVersion   // recompose after install/toggle
    val packs = remember(a.pluginsVersion) { store.packs() }
    var repo by remember { mutableStateOf("") }
    val s = vm.settings
    var urls by remember { mutableStateOf(s.mcpUrls) }

    Column(Modifier.fillMaxSize().systemBarsPadding().imePadding()) {
        Row(Modifier.fillMaxWidth().padding(start = 16.dp, end = 4.dp, top = 8.dp), verticalAlignment = Alignment.CenterVertically) {
            Text("Plugins", Modifier.weight(1f), style = MaterialTheme.typography.titleLarge)
            IconButton(onClick = close) { Icon(Icons.Filled.Close, "Close") }
        }
        LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(16.dp, 4.dp, 16.dp, 24.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            item("add") {
                Text("Same format as Claude Code: skills, slash commands, subagents and MCP servers. Install from any GitHub repo or plugin marketplace.",
                    style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                Row(Modifier.padding(top = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                    OutlinedTextField(repo, { repo = it }, Modifier.weight(1f), singleLine = true, label = { Text("GitHub repo") }, placeholder = { Text("owner/repo or link") })
                    Spacer(Modifier.width(8.dp))
                    Button(onClick = { a.installPlugin(repo); repo = "" }, enabled = repo.isNotBlank() && a.installing.isEmpty()) { Text("Install") }
                }
                if (a.installing.isNotEmpty()) Row(Modifier.padding(top = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                    CircularProgressIndicator(Modifier.size(18.dp), strokeWidth = 2.dp)
                    Text("Downloading ${a.installing}…", Modifier.padding(start = 10.dp), style = MaterialTheme.typography.bodySmall)
                }
                if (a.pluginMsg.isNotEmpty()) Text(a.pluginMsg, Modifier.padding(top = 6.dp), style = MaterialTheme.typography.bodySmall,
                    color = if (a.pluginMsg.startsWith("Install failed") || a.pluginMsg.startsWith("Enter")) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.primary)
            }

            if (packs.isNotEmpty()) item("installed-h") { Header("Installed") }
            items(packs, key = { "p" + it.id }) { p -> InstalledPack(p, store.license(p.id), onRemove = { a.removePack(p.id) }) { name, on -> a.togglePlugin(p.id, name, on) } }

            val available = PluginStore.CATALOG.filter { c -> packs.none { it.id.equals(c.repo, true) } }
            if (available.isNotEmpty()) item("rec-h") { Header("Recommended · top open-source, December 2026") }
            items(available, key = { "c" + it.repo }) { c ->
                Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceContainerLow)) {
                    Row(Modifier.padding(start = 14.dp, end = 8.dp, top = 10.dp, bottom = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text(c.title, style = MaterialTheme.typography.titleSmall)
                            Text("${c.repo} · ★ ${c.stars} · ${c.license}" + if (c.sizeNote.isNotEmpty()) " · ${c.sizeNote}" else "",
                                style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            Text(c.what, Modifier.padding(top = 2.dp), style = MaterialTheme.typography.bodySmall)
                        }
                        FilledTonalButton(onClick = { a.installPlugin(c.repo) }, enabled = a.installing.isEmpty()) { Text("Add") }
                    }
                }
            }

            item("mcp") {
                Header("MCP servers")
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text("Context7 + DeepWiki", style = MaterialTheme.typography.titleSmall)
                        Text("Free, no key: live library docs and answers about any GitHub repo.", style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                    Switch(s.mcpBuiltins, { vm.update(vm.settings.copy(mcpBuiltins = it)) })
                }
                OutlinedTextField(urls, { urls = it; vm.update(vm.settings.copy(mcpUrls = it)) }, Modifier.fillMaxWidth().padding(top = 8.dp),
                    label = { Text("Your remote MCP servers") }, placeholder = { Text("name https://server.example/mcp\n(one per line)") }, minLines = 2)
                Text("Remote (HTTP) servers work on the phone. Servers that start a local program (npx, uvx, python) need a computer and are skipped. Type /mcp in the chat to test.",
                    Modifier.padding(top = 4.dp), style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
    }
}

@Composable
private fun Header(t: String) = Text(t, Modifier.padding(top = 10.dp, bottom = 2.dp), style = MaterialTheme.typography.titleSmall,
    color = MaterialTheme.colorScheme.primary, fontWeight = FontWeight.SemiBold)

@Composable
private fun InstalledPack(p: Pack, license: String, onRemove: () -> Unit, toggle: (String, Boolean) -> Unit) {
    var confirm by remember { mutableStateOf(false) }
    if (confirm) AlertDialog(onDismissRequest = { confirm = false }, title = { Text("Remove ${p.id}?") },
        confirmButton = { TextButton(onClick = { confirm = false; onRemove() }) { Text("Remove") } },
        dismissButton = { TextButton(onClick = { confirm = false }) { Text("Cancel") } })
    Card {
        Column(Modifier.padding(start = 14.dp, end = 6.dp, top = 8.dp, bottom = 8.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text(p.id, style = MaterialTheme.typography.titleSmall)
                    Text(listOf(n(p.skillCount, "skill"), n(p.plugins.sumOf { it.commands.size }, "command"), n(p.plugins.sumOf { it.agents.size }, "agent"), license).joinToString(" · "),
                        style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                IconButton(onClick = { confirm = true }) { Icon(Icons.Filled.Delete, "Remove") }
            }
            p.plugins.forEach { pl ->
                Row(Modifier.fillMaxWidth().padding(top = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text(pl.name, style = MaterialTheme.typography.bodyMedium)
                        val parts = listOfNotNull(pl.skills.size.takeIf { it > 0 }?.let { n(it, "skill") }, pl.commands.size.takeIf { it > 0 }?.let { n(it, "command") },
                            pl.agents.size.takeIf { it > 0 }?.let { n(it, "agent") }, pl.mcp.size.takeIf { it > 0 }?.let { "$it MCP" })
                        Text((parts.ifEmpty { listOf("nothing usable on a phone") } + pl.unsupported.map { "can't: $it" }).joinToString(" · "),
                            style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 3)
                    }
                    Switch(pl.enabled, { toggle(pl.name, it) }, enabled = pl.skills.isNotEmpty() || pl.commands.isNotEmpty() || pl.agents.isNotEmpty() || pl.mcp.isNotEmpty())
                }
            }
        }
    }
}

private fun n(k: Int, word: String) = "$k $word" + if (k == 1) "" else "s"
