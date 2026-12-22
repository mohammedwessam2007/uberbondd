package com.uberbond.muse

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File
import java.util.concurrent.TimeUnit

/** Runs a shell command and returns "exit N" plus combined output. */
fun interface Shell { suspend fun run(command: String, cwd: File, timeoutMs: Long): String }

/** The phone's own shell (/system/bin/sh with toybox: ls, cp, mv, grep, sed, find, tar, sha256sum, …), running as the app. */
class LocalShell(private val sh: String = "/system/bin/sh", private val env: Map<String, String> = emptyMap()) : Shell {
    override suspend fun run(command: String, cwd: File, timeoutMs: Long): String = withContext(Dispatchers.IO) {
        val p = ProcessBuilder(sh, "-c", command).directory(cwd.takeIf { it.isDirectory }).redirectErrorStream(true)
            .apply { environment().putAll(env) }.start()
        p.outputStream.close()
        val out = StringBuilder()
        val reader = Thread {
            runCatching { p.inputStream.bufferedReader().use { r -> val buf = CharArray(8192); while (true) { val n = r.read(buf); if (n < 0) break; synchronized(out) { if (out.length < MAX_OUT) out.append(buf, 0, n) } } } }
        }.apply { start() }
        val done = p.waitFor(timeoutMs, TimeUnit.MILLISECONDS)
        if (!done) p.destroyForcibly()
        reader.join(2000)
        val text = synchronized(out) { out.toString() }
        (if (done) "exit ${p.exitValue()}" else "timed out after ${timeoutMs / 1000}s (killed)") + "\n" + trimOut(text)
    }

    companion object {
        const val MAX_OUT = 60_000
        fun trimOut(t: String) = if (t.length <= 30_000) t else t.take(12_000) + "\n…[${t.length - 24_000} chars cut]…\n" + t.takeLast(12_000)
    }
}
