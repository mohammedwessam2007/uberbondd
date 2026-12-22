package com.uberbond.muse

import com.anthropic.client.AnthropicClient
import com.anthropic.client.okhttp.AnthropicOkHttpClient
import com.anthropic.core.JsonValue
import com.anthropic.core.jsonMapper
import com.anthropic.errors.AnthropicServiceException
import com.anthropic.helpers.MessageAccumulator
import com.anthropic.models.messages.Base64ImageSource
import com.anthropic.models.messages.ContentBlock
import com.anthropic.models.messages.ContentBlockParam
import com.anthropic.models.messages.ImageBlockParam
import com.anthropic.models.messages.Message
import com.anthropic.models.messages.MessageCreateParams
import com.anthropic.models.messages.MessageParam
import com.anthropic.models.messages.TextBlockParam
import com.anthropic.models.messages.Tool
import com.anthropic.models.messages.ToolResultBlockParam
import com.anthropic.models.messages.ToolUseBlockParam
import org.json.JSONArray
import org.json.JSONObject

/**
 * Claude through Anthropic's official Java SDK. Muse keeps its conversation in OpenAI shape;
 * this turns it into Messages API requests (tools, tool results, images) and back.
 * Claude's own content blocks (including thinking) are kept in [ChatMsg.raw] and replayed unchanged.
 */
class ClaudeBackend(apiKey: String, private val client: AnthropicClient = AnthropicOkHttpClient.builder().apiKey(apiKey).build()) {

    fun listModels(): List<ModelInfo> = client.models().list().autoPager().asSequence().take(200).map { m ->
        val price = Claude.PRICES[m.id()]
        ModelInfo(m.id(), m.displayName(), listOfNotNull(
            price?.let { (i, o) -> "\$%s / \$%s per 1M".format(java.util.Locale.ROOT, Claude.num(i), Claude.num(o)) },
            m.maxInputTokens().orElse(null)?.let { "${it / 1000}k context" },
        ).joinToString(" · "))
    }.toList()

    fun chat(model: String, messages: List<ChatMsg>, tools: List<ToolSpec>, maxTokens: Int, budget: Budget?,
             onDelta: ((String) -> Unit)?, cancelled: () -> Boolean): ChatResult = try {
        val params = Claude.params(model, messages, tools, maxTokens)
        val msg: Message = if (onDelta == null) client.messages().create(params) else {
            val acc = MessageAccumulator.create()
            var stopped = false
            client.messages().createStreaming(params).use { s ->
                val it = s.stream().iterator()
                while (it.hasNext()) {
                    val e = it.next()
                    if (cancelled()) { stopped = true; break }
                    acc.accumulate(e)
                    e.contentBlockDelta().flatMap { d -> d.delta().text() }.ifPresent { t -> onDelta(t.text()) }
                }
            }
            if (stopped) return ChatResult("", "", emptyList(), 0, 0, 0.0, error = "Stopped")
            acc.message()
        }
        Claude.result(model, msg).also { budget?.add(it.costUsd) }
    } catch (e: AnthropicServiceException) {
        ChatResult("", "", emptyList(), 0, 0, 0.0, error = "HTTP ${e.statusCode()}: ${e.message?.take(240)}")
    } catch (e: Exception) {
        ChatResult("", "", emptyList(), 0, 0, 0.0, error = "Claude: ${e.message?.take(240) ?: e.toString()}")
    }
}

object Claude {
    fun isClaude(baseUrl: String) = baseUrl.contains("anthropic.com")

    /** USD per million input/output tokens (Anthropic first-party list prices). */
    val PRICES = mapOf(
        "claude-opus-5-5" to (4.0 to 20.0), "claude-sonnet-5-5" to (2.0 to 10.0), "claude-haiku-5-5" to (0.10 to 0.50),
        "claude-fable-5-2" to (8.0 to 40.0), "claude-opus-5" to (5.0 to 25.0), "claude-sonnet-5" to (2.0 to 10.0),
    )
    val DEFAULT_MODEL = "claude-opus-5-5"
    fun num(d: Double) = if (d % 1.0 == 0.0) d.toLong().toString() else d.toString()
    /** These route refusals to another model on the server. */
    private val FALLBACK_MODELS = setOf("claude-fable-5-2", "claude-fable-5-1", "claude-opus-5-5", "claude-opus-5", "claude-sonnet-5-5")

    private val mapper get() = jsonMapper()

    /** org.json value -> plain Kotlin maps/lists that JsonValue understands. */
    fun plain(v: Any?): Any? = when (v) {
        is JSONObject -> v.keys().asSequence().associateWith { plain(v.opt(it)) }
        is JSONArray -> (0 until v.length()).map { plain(v.opt(it)) }
        JSONObject.NULL -> null
        else -> v
    }

    fun tool(t: ToolSpec): Tool {
        val p = t.parameters
        val props = Tool.InputSchema.Properties.builder()
        p.optJSONObject("properties")?.let { o -> o.keys().forEach { k -> props.putAdditionalProperty(k, JsonValue.from(plain(o.get(k)))) } }
        val schema = Tool.InputSchema.builder().properties(props.build())
        p.optJSONArray("required")?.let { r -> schema.required((0 until r.length()).map { r.getString(it) }) }
        return Tool.builder().name(t.name).description(t.description.ifBlank { t.name }).inputSchema(schema.build()).build()
    }

    private fun image(dataUrl: String): ContentBlockParam? {
        val m = Regex("^data:(image/[a-z+]+);base64,(.+)$", RegexOption.DOT_MATCHES_ALL).find(dataUrl) ?: return null
        val type = when (m.groupValues[1]) { "image/png" -> Base64ImageSource.MediaType.IMAGE_PNG; "image/gif" -> Base64ImageSource.MediaType.IMAGE_GIF
            "image/webp" -> Base64ImageSource.MediaType.IMAGE_WEBP; else -> Base64ImageSource.MediaType.IMAGE_JPEG }
        return ContentBlockParam.ofImage(ImageBlockParam.builder().source(Base64ImageSource.builder().data(m.groupValues[2]).mediaType(type).build()).build())
    }

    private fun text(s: String) = ContentBlockParam.ofText(TextBlockParam.builder().text(s).build())

    /** Claude's blocks from a stored reply, or rebuilt from text + tool calls. */
    fun assistantBlocks(m: ChatMsg): List<ContentBlockParam> {
        if (m.raw.isNotEmpty()) {
            val restored = runCatching { mapper.readValue(m.raw, Array<ContentBlock>::class.java).map { b -> b.toParam() } }.getOrNull()
            if (!restored.isNullOrEmpty()) return restored
        }
        val out = mutableListOf<ContentBlockParam>()
        if (m.content.isNotBlank()) out += text(m.content)
        m.toolCalls.forEach { c ->
            val args = runCatching { JSONObject(c.arguments) }.getOrDefault(JSONObject())
            val input = ToolUseBlockParam.Input.builder()
            args.keys().forEach { k -> input.putAdditionalProperty(k, JsonValue.from(plain(args.get(k)))) }
            out += ContentBlockParam.ofToolUse(ToolUseBlockParam.builder().id(c.id).name(c.name).input(input.build()).build())
        }
        if (out.isEmpty()) out += text("(no reply)")
        return out
    }

    /** OpenAI-shaped history -> Messages API turns: system text, merged user turns, tool results as user blocks. */
    fun messages(msgs: List<ChatMsg>): Pair<String, List<MessageParam>> {
        val system = msgs.filter { it.role == "system" }.joinToString("\n\n") { it.content }
        val out = mutableListOf<MessageParam>()
        var user = mutableListOf<ContentBlockParam>()
        fun flush() { if (user.isNotEmpty()) { out += MessageParam.ofUserOfContentBlockParams(user); user = mutableListOf() } }
        for (m in msgs) when (m.role) {
            "system" -> {}
            "user" -> { m.images.mapNotNullTo(user, ::image); if (m.content.isNotBlank() || m.images.isEmpty()) user += text(m.content.ifBlank { "(empty)" }) }
            "tool" -> user += ContentBlockParam.ofToolResult(ToolResultBlockParam.builder().toolUseId(m.toolCallId).content(m.content.ifBlank { "(no output)" }).build())
            "assistant" -> { flush(); out += MessageParam.ofAssistantOfContentBlockParams(assistantBlocks(m)) }
        }
        flush()
        // a roleplay can open with the character's greeting; the API wants a user turn first
        if (out.firstOrNull()?.isAssistant() == true) out.add(0, MessageParam.ofUserOfContentBlockParams(listOf(text("(The scene begins.)"))))
        return system to out
    }

    fun params(model: String, msgs: List<ChatMsg>, tools: List<ToolSpec>, maxTokens: Int): MessageCreateParams {
        val (system, turns) = messages(msgs)
        val b = MessageCreateParams.builder().model(model).maxTokens(maxOf(maxTokens, 4000).toLong()).messages(turns)
        if (system.isNotBlank()) b.system(system)
        tools.forEach { b.addTool(tool(it)) }
        val betas = mutableListOf("thinking-binding-controls-2026-08-01")
        // Muse trims old tool output to save tokens; drop a stale thinking block instead of failing the request
        b.putAdditionalBodyProperty("prefix_mismatch_behavior", JsonValue.from("drop_block"))
        if (model in FALLBACK_MODELS) { betas += "server-side-fallback-2026-07-01"; b.putAdditionalBodyProperty("fallbacks", JsonValue.from("default")) }
        b.putAdditionalHeader("anthropic-beta", betas.joinToString(","))
        return b.build()
    }

    fun result(model: String, msg: Message): ChatResult {
        val text = msg.content().mapNotNull { it.text().orElse(null)?.text() }.joinToString("")
        val calls = msg.content().mapNotNull { b -> b.toolUse().orElse(null)?.let { u -> ToolCall(u.id(), u.name(), mapper.writeValueAsString(u._input())) } }
        val u = msg.usage(); val pt = u.inputTokens().toInt(); val ct = u.outputTokens().toInt()
        val cached = u.cacheReadInputTokens().orElse(0L).toInt()
        val price = PRICES[model] ?: PRICES.entries.firstOrNull { model.startsWith(it.key) }?.value
        val cost = price?.let { (i, o) -> ((pt + cached * 0.1) * i + ct * o) / 1e6 } ?: 0.0
        val refused = msg.stopReason().map { it.toString() }.orElse("") == "refusal"
        return ChatResult(text, "", calls, pt, ct, cost, raw = mapper.writeValueAsString(msg.content()),
            error = if (refused && text.isBlank() && calls.isEmpty()) "Claude declined this request." else "")
    }
}
