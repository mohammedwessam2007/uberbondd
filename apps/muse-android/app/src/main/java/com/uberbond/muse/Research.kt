package com.uberbond.muse

import org.json.JSONObject
import java.net.URI
import java.net.URLEncoder
import java.util.concurrent.Callable
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/**
 * Muse's own research engine. A search source finds links; the phone itself then reads the pages
 * and follows the best links (a focused crawler), so the model gets far more real text than a
 * search API's snippets.
 *
 * Sources:
 *  web     Venice web search (about $0.01 per query, 10 results with snippets)
 *  papers  OpenAlex (250M+ scholarly works) and arXiv, free
 *  code    GitHub repositories, free
 *  news    GDELT, free (1 request / 5 s)
 *  forums  Hacker News, free
 *  wiki    Wikipedia, free
 *  plus Brave / SearXNG / Marginalia when you add a key or instance.
 * The crawler obeys robots.txt and never sends cookies or logs in.
 */
data class ResearchConfig(
    val braveKey: String = "", val searxUrl: String = "", val marginaliaKey: String = "",
    val webSearchModel: String = "z-ai-glm-5-3-flash",
)

class Research(
    private val http: Http = RealHttp,
    private val cloud: CloudClient? = null,
    private val cfg: ResearchConfig = ResearchConfig(),
    private val budget: Budget? = null,
) {
    companion object {
        val KINDS = listOf("web", "papers", "code", "news", "forums", "wiki")
        private fun enc(s: String) = URLEncoder.encode(s, "UTF-8")

        // ------------------------------------------------------------ parsers (pure)

        fun parseOpenAlex(json: String): List<WebResult> = runCatching {
            val arr = JSONObject(json).getJSONArray("results")
            (0 until arr.length()).map { i ->
                val w = arr.getJSONObject(i)
                val abs = w.optJSONObject("abstract_inverted_index")?.let(::invertAbstract).orEmpty()
                val url = w.optString("doi").takeIf { it.startsWith("http") } ?: w.optString("id")
                WebResult(w.optString("title"), url, abs.take(700), w.optInt("publication_year").takeIf { it > 0 }?.toString().orEmpty(),
                    "OpenAlex (${w.optInt("cited_by_count")} citations)")
            }
        }.getOrDefault(emptyList())

        fun invertAbstract(idx: JSONObject): String {
            val pos = sortedMapOf<Int, String>()
            idx.keys().forEach { word -> val a = idx.getJSONArray(word); for (k in 0 until a.length()) pos[a.getInt(k)] = word }
            return pos.values.joinToString(" ")
        }

        fun parseArxiv(xml: String): List<WebResult> =
            Regex("(?s)<entry>(.*?)</entry>").findAll(xml).map { e ->
                fun tag(t: String) = Regex("(?s)<$t[^>]*>(.*?)</$t>").find(e.groupValues[1])?.groupValues?.get(1)?.replace(Regex("\\s+"), " ")?.trim().orEmpty()
                WebResult(tag("title"), tag("id"), tag("summary").take(700), tag("published").take(10), "arXiv")
            }.filter { it.url.isNotBlank() }.toList()

        fun parseGithub(json: String): List<WebResult> = runCatching {
            val arr = JSONObject(json).getJSONArray("items")
            (0 until arr.length()).map { i ->
                val r = arr.getJSONObject(i)
                WebResult(r.optString("full_name"), r.optString("html_url"),
                    r.optString("description").takeIf { it != "null" }.orEmpty() + " (★${r.optInt("stargazers_count")})",
                    r.optString("pushed_at").take(10), "GitHub")
            }
        }.getOrDefault(emptyList())

        fun parseMarginalia(json: String): List<WebResult> = runCatching {
            val arr = JSONObject(json).getJSONArray("results")
            (0 until arr.length()).map { i ->
                val r = arr.getJSONObject(i); WebResult(r.optString("title"), r.optString("url"), r.optString("description"), "", "Marginalia")
            }
        }.getOrDefault(emptyList())

        // ------------------------------------------------------------ crawler helpers (pure)

        /** Paths disallowed for all crawlers ("User-agent: *" groups) in a robots.txt. */
        fun robotsDisallow(robots: String): List<String> {
            val out = mutableListOf<String>(); var applies = false; var inAgents = false
            for (raw in robots.lines()) {
                val line = raw.substringBefore('#').trim(); if (line.isEmpty()) continue
                val k = line.substringBefore(':').trim().lowercase(); val v = line.substringAfter(':', "").trim()
                when (k) {
                    "user-agent" -> { if (!inAgents) applies = false; inAgents = true; if (v == "*") applies = true }
                    "disallow" -> { inAgents = false; if (applies && v.isNotEmpty()) out += v }
                    else -> inAgents = false
                }
            }
            return out
        }

        fun allowed(path: String, disallow: List<String>) = disallow.none { rule ->
            val r = rule.removeSuffix("*"); if (r.endsWith("$")) path == r.dropLast(1) else path.startsWith(r)
        }

        /** (absolute url, anchor text) for every http(s) link in a page. */
        fun extractLinks(html: String, base: String): List<Pair<String, String>> {
            val b = runCatching { URI(base) }.getOrNull() ?: return emptyList()
            return Regex("""(?is)<a\s[^>]*href\s*=\s*["']([^"']+)["'][^>]*>(.*?)</a>""").findAll(html).mapNotNull { m ->
                val href = m.groupValues[1].trim().substringBefore('#'); if (href.isEmpty()) return@mapNotNull null
                val u = runCatching { b.resolve(href).toString() }.getOrNull() ?: return@mapNotNull null
                if (!u.startsWith("http")) null else u.substringBefore('#') to WebSearch.htmlToText(m.groupValues[2]).take(120)
            }.distinctBy { it.first }.toList()
        }

        private val SKIP = Regex("""(?i)\.(pdf|jpe?g|png|gif|webp|svg|zip|gz|mp4|mp3|css|js|ico|woff2?)(\?|$)|/(login|signin|signup|register|cart|account)\b""")

        fun linkScore(url: String, anchor: String, terms: Set<String>): Double {
            if (SKIP.containsMatchIn(url)) return -1.0
            val words = (anchor + " " + url.replace(Regex("[/_.?=&-]"), " ")).lowercase().split(Regex("[^\\p{L}\\p{N}]+")).toSet()
            return terms.count { it in words } + if (anchor.length > 15) 0.2 else 0.0
        }

        fun terms(focus: String) = focus.lowercase().split(Regex("[^\\p{L}\\p{N}]+")).filter { it.length > 2 }.toSet()

        fun format(results: List<WebResult>): String = if (results.isEmpty()) "No results." else
            results.mapIndexed { i, r ->
                "[${i + 1}] ${r.title}${if (r.date.isNotBlank()) " (${r.date})" else ""} — ${r.source}\n${r.url}\n${r.snippet.take(300)}"
            }.joinToString("\n\n")
    }

    // ------------------------------------------------------------ search

    private fun getJson(url: String, headers: Map<String, String> = emptyMap()) = http.get(url, headers)?.takeIf { it.first in 200..299 }?.second

    fun webSearch(q: String): List<WebResult> {
        val c = cloud?.takeIf { it.isVenice } ?: return emptyList()
        val r = c.chat(cfg.webSearchModel, listOf(ChatMsg("user", q)), maxTokens = 1, reasoningEffort = "low", webSearch = true, budget = budget)
        return r.citations
    }

    fun search(query: String, kinds: Collection<String>): List<WebResult> {
        val q = query.trim().take(250); val k = kinds.ifEmpty { listOf("web") }.toSet()
        val jobs = buildList<() -> List<WebResult>> {
            if ("web" in k) {
                add { webSearch(q) }
                if (cfg.braveKey.isNotBlank()) add { getJson("https://api.search.brave.com/res/v1/web/search?count=8&q=${enc(q)}", mapOf("X-Subscription-Token" to cfg.braveKey, "Accept" to "application/json"))?.let(WebSearch::parseBrave).orEmpty() }
                if (cfg.searxUrl.isNotBlank()) add { getJson(cfg.searxUrl.trimEnd('/') + "/search?format=json&q=${enc(q)}")?.let(WebSearch::parseSearx).orEmpty() }
                if (cfg.marginaliaKey.isNotBlank()) add { getJson("https://api2.marginalia-search.com/search?count=8&query=${enc(q)}", mapOf("API-Key" to cfg.marginaliaKey))?.let(::parseMarginalia).orEmpty() }
            }
            if ("papers" in k) {
                add { getJson("https://api.openalex.org/works?per-page=6&search=${enc(q)}&select=id,title,publication_year,doi,cited_by_count,abstract_inverted_index")?.let(::parseOpenAlex).orEmpty() }
                add { getJson("https://export.arxiv.org/api/query?max_results=5&sortBy=relevance&search_query=all:${enc(q)}")?.let(::parseArxiv).orEmpty() }
            }
            if ("code" in k) add { getJson("https://api.github.com/search/repositories?per_page=6&q=${enc(q)}", mapOf("Accept" to "application/vnd.github+json"))?.let(::parseGithub).orEmpty() }
            if ("news" in k) add { WebSearch.news(q) }
            if ("forums" in k) add { WebSearch.hackerNews(q) }
            if ("wiki" in k) add { WebSearch.wikipedia(q) }
        }
        val pool = Executors.newFixedThreadPool(jobs.size.coerceIn(1, 8))
        return try {
            pool.invokeAll(jobs.map { j -> Callable { runCatching { j() }.getOrDefault(emptyList()) } }, 60, TimeUnit.SECONDS)
                .flatMap { f -> runCatching { f.get() }.getOrDefault(emptyList()) }
                .filter { it.url.isNotBlank() }.distinctBy { it.url.trimEnd('/') }
        } finally { pool.shutdownNow() }
    }

    // ------------------------------------------------------------ reading and crawling

    private val robotsCache = ConcurrentHashMap<String, List<String>>()

    fun robotsAllows(url: String): Boolean {
        val u = runCatching { URI(url) }.getOrNull() ?: return false
        val host = "${u.scheme}://${u.host}${if (u.port > 0) ":${u.port}" else ""}"
        val rules = robotsCache.getOrPut(host) {
            http.get("$host/robots.txt", maxBytes = 200_000, timeoutMs = 6000)?.takeIf { it.first in 200..299 }?.second?.let(::robotsDisallow).orEmpty()
        }
        return allowed((u.rawPath ?: "/").ifEmpty { "/" }, rules)
    }

    /** Fetches a page and returns (passages focused on [focus], raw html) or null. */
    fun fetch(url: String, focus: String, budgetChars: Int = 4000): Pair<String, String>? {
        if (!url.startsWith("http")) return null
        val (code, html) = http.get(url, maxBytes = 3_000_000, timeoutMs = 10_000) ?: return null
        if (code !in 200..299) return null
        val text = if (html.trimStart().startsWith("<")) WebSearch.htmlToText(html) else html
        return WebSearch.selectPassages(text, focus, budgetChars).ifBlank { null }?.let { it to html }
    }

    fun read(url: String, focus: String, budgetChars: Int = 4000): String = fetch(url, focus, budgetChars)?.first ?: "Could not read $url"

    /**
     * Focused crawl: starts at [start], follows the links whose text/URL best match [focus]
     * (best-first), stays on the same site unless [anywhere], obeys robots.txt.
     */
    fun crawl(start: String, focus: String, maxPages: Int = 8, anywhere: Boolean = false, perPage: Int = 1500): List<Pair<String, String>> {
        val t = terms(focus); val startHost = runCatching { URI(start).host }.getOrNull() ?: return emptyList()
        val seen = HashSet<String>(); val out = mutableListOf<Pair<String, String>>()
        val queue = java.util.PriorityQueue<Pair<Double, String>>(compareByDescending { it.first })
        queue += 100.0 to start
        while (queue.isNotEmpty() && out.size < maxPages.coerceIn(1, 25)) {
            if (budget?.exhausted == true) break
            val (_, url) = queue.poll()
            if (!seen.add(url.trimEnd('/')) || !robotsAllows(url)) continue
            val page = fetch(url, focus, perPage) ?: continue
            out += url to page.first
            for ((link, anchor) in extractLinks(page.second, url)) {
                val host = runCatching { URI(link).host }.getOrNull() ?: continue
                if (!anywhere && host != startHost) continue
                val s = linkScore(link, anchor, t)
                if (s > 0 && link.trimEnd('/') !in seen) queue += s to link
            }
        }
        return out
    }
}
