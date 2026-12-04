package com.uberbond.muse

import android.content.Intent
import android.net.Uri
import android.provider.Settings as AndroidSettings
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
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

/** Banner on the Brain tab while full access is on but Android hasn't granted "All files access" yet. */
@Composable
fun AccessBanner(vm: MuseViewModel) {
    val ctx = LocalContext.current
    val tick = rememberResumeTick()
    val granted = remember(tick) { vm.agent.allFilesGranted }
    if (!vm.settings.fullAccess || granted) return
    Card(Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 4.dp), colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.tertiaryContainer)) {
        Row(Modifier.padding(start = 14.dp, end = 8.dp, top = 6.dp, bottom = 6.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon(Icons.Filled.PhonelinkSetup, null, Modifier.size(20.dp), tint = MaterialTheme.colorScheme.onTertiaryContainer)
            Text("Give Muse full phone access", Modifier.weight(1f).padding(start = 10.dp), style = MaterialTheme.typography.titleSmall,
                color = MaterialTheme.colorScheme.onTertiaryContainer)
            Button(onClick = { runCatching { ctx.startActivity(allFilesIntent(ctx.packageName)) } }) { Text("Allow") }
        }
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
