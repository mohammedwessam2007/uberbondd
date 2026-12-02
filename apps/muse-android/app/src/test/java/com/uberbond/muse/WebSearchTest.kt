package com.uberbond.muse

import org.junit.Assert.*
import org.junit.Assume.assumeTrue
import org.junit.Test
import java.time.LocalDate

class WebSearchTest {
    private fun res(name: String) = javaClass.classLoader!!.getResource(name)!!.readText()

    @Test fun decisionParsing() {
        assertEquals("Amazon Ergo release", WebSearch.parseDecision("SEARCH: Amazon Ergo release"))
        assertEquals("سعر الذهب اليوم", WebSearch.parseDecision("\n  **search: سعر الذهب اليوم**\nextra"))
        assertEquals("x", WebSearch.parseDecision("SEARCH - \"x\""))
        assertNull(WebSearch.parseDecision("NO_SEARCH"))
        assertNull(WebSearch.parseDecision("Sure! Let me think about it"))
        assertNull(WebSearch.parseDecision("SEARCH:   "))
        assertNull(WebSearch.parseDecision(""))
        assertEquals("fusion news 2026", WebSearch.parseDecision("<think>\nIt is recent. SEARCH: wrong\n</think>\n\nSEARCH: fusion news 2026"))
        assertEquals("q", WebSearch.parseDecision("Okay.\nSEARCH: q"))
        assertNull(WebSearch.parseDecision("NO_SEARCH\nSEARCH: q"))
        assertNull(WebSearch.parseDecision("<think>unfinished thinking SEARCH: q"))
    }

    @Test fun decisionPromptCarriesDateAndMessage() {
        val t = WebSearch.decisionPrompt("what's new in fusion?", LocalDate.of(2026, 12, 2))
        assertTrue(t.last().content.contains("2026-12-02") && t.last().content.contains("what's new in fusion?"))
    }

    @Test fun realHackerNewsResponse() {
        val r = WebSearch.parseHackerNews(res("hn.json"))
        assertEquals(3, r.size)
        assertTrue(r[0].title.contains("Amazon Ergo"))
        assertTrue(r.all { it.url.startsWith("https://") && it.date.startsWith("2026-12-01") })
    }

    @Test fun realWikipediaSearchResponse() {
        assertEquals("Mistral AI", WebSearch.parseWikiSearch(res("wiki_search.json")).first())
    }

    @Test fun wikipediaExtractsGdeltBraveSearxShapes() {
        val wiki = WebSearch.parseWikiExtracts("""{"query":{"pages":[{"title":"Mistral AI","extract":"Mistral AI is a French company."},{"title":"Empty","extract":""}]}}""", "en")
        assertEquals(listOf("https://en.wikipedia.org/wiki/Mistral_AI"), wiki.map { it.url })
        val g = WebSearch.parseGdelt("""{"articles":[{"url":"https://n.example/a","title":"T","seendate":"20261201T174500Z","domain":"n.example"}]}""")
        assertEquals("2026-12-01", g.single().date); assertEquals("n.example", g.single().source)
        val b = WebSearch.parseBrave("""{"web":{"results":[{"title":"<strong>Ergo</strong> &amp; more","url":"https://b.example","description":"d","age":"1 day ago"}]}}""")
        assertEquals("Ergo & more", b.single().title)
        val s = WebSearch.parseSearx("""{"results":[{"title":"S","url":"https://s.example","content":"c","publishedDate":"2026-11-30T10:00:00"}]}""")
        assertEquals("2026-11-30", s.single().date)
        assertTrue(WebSearch.parseGdelt("Please limit requests to one every 5 seconds").isEmpty())
        assertTrue(WebSearch.parseBrave("not json").isEmpty())
    }

    @Test fun htmlToTextDropsChromeAndDecodes() {
        val html = """<html><head><style>.x{}</style><script>var secret=1</script></head><body>
            <nav>Home | About</nav><h1>Amazon&nbsp;Ergo</h1><p>1.1 trillion &amp; 55B active &#8212; open&#x2d;weights.</p>
            <footer>© corp</footer></body></html>"""
        val t = WebSearch.htmlToText(html)
        assertFalse(t.contains("secret") || t.contains("Home | About") || t.contains("© corp") || t.contains("<"))
        assertTrue(t.contains("Amazon Ergo")); assertTrue(t.contains("1.1 trillion & 55B active — open-weights."))
    }

    @Test fun passageSelectionPrefersRelevantAndKeepsOrderAndBudget() {
        val filler = "Cookies and newsletter signup text that has nothing to do with the topic at all, really."
        val text = listOf(filler, "Ergo has 1.1 trillion parameters with 55 billion active per token in its experts.", filler,
            "Pricing for Ergo on Bedrock is one dollar input and three dollars output per million tokens.", filler).joinToString("\n")
        val out = WebSearch.selectPassages(text, "Ergo parameters pricing", 200)
        assertTrue(out.length <= 200)
        assertTrue(out.contains("1.1 trillion"))
        val all = WebSearch.selectPassages(text, "Ergo parameters pricing", 10_000)
        assertTrue(all.indexOf("1.1 trillion") < all.indexOf("Pricing"))
    }

    @Test fun augmentPutsEvidenceBeforeRequestAndSkipsWhenEmpty() {
        val ctx = WebContext("q", listOf(WebResult("T", "https://x", "", "2026-12-01", "HN")), "[1] T (2026-12-01): https://x\nbody")
        val a = WebSearch.augment("Topic: z", ctx, LocalDate.of(2026, 12, 2))
        assertTrue(a.indexOf("[1] T") < a.indexOf("Topic: z") && a.contains("trust them"))
        assertEquals("Topic: z", WebSearch.augment("Topic: z", ctx.copy(sources = emptyList()), LocalDate.now()))
        assertEquals("[1] T (d): u\nb", WebSearch.formatContext(listOf(WebResult("T", "u", "", "d", "s") to "b")))
    }

    @Test fun nonHttpUrlsAreNeverFetched() {
        assertNull(WebSearch.readPage("file:///data/data/com.uberbond.muse/files/vault.json", "x", 100))
        assertNull(WebSearch.readPage("content://x", "x", 100))
    }

    /** Live network check; run with -PmuseLive=true. */
    @Test fun liveHackerNewsAndPageRead() {
        assumeTrue(System.getProperty("museLive") == "true")
        val hits = WebSearch.hackerNews("Amazon Ergo")
        assertTrue(hits.isNotEmpty())
        val page = WebSearch.readPage("https://www.aboutamazon.com/amazon-ergo", "Ergo trillion parameters", 2000)
        println("LIVE page passage: " + page?.take(300))
        assertTrue(page != null && page.contains("trillion"))
    }
}
