package com.uberbond.muse

import org.junit.Assert.*
import org.junit.Test

class MarkdownTest {
    @Test fun blocks() {
        val b = Md.parse("""
            # Title
            Some **bold** text
            continues here.

            - one
              - nested
            1. first
            > quoted
            ---
            | Model | Price |
            |---|---:|
            | DeepSeek | 0.33 |
            | GLM | 0.17 |
            ```kotlin
            val x = 1
            ```
        """.trimIndent())
        assertEquals(MdBlock.Heading(1, "Title"), b[0])
        assertEquals(MdBlock.Para("Some **bold** text\ncontinues here."), b[1])
        assertEquals(MdBlock.Item("•", 0, "one"), b[2]); assertEquals(MdBlock.Item("•", 1, "nested"), b[3]); assertEquals(MdBlock.Item("1.", 0, "first"), b[4])
        assertEquals(MdBlock.Quote("quoted"), b[5]); assertEquals(MdBlock.Rule, b[6])
        assertEquals(MdBlock.Table(listOf("Model", "Price"), listOf(listOf("DeepSeek", "0.33"), listOf("GLM", "0.17"))), b[7])
        assertEquals(MdBlock.Code("kotlin", "val x = 1", true), b[8])
    }

    @Test fun unfinishedCodeWhileStreaming() {
        assertEquals(listOf(MdBlock.Para("Here:"), MdBlock.Code("py", "print(1)", false)), Md.parse("Here:\n```py\nprint(1)"))
    }

    @Test fun inlineSpans() {
        assertEquals(listOf(Triple('t', "a ", ""), Triple('b', "bold", ""), Triple('t', " ", ""), Triple('i', "it", ""), Triple('t', " ", ""),
            Triple('c', "x()", ""), Triple('t', " see ", ""), Triple('l', "1", "https://a.com/x"), Triple('t', " and ", ""), Triple('l', "https://b.org", "https://b.org")),
            Md.spans("a **bold** *it* `x()` see [1](https://a.com/x) and https://b.org"))
        assertEquals(listOf(Triple('t', "2 * 3 * 4", "")), Md.spans("2 * 3 * 4"))
    }

    @Test fun toolStepsFoldBetweenMessages() {
        val rows = listOf(AgentRow(1, Kind.USER, "q"), AgentRow(2, Kind.NOTE, "a", "web_search"), AgentRow(3, Kind.NOTE, "b", "read_page"),
            AgentRow(4, Kind.MUSE, "thinking aloud"), AgentRow(5, Kind.NOTE, "c", "crawl"), AgentRow(6, Kind.MUSE, "answer"))
        val g = groupRows(rows)
        assertEquals(5, g.size)
        assertEquals(listOf(2L, 3L), (g[1] as ChatItem.Steps).rows.map { it.id })
        assertEquals(listOf(5L), (g[3] as ChatItem.Steps).rows.map { it.id })
    }
}
