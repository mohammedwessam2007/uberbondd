package com.uberbond.muse

import kotlin.random.Random

/**
 * Evolve: on-device quality-diversity search for ideas.
 *
 * 1. Seed with Verbalized Sampling: the model lists ideas together with how likely a typical AI
 *    would propose them, and keeps only the tails (Zhang et al., ICML 2026: 1.6-2.1x more diverse).
 * 2. A harsh judge (low temperature) scores Originality / Value / Coherence.
 * 3. An archive culls near-duplicates; diverse elites are selected (guards against diversity collapse).
 * 4. Children: mostly LOCAL mutations of elites (novelty pays off when search stays localized),
 *    plus a few far crossovers through a random distant domain.
 * 5. After the last generation the elites are ranked and the champion is developed in depth.
 * All of it runs with the on-phone model; nothing here touches the network.
 */
data class Idea(val name: String, val text: String, val origin: String = "seed",
                val o: Int = 0, val v: Int = 0, val c: Int = 0, val gen: Int = 0,
                /** Web prior-art verdict: "", NEW, PARTIAL or EXISTS (with a short note). */
                val prior: String = "") {
    val score: Double get() = 0.5 * o + 0.3 * v + 0.2 * c
    val scored: Boolean get() = o > 0
}

data class EvolveConfig(val generations: Int = 4, val population: Int = 8, val elites: Int = 4)

typealias Llm = suspend (turns: List<Turn>, sampling: Sampling, maxTokens: Int) -> String

object Evolve {
    val JUDGE_SAMPLING = Sampling(0.3f, 0.05f, 1f, 0f, 0.1f, 1.0f, 0f)

    /**
     * Mechanism-level mutation operators. v1 used scale/time-travel operators, and the bench showed they
     * push small models into sci-fi (space mirrors, interstellar sports). These operators change HOW an
     * idea creates value while keeping it buildable today.
     */
    val OPERATORS = listOf(
        "make the person who currently pays become the one who gets paid",
        "build it on a waste stream or idle asset nobody prices yet",
        "delete the most expensive step entirely",
        "steal the business model of an unrelated industry",
        "make it work for the poorest possible user",
        "turn a hidden daily annoyance into the product itself",
        "make it only work between two strangers",
        "invert the timing: before instead of after (or after instead of before)",
        "use a law, rule, ritual or bureaucracy as the engine",
        "make the usual failure mode the feature",
        "make it only possible in one specific city, culture or community",
        "shrink it to something one person could start this week",
        "remove the screen: no app, no website",
        "give it to the people who hate the current solution",
    )

    const val GROUNDING = """Rules for every idea:
- It must rest on a real, specific mechanism, behaviour, fact, law or market that exists today. Name it.
- It must be buildable or testable with today's technology. No sci-fi technology.
- Not a generic app, platform, marketplace or subscription unless the twist lives somewhere else.
- Specific beats grand: name who exactly, where exactly, how money or value actually moves."""

    /** Step 0: mine real, little-known mechanisms as collision fuel (works offline from the model's own knowledge). */
    fun minePrompt(topic: String, domains: List<String>, persona: String) = listOf(
        Turn("system", persona),
        Turn("user", """Topic: $topic

Before brainstorming, collect raw material. For each field below, give 2 real, little-known mechanisms or facts (how something actually works, with specifics: numbers, names, places). Avoid the famous textbook examples.
Fields: ${domains.joinToString(", ")}, plus 2 surprising real facts about the topic itself.
Format: - [field] fact"""),
    )

    private val STOP = setOf("the", "a", "an", "and", "or", "of", "to", "in", "on", "for", "with", "that", "this", "it",
        "is", "are", "be", "by", "as", "at", "from", "into", "its", "their", "your", "you", "they", "which", "who", "how", "what",
        "can", "will", "so", "but", "not", "no", "all", "each", "every", "more", "less", "than", "then", "when", "where", "like")

    // ------------------------------------------------------------ prompts

    fun seedPrompt(topic: String, n: Int, persona: String, evidence: String = "", material: String = "") = listOf(
        Turn("system", persona),
        Turn("user", """${if (evidence.isNotBlank()) "$evidence\n---\n" else ""}${if (material.isNotBlank()) "Raw material (real mechanisms to steal from):\n$material\n---\n" else ""}Topic: $topic

Generate $n ideas. For each, estimate p = the probability that a typical AI assistant would propose this exact idea (0 to 1).
Sample from the TAILS: only include ideas with p < 0.05. Obvious ideas are worthless here. Use the raw material where it sparks something.
$GROUNDING
Format exactly, one per line:
1. **Name** — how it works in one or two sentences (p=0.02)"""),
    )

    fun judgePrompt(topic: String, ideas: List<Idea>) = listOf(
        Turn("system", "You are a harsh, honest judge of ideas. Most ideas deserve 4 to 6. Reserve 9 and 10 for things that would genuinely shock an expert. If you have seen this idea or a close variant before, originality is at most 4. Science fiction that cannot be built today gets coherence at most 3. Vague 'an app that...' ideas get value at most 4."),
        Turn("user", """Topic: $topic

${ideas.mapIndexed { i, x -> "${i + 1}. ${x.name}: ${x.text}" }.joinToString("\n")}

Score every idea:
O = originality (10 = nothing like it exists anywhere)
V = value if it worked (10 = changes lives or makes a fortune)
C = coherence (10 = the mechanism clearly works and could be built today)
Reply ONLY with one line per idea, like:
1: O=7 V=6 C=8"""),
    )

    fun breedPrompt(topic: String, elites: List<Idea>, n: Int, persona: String, rnd: Random, customDomains: String): Pair<List<Turn>, List<String>> {
        val far = maxOf(1, n / 4)
        val local = n - far
        val ops = (1..local).map { OPERATORS.random(rnd) }
        val domains = (1..far).map { Prompts.allDomains(customDomains).random(rnd) }
        val plan = buildList {
            ops.forEachIndexed { i, op -> add("Child ${i + 1}: mutate parent #${(i % elites.size) + 1} with \"$op\" (stay close to the parent's core insight)") }
            domains.forEachIndexed { i, d ->
                val a = rnd.nextInt(elites.size); val b = (a + 1 + rnd.nextInt(maxOf(1, elites.size - 1))) % elites.size
                add("Child ${local + i + 1}: cross parents #${a + 1} and #${b + 1} through a real mechanism stolen from $d (name the mechanism)")
            }
        }
        val turns = listOf(
            Turn("system", persona),
            Turn("user", """Topic: $topic

Parents (the strongest ideas so far):
${elites.mapIndexed { i, x -> "#${i + 1} ${x.name}: ${x.text}" }.joinToString("\n")}

Breed $n children that are MORE original than their parents, following this plan:
${plan.joinToString("\n")}

$GROUNDING

Format exactly, one per line:
1. **Name** — how it works in one or two sentences"""),
        )
        return turns to (ops.map { "mutate: $it" } + domains.map { "cross via $it" })
    }

    fun rankPrompt(topic: String, ideas: List<Idea>) = listOf(
        Turn("system", "You are a harsh, honest judge of ideas."),
        Turn("user", """Topic: $topic

${ideas.mapIndexed { i, x -> "${i + 1}. ${x.name}: ${x.text}" }.joinToString("\n")}

Rank these from most to least groundbreaking (original AND worth doing). Reply ONLY with the numbers in order, like: 3, 1, 4, 2"""),
    )

    fun priorArtPrompt(idea: Idea, results: String) = listOf(
        Turn("system", "You check whether ideas already exist. Be strict and honest."),
        Turn("user", """Idea: ${idea.name}: ${idea.text}

Web search results for it:
$results

Does this idea (or something very close) already exist? Reply with one line starting with EXISTS, PARTIAL or NEW, then a few words naming what exists, e.g.:
PARTIAL - similar to X, but nobody does the Y part"""),
    )

    /** Invented names are useless as queries; search the idea's content words instead. */
    fun searchQuery(x: Idea) = words(x.text).take(8).joinToString(" ")

    fun parsePriorArt(out: String): String {
        val l = out.replace(Regex("(?s)<think>.*?(</think>|$)"), "").lines().map { it.trim().trim('*') }.firstOrNull { it.isNotEmpty() } ?: return ""
        val v = Regex("""^(EXISTS|PARTIAL|NEW)\b""", RegexOption.IGNORE_CASE).find(l)?.value?.uppercase() ?: return ""
        return (v + " " + l.drop(v.length).trim(' ', '-', ':', '—')).trim().take(160)
    }

    fun developPrompt(topic: String, champion: Idea, persona: String) = listOf(
        Turn("system", persona),
        Turn("user", """Topic: $topic
Winning idea after ${champion.gen} generations of evolution: **${champion.name}** — ${champion.text}

Develop it: the core insight in one line; how it actually works; why nobody has done it; the first experiment you could run this week for almost no money; the strongest reason it could fail; and a wilder version for later."""),
    )

    // ------------------------------------------------------------ parsing

    private val IDEA_LINE = Regex("""^\s*(\d{1,2})[.)]\s*(?:\*\*(.+?)\*\*|([^—:\-–]{2,80}?))\s*[—–:\-]+\s*(.+?)\s*$""")
    private val P_TAIL = Regex("""\s*\(\s*p\s*[=≈~]\s*[0-9.]+\s*\)\s*$""", RegexOption.IGNORE_CASE)

    fun parseIdeas(out: String, origins: List<String> = emptyList(), gen: Int = 0): List<Idea> =
        out.replace(Regex("(?s)<think>.*?(</think>|$)"), "").lines().mapNotNull { line ->
            val m = IDEA_LINE.find(line) ?: return@mapNotNull null
            val idx = m.groupValues[1].toInt() - 1
            val name = (m.groupValues[2].ifBlank { m.groupValues[3] }).trim().trim('*', ' ')
            val text = m.groupValues[4].replace(P_TAIL, "").trim().trim('*', ' ')
            if (name.isEmpty() || text.length < 15) null
            else Idea(name.take(80), text.take(400), origins.getOrElse(idx) { "seed" }, gen = gen)
        }

    private val SCORE_LINE = Regex("""^\s*(\d{1,2})\s*[:.)]\s*O\s*=\s*(\d{1,2})\D+V\s*=\s*(\d{1,2})\D+C\s*=\s*(\d{1,2})""", RegexOption.IGNORE_CASE)

    fun applyScores(ideas: List<Idea>, out: String): List<Idea> {
        val scores = HashMap<Int, Triple<Int, Int, Int>>()
        out.replace(Regex("(?s)<think>.*?(</think>|$)"), "").lines().forEach { l ->
            SCORE_LINE.find(l)?.let { m ->
                fun g(i: Int) = m.groupValues[i].toInt().coerceIn(1, 10)
                scores[m.groupValues[1].toInt() - 1] = Triple(g(2), g(3), g(4))
            }
        }
        return ideas.mapIndexed { i, x -> scores[i]?.let { (o, v, c) -> x.copy(o = o, v = v, c = c) } ?: x }
    }

    fun parseRanking(out: String, n: Int): List<Int> {
        val seen = LinkedHashSet<Int>()
        Regex("""\d+""").findAll(out.replace(Regex("(?s)<think>.*?(</think>|$)"), "")).forEach {
            val k = it.value.toInt() - 1
            if (k in 0 until n) seen += k
        }
        (0 until n).forEach { seen += it }
        return seen.toList()
    }

    // ------------------------------------------------------------ diversity

    fun words(s: String) = s.lowercase().split(Regex("[^\\p{L}\\p{N}]+")).filter { it.length > 2 && it !in STOP }.toSet()

    fun similarity(a: Idea, b: Idea): Double {
        val x = words(a.name + " " + a.text); val y = words(b.name + " " + b.text)
        if (x.isEmpty() || y.isEmpty()) return 0.0
        return x.intersect(y).size.toDouble() / x.union(y).size
    }

    /** Adds ideas that are not near-duplicates of anything already archived. Returns (archive, culled count). */
    fun admit(archive: List<Idea>, incoming: List<Idea>, threshold: Double = 0.45): Pair<List<Idea>, Int> {
        val out = archive.toMutableList(); var culled = 0
        for (x in incoming) if (out.any { similarity(it, x) >= threshold }) culled++ else out += x
        return out to culled
    }

    /** Best-scoring ideas that are also different from each other; incoherent ideas are dropped. */
    fun selectElites(archive: List<Idea>, k: Int, maxSim: Double = 0.3): List<Idea> {
        val pool = archive.filter { it.scored && it.c >= 4 }.sortedByDescending { it.score }
        val chosen = mutableListOf<Idea>()
        for (x in pool) { if (chosen.size >= k) break; if (chosen.none { similarity(it, x) > maxSim }) chosen += x }
        for (x in pool) { if (chosen.size >= k) break; if (x !in chosen) chosen += x }
        return chosen
    }

    // ------------------------------------------------------------ the loop

    data class Result(val ranked: List<Idea>, val champion: Idea?, val development: String, val archiveSize: Int, val culled: Int)

    suspend fun run(
        topic: String, persona: String, sampling: Sampling, cfg: EvolveConfig, llm: Llm,
        customDomains: String = "", evidence: String = "", rnd: Random = Random.Default,
        cancelled: () -> Boolean = { false }, progress: (String) -> Unit = {},
        /** Judge model; pass a different model family to avoid self-preference. Defaults to the generator. */
        judgeLlm: Llm = llm,
        /** Optional web search for prior-art checks: returns formatted results or "" when unavailable. */
        priorArt: (suspend (String) -> String)? = null,
    ): Result {
        var archive = emptyList<Idea>()
        var culledTotal = 0
        suspend fun judge(xs: List<Idea>): List<Idea> =
            if (xs.isEmpty()) xs else applyScores(xs, judgeLlm(judgePrompt(topic, xs), JUDGE_SAMPLING, 40 + 18 * xs.size))

        progress("Gen 0/${cfg.generations}: mining real mechanisms…")
        val fuel = Prompts.allDomains(customDomains).shuffled(rnd).take(3)
        val material = llm(minePrompt(topic, fuel, persona), sampling.copy(temperature = minOf(sampling.temperature, 0.7f), xtcProbability = 0f, topNSigma = 0f), 450)
            .replace(Regex("(?s)<think>.*?(</think>|$)"), "").trim().take(2500)
        if (cancelled()) return Result(emptyList(), null, "", 0, 0)
        progress("Gen 0/${cfg.generations}: sampling from the tails…")
        var born = parseIdeas(llm(seedPrompt(topic, cfg.population, persona, evidence, material), sampling, 110 * cfg.population))
        if (born.isEmpty()) return Result(emptyList(), null, "", 0, 0)
        run { val (a, c) = admit(archive, judge(born)); archive = a; culledTotal += c }
        progress("Gen 0: ${born.size} born · best ${archive.maxByOrNull { it.score }?.let { it.name + " (" + "%.1f".format(java.util.Locale.ROOT, it.score) + ")" } ?: "-"}")

        for (g in 1..cfg.generations) {
            if (cancelled()) break
            val elites = selectElites(archive, cfg.elites)
            if (elites.isEmpty()) break
            val (turns, origins) = breedPrompt(topic, elites, cfg.population, persona, rnd, customDomains)
            born = parseIdeas(llm(turns, sampling, 110 * cfg.population), origins, gen = g)
            if (cancelled()) break
            val (a, c) = admit(archive, judge(born)); archive = a; culledTotal += c
            val best = archive.maxByOrNull { it.score }
            progress("Gen $g/${cfg.generations}: ${born.size} born, $c duplicates culled · best ${best?.name} (" + "%.1f".format(java.util.Locale.ROOT, best?.score ?: 0.0) + ")")
        }

        var finalists = selectElites(archive, 5)
        if (finalists.isEmpty()) return Result(emptyList(), null, "", archive.size, culledTotal)
        if (priorArt != null && !cancelled()) {
            progress("Checking the web for prior art…")
            finalists = finalists.map { x ->
                if (cancelled()) return@map x
                val res = runCatching { priorArt(searchQuery(x)) }.getOrDefault("")
                if (res.isBlank()) x else x.copy(prior = parsePriorArt(judgeLlm(priorArtPrompt(x, res), JUDGE_SAMPLING, 80)))
            }
        }
        progress("Final tournament between ${finalists.size} elites…")
        val order = if (finalists.size > 1 && !cancelled()) parseRanking(judgeLlm(rankPrompt(topic, finalists), JUDGE_SAMPLING, 40), finalists.size)
                    else finalists.indices.toList()
        // ideas the web shows already exist go to the back, whatever the judge thought
        val ranked = order.map { finalists[it] }.sortedBy { if (it.prior.startsWith("EXISTS")) 1 else 0 }
        val champ = ranked.first()
        val dev = if (cancelled()) "" else { progress("Developing the champion…"); llm(developPrompt(topic, champ, persona), sampling, 900) }
        return Result(ranked, champ, dev, archive.size, culledTotal)
    }

    fun report(topic: String, r: Result, cfg: EvolveConfig): String = buildString {
        if (r.champion == null) { append("Evolution produced no parseable ideas. Try a stronger model or lower Chaos."); return@buildString }
        append("Explored ${r.archiveSize} distinct ideas over ${cfg.generations} generations (${r.culled} near-duplicates culled).\n\n")
        append("★ **${r.champion.name}** (O${r.champion.o} V${r.champion.v} C${r.champion.c}, gen ${r.champion.gen}, ${r.champion.origin})\n")
        if (r.champion.prior.isNotEmpty()) append("Prior-art check: ${r.champion.prior}\n")
        append(r.development.trim()).append("\n\n**Other finalists**\n")
        r.ranked.drop(1).forEachIndexed { i, x -> append("${i + 2}. **${x.name}** — ${x.text} (O${x.o} V${x.v} C${x.c}, gen ${x.gen}${if (x.prior.isNotEmpty()) ", web: ${x.prior}" else ""})\n") }
    }
}
