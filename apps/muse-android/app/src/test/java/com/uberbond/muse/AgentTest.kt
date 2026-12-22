package com.uberbond.muse

import kotlinx.coroutines.runBlocking
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import java.io.File
import java.nio.file.Files
import java.time.LocalDate
import java.util.Collections

class AgentTest {
    private fun res(name: String) = javaClass.classLoader!!.getResource(name)!!.readText()

    /** Fake HTTP: GETs come from a map (prefix match), POSTs to /chat/completions go to [chat]. */
    class FakeHttp(val pages: Map<String, String>, val chat: (JSONObject) -> JSONObject = { error("no chat") }) : Http {
        val gets: MutableList<String> = Collections.synchronizedList(mutableListOf())
        val posts: MutableList<JSONObject> = Collections.synchronizedList(mutableListOf())
        override fun get(url: String, headers: Map<String, String>, maxBytes: Int, timeoutMs: Int): Pair<Int, String>? {
            gets += url
            return pages.entries.firstOrNull { url.startsWith(it.key) }?.let { 200 to it.value } ?: (404 to "")
        }
        override fun post(url: String, headers: Map<String, String>, body: String, timeoutMs: Int): Pair<Int, String>? {
            val b = JSONObject(body); posts += b
            return 200 to chat(b).toString()
        }

        /** Streams the same reply the way Venice does: content in small pieces, tool calls in fragments, cost at the end. */
        override fun postStream(url: String, headers: Map<String, String>, body: String, onLine: (String) -> Boolean): Pair<Int, String>? {
            val b = JSONObject(body); posts += b
            val r = chat(b)
            val msg = r.getJSONArray("choices").getJSONObject(0).getJSONObject("message")
            fun send(delta: JSONObject) = onLine("data: " + JSONObject().put("choices", JSONArray().put(JSONObject().put("index", 0).put("delta", delta))))
            val content = msg.optString("content").takeIf { it != "null" }.orEmpty()
            send(JSONObject().put("role", "assistant").put("content", ""))
            content.chunked(7).forEach { send(JSONObject().put("content", it)); onLine("") }
            msg.optJSONArray("tool_calls")?.let { arr ->
                for (i in 0 until arr.length()) {
                    val c = arr.getJSONObject(i); val f = c.getJSONObject("function"); val args = f.getString("arguments")
                    send(JSONObject().put("tool_calls", JSONArray().put(JSONObject().put("index", i).put("id", c.getString("id")).put("type", "function")
                        .put("function", JSONObject().put("name", f.getString("name")).put("arguments", "")))))
                    args.chunked(5).forEach { piece -> send(JSONObject().put("tool_calls", JSONArray().put(JSONObject().put("index", i).put("function", JSONObject().put("arguments", piece))))) }
                }
            }
            onLine("data: " + JSONObject().put("choices", JSONArray()).put("usage", r.optJSONObject("usage") ?: JSONObject()).put("cost", r.optJSONObject("cost") ?: JSONObject().put("usd", 0.0)))
            onLine("data: [DONE]")
            return 200 to ""
        }
    }

    private fun reply(content: String = "", calls: List<Pair<String, JSONObject>> = emptyList(), cost: Double = 0.001) = JSONObject()
        .put("choices", JSONArray().put(JSONObject().put("message", JSONObject().put("role", "assistant").put("content", content).apply {
            if (calls.isNotEmpty()) put("tool_calls", JSONArray(calls.mapIndexed { i, (n, a) ->
                JSONObject().put("id", "c$i-$n").put("type", "function").put("function", JSONObject().put("name", n).put("arguments", a.toString()))
            }))
        })))
        .put("usage", JSONObject().put("prompt_tokens", 100).put("completion_tokens", 20))
        .put("cost", JSONObject().put("usd", cost))

    private fun lastUser(b: JSONObject): String { val m = b.getJSONArray("messages"); return m.getJSONObject(m.length() - 1).optString("content") }
    private fun system(b: JSONObject) = b.getJSONArray("messages").getJSONObject(0).optString("content")
    private fun hasToolResult(b: JSONObject) = b.getJSONArray("messages").let { m -> (0 until m.length()).any { m.getJSONObject(it).optString("role") == "tool" } }

    // ------------------------------------------------------------ cloud client

    @Test fun clientBuildsVeniceRequestAndParsesRealCitations() {
        val http = FakeHttp(emptyMap()) { JSONObject(res("venice_search.json")) }
        val c = CloudClient("https://api.venice.ai/api/v1", "k", http)
        val budget = Budget(1.0)
        val r = c.chat("z-ai-glm-5-3-flash", listOf(ChatMsg("user", "q")), maxTokens = 1, webSearch = true, budget = budget)
        val sent = http.posts.single()
        assertEquals("on", sent.getJSONObject("venice_parameters").getString("enable_web_search"))
        assertFalse(sent.getJSONObject("venice_parameters").getBoolean("include_venice_system_prompt"))
        assertEquals("low", sent.getString("reasoning_effort"))
        assertEquals(10, r.citations.size)
        assertTrue(r.citations.first().url.startsWith("https://"))
        assertEquals(0.0106468, budget.spent, 1e-9)
    }

    @Test fun clientParsesToolCallsAndStopsAtBudget() {
        val http = FakeHttp(emptyMap()) { reply("thinking", listOf("web_search" to JSONObject().put("query", "x")), cost = 0.6) }
        val c = CloudClient("https://api.venice.ai/api/v1", "k", http)
        val b = Budget(0.5)
        val r = c.chat("m", listOf(ChatMsg("user", "hi")), tools = listOf(Agent.SPECS["web_search"]!!), budget = b)
        assertEquals("web_search", r.toolCalls.single().name)
        assertEquals("x", JSONObject(r.toolCalls.single().arguments).getString("query"))
        assertTrue(b.exhausted)
        assertTrue(c.chat("m", listOf(ChatMsg("user", "again")), budget = b).error.startsWith("Budget cap"))
        assertEquals(1, http.posts.size)
        val prices = CloudClient.parseVenicePrices(res("venice_models.json"))
        assertEquals(0.33 to 1.32, prices["deepseek-v4-1-flash-1017-uncensored"])
    }

    @Test fun openRouterStyleRequest() {
        val http = FakeHttp(emptyMap()) { reply("ok") }
        CloudClient("https://openrouter.ai/api/v1", "k", http).chat("m", listOf(ChatMsg("user", "hi")))
        val b = http.posts.single()
        assertFalse(b.has("venice_parameters")); assertEquals("low", b.getJSONObject("reasoning").getString("effort"))
    }

    // ------------------------------------------------------------ research engine

    @Test fun parsersOnRealResponses() {
        val oa = Research.parseOpenAlex(res("openalex.json"))
        assertEquals(3, oa.size); assertTrue(oa.all { it.url.startsWith("https://") && it.title.isNotBlank() })
        assertTrue(oa.any { it.snippet.split(' ').size > 20 })   // abstract rebuilt from the inverted index
        val ax = Research.parseArxiv(res("arxiv.xml"))
        assertTrue(ax.isNotEmpty()); assertTrue(ax.all { it.url.contains("arxiv.org") && it.date.length == 10 })
        val gh = Research.parseGithub(res("github.json"))
        assertEquals(3, gh.size); assertTrue(gh.first().url.startsWith("https://github.com/"))
    }

    @Test fun robotsAndLinks() {
        val rules = Research.robotsDisallow("User-agent: Googlebot\nDisallow: /\n\nUser-agent: *\nDisallow: /private\nDisallow: /tmp/\n# c\nAllow: /x")
        assertEquals(listOf("/private", "/tmp/"), rules)
        assertFalse(Research.allowed("/private/a", rules)); assertTrue(Research.allowed("/public", rules))
        val links = Research.extractLinks("""<a href="/a#x">Heat island cooling</a> <a href='https://o.com/b'>B</a> <a href="mailto:x">m</a>""", "https://s.com/p/")
        assertEquals(listOf("https://s.com/a" to "Heat island cooling", "https://o.com/b" to "B"), links)
        assertTrue(Research.linkScore("https://s.com/cooling-roofs", "cool roofs study", Research.terms("cooling roofs")) > 1)
        assertTrue(Research.linkScore("https://s.com/a.pdf", "cooling", Research.terms("cooling")) < 0)
    }

    @Test fun focusedCrawlFollowsRelevantLinksAndObeysRobots() {
        val body = "x".repeat(10)
        val http = FakeHttp(mapOf(
            "https://s.com/robots.txt" to "User-agent: *\nDisallow: /secret",
            "https://s.com/start" to """<p>Start page about urban cooling with enough words to count as a paragraph here.</p>
                <a href="/cool-roofs">cool roofs and urban cooling</a> <a href="/secret/cooling">secret cooling</a>
                <a href="/cats">cats</a> <a href="https://other.com/cooling">offsite cooling</a>""",
            "https://s.com/cool-roofs" to "<p>Cool roofs reduce urban surface temperatures by several degrees in summer studies.$body</p>",
            "https://s.com/secret" to "<p>never read this secret page about cooling and roofs at all please.</p>",
            "https://s.com/cats" to "<p>Cats are not relevant to cooling but this paragraph is long enough.</p>",
        ))
        val pages = Research(http).crawl("https://s.com/start", "urban cooling roofs", maxPages = 5)
        val urls = pages.map { it.first }
        assertEquals("https://s.com/start", urls[0]); assertEquals("https://s.com/cool-roofs", urls[1])
        assertFalse(urls.any { "secret" in it || "other.com" in it || "cats" in it })
        assertFalse(http.gets.any { it.contains("/secret") })
    }

    // ------------------------------------------------------------ agent loop

    private fun agentFor(http: FakeHttp, events: MutableList<AgentEvent>, budget: Budget = Budget(1.0), notesDir: File = Files.createTempDirectory("notes").toFile()): Agent {
        val client = CloudClient("https://api.venice.ai/api/v1", "k", http)
        return Agent(client, Research(http, client, budget = budget), AgentRoles(), budget, FileNotes(notesDir),
            { synchronized(events) { events += it } }, today = LocalDate.of(2026, 12, 3))
    }

    @Test fun agentSearchesReadsAndAnswersWithCitations() = runBlocking {
        val http = FakeHttp(mapOf(
            "https://api.openalex.org/" to res("openalex.json"),
            "https://export.arxiv.org/" to "<feed></feed>",
            "https://doi.org/" to "<p>Mycelium packaging degrades in about 45 days in home compost according to this long study text.</p>",
        )) { b ->
            when {
                !hasToolResult(b) -> reply("Let me look.", listOf("web_search" to JSONObject().put("query", "mycelium packaging").put("kinds", JSONArray().put("papers"))))
                b.getJSONArray("messages").length() < 6 -> reply("", listOf("read_page" to JSONObject().put("url", "https://doi.org/10.1/x").put("focus", "degrades")))
                else -> reply("It degrades in ~45 days [1](https://doi.org/10.1/x).")
            }
        }
        val events = mutableListOf<AgentEvent>()
        val convo = agentFor(http, events).run(emptyList(), "How fast does mycelium packaging degrade?")
        val final = events.filterIsInstance<AgentEvent.Final>().single()
        assertTrue(final.text.contains("45 days"))
        assertEquals(listOf("web_search", "read_page"), events.filterIsInstance<AgentEvent.ToolDone>().map { it.name })
        assertTrue(events.filterIsInstance<AgentEvent.ToolDone>().first().detail.contains("OpenAlex"))
        assertTrue(convo.any { it.role == "tool" && it.content.contains("45 days") })
        assertTrue(system(http.posts.first()).contains("Today is 2026-12-03"))
        assertEquals("deepseek-v4-1-flash-1017-uncensored", http.posts.first().getString("model"))
        assertTrue(events.filterIsInstance<AgentEvent.Spend>().last().usd > 0.0)
    }

    @Test fun deepResearchRunsParallelWorkersAndSpecialistsAreRouted() = runBlocking {
        val http = FakeHttp(emptyMap()) { b ->
            val sys = system(b)
            when {
                sys.startsWith("You are a research worker") -> reply("Finding for ${lastUser(b).substringAfter("Your angle: ")} [1](https://x.com)")
                sys.startsWith("You are a world-class software engineer") -> reply("fun main() = println(42)")
                !hasToolResult(b) -> reply("", listOf(
                    "deep_research" to JSONObject().put("question", "Q").put("angles", JSONArray().put("history").put("economics").put("physics")),
                    "ask_specialist" to JSONObject().put("role", "coder").put("task", "print 42 in Kotlin")))
                else -> reply("Done.")
            }
        }
        val events = mutableListOf<AgentEvent>()
        val convo = agentFor(http, events).run(emptyList(), "Big question")
        val dr = convo.first { it.role == "tool" && it.content.contains("Angle 1") }.content
        listOf("history", "economics", "physics").forEach { assertTrue(dr.contains("Finding for $it")) }
        val spec = convo.first { it.role == "tool" && it.content.contains("println(42)") }.content
        assertTrue(spec.startsWith("[coder: claude-sonnet-5-5]"))
        assertTrue(http.posts.any { it.getString("model") == "claude-sonnet-5-5" && it.getString("reasoning_effort") == "medium" })
        assertEquals("Done.", events.filterIsInstance<AgentEvent.Final>().single().text)
    }

    @Test fun notesRoundTripAndBudgetStopsTheLoop() = runBlocking {
        val dir = Files.createTempDirectory("notes").toFile()
        val notes = FileNotes(dir)
        notes.save("Cairo cooling ideas", "wind catchers + cool roofs")
        assertTrue(notes.search("cooling").contains("wind catchers"))
        var calls = 0
        val http = FakeHttp(emptyMap()) { calls++; reply("", listOf("read_notes" to JSONObject().put("query", "x")), cost = 0.3) }
        val events = mutableListOf<AgentEvent>()
        agentFor(http, events, Budget(0.5), dir).run(emptyList(), "loop forever")
        assertTrue(calls <= 4)
        // the loop stops researching at the cap but still writes an answer from what it found
        assertTrue(events.any { it is AgentEvent.Final })
        assertTrue(http.posts.last().optJSONArray("tools") == null)
    }

    @Test fun freeWebSearchUsesDuckDuckGoAndMarginaliaNotVenice() {
        val http = FakeHttp(mapOf(
            "https://html.duckduckgo.com/html/" to res("ddg.html"),
            "https://api2.marginalia-search.com/" to """{"results":[{"title":"Indie Mars blog","url":"https://mars.example/t3","description":"notes"}]}""",
        )) { error("web search must not call the paid API") }
        val cloud = CloudClient("https://api.venice.ai/api/v1", "k", http)
        val r = Research(http, cloud, ResearchConfig(), Budget(1.0)).search("Tianwen-3 launch", listOf("web"))
        assertEquals(setOf("https://en.wikipedia.org/wiki/Tianwen-3", "https://spacenews.com/tianwen-3/", "https://mars.example/t3"), r.map { it.url }.toSet())
        assertTrue(r.first { "wikipedia" in it.url }.snippet.contains("2028"))
        assertTrue(http.posts.isEmpty())
        assertTrue(http.gets.any { it.contains("marginalia") })
    }

    @Test fun duckDuckGoBotCheckYieldsNothing() {
        assertTrue(Research.parseDdg("<div class=\"anomaly-modal\">Unfortunately, bots use DuckDuckGo too.</div>").isEmpty())
        assertEquals(2, Research.parseDdg(res("ddg.html")).size)   // ad link dropped
    }

    @Test fun paidWebSearchOnlyWhenSwitchedOn() {
        val http = FakeHttp(emptyMap()) { JSONObject(res("venice_search.json")) }
        val cloud = CloudClient("https://api.venice.ai/api/v1", "k", http)
        Research(http, cloud, ResearchConfig(paidWebSearch = true), Budget(1.0)).search("x", listOf("web"))
        assertEquals(1, http.posts.size)
    }

    @Test fun localIndexLearnsEveryPageReadAndSearchesOffline() {
        val f = File(Files.createTempDirectory("idx").toFile(), "i.jsonl")
        val body = "<title>Mycelium study</title><p>" + "Mycelium packaging degrades in about 45 days in home compost. ".repeat(8) + "</p>"
        val http = FakeHttp(mapOf("https://a.example/" to body, "https://b.example/" to "<p>" + "Unrelated cooking notes about bread and ovens. ".repeat(8) + "</p>"))
        val idx = LocalIndex(f)
        val r = Research(http, null, ResearchConfig(), null, idx)
        r.read("https://a.example/m", "mycelium"); r.read("https://b.example/c", "bread")
        val again = LocalIndex(f)   // survives restart
        assertEquals(2, again.size)
        val hits = Research(FakeHttp(emptyMap()), null, ResearchConfig(), null, again).search("mycelium compost", listOf("local"))
        assertEquals("https://a.example/m", hits.first().url)
        assertEquals("Mycelium study", hits.first().title)
    }

    @Test fun parsesARealVeniceStreamWithParallelToolCalls() {
        val raw = res("venice_stream.txt")
        val http = object : Http {
            override fun get(url: String, headers: Map<String, String>, maxBytes: Int, timeoutMs: Int): Pair<Int, String>? = null
            override fun post(url: String, headers: Map<String, String>, body: String, timeoutMs: Int) = 200 to raw
        }
        val pieces = mutableListOf<String>()
        val budget = Budget(1.0)
        val r = CloudClient("https://api.venice.ai/api/v1", "k", http).chat("deepseek-v4-1-flash-1017-uncensored", listOf(ChatMsg("user", "hi")),
            budget = budget, onDelta = { pieces += it })
        assertEquals("", r.error)
        assertEquals(r.content, pieces.joinToString(""))
        assertTrue(r.content.startsWith("Hi there"))
        assertEquals(2, r.toolCalls.size)
        r.toolCalls.forEach { assertEquals("web_search", it.name); assertTrue(JSONObject(it.arguments).getString("query").isNotBlank()) }
        assertEquals(setOf("mars", "venus"), r.toolCalls.map { JSONObject(it.arguments).getString("query").lowercase() }.toSet())
        assertEquals(0.00018579, r.costUsd, 1e-9); assertEquals(0.00018579, budget.spent, 1e-9)
        assertEquals(283, r.promptTokens)
    }

    @Test fun streamStopsWhenCancelled() {
        var n = 0
        val http = object : Http {
            override fun get(url: String, headers: Map<String, String>, maxBytes: Int, timeoutMs: Int): Pair<Int, String>? = null
            override fun post(url: String, headers: Map<String, String>, body: String, timeoutMs: Int) = 200 to res("venice_stream.txt")
        }
        val r = CloudClient("https://api.venice.ai/api/v1", "k", http).chat("m", listOf(ChatMsg("user", "hi")), onDelta = { n++ }, cancelled = { n >= 2 })
        assertEquals("Stopped", r.error); assertEquals(2, n)
    }

    @Test fun compactionTrimsOldToolOutputsOnly() {
        val big = "x".repeat(50_000)
        val convo = listOf(ChatMsg("user", "q")) + (1..10).flatMap { listOf(ChatMsg("assistant", "", listOf(ToolCall("$it", "read_page", "{}"))), ChatMsg("tool", big, toolCallId = "$it")) }
        val c = Agent.compact(convo, 240_000)
        assertTrue(c.sumOf { it.content.length } <= 240_000)
        assertEquals(big, c.last().content)                     // recent results stay whole
        assertTrue(c[2].content.contains("trimmed"))             // old ones shrink
        assertEquals(convo.size, c.size); assertEquals(convo.map { it.toolCallId }, c.map { it.toolCallId })
        val short = convo.take(3); assertSame(short, Agent.compact(short))   // short chats untouched
    }
}
