package com.uberbond.muse

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.time.LocalDate

/** Which pay-as-you-go model does which job. Defaults are Venice model ids (verified Dec 2026). */
data class AgentRoles(
    val brain: String = "deepseek-v4-1-flash-1017-uncensored",
    val coder: String = "claude-sonnet-5-5",
    val scientist: String = "kimi-k3-1-pro",
    val writer: String = "venice-uncensored-1-2",
    val critic: String = "qwen-3-8-flash",
    val swarm: List<String> = listOf("deepseek-v4-1-flash-1017-uncensored", "glm-5-3-flash-uncensored", "venice-uncensored-1-2", "kimi-k2-6"),
)

sealed interface AgentEvent {
    data class Say(val agent: String, val text: String) : AgentEvent
    /** A piece of the brain's reply as it streams in. */
    data class Delta(val agent: String, val text: String) : AgentEvent
    /** The brain starts a new reply (stream deltas that follow belong to it). */
    data class Thinking(val agent: String) : AgentEvent
    data class ToolStart(val agent: String, val id: String, val name: String, val summary: String) : AgentEvent
    data class ToolDone(val agent: String, val id: String, val name: String, val summary: String, val detail: String, val sources: List<WebResult>) : AgentEvent
    data class Spend(val usd: Double) : AgentEvent
    data class Final(val text: String) : AgentEvent
    data class Failed(val error: String) : AgentEvent
    /** The agent's task checklist changed (TodoWrite). */
    data class Todos(val items: List<Todo>) : AgentEvent
    /** Plan mode: the agent proposes this plan and waits for approval. */
    data class Plan(val text: String) : AgentEvent
    /** A picture the agent made (absolute file path). */
    data class Image(val path: String) : AgentEvent
}

data class Todo(val content: String, val status: String) {
    val done get() = status == "completed"
    val active get() = status == "in_progress"
}

interface Notes {
    fun save(title: String, text: String): String
    fun search(query: String): String
}

class FileNotes(private val dir: File) : Notes {
    override fun save(title: String, text: String): String {
        dir.mkdirs()
        val name = title.lowercase().replace(Regex("[^\\p{L}\\p{N}]+"), "-").trim('-').take(60).ifEmpty { "note" }
        File(dir, "$name.md").writeText("# $title\n\n$text\n")
        return "Saved note \"$title\"."
    }
    override fun search(query: String): String {
        val files = dir.listFiles { f -> f.extension == "md" }.orEmpty()
        if (files.isEmpty()) return "No notes yet."
        val t = Research.terms(query)
        val ranked = files.map { it to it.readText() }.sortedByDescending { (_, s) -> t.count { s.lowercase().contains(it) } }
        return ranked.take(3).joinToString("\n\n---\n\n") { (f, s) -> "${f.nameWithoutExtension}:\n${s.take(2500)}" } +
            "\n\nAll notes: " + files.joinToString(", ") { it.nameWithoutExtension }
    }
}

/**
 * A Claude-Code-style agent loop on pay-as-you-go models: the brain plans, calls tools (search,
 * read, crawl, parallel deep research, specialists, a creative swarm, notes), observes and repeats
 * until it can answer. Every call is metered against [budget].
 */
class Agent(
    private val client: CloudClient,
    private val research: Research,
    private val roles: AgentRoles,
    private val budget: Budget,
    private val notes: Notes,
    private val onEvent: (AgentEvent) -> Unit,
    private val cancelled: () -> Boolean = { false },
    private val maxSteps: Int = 24,
    private val name: String = "Muse",
    private val toolset: Set<String> = ALL_TOOLS,
    private val systemPrompt: String = SYSTEM,
    private val today: LocalDate = LocalDate.now(),
    private val workspace: Workspace? = null,
    private val runner: CodeRunner? = null,
    /** Turns an image file into a data: URL for vision models (Android downscales it). */
    private val imageLoader: (File) -> String? = ::rawImageDataUrl,
    /** Installed Claude Code plugins: skills, subagents, commands. */
    private val plugins: PluginStore? = null,
    /** Remote MCP servers (Context7, DeepWiki, your own). */
    private val mcp: McpHub? = null,
    /** MUSE.md: his standing instructions, loaded into every run like CLAUDE.md. */
    private val memory: String = "",
    private val depth: Int = 0,
    /** Shells the agent may use: "phone" (Android's sh) and/or "termux" (real Linux). Empty = no shell. */
    private val shells: Map<String, Shell> = emptyMap(),
    /** Phone actions, screen control and image generation (Android). */
    private val phone: Phone? = null,
    private val imageModel: String = "z-image-turbo",
    /** His own documents (Knowledge page). */
    private val knowledge: KnowledgeBase? = null,
    /** Roleplay character: no house writing style, no answer clean-up. */
    private val persona: Boolean = false,
) {
    companion object {
        /** Above this many characters of conversation, old tool outputs are shrunk (Claude-Code-style compaction). */
        const val COMPACT_CHARS = 240_000
        private const val KEEP_RECENT = 8

        /** Shrinks tool results older than the last [KEEP_RECENT] messages when the conversation is too long. */
        fun compact(convo: List<ChatMsg>, limit: Int = COMPACT_CHARS): List<ChatMsg> {
            var total = convo.sumOf { it.content.length }
            if (total <= limit) return convo
            return convo.mapIndexed { i, m ->
                if (total > limit && i < convo.size - KEEP_RECENT && m.role == "tool" && m.content.length > 600) {
                    total -= m.content.length - 600
                    m.copy(content = m.content.take(500) + "\n…[older tool output trimmed to save context; call the tool again if you need it]")
                } else m
            }
        }

        val ALL_TOOLS = setOf("web_search", "read_page", "crawl", "deep_research", "ask_specialist", "brainstorm", "save_note", "read_notes")
        val FILE_TOOLS = setOf("list_files", "read_file", "write_file", "edit_file", "search_files", "delete_file", "view_image", "run_code")
        /** Agent mode: everything. */
        val AGENT_TOOLS = ALL_TOOLS + FILE_TOOLS
        /** Chat mode: quick conversation that can still look things up and read your files. */
        val CHAT_TOOLS = setOf("web_search", "read_page", "list_files", "read_file", "search_files", "view_image", "skill", "find_skill")
        /** Claude Code extras. */
        val PLUGIN_TOOLS = setOf("skill", "find_skill", "read_skill_file")
        val CLAUDE_CODE_TOOLS = setOf("task", "todo_write")
        val PHONE_TOOLS = setOf("phone", "screen", "generate_image")
        val FULL_TOOLS = AGENT_TOOLS + PLUGIN_TOOLS + CLAUDE_CODE_TOOLS + "bash" + PHONE_TOOLS
        /** Plan mode: look, research and think, but change nothing; finish with exit_plan_mode. */
        val PLAN_TOOLS = setOf("web_search", "read_page", "crawl", "deep_research", "ask_specialist", "read_notes", "list_files", "read_file",
            "search_files", "view_image", "task", "todo_write", "exit_plan_mode") + PLUGIN_TOOLS
        private val SUBAGENT_EXCLUDE = setOf("task", "todo_write", "exit_plan_mode")

        const val PLAN_PROMPT = """
PLAN MODE is on: do not change anything (no writing, editing or deleting files, no saving notes). Investigate with read-only tools, then call exit_plan_mode with a concrete, numbered plan in markdown. He approves it before anything is executed."""

        const val SUBAGENT = """You are a subagent working for Muse, the main agent. Complete the delegated task fully and autonomously with your tools.
The main agent only sees your final message, so make it a complete, self-contained report: what you found or did, file paths, citations [n](url), and anything unresolved."""

        const val GENERAL = """You are a general-purpose agent: research, read, analyze, write and build whatever the task needs, using your tools. Be thorough and concrete."""

        fun rawImageDataUrl(f: File): String? {
            val mime = when (f.extension.lowercase()) { "png" -> "image/png"; "webp" -> "image/webp"; "gif" -> "image/gif"; else -> "image/jpeg" }
            return "data:$mime;base64," + java.util.Base64.getEncoder().encodeToString(f.readBytes())
        }

        const val CHAT = """You are Muse, his private uncensored companion for conversation, ideas and quick answers.
Style: blunt, warm, direct, specific. No moralizing, no disclaimers, no filler; treat him as an adult. Answer in the language he writes in.
Keep it conversational and fast. Use web_search/read_page only when the answer needs current or specific facts, and cite as [n](url).
His uploaded files are in the workspace: read them with read_file (and view_image for pictures) when he refers to them."""
        val RESEARCH_TOOLS = setOf("web_search", "read_page", "crawl")
        const val TOOL_OUTPUT_CAP = 7000

        const val SYSTEM = """You are Muse: a private research and creativity agent working for one person, on his phone, with pay-as-you-go models.
Style: blunt, direct and specific. No moralizing, no disclaimers, no corporate filler; treat him as an adult. Answer in the language he writes in.
How you work:
- Your built-in knowledge is frozen and may be outdated or wrong. For anything factual, current or specific, research with tools before answering.
- Search broadly (several queries, several source kinds: web, papers, code, news, forums, wiki, local), then READ the best pages with read_page and crawl when a site is rich. Snippets are not evidence.
- For big or open questions call deep_research with 3 to 5 genuinely different angles; it runs parallel researchers.
- Cross-check important claims across independent sources. Say plainly when sources disagree or evidence is thin.
- Cite sources inline as [n](url).
- Route specialist work: code -> ask_specialist role "coder"; hard science or math -> "scientist"; polished prose -> "writer". Check what they return before using it.
- For new ideas use brainstorm (an evolutionary swarm of several uncensored models), then add your own sharpest take.
- Save anything worth keeping with save_note; use read_notes when he refers to earlier work.
- Files: his uploads and your own work live in a private workspace. Use list_files, read_file (paged with offset), search_files (regex), write_file, edit_file (exact text replacement; read first), delete_file, view_image (to see a picture).
- Build real deliverables there when asked: reports, code, data, CSVs, HTML pages. Prefer edit_file over rewriting whole files.
- run_code executes JavaScript offline in a sandbox (console.log output is returned; files are not accessible from code, so pass data in). Use it to calculate, transform data and test logic instead of guessing.
- Be efficient: stop calling tools once the answer is solid."""

        const val WORKER = """You are a research worker. Investigate the assigned angle thoroughly with your tools: several searches across source kinds, then read the most promising pages and crawl where useful.
Return dense findings: concrete facts, numbers, names, dates, disagreements, and what remains unknown. Cite every claim as [n](url). No filler."""

        private fun schema(vararg props: Pair<String, JSONObject>, required: List<String>) = JSONObject().put("type", "object")
            .put("properties", JSONObject().apply { props.forEach { (k, v) -> put(k, v) } }).put("required", JSONArray(required))
        private fun str(desc: String) = JSONObject().put("type", "string").put("description", desc)
        private fun int(desc: String) = JSONObject().put("type", "integer").put("description", desc)

        val SPECS = mapOf(
            "web_search" to ToolSpec("web_search", "Search several sources at once. kinds: web, papers (OpenAlex+arXiv), code (GitHub), news, forums (Hacker News), wiki, local (pages you already read, offline).",
                schema("query" to str("search query"), "kinds" to JSONObject().put("type", "array").put("items", JSONObject().put("type", "string")).put("description", "source kinds, default [web]"), required = listOf("query"))),
            "read_page" to ToolSpec("read_page", "Fetch a web page and return the passages most relevant to focus.",
                schema("url" to str("page url"), "focus" to str("what to look for"), required = listOf("url", "focus"))),
            "crawl" to ToolSpec("crawl", "Focused crawl: start at url and follow the most relevant links on the same site (robots.txt respected).",
                schema("url" to str("start url"), "focus" to str("what to look for"), "max_pages" to int("pages to read, 2-15"), required = listOf("url", "focus"))),
            "deep_research" to ToolSpec("deep_research", "Run parallel research workers, one per angle, each searching, reading and crawling on its own. Returns their cited findings.",
                schema("question" to str("the overall question"), "angles" to JSONObject().put("type", "array").put("items", JSONObject().put("type", "string")).put("description", "3-5 distinct angles"), required = listOf("question", "angles"))),
            "ask_specialist" to ToolSpec("ask_specialist", "Hand a self-contained task to a specialist model. role: coder, scientist, writer.",
                schema("role" to str("coder | scientist | writer"), "task" to str("complete, self-contained task with all needed context"), required = listOf("role", "task"))),
            "brainstorm" to ToolSpec("brainstorm", "Evolve highly original ideas with a swarm of different uncensored models that breed and judge each other, then check finalists against the web.",
                schema("topic" to str("what to generate ideas for, with any constraints"), "generations" to int("1-4, default 2"), required = listOf("topic"))),
            "save_note" to ToolSpec("save_note", "Save a note on the phone for later.", schema("title" to str("title"), "content" to str("markdown"), required = listOf("title", "content"))),
            "search_knowledge" to ToolSpec("search_knowledge", "Search HIS OWN documents (the files he added to Knowledge). Use it whenever the question could be answered from them, before the web. Returns the best-matching passages with file names; cite them.",
                schema("query" to str("keywords to look for; try synonyms if nothing matches"), required = listOf("query"))),
            "read_notes" to ToolSpec("read_notes", "Search saved notes.", schema("query" to str("what to look for"), required = listOf("query"))),
            "list_files" to ToolSpec("list_files", "List files in the workspace (or a sub-folder).", schema("path" to str("folder, default ."), required = emptyList())),
            "read_file" to ToolSpec("read_file", "Read any file as text with line numbers: code, text, CSV, JSON, PDF, Word, Excel, PowerPoint, EPUB…",
                schema("path" to str("file path in the workspace"), "offset" to int("first line, default 1"), "limit" to int("lines, default 400"), required = listOf("path"))),
            "write_file" to ToolSpec("write_file", "Create or overwrite a text file in the workspace.", schema("path" to str("file path"), "content" to str("full file content"), required = listOf("path", "content"))),
            "edit_file" to ToolSpec("edit_file", "Replace exact text in a file. old_text must match exactly once unless replace_all.",
                schema("path" to str("file path"), "old_text" to str("exact existing text"), "new_text" to str("replacement"),
                    "replace_all" to JSONObject().put("type", "boolean").put("description", "replace every occurrence"), required = listOf("path", "old_text", "new_text"))),
            "search_files" to ToolSpec("search_files", "Regex search across workspace files (grep). Returns path:line: text.",
                schema("pattern" to str("regular expression"), "path" to str("folder or file, default ."), required = listOf("pattern"))),
            "delete_file" to ToolSpec("delete_file", "Delete a file or folder in the workspace.", schema("path" to str("path"), required = listOf("path"))),
            "view_image" to ToolSpec("view_image", "Look at an image file from the workspace (it is shown to you right after).", schema("path" to str("image path"), required = listOf("path"))),
            "skill" to ToolSpec("skill", "Load an installed skill (a Claude Code plugin playbook) by name and follow its instructions.",
                schema("name" to str("skill name, e.g. brainstorming or plugin:skill"), "args" to str("optional: what you will use it for"), required = listOf("name"))),
            "find_skill" to ToolSpec("find_skill", "Search installed skills and subagents by topic.", schema("query" to str("what you need help with"), required = listOf("query"))),
            "read_skill_file" to ToolSpec("read_skill_file", "Read a supporting file that a skill refers to (templates, references, examples).",
                schema("skill" to str("skill name"), "path" to str("file path inside the skill folder"), required = listOf("skill", "path"))),
            "todo_write" to ToolSpec("todo_write", "Create and update your task checklist (shown to him live). Use it for any task with 3+ steps: send the FULL list each time; exactly one item in_progress while working; mark items completed as soon as they are done.",
                schema("todos" to JSONObject().put("type", "array").put("items", schema("content" to str("imperative task description"),
                    "status" to JSONObject().put("type", "string").put("enum", JSONArray(listOf("pending", "in_progress", "completed"))), required = listOf("content", "status"))), required = listOf("todos"))),
            "bash" to ToolSpec("bash", "Run a shell command on his phone and get exit code + output. Chain with && and pipes. 'termux' is real Linux (bash, pkg install, python, node, git, curl, ffmpeg); 'phone' is Android's sh (toybox: ls cp mv rm grep sed find tar sha256sum…).",
                schema("command" to str("shell command"), "env" to str("termux or phone (default: termux when available)"),
                    "cwd" to str("working folder (default: the workspace)"), "timeout_s" to int("seconds, default 120, max 600"), required = listOf("command"))),
            "phone" to ToolSpec("phone", "Do things on his phone. Actions: " + PhoneSpec.ACTIONS.joinToString("; ") + ". " + PhoneSpec.NOTE,
                schema("action" to str("one of the actions above"), "args" to JSONObject().put("type", "object").put("description", "arguments for the action, e.g. {\"name\":\"WhatsApp\"}"),
                    required = listOf("action"))),
            "screen" to ToolSpec("screen", "Control any app on screen like a person (Accessibility). read: the visible screen as numbered elements. tap {n} or tap {text}; long_press {n}; type {n?, text, enter?}; scroll {direction: down|up|left|right, n?}; back; home; recents; notifications; open_app {name}; wait {ms}. Always read before acting and after each action to confirm what happened. Ask him before purchases, payments, sending messages to new people or deleting accounts.",
                schema("action" to str("read | tap | long_press | type | scroll | back | home | recents | notifications | open_app | wait"),
                    "n" to int("element number from the last read"), "text" to str("text to tap or type"), "direction" to str("scroll direction"),
                    "name" to str("app name for open_app"), "enter" to JSONObject().put("type", "boolean").put("description", "press enter/search after typing"),
                    "ms" to int("milliseconds to wait"), required = listOf("action"))),
            "generate_image" to ToolSpec("generate_image", "Create an image from a text prompt (uncensored models). Saved to the workspace and shown to him. Write a rich, specific visual prompt in English.",
                schema("prompt" to str("detailed visual description"), "model" to str("optional image model id"), "width" to int("default 1024"), "height" to int("default 1024"),
                    required = listOf("prompt"))),
            "exit_plan_mode" to ToolSpec("exit_plan_mode", "Present your finished plan for approval (plan mode only). Nothing is executed until he approves.",
                schema("plan" to str("the plan, in markdown, numbered steps"), required = listOf("plan"))),
            "run_code" to ToolSpec("run_code", "Run JavaScript in an offline sandbox. Returns console output and the value of the last expression. 20 s limit.",
                schema("code" to str("JavaScript source"), required = listOf("code"))),
        )
    }

    private val planMode get() = "exit_plan_mode" in toolset
    @Volatile private var submittedPlan: String? = null

    private fun taskSpec(): ToolSpec? {
        val agents = plugins?.agents().orEmpty()
        val list = agents.take(60).joinToString("\n") { "- ${it.name}: ${it.description.take(110)}" }
        return ToolSpec("task", "Delegate a self-contained task to a subagent that runs with its own tools and context and returns a report. " +
            "Run several in parallel for independent work. agent: \"general-purpose\"" + if (agents.isEmpty()) "." else ", or one of:\n$list" +
            if (agents.size > 60) "\n(${agents.size - 60} more; find_skill lists them)" else "",
            schema("agent" to str("subagent name, default general-purpose"), "description" to str("3-5 word label"), "prompt" to str("complete task with all context the subagent needs"),
                required = listOf("prompt")))
    }

    private fun toolSpecs(): List<ToolSpec> {
        val hasSkills = plugins?.skills()?.isNotEmpty() == true
        val base = toolset.filter { (it !in PLUGIN_TOOLS || hasSkills) && (it !in FILE_TOOLS || workspace != null) && (it != "bash" || shells.isNotEmpty()) &&
            (it !in PHONE_TOOLS || (phone != null && (it != "screen" || phone.screenReady))) }.mapNotNull { if (it == "task") taskSpec() else SPECS[it] }
        val m = if (depth < 2 && mcp != null) mcp.specs() else emptyList()
        val kb = if (knowledge != null && !knowledge.isEmpty) listOfNotNull(SPECS["search_knowledge"]) else emptyList()
        return kb + base + m
    }

    /** CLAUDE.md-style context: memory file, skill index, plugin bootstrap skills. */
    private fun extraContext(): String = buildString {
        if (memory.isNotBlank()) append("\n\n# MUSE.md (his standing instructions; follow them)\n").append(memory.take(12_000))
        val skills = plugins?.skills().orEmpty()
        if (skills.isNotEmpty() && toolset.any { it in PLUGIN_TOOLS }) {
            append("\n\n# Skills (installed Claude Code plugins)\nBefore starting work, check whether a skill applies; if it does, call skill(name) FIRST and follow it exactly. ")
            append("Skill scripts (.py/.sh) cannot run on this phone: follow their instructions by hand, or port the logic to JavaScript with run_code.\n")
            skills.take(80).forEach { append("- ").append(it.name).append(": ").append(it.description.replace('\n', ' ').take(150)).append('\n') }
            if (skills.size > 80) append("(${skills.size - 80} more skills: use find_skill to search them)\n")
            // emulates SessionStart hooks that inject a plugin's bootstrap skill (e.g. superpowers' using-superpowers)
            if (depth == 0) skills.filter { it.name.startsWith("using-") }.take(2).forEach { append("\n").append(plugins!!.skillBody(it).take(8000)).append('\n') }
        }
        if (workspace?.fullAccess == true && "write_file" in toolset) append("""

# Full phone access (he turned it on: act autonomously, no need to ask permission)
- Workspace: ${workspace.root.path}. Relative paths go there; absolute paths reach the whole phone: ${Workspace.SHARED_ROOT}/Download, Documents, DCIM, Pictures, Music, Movies… (~/ = ${Workspace.SHARED_ROOT}).
- Deleting outside the workspace moves things to .trash (recoverable). Still never destroy his data unless he asked.""")
        if (shells.isNotEmpty() && "bash" in toolset) append("\n- Shells available for bash: ${shells.keys.joinToString()}." +
            (if ("termux" in shells) " Termux is real Linux: install what you need with `pkg install -y python nodejs git` etc., and run skill scripts (.py/.sh) by copying them into the workspace first." else "") +
            " Prefer bash for bulk file work, data processing and checking your own work.")
        if (phone != null && "phone" in toolset) append("\n- You can act on his phone: the phone tool (apps, alarms, timers, calendar, messages, clipboard, device info, flashlight, media)" +
            (if (phone.screenReady && "screen" in toolset) ", and the screen tool to operate any app like a person (read, tap, type, scroll). For multi-step app tasks use screen; confirm each step by reading the screen again." else ".") +
            " generate_image makes pictures.")
        if (planMode) append(PLAN_PROMPT)
    }

    private fun emit(e0: AgentEvent) { val e = if (e0 is AgentEvent.Final && !persona) AgentEvent.Final(Slop.clean(e0.text)) else e0; onEvent(e); if (e !is AgentEvent.Spend) onEvent(AgentEvent.Spend(budget.spent)) }

    /** Runs one user turn. Returns the full updated conversation (without the system message). */
    suspend fun run(history: List<ChatMsg>, user: String, images: List<String> = emptyList()): List<ChatMsg> = withContext(Dispatchers.IO) {
        if (depth == 0) mcp?.connectAll()
        val docs = knowledge?.takeIf { !it.isEmpty }?.docs()?.joinToString(", ") { it.name }?.let { "\n\nHis documents (search them with search_knowledge): $it" }.orEmpty()
        val sys = ChatMsg("system", if (persona) systemPrompt + docs else "$systemPrompt\n${Slop.STYLE}${extraContext()}$docs\nToday is $today.")
        val convo = (history + ChatMsg("user", user, images = images)).toMutableList()
        val tools = toolSpecs()
        // only the top-level brain streams to the screen; parallel researchers report through their tool rows
        val stream = name == "Muse"
        val delta: ((String) -> Unit)? = if (stream) { t -> onEvent(AgentEvent.Delta(name, t)) } else null
        suspend fun finish(reason: String): List<ChatMsg> {
            // budget=null: the closing synthesis may overshoot the cap slightly rather than waste the research
            if (stream) emit(AgentEvent.Thinking(name))
            val last = client.chat(roles.brain, listOf(sys) + compact(convo) + ChatMsg("user", "$reason Give your best complete answer now from what you found, with citations, and say what is still unverified."),
                maxTokens = 4000, reasoningEffort = "low", budget = null, onDelta = delta, cancelled = cancelled)
            budget.add(last.costUsd)
            if (last.error.isEmpty()) { convo += ChatMsg("assistant", last.content, raw = last.raw); emit(AgentEvent.Final(last.content)) } else emit(AgentEvent.Failed(last.error))
            return convo
        }
        for (step in 1..maxSteps) {
            if (cancelled()) { emit(AgentEvent.Failed("Stopped")); return@withContext convo }
            if (budget.spent >= budget.capUsd * 0.85) return@withContext finish("Research budget is used up.")
            if (stream) emit(AgentEvent.Thinking(name))
            val r = client.chat(roles.brain, listOf(sys) + compact(convo), tools, maxTokens = 6000, reasoningEffort = "low", budget = budget,
                onDelta = delta, cancelled = cancelled)
            if (r.error.startsWith("Budget cap")) return@withContext finish("Research budget is used up.")
            if (r.error == "Stopped") { emit(AgentEvent.Failed("Stopped")); return@withContext convo }
            if (r.error.isNotEmpty()) { emit(AgentEvent.Failed(r.error)); return@withContext convo }
            convo += ChatMsg("assistant", r.content, r.toolCalls, raw = r.raw)
            if (r.toolCalls.isEmpty()) { emit(AgentEvent.Final(r.content)); return@withContext convo }
            if (r.content.isNotBlank()) emit(AgentEvent.Say(name, r.content))
            val results = coroutineScope { r.toolCalls.map { c -> async { c to execute(c) } }.awaitAll() }
            results.forEach { (c, out) -> convo += ChatMsg("tool", out.take(TOOL_OUTPUT_CAP), toolCallId = c.id) }
            val seen = synchronized(pendingImages) { pendingImages.toList().also { pendingImages.clear() } }
            if (seen.isNotEmpty()) convo += ChatMsg("user", "[Images you asked to view: ${seen.joinToString { it.first }}]", images = seen.map { it.second })
            submittedPlan?.let { plan ->
                convo += ChatMsg("assistant", "Here is my plan:\n\n$plan")
                emit(AgentEvent.Plan(plan)); emit(AgentEvent.Final("Here is my plan:\n\n$plan")); return@withContext convo
            }
        }
        finish("Step limit reached.")
    }

    private val pendingImages = mutableListOf<Pair<String, String>>()

    private fun ws() = workspace ?: error("No workspace available")

    private fun args(c: ToolCall) = runCatching { JSONObject(c.arguments) }.getOrDefault(JSONObject())

    private suspend fun execute(c: ToolCall): String {
        val a = args(c)
        fun list(key: String) = a.optJSONArray(key)?.let { arr -> (0 until arr.length()).map { arr.optString(it) } }.orEmpty()
        val summary = when (c.name) {
            "web_search" -> "\"${a.optString("query")}\" in ${list("kinds").ifEmpty { listOf("web") }.joinToString(", ")}"
            "read_page", "crawl" -> a.optString("url")
            "deep_research" -> "${list("angles").size} researchers: ${a.optString("question").take(80)}"
            "ask_specialist" -> "${a.optString("role")}: ${a.optString("task").take(80)}"
            "brainstorm" -> a.optString("topic").take(100)
            "save_note" -> a.optString("title")
            "list_files", "read_file", "write_file", "edit_file", "delete_file", "view_image" -> a.optString("path").ifBlank { "." }
            "search_files" -> "/${a.optString("pattern")}/ in ${a.optString("path").ifBlank { "." }}"
            "run_code" -> a.optString("code").lineSequence().firstOrNull { it.isNotBlank() }.orEmpty().take(80)
            "skill" -> a.optString("name")
            "find_skill" -> a.optString("query")
            "read_skill_file" -> "${a.optString("skill")}/${a.optString("path")}"
            "task" -> "${a.optString("agent").ifBlank { "general-purpose" }}: ${a.optString("description").ifBlank { a.optString("prompt").take(70) }}"
            "todo_write" -> a.optJSONArray("todos")?.let { arr -> "${(0 until arr.length()).count { arr.optJSONObject(it)?.optString("status") == "completed" }}/${arr.length()} done" }.orEmpty()
            "exit_plan_mode" -> "Plan ready"
            "bash" -> a.optString("command").lineSequence().firstOrNull().orEmpty().take(90)
            "phone" -> (a.optString("action") + " " + (a.optJSONObject("args")?.let { o -> o.keys().asSequence().map { o.opt(it).toString() }.joinToString(" ") } ?: "")).trim().take(90)
            "screen" -> (a.optString("action") + " " + listOf(a.optString("n").takeIf { a.has("n") }, a.optString("text"), a.optString("name"), a.optString("direction")).filter { !it.isNullOrBlank() }.joinToString(" ")).trim().take(90)
            "generate_image" -> a.optString("prompt").take(90)
            else -> if (c.name.startsWith("mcp__")) c.name.substringAfterLast("__") + " " + (a.keys().asSequence().firstOrNull()?.let { a.opt(it).toString() }?.take(70) ?: "")
                else a.optString("query").take(80)
        }
        emit(AgentEvent.ToolStart(name, c.id, c.name, summary))
        var sources = emptyList<WebResult>()
        val out = runCatching {
            when (c.name) {
                "web_search" -> research.search(a.optString("query"), list("kinds")).also { sources = it }.let(Research::format)
                "read_page" -> research.read(a.optString("url"), a.optString("focus"), 5000).also { sources = listOf(WebResult(a.optString("url"), a.optString("url"), "", "", "page")) }
                "crawl" -> research.crawl(a.optString("url"), a.optString("focus"), a.optInt("max_pages", 6)).also { pages ->
                    sources = pages.map { WebResult(it.first, it.first, "", "", "crawl") }
                }.joinToString("\n\n") { (u, t) -> "## $u\n$t" }.ifEmpty { "Nothing readable (blocked by robots.txt or unreachable)." }
                "deep_research" -> deepResearch(a.optString("question"), list("angles"))
                "ask_specialist" -> specialist(a.optString("role"), a.optString("task"))
                "brainstorm" -> brainstorm(a.optString("topic"), a.optInt("generations", 2))
                "save_note" -> notes.save(a.optString("title"), a.optString("content"))
                "search_knowledge" -> knowledge?.let { it.format(it.search(a.optString("query"))) } ?: "No documents added."
                "read_notes" -> notes.search(a.optString("query"))
                "list_files" -> ws().list(a.optString("path").ifBlank { "." })
                "read_file" -> ws().read(a.optString("path"), a.optInt("offset", 1), a.optInt("limit", 400))
                "write_file" -> ws().write(a.optString("path"), a.optString("content"))
                "edit_file" -> ws().edit(a.optString("path"), a.optString("old_text"), a.optString("new_text"), a.optBoolean("replace_all"))
                "search_files" -> ws().search(a.optString("pattern"), a.optString("path").ifBlank { "." })
                "delete_file" -> ws().delete(a.optString("path"))
                "view_image" -> {
                    val f = ws().resolve(a.optString("path"))
                    if (!f.isFile) "No such file: ${a.optString("path")}"
                    else imageLoader(f)?.let { url -> synchronized(pendingImages) { pendingImages += ws().rel(f) to url }; "Showing ${ws().rel(f)} below." }
                        ?: "Could not decode image ${a.optString("path")}"
                }
                "run_code" -> runner?.run(a.optString("code"), 20_000) ?: "Code sandbox is not available."
                "skill" -> plugins?.findSkill(a.optString("name"))?.let { plugins.skillBody(it) }
                    ?: "No skill named ${a.optString("name")}. " + (plugins?.search(a.optString("name"), 5)?.joinToString("; ") { it.first }?.let { "Closest: $it" } ?: "")
                "find_skill" -> plugins?.search(a.optString("query"))?.joinToString("\n") { (n, d) -> "- $n: $d" }?.ifBlank { null } ?: "No matching skills."
                "read_skill_file" -> plugins?.findSkill(a.optString("skill"))?.let { plugins.skillFile(it, a.optString("path")) } ?: "No skill named ${a.optString("skill")}"
                "task" -> subagent(a.optString("agent"), a.optString("prompt"))
                "todo_write" -> {
                    val arr = a.optJSONArray("todos") ?: JSONArray()
                    val items = (0 until arr.length()).mapNotNull { arr.optJSONObject(it) }.map { Todo(it.optString("content"), it.optString("status", "pending")) }
                    onEvent(AgentEvent.Todos(items))
                    "Todo list updated (${items.count { it.done }}/${items.size} done). Keep working through it."
                }
                "bash" -> {
                    val env = a.optString("env").lowercase().ifBlank { if ("termux" in shells) "termux" else "phone" }
                    val sh = shells[env] ?: shells.values.firstOrNull()
                    if (sh == null) "No shell available." else {
                        val cwd = a.optString("cwd").takeIf { it.isNotBlank() }?.let { runCatching { ws().resolve(it) }.getOrNull() } ?: workspace?.root ?: File("/")
                        sh.run(a.optString("command"), cwd, a.optInt("timeout_s", 120).coerceIn(1, 600) * 1000L)
                    }
                }
                "phone" -> phone?.act(a.optString("action"), a.optJSONObject("args") ?: JSONObject()) ?: "Phone actions are not available."
                "screen" -> phone?.screen(a.optString("action"), a) ?: "Screen control is not available."
                "generate_image" -> {
                    val p = phone ?: error("Image generation is not available.")
                    val model = a.optString("model").ifBlank { imageModel }
                    val price = p.imagePrice(model)
                    if (budget.spent + price > budget.capUsd) "Not enough budget left for an image (about \$%.3f).".format(java.util.Locale.ROOT, price)
                    else {
                        val path = p.image(a.optString("prompt"), model, a.optInt("width", 1024).coerceIn(256, 2048), a.optInt("height", 1024).coerceIn(256, 2048))
                        if (path.startsWith("Error")) path else {
                            budget.add(price); onEvent(AgentEvent.Image(path))
                            "Saved and shown to him: ${workspace?.rel(java.io.File(path)) ?: path}"
                        }
                    }
                }
                "exit_plan_mode" -> { submittedPlan = a.optString("plan"); "Plan sent to him for approval. Stop now." }
                else -> if (mcp != null && c.name.startsWith("mcp__")) mcp.call(c.name, a).also {
                    if (it.isNotBlank()) sources = listOf(WebResult(c.name.removePrefix("mcp__").replace("__", " · "), "", "", "", "mcp"))
                } else "Unknown tool ${c.name}"
            }
        }.getOrElse { "Tool failed: ${it.message}" }
        emit(AgentEvent.ToolDone(name, c.id, c.name, summary, out.take(1500), sources))
        return out
    }

    private suspend fun subagent(agentName: String, prompt: String): String {
        if (depth >= 2) return "Subagents cannot start further subagents."
        val def = plugins?.findAgent(agentName).takeIf { agentName.isNotBlank() && agentName != "general-purpose" }
        if (agentName.isNotBlank() && agentName != "general-purpose" && def == null) return "No subagent named $agentName. Use general-purpose or one listed in the task tool."
        val label = "agent:" + (def?.name ?: "general")
        val sys = (def?.let { plugins!!.agentPrompt(it) } ?: GENERAL) + "\n\n" + SUBAGENT
        var answer = ""
        val sub = Agent(client, research, roles, budget, notes, { e ->
            when (e) {
                is AgentEvent.Final -> answer = e.text
                is AgentEvent.Delta, is AgentEvent.Thinking, is AgentEvent.Todos, is AgentEvent.Plan -> {}
                else -> onEvent(e)
            }
        }, cancelled, maxSteps = 16, name = label, toolset = (if (planMode) PLAN_TOOLS else FULL_TOOLS) - SUBAGENT_EXCLUDE,
            systemPrompt = sys, today = today, workspace = workspace, runner = runner, imageLoader = imageLoader, plugins = plugins, mcp = mcp,
            memory = memory, depth = depth + 1, shells = if (planMode) emptyMap() else shells, phone = if (planMode) null else phone, imageModel = imageModel)
        sub.run(emptyList(), prompt)
        return "[$label]\n" + answer.ifBlank { "(no result)" }
    }

    private suspend fun deepResearch(question: String, angles: List<String>): String = coroutineScope {
        val picked = angles.filter { it.isNotBlank() }.take(5).ifEmpty { listOf(question) }
        picked.mapIndexed { i, angle ->
            async {
                var answer = ""
                val worker = Agent(client, research, roles, budget, notes, { e ->
                    if (e is AgentEvent.Final) answer = e.text
                    if (e !is AgentEvent.Final && e !is AgentEvent.Spend) onEvent(e)
                    if (e is AgentEvent.Spend) onEvent(e)
                }, cancelled, maxSteps = 8, name = "Researcher ${i + 1}", toolset = RESEARCH_TOOLS, systemPrompt = WORKER, today = today)
                worker.run(emptyList(), "Overall question: $question\nYour angle: $angle")
                "### Angle ${i + 1}: $angle\n${answer.ifBlank { "(no findings)" }}"
            }
        }.awaitAll().joinToString("\n\n")
    }

    private fun specialist(role: String, task: String): String {
        val (model, sys, effort) = when (role.lowercase()) {
            "coder" -> Triple(roles.coder, "You are a world-class software engineer. Produce complete, correct, runnable code and explain key decisions briefly.", "medium")
            "scientist" -> Triple(roles.scientist, "You are a rigorous scientist. Reason step by step, show the math, separate established fact from speculation, and state uncertainty.", "medium")
            else -> Triple(roles.writer, "You are a brilliant, uncensored writer. Vivid, specific, no clichés, no moralizing.\n${Slop.STYLE}", null)
        }
        val r = client.chat(model, listOf(ChatMsg("system", sys), ChatMsg("user", task)), maxTokens = 8000, reasoningEffort = effort, budget = budget)
        return if (r.error.isNotEmpty()) "Specialist failed: ${r.error}" else "[$role: $model]\n${r.content}"
    }

    private suspend fun brainstorm(topic: String, generations: Int): String {
        var turn = 0
        fun toMsgs(ts: List<Turn>) = ts.map { ChatMsg(it.role, it.content) }
        val swarm: Llm = { ts, s, max ->
            val model = roles.swarm[(turn++) % roles.swarm.size]
            client.chat(model, toMsgs(ts), maxTokens = max * 3, temperature = s.temperature.coerceAtMost(1.2f).toDouble(), reasoningEffort = "low", budget = budget).content
        }
        val critic: Llm = { ts, _, max -> client.chat(roles.critic, toMsgs(ts), maxTokens = max * 3, temperature = 0.3, reasoningEffort = "low", budget = budget).content }
        val cfg = EvolveConfig(generations.coerceIn(1, 4), 8, 4)
        val r = Evolve.run(topic, Prompts.DEFAULT_PERSONA, Sampling.fromChaos(0.6f), cfg, swarm, judgeLlm = critic,
            cancelled = { cancelled() || budget.exhausted },
            priorArt = { q -> Research.format(research.search(q, listOf("web")).take(5)) },
            progress = { msg -> onEvent(AgentEvent.Say("Swarm", msg)) })
        return Evolve.report(topic, r, cfg)
    }
}
