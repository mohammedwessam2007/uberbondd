package com.uberbond.muse

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.withTimeoutOrNull
import java.io.File
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicInteger

/**
 * Real Linux on the phone through Termux (bash, python, node, git, curl, ffmpeg, … whatever he installs there).
 * Uses Termux's documented RUN_COMMAND service; the result comes back through a PendingIntent.
 * Setup, once: install Termux (F-Droid/GitHub), run `echo allow-external-apps=true >> ~/.termux/termux.properties`,
 * and allow Muse the "Run commands in Termux environment" permission.
 */
class TermuxShell(private val ctx: Context) : Shell {
    override suspend fun run(command: String, cwd: File, timeoutMs: Long): String {
        if (!installed(ctx)) return "Termux is not installed."
        if (!permitted(ctx)) return "Muse lacks the Termux permission: Settings → Computer access → Allow Termux."
        val id = ids.incrementAndGet(); val result = CompletableDeferred<String>(); pending[id] = result
        val pi = PendingIntent.getBroadcast(ctx, id, Intent(ctx, TermuxResultReceiver::class.java).putExtra(KEY_ID, id),
            PendingIntent.FLAG_MUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        val intent = Intent("com.termux.RUN_COMMAND").setClassName(PKG, "com.termux.app.RunCommandService")
            .putExtra("com.termux.RUN_COMMAND_PATH", "$PREFIX/bin/bash")
            .putExtra("com.termux.RUN_COMMAND_ARGUMENTS", arrayOf("-lc", command))
            .putExtra("com.termux.RUN_COMMAND_WORKDIR", if (cwd.path.startsWith("/storage/")) cwd.path else "/data/data/$PKG/files/home")
            .putExtra("com.termux.RUN_COMMAND_BACKGROUND", true)
            .putExtra("com.termux.RUN_COMMAND_PENDING_INTENT", pi)
        return try {
            ctx.startService(intent)
            withTimeoutOrNull(timeoutMs) { result.await() } ?: "timed out after ${timeoutMs / 1000}s waiting for Termux (the command may still be running there)"
        } catch (e: Exception) {
            "Could not start Termux: ${e.message}. Open Termux once and check allow-external-apps=true."
        } finally { pending.remove(id) }
    }

    companion object {
        const val PKG = "com.termux"
        const val PERMISSION = "com.termux.permission.RUN_COMMAND"
        const val PREFIX = "/data/data/com.termux/files/usr"
        const val KEY_ID = "muse_id"
        private val ids = AtomicInteger((System.currentTimeMillis() % 100_000).toInt())
        internal val pending = ConcurrentHashMap<Int, CompletableDeferred<String>>()

        fun installed(ctx: Context) = runCatching { ctx.packageManager.getPackageInfo(PKG, 0); true }.getOrDefault(false)
        fun permitted(ctx: Context) = ctx.checkSelfPermission(PERMISSION) == PackageManager.PERMISSION_GRANTED
        fun ready(ctx: Context) = installed(ctx) && permitted(ctx)

        /** Termux result bundle → "exit N" + stdout/stderr. */
        fun format(stdout: String?, stderr: String?, exit: Int, err: Int, errmsg: String?): String {
            if (err != -1 && err != 0 && !errmsg.isNullOrBlank()) return "Termux error $err: $errmsg"
            val o = stdout.orEmpty(); val e = stderr.orEmpty()
            return "exit $exit\n" + LocalShell.trimOut(o + if (e.isNotBlank()) (if (o.isNotEmpty() && !o.endsWith("\n")) "\n" else "") + "[stderr]\n$e" else "")
        }
    }
}

class TermuxResultReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val id = intent.getIntExtra(TermuxShell.KEY_ID, -1)
        val b = intent.getBundleExtra("result")
        val text = if (b == null) "Termux returned no result." else TermuxShell.format(
            b.getString("stdout"), b.getString("stderr"), b.getInt("exitCode", -1), b.getInt("err", -1), b.getString("errmsg"))
        TermuxShell.pending[id]?.complete(text)
    }
}
