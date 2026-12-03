package com.uberbond.muse

import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.InputStream
import java.util.zip.ZipInputStream

/**
 * Claude Code-compatible plugins on the phone. Reads the same layout Claude Code uses:
 *   .claude-plugin/marketplace.json  (a catalogue of plugins inside one repo)
 *   .claude-plugin/plugin.json       (one plugin)
 *   skills/<name>/SKILL.md           (skills: YAML front matter + markdown playbook)
 *   commands/<name>.md               (slash commands; $ARGUMENTS is replaced)
 *   agents/<name>.md                 (subagents: front matter + system prompt)
 *   .mcp.json                        (MCP servers; remote http ones are supported)
 * Repos without manifests still work: every SKILL.md / commands / agents file found is used.
 * Hooks and shell/Python scripts cannot run on a phone; they are counted and reported, never executed.
 */
data class Skill(val plugin: String, val name: String, val description: String, val dir: String, val file: String)
data class Command(val plugin: String, val name: String, val description: String, val argHint: String, val file: String)
data class SubAgent(val plugin: String, val name: String, val description: String, val model: String, val file: String)
data class McpServer(val plugin: String, val name: String, val url: String, val headers: Map<String, String> = emptyMap())

data class PluginInfo(
    val name: String, val description: String, val enabled: Boolean,
    val skills: List<Skill>, val commands: List<Command>, val agents: List<SubAgent>, val mcp: List<McpServer>,
    val unsupported: List<String>,
)

data class Pack(val id: String, val source: String, val installedAt: Long, val plugins: List<PluginInfo>) {
    val skillCount get() = plugins.sumOf { it.skills.size }
}

data class CatalogEntry(val repo: String, val title: String, val what: String, val stars: String, val license: String, val sizeNote: String = "")

object Frontmatter {
    /** (key/value map, body) from a markdown file with optional --- YAML --- front matter (flat keys; folded/quoted values). */
    fun parse(text: String): Pair<Map<String, String>, String> {
        val t = text.removePrefix("﻿")
        if (!t.startsWith("---")) return emptyMap<String, String>() to t
        val end = Regex("(?m)^---\\s*$").findAll(t).drop(1).firstOrNull() ?: return emptyMap<String, String>() to t
        val head = t.substring(3, end.range.first)
        val map = linkedMapOf<String, String>(); var key: String? = null; val buf = StringBuilder()
        fun flush() { key?.let { map[it] = buf.toString().trim().trim('"', '\'').trim() }; key = null; buf.setLength(0) }
        for (line in head.lines()) {
            val m = Regex("^([A-Za-z0-9_-]+):\\s*(.*)$").find(line)
            if (m != null && !line.startsWith(" ") && !line.startsWith("\t")) {
                flush(); key = m.groupValues[1]
                val v = m.groupValues[2]; if (v != "|" && v != ">" && v != "|-" && v != ">-") buf.append(v)
            } else if (key != null && line.isNotBlank()) buf.append(' ').append(line.trim().removePrefix("- "))
        }
        flush()
        return map to t.substring(end.range.last + 1).trimStart('\n', '\r')
    }
}

class PluginStore(val root: File) {
    init { root.mkdirs() }
    private val indexFile get() = File(root, "index.json")
    @Volatile private var packs: List<Pack> = load()

    fun packs() = packs
    fun enabledPlugins() = packs.flatMap { it.plugins }.filter { it.enabled }
    fun skills() = enabledPlugins().flatMap { it.skills }
    fun commands() = enabledPlugins().flatMap { it.commands }
    fun agents() = enabledPlugins().flatMap { it.agents }
    fun mcpServers() = enabledPlugins().flatMap { it.mcp }

    fun packDir(id: String) = File(root, id.replace('/', '_'))

    // ------------------------------------------------------------------ install

    /**
     * Installs from a GitHub repo zip stream (codeload.github.com/<owner>/<repo>/zip/HEAD), keeping only the
     * small text files plugins are made of. Nothing is executed. Returns the pack or throws with a reason.
     */
    fun installZip(id: String, source: String, zip: InputStream, maxFiles: Int = 20_000): Pack {
        val dir = packDir(id); val tmp = File(root, "${dir.name}.tmp"); tmp.deleteRecursively(); tmp.mkdirs()
        var kept = 0
        ZipInputStream(zip).use { z ->
            while (true) {
                val e = z.nextEntry ?: break
                if (e.isDirectory) continue
                val path = e.name.substringAfter('/')          // drop "<repo>-<branch>/"
                if (!wanted(path)) continue
                val out = File(tmp, path).canonicalFile
                if (!out.path.startsWith(tmp.canonicalPath + File.separator)) continue   // zip-slip guard
                val bytes = z.readNBytesCompat(MAX_FILE + 1)
                if (bytes.size > MAX_FILE) continue
                out.parentFile?.mkdirs(); out.writeBytes(bytes)
                if (++kept >= maxFiles) break
            }
        }
        require(kept > 0) { "No plugin files found in $source" }
        dir.deleteRecursively(); tmp.renameTo(dir)
        return register(id, source, dir)
    }

    /** Installs from an already-extracted folder (used by tests and for local imports). */
    fun installDir(id: String, source: String, from: File): Pack {
        val dir = packDir(id); dir.deleteRecursively()
        from.walkTopDown().filter { it.isFile }.forEach { f ->
            val rel = f.relativeTo(from).path.replace(File.separatorChar, '/')
            if (wanted(rel) && f.length() <= MAX_FILE) File(dir, rel).apply { parentFile?.mkdirs(); writeBytes(f.readBytes()) }
        }
        return register(id, source, dir)
    }

    private fun register(id: String, source: String, dir: File): Pack {
        val old = packs.firstOrNull { it.id == id }
        val parsed = scan(dir).map { p -> p.copy(enabled = old?.plugins?.firstOrNull { it.name == p.name }?.enabled ?: p.enabled) }
        val pack = Pack(id, source, System.currentTimeMillis(), parsed)
        packs = packs.filter { it.id != id } + pack; save(); return pack
    }

    /** First line of the repo's LICENSE file, or "no licence file". */
    fun license(id: String): String = packDir(id).listFiles { f -> f.isFile && f.name.startsWith("LICENSE", true) }?.firstOrNull()
        ?.useLines { l -> l.map { it.trim() }.firstOrNull { it.isNotEmpty() } }?.take(60) ?: "no licence file"

    fun remove(id: String) { packDir(id).deleteRecursively(); packs = packs.filter { it.id != id }; save() }

    fun setEnabled(id: String, plugin: String, on: Boolean) {
        packs = packs.map { p -> if (p.id != id) p else p.copy(plugins = p.plugins.map { if (it.name == plugin) it.copy(enabled = on) else it }) }; save()
    }

    // ------------------------------------------------------------------ reading

    fun read(file: String): String = runCatching { File(root, file).readText() }.getOrDefault("")

    /** SKILL.md body (front matter removed) plus the list of supporting files the skill can open. */
    fun skillBody(s: Skill): String {
        val (_, body) = Frontmatter.parse(read(s.file))
        val extras = File(root, s.dir).walkTopDown().filter { it.isFile && it.name != "SKILL.md" }.take(60)
            .map { it.relativeTo(File(root, s.dir)).path }.toList()
        val text = body.replace("\${CLAUDE_PLUGIN_ROOT}", "plugin:${s.plugin}").replace("\${CLAUDE_SKILL_DIR}", "skill:${s.name}")
        return "# Skill: ${s.name} (from ${s.plugin})\n\n$text" +
            if (extras.isEmpty()) "" else "\n\n---\nFiles in this skill (open with read_skill_file): ${extras.joinToString(", ")}"
    }

    fun skillFile(s: Skill, path: String): String {
        val base = File(root, s.dir).canonicalFile
        val f = File(base, path.removePrefix("./")).canonicalFile
        if (!f.path.startsWith(base.path) || !f.isFile) return "No file $path in skill ${s.name}"
        return f.readText().take(60_000)
    }

    fun commandBody(c: Command, args: String): String {
        val (_, body) = Frontmatter.parse(read(c.file))
        val parts = args.trim().split(Regex("\\s+")).filter { it.isNotEmpty() }
        var out = body.replace("\$ARGUMENTS", args.trim())
        for (i in 9 downTo 1) out = out.replace("\$$i", parts.getOrElse(i - 1) { "" })
        return out.replace("\${CLAUDE_PLUGIN_ROOT}", "plugin:${c.plugin}")
    }

    fun agentPrompt(a: SubAgent): String = Frontmatter.parse(read(a.file)).second

    // ------------------------------------------------------------------ search

    fun findSkill(name: String): Skill? = skills().let { all ->
        val n = name.trim().removePrefix("/").lowercase()
        all.firstOrNull { it.name.lowercase() == n } ?: all.firstOrNull { "${it.plugin}:${it.name}".lowercase() == n }
            ?: all.firstOrNull { it.name.lowercase() == n.substringAfter(':') }
    }

    fun findAgent(name: String): SubAgent? = agents().let { all ->
        val n = name.trim().lowercase()
        all.firstOrNull { it.name.lowercase() == n } ?: all.firstOrNull { "${it.plugin}:${it.name}".lowercase() == n } ?: all.firstOrNull { it.name.lowercase() == n.substringAfter(':') }
    }

    fun findCommand(name: String): Command? = commands().let { all ->
        val n = name.trim().removePrefix("/").lowercase()
        all.firstOrNull { it.name.lowercase() == n } ?: all.firstOrNull { "${it.plugin}:${it.name}".lowercase() == n }
    }

    /** Ranked skills/agents for a query: name hits weigh most, then description words. */
    fun search(query: String, k: Int = 12): List<Pair<String, String>> {
        val terms = Research.terms(query); if (terms.isEmpty()) return emptyList()
        fun score(name: String, desc: String): Double {
            val n = name.lowercase().replace('-', ' '); val d = desc.lowercase()
            return terms.sumOf { t -> (if (t in n) 3.0 else 0.0) + (if (d.contains(t)) 1.0 else 0.0) }
        }
        val items = skills().map { Triple("skill", it.name, it.description) } + agents().map { Triple("agent", it.name, it.description) }
        return items.map { it to score(it.second, it.third) }.filter { it.second > 0 }.sortedByDescending { it.second }.take(k)
            .map { (it, _) -> "${it.first} ${it.second}" to it.third.take(220) }
    }

    // ------------------------------------------------------------------ parsing

    fun scan(dir: File): List<PluginInfo> {
        val mk = File(dir, ".claude-plugin/marketplace.json")
        val pj = File(dir, ".claude-plugin/plugin.json")
        val rootName = { dir.name.substringAfter('_') }
        if (mk.isFile) {
            val m = runCatching { JSONObject(mk.readText()) }.getOrNull()
            val list = m?.optJSONArray("plugins")
            if (list != null && list.length() > 0) {
                val out = mutableListOf<PluginInfo>()
                for (i in 0 until list.length()) {
                    val p = list.getJSONObject(i)
                    val name = p.optString("name").ifBlank { "plugin-$i" }
                    val src = p.opt("source")
                    if (src !is String) {   // plugins hosted in another repo
                        out += PluginInfo(name, p.optString("description"), false, emptyList(), emptyList(), emptyList(), emptyList(),
                            listOf("hosted elsewhere: ${(src as? JSONObject)?.let { it.optString("repo").ifBlank { it.optString("url") } } ?: "?"} (install that repo directly)"))
                        continue
                    }
                    val pdir = File(dir, src.removePrefix("./")).canonicalFile
                    if (!pdir.path.startsWith(dir.canonicalPath)) continue
                    // skill paths are relative to the plugin's source folder (fall back to the repo root)
                    val only = p.optJSONArray("skills")?.let { a -> (0 until a.length()).map { k ->
                        val rel = a.getString(k).removePrefix("./")
                        File(pdir, rel).canonicalFile.takeIf { it.isDirectory } ?: File(dir, rel).canonicalFile
                    }.filter { it.path.startsWith(dir.canonicalPath) } }
                    out += scanPlugin(dir, pdir, name, p.optString("description"), only, enabledDefault = list.length() <= 12)
                }
                return out
            }
        }
        if (pj.isFile) {
            val p = runCatching { JSONObject(pj.readText()) }.getOrDefault(JSONObject())
            return listOf(scanPlugin(dir, dir, p.optString("name").ifBlank { rootName() }, p.optString("description"), null, true))
        }
        return listOf(scanPlugin(dir, dir, rootName(), "", null, true))
    }

    private fun scanPlugin(packRoot: File, pdir: File, name: String, desc: String, onlySkills: List<File>?, enabledDefault: Boolean): PluginInfo {
        fun rel(f: File) = f.canonicalFile.relativeTo(root.canonicalFile).path.replace(File.separatorChar, '/')
        val files = pdir.walkTopDown().onEnter { it.name != ".git" && it.name != "node_modules" }.filter { it.isFile }.toList()
        val skillFiles = (onlySkills?.map { File(it, "SKILL.md") }?.filter { it.isFile } ?: files.filter { it.name == "SKILL.md" })
        val skills = skillFiles.mapNotNull { f ->
            val (fm, body) = Frontmatter.parse(f.readText())
            val n = fm["name"].orEmpty().ifBlank { f.parentFile.name }
            if (body.isBlank() && fm.isEmpty()) null
            else Skill(name, n, fm["description"].orEmpty().ifBlank { body.lineSequence().firstOrNull { it.isNotBlank() && !it.startsWith("#") }.orEmpty() }.take(600), rel(f.parentFile), rel(f))
        }.distinctBy { it.name }
        val commands = files.filter { it.extension == "md" && it.parentFile.name == "commands" }.map { f ->
            val (fm, body) = Frontmatter.parse(f.readText())
            Command(name, f.nameWithoutExtension, fm["description"].orEmpty().ifBlank { body.lineSequence().firstOrNull { it.isNotBlank() }.orEmpty().trimStart('#', ' ') }.take(300),
                fm["argument-hint"].orEmpty(), rel(f))
        }.distinctBy { it.name }
        val agents = files.filter { it.extension == "md" && it.parentFile.name == "agents" && !it.name.equals("README.md", true) }.mapNotNull { f ->
            val (fm, body) = Frontmatter.parse(f.readText())
            if (body.isBlank()) null else SubAgent(name, fm["name"].orEmpty().ifBlank { f.nameWithoutExtension }, fm["description"].orEmpty().take(500), fm["model"].orEmpty(), rel(f))
        }.distinctBy { it.name }
        val unsupported = mutableListOf<String>()
        val mcp = files.filter { it.name == ".mcp.json" }.flatMap { f ->
            val j = runCatching { JSONObject(f.readText()) }.getOrNull() ?: return@flatMap emptyList()
            val servers = j.optJSONObject("mcpServers") ?: j
            servers.keys().asSequence().mapNotNull { k ->
                val s = servers.optJSONObject(k) ?: return@mapNotNull null
                val url = s.optString("url")
                val type = s.optString("type", if (url.isNotBlank()) "http" else "stdio")
                when {
                    url.startsWith("https://") && type != "sse" && !url.contains("example.com") ->
                        McpServer(name, k, url, s.optJSONObject("headers")?.let { h -> h.keys().asSequence().associateWith { h.getString(it) } }.orEmpty())
                    else -> { unsupported += "MCP $k (${if (s.has("command")) "local program" else type}: needs a computer)"; null }
                }
            }.toList()
        }
        val hooks = files.count { it.name == "hooks.json" || it.parentFile.name == "hooks" }
        if (hooks > 0) unsupported += "hooks (shell commands; phones can't run them)"
        val scripts = files.count { it.extension in setOf("py", "sh", "bash", "ps1", "rb") }
        if (scripts > 0) unsupported += "$scripts scripts (.py/.sh) can be read but not run"
        return PluginInfo(name, desc, enabledDefault, skills, commands, agents, mcp, unsupported)
    }

    // ------------------------------------------------------------------ persistence

    private fun save() {
        val arr = JSONArray(packs.map { p ->
            JSONObject().put("id", p.id).put("source", p.source).put("at", p.installedAt).put("plugins", JSONArray(p.plugins.map { pl ->
                JSONObject().put("name", pl.name).put("description", pl.description).put("enabled", pl.enabled)
                    .put("skills", JSONArray(pl.skills.map { JSONObject().put("n", it.name).put("d", it.description).put("dir", it.dir).put("f", it.file) }))
                    .put("commands", JSONArray(pl.commands.map { JSONObject().put("n", it.name).put("d", it.description).put("h", it.argHint).put("f", it.file) }))
                    .put("agents", JSONArray(pl.agents.map { JSONObject().put("n", it.name).put("d", it.description).put("m", it.model).put("f", it.file) }))
                    .put("mcp", JSONArray(pl.mcp.map { JSONObject().put("n", it.name).put("u", it.url).put("h", JSONObject(it.headers)) }))
                    .put("unsupported", JSONArray(pl.unsupported))
            }))
        })
        runCatching { indexFile.writeText(arr.toString()) }
    }

    private fun load(): List<Pack> = runCatching {
        val arr = JSONArray(indexFile.readText())
        (0 until arr.length()).map { i ->
            val p = arr.getJSONObject(i)
            fun <T> list(o: JSONObject, k: String, f: (JSONObject) -> T) = o.optJSONArray(k)?.let { a -> (0 until a.length()).map { f(a.getJSONObject(it)) } }.orEmpty()
            Pack(p.getString("id"), p.optString("source"), p.optLong("at"), list(p, "plugins") { pl ->
                val n = pl.getString("name")
                PluginInfo(n, pl.optString("description"), pl.optBoolean("enabled", true),
                    list(pl, "skills") { Skill(n, it.getString("n"), it.optString("d"), it.getString("dir"), it.getString("f")) },
                    list(pl, "commands") { Command(n, it.getString("n"), it.optString("d"), it.optString("h"), it.getString("f")) },
                    list(pl, "agents") { SubAgent(n, it.getString("n"), it.optString("d"), it.optString("m"), it.getString("f")) },
                    list(pl, "mcp") { m -> McpServer(n, m.getString("n"), m.getString("u"), m.optJSONObject("h")?.let { h -> h.keys().asSequence().associateWith { h.getString(it) } }.orEmpty()) },
                    pl.optJSONArray("unsupported")?.let { a -> (0 until a.length()).map { a.getString(it) } }.orEmpty())
            })
        }
    }.getOrDefault(emptyList())

    companion object {
        const val MAX_FILE = 400_000
        private val TEXT_EXT = setOf("md", "json", "txt", "yaml", "yml", "py", "js", "mjs", "ts", "sh", "html", "css", "csv", "xml", "toml")

        /** Keep only what plugins are made of: manifests, skills, commands, agents, MCP config, licences. */
        fun wanted(path: String): Boolean {
            if (path.isEmpty() || path.contains("/.git/") || path.contains("node_modules/")) return false
            val name = path.substringAfterLast('/'); val ext = name.substringAfterLast('.', "").lowercase()
            if (name.startsWith("LICENSE", true) || name.equals("README.md", true) && !path.contains('/')) return true
            if (name == ".mcp.json" || path.contains(".claude-plugin/")) return true
            if (ext !in TEXT_EXT) return false
            return path.contains("skills/") || path.contains("commands/") || path.contains("agents/") || name == "SKILL.md" ||
                path.contains("hooks/") || name.equals("CLAUDE.md", true)
        }

        /** "owner/repo" from a GitHub URL or shorthand, or null. */
        fun repoId(s: String): String? {
            val t = s.trim().removeSuffix("/").removeSuffix(".git")
            val m = Regex("""(?:https?://)?(?:www\.)?github\.com/([A-Za-z0-9_.-]+)/([A-Za-z0-9_.-]+)""").find(t)
                ?: Regex("""^([A-Za-z0-9_.-]+)/([A-Za-z0-9_.-]+)$""").find(t) ?: return null
            return "${m.groupValues[1]}/${m.groupValues[2]}"
        }

        /**
         * Top open-source plugins and skill packs, December 2026 (GitHub stars and licences checked on 2026-12-03).
         * Installed on demand from GitHub; nothing is bundled.
         */
        val CATALOG = listOf(
            CatalogEntry("obra/superpowers", "Superpowers", "The most-starred skills framework: brainstorming, writing and executing plans, systematic debugging, TDD, parallel agents, code review.", "332k", "MIT"),
            CatalogEntry("affaan-m/ECC", "Everything Claude Code (ECC)", "Huge harness: 1,000+ skills, 450 commands, 300 agents for research, coding, writing, security, memory.", "316k", "MIT", "large"),
            CatalogEntry("multica-ai/andrej-karpathy-skills", "Karpathy guidelines", "One skill of hard-won rules (from Andrej Karpathy) that make the agent think before acting and avoid sloppy work.", "238k", "no licence file"),
            CatalogEntry("anthropics/skills", "Anthropic's official skills", "Anthropic's reference skills: documents, design, web artifacts, skill creator, and more.", "204k", "per-skill licences"),
            CatalogEntry("Nutlope/hallmark", "Hallmark", "Anti-AI-slop design skill: makes anything visual look crafted, not generated.", "66k", "MIT"),
            CatalogEntry("coreyhaines31/marketingskills", "Marketing skills", "53 skills: copywriting, CRO, SEO, analytics, launches, growth.", "64k", "MIT"),
            CatalogEntry("K-Dense-AI/scientific-agent-skills", "Scientific agent skills", "177 science skills: biology, chemistry, physics, data analysis, literature review.", "59k", "MIT", "very large download"),
            CatalogEntry("Imbad0202/academic-research-skills", "Academic research", "Research → write → review → revise pipeline with 47 specialist agents.", "59k", "custom"),
            CatalogEntry("wshobson/agents", "wshobson agents marketplace", "93 plugins: 199 specialist subagents, 185 skills, 103 commands across engineering, business, data, ops.", "43k", "MIT"),
            CatalogEntry("alirezarezvani/claude-skills", "Claude Skills 500+", "500+ skills and 140 agents: C-level advisors, marketing, product, engineering, compliance.", "31k", "MIT", "large"),
            CatalogEntry("OthmanAdi/planning-with-files", "Planning with files", "Persistent markdown plans, findings and progress that survive long tasks.", "28k", "MIT"),
            CatalogEntry("EveryInc/compound-engineering-plugin", "Compound Engineering", "Every's plan → work → review → compound loop, 46 skills and 42 agents.", "26k", "MIT"),
        )

        /** Free remote MCP servers that need no key (handshake verified 2026-12-03). */
        val BUILTIN_MCP = listOf(
            McpServer("built-in", "context7", "https://mcp.context7.com/mcp"),
            McpServer("built-in", "deepwiki", "https://mcp.deepwiki.com/mcp"),
        )
    }
}

private fun InputStream.readNBytesCompat(n: Int): ByteArray {
    val out = java.io.ByteArrayOutputStream(); val buf = ByteArray(16 * 1024); var total = 0
    while (total < n) { val r = read(buf, 0, minOf(buf.size, n - total)); if (r < 0) break; out.write(buf, 0, r); total += r }
    // drain the rest of an oversized entry so the next entry can be read
    if (total >= n) while (read(buf) >= 0) { total++ }
    return out.toByteArray()
}
