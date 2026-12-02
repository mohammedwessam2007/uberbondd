package com.uberbond.muse

import org.junit.Assert.*
import org.junit.Test
import kotlin.random.Random

class PromptsTest {
    private val persona = Prompts.DEFAULT_PERSONA

    @Test fun everyModeProducesSystemPlusUser() {
        Mode.entries.filter { it != Mode.EVOLVE }.forEach { m ->
            val steps = Prompts.build(m, "  a city with no cars  ", persona)
            assertTrue(m.name, steps.isNotEmpty())
            steps.forEach { s ->
                assertEquals("system", s.turns.first().role)
                assertEquals("user", s.turns.last().role)
                assertTrue(s.turns.last().content.contains("a city with no cars"))
            }
        }
    }

    @Test fun collideUsesTwoDistinctDomainsIncludingCustom() {
        val custom = "Cairo microbuses\n\n  Pharaonic tomb traps "
        repeat(50) { seed ->
            val (a, b) = Prompts.pickDomains(custom, Random(seed))
            assertNotEquals(a, b)
        }
        assertTrue(Prompts.allDomains(custom).contains("Pharaonic tomb traps"))
        val step = Prompts.build(Mode.COLLIDE, "coffee", persona, rnd = Random(1)).single()
        assertTrue(step.label.startsWith("Collide: "))
    }

    @Test fun councilHasFiveMembersThenSynthesisWithNotesFilled() {
        val steps = Prompts.build(Mode.COUNCIL, "sleep", persona)
        assertEquals(listOf("Inventor", "Scientist", "Contrarian", "Artist", "Builder", "Synthesis"), steps.map { it.label })
        val filled = Prompts.fillCouncilNotes(steps.last(), listOf("Inventor" to "idea A", "Artist" to "idea B"))
        val text = filled.turns.last().content
        assertFalse(text.contains("{{COUNCIL_NOTES}}"))
        assertTrue(text.contains("### Inventor\nidea A") && text.contains("### Artist\nidea B"))
    }

    @Test fun chatKeepsOnlyRecentHistory() {
        val hist = (1..30).map { Turn(if (it % 2 == 1) "user" else "assistant", "m$it") }
        val turns = Prompts.build(Mode.CHAT, "next", persona, chatHistory = hist).single().turns
        assertEquals(1 + 10 + 1, turns.size)
        assertEquals("m21", turns[1].content)
    }

    @Test fun blankPersonaFallsBackToDefault() {
        assertEquals(Prompts.DEFAULT_PERSONA, Prompts.build(Mode.STORM, "x", "  ").single().turns.first().content)
    }

    @Test fun chaosDialIsMonotonicAndBounded() {
        val lo = Sampling.fromChaos(0f); val hi = Sampling.fromChaos(1f); val over = Sampling.fromChaos(5f)
        assertTrue(hi.temperature > lo.temperature && hi.minP < lo.minP && hi.xtcProbability > lo.xtcProbability)
        assertEquals(hi, over)
        assertEquals(11, lo.toArray().size)
    }

    @Test fun mutateListsEveryOperator() {
        val text = Prompts.build(Mode.MUTATE, "x", persona).single().turns.last().content
        Prompts.MUTATION_OPERATORS.forEach { assertTrue(it, text.contains(it)) }
    }
}
