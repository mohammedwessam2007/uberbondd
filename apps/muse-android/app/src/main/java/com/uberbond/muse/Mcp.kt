package com.uberbond.muse

import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.atomic.AtomicInteger

data class McpTool(val server: String, val name: String, val description: String, val schema: JSONObject) {
    /** Tool name the model sees: mcp__server__tool (OpenAI tool-name rules: [a-zA-Z0-9_-], max 64). */
    val exposed: String get() = Mcp.exposedName(server, name)
}

/**
 * Minimal Model Context Protocol client over Streamable HTTP (JSON-RPC POST; replies are JSON or SSE).
 * Remote servers only: stdio servers need a computer and are reported as unsupported.
 */
class McpClient(private val http: Http, val server: McpServer) {
    private var session: String? = null
    private val ids = AtomicInteger(1)
    var tools: List<McpTool> = emptyList(); private set
    var error: String = ""; private set

    private fun headers() = mapOf("Accept" to "application/json, text/event-stream", "MCP-Protocol-Version" to Mcp.PROTOCOL) +
        server.headers + (session?.let { mapOf("Mcp-Session-Id" to it) } ?: emptyMap())

    private fun rpc(method: String, params: JSONObject?, notify: Boolean = false): JSONObject? {
        val id = ids.getAndIncrement()
        val body = JSONObject().put("jsonrpc", "2.0").put("method", method).apply { if (!notify) put("id", id); params?.let { put("params", it) } }
        val r = http.postWithHeaders(server.url, headers(), body.toString()) ?: throw IllegalStateException("cannot reach ${server.url}")
        r.headers["mcp-session-id"]?.takeIf { it.isNotBlank() }?.let { session = it }
        if (notify) return null
        if (r.code !in 200..299) throw IllegalStateException("HTTP ${r.code}: ${r.body.take(200)}")
        val msg = Mcp.parseReply(r.body, id) ?: throw IllegalStateException("no reply to $method")
        msg.optJSONObject("error")?.let { throw IllegalStateException(it.optString("message", it.toString())) }
        return msg.optJSONObject("result") ?: JSONObject()
    }

    /** initialize -> notifications/initialized -> tools/list. Safe to call again after a failure. */
    @Synchronized fun connect(): Boolean = runCatching {
        if (tools.isNotEmpty()) return true
        session = null
        rpc("initialize", JSONObject().put("protocolVersion", Mcp.PROTOCOL).put("capabilities", JSONObject())
            .put("clientInfo", JSONObject().put("name", "Muse").put("version", "5.0")))
        rpc("notifications/initialized", null, notify = true)
        val out = mutableListOf<McpTool>(); var cursor: String? = null; var pages = 0
        do {
            val res = rpc("tools/list", cursor?.let { JSONObject().put("cursor", it) })!!
            val arr = res.optJSONArray("tools") ?: JSONArray()
            for (i in 0 until arr.length()) {
                val t = arr.getJSONObject(i)
                out += McpTool(server.name, t.getString("name"), t.optString("description").take(1000),
                    t.optJSONObject("inputSchema") ?: JSONObject().put("type", "object").put("properties", JSONObject()))
            }
            cursor = res.optString("nextCursor").ifBlank { null }
        } while (cursor != null && ++pages < 10)
        tools = out.take(40); error = ""; true
    }.getOrElse { error = it.message ?: it.toString(); false }

    fun call(tool: String, args: JSONObject): String = runCatching {
        val res = try { rpc("tools/call", JSONObject().put("name", tool).put("arguments", args))!! }
        catch (e: IllegalStateException) {
            // session expired (404): reconnect once and retry
            if (e.message?.startsWith("HTTP 404") == true) { tools = emptyList(); connect(); rpc("tools/call", JSONObject().put("name", tool).put("arguments", args))!! } else throw e
        }
        val content = res.optJSONArray("content") ?: JSONArray()
        val text = (0 until content.length()).joinToString("\n\n") { i ->
            val c = content.getJSONObject(i)
            when (c.optString("type")) {
                "text" -> c.optString("text")
                "resource" -> c.optJSONObject("resource")?.optString("text").orEmpty()
                else -> "[${c.optString("type")} content]"
            }
        }.ifBlank { res.optJSONObject("structuredContent")?.toString().orEmpty() }
        if (res.optBoolean("isError")) "MCP tool error: $text" else text
    }.getOrElse { "MCP call failed (${server.name}): ${it.message}" }
}

object Mcp {
    const val PROTOCOL = "2025-06-18"

    fun exposedName(server: String, tool: String): String =
        ("mcp__" + server.replace(Regex("[^A-Za-z0-9_-]"), "_") + "__" + tool.replace(Regex("[^A-Za-z0-9_-]"), "_")).take(64)

    /** The JSON-RPC message with [id] from a plain JSON body or an SSE stream of `data:` lines. */
    fun parseReply(body: String, id: Int): JSONObject? {
        val t = body.trim()
        if (t.startsWith("{")) return runCatching { JSONObject(t) }.getOrNull()
        if (t.startsWith("[")) return runCatching { JSONArray(t) }.getOrNull()?.let { a -> (0 until a.length()).map { a.getJSONObject(it) }.firstOrNull { it.optInt("id", -1) == id } }
        // SSE: events separated by blank lines; data may span several lines
        val events = mutableListOf<String>(); val cur = StringBuilder()
        for (line in t.lines()) {
            when {
                line.startsWith("data:") -> { if (cur.isNotEmpty()) cur.append('\n'); cur.append(line.removePrefix("data:").trimStart()) }
                line.isBlank() -> { if (cur.isNotEmpty()) events += cur.toString(); cur.setLength(0) }
            }
        }
        if (cur.isNotEmpty()) events += cur.toString()
        val msgs = events.mapNotNull { runCatching { JSONObject(it) }.getOrNull() }
        return msgs.firstOrNull { it.optInt("id", -1) == id } ?: msgs.lastOrNull { it.has("result") || it.has("error") }
    }

    /** "name https://url" or a bare URL per line. */
    fun parseUserServers(text: String): List<McpServer> = text.lines().map { it.trim() }.filter { it.isNotEmpty() && !it.startsWith("#") }.mapNotNull { l ->
        val parts = l.split(Regex("\\s+"))
        val url = parts.firstOrNull { it.startsWith("https://") } ?: return@mapNotNull null
        val name = parts.firstOrNull { !it.startsWith("https://") } ?: url.removePrefix("https://").substringBefore('/').substringBefore('.').ifBlank { "server" }
        McpServer("you", name, url)
    }
}

/** All MCP servers for a run: connects lazily (in parallel) and routes mcp__ tool calls. */
class McpHub(private val http: Http, servers: List<McpServer>) {
    val clients = servers.distinctBy { it.url }.map { McpClient(http, it) }
    @Volatile private var ready = false

    fun connectAll() {
        if (ready) return
        val threads = clients.map { c -> Thread { c.connect() }.apply { start() } }
        threads.forEach { it.join(25_000) }
        ready = true
    }

    fun tools(): List<McpTool> = clients.flatMap { it.tools }

    fun specs(): List<ToolSpec> = tools().map { t -> ToolSpec(t.exposed, "[MCP ${t.server}] ${t.description}".take(1000), t.schema) }

    fun owns(name: String) = name.startsWith("mcp__") && tools().any { it.exposed == name }

    fun call(exposed: String, args: JSONObject): String {
        for (c in clients) c.tools.firstOrNull { it.exposed == exposed }?.let { return c.call(it.name, args) }
        return "Unknown MCP tool $exposed"
    }

    fun status(): String = clients.joinToString("\n") { c ->
        "${c.server.name}: " + if (c.tools.isNotEmpty()) "${c.tools.size} tools" else if (c.error.isNotEmpty()) "error ${c.error.take(120)}" else "not connected"
    }
}
