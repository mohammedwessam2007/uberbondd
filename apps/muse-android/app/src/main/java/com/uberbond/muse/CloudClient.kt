package com.uberbond.muse

import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.net.HttpURLConnection
import java.net.URL

/** Minimal HTTP seam so every network path can be unit-tested with fakes. Returns (status, body) or null on I/O failure. */
interface Http {
    fun get(url: String, headers: Map<String, String> = emptyMap(), maxBytes: Int = 1_000_000, timeoutMs: Int = 12_000): Pair<Int, String>?
    fun post(url: String, headers: Map<String, String>, body: String, timeoutMs: Int = 240_000): Pair<Int, String>?
    /**
     * POST and hand each response line to [onLine] as it arrives (server-sent events). [onLine] returns
     * false to abort. Returns (status, body) where body is only filled for error responses; null on I/O failure.
     */
    fun postStream(url: String, headers: Map<String, String>, body: String, onLine: (String) -> Boolean): Pair<Int, String>? {
        // default for fakes without streaming: replay the whole body line by line
        val r = post(url, headers, body) ?: return null
        if (r.first !in 200..299) return r
        for (l in r.second.lineSequence()) if (!onLine(l)) break
        return r.first to ""
    }
    /** POST returning response headers too (MCP needs Mcp-Session-Id). Fakes fall back to [post]. */
    fun postWithHeaders(url: String, headers: Map<String, String>, body: String, timeoutMs: Int = 60_000): HttpReply? =
        post(url, headers, body, timeoutMs)?.let { HttpReply(it.first, it.second, emptyMap()) }
}

data class HttpReply(val code: Int, val body: String, val headers: Map<String, String>)

object RealHttp : Http {
    const val UA = "Mozilla/5.0 (Linux; Android 16) MuseApp/3.0 (private research app)"

    private fun read(c: HttpURLConnection, maxBytes: Int): String {
        val stream = if (c.responseCode < 400) c.inputStream else (c.errorStream ?: return "")
        return stream.use { input ->
            val out = ByteArrayOutputStream(); val buf = ByteArray(64 * 1024)
            while (out.size() < maxBytes) { val n = input.read(buf); if (n < 0) break; out.write(buf, 0, n) }
            out.toString(Charsets.UTF_8.name())
        }
    }

    override fun get(url: String, headers: Map<String, String>, maxBytes: Int, timeoutMs: Int): Pair<Int, String>? = try {
        val c = URL(url).openConnection() as HttpURLConnection
        c.connectTimeout = timeoutMs; c.readTimeout = timeoutMs; c.instanceFollowRedirects = true
        c.setRequestProperty("User-Agent", UA); c.setRequestProperty("Accept-Language", "en,ar;q=0.8")
        headers.forEach { (k, v) -> c.setRequestProperty(k, v) }
        c.responseCode to read(c, maxBytes)
    } catch (_: Exception) { null }

    override fun post(url: String, headers: Map<String, String>, body: String, timeoutMs: Int): Pair<Int, String>? = try {
        val c = URL(url).openConnection() as HttpURLConnection
        c.requestMethod = "POST"; c.doOutput = true; c.connectTimeout = 30_000; c.readTimeout = timeoutMs
        c.setRequestProperty("User-Agent", UA); c.setRequestProperty("Content-Type", "application/json")
        headers.forEach { (k, v) -> c.setRequestProperty(k, v) }
        c.outputStream.use { it.write(body.toByteArray()) }
        c.responseCode to read(c, 8_000_000)
    } catch (e: Exception) { null }

    override fun postWithHeaders(url: String, headers: Map<String, String>, body: String, timeoutMs: Int): HttpReply? = try {
        val c = URL(url).openConnection() as HttpURLConnection
        c.requestMethod = "POST"; c.doOutput = true; c.connectTimeout = 20_000; c.readTimeout = timeoutMs
        c.setRequestProperty("User-Agent", UA); c.setRequestProperty("Content-Type", "application/json")
        headers.forEach { (k, v) -> c.setRequestProperty(k, v) }
        c.outputStream.use { it.write(body.toByteArray()) }
        val code = c.responseCode
        val h = c.headerFields.filterKeys { it != null }.mapKeys { it.key.lowercase() }.mapValues { it.value.firstOrNull().orEmpty() }
        HttpReply(code, if (code == 202 || code == 204) "" else read(c, 4_000_000), h)
    } catch (e: Exception) { null }

    override fun postStream(url: String, headers: Map<String, String>, body: String, onLine: (String) -> Boolean): Pair<Int, String>? = try {
        val c = URL(url).openConnection() as HttpURLConnection
        c.requestMethod = "POST"; c.doOutput = true; c.connectTimeout = 30_000; c.readTimeout = 180_000
        c.setRequestProperty("User-Agent", UA); c.setRequestProperty("Content-Type", "application/json"); c.setRequestProperty("Accept", "text/event-stream")
        headers.forEach { (k, v) -> c.setRequestProperty(k, v) }
        c.outputStream.use { it.write(body.toByteArray()) }
        val code = c.responseCode
        if (code !in 200..299) code to read(c, 200_000)
        else {
            c.inputStream.bufferedReader(Charsets.UTF_8).use { r ->
                while (true) { val l = r.readLine() ?: break; if (!onLine(l)) { c.disconnect(); break } }
            }
            code to ""
        }
    } catch (e: Exception) { null }
}

data class ToolCall(val id: String, val name: String, val arguments: String)

data class ChatMsg(
    val role: String, val content: String = "",
    val toolCalls: List<ToolCall> = emptyList(), val toolCallId: String = "",
    /** Images as data: URLs (vision models see them). */
    val images: List<String> = emptyList(),
    /** Provider-native reply blocks (Claude), replayed unchanged on the next request. */
    val raw: String = "",
) {
    fun toJson(): JSONObject = JSONObject().put("role", role).apply {
        if (images.isEmpty()) put("content", content)
        else put("content", JSONArray().put(JSONObject().put("type", "text").put("text", content)).apply {
            images.forEach { put(JSONObject().put("type", "image_url").put("image_url", JSONObject().put("url", it))) }
        })
        if (toolCalls.isNotEmpty()) put("tool_calls", JSONArray(toolCalls.map {
            JSONObject().put("id", it.id).put("type", "function")
                .put("function", JSONObject().put("name", it.name).put("arguments", it.arguments))
        }))
        if (toolCallId.isNotEmpty()) put("tool_call_id", toolCallId)
    }
}

/** Lossless storage form (for saved chats). */
fun ChatMsg.toStore(): JSONObject = JSONObject().put("role", role).put("content", content).put("toolCallId", toolCallId)
    .put("images", JSONArray(images)).apply { if (raw.isNotEmpty()) put("raw", raw) }
    .put("toolCalls", JSONArray(toolCalls.map { JSONObject().put("id", it.id).put("name", it.name).put("arguments", it.arguments) }))

fun chatMsgFromStore(o: JSONObject): ChatMsg = ChatMsg(
    o.getString("role"), o.optString("content"),
    o.optJSONArray("toolCalls")?.let { a -> (0 until a.length()).map { a.getJSONObject(it).let { c -> ToolCall(c.getString("id"), c.getString("name"), c.optString("arguments", "{}")) } } }.orEmpty(),
    o.optString("toolCallId"),
    o.optJSONArray("images")?.let { a -> (0 until a.length()).map { a.getString(it) } }.orEmpty(),
    o.optString("raw"),
)

data class ToolSpec(val name: String, val description: String, val parameters: JSONObject) {
    fun toJson(): JSONObject = JSONObject().put("type", "function")
        .put("function", JSONObject().put("name", name).put("description", description).put("parameters", parameters))
}

data class ChatResult(
    val content: String, val reasoning: String, val toolCalls: List<ToolCall>,
    val promptTokens: Int, val completionTokens: Int, val costUsd: Double,
    val citations: List<WebResult> = emptyList(), val error: String = "",
    /** Provider-native reply blocks to keep in history (Claude). */
    val raw: String = "",
)

/** Spend guard shared by everything one task does. Thread-safe. */
class Budget(val capUsd: Double) {
    @Volatile var spent = 0.0; private set
    @Synchronized fun add(usd: Double) { spent += usd }
    val exhausted get() = spent >= capUsd
}

/**
 * Pay-as-you-go client for any OpenAI-compatible API. Defaults target Venice (uncensored models,
 * per-token billing); OpenRouter works too. Venice extras: web search with citations, thinking control.
 */
class CloudClient(
    val baseUrl: String, private val apiKey: String,
    private val http: Http = RealHttp, private val prices: Map<String, Pair<Double, Double>> = emptyMap(),
    private val claudeBackend: ClaudeBackend? = null,
) {
    val isVenice get() = baseUrl.contains("venice.ai")
    val isClaude get() = Claude.isClaude(baseUrl)
    private val claude by lazy { claudeBackend ?: ClaudeBackend(apiKey) }

    fun body(
        model: String, messages: List<ChatMsg>, tools: List<ToolSpec>, maxTokens: Int,
        temperature: Double?, reasoningEffort: String?, webSearch: Boolean,
    ): JSONObject = JSONObject().put("model", model).put("max_tokens", maxTokens)
        .put("messages", JSONArray(messages.map { it.toJson() })).apply {
            if (tools.isNotEmpty()) put("tools", JSONArray(tools.map { it.toJson() }))
            temperature?.let { put("temperature", it) }
            if (isVenice) {
                reasoningEffort?.let { put("reasoning_effort", it) }
                put("venice_parameters", JSONObject().put("include_venice_system_prompt", false)
                    .put("enable_web_search", if (webSearch) "on" else "off").put("enable_web_citations", webSearch))
            } else if (baseUrl.contains("openrouter.ai")) {
                reasoningEffort?.let { put("reasoning", JSONObject().put("effort", it)) }
                put("usage", JSONObject().put("include", true))
            }
        }

    fun chat(
        model: String, messages: List<ChatMsg>, tools: List<ToolSpec> = emptyList(), maxTokens: Int = 2000,
        temperature: Double? = null, reasoningEffort: String? = "low", webSearch: Boolean = false, budget: Budget? = null,
        onDelta: ((String) -> Unit)? = null, cancelled: () -> Boolean = { false },
    ): ChatResult {
        if (budget?.exhausted == true) return ChatResult("", "", emptyList(), 0, 0, 0.0, error = "Budget cap reached (\$%.2f)".format(java.util.Locale.ROOT, budget.capUsd))
        if (isClaude) return claude.chat(model, messages, tools, maxTokens, budget, onDelta, cancelled)
        if (onDelta != null && !webSearch) return stream(model, messages, tools, maxTokens, temperature, reasoningEffort, budget, onDelta, cancelled)
        val payload = body(model, messages, tools, maxTokens, temperature, reasoningEffort, webSearch).toString()
        var last = ""
        repeat(3) { attempt ->
            val r = http.post(baseUrl.trimEnd('/') + "/chat/completions", mapOf("Authorization" to "Bearer $apiKey"), payload)
            if (r == null) last = "Network error" else {
                val (code, text) = r
                if (code in 200..299) return parse(model, text).also { budget?.add(it.costUsd) }
                last = "HTTP $code: " + runCatching { JSONObject(text).optJSONObject("error")?.optString("message") ?: JSONObject(text).optString("error") }
                    .getOrNull().orEmpty().ifBlank { text.take(200) }
                if (code !in setOf(408, 429, 500, 502, 503, 504)) return ChatResult("", "", emptyList(), 0, 0, 0.0, error = last)
            }
            Thread.sleep(1500L * (attempt + 1))
        }
        return ChatResult("", "", emptyList(), 0, 0, 0.0, error = last)
    }

    private fun errorText(code: Int, text: String) = "HTTP $code: " + runCatching {
        JSONObject(text).optJSONObject("error")?.optString("message") ?: JSONObject(text).optString("error")
    }.getOrNull().orEmpty().ifBlank { text.take(200) }

    /** Streaming variant: text arrives through [onDelta]; tool calls are assembled from their fragments. */
    private fun stream(
        model: String, messages: List<ChatMsg>, tools: List<ToolSpec>, maxTokens: Int, temperature: Double?,
        reasoningEffort: String?, budget: Budget?, onDelta: (String) -> Unit, cancelled: () -> Boolean,
    ): ChatResult {
        val payload = body(model, messages, tools, maxTokens, temperature, reasoningEffort, false).put("stream", true)
            .put("stream_options", JSONObject().put("include_usage", true)).toString()
        var last = ""
        repeat(3) { attempt ->
            val content = StringBuilder(); val reasoning = StringBuilder()
            val calls = sortedMapOf<Int, Triple<StringBuilder, StringBuilder, StringBuilder>>()   // id, name, args
            var pt = 0; var ct = 0; var cost: Double? = null; var got = false; var stopped = false
            val r = http.postStream(baseUrl.trimEnd('/') + "/chat/completions", mapOf("Authorization" to "Bearer $apiKey"), payload) { line ->
                if (cancelled()) { stopped = true; return@postStream false }
                if (!line.startsWith("data:")) return@postStream true
                val data = line.removePrefix("data:").trim()
                if (data == "[DONE]") return@postStream false
                val j = runCatching { JSONObject(data) }.getOrNull() ?: return@postStream true
                j.optJSONObject("usage")?.let { u -> pt = u.optInt("prompt_tokens", pt); ct = u.optInt("completion_tokens", ct); u.optDouble("cost").takeIf { !it.isNaN() }?.let { cost = it } }
                j.optJSONObject("cost")?.optDouble("usd")?.takeIf { !it.isNaN() }?.let { cost = it }
                val d = j.optJSONArray("choices")?.optJSONObject(0)?.optJSONObject("delta") ?: return@postStream true
                d.optString("content").takeIf { it.isNotEmpty() && it != "null" }?.let { got = true; content.append(it); onDelta(it) }
                (d.optString("reasoning_content").takeIf { it != "null" } ?: d.optString("reasoning").takeIf { it != "null" })?.let { reasoning.append(it) }
                d.optJSONArray("tool_calls")?.let { arr ->
                    got = true
                    for (i in 0 until arr.length()) {
                        val tc = arr.getJSONObject(i); val slot = calls.getOrPut(tc.optInt("index", i)) { Triple(StringBuilder(), StringBuilder(), StringBuilder()) }
                        tc.optString("id").takeIf { it.isNotEmpty() && it != "null" }?.let { slot.first.setLength(0); slot.first.append(it) }
                        tc.optJSONObject("function")?.let { f ->
                            f.optString("name").takeIf { it.isNotEmpty() && it != "null" }?.let { slot.second.setLength(0); slot.second.append(it) }
                            f.optString("arguments").takeIf { it != "null" }?.let { slot.third.append(it) }
                        }
                    }
                }
                true
            }
            if (r == null) last = "Network error"
            else if (r.first in 200..299) {
                val toolCalls = calls.entries.filter { it.value.second.isNotEmpty() }.map { (i, v) ->
                    ToolCall(v.first.toString().ifEmpty { "call_$i" }, v.second.toString(), v.third.toString().ifBlank { "{}" })
                }
                val usd = cost ?: prices[model]?.let { (i, o) -> (pt * i + ct * o) / 1e6 } ?: 0.0
                budget?.add(usd)
                if (got || stopped) return ChatResult(stripThink(content.toString()), reasoning.toString(), toolCalls, pt, ct, usd,
                    error = if (stopped) "Stopped" else "")
                last = "Empty response"
            } else {
                last = errorText(r.first, r.second)
                if (r.first !in setOf(408, 429, 500, 502, 503, 504)) return ChatResult("", "", emptyList(), 0, 0, 0.0, error = last)
            }
            if (cancelled()) return ChatResult("", "", emptyList(), 0, 0, 0.0, error = "Stopped")
            Thread.sleep(1500L * (attempt + 1))
        }
        return ChatResult("", "", emptyList(), 0, 0, 0.0, error = last)
    }

    fun parse(model: String, text: String): ChatResult {
        val j = JSONObject(text)
        val msg = j.getJSONArray("choices").getJSONObject(0).getJSONObject("message")
        val calls = msg.optJSONArray("tool_calls")?.let { arr ->
            (0 until arr.length()).map { i ->
                val c = arr.getJSONObject(i); val f = c.getJSONObject("function")
                ToolCall(c.optString("id", "call_$i"), f.getString("name"), f.optString("arguments", "{}"))
            }
        }.orEmpty()
        val usage = j.optJSONObject("usage")
        val pt = usage?.optInt("prompt_tokens") ?: 0; val ct = usage?.optInt("completion_tokens") ?: 0
        val reported = j.optJSONObject("cost")?.optDouble("usd") ?: usage?.optDouble("cost")?.takeIf { !it.isNaN() }
        val cost = reported?.takeIf { !it.isNaN() } ?: prices[model]?.let { (i, o) -> (pt * i + ct * o) / 1e6 } ?: 0.0
        val content = msg.optString("content").takeIf { it != "null" }.orEmpty()
        val reasoning = (msg.optString("reasoning_content").takeIf { it != "null" } ?: "").ifEmpty { msg.optString("reasoning").takeIf { it != "null" }.orEmpty() }
        val cites = j.optJSONObject("venice_parameters")?.optJSONArray("web_search_citations")?.let(::parseCitations).orEmpty()
        return ChatResult(stripThink(content), reasoning, calls, pt, ct, cost, cites)
    }

    companion object {
        fun stripThink(s: String) = s.replace(Regex("(?s)<think>.*?(</think>|$)"), "").trim()

        fun parseCitations(arr: JSONArray): List<WebResult> = (0 until arr.length()).mapNotNull { i ->
            val c = arr.optJSONObject(i) ?: return@mapNotNull null
            val url = c.optString("url"); if (url.isBlank()) return@mapNotNull null
            WebResult(c.optString("title").ifBlank { url }, url, WebSearch.htmlToText(c.optString("content")).take(600), c.optString("date"), "Web")
        }

        /** Model id -> (USD per 1M input, USD per 1M output) from a Venice /models response. */
        fun parseVenicePrices(json: String): Map<String, Pair<Double, Double>> = runCatching {
            val arr = JSONObject(json).getJSONArray("data")
            (0 until arr.length()).mapNotNull { i ->
                val m = arr.getJSONObject(i); val p = m.optJSONObject("model_spec")?.optJSONObject("pricing") ?: return@mapNotNull null
                val inp = p.optJSONObject("input")?.optDouble("usd") ?: return@mapNotNull null
                val out = p.optJSONObject("output")?.optDouble("usd") ?: return@mapNotNull null
                m.getString("id") to (inp to out)
            }.toMap()
        }.getOrDefault(emptyMap())
    }
}
