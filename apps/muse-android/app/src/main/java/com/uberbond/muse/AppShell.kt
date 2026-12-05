package com.uberbond.muse

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

enum class Page(val title: String) { CHAT("Muse"), PLUGINS("Plugins"), CHARACTERS("Characters"), KNOWLEDGE("Knowledge"), STUDIO("Creative studio"), SAVED("Saved"), SETTINGS("Settings"), SETUP("Setup") }

/** The whole app, laid out like a modern AI chat app: one conversation screen, a drawer with history and everything else. */
@Composable
fun MuseApp(vm: MuseViewModel, applySecure: (Boolean) -> Unit) {
    val a = vm.agent
    var page by rememberSaveable { mutableStateOf(if (vm.settings.setupDone) Page.CHAT else Page.SETUP) }
    var showFiles by remember { mutableStateOf(false) }
    val drawer = rememberDrawerState(DrawerValue.Closed)
    val scope = rememberCoroutineScope()
    LaunchedEffect(vm.openChat) { if (vm.openChat) { page = Page.CHAT; vm.openChat = false } }
    LaunchedEffect(a.showPlugins) { if (a.showPlugins) { page = Page.PLUGINS; a.showPlugins = false } }
    BackHandler(drawer.isOpen) { scope.launch { drawer.close() } }
    BackHandler(page != Page.CHAT && drawer.isClosed) { page = Page.CHAT }
    if (showFiles) FilesDialog(vm) { showFiles = false }

    fun go(p: Page) { page = p; scope.launch { drawer.close() } }
    ModalNavigationDrawer(drawerState = drawer, gesturesEnabled = page == Page.CHAT, drawerContent = {
        MuseDrawer(vm,
            onNewChat = { a.newChat(); go(Page.CHAT) },
            onOpenChat = { a.openChat(it); go(Page.CHAT) },
            onPage = ::go,
            onFiles = { showFiles = true; scope.launch { drawer.close() } })
    }) {
        Scaffold(containerColor = MaterialTheme.colorScheme.background) { pad ->
            Box(Modifier.padding(pad).consumeWindowInsets(pad).imePadding().fillMaxSize()) {
                when (page) {
                    Page.CHAT -> BrainScreen(vm, openSettings = { page = Page.SETTINGS }, openDrawer = { scope.launch { drawer.open() } }, openSetup = { page = Page.SETUP })
                    Page.SETUP -> SetupScreen(vm) { page = Page.CHAT }
                    Page.PLUGINS -> PluginsContent(vm) { page = Page.CHAT }
                    else -> Column(Modifier.fillMaxSize()) {
                        PageHeader(page.title) { page = Page.CHAT }
                        Box(Modifier.weight(1f)) {
                            when (page) {
                                Page.STUDIO -> MuseScreen(vm) { page = Page.SETTINGS }
                                Page.SAVED -> VaultScreen(vm)
                                Page.CHARACTERS -> CharactersContent(vm) { page = Page.CHAT }
                                Page.KNOWLEDGE -> KnowledgeContent(vm)
                                Page.SETTINGS -> SettingsScreen(vm, applySecure, openSetup = { page = Page.SETUP })
                                else -> {}
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun PageHeader(title: String, back: () -> Unit) {
    Row(Modifier.fillMaxWidth().padding(horizontal = 4.dp, vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
        IconButton(onClick = back) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Back") }
        Text(title, style = MaterialTheme.typography.titleLarge)
    }
}

/** Groups chats like "Today / Yesterday / Previous 7 days / …". */
fun chatGroup(time: Long, today: LocalDate = LocalDate.now()): String {
    val d = Instant.ofEpochMilli(time).atZone(ZoneId.systemDefault()).toLocalDate()
    return when {
        !d.isBefore(today) -> "Today"
        d == today.minusDays(1) -> "Yesterday"
        d.isAfter(today.minusDays(7)) -> "Previous 7 days"
        d.isAfter(today.minusDays(30)) -> "Previous 30 days"
        d.year == today.year -> d.month.getDisplayName(java.time.format.TextStyle.FULL, java.util.Locale.ENGLISH)
        else -> d.year.toString()
    }
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun MuseDrawer(vm: MuseViewModel, onNewChat: () -> Unit, onOpenChat: (Long) -> Unit, onPage: (Page) -> Unit, onFiles: () -> Unit) {
    val a = vm.agent
    var query by rememberSaveable { mutableStateOf("") }
    var deleting by remember { mutableStateOf<ChatSummary?>(null) }
    deleting?.let { c ->
        AlertDialog(onDismissRequest = { deleting = null }, title = { Text("Delete chat?") }, text = { Text(c.title.ifBlank { "Untitled" }, maxLines = 3) },
            confirmButton = { TextButton(onClick = { a.deleteChat(c.id); deleting = null }) { Text("Delete") } },
            dismissButton = { TextButton(onClick = { deleting = null }) { Text("Cancel") } })
    }
    ModalDrawerSheet(Modifier.width(310.dp), drawerContainerColor = MaterialTheme.colorScheme.surfaceContainerLow) {
        Text("Muse", Modifier.padding(start = 20.dp, top = 16.dp, bottom = 8.dp), style = Display.copy(fontSize = MaterialTheme.typography.headlineSmall.fontSize))
        FilledTonalButton(onClick = onNewChat, Modifier.fillMaxWidth().padding(horizontal = 12.dp), enabled = !a.running, shape = RoundedCornerShape(14.dp)) {
            Icon(Icons.Filled.EditNote, null, Modifier.size(20.dp)); Spacer(Modifier.width(8.dp)); Text("New chat")
        }
        OutlinedTextField(query, { query = it }, Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 8.dp), singleLine = true,
            placeholder = { Text("Search chats") }, leadingIcon = { Icon(Icons.Filled.Search, null, Modifier.size(20.dp)) }, shape = RoundedCornerShape(14.dp))
        val shown = a.chats.filter { query.isBlank() || it.title.contains(query.trim(), ignoreCase = true) }
        LazyColumn(Modifier.weight(1f).padding(horizontal = 8.dp)) {
            if (shown.isEmpty()) item("none") {
                Text(if (query.isBlank()) "Your conversations will show up here." else "No chats match.", Modifier.padding(12.dp),
                    style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            var last = ""
            shown.forEach { c ->
                val g = chatGroup(c.time)
                if (g != last) { last = g; item("h$g") { Text(g, Modifier.padding(start = 12.dp, top = 14.dp, bottom = 4.dp), style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant) } }
                item(c.id) {
                    val selected = c.id == a.chatId
                    Surface(Modifier.fillMaxWidth().combinedClickable(onClick = { onOpenChat(c.id) }, onLongClick = { deleting = c }),
                        shape = RoundedCornerShape(12.dp), color = if (selected) MaterialTheme.colorScheme.secondaryContainer else androidx.compose.ui.graphics.Color.Transparent) {
                        Text(c.title.ifBlank { "Untitled" }, Modifier.padding(horizontal = 12.dp, vertical = 10.dp), maxLines = 1, overflow = TextOverflow.Ellipsis,
                            style = MaterialTheme.typography.bodyMedium)
                    }
                }
            }
        }
        HorizontalDivider(Modifier.padding(horizontal = 16.dp, vertical = 4.dp))
        val skills = remember(a.pluginsVersion) { a.plugins.skills().size }
        DrawerLink(Icons.Filled.Extension, "Plugins", if (skills > 0) "$skills skills" else null) { onPage(Page.PLUGINS) }
        val people = remember(a.charactersVersion) { a.characters.all().size }
        DrawerLink(Icons.Filled.TheaterComedy, "Characters", if (people > 0) "$people" else null) { onPage(Page.CHARACTERS) }
        val docs = remember(a.knowledgeVersion) { a.knowledge.docs().size }
        DrawerLink(Icons.Filled.LocalLibrary, "Knowledge", if (docs > 0) "$docs docs" else null) { onPage(Page.KNOWLEDGE) }
        DrawerLink(Icons.Filled.FolderOpen, "Files", null, onFiles)
        DrawerLink(Icons.Filled.AutoAwesome, "Creative studio", "on-device") { onPage(Page.STUDIO) }
        DrawerLink(Icons.Filled.BookmarkBorder, "Saved", null) { onPage(Page.SAVED) }
        DrawerLink(Icons.Filled.Settings, "Settings", null) { onPage(Page.SETTINGS) }
        Spacer(Modifier.height(8.dp))
    }
}

@Composable
private fun DrawerLink(icon: ImageVector, label: String, badge: String?, onClick: () -> Unit) {
    NavigationDrawerItem(icon = { Icon(icon, null, Modifier.size(20.dp)) }, label = { Text(label) }, selected = false, onClick = onClick,
        badge = badge?.let { { Text(it, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant) } },
        modifier = Modifier.padding(horizontal = 8.dp).height(46.dp))
}
