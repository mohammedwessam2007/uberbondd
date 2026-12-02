package com.uberbond.muse

import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.time.LocalDate

/**
 * The ONLY code in Muse that touches the network.
 *
 * What leaves the phone: the search query (to the enabled search sources) and plain GET requests
 * for the result pages, exactly like opening them in a browser. Nothing else: no ideas, vault,
 * conversation, model output, identifiers or analytics.
 *
 * Sources: Wikipedia API, GDELT news API (max 1 request / 5 s), Hacker News Algolia API, plus
 * optional Brave Search (your own key) or your own SearXNG instance. Search engines that answer
 * automated requests with a CAPTCHA are deliberately not used.
 */
data class WebResult(val title: String, val url: String, val snippet: String, val date: String, val source: String)

data class WebContext(val query: String, val sources: List<WebResult>, val text: String)

data class WebConfig(
    val braveKey: String = "",
    val searxUrl: String = "",
    val useWikipedia: Boolean = true,
    val useNews: Boolean = true,
    val useHackerNews: Boolean = true,
    val pagesToRead: Int = 3,
    val budgetChars: Int = 5000,
)

object WebSearch {
    private const val UA = "Mozilla/5.0 (Linux; Android 16) MuseApp/1.1 (private brainstorming app)"
    private const val MAX_PAGE_BYTES = 3_000_000
    @Volatile private var lastGdelt = 0L

    // ------------------------------------------------------------------ deciding

    fun decisionPrompt(userText: String, today: LocalDate): List<Turn> = listOf(
        Turn("system", "You decide whether a question needs a web search. Reply with exactly one line and nothing else."),
        Turn("user", """Today is $today. Your built-in knowledge is frozen at your training date: it may be outdated, wrong about things that changed, or missing new things entirely.

Message: "${userText.take(1500)}"

If answering well needs current or specific factual information (news, recent releases, prices, people, companies, events, laws, statistics, anything that may have changed or that you might not know), reply:
SEARCH: <a short web search query>
If it is pure imagination or opinion that needs no facts, reply:
NO_SEARCH"""),
    )

    /** Parses the model's one-line decision. Returns the query, or null for no search. */
    fun parseDecision(output: String): String? {
        // Reasoning models may "think" first; ignore that and take the first decision line.
        val cleaned = output.replace(Regex("(?s)<think>.*?(</think>|$)"), "")
        for (raw in cleaned.lines()) {
            val line = raw.trim().trim('*', '`', '"')
            if (line.startsWith("NO_SEARCH", ignoreCase = true)) return null
            val m = Regex("""^SEARCH\s*[:：-]\s*(.+)$""", RegexOption.IGNORE_CASE).find(line) ?: continue
            return m.groupValues[1].trim().trim('"', '\'', '`').take(200).ifBlank { null }
        }
        return null
    }

    // ------------------------------------------------------------------ HTTP

    fun httpGet(url: String, headers: Map<String, String> = emptyMap(), maxBytes: Int = 1_000_000, timeoutMs: Int = 9000): String? = try {
        val c = URL(url).openConnection() as HttpURLConnection
        c.connectTimeout = timeoutMs; c.readTimeout = timeoutMs
        c.instanceFollowRedirects = true
        c.setRequestProperty("User-Agent", UA)
        c.setRequestProperty("Accept-Language", "en,ar;q=0.8")
        headers.forEach { (k, v) -> c.setRequestProperty(k, v) }
        if (c.responseCode !in 200..299) null else c.inputStream.use { input ->
            val out = ByteArrayOutputStream()
            val buf = ByteArray(64 * 1024)
            while (out.size() < maxBytes) {
                val n = input.read(buf); if (n < 0) break
                out.write(buf, 0, n)
            }
            out.toString(Charsets.UTF_8.name())
        }
    } catch (_: Exception) { null }

    private fun enc(s: String) = URLEncoder.encode(s, "UTF-8")

    fun hasArabic(s: String) = s.any { it in '؀'..'ۿ' }

    // ------------------------------------------------------------------ parsers (pure, unit-tested)

    fun parseWikiSearch(json: String): List<String> = runCatching {
        val arr = JSONObject(json).getJSONObject("query").getJSONArray("search")
        (0 until arr.length()).map { arr.getJSONObject(it).getString("title") }
    }.getOrDefault(emptyList())

    fun parseWikiExtracts(json: String, lang: String): List<WebResult> = runCatching {
        val pages = JSONObject(json).getJSONObject("query").getJSONArray("pages")
        (0 until pages.length()).mapNotNull {
            val p = pages.getJSONObject(it)
            val ex = p.optString("extract")
            if (ex.isBlank()) null else WebResult(p.getString("title"),
                "https://$lang.wikipedia.org/wiki/" + p.getString("title").replace(' ', '_'), ex, "", "Wikipedia")
        }
    }.getOrDefault(emptyList())

    fun parseGdelt(json: String): List<WebResult> = runCatching {
        val arr = JSONObject(json).getJSONArray("articles")
        (0 until arr.length()).map {
            val a = arr.getJSONObject(it)
            val d = a.optString("seendate")
            WebResult(a.getString("title"), a.getString("url"), "", if (d.length >= 8) "${d.substring(0, 4)}-${d.substring(4, 6)}-${d.substring(6, 8)}" else "", a.optString("domain", "news"))
        }
    }.getOrDefault(emptyList())

    fun parseHackerNews(json: String): List<WebResult> = runCatching {
        val arr = JSONObject(json).getJSONArray("hits")
        (0 until arr.length()).mapNotNull {
            val h = arr.getJSONObject(it)
            val url = h.optString("url").ifBlank { "https://news.ycombinator.com/item?id=" + h.optString("objectID") }
            WebResult(h.optString("title"), url, h.optString("story_text"), h.optString("created_at").take(10), "Hacker News")
        }
    }.getOrDefault(emptyList())

    fun parseBrave(json: String): List<WebResult> = runCatching {
        val arr = JSONObject(json).getJSONObject("web").getJSONArray("results")
        (0 until arr.length()).map {
            val r = arr.getJSONObject(it)
            WebResult(htmlToText(r.getString("title")), r.getString("url"), htmlToText(r.optString("description")), r.optString("age"), "Brave")
        }
    }.getOrDefault(emptyList())

    fun parseSearx(json: String): List<WebResult> = runCatching {
        val arr = JSONObject(json).getJSONArray("results")
        (0 until arr.length()).map {
            val r = arr.getJSONObject(it)
            WebResult(r.optString("title"), r.getString("url"), r.optString("content"), r.optString("publishedDate").take(10), "SearXNG")
        }
    }.getOrDefault(emptyList())

    private val ENTITIES = mapOf("&amp;" to "&", "&lt;" to "<", "&gt;" to ">", "&quot;" to "\"", "&#39;" to "'", "&apos;" to "'", "&nbsp;" to " ")

    /** Readable text from HTML: drops scripts/styles/navigation, tags and entities. */
    fun htmlToText(html: String): String {
        var s = html.replace(Regex("(?is)<(script|style|noscript|svg|nav|header|footer|form|aside)\\b[^>]*>.*?</\\1>"), " ")
        s = s.replace(Regex("(?i)<(br|p|div|li|h[1-6]|tr|section|article)\\b[^>]*>"), "\n")
        s = s.replace(Regex("(?s)<[^>]+>"), " ")
        ENTITIES.forEach { (k, v) -> s = s.replace(k, v) }
        s = s.replace(Regex("&#(\\d+);")) { m -> m.groupValues[1].toIntOrNull()?.let { String(Character.toChars(it)) } ?: "" }
        s = s.replace(Regex("&#x([0-9a-fA-F]+);")) { m -> m.groupValues[1].toIntOrNull(16)?.let { String(Character.toChars(it)) } ?: "" }
        return s.lines().map { it.replace(Regex("[ \\t\\u00A0]+"), " ").trim() }.filter { it.isNotEmpty() }.joinToString("\n")
    }

    /** Keeps the paragraphs that share the most words with the query, in original order. */
    fun selectPassages(text: String, query: String, budget: Int): String {
        val terms = query.lowercase().split(Regex("[^\\p{L}\\p{N}]+")).filter { it.length > 2 }.toSet()
        val paras = text.split("\n").map { it.trim() }.filter { it.length >= 60 }
        if (paras.isEmpty()) return text.take(budget)
        val scored = paras.mapIndexed { i, p ->
            val words = p.lowercase().split(Regex("[^\\p{L}\\p{N}]+")).toSet()
            Triple(i, p, terms.count { it in words } + (if (i < 3) 0.5 else 0.0))
        }
        val chosen = mutableListOf<Pair<Int, String>>()
        var used = 0
        for ((i, p, _) in scored.sortedByDescending { it.third }) {
            if (used >= budget) break
            val piece = p.take(budget - used)
            chosen += i to piece; used += piece.length + 1
        }
        return chosen.sortedBy { it.first }.joinToString("\n") { it.second }
    }

    // ------------------------------------------------------------------ live search (network)

    fun wikipedia(query: String): List<WebResult> {
        val lang = if (hasArabic(query)) "ar" else "en"
        val titles = httpGet("https://$lang.wikipedia.org/w/api.php?action=query&list=search&format=json&srlimit=2&srsearch=${enc(query)}")
            ?.let(::parseWikiSearch).orEmpty()
        if (titles.isEmpty()) return emptyList()
        return httpGet("https://$lang.wikipedia.org/w/api.php?action=query&prop=extracts&explaintext=1&exchars=4000&format=json&formatversion=2&titles=${enc(titles.joinToString("|"))}")
            ?.let { parseWikiExtracts(it, lang) }.orEmpty()
    }

    fun news(query: String): List<WebResult> {
        val wait = lastGdelt + 5200 - System.currentTimeMillis()
        if (wait > 0) Thread.sleep(wait)
        lastGdelt = System.currentTimeMillis()
        return httpGet("https://api.gdeltproject.org/api/v2/doc/doc?mode=artlist&format=json&maxrecords=8&sort=hybridrel&timespan=3months&query=${enc(query)}")
            ?.let(::parseGdelt).orEmpty()
    }

    fun hackerNews(query: String): List<WebResult> =
        httpGet("https://hn.algolia.com/api/v1/search?tags=story&hitsPerPage=5&query=${enc(query)}")?.let(::parseHackerNews).orEmpty()

    fun brave(query: String, key: String): List<WebResult> =
        httpGet("https://api.search.brave.com/res/v1/web/search?count=8&q=${enc(query)}", mapOf("X-Subscription-Token" to key, "Accept" to "application/json"))
            ?.let(::parseBrave).orEmpty()

    fun searx(query: String, base: String): List<WebResult> =
        httpGet(base.trimEnd('/') + "/search?format=json&q=${enc(query)}")?.let(::parseSearx).orEmpty()

    fun readPage(url: String, query: String, budget: Int): String? {
        if (!url.startsWith("https://") && !url.startsWith("http://")) return null
        val html = httpGet(url, maxBytes = MAX_PAGE_BYTES, timeoutMs = 8000) ?: return null
        return selectPassages(htmlToText(html), query, budget).ifBlank { null }
    }

    /** Runs the enabled sources, reads the best pages and builds the context block for the model. */
    fun gather(query: String, cfg: WebConfig): WebContext {
        val web = mutableListOf<WebResult>()
        if (cfg.braveKey.isNotBlank()) web += brave(query, cfg.braveKey)
        if (cfg.searxUrl.isNotBlank()) web += searx(query, cfg.searxUrl)
        if (cfg.useNews) web += news(query)
        if (cfg.useHackerNews) web += hackerNews(query)
        val wiki = if (cfg.useWikipedia) wikipedia(query) else emptyList()

        val seen = HashSet<String>()
        val candidates = web.filter { seen.add(it.url) }
        val perPage = cfg.budgetChars / (cfg.pagesToRead + if (wiki.isEmpty()) 0 else 1).coerceAtLeast(1)
        val read = mutableListOf<Pair<WebResult, String>>()
        for (r in candidates) {
            if (read.size >= cfg.pagesToRead) break
            val body = readPage(r.url, query, perPage) ?: r.snippet.takeIf { it.isNotBlank() } ?: continue
            read += r to body
        }
        wiki.firstOrNull()?.let { read += it to selectPassages(it.snippet, query, perPage) }
        return WebContext(query, read.map { it.first }, formatContext(read))
    }

    fun formatContext(read: List<Pair<WebResult, String>>): String = read.mapIndexed { i, (r, body) ->
        val date = if (r.date.isNotBlank()) " (${r.date})" else ""
        "[${i + 1}] ${r.title}$date: ${r.url}\n${body.trim()}"
    }.joinToString("\n\n")

    /** Prepends fresh web evidence to the user's request. */
    fun augment(userContent: String, ctx: WebContext, today: LocalDate): String =
        if (ctx.sources.isEmpty()) userContent else """Web search done just now ($today) for "${ctx.query}". These results are more current than your training; when they conflict with what you remember, trust them. Cite them as [1], [2]… where you use them, and say plainly if they don't answer something.

${ctx.text}

---
$userContent"""
}
