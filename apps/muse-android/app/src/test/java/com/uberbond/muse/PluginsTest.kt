package com.uberbond.muse

import kotlinx.coroutines.runBlocking
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Assume.assumeTrue
import org.junit.Test
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.File
import java.nio.file.Files
import java.time.LocalDate
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream

class PluginsTest {
    private fun tmp() = Files.createTempDirectory("pl").toFile()
    private fun File.put(path: String, text: String) = File(this, path).apply { parentFile.mkdirs(); writeText(text) }

    private fun zip(vararg entries: Pair<String, ByteArray>) = ByteArrayOutputStream().also { bo ->
        ZipOutputStream(bo).use { z -> entries.forEach { (n, b) -> z.putNextEntry(ZipEntry(n)); z.write(b); z.closeEntry() } }
    }.toByteArray()

    /** A Claude Code plugin like superpowers / compound-engineering. */
    private fun pluginRepo() = tmp().apply {
        put(".claude-plugin/plugin.json", """{"name":"powers","description":"Skills that make agents better"}""")
        put("skills/brainstorming/SKILL.md", "---\nname: brainstorming\ndescription: >\n  Use before any creative work.\n  Explores intent first.\n---\n# Brainstorming\nAsk one question at a time.\nSee ./reference.md")
        put("skills/brainstorming/reference.md", "Deep reference text")
        put("skills/using-powers/SKILL.md", "---\nname: using-powers\ndescription: How to use the powers\n---\nALWAYS check skills before acting.")
        put("skills/tdd/SKILL.md", "---\nname: test-driven-development\ndescription: \"Write the failing test first\"\n---\nRed, green, refactor.")
        put("skills/tdd/run.py", "print('hi')")
        put("commands/review.md", "---\ndescription: Review code\nargument-hint: <file>\n---\nReview \$ARGUMENTS carefully. First file: \$1")
        put("agents/code-reviewer.md", "---\nname: code-reviewer\ndescription: Reviews code for bugs\nmodel: sonnet\n---\nYou are a meticulous code reviewer.")
        put(".mcp.json", """{"docs":{"type":"http","url":"https://docs.example.org/mcp"},"local":{"command":"npx","args":["x"]}}""")
        put("hooks/hooks.json", """{"hooks":{}}""")
    }

    @Test fun frontmatterHandlesFoldedAndQuotedValues() {
        val (fm, body) = Frontmatter.parse("---\nname: x\ndescription: >\n  line one\n  line two\nmodel: \"opus\"\n---\nBody here")
        assertEquals("line one line two", fm["description"]); assertEquals("opus", fm["model"]); assertEquals("Body here", body)
        assertEquals(emptyMap<String, String>() to "plain", Frontmatter.parse("plain"))
    }

    @Test fun scansAPluginLikeClaudeCode() {
        val store = PluginStore(tmp())
        val p = store.installDir("me/powers", "https://github.com/me/powers", pluginRepo())
        val pl = p.plugins.single()
        assertEquals("powers", pl.name)
        assertEquals(setOf("brainstorming", "using-powers", "test-driven-development"), pl.skills.map { it.name }.toSet())
        assertEquals("Use before any creative work. Explores intent first.", pl.skills.first { it.name == "brainstorming" }.description)
        assertEquals("review", pl.commands.single().name); assertEquals("<file>", pl.commands.single().argHint)
        assertEquals("code-reviewer", pl.agents.single().name)
        assertEquals("https://docs.example.org/mcp", pl.mcp.single().url)
        assertTrue(pl.unsupported.any { it.contains("local") }); assertTrue(pl.unsupported.any { it.startsWith("hooks") })
        assertTrue(pl.unsupported.any { it.contains("scripts") })
        // the body, supporting files and command expansion
        val sk = store.findSkill("brainstorming")!!
        assertTrue(store.skillBody(sk).contains("Ask one question at a time.") && store.skillBody(sk).contains("reference.md"))
        assertEquals("Deep reference text", store.skillFile(sk, "./reference.md"))
        assertTrue(store.skillFile(sk, "../../../index.json").startsWith("No file"))
        assertEquals("Review a.kt b.kt carefully. First file: a.kt", store.commandBody(store.findCommand("review")!!, "a.kt b.kt"))
        assertEquals("You are a meticulous code reviewer.", store.agentPrompt(store.findAgent("powers:code-reviewer")!!))
        assertEquals("skill test-driven-development", store.search("failing test")[0].first)
        // persisted and reloaded; toggling survives
        store.setEnabled("me/powers", "powers", false)
        val again = PluginStore(store.root)
        assertEquals(1, again.packs().size); assertTrue(again.skills().isEmpty())
        again.setEnabled("me/powers", "powers", true); assertEquals(3, PluginStore(store.root).skills().size)
    }

    @Test fun marketplaceWithSkillListsAndRemotePlugins() {
        val repo = tmp().apply {
            put(".claude-plugin/marketplace.json", """{"name":"m","plugins":[
                {"name":"docs","description":"Doc skills","source":"./","skills":["./skills/pdf","./skills/xlsx"]},
                {"name":"other","source":"./other"},
                {"name":"far","source":{"source":"github","repo":"x/far"}}]}""")
            put("skills/pdf/SKILL.md", "---\nname: pdf\ndescription: PDF work\n---\nUse pdf tools")
            put("skills/xlsx/SKILL.md", "---\nname: xlsx\ndescription: Sheets\n---\nUse sheets")
            put("skills/notlisted/SKILL.md", "---\nname: notlisted\ndescription: hidden\n---\nx")
            put("other/agents/helper.md", "---\nname: helper\ndescription: helps\n---\nYou help.")
        }
        val p = PluginStore(tmp()).installDir("a/m", "x", repo)
        assertEquals(listOf("docs", "other", "far"), p.plugins.map { it.name })
        assertEquals(listOf("pdf", "xlsx"), p.plugins[0].skills.map { it.name })
        assertEquals("helper", p.plugins[1].agents.single().name)
        assertTrue(p.plugins[2].unsupported.single().contains("x/far"))
    }

    @Test fun zipInstallKeepsOnlyPluginFilesAndBlocksZipSlip() {
        val store = PluginStore(tmp())
        val z = zip("repo-main/skills/a/SKILL.md" to "---\nname: a\ndescription: d\n---\nbody".toByteArray(),
            "repo-main/src/huge.bin" to ByteArray(1000), "repo-main/skills/a/../../../../evil.md" to "x".toByteArray(),
            "repo-main/skills/a/big.md" to ByteArray(PluginStore.MAX_FILE + 10) { 'a'.code.toByte() },
            "repo-main/README.md" to "readme".toByteArray(), "repo-main/LICENSE" to "MIT License\n\nCopyright".toByteArray())
        val p = store.installZip("o/repo", "x", ByteArrayInputStream(z))
        assertEquals("a", p.plugins.single().skills.single().name)
        val dir = store.packDir("o/repo")
        assertFalse(File(dir, "src/huge.bin").exists()); assertFalse(File(dir, "skills/a/big.md").exists())
        assertFalse(File(store.root.parentFile, "evil.md").exists())
        assertEquals("MIT License", store.license("o/repo"))
        assertThrows(IllegalArgumentException::class.java) { store.installZip("o/none", "x", ByteArrayInputStream(zip("r/src/a.c" to "x".toByteArray()))) }
    }

    @Test fun repoIds() {
        assertEquals("obra/superpowers", PluginStore.repoId("https://github.com/obra/superpowers"))
        assertEquals("obra/superpowers", PluginStore.repoId("github.com/obra/superpowers.git/"))
        assertEquals("a/b", PluginStore.repoId(" a/b "))
        assertNull(PluginStore.repoId("not a repo"))
    }

    // ------------------------------------------------------------ MCP

    @Test fun mcpRepliesAsJsonOrSse() {
        assertEquals("ok", Mcp.parseReply("""{"jsonrpc":"2.0","id":3,"result":{"v":"ok"}}""", 3)!!.getJSONObject("result").getString("v"))
        val sse = "event: message\ndata: {\"jsonrpc\":\"2.0\",\"method\":\"notifications/progress\"}\n\nevent: message\ndata: {\"jsonrpc\":\"2.0\",\"id\":2,\"result\":{\"v\":1}}\n\n"
        assertEquals(1, Mcp.parseReply(sse, 2)!!.getJSONObject("result").getInt("v"))
        assertEquals("mcp__context7__resolve-library-id", Mcp.exposedName("context7", "resolve-library-id"))
        assertEquals(listOf("gh" to "https://x.dev/mcp", "y" to "https://y.io/mcp"),
            Mcp.parseUserServers("gh https://x.dev/mcp\n# comment\nhttps://y.io/mcp\nnope").map { it.name to it.url })
    }

    /** A fake Streamable-HTTP MCP server: needs the session id after initialize, answers in SSE. */
    class FakeMcp : Http {
        val calls = mutableListOf<Pair<String, String?>>()
        override fun get(url: String, headers: Map<String, String>, maxBytes: Int, timeoutMs: Int) = null
        override fun post(url: String, headers: Map<String, String>, body: String, timeoutMs: Int) = null
        override fun postWithHeaders(url: String, headers: Map<String, String>, body: String, timeoutMs: Int): HttpReply {
            val req = JSONObject(body); val m = req.getString("method"); calls += m to headers["Mcp-Session-Id"]
            if (m != "initialize" && headers["Mcp-Session-Id"] != "s-1") return HttpReply(400, "missing session", emptyMap())
            if (!req.has("id")) return HttpReply(202, "", emptyMap())
            val result = when (m) {
                "initialize" -> JSONObject().put("protocolVersion", Mcp.PROTOCOL)
                "tools/list" -> JSONObject().put("tools", JSONArray().put(JSONObject().put("name", "query-docs").put("description", "Docs for a library")
                    .put("inputSchema", JSONObject().put("type", "object").put("properties", JSONObject().put("q", JSONObject().put("type", "string"))))))
                "tools/call" -> JSONObject().put("content", JSONArray().put(JSONObject().put("type", "text").put("text", "useEffect runs after render (q=${req.getJSONObject("params").getJSONObject("arguments").getString("q")})")))
                else -> JSONObject()
            }
            val msg = JSONObject().put("jsonrpc", "2.0").put("id", req.getInt("id")).put("result", result)
            return HttpReply(200, "event: message\ndata: $msg\n\n", if (m == "initialize") mapOf("mcp-session-id" to "s-1") else emptyMap())
        }
    }

    @Test fun mcpClientHandshakeListAndCall() {
        val http = FakeMcp()
        val hub = McpHub(http, listOf(McpServer("built-in", "context7", "https://mcp.example/mcp")))
        hub.connectAll()
        assertEquals(listOf("mcp__context7__query-docs"), hub.specs().map { it.name })
        assertEquals("useEffect runs after render (q=react)", hub.call("mcp__context7__query-docs", JSONObject().put("q", "react")))
        assertEquals(listOf("initialize", "notifications/initialized", "tools/list", "tools/call"), http.calls.map { it.first })
        assertEquals(null, http.calls[0].second); assertEquals("s-1", http.calls[3].second)
    }

    // ------------------------------------------------------------ the agent with plugins

    private fun reply(step: Int, vararg calls: Pair<String, JSONObject>) = JSONObject().put("choices", JSONArray().put(JSONObject().put("message",
        JSONObject().put("role", "assistant").put("content", "").put("tool_calls", JSONArray(calls.mapIndexed { i, (n, a) ->
            JSONObject().put("id", "c$step-$i").put("type", "function").put("function", JSONObject().put("name", n).put("arguments", a.toString())) })))))
    private fun final(t: String) = JSONObject().put("choices", JSONArray().put(JSONObject().put("message", JSONObject().put("role", "assistant").put("content", t))))

    @Test fun agentUsesSkillsSubagentsTodosAndMcp() = runBlocking {
        val store = PluginStore(tmp()).apply { installDir("me/powers", "x", pluginRepo()) }
        val posts = mutableListOf<JSONObject>()
        val http = object : Http by AgentTest.FakeHttp(emptyMap(), { b ->
            synchronized(posts) { posts += b }
            val sys = b.getJSONArray("messages").getJSONObject(0).getString("content")
            val n = b.getJSONArray("messages").length()
            if (sys.contains("meticulous code reviewer")) final("No bugs found in main.js.")   // the subagent
            else when (n) {
                2 -> reply(0, "todo_write" to JSONObject().put("todos", JSONArray().put(JSONObject().put("content", "Load skill").put("status", "in_progress"))
                        .put(JSONObject().put("content", "Review").put("status", "pending"))),
                    "skill" to JSONObject().put("name", "brainstorming"))
                5 -> reply(1, "task" to JSONObject().put("agent", "code-reviewer").put("description", "review").put("prompt", "Review main.js"),
                    "mcp__docs__query-docs" to JSONObject().put("q", "hooks"))
                else -> final("All done.")
            }
        }) {
            val mcp = FakeMcp()
            override fun postWithHeaders(url: String, headers: Map<String, String>, body: String, timeoutMs: Int) = mcp.postWithHeaders(url, headers, body, timeoutMs)
        }
        val events = mutableListOf<AgentEvent>()
        val client = CloudClient("https://api.venice.ai/api/v1", "k", http); val budget = Budget(1.0)
        val agent = Agent(client, Research(http, client, budget = budget), AgentRoles(), budget, FileNotes(tmp()), { synchronized(events) { events += it } },
            toolset = Agent.FULL_TOOLS, today = LocalDate.of(2026, 12, 3), workspace = Workspace(tmp()), plugins = store,
            mcp = McpHub(http, store.mcpServers()), memory = "Always answer in English.")
        agent.run(emptyList(), "Review my code")
        val first = posts.first()
        val sys = first.getJSONArray("messages").getJSONObject(0).getString("content")
        assertTrue(sys.contains("Always answer in English.") && sys.contains("- brainstorming: Use before any creative work"))
        assertTrue("bootstrap skill injected like a SessionStart hook", sys.contains("ALWAYS check skills before acting."))
        val toolNames = (0 until first.getJSONArray("tools").length()).map { first.getJSONArray("tools").getJSONObject(it).getJSONObject("function").getString("name") }
        assertTrue(toolNames.containsAll(listOf("skill", "find_skill", "task", "todo_write", "mcp__docs__query-docs")))
        assertTrue(first.getJSONArray("tools").toString().contains("code-reviewer: Reviews code for bugs"))
        assertEquals(listOf("Load skill", "Review"), events.filterIsInstance<AgentEvent.Todos>().single().items.map { it.content })
        val main = posts.filter { !it.getJSONArray("messages").getJSONObject(0).getString("content").contains("meticulous") }
        val afterTools = main[1].getJSONArray("messages").toString()
        assertTrue(afterTools.contains("Ask one question at a time."))
        val third = main[2].getJSONArray("messages").toString()
        assertTrue(third.contains("No bugs found in main.js.") && third.contains("useEffect runs after render (q=hooks)"))
        assertTrue(events.filterIsInstance<AgentEvent.ToolDone>().any { it.agent == "agent:code-reviewer" } ||
            events.filterIsInstance<AgentEvent.ToolDone>().any { it.name == "task" })
        assertEquals("All done.", events.filterIsInstance<AgentEvent.Final>().last().text)
    }

    @Test fun planModeIsReadOnlyAndStopsForApproval() = runBlocking {
        val posts = mutableListOf<JSONObject>()
        val http = AgentTest.FakeHttp(emptyMap()) { b ->
            posts += b
            if (posts.size == 1) reply(0, "exit_plan_mode" to JSONObject().put("plan", "1. Read files\n2. Write report")) else final("should not run")
        }
        val events = mutableListOf<AgentEvent>()
        val client = CloudClient("https://api.venice.ai/api/v1", "k", http); val budget = Budget(1.0)
        Agent(client, Research(http, client, budget = budget), AgentRoles(), budget, FileNotes(tmp()), { events += it },
            toolset = Agent.PLAN_TOOLS, workspace = Workspace(tmp())).run(emptyList(), "Make a report")
        assertEquals(1, posts.size)
        val names = posts[0].getJSONArray("tools").toString()
        assertFalse(names.contains("\"write_file\"") || names.contains("\"edit_file\"") || names.contains("\"delete_file\""))
        assertTrue(posts[0].getJSONArray("messages").getJSONObject(0).getString("content").contains("PLAN MODE"))
        assertEquals("1. Read files\n2. Write report", events.filterIsInstance<AgentEvent.Plan>().single().text)
    }

    // ------------------------------------------------------------ real December 2026 plugins (clones passed with -PmusePlugins=dir)

    @Test fun realPopularPluginsParse() {
        val root = System.getProperty("musePlugins").orEmpty()
        assumeTrue(root.isNotEmpty() && File(root).isDirectory)
        val store = PluginStore(tmp())
        val report = StringBuilder()
        File(root).listFiles { f -> f.isDirectory && f.name.contains('_') }!!.sortedBy { it.name }.forEach { d ->
            val t0 = System.nanoTime()
            val p = store.installDir(d.name.replaceFirst('_', '/'), "local", d)
            val ms = (System.nanoTime() - t0) / 1_000_000
            report.append("%-44s plugins %3d  skills %4d  commands %4d  agents %4d  mcp %d  %5d ms\n".format(java.util.Locale.ROOT, d.name, p.plugins.size, p.skillCount,
                p.plugins.sumOf { it.commands.size }, p.plugins.sumOf { it.agents.size }, p.plugins.sumOf { it.mcp.size }, ms))
            assertTrue("${d.name} yields something", p.skillCount + p.plugins.sumOf { it.commands.size + it.agents.size } > 0)
        }
        println(report)
        assertTrue(store.findSkill("xlsx") != null)                             // anthropics/skills
        assertTrue(store.packs().first { it.id == "wshobson/agents" }.plugins.size >= 80)
        File(root, "superpowers.zip").takeIf { it.isFile }?.let { z ->
            val p = store.installZip("obra/superpowers", "github", z.inputStream())
            assertTrue(p.skillCount >= 10); assertNotNull(store.findSkill("using-superpowers"))
            assertTrue(store.skillBody(store.findSkill("systematic-debugging")!!).length > 500)
        }
        File(store.root, "index.json").let { assertTrue(it.length() > 1000); assertEquals(store.packs().size, PluginStore(store.root).packs().size) }
    }

    /** Real servers: -PmuseMcp=true (free, no key). */
    @Test fun liveContext7AndDeepWiki() {
        assumeTrue(System.getProperty("museMcp") == "true")
        val hub = McpHub(RealHttp, PluginStore.BUILTIN_MCP)
        hub.connectAll()
        println(hub.status()); hub.tools().forEach { println("  ${it.exposed}") }
        assertTrue(hub.tools().size >= 4)
        val ctx = hub.tools().first { it.server == "context7" && it.name.contains("resolve") }
        val out = hub.call(ctx.exposed, JSONObject().put("libraryName", "react").put("query", "useEffect cleanup"))
        println(out.take(600)); assertTrue(out.contains("react", ignoreCase = true))
        val dw = hub.tools().first { it.server == "deepwiki" && it.name.contains("ask") }
        val ans = hub.call(dw.exposed, JSONObject().put("repoName", "obra/superpowers").put("question", "What is the using-superpowers skill for? One sentence."))
        println(ans.take(600)); assertFalse(ans.startsWith("MCP call failed"))
    }

    /** Real DeepSeek on Venice with superpowers + MCP: -PmuseVenice=true -PmuseVeniceCap=0.03 -PmusePlugins=dir -PmuseMcp=true */
    @Test fun liveAgentWithPluginsAndMcp() = runBlocking {
        assumeTrue(System.getProperty("museVenice") == "true" && System.getProperty("museMcp") == "true")
        val zip = File(System.getProperty("musePlugins").orEmpty(), "superpowers.zip"); assumeTrue(zip.isFile)
        val store = PluginStore(tmp()).apply { installZip("obra/superpowers", "github", zip.inputStream()) }
        val budget = Budget(System.getProperty("museVeniceCap").toDouble())
        val client = CloudClient("https://api.venice.ai/api/v1", "proxy-injected")
        val agent = Agent(client, Research(RealHttp, client, budget = budget), AgentRoles(), budget, FileNotes(tmp()), { e ->
            when (e) {
                is AgentEvent.ToolStart -> println("-> ${e.agent} ${e.name}: ${e.summary}")
                is AgentEvent.Todos -> println("todos: " + e.items.joinToString { "${it.status}:${it.content}" })
                is AgentEvent.Final -> println("=== FINAL ===\n" + e.text)
                is AgentEvent.Failed -> println("FAILED " + e.error)
                else -> {}
            }
        }, toolset = Agent.FULL_TOOLS, workspace = Workspace(tmp()), plugins = store, mcp = McpHub(RealHttp, PluginStore.BUILTIN_MCP), maxSteps = 8)
        agent.run(emptyList(), "Using the Context7 docs tools, tell me in 3 short lines how to clean up a subscription in React useEffect.")
        println("SPENT %.5f".format(java.util.Locale.ROOT, budget.spent))
    }
}
