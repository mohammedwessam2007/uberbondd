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
}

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
}

data class ToolCall(val id: String, val name: String, val arguments: String)

data class ChatMsg(
    val role: String, val content: String = "",
    val toolCalls: List<ToolCall> = emptyList(), val toolCallId: String = "",
    /** Images as data: URLs (vision models see them). */
    val images: List<String> = emptyList(),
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
    .put("images", JSONArray(images))
    .put("toolCalls", JSONArray(toolCalls.map { JSONObject().put("id", it.id).put("name", it.name).put("arguments", it.arguments) }))

fun chatMsgFromStore(o: JSONObject): ChatMsg = ChatMsg(
    o.getString("role"), o.optString("content"),
    o.optJSONArray("toolCalls")?.let { a -> (0 until a.length()).map { a.getJSONObject(it).let { c -> ToolCall(c.getString("id"), c.getString("name"), c.optString("arguments", "{}")) } } }.orEmpty(),
    o.optString("toolCallId"),
    o.optJSONArray("images")?.let { a -> (0 until a.length()).map { a.getString(it) } }.orEmpty(),
)

data class ToolSpec(val name: String, val description: String, val parameters: JSONObject) {
    fun toJson(): JSONObject = JSONObject().put("type", "function")
        .put("function", JSONObject().put("name", name).put("description", description).put("parameters", parameters))
}

data class ChatResult(
    val content: String, val reasoning: String, val toolCalls: List<ToolCall>,
    val promptTokens: Int, val completionTokens: Int, val costUsd: Double,
    val citations: List<WebResult> = emptyList(), val error: String = "",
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
) {
    val isVenice get() = baseUrl.contains("venice.ai")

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
            } else {
                reasoningEffort?.let { put("reasoning", JSONObject().put("effort", it)) }
                put("usage", JSONObject().put("include", true))
            }
        }

    fun chat(
        model: String, messages: List<ChatMsg>, tools: List<ToolSpec> = emptyList(), maxTokens: Int = 2000,
        temperature: Double? = null, reasoningEffort: String? = "low", webSearch: Boolean = false, budget: Budget? = null,
    ): ChatResult {
        if (budget?.exhausted == true) return ChatResult("", "", emptyList(), 0, 0, 0.0, error = "Budget cap reached (\$%.2f)".format(budget.capUsd))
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
