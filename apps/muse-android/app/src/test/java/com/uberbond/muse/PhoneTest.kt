package com.uberbond.muse

import kotlinx.coroutines.runBlocking
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import java.io.File
import java.nio.file.Files
import java.time.LocalDate

class PhoneTest {
    private fun tmp(): File = Files.createTempDirectory("muse-phone").toFile()

    class FakePhone(override val screenReady: Boolean, val price: Double = 0.01) : Phone {
        val calls = mutableListOf<String>()
        override suspend fun act(action: String, args: JSONObject) = "ok $action ${args.optString("name")}".also { calls += "act:$action" }
        override suspend fun screen(action: String, args: JSONObject) = "[1] Button \"Send\" (tap)".also { calls += "screen:$action" }
        override fun imagePrice(model: String) = price
        override suspend fun image(prompt: String, model: String, width: Int, height: Int) = "/tmp/img-1.png".also { calls += "image:$model:$prompt" }
    }

    private fun call(id: String, name: String, args: JSONObject) = JSONObject().put("id", id).put("type", "function")
        .put("function", JSONObject().put("name", name).put("arguments", args.toString()))

    private fun reply(content: String = "", calls: JSONArray? = null) = JSONObject().put("choices", JSONArray().put(JSONObject()
        .put("message", JSONObject().put("role", "assistant").put("content", content).apply { calls?.let { put("tool_calls", it) } })))

    @Test fun agentDrivesThePhone() = runBlocking {
        val posts = mutableListOf<JSONObject>()
        val http = AgentTest.FakeHttp(emptyMap()) { b ->
            posts += b
            when (posts.size) {
                1 -> reply(calls = JSONArray().put(call("a", "phone", JSONObject().put("action", "open_app").put("args", JSONObject().put("name", "WhatsApp"))))
                    .put(call("b", "screen", JSONObject().put("action", "read")))
                    .put(call("c", "generate_image", JSONObject().put("prompt", "a red fox"))))
                else -> reply("Opened WhatsApp and made the fox.")
            }
        }
        val client = CloudClient("https://api.venice.ai/api/v1", "k", http); val budget = Budget(1.0)
        val phone = FakePhone(screenReady = true)
        val events = mutableListOf<AgentEvent>()
        Agent(client, Research(http, client, budget = budget), AgentRoles(), budget, FileNotes(tmp()), { events += it },
            toolset = Agent.FULL_TOOLS, today = LocalDate.of(2026, 12, 4), workspace = Workspace(tmp(), fullAccess = true), phone = phone, imageModel = "lustify-v8")
            .run(emptyList(), "open whatsapp and draw a fox")
        val tools = posts[0].getJSONArray("tools").toString()
        assertTrue(tools.contains("\"phone\"") && tools.contains("\"screen\"") && tools.contains("\"generate_image\""))
        assertEquals(setOf("act:open_app", "screen:read", "image:lustify-v8:a red fox"), phone.calls.toSet())
        assertTrue(events.any { it is AgentEvent.Image && it.path == "/tmp/img-1.png" })
        assertTrue(budget.spent >= 0.01)
        val second = posts[1].getJSONArray("messages").toString()
        assertTrue(second.contains("ok open_app WhatsApp") && second.contains("Button") && second.contains("Saved and shown"))
    }

    @Test fun screenHiddenUntilAccessibilityIsOnAndImagesRespectBudget() = runBlocking {
        val posts = mutableListOf<JSONObject>()
        val http = AgentTest.FakeHttp(emptyMap()) { b ->
            posts += b
            if (posts.size == 1) reply(calls = JSONArray().put(call("c", "generate_image", JSONObject().put("prompt", "x"))))
            else reply("done")
        }
        val client = CloudClient("https://api.venice.ai/api/v1", "k", http); val budget = Budget(0.02)
        val phone = FakePhone(screenReady = false, price = 0.05)
        Agent(client, Research(http, client, budget = budget), AgentRoles(), budget, FileNotes(tmp()), {},
            toolset = Agent.FULL_TOOLS, workspace = Workspace(tmp()), phone = phone).run(emptyList(), "draw")
        val tools = posts[0].getJSONArray("tools").toString()
        assertTrue(tools.contains("\"phone\"")); assertFalse(tools.contains("\"screen\""))
        assertTrue(phone.calls.isEmpty())
        assertTrue(posts[1].getJSONArray("messages").toString().contains("Not enough budget left for an image"))
        // no phone at all: none of the phone tools are offered
        val http2 = AgentTest.FakeHttp(emptyMap()) { b -> posts += b; reply("ok") }
        val c2 = CloudClient("https://api.venice.ai/api/v1", "k", http2)
        Agent(c2, Research(http2, c2, budget = budget), AgentRoles(), budget, FileNotes(tmp()), {}, toolset = Agent.FULL_TOOLS, workspace = Workspace(tmp())).run(emptyList(), "x")
        assertFalse(posts.last().getJSONArray("tools").toString().let { it.contains("\"phone\"") || it.contains("generate_image") })
    }

    @Test fun imagePricesFromVenice() {
        val json = JSONObject().put("data", JSONArray()
            .put(JSONObject().put("id", "z-image-turbo").put("model_spec", JSONObject().put("pricing", JSONObject().put("generation", JSONObject().put("usd", 0.01)))))
            .put(JSONObject().put("id", "qwen-image").put("model_spec", JSONObject().put("pricing", JSONObject().put("resolutions", JSONObject().put("1K", JSONObject().put("usd", 0.03))))))
            .put(JSONObject().put("id", "free").put("model_spec", JSONObject()))).toString()
        assertEquals(mapOf("z-image-turbo" to 0.01, "qwen-image" to 0.03), parseImagePrices(json))
        assertTrue(parseImagePrices("garbage").isEmpty())
    }

    @Test fun mathAndDiagramsParse() {
        val b = Md.parse("Euler:\n\$\$\ne^{i\\pi} + 1 = 0\n\$\$\nand\n\\[ a^2+b^2=c^2 \\]\n```mermaid\ngraph TD; A-->B\n```")
        assertEquals(MdBlock.Para("Euler:"), b[0])
        assertEquals(MdBlock.Math("e^{i\\pi} + 1 = 0"), b[1])
        assertEquals(MdBlock.Math("a^2+b^2=c^2"), b[3])
        assertTrue(b.any { it is MdBlock.Code && Rich.isMermaid(it.lang) && it.closed })
        assertEquals(MdBlock.Math("x = 1"), Md.parse("\$\$x = 1\$\$")[0])
    }

    @Test fun inlineMathBecomesUnicodeButMoneyStaysMoney() {
        assertEquals("Area is πr²", Md.inlineMath("Area is \$\\pi r^2\$"))
        assertEquals("with r = 40px.", Md.inlineMath("with \$r = 40\$px."))
        assertEquals("It costs \$5 and \$10 a month", Md.inlineMath("It costs \$5 and \$10 a month"))
        assertEquals("Pay \$20, or x", Md.inlineMath("Pay \$20, or \$x\$"))
        assertEquals("Let x be a value", Md.inlineMath("Let \$x\$ be a value"))
        assertEquals("H₂O and E = mc²", Md.inlineMath("\\(H_2O\\) and \$E = mc^2\$"))
        assertEquals("(a+b)/2 ≤ √(ab) wait", Md.texToUnicode("\\frac{a+b}{2} \\leq \\sqrt{ab} wait"))
        assertEquals("keep `\$x^2\$` code", Md.inlineMath("keep `\$x^2\$` code"))
        assertEquals("x^(ab)", Md.texToUnicode("x^{ab}"))
        assertEquals("∑ᵢ xᵢ → ∞", Md.texToUnicode("\\sum_i x_i \\to \\infty"))
    }

    @Test fun richPagesAreSafe() {
        val q = Rich.quote("a\"b\\c</script><x>\nnew")
        assertFalse(q.contains("</script>")); assertTrue(q.startsWith("\"") && q.contains("\\n"))
        val m = Rich.mermaidPage("graph TD; A[<b>x</b>]-->B", "#000000", false)
        assertTrue(m.contains("&lt;b&gt;") && m.contains("securityLevel:'strict'") && m.contains("mermaid.min.js"))
        assertTrue(Rich.mathPage("x^2", "#ffffff", true).contains("katex.render(\"x^2\""))
        assertTrue(Rich.previewable("HTML") && Rich.previewable("svg") && !Rich.previewable("kotlin"))
        // the bundled renderers are really in the APK assets
        val assets = File("src/main/assets/render")
        listOf("katex.min.js", "katex.min.css", "mermaid.min.js", "LICENSE-katex", "LICENSE-mermaid").forEach { assertTrue(it, File(assets, it).length() > 0) }
        val css = File(assets, "katex.min.css").readText()
        Regex("url\\((fonts/[^)]+\\.woff2)\\)").findAll(css).forEach { assertTrue(it.groupValues[1], File(assets, it.groupValues[1]).exists()) }
    }

    @Test fun modelListsFromAnyProvider() {
        val venice = JSONObject().put("data", JSONArray().put(JSONObject().put("id", "deepseek-v4-1-flash-1017-uncensored").put("model_spec", JSONObject()
            .put("name", "DeepSeek Flash Uncensored").put("availableContextTokens", 131072).put("traits", JSONArray().put("most_uncensored"))
            .put("pricing", JSONObject().put("input", JSONObject().put("usd", 0.3)).put("output", JSONObject().put("usd", 1.2)))))).toString()
        val v = Models.parse(venice).single()
        assertEquals("DeepSeek Flash Uncensored", v.name)
        assertTrue(v.note, v.note.contains("\$0.3 / \$1.2 per 1M") && v.note.contains("131k context") && v.note.contains("most_uncensored"))
        val or = JSONObject().put("data", JSONArray().put(JSONObject().put("id", "x/y").put("name", "Y").put("context_length", 64000)
            .put("pricing", JSONObject().put("prompt", "0.0000005").put("completion", "0.0000015")))
            .put(JSONObject().put("id", "a/b"))).toString()
        val o = Models.parse(or)
        assertEquals(listOf("a/b", "x/y"), o.map { it.id })
        assertTrue(o[1].note, o[1].note.contains("\$0.5 / \$1.5 per 1M") && o[1].note.contains("64k context"))
        assertEquals(listOf("x/y"), Models.filter(o, "Y 64k").map { it.id })
        assertEquals("https://api.venice.ai/api/v1/models?type=image", Models.url("https://api.venice.ai/api/v1/", "image"))
        assertEquals("https://api.groq.com/openai/v1/models", Models.url("https://api.groq.com/openai/v1", "text"))
    }

    @Test fun readAloudText() {
        assertTrue(Speaker.isArabic("ازيك يا عم، الكود ده شغال؟ ok"))
        assertFalse(Speaker.isArabic("Hello there, مرحبا"))
        val p = Speaker.plain("# Title\nSome **bold** and [a link](https://x.y).\n```kotlin\nval x = 1\n```\n| a | b |\n|---|---|\n| 1 | 2 |")
        assertEquals("Title\nSome bold and a link.\n(code block)\na, b. 1, 2", p)
        val long = "Sentence one. ".repeat(600)
        val parts = Speaker.chunks(long)
        assertTrue(parts.size >= 2 && parts.all { it.length <= 3501 } && parts.joinToString("") == long)
    }
}
