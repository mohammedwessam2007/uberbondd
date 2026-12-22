package com.uberbond.muse

import android.graphics.BitmapFactory
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import java.io.File

@Composable
fun Avatar(file: File?, name: String, size: Int = 44) {
    val bmp = remember(file?.path, file?.lastModified()) { file?.let { f -> runCatching {
        BitmapFactory.decodeFile(f.path, BitmapFactory.Options().apply { inSampleSize = 4 })?.asImageBitmap() }.getOrNull() } }
    if (bmp != null) Image(bmp, null, Modifier.size(size.dp).clip(CircleShape), contentScale = ContentScale.Crop)
    else Surface(Modifier.size(size.dp), shape = CircleShape, color = MaterialTheme.colorScheme.primaryContainer) {
        Box(contentAlignment = Alignment.Center) { Text(name.take(1).uppercase(), style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onPrimaryContainer) }
    }
}

/** SillyTavern-compatible characters: import cards, create your own, start a roleplay. */
@Composable
fun CharactersContent(vm: MuseViewModel, open: () -> Unit) {
    val a = vm.agent
    val cards = remember(a.charactersVersion) { a.characters.all() }
    var note by remember { mutableStateOf("") }
    var editing by remember { mutableStateOf<CharacterCard?>(null) }
    var deleting by remember { mutableStateOf<CharacterCard?>(null) }
    val pick = rememberLauncherForActivityResult(ActivityResultContracts.OpenMultipleDocuments()) { uris -> if (uris.isNotEmpty()) note = uris.joinToString("\n") { a.importCharacter(it) } }
    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(16.dp)) {
        item {
            Text("Roleplay with any character. Import SillyTavern cards (PNG or JSON, V1/V2/V3, from sites like chub.ai) or write your own. Greetings, example dialogue and lorebooks all work.",
                style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Row(Modifier.padding(vertical = 12.dp)) {
                Button(onClick = { pick.launch(arrayOf("image/png", "application/json", "text/plain", "*/*")) }) { Icon(Icons.Filled.FileOpen, null, Modifier.size(18.dp)); Spacer(Modifier.width(6.dp)); Text("Import card") }
                Spacer(Modifier.width(8.dp))
                OutlinedButton(onClick = { editing = CharacterCard("c" + System.currentTimeMillis().toString(36), "") }) { Icon(Icons.Filled.Add, null, Modifier.size(18.dp)); Spacer(Modifier.width(6.dp)); Text("Create") }
            }
            OutlinedTextField(vm.settings.userName, { vm.update(vm.settings.copy(userName = it)) }, Modifier.fillMaxWidth(), singleLine = true,
                label = { Text("Your name in roleplay ({{user}})") })
            if (note.isNotEmpty()) Text(note, Modifier.padding(top = 8.dp), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.primary)
            if (cards.isEmpty()) Text("No characters yet.", Modifier.padding(top = 24.dp), color = MaterialTheme.colorScheme.onSurfaceVariant)
            Spacer(Modifier.height(8.dp))
        }
        items(cards, key = { it.id }) { c ->
            Surface(shape = RoundedCornerShape(14.dp), color = MaterialTheme.colorScheme.surfaceContainer, modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp)
                .clickable { a.startCharacter(c); open() }) {
                Row(Modifier.padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
                    Avatar(a.characters.avatar(c.id), c.name)
                    Column(Modifier.weight(1f).padding(start = 12.dp)) {
                        Text(c.name, fontWeight = FontWeight.SemiBold)
                        Text((c.creatorNotes.ifBlank { c.description }).replace(Regex("\\s+"), " ").take(160), style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 2, overflow = TextOverflow.Ellipsis)
                        val extra = listOfNotNull(c.alternateGreetings.size.takeIf { it > 0 }?.let { "${it + 1} greetings" }, c.lore.size.takeIf { it > 0 }?.let { "$it lore entries" },
                            c.creator.takeIf { it.isNotBlank() }?.let { "by $it" }).joinToString(" · ")
                        if (extra.isNotEmpty()) Text(extra, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.primary)
                    }
                    IconButton(onClick = { editing = c }) { Icon(Icons.Filled.Edit, "Edit ${c.name}") }
                    IconButton(onClick = { deleting = c }) { Icon(Icons.Filled.DeleteOutline, "Delete ${c.name}") }
                }
            }
        }
    }
    editing?.let { c -> CharacterEditor(c, close = { editing = null }) { a.saveCharacter(it); editing = null } }
    deleting?.let { c -> AlertDialog(onDismissRequest = { deleting = null }, title = { Text("Delete ${c.name}?") },
        confirmButton = { TextButton(onClick = { a.deleteCharacter(c.id); deleting = null }) { Text("Delete") } },
        dismissButton = { TextButton(onClick = { deleting = null }) { Text("Cancel") } }) }
}

@Composable
private fun CharacterEditor(c: CharacterCard, close: () -> Unit, save: (CharacterCard) -> Unit) {
    var card by remember { mutableStateOf(c) }
    AlertDialog(onDismissRequest = close, title = { Text(if (c.name.isBlank()) "New character" else "Edit ${c.name}") },
        confirmButton = { TextButton(onClick = { save(card) }, enabled = card.name.isNotBlank()) { Text("Save") } },
        dismissButton = { TextButton(onClick = close) { Text("Cancel") } },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState())) {
                @Composable fun field(label: String, v: String, lines: Int = 3, set: (String) -> Unit) =
                    OutlinedTextField(v, set, Modifier.fillMaxWidth().padding(vertical = 3.dp), label = { Text(label) }, minLines = if (lines > 1) 2 else 1, maxLines = lines)
                field("Name", card.name, 1) { card = card.copy(name = it) }
                field("Description (who they are, looks, background)", card.description, 8) { card = card.copy(description = it) }
                field("Personality", card.personality) { card = card.copy(personality = it) }
                field("Scenario", card.scenario) { card = card.copy(scenario = it) }
                field("First message", card.firstMes, 6) { card = card.copy(firstMes = it) }
                field("Example dialogue", card.mesExample, 6) { card = card.copy(mesExample = it) }
                field("System prompt (optional, replaces the default)", card.systemPrompt, 4) { card = card.copy(systemPrompt = it) }
                Text("Use {{char}} and {{user}} for names.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        })
}

/** His own documents, searched offline and given to the model only as matching passages. */
@Composable
fun KnowledgeContent(vm: MuseViewModel) {
    val a = vm.agent
    val docs = remember(a.knowledgeVersion) { a.knowledge.docs() }
    var busy by remember { mutableStateOf(false) }
    var report by remember { mutableStateOf("") }
    var q by remember { mutableStateOf("") }
    val hits = remember(q, a.knowledgeVersion) { if (q.length < 3) emptyList() else a.knowledge.search(q, 4) }
    val pick = rememberLauncherForActivityResult(ActivityResultContracts.OpenMultipleDocuments()) { uris ->
        if (uris.isNotEmpty()) { busy = true; a.addKnowledge(uris) { report = it; busy = false } }
    }
    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(16.dp)) {
        item {
            Text("Add PDFs, Word, slides, spreadsheets, EPUBs, notes or code. Muse searches them on the phone and sends the model only the passages a question needs, in every mode and with every provider.",
                style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Row(Modifier.padding(vertical = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                Button(onClick = { pick.launch(arrayOf("*/*")) }, enabled = !busy) { Icon(Icons.Filled.NoteAdd, null, Modifier.size(18.dp)); Spacer(Modifier.width(6.dp)); Text("Add documents") }
                if (busy) { Spacer(Modifier.width(12.dp)); CircularProgressIndicator(Modifier.size(20.dp), strokeWidth = 2.dp); Spacer(Modifier.width(8.dp)); Text("Reading…") }
            }
            if (report.isNotEmpty()) Text(report, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.primary)
            if (docs.isNotEmpty()) OutlinedTextField(q, { q = it }, Modifier.fillMaxWidth().padding(vertical = 8.dp), singleLine = true,
                leadingIcon = { Icon(Icons.Filled.Search, null) }, placeholder = { Text("Try a search") })
            hits.forEach { h ->
                Surface(shape = RoundedCornerShape(10.dp), color = MaterialTheme.colorScheme.surfaceContainerHigh, modifier = Modifier.fillMaxWidth().padding(vertical = 3.dp)) {
                    Column(Modifier.padding(10.dp)) {
                        Text("${h.file} · part ${h.part + 1}", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.primary)
                        Text(h.text.take(300), style = MaterialTheme.typography.bodySmall, maxLines = 5, overflow = TextOverflow.Ellipsis)
                    }
                }
            }
            if (docs.isEmpty()) Text("No documents yet.", Modifier.padding(top = 24.dp), color = MaterialTheme.colorScheme.onSurfaceVariant)
            else Text("${docs.size} document${if (docs.size == 1) "" else "s"} · ${docs.sumOf { it.parts }} passages", Modifier.padding(top = 12.dp, bottom = 4.dp), style = MaterialTheme.typography.labelLarge)
        }
        items(docs, key = { it.name }) { d ->
            Row(Modifier.fillMaxWidth().padding(vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Filled.Description, null, Modifier.size(22.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
                Column(Modifier.weight(1f).padding(start = 12.dp)) {
                    Text(d.name, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Text("${d.parts} passages · ${"%,d".format(d.chars)} characters", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                IconButton(onClick = { a.removeKnowledge(d.name) }) { Icon(Icons.Filled.DeleteOutline, "Remove ${d.name}") }
            }
        }
    }
}
