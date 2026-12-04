package com.uberbond.muse

import org.json.JSONObject
import java.io.File

/**
 * Your own documents, searchable offline. Files are copied in, turned into text (PDF, Word, slides,
 * spreadsheets, EPUB, code, notes…), split into overlapping passages and ranked with BM25.
 * Nothing is uploaded anywhere: only the passages a question needs are sent to the model.
 */
class KnowledgeBase(val dir: File) {
    data class Chunk(val file: String, val part: Int, val text: String)
    data class Doc(val name: String, val parts: Int, val chars: Int)

    private val filesDir = File(dir, "files")
    private val index = File(dir, "chunks.jsonl")
    private var chunks: List<Chunk>? = null

    private fun load(): List<Chunk> = chunks ?: runCatching {
        index.readLines().mapNotNull { l -> runCatching { JSONObject(l).let { Chunk(it.getString("f"), it.getInt("i"), it.getString("x")) } }.getOrNull() }
    }.getOrDefault(emptyList()).also { chunks = it }

    private fun save(all: List<Chunk>) {
        dir.mkdirs(); index.writeText(all.joinToString("") { JSONObject().put("f", it.file).put("i", it.part).put("x", it.text).toString() + "\n" }); chunks = all
    }

    @Synchronized fun docs(): List<Doc> = load().groupBy { it.file }.map { (f, cs) -> Doc(f, cs.size, cs.sumOf { it.text.length }) }.sortedBy { it.name.lowercase() }

    val isEmpty: Boolean @Synchronized get() = load().isEmpty()

    /** Adds (or replaces) a document. Returns the number of passages, or 0 when no text could be read. */
    @Synchronized fun add(name: String, bytes: ByteArray): Int {
        filesDir.mkdirs()
        val safe = name.replace(Regex("[/\\\\:*?\"<>|]"), "_").take(120).ifBlank { "document" }
        val f = File(filesDir, safe).apply { writeBytes(bytes) }
        val text = runCatching { Workspace.extractText(f) }.getOrDefault("")
        if (text.isBlank() || text.startsWith("[") && text.length < 200) { f.delete(); return 0 }
        val parts = split(text).mapIndexed { i, t -> Chunk(safe, i, t) }
        save(load().filter { it.file != safe } + parts)
        return parts.size
    }

    @Synchronized fun remove(name: String) { File(filesDir, name).delete(); save(load().filter { it.file != name }) }

    /** BM25 over passages; the file name counts as part of each passage. */
    @Synchronized fun search(query: String, k: Int = 6): List<Chunk> {
        val all = load(); val terms = Research.terms(query)
        if (all.isEmpty() || terms.isEmpty()) return emptyList()
        val low = all.map { (it.file + " " + it.text).lowercase() }
        val n = all.size.toDouble(); val avg = low.sumOf { it.length }.toDouble() / n
        val df = terms.associateWith { t -> low.count { it.contains(t) }.toDouble() }
        return all.indices.map { i ->
            val len = low[i].length
            i to terms.sumOf { t ->
                val tf = countOf(low[i], t).toDouble()
                if (tf == 0.0) 0.0 else Math.log(1 + (n - df[t]!! + 0.5) / (df[t]!! + 0.5)) * tf * 2.2 / (tf + 1.2 * (0.25 + 0.75 * len / avg))
            }
        }.filter { it.second > 0 }.sortedByDescending { it.second }.take(k).map { all[it.first] }
    }

    fun format(hits: List<Chunk>): String = if (hits.isEmpty()) "Nothing in his documents matches. Say so; don't guess." else
        hits.joinToString("\n\n") { "[${it.file} · part ${it.part + 1}]\n${it.text}" }

    companion object {
        private fun countOf(s: String, t: String): Int { var c = 0; var i = s.indexOf(t); while (i >= 0) { c++; i = s.indexOf(t, i + t.length) }; return c }

        /** ~1400-character passages on paragraph or sentence boundaries, with a little overlap. */
        fun split(text: String, size: Int = 1400, overlap: Int = 200): List<String> {
            val t = text.replace("\r", "").replace(Regex("\n{3,}"), "\n\n").trim()
            if (t.length <= size) return listOf(t)
            val out = mutableListOf<String>(); var start = 0
            while (start < t.length) {
                var end = minOf(start + size, t.length)
                if (end < t.length) {
                    val window = t.substring(start, end)
                    val cut = listOf(window.lastIndexOf("\n\n"), window.lastIndexOf(". "), window.lastIndexOf('\n')).firstOrNull { it > size / 2 }
                    if (cut != null) end = start + cut + 1
                }
                out += t.substring(start, end).trim()
                if (end >= t.length) break
                start = maxOf(end - overlap, start + 1)
            }
            return out.filter { it.isNotBlank() }
        }
    }
}
