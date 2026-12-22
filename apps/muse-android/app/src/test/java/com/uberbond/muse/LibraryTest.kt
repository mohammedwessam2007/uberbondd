package com.uberbond.muse

import com.anthropic.client.okhttp.AnthropicOkHttpClient
import kotlinx.coroutines.runBlocking
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import java.io.ByteArrayOutputStream
import java.io.DataOutputStream
import java.io.File
import java.net.InetSocketAddress
import java.nio.file.Files
import java.util.Base64

class LibraryTest {
    private fun tmp(): File = Files.createTempDirectory("muse-lib").toFile()

    private fun png(chunks: Map<String, String>): ByteArray {
        val out = ByteArrayOutputStream(); val d = DataOutputStream(out)
        d.write(byteArrayOf(0x89.toByte(), 'P'.code.toByte(), 'N'.code.toByte(), 'G'.code.toByte(), 13, 10, 26, 10))
        fun chunk(type: String, data: ByteArray) { d.writeInt(data.size); d.write(type.toByteArray()); d.write(data); d.writeInt(0) }
        chunk("IHDR", ByteArray(13))
        chunks.forEach { (k, v) -> chunk("tEXt", k.toByteArray() + 0 + v.toByteArray(Charsets.ISO_8859_1)) }
        chunk("IEND", ByteArray(0))
        return out.toByteArray()
    }
    private fun b64(o: JSONObject) = Base64.getEncoder().encodeToString(o.toString().toByteArray())

    private val v2 = JSONObject().put("spec", "chara_card_v2").put("data", JSONObject().put("name", "Nyx").put("description", "{{char}} is a sharp-tongued thief who teases {{user}}.")
        .put("personality", "sly").put("scenario", "A rainy port city").put("first_mes", "*{{char}} smirks at {{user}}.* Lost, darling?")
        .put("alternate_greetings", JSONArray().put("Back again, {{user}}?")).put("mes_example", "<START>\n{{user}}: hi\n{{char}}: Hmph.")
        .put("character_book", JSONObject().put("entries", JSONArray()
            .put(JSONObject().put("keys", JSONArray().put("harbor")).put("content", "The harbor is run by the Gull Syndicate.").put("enabled", true))
            .put(JSONObject().put("keys", JSONArray().put("tower")).put("content", "The tower is cursed.").put("enabled", true)))))

    @Test fun cardsFromPngAndJson() {
        val fromPng = Cards.parse(png(mapOf("chara" to b64(v2))))!!
        assertEquals("Nyx", fromPng.name); assertEquals(listOf("Back again, {{user}}?"), fromPng.alternateGreetings); assertEquals(2, fromPng.lore.size)
        // V3 chunk wins over V2
        val v3 = JSONObject(v2.toString()).put("spec", "chara_card_v3").also { it.getJSONObject("data").put("name", "Nyx v3") }
        assertEquals("Nyx v3", Cards.parse(png(mapOf("chara" to b64(v2), "ccv3" to b64(v3))))!!.name)
        // V1 flat JSON
        val v1 = Cards.parse(JSONObject().put("name", "Old").put("description", "d").put("first_mes", "hey").toString().toByteArray())!!
        assertEquals("Old" to "hey", v1.name to v1.firstMes)
        assertNull(Cards.parse("not a card".toByteArray())); assertNull(Cards.parse(png(mapOf("Software" to "x"))))
        // stored and reloaded
        val store = CharacterStore(tmp()); val pngBytes = png(mapOf("chara" to b64(v2)))
        val saved = store.import(pngBytes, "nyx.png")!!
        assertEquals(saved, store.get(saved.id)); assertNotNull(store.avatar(saved.id))
        store.delete(saved.id); assertTrue(store.all().isEmpty())
    }

    @Test fun roleplayPrompt() {
        val c = Cards.fromJson(v2)
        assertEquals("*Nyx smirks at Mo.* Lost, darling?", Cards.fill(c.firstMes, c, "Mo"))
        val p = Cards.systemPrompt(c, "Mo", "we walk to the harbor")
        assertTrue(p.contains("Nyx is a sharp-tongued thief who teases Mo.") && p.contains("never break character") && p.contains("rainy port city"))
        assertTrue("lore triggered by keyword", p.contains("Gull Syndicate")); assertFalse("untriggered lore stays out", p.contains("cursed"))
        assertTrue(p.contains("Mo: hi") && !p.contains("<START>") && !p.contains("{{"))
    }

    @Test fun knowledgeBaseFindsTheRightPassage() {
        val kb = KnowledgeBase(tmp())
        val text = (1..30).joinToString("\n\n") { "Section $it. General filler about clinic operations and staffing schedules number $it." } +
            "\n\nRefund policy: patients may cancel up to 48 hours before an appointment for a full refund; later cancellations pay 50 percent." +
            "\n\n" + (31..45).joinToString("\n\n") { "Section $it. More filler about parking and opening hours $it." }
        assertTrue(kb.add("clinic-handbook.txt", text.toByteArray()) > 2)
        assertEquals(0, kb.add("empty.txt", ByteArray(0)))
        val hit = kb.search("how late can a patient cancel for a refund?").first()
        assertEquals("clinic-handbook.txt", hit.file); assertTrue(hit.text.contains("48 hours"))
        assertEquals(listOf("clinic-handbook.txt"), kb.docs().map { it.name })
        // reload from disk
        assertTrue(KnowledgeBase(kb.dir).search("refund cancel").first().text.contains("48 hours"))
        kb.remove("clinic-handbook.txt"); assertTrue(kb.isEmpty)
        val parts = KnowledgeBase.split("a".repeat(500) + ". " + "b".repeat(1500) + ". " + "c".repeat(800))
        assertTrue(parts.size >= 2 && parts.all { it.length <= 1400 })
    }

    private fun reply(content: String = "", calls: JSONArray? = null) = JSONObject().put("choices", JSONArray().put(JSONObject()
        .put("message", JSONObject().put("role", "assistant").put("content", content).apply { calls?.let { put("tool_calls", it) } })))

    @Test fun agentSearchesDocumentsAndRoleplaysWithoutHouseStyle() = runBlocking {
        val kb = KnowledgeBase(tmp()); kb.add("notes.md", "My locker code is 4417 and the gym opens at 6am.".toByteArray())
        val posts = mutableListOf<JSONObject>()
        val http = AgentTest.FakeHttp(emptyMap()) { b ->
            posts += b
            if (posts.size == 1) reply(calls = JSONArray().put(JSONObject().put("id", "k").put("type", "function")
                .put("function", JSONObject().put("name", "search_knowledge").put("arguments", JSONObject().put("query", "locker code").toString()))))
            else reply("Your locker code is 4417.")
        }
        val client = CloudClient("https://api.venice.ai/api/v1", "k", http); val budget = Budget(1.0)
        Agent(client, Research(http, client, budget = budget), AgentRoles(), budget, FileNotes(tmp()), {}, toolset = Agent.CHAT_TOOLS, knowledge = kb).run(emptyList(), "what's my locker code")
        assertTrue(posts[0].getJSONArray("tools").toString().contains("search_knowledge"))
        assertTrue(posts[0].getJSONArray("messages").getJSONObject(0).getString("content").contains("notes.md"))
        assertTrue(posts[1].getJSONArray("messages").toString().contains("4417"))
        // roleplay: the card's prompt only, and the reply is not "cleaned"
        val events = mutableListOf<AgentEvent>()
        val http2 = AgentTest.FakeHttp(emptyMap()) { b -> posts += b; reply("Sure! *Nyx laughs.*") }
        val c2 = CloudClient("https://api.venice.ai/api/v1", "k", http2)
        val card = Cards.fromJson(v2)
        Agent(c2, Research(http2, c2, budget = budget), AgentRoles(), budget, FileNotes(tmp()), { events += it }, toolset = emptySet(),
            systemPrompt = Cards.systemPrompt(card, "Mo"), persona = true).run(listOf(ChatMsg("assistant", "Lost, darling?")), "who are you")
        val sys = posts.last().getJSONArray("messages").getJSONObject(0).getString("content")
        assertTrue(sys.startsWith("You are Nyx") && !sys.contains(Slop.STYLE.trim().take(40)))
        assertEquals("Sure! *Nyx laughs.*", events.filterIsInstance<AgentEvent.Final>().last().text)
    }

    @Test fun providers() {
        assertEquals("Claude", Providers.of("https://api.anthropic.com/v1")?.name)
        assertEquals("Gemini", Providers.of("https://generativelanguage.googleapis.com/v1beta/openai/")?.name)
        assertEquals("Local", Providers.of("http://192.168.0.20:1234/v1")?.name)
        assertNull(Providers.of("https://api.together.xyz/v1"))
        assertTrue(Providers.insecure("http://example.com/v1")); assertFalse(Providers.insecure("http://10.0.0.5:11434/v1")); assertFalse(Providers.insecure("https://x.ai"))
        // only OpenRouter gets OpenRouter's extra fields; strict APIs get a plain body
        val groq = CloudClient("https://api.groq.com/openai/v1", "k").body("m", listOf(ChatMsg("user", "hi")), emptyList(), 10, null, "low", false)
        assertFalse(groq.has("usage") || groq.has("reasoning") || groq.has("venice_parameters"))
        assertTrue(CloudClient("https://openrouter.ai/api/v1", "k").body("m", listOf(ChatMsg("user", "hi")), emptyList(), 10, null, "low", false).has("usage"))
    }

    /** Minimal HTTP/1.1 server: one handler, JSON replies, keeps connections simple (Connection: close). */
    class TinyServer(val handle: (path: String, headers: Map<String, String>, body: String) -> String) {
        private val sock = java.net.ServerSocket(0, 50, java.net.InetAddress.getByName("127.0.0.1"))
        val port get() = sock.localPort
        private val t = Thread {
            while (!sock.isClosed) {
                val c = runCatching { sock.accept() }.getOrNull() ?: break
                runCatching {
                    c.use { s ->
                        val inp = java.io.BufferedInputStream(s.getInputStream())
                        fun line(): String { val b = StringBuilder(); while (true) { val ch = inp.read(); if (ch < 0 || ch == '\n'.code) break; if (ch != '\r'.code) b.append(ch.toChar()) }; return b.toString() }
                        val path = line().split(" ").getOrElse(1) { "/" }
                        val h = mutableMapOf<String, String>()
                        while (true) { val l = line(); if (l.isEmpty()) break; h[l.substringBefore(':').trim().lowercase()] = l.substringAfter(':').trim() }
                        val body = ByteArray(h["content-length"]?.toInt() ?: 0).also { var r = 0; while (r < it.size) { val n = inp.read(it, r, it.size - r); if (n < 0) break; r += n } }
                        val out = handle(path, h, String(body, Charsets.UTF_8)).toByteArray()
                        s.getOutputStream().apply { write("HTTP/1.1 200 OK\r\nContent-Type: ${if (out.firstOrNull() == 'e'.code.toByte()) "text/event-stream" else "application/json"}\r\nContent-Length: ${out.size}\r\nConnection: close\r\n\r\n".toByteArray()); write(out); flush() }
                    }
                }
            }
        }.apply { isDaemon = true; start() }
        fun stop() = sock.close()
    }

    /** A fake Anthropic API on localhost: checks what the official SDK sends and how Muse reads the reply. */
    @Test fun claudeThroughTheOfficialSdk() {
        val bodies = mutableListOf<JSONObject>(); val betas = mutableListOf<String>()
        val server = TinyServer { _, headers, raw ->
            val body = JSONObject(raw); bodies += body
            betas += headers["anthropic-beta"].orEmpty()
            val first = bodies.size == 1
            val content = if (first) JSONArray()
                .put(JSONObject().put("type", "thinking").put("thinking", "").put("signature", "sig123"))
                .put(JSONObject().put("type", "text").put("text", "Let me check."))
                .put(JSONObject().put("type", "tool_use").put("id", "toolu_1").put("name", "web_search").put("input", JSONObject().put("query", "mars").put("kinds", JSONArray().put("news"))))
            else JSONArray().put(JSONObject().put("type", "text").put("text", "Done: it launches in 2028."))
            JSONObject().put("id", "msg_${bodies.size}").put("type", "message").put("role", "assistant").put("model", "claude-opus-5-5")
                .put("content", content).put("stop_reason", if (first) "tool_use" else "end_turn").put("stop_sequence", JSONObject.NULL)
                .put("usage", JSONObject().put("input_tokens", 1000).put("output_tokens", 200)).toString()
        }
        try {
            val sdk = AnthropicOkHttpClient.builder().apiKey("test").baseUrl("http://127.0.0.1:${server.port}").maxRetries(0).build()
            val client = CloudClient("https://api.anthropic.com/v1", "test", claudeBackend = ClaudeBackend("test", sdk))
            val tools = listOf(ToolSpec("web_search", "Search the web", JSONObject().put("type", "object")
                .put("properties", JSONObject().put("query", JSONObject().put("type", "string")).put("kinds", JSONObject().put("type", "array").put("items", JSONObject().put("type", "string"))))
                .put("required", JSONArray().put("query"))))
            val img = "data:image/png;base64," + Base64.getEncoder().encodeToString(byteArrayOf(1, 2, 3))
            val convo = mutableListOf(ChatMsg("system", "You are Muse."), ChatMsg("user", "When does it launch?", images = listOf(img)))
            val budget = Budget(1.0)
            val r1 = client.chat("claude-opus-5-5", convo, tools, maxTokens = 2000, budget = budget)
            assertEquals("", r1.error); assertEquals("Let me check.", r1.content)
            assertEquals("web_search", r1.toolCalls.single().name)
            assertEquals("mars", JSONObject(r1.toolCalls.single().arguments).getString("query"))
            assertEquals((1000 * 4.0 + 200 * 20.0) / 1e6, r1.costUsd, 1e-9); assertEquals(r1.costUsd, budget.spent, 1e-12)
            val b1 = bodies[0]
            assertEquals("You are Muse.", b1.get("system").let { if (it is String) it else (it as JSONArray).getJSONObject(0).getString("text") })
            assertEquals("web_search", b1.getJSONArray("tools").getJSONObject(0).getString("name"))
            assertEquals("query", b1.getJSONArray("tools").getJSONObject(0).getJSONObject("input_schema").getJSONArray("required").getString(0))
            val u = b1.getJSONArray("messages").getJSONObject(0)
            assertEquals("user", u.getString("role")); assertEquals("image", u.getJSONArray("content").getJSONObject(0).getString("type"))
            assertEquals("default", b1.getString("fallbacks")); assertEquals("drop_block", b1.getString("prefix_mismatch_behavior"))
            assertTrue(betas[0].contains("server-side-fallback-2026-07-01"))

            // second turn: the assistant's own blocks (thinking + signature) are replayed unchanged, tool result goes back as a user block
            convo += ChatMsg("assistant", r1.content, r1.toolCalls, raw = r1.raw)
            convo += ChatMsg("tool", "Tianwen-3: 2028", toolCallId = "toolu_1")
            convo += ChatMsg("user", "and in short?")
            // survives saving the chat
            val restored = convo.map { chatMsgFromStore(JSONObject(it.toStore().toString())) }
            val r2 = client.chat("claude-opus-5-5", restored, tools, budget = budget)
            assertEquals("Done: it launches in 2028.", r2.content)
            val msgs = bodies[1].getJSONArray("messages")
            assertEquals(3, msgs.length())
            val asst = msgs.getJSONObject(1).getJSONArray("content")
            assertEquals("thinking", asst.getJSONObject(0).getString("type")); assertEquals("sig123", asst.getJSONObject(0).getString("signature"))
            assertEquals("tool_use", asst.getJSONObject(2).getString("type"))
            val back = msgs.getJSONObject(2).getJSONArray("content")
            assertEquals("tool_result", back.getJSONObject(0).getString("type")); assertEquals("toolu_1", back.getJSONObject(0).getString("tool_use_id"))
            assertEquals("and in short?", back.getJSONObject(1).getString("text"))

            // a roleplay that opens with the character's line still starts with a user turn
            client.chat("claude-opus-5-5", listOf(ChatMsg("system", "rp"), ChatMsg("assistant", "Hello, traveler."), ChatMsg("user", "hi")))
            val m3 = bodies[2].getJSONArray("messages")
            assertEquals(listOf("user", "assistant", "user"), (0 until m3.length()).map { m3.getJSONObject(it).getString("role") })
        } finally { server.stop() }
    }

    @Test fun claudeStreamsText() {
        fun ev(type: String, o: JSONObject) = "event: $type\ndata: ${o.put("type", type)}\n\n"
        val server = TinyServer { _, _, raw ->
            assertTrue(JSONObject(raw).getBoolean("stream"))
            ev("message_start", JSONObject().put("message", JSONObject().put("id", "m").put("type", "message").put("role", "assistant").put("model", "claude-opus-5-5")
                .put("content", JSONArray()).put("stop_reason", JSONObject.NULL).put("stop_sequence", JSONObject.NULL).put("usage", JSONObject().put("input_tokens", 50).put("output_tokens", 1)))) +
            ev("content_block_start", JSONObject().put("index", 0).put("content_block", JSONObject().put("type", "text").put("text", ""))) +
            ev("content_block_delta", JSONObject().put("index", 0).put("delta", JSONObject().put("type", "text_delta").put("text", "Hello "))) +
            ev("content_block_delta", JSONObject().put("index", 0).put("delta", JSONObject().put("type", "text_delta").put("text", "there."))) +
            ev("content_block_stop", JSONObject().put("index", 0)) +
            ev("content_block_start", JSONObject().put("index", 1).put("content_block", JSONObject().put("type", "tool_use").put("id", "toolu_9").put("name", "read_page").put("input", JSONObject()))) +
            ev("content_block_delta", JSONObject().put("index", 1).put("delta", JSONObject().put("type", "input_json_delta").put("partial_json", "{\"url\": \"https://ex"))) +
            ev("content_block_delta", JSONObject().put("index", 1).put("delta", JSONObject().put("type", "input_json_delta").put("partial_json", ".com\"}"))) +
            ev("content_block_stop", JSONObject().put("index", 1)) +
            ev("message_delta", JSONObject().put("delta", JSONObject().put("stop_reason", "tool_use").put("stop_sequence", JSONObject.NULL)).put("usage", JSONObject().put("output_tokens", 30))) +
            ev("message_stop", JSONObject())
        }
        try {
            val sdk = AnthropicOkHttpClient.builder().apiKey("test").baseUrl("http://127.0.0.1:${server.port}").maxRetries(0).build()
            val client = CloudClient("https://api.anthropic.com/v1", "test", claudeBackend = ClaudeBackend("test", sdk))
            val deltas = mutableListOf<String>()
            val r = client.chat("claude-opus-5-5", listOf(ChatMsg("user", "hi")), onDelta = { deltas += it })
            assertEquals("", r.error)
            assertEquals(listOf("Hello ", "there."), deltas); assertEquals("Hello there.", r.content)
            assertEquals(ToolCall("toolu_9", "read_page", "{\"url\":\"https://ex.com\"}"), r.toolCalls.single().copy(arguments = r.toolCalls.single().arguments.replace(" ", "")))
            assertEquals(50 to 30, r.promptTokens to r.completionTokens)
        } finally { server.stop() }
    }
}
