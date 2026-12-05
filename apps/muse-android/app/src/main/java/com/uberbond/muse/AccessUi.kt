package com.uberbond.muse

import android.content.Intent
import android.net.Uri
import android.provider.Settings as AndroidSettings
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver

/** Re-reads permission state whenever the app comes back from system Settings. */
@Composable
fun rememberResumeTick(): Int {
    var tick by remember { mutableIntStateOf(0) }
    @Suppress("DEPRECATION") val owner = androidx.compose.ui.platform.LocalLifecycleOwner.current
    DisposableEffect(owner) {
        val obs = LifecycleEventObserver { _, e -> if (e == Lifecycle.Event.ON_RESUME) tick++ }
        owner.lifecycle.addObserver(obs); onDispose { owner.lifecycle.removeObserver(obs) }
    }
    return tick
}

private fun allFilesIntent(pkg: String) = Intent(AndroidSettings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION, Uri.parse("package:$pkg"))

/** Small reminder on the chat screen while setup still has steps left. */
@Composable
fun AccessBanner(vm: MuseViewModel, openSetup: () -> Unit) {
    val ctx = LocalContext.current
    val tick = rememberResumeTick()
    val left = remember(tick, vm.settings) { setupSteps(ctx, vm).count { !it.done } }
    if (left == 0) return
    Card(Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 4.dp), colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.tertiaryContainer)) {
        Row(Modifier.padding(start = 14.dp, end = 8.dp, top = 6.dp, bottom = 6.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon(Icons.Filled.PhonelinkSetup, null, Modifier.size(20.dp), tint = MaterialTheme.colorScheme.onTertiaryContainer)
            Text("Finish setup · $left left", Modifier.weight(1f).padding(start = 10.dp), style = MaterialTheme.typography.titleSmall,
                color = MaterialTheme.colorScheme.onTertiaryContainer)
            Button(onClick = openSetup) { Text("Open") }
        }
    }
}

/** One thing Android makes the owner switch on by hand. */
class SetupStep(val key: String, val title: String, val why: String, val done: Boolean, val open: () -> Unit)

private fun appInfo(ctx: android.content.Context) = Intent(AndroidSettings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + ctx.packageName))

/** Opens a system page; adds NEW_TASK when called from a non-Activity context so it never silently fails. */
private fun start(ctx: android.content.Context, i: Intent) {
    if (ctx !is android.app.Activity) i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    runCatching { ctx.startActivity(i) }
}

/** Everything the app needs, in the order it's easiest to grant. */
fun setupSteps(ctx: android.content.Context, vm: MuseViewModel, askNotifications: () -> Unit = {}): List<SetupStep> {
    val s = vm.settings
    val out = mutableListOf<SetupStep>()
    out += SetupStep("key", "Your ${Providers.of(s.cloudBaseUrl)?.name ?: "API"} key", "So Muse can think. It stays on this phone.", s.cloudKey.isNotBlank()) {}
    if (android.os.Build.VERSION.SDK_INT >= 33) {
        val ok = ctx.checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) == android.content.pm.PackageManager.PERMISSION_GRANTED
        out += SetupStep("notif", "Notifications", "A ping when a long task finishes.", ok, askNotifications)
    }
    if (s.fullAccess) out += SetupStep("files", "All files access", "Read and write any file on the phone.", vm.agent.allFilesGranted) {
        start(ctx, allFilesIntent(ctx.packageName))
    }
    out += SetupStep("screen", "Screen control", "Tap, type and swipe in other apps for you.", MuseAccessibility.instance != null) {
        start(ctx, Intent(AndroidSettings.ACTION_ACCESSIBILITY_SETTINGS))
    }
    val pm = ctx.getSystemService(android.content.Context.POWER_SERVICE) as android.os.PowerManager
    out += SetupStep("battery", "Keep running", "Long tasks keep going when the screen is off.", pm.isIgnoringBatteryOptimizations(ctx.packageName)) {
        start(ctx, Intent(AndroidSettings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + ctx.packageName)))
    }
    return out
}

/** First-launch screen: one button walks through every switch, and it ticks itself off when you come back. */
@Composable
fun SetupScreen(vm: MuseViewModel, onDone: () -> Unit) {
    val ctx = LocalContext.current
    val tick = rememberResumeTick()
    var permTick by remember { mutableIntStateOf(0) }
    val ask = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { permTick++ }
    val steps = remember(tick, permTick, vm.settings) { setupSteps(ctx, vm) { ask.launch(android.Manifest.permission.POST_NOTIFICATIONS) } }
    val next = steps.firstOrNull { !it.done }
    var key by remember { mutableStateOf(vm.settings.cloudKey) }
    var triedScreen by remember { mutableStateOf(false) }
    fun finish() { vm.update(vm.settings.copy(setupDone = true)); onDone() }

    Column(Modifier.fillMaxSize().verticalScroll(androidx.compose.foundation.rememberScrollState()).padding(horizontal = 20.dp, vertical = 24.dp)) {
        Text("Get Muse ready", style = Display.copy(fontSize = MaterialTheme.typography.headlineMedium.fontSize))
        Text("Android makes you switch these on yourself, once. Tap Continue and Muse opens each one; come back and it ticks itself off.",
            Modifier.padding(top = 8.dp, bottom = 16.dp), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        steps.forEachIndexed { i, st ->
            val current = st === next
            Surface(modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp), shape = androidx.compose.foundation.shape.RoundedCornerShape(16.dp),
                color = if (current) MaterialTheme.colorScheme.surfaceContainerHigh else MaterialTheme.colorScheme.surfaceContainerLow,
                onClick = { if (!st.done && st.key != "key") { if (st.key == "screen") triedScreen = true; st.open() } }) {
                Column(Modifier.padding(14.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        if (st.done) Icon(Icons.Filled.CheckCircle, "Done", Modifier.size(24.dp), tint = MaterialTheme.colorScheme.primary)
                        else Surface(Modifier.size(24.dp), shape = androidx.compose.foundation.shape.CircleShape, color = MaterialTheme.colorScheme.secondaryContainer) {
                            Box(contentAlignment = Alignment.Center) { Text("${i + 1}", style = MaterialTheme.typography.labelMedium) }
                        }
                        Column(Modifier.weight(1f).padding(start = 12.dp)) {
                            Text(st.title, style = MaterialTheme.typography.titleSmall)
                            Text(st.why, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                    if (st.key == "key" && !st.done) {
                        OutlinedTextField(key, { key = it.trim() }, Modifier.fillMaxWidth().padding(top = 10.dp), singleLine = true,
                            placeholder = { Text("Paste your key") }, visualTransformation = androidx.compose.ui.text.input.PasswordVisualTransformation())
                        Text("Get one at venice.ai › Settings › API. Other providers are in Settings.", Modifier.padding(top = 4.dp),
                            style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                    if (st.key == "screen" && !st.done && current && triedScreen) {
                        Text("Muse greyed out? Android locks this for apps installed from a file. Open App info, tap ⋮ (top right), Allow restricted settings, then Continue again.",
                            Modifier.padding(top = 8.dp), style = MaterialTheme.typography.bodySmall)
                        TextButton(onClick = { runCatching { ctx.startActivity(appInfo(ctx)) } }) { Text("Open App info") }
                    }
                }
            }
        }
        Spacer(Modifier.height(16.dp))
        Button(onClick = {
            when {
                next == null -> finish()
                next.key == "key" -> if (key.isNotBlank()) vm.update(vm.settings.copy(cloudKey = key))
                else -> { if (next.key == "screen") triedScreen = true; next.open() }
            }
        }, Modifier.fillMaxWidth().height(52.dp), enabled = next?.key != "key" || key.isNotBlank()) {
            Text(if (next == null) "Start using Muse" else "Continue")
        }
        if (next != null) TextButton(onClick = ::finish, Modifier.align(Alignment.CenterHorizontally).padding(top = 4.dp)) { Text("Skip for now") }
    }
}

/** Settings → Computer access. */
@Composable
fun AccessSettings(vm: MuseViewModel) {
    val ctx = LocalContext.current
    val s = vm.settings
    val tick = rememberResumeTick()
    var permTick by remember { mutableIntStateOf(0) }
    val files = remember(tick) { vm.agent.allFilesGranted }
    val termuxInstalled = remember(tick) { TermuxShell.installed(ctx) }
    val termuxOk = remember(tick, permTick) { TermuxShell.permitted(ctx) }
    val ask = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { permTick++ }

    Row(verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) {
            Text("Full computer access", style = MaterialTheme.typography.titleSmall)
            Text("Agent mode can read and write any file on the phone and run shell commands, without asking. Deletes outside its folder go to Muse/.trash.",
                style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        Switch(s.fullAccess, { vm.update(s.copy(fullAccess = it)) })
    }
    if (s.fullAccess) {
        StatusRow("All files access", if (files) "On · workspace is the Muse folder in your phone storage" else "Not granted yet", files) {
            runCatching { ctx.startActivity(allFilesIntent(ctx.packageName)) }
        }
        StatusRow("Phone shell", "On · Android sh (ls, cp, grep, sed, find, tar…)", true, null)
        StatusRow("Termux · real Linux (python, node, git)", when {
            !termuxInstalled -> "Not installed · get it from F-Droid or GitHub (not Play Store)"
            !termuxOk -> "Installed · tap Allow, and in Termux run: echo allow-external-apps=true >> ~/.termux/termux.properties"
            else -> "Ready · the agent can pkg install anything and run skill scripts"
        }, termuxInstalled && termuxOk, if (!termuxInstalled) ({ runCatching { ctx.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("https://f-droid.org/packages/com.termux/"))) } })
            else if (!termuxOk) ({ ask.launch(TermuxShell.PERMISSION) }) else null)
    }
    val screenOn = remember(tick) { MuseAccessibility.instance != null }
    StatusRow("Screen control", if (screenOn) "On · the agent can read the screen, tap, type and swipe in other apps"
        else "Off · Settings › Accessibility › Installed apps › Muse. If it's greyed out: App info › ⋮ › Allow restricted settings, then try again", screenOn,
        if (screenOn) null else ({ runCatching { ctx.startActivity(Intent(AndroidSettings.ACTION_ACCESSIBILITY_SETTINGS)) } }))
    if (android.os.Build.VERSION.SDK_INT >= 33) {
        val notif = remember(tick, permTick) { ctx.checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) == android.content.pm.PackageManager.PERMISSION_GRANTED }
        StatusRow("Notifications", if (notif) "On · you get a ping when a long task finishes in the background" else "Off · allow to hear when background tasks finish", notif,
            if (notif) null else ({ ask.launch(android.Manifest.permission.POST_NOTIFICATIONS) }))
    }
    val pm = ctx.getSystemService(android.content.Context.POWER_SERVICE) as android.os.PowerManager
    val unrestricted = remember(tick) { pm.isIgnoringBatteryOptimizations(ctx.packageName) }
    StatusRow("Keep running in background", if (unrestricted) "On · tasks keep going when you switch apps or lock the phone"
        else "Battery saver may pause long tasks. On OnePlus also set Battery › Muse › Allow background activity", unrestricted,
        if (unrestricted) null else ({ runCatching { ctx.startActivity(Intent(AndroidSettings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + ctx.packageName))) } }))
}

@Composable
private fun StatusRow(title: String, detail: String, ok: Boolean, action: (() -> Unit)?) {
    Row(Modifier.fillMaxWidth().padding(top = 8.dp), verticalAlignment = Alignment.CenterVertically) {
        Icon(if (ok) Icons.Filled.CheckCircle else Icons.Filled.ErrorOutline, null, Modifier.size(18.dp),
            tint = if (ok) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.error)
        Column(Modifier.weight(1f).padding(start = 10.dp)) {
            Text(title, style = MaterialTheme.typography.bodyMedium)
            Text(detail, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        if (action != null) FilledTonalButton(onClick = action) { Text(if (title.startsWith("Termux") && detail.startsWith("Not installed")) "Get" else "Allow") }
    }
}
