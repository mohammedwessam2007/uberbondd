package com.uberbond.muse

import kotlinx.coroutines.runBlocking
import org.junit.Assert.*
import org.junit.Test
import kotlin.random.Random

class EvolveTest {
    @Test fun parsesIdeaFormatsAndStripsProbabilities() {
        val out = """<think>planning 1. **Fake** — should be ignored inside thinking</think>
Here are ideas:
1. **Fungal Ledger** — Mycelium networks record trades as chemical gradients you can read with a cheap sensor (p=0.02)
2) Tide Clock: A clock that runs on the moon's pull and sells time as a ritual object (p = 0.01)
3. **Too short** — tiny
- not an idea line
4. **Silent Choir** — Choirs that sing at frequencies only plants respond to, to speed greenhouse growth"""
        val xs = Evolve.parseIdeas(out, listOf("o1", "o2", "o3", "o4"), gen = 2)
        assertEquals(listOf("Fungal Ledger", "Tide Clock", "Silent Choir"), xs.map { it.name })
        assertFalse(xs[0].text.contains("p="))
        assertEquals("o4", xs[2].origin); assertEquals(2, xs[2].gen)
    }

    @Test fun scoresRankingAndClamping() {
        val ideas = (1..3).map { Idea("N$it", "some long enough description $it") }
        val s = Evolve.applyScores(ideas, "1: O=7 V=6 C=8\n3: o = 12, v = 2, c = 5\nnoise")
        assertEquals(listOf(7, 0, 10), s.map { it.o })
        assertEquals(10, s[2].o); assertFalse(s[1].scored)
        assertEquals(0.5 * 7 + 0.3 * 6 + 0.2 * 8, s[0].score, 1e-9)
        assertEquals(listOf(2, 0, 1), Evolve.parseRanking("3, 1, 3, 9, 2", 3))
        assertEquals(listOf(1, 0, 2), Evolve.parseRanking("2", 3))
    }

    @Test fun archiveCullsDuplicatesAndElitesAreDiverse() {
        val a = Idea("Fungal Ledger", "mycelium networks record trades chemical gradients sensor", o = 9, v = 8, c = 8)
        val dup = Idea("Mycelium Ledger", "mycelium networks record trades chemical gradients sensor cheap", o = 9, v = 9, c = 9)
        val b = Idea("Tide Clock", "moon gravity clock sells time ritual object", o = 6, v = 5, c = 7)
        val incoherent = Idea("Nonsense", "purple mathematics eats Tuesday quietly forever", o = 10, v = 10, c = 2)
        val (arch, culled) = Evolve.admit(listOf(a), listOf(dup, b, incoherent))
        assertEquals(1, culled); assertEquals(3, arch.size)
        assertEquals(listOf("Fungal Ledger", "Tide Clock"), Evolve.selectElites(arch, 3).map { it.name })
    }

    @Test fun breedPlanMixesLocalMutationsAndFarCrossovers() {
        val elites = (1..4).map { Idea("E$it", "elite idea number $it with a mechanism") }
        val (turns, origins) = Evolve.breedPrompt("t", elites, 8, "p", Random(3), "")
        assertEquals(8, origins.size)
        assertEquals(6, origins.count { it.startsWith("mutate:") }); assertEquals(2, origins.count { it.startsWith("cross via") })
        assertTrue(turns.last().content.contains("#4 E4"))
    }

    @Test fun fullLoopWithScriptedModel() = runBlocking {
        val calls = mutableListOf<String>()
        var seq = 0
        var w = 0
        fun uniq() = "word" + ('a' + (w / 26) % 26) + ('a' + w++ % 26)
        val llm: Llm = { turns, sampling, _ ->
            val u = turns.last().content
            when {
                u.contains("Sample from the TAILS") -> { calls += "seed"; (1..4).joinToString("\n") { "$it. **Seed$it** — ${uniq()} ${uniq()} ${uniq()} ${uniq()} ${uniq()}" } }
                u.contains("Breed") -> { calls += "breed"; (1..4).joinToString("\n") { seq++; "$it. **Child$seq** — ${uniq()} ${uniq()} ${uniq()} ${uniq()} ${uniq()}" } }
                u.contains("Score every idea") -> { calls += "judge"; assertEquals(Evolve.JUDGE_SAMPLING, sampling)
                    val n = Regex("""^\d+\.""", RegexOption.MULTILINE).findAll(u).count()
                    (1..n).joinToString("\n") { "$it: O=${3 + it} V=5 C=7" } }
                u.contains("Rank these") -> { calls += "rank"; "2, 1" }
                u.contains("Develop it") -> { calls += "develop"; "Deep dive text" }
                else -> error("unexpected prompt")
            }
        }
        val progress = mutableListOf<String>()
        val r = Evolve.run("topic", "persona", Sampling.fromChaos(0.6f), EvolveConfig(generations = 2, population = 4, elites = 2), llm,
            rnd = Random(1), progress = { progress += it })
        assertEquals(listOf("seed", "judge", "breed", "judge", "breed", "judge", "rank", "develop"), calls)
        assertEquals(12, r.archiveSize)
        assertNotNull(r.champion)
        assertEquals("Deep dive text", r.development)
        assertTrue(progress.any { it.startsWith("Gen 2/2") })
        val report = Evolve.report("topic", r, EvolveConfig(2, 4, 2))
        assertTrue(report.contains("★ **${r.champion!!.name}**") && report.contains("Explored 12 distinct ideas"))
    }

    @Test fun cancellationStopsEarly() = runBlocking {
        var n = 0
        val llm: Llm = { turns, _, _ ->
            n++
            if (turns.last().content.contains("Score every idea")) "1: O=8 V=8 C=8\n2: O=7 V=7 C=7"
            else "1. **Alpha** — a sufficiently long first mechanism here\n2. **Beta** — another unrelated long mechanism there"
        }
        val r = Evolve.run("t", "p", Sampling.fromChaos(0.5f), EvolveConfig(5, 2, 2), llm, cancelled = { n >= 2 })
        assertEquals(2, n)
        assertEquals("", r.development)
    }

    @Test fun emptyModelOutputIsHandled() = runBlocking {
        val r = Evolve.run("t", "p", Sampling.fromChaos(0.5f), EvolveConfig(), { _, _, _ -> "I can't help with lists." })
        assertNull(r.champion)
        assertTrue(Evolve.report("t", r, EvolveConfig()).startsWith("Evolution produced no parseable ideas"))
    }
}
