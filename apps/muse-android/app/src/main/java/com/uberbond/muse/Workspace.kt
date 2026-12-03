package com.uberbond.muse

import java.io.ByteArrayInputStream
import java.io.File
import java.util.zip.ZipInputStream

/**
 * The agent's private folder on the phone: uploads land here, and the agent can list, read, write,
 * edit and search files in it, the way Claude Code works in a project. Paths can never leave the root.
 */
class Workspace(val root: File) {
    init { root.mkdirs() }

    fun resolve(path: String): File {
        val f = File(root, path.trim().trimStart('/').ifEmpty { "." }).canonicalFile
        require(f.path == root.canonicalPath || f.path.startsWith(root.canonicalPath + File.separator)) { "Path is outside the workspace: $path" }
        return f
    }

    fun rel(f: File) = f.canonicalFile.relativeTo(root.canonicalFile).path.ifEmpty { "." }

    fun list(path: String = "."): String {
        val d = resolve(path); if (!d.exists()) return "No such folder: $path"
        if (d.isFile) return "${rel(d)} (${d.length()} bytes)"
        val all = d.walkTopDown().maxDepth(4).filter { it != d }.sortedBy { rel(it) }.take(300).toList()
        if (all.isEmpty()) return "(empty)"
        return all.joinToString("\n") { if (it.isDirectory) rel(it) + "/" else "${rel(it)}  (${human(it.length())})" }
    }

    /** Text of any supported file, with line numbers, from line [offset] (1-based) for [limit] lines. */
    fun read(path: String, offset: Int = 1, limit: Int = 400, extractor: (File) -> String = ::extractText): String {
        val f = resolve(path); if (!f.isFile) return "No such file: $path"
        val lines = extractor(f).lines()
        val from = (offset - 1).coerceIn(0, lines.size); val to = (from + limit.coerceIn(1, 2000)).coerceAtMost(lines.size)
        val body = (from until to).joinToString("\n") { "%5d  %s".format(java.util.Locale.ROOT, it + 1, lines[it].take(2000)) }
        return body + if (to < lines.size) "\n… ${lines.size - to} more lines (read again with offset ${to + 1})" else ""
    }

    fun write(path: String, content: String): String {
        val f = resolve(path); f.parentFile?.mkdirs()
        val existed = f.exists(); f.writeText(content)
        return "${if (existed) "Overwrote" else "Created"} ${rel(f)} (${content.lines().size} lines)"
    }

    /** Exact string replacement, like Claude Code's Edit: [old] must match once unless [all]. */
    fun edit(path: String, old: String, new: String, all: Boolean = false): String {
        val f = resolve(path); if (!f.isFile) return "No such file: $path"
        if (old.isEmpty()) return "old_text is empty"
        val text = f.readText()
        var n = 0; var at = text.indexOf(old); while (at >= 0) { n++; at = text.indexOf(old, at + old.length) }
        return when {
            n == 0 -> "old_text not found in ${rel(f)}. Read the file and copy the text exactly."
            n > 1 && !all -> "old_text appears $n times in ${rel(f)}; add more surrounding text or set replace_all."
            else -> { f.writeText(if (all) text.replace(old, new) else text.replaceFirst(old, new)); "Edited ${rel(f)} ($n replacement${if (n > 1) "s" else ""})" }
        }
    }

    fun delete(path: String): String {
        val f = resolve(path); if (f == root.canonicalFile) return "Refusing to delete the workspace root"
        return if (f.deleteRecursively()) "Deleted ${rel(f)}" else "No such file: $path"
    }

    /** grep: regex over text files; returns path:line: text. */
    fun search(pattern: String, path: String = ".", maxHits: Int = 80): String {
        val re = runCatching { Regex(pattern, RegexOption.IGNORE_CASE) }.getOrElse { Regex(Regex.escape(pattern), RegexOption.IGNORE_CASE) }
        val hits = mutableListOf<String>()
        resolve(path).walkTopDown().filter { it.isFile && it.length() < 20_000_000 }.forEach { f ->
            if (hits.size >= maxHits) return@forEach
            runCatching { extractText(f) }.getOrDefault("").lineSequence().forEachIndexed { i, l ->
                if (hits.size < maxHits && re.containsMatchIn(l)) hits += "${rel(f)}:${i + 1}: ${l.trim().take(200)}"
            }
        }
        return if (hits.isEmpty()) "No matches." else hits.joinToString("\n")
    }

    companion object {
        val IMAGE = setOf("jpg", "jpeg", "png", "webp", "gif", "bmp", "heic", "heif")
        private val TEXT = setOf("txt", "md", "csv", "tsv", "json", "jsonl", "xml", "html", "htm", "yaml", "yml", "toml", "ini", "log",
            "kt", "kts", "java", "py", "js", "ts", "tsx", "jsx", "c", "h", "cpp", "hpp", "cs", "go", "rs", "rb", "php", "swift", "sh", "sql",
            "css", "scss", "gradle", "properties", "tex", "srt", "vtt", "env", "cfg", "conf", "r", "m", "lua", "dart", "scala", "ipynb")

        /** Set on Android so PDFs can be read (the PDF library needs the app context). */
        @Volatile var pdfExtractor: ((File) -> String)? = null

        fun human(n: Long) = when { n < 1024 -> "$n B"; n < 1 shl 20 -> "${n / 1024} KB"; else -> "%.1f MB".format(java.util.Locale.ROOT, n / 1048576.0) }

        /** Best-effort plain text of any file. */
        fun extractText(f: File): String {
            val ext = f.extension.lowercase()
            return when {
                ext in IMAGE -> "[image file ${f.name}; use view_image to look at it]"
                ext == "pdf" -> pdfExtractor?.invoke(f) ?: "[PDF text extraction is not available here]"
                ext in setOf("docx", "pptx", "xlsx", "odt", "odp", "ods", "epub") -> officeText(f.readBytes(), ext)
                ext in setOf("html", "htm") -> WebSearch.htmlToText(f.readText())
                ext in TEXT -> f.readText()
                else -> {
                    val bytes = f.readBytes()
                    if (looksLikeText(bytes)) String(bytes, Charsets.UTF_8)
                    else "[binary file ${f.name}, ${human(bytes.size.toLong())}; first bytes: ${bytes.take(32).joinToString(" ") { "%02x".format(java.util.Locale.ROOT, it) }}]"
                }
            }
        }

        fun looksLikeText(b: ByteArray): Boolean {
            val sample = b.take(4096); if (sample.isEmpty()) return true
            return sample.count { it == 0.toByte() } == 0 && sample.count { (it.toInt() and 0xff) < 9 } < sample.size / 50 + 1
        }

        /** Text from zipped-XML documents: Word, PowerPoint, Excel, OpenDocument, EPUB. */
        fun officeText(bytes: ByteArray, ext: String): String {
            val parts = sortedMapOf<String, String>(compareBy<String>({ Regex("\\d+").find(it)?.value?.toIntOrNull() ?: 0 }, { it }))
            var shared = emptyList<String>()
            ZipInputStream(ByteArrayInputStream(bytes)).use { z ->
                while (true) {
                    val e = z.nextEntry ?: break
                    val n = e.name
                    val wanted = when (ext) {
                        "docx" -> n == "word/document.xml" || n.startsWith("word/footnotes") || n.matches(Regex("word/(header|footer)\\d*\\.xml"))
                        "pptx" -> n.matches(Regex("ppt/slides/slide\\d+\\.xml"))
                        "xlsx" -> n.matches(Regex("xl/worksheets/sheet\\d+\\.xml")) || n == "xl/sharedStrings.xml"
                        "epub" -> n.endsWith(".xhtml") || n.endsWith(".html")
                        else -> n == "content.xml"
                    }
                    if (wanted) {
                        val xml = z.readBytes().toString(Charsets.UTF_8)
                        if (n == "xl/sharedStrings.xml") shared = Regex("(?s)<si>(.*?)</si>").findAll(xml).map { xmlText(it.groupValues[1]) }.toList()
                        else parts[n] = xml
                    }
                }
            }
            return parts.entries.joinToString("\n\n") { (name, xml) ->
                when (ext) {
                    "pptx" -> "--- Slide ${Regex("\\d+").find(name.substringAfterLast('/'))?.value} ---\n" + xmlText(xml.replace("</a:p>", "\n"))
                    "xlsx" -> "--- ${name.substringAfterLast('/').removeSuffix(".xml")} ---\n" + Regex("(?s)<row[^>]*>(.*?)</row>").findAll(xml).joinToString("\n") { row ->
                        Regex("(?s)<c ([^>]*?)(?:/>|>(.*?)</c>)").findAll(row.groupValues[1]).joinToString("\t") { c ->
                            val v = Regex("(?s)<v>(.*?)</v>").find(c.groupValues[2])?.groupValues?.get(1)
                                ?: Regex("(?s)<t[^>]*>(.*?)</t>").find(c.groupValues[2])?.groupValues?.get(1) ?: ""
                            if (c.groupValues[1].contains("t=\"s\"")) shared.getOrElse(v.toIntOrNull() ?: -1) { v } else unescape(v)
                        }
                    }
                    "epub" -> WebSearch.htmlToText(xml)
                    else -> xmlText(xml.replace(Regex("</(w:p|text:p|text:h)>"), "\n").replace(Regex("<(w:tab|text:tab)[^>]*/>"), "\t"))
                }
            }.replace(Regex("\n{3,}"), "\n\n").trim()
        }

        private fun xmlText(x: String) = unescape(x.replace(Regex("<[^>]+>"), "")).lines().joinToString("\n") { it.trimEnd() }
        private fun unescape(s: String) = s.replace("&lt;", "<").replace("&gt;", ">").replace("&quot;", "\"").replace("&apos;", "'").replace("&amp;", "&")
    }
}

/** Runs JavaScript offline (no network) and returns console output + result. On Android: a sandboxed WebView. */
fun interface CodeRunner { suspend fun run(code: String, timeoutMs: Long): String }
