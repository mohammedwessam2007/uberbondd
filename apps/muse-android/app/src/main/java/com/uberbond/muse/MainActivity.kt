package com.uberbond.muse

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.view.WindowManager
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_STRONG
import androidx.biometric.BiometricManager.Authenticators.DEVICE_CREDENTIAL
import androidx.biometric.BiometricPrompt
import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity
import java.text.DateFormat
import java.util.Date

class MainActivity : FragmentActivity() {
    companion object { @Volatile var visible = false; private set }
    private val vm: MuseViewModel by viewModels()

    override fun onResume() { super.onResume(); visible = true }
    override fun onPause() { visible = false; super.onPause() }
    override fun onNewIntent(intent: Intent) { super.onNewIntent(intent); handleShare(intent) }

    private fun handleShare(i: Intent?) {
        if (i?.action in setOf(Intent.ACTION_SEND, Intent.ACTION_SEND_MULTIPLE, Intent.ACTION_PROCESS_TEXT)) { vm.agent.receive(i!!); vm.openChat = true }
    }
    private var unlocked by mutableStateOf(false)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        applySecure(vm.settings.secureScreen)
        unlocked = !vm.settings.biometricLock
        setContent {
            MuseTheme {
                val dark = androidx.compose.foundation.isSystemInDarkTheme()
                SideEffect { androidx.core.view.WindowCompat.getInsetsController(window, window.decorView).isAppearanceLightStatusBars = !dark
                    androidx.core.view.WindowCompat.getInsetsController(window, window.decorView).isAppearanceLightNavigationBars = !dark }
                Surface(Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
                    LaunchedEffect(vm.generating, vm.agent.running) {
                        // long Evolve runs: keep the screen on so Android doesn't suspend the work
                        if (vm.generating || vm.agent.running) window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                        else window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                    }
                    if (unlocked) MuseApp(vm, ::applySecure) else Locked { authenticate() }
                }
            }
        }
        if (!unlocked) authenticate()
        if (savedInstanceState == null) handleShare(intent)
    }

    fun applySecure(on: Boolean) {
        if (on) window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        else window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
    }

    private fun authenticate() {
        val prompt = BiometricPrompt(this, ContextCompat.getMainExecutor(this),
            object : BiometricPrompt.AuthenticationCallback() {
                override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) { unlocked = true }
            })
        prompt.authenticate(
            BiometricPrompt.PromptInfo.Builder().setTitle("Unlock Muse")
                .setAllowedAuthenticators(BIOMETRIC_STRONG or DEVICE_CREDENTIAL).build()
        )
    }
}

@Composable
private fun Locked(onUnlock: () -> Unit) {
    Column(Modifier.fillMaxSize(), verticalArrangement = Arrangement.Center, horizontalAlignment = Alignment.CenterHorizontally) {
        Icon(Icons.Filled.Lock, null, Modifier.size(48.dp))
        Spacer(Modifier.height(16.dp))
        Button(onClick = onUnlock) { Text("Unlock") }
    }
}

// ------------------------------------------------------------------ Muse

@Composable
internal fun MuseScreen(vm: MuseViewModel, openSettings: () -> Unit) {
    val ctx = androidx.compose.ui.platform.LocalContext.current
    var input by rememberSaveable { mutableStateOf("") }
    val list = rememberLazyListState()
    LaunchedEffect(vm.feed.size, vm.feed.lastOrNull()?.text?.length) {
        if (vm.feed.isNotEmpty()) list.scrollToItem(vm.feed.size - 1)
    }
    vm.pendingQuery?.let { q ->
        var edited by remember(q) { mutableStateOf(q) }
        AlertDialog(onDismissRequest = { vm.answerQuery(null) },
            title = { Text("Search the web for this?") },
            text = { Column {
                Text("Only this text leaves your phone.", style = MaterialTheme.typography.bodySmall)
                OutlinedTextField(edited, { edited = it }, Modifier.fillMaxWidth())
            } },
            confirmButton = { Button(onClick = { vm.answerQuery(edited) }) { Text("Search") } },
            dismissButton = { TextButton(onClick = { vm.answerQuery(null) }) { Text("Skip") } })
    }
    Column(Modifier.fillMaxSize()) {
        Row(Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(if (vm.modelName.isEmpty()) "No model" else vm.modelName, style = MaterialTheme.typography.labelMedium,
                modifier = Modifier.weight(1f), maxLines = 1)
            Text(if (vm.generating) vm.speed.ifEmpty { vm.status } else vm.status, style = MaterialTheme.typography.labelSmall)
            AssistChip(onClick = vm::cycleWebMode, modifier = Modifier.padding(start = 8.dp),
                leadingIcon = { Icon(if (vm.settings.webMode == WebMode.OFF) Icons.Filled.CloudOff else Icons.Filled.Public, null, Modifier.size(18.dp)) },
                label = { Text("Web: " + vm.settings.webMode.name.lowercase().replaceFirstChar { it.uppercase() }) })
            IconButton(onClick = vm::clearFeed) { Icon(Icons.Filled.DeleteSweep, "Clear") }
        }
        Row(Modifier.horizontalScroll(rememberScrollState()).padding(horizontal = 8.dp)) {
            Mode.entries.forEach { m ->
                FilterChip(selected = vm.mode == m, onClick = { vm.mode = m }, label = { Text(m.title) },
                    modifier = Modifier.padding(horizontal = 4.dp))
            }
        }
        if (!vm.settings.advanced) Row(Modifier.padding(horizontal = 16.dp), verticalAlignment = Alignment.CenterVertically) {
            Text("Chaos", style = MaterialTheme.typography.labelMedium)
            Slider(value = vm.settings.chaos, onValueChange = { vm.update(vm.settings.copy(chaos = it)) },
                modifier = Modifier.weight(1f).padding(horizontal = 12.dp))
            Text("${(vm.settings.chaos * 100).toInt()}%", style = MaterialTheme.typography.labelMedium)
        }
        if (vm.modelName.isEmpty() && !vm.modelBusy) {
            Card(Modifier.padding(16.dp).fillMaxWidth()) {
                Column(Modifier.padding(16.dp)) {
                    Text("Your private muse needs a brain", fontWeight = FontWeight.Bold)
                    Text("Download a .gguf model once in your browser, then pick it in Settings. After that, everything runs on this phone. This app has no internet permission.")
                    Spacer(Modifier.height(8.dp))
                    Button(onClick = openSettings) { Text("Open Settings") }
                }
            }
        }
        LazyColumn(Modifier.weight(1f).fillMaxWidth(), state = list, contentPadding = PaddingValues(12.dp)) {
            items(vm.feed, key = { it.id }) { item -> FeedCard(item, vm, ctx) { input = it; vm.mode = Mode.MUTATE } }
        }
        Row(Modifier.fillMaxWidth().padding(8.dp), verticalAlignment = Alignment.CenterVertically) {
            OutlinedTextField(value = input, onValueChange = { input = it }, modifier = Modifier.weight(1f),
                placeholder = { Text(vm.mode.hint) }, maxLines = 5)
            Spacer(Modifier.width(8.dp))
            if (vm.generating) FilledIconButton(onClick = vm::stop) { Icon(Icons.Filled.Stop, "Stop") }
            else FilledIconButton(onClick = { vm.send(input); input = "" }, enabled = input.isNotBlank() && vm.modelName.isNotEmpty()) {
                Icon(Icons.Filled.Send, "Send")
            }
        }
    }
}

@Composable
private fun FeedCard(item: FeedItem, vm: MuseViewModel, ctx: Context, onMutate: (String) -> Unit) {
    if (item.kind == Kind.NOTE) {
        Column(Modifier.fillMaxWidth().padding(vertical = 4.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Filled.Public, null, Modifier.size(16.dp), tint = MaterialTheme.colorScheme.tertiary)
                Text(" " + item.text, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.tertiary)
            }
            item.sources.forEachIndexed { i, r ->
                TextButton(onClick = { ctx.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(r.url))) },
                    contentPadding = PaddingValues(horizontal = 8.dp, vertical = 0.dp)) {
                    Text("[${i + 1}] ${r.title.take(80)} · ${r.source}${if (r.date.isNotBlank()) " · " + r.date else ""}",
                        style = MaterialTheme.typography.bodySmall, maxLines = 1)
                }
            }
        }
        return
    }
    val user = item.kind == Kind.USER
    Column(Modifier.fillMaxWidth().padding(vertical = 6.dp), horizontalAlignment = if (user) Alignment.End else Alignment.Start) {
        if (!user) Text(item.label, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.primary)
        Box(Modifier.background(
            if (user) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceVariant,
            RoundedCornerShape(14.dp)).padding(12.dp)) {
            SelectionContainer { Text(rich(item.text.ifEmpty { "…" })) }
        }
        if (!user && item.done && item.text.isNotBlank()) Row {
            IconButton(onClick = { vm.save(item) }) { Icon(Icons.Filled.StarBorder, "Save to vault") }
            IconButton(onClick = { copy(ctx, item.text) }) { Icon(Icons.Filled.ContentCopy, "Copy") }
            IconButton(onClick = { onMutate(item.text.take(600)) }) { Icon(Icons.Filled.Transform, "Mutate this") }
        }
    }
}

/** Renders **bold** spans; everything else stays plain text. */
fun rich(s: String): AnnotatedString = buildAnnotatedString {
    var i = 0
    while (i < s.length) {
        val start = s.indexOf("**", i)
        val end = if (start >= 0) s.indexOf("**", start + 2) else -1
        if (start < 0 || end < 0) { append(s.substring(i)); break }
        append(s.substring(i, start))
        withStyle(SpanStyle(fontWeight = FontWeight.Bold)) { append(s.substring(start + 2, end)) }
        i = end + 2
    }
}

private fun copy(ctx: Context, text: String) {
    (ctx.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager).setPrimaryClip(ClipData.newPlainText("Muse", text))
}

// ------------------------------------------------------------------ Vault

@Composable
internal fun VaultScreen(vm: MuseViewModel) {
    val ctx = androidx.compose.ui.platform.LocalContext.current
    Column(Modifier.fillMaxSize()) {
        Row(Modifier.fillMaxWidth().padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
            Text("Vault · ${vm.vault.size}", style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f))
            TextButton(onClick = {
                ctx.startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain")
                    .putExtra(Intent.EXTRA_TEXT, vm.vaultAsText()), "Export ideas"))
            }, enabled = vm.vault.isNotEmpty()) { Text("Export") }
        }
        if (vm.vault.isEmpty()) Text("Tap ☆ under any idea to keep it here. Stored only on this phone.", Modifier.padding(16.dp))
        LazyColumn(contentPadding = PaddingValues(12.dp)) {
            items(vm.vault, key = { it.id }) { idea ->
                Card(Modifier.fillMaxWidth().padding(vertical = 6.dp)) {
                    Column(Modifier.padding(12.dp)) {
                        Text("${idea.mode} · ${DateFormat.getDateTimeInstance(DateFormat.SHORT, DateFormat.SHORT).format(Date(idea.time))}",
                            style = MaterialTheme.typography.labelSmall)
                        if (idea.topic.isNotBlank()) Text(idea.topic, fontWeight = FontWeight.Bold, maxLines = 2)
                        SelectionContainer { Text(rich(idea.text)) }
                        Row {
                            IconButton(onClick = { copy(ctx, idea.text) }) { Icon(Icons.Filled.ContentCopy, "Copy") }
                            IconButton(onClick = { vm.delete(idea) }) { Icon(Icons.Filled.Delete, "Delete") }
                        }
                    }
                }
            }
        }
    }
}

// ------------------------------------------------------------------ Settings

private val MODEL_GUIDE = listOf(
    Triple("Brain: Gemma 4 12B Heretic", "Best creative-writing scores at this size, with refusals removed (abliterated). Q4_K_M, ~7.4 GB.", "https://huggingface.co/igorls/gemma-4-12B-it-heretic-GGUF"),
    Triple("Critic: Qwen 3.5 9B", "A different model family to judge Evolve's ideas, so the brain doesn't grade its own homework. Q4_K_M, ~5.5 GB.", "https://huggingface.co/unsloth/Qwen3.5-9B-GGUF"),
    Triple("Wild alternative: Mistral Nemo 12B Heretic", "Looser, stranger voice, refusals removed. Q4_K_M, ~7.5 GB.", "https://huggingface.co/mradermacher/mistral-nemo-it-2407-heretic-i1-GGUF"),
)

@Composable
internal fun SettingsScreen(vm: MuseViewModel, applySecure: (Boolean) -> Unit) {
    val ctx = androidx.compose.ui.platform.LocalContext.current
    val s = vm.settings
    val picker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri -> uri?.let(vm::pickModel) }
    val criticPicker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri -> uri?.let(vm::pickCritic) }
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp)) {
        Section("Computer access")
        AccessSettings(vm)
        Section("Brain (cloud, pay-as-you-go)")
        Text("Your key stays in this app's private storage and is sent only to the API address below.", style = MaterialTheme.typography.bodySmall)
        OutlinedTextField(s.cloudKey, { vm.update(s.copy(cloudKey = it.trim())) }, Modifier.fillMaxWidth(), singleLine = true,
            label = { Text("API key for the provider below") },
            visualTransformation = androidx.compose.ui.text.input.PasswordVisualTransformation())
        val provider = when { s.cloudBaseUrl.contains("venice.ai") -> "Venice"; s.cloudBaseUrl.contains("openrouter.ai") -> "OpenRouter"; else -> "Custom" }
        Choice("Provider", listOf("Venice", "OpenRouter", "Custom"), provider) {
            vm.update(s.copy(cloudBaseUrl = when (it) { "Venice" -> "https://api.venice.ai/api/v1"; "OpenRouter" -> "https://openrouter.ai/api/v1"; else -> "" }))
        }
        if (provider == "Custom") OutlinedTextField(s.cloudBaseUrl, { vm.update(s.copy(cloudBaseUrl = it.trim())) }, Modifier.fillMaxWidth(), singleLine = true,
            label = { Text("Base URL (any OpenAI-compatible API)") }, placeholder = { Text("https://api.groq.com/openai/v1") },
            supportingText = { Text("Works with Groq, Together, DeepSeek, Mistral, xAI and other HTTPS endpoints. Tap the list icon by a model to browse.") })
        Choice("Max spend per task (USD)", listOf(0.1f, 0.25f, 0.5f, 1f), s.taskBudget) { vm.update(s.copy(taskBudget = it)) }
        Choice("Monthly cap (USD)", listOf(5f, 10f, 20f, 50f), s.monthlyCap) { vm.update(s.copy(monthlyCap = it)) }
        Text("Spent this month: \$%.2f".format(java.util.Locale.ROOT, vm.agent.monthSpent), style = MaterialTheme.typography.bodySmall)
        Text("Models per role (model ids from your provider):", style = MaterialTheme.typography.labelLarge, modifier = Modifier.padding(top = 8.dp))
        ModelField("Brain (plans, routes, writes answers)", s.roleBrain, s.cloudBaseUrl, s.cloudKey) { vm.update(s.copy(roleBrain = it)) }
        ModelField("Coder", s.roleCoder, s.cloudBaseUrl, s.cloudKey) { vm.update(s.copy(roleCoder = it)) }
        ModelField("Scientist", s.roleScientist, s.cloudBaseUrl, s.cloudKey) { vm.update(s.copy(roleScientist = it)) }
        ModelField("Writer", s.roleWriter, s.cloudBaseUrl, s.cloudKey) { vm.update(s.copy(roleWriter = it)) }
        ModelField("Critic (judges brainstorms)", s.roleCritic, s.cloudBaseUrl, s.cloudKey) { vm.update(s.copy(roleCritic = it)) }
        RoleField("Brainstorm swarm (comma separated)", s.roleSwarm) { vm.update(s.copy(roleSwarm = it)) }
        if (provider == "Venice") ModelField("Images (generate_image)", s.roleImage, s.cloudBaseUrl, s.cloudKey, type = "image") { vm.update(s.copy(roleImage = it)) }
        TextButton(onClick = { val d = Settings(); vm.update(s.copy(roleBrain = d.roleBrain, roleCoder = d.roleCoder, roleScientist = d.roleScientist,
            roleWriter = d.roleWriter, roleCritic = d.roleCritic, roleSwarm = d.roleSwarm)) }) { Text("Reset models to defaults") }
        Text("Internet search is free: DuckDuckGo, Marginalia, papers (OpenAlex, arXiv), GitHub, Hacker News, news and Wikipedia, all fetched by your phone. Every page read is kept in Muse's own offline index. You only pay for model tokens.",
            style = MaterialTheme.typography.bodySmall)
        Toggle("Also use Venice's paid web search (~\$0.01/search)", s.paidWebSearch) { vm.update(s.copy(paidWebSearch = it)) }
        OutlinedTextField(s.marginaliaKey, { vm.update(s.copy(marginaliaKey = it.trim())) }, Modifier.fillMaxWidth(), singleLine = true,
            label = { Text("Marginalia key (optional, free: indie/small web)") })

        Section("Local model (offline)")
        Text(if (vm.modelName.isEmpty()) "No model loaded" else vm.modelName, fontWeight = FontWeight.Bold)
        Text(vm.status, style = MaterialTheme.typography.bodySmall)
        Row {
            Button(onClick = { picker.launch(arrayOf("*/*")) }, enabled = !vm.modelBusy) { Text("Pick .gguf file") }
            Spacer(Modifier.width(8.dp))
            OutlinedButton(onClick = vm::reloadModel, enabled = !vm.modelBusy && (s.modelUri.isNotEmpty() || s.modelPath.isNotEmpty())) { Text("Reload") }
        }
        if (s.modelUri.isNotEmpty() && s.modelPath.isEmpty() && vm.modelName.isEmpty())
            TextButton(onClick = vm::copyModelIntoApp, enabled = !vm.modelBusy) { Text("Loading fails? Copy model into the app") }
        Text("Get a model (opens your browser, the only time the internet is used):", style = MaterialTheme.typography.bodySmall)
        MODEL_GUIDE.forEach { (name, why, url) ->
            Card(Modifier.fillMaxWidth().padding(vertical = 4.dp)) {
                Row(Modifier.padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) { Text(name, fontWeight = FontWeight.Bold); Text(why, style = MaterialTheme.typography.bodySmall) }
                    IconButton(onClick = { ctx.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) }) { Icon(Icons.Filled.OpenInBrowser, "Open") }
                }
            }
        }
        Text("Critic model for Evolve (optional, different family)", style = MaterialTheme.typography.labelLarge, modifier = Modifier.padding(top = 8.dp))
        Text(if (s.criticUri.isEmpty()) "None: the brain judges its own ideas" else Uri.parse(s.criticUri).lastPathSegment ?: s.criticUri,
            style = MaterialTheme.typography.bodySmall)
        Row {
            OutlinedButton(onClick = { criticPicker.launch(arrayOf("*/*")) }, enabled = !vm.generating) { Text("Pick critic .gguf") }
            if (s.criticUri.isNotEmpty()) TextButton(onClick = { vm.pickCritic(null) }) { Text("Remove") }
        }
        Text("Evolve swaps models between brainstorming and judging (a few seconds per swap). Only one model is in memory at a time.",
            style = MaterialTheme.typography.bodySmall)
        Choice("Context (memory per answer)", listOf(2048, 4096, 8192), s.contextSize) { vm.update(s.copy(contextSize = it)) }
        Choice("CPU threads", listOf(4, 6, 8), s.threads) { vm.update(s.copy(threads = it)) }
        Text("Context and threads apply after Reload.", style = MaterialTheme.typography.bodySmall)
        Choice("Evolve generations", listOf(2, 4, 8), s.evolveGenerations) { vm.update(s.copy(evolveGenerations = it)) }
        Choice("Evolve ideas per generation", listOf(6, 8, 12), s.evolvePopulation) { vm.update(s.copy(evolvePopulation = it)) }
        Choice("Max answer length (tokens)", listOf(600, 1200, 2400), s.maxTokens) { vm.update(s.copy(maxTokens = it)) }

        Section("Creativity")
        Toggle("Advanced sampling (instead of the Chaos dial)", s.advanced) { vm.update(s.copy(advanced = it)) }
        if (s.advanced) {
            Dial("Temperature", s.temperature, 0.2f, 2.0f) { vm.update(s.copy(temperature = it)) }
            Dial("Min-p floor", s.minP, 0f, 0.3f) { vm.update(s.copy(minP = it)) }
            Dial("Top-p", s.topP, 0.5f, 1f) { vm.update(s.copy(topP = it)) }
            Dial("XTC (skip the obvious word)", s.xtcProbability, 0f, 0.8f) { vm.update(s.copy(xtcProbability = it)) }
            Dial("Repeat penalty", s.repeatPenalty, 1f, 1.5f) { vm.update(s.copy(repeatPenalty = it)) }
            Dial("Presence penalty (new ideas)", s.presencePenalty, 0f, 1.5f) { vm.update(s.copy(presencePenalty = it)) }
        }
        Toggle("Anti-slop: ban AI clichés (tapestry, delve, game-changer…)", s.antiSlopProse) { vm.update(s.copy(antiSlopProse = it)) }
        Toggle("Anti-trope: ban lazy idea crutches (blockchain, AR, nanobots, quantum…)", s.antiSlopTropes) { vm.update(s.copy(antiSlopTropes = it)) }
        Text("Banned words are never generated: the engine backtracks and rewrites. Words that appear in your own topic are allowed.",
            style = MaterialTheme.typography.bodySmall)
        OutlinedTextField(s.extraBans, { vm.update(s.copy(extraBans = it)) }, Modifier.fillMaxWidth().heightIn(min = 80.dp),
            label = { Text("Your own banned words/phrases (one per line)") })
        Text("Persona", style = MaterialTheme.typography.labelLarge)
        OutlinedTextField(s.persona, { vm.update(s.copy(persona = it)) }, Modifier.fillMaxWidth().heightIn(min = 160.dp))
        TextButton(onClick = { vm.update(s.copy(persona = Prompts.DEFAULT_PERSONA)) }) { Text("Reset persona") }
        Text("Your own collision domains (one per line, mixed with ${Prompts.DOMAINS.size} built-in)", style = MaterialTheme.typography.labelLarge)
        OutlinedTextField(s.customDomains, { vm.update(s.copy(customDomains = it)) }, Modifier.fillMaxWidth().heightIn(min = 100.dp))

        Section("Web (fresh information)")
        Text("The AI runs on this phone. When it needs current facts it writes a search query; only that query and plain page requests leave the phone. Your ideas, vault and conversation never do.",
            style = MaterialTheme.typography.bodySmall)
        Choice("Web access", WebMode.entries.toList(), s.webMode) { vm.update(s.copy(webMode = it)) }
        Text("Auto: the model decides when it needs to search. Always: search for every message.", style = MaterialTheme.typography.bodySmall)
        Toggle("Ask me before each search (edit the query)", s.askBeforeSearch) { vm.update(s.copy(askBeforeSearch = it)) }
        Toggle("Evolve: check finalists against the web (prior art)", s.priorArtCheck) { vm.update(s.copy(priorArtCheck = it)) }
        Toggle("Wikipedia", s.useWikipedia) { vm.update(s.copy(useWikipedia = it)) }
        Toggle("World news (GDELT, last 3 months)", s.useNews) { vm.update(s.copy(useNews = it)) }
        Toggle("Tech news (Hacker News)", s.useHackerNews) { vm.update(s.copy(useHackerNews = it)) }
        Text("Optional full-web search:", style = MaterialTheme.typography.labelLarge, modifier = Modifier.padding(top = 8.dp))
        OutlinedTextField(s.braveKey, { vm.update(s.copy(braveKey = it)) }, Modifier.fillMaxWidth(),
            label = { Text("Brave Search API key (free monthly credit)") }, singleLine = true)
        OutlinedTextField(s.searxUrl, { vm.update(s.copy(searxUrl = it)) }, Modifier.fillMaxWidth(),
            label = { Text("Your SearXNG URL (JSON enabled)") }, singleLine = true)

        Section("Privacy")
        Text("Network use: web search, and the Brain tab calls your chosen API with your key. Ideas, vault, chats, workspace files and settings stay in the app's private storage and are excluded from cloud backup.",
            style = MaterialTheme.typography.bodySmall)
        Toggle("Hide from screenshots and recent-apps preview", s.secureScreen) { vm.update(s.copy(secureScreen = it)); applySecure(it) }
        Toggle("Require fingerprint / PIN to open", s.biometricLock) { vm.update(s.copy(biometricLock = it)) }
        Spacer(Modifier.height(40.dp))
    }
}

@Composable private fun RoleField(label: String, value: String, onChange: (String) -> Unit) {
    OutlinedTextField(value, onChange, Modifier.fillMaxWidth().padding(vertical = 2.dp), singleLine = true, label = { Text(label) })
}

@Composable private fun Section(t: String) {
    Spacer(Modifier.height(16.dp)); Text(t, style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.primary); Spacer(Modifier.height(8.dp))
}

@Composable private fun Toggle(label: String, value: Boolean, onChange: (Boolean) -> Unit) {
    Row(Modifier.fillMaxWidth().padding(vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(label, Modifier.weight(1f)); Switch(value, onChange)
    }
}

@Composable private fun Dial(label: String, value: Float, min: Float, max: Float, onChange: (Float) -> Unit) {
    Text("$label: ${"%.2f".format(java.util.Locale.ROOT, value)}", style = MaterialTheme.typography.bodySmall)
    Slider(value, onChange, valueRange = min..max)
}

@Composable private fun <T> Choice(label: String, options: List<T>, value: T, onPick: (T) -> Unit) {
    Text(label, style = MaterialTheme.typography.labelLarge, modifier = Modifier.padding(top = 8.dp))
    Row { options.forEach { o -> FilterChip(selected = o == value, onClick = { onPick(o) }, label = { Text(o.toString()) }, modifier = Modifier.padding(end = 6.dp)) } }
}
