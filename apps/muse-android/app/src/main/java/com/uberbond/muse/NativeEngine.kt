package com.uberbond.muse

import android.content.Context
import android.net.Uri
import android.os.ParcelFileDescriptor
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File

/** Callback the native code calls with each complete UTF-8 chunk. Return false to stop. */
fun interface TextCallback {
    fun onText(bytes: ByteArray): Boolean
}

/** JNI bridge to the llama.cpp engine compiled into libmuse.so. One model at a time. */
object NativeEngine {
    init {
        System.loadLibrary("muse")
    }

    private external fun nativeLoad(path: String, nctx: Int, threads: Int): String
    private external fun nativeDescribe(): String
    private external fun nativeBacktracks(): Int

    /** How many times anti-slop backtracking fired during the last generation. */
    suspend fun lastBacktracks(): Int = withContext(engineThread) { nativeBacktracks() }
    private external fun nativeGenerate(
        roles: Array<String>, contents: Array<String>, params: FloatArray, banned: Array<String>,
        maxTokens: Int, seed: Int, callback: TextCallback,
    ): String

    /** All native calls run on one thread so the engine is never used concurrently. */
    @OptIn(ExperimentalCoroutinesApi::class)
    private val engineThread: CoroutineDispatcher = Dispatchers.IO.limitedParallelism(1)

    private var openFd: ParcelFileDescriptor? = null

    /**
     * Loads a model picked with the system file picker without copying it: the file descriptor is
     * kept open and llama.cpp memory-maps it through /proc/self/fd. Falls back to [loadPath].
     */
    suspend fun loadUri(ctx: Context, uri: Uri, nctx: Int, threads: Int): String = withContext(engineThread) {
        openFd?.close()
        val pfd = try {
            ctx.contentResolver.openFileDescriptor(uri, "r")
        } catch (e: Exception) {
            return@withContext "Cannot open the model file: ${e.message}"
        } ?: return@withContext "Cannot open the model file"
        openFd = pfd
        val err = nativeLoad("/proc/self/fd/${pfd.fd}", nctx, threads)
        if (err.isNotEmpty()) { pfd.close(); openFd = null }
        err
    }

    suspend fun loadPath(path: String, nctx: Int, threads: Int): String = withContext(engineThread) {
        openFd?.close(); openFd = null
        if (!File(path).exists()) "Model file not found" else nativeLoad(path, nctx, threads)
    }

    suspend fun describe(): String = withContext(engineThread) { nativeDescribe() }

    /** Streams text into [onText]; return false from it to stop. Returns "" or an error. */
    suspend fun generate(
        turns: List<Turn>, sampling: Sampling, maxTokens: Int, onText: (String) -> Boolean,
    ): String = withContext(engineThread) {
        nativeGenerate(
            turns.map { it.role }.toTypedArray(),
            turns.map { it.content }.toTypedArray(),
            sampling.toArray(), sampling.banned.toTypedArray(), maxTokens, -1,
        ) { bytes -> onText(String(bytes, Charsets.UTF_8)) }
    }
}
