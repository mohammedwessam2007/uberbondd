package com.uberbond.muse

/**
 * Keeps the agent's writing free of AI slop: hard style rules in every prompt, plus a final pass that removes the
 * stock openers and sign-offs models add anyway. The pass never touches code blocks and never rewrites the middle.
 */
object Slop {
    val STYLE = """
Writing rules (strict, they override habit):
- Lead with the answer. No preamble, no restating the question, no "Great question", "Certainly", "Sure!", "Absolutely".
- No sign-offs: never end with "Let me know if…", "I hope this helps", "Feel free to…", "Happy to help", or a recap of what you just said.
- Plain words. Never use: ${Antislop.PROSE.joinToString(", ")}, "dive into", "navigate the", "landscape", "robust", "crucial", "pivotal", "elevate", "foster", "furthermore", "moreover", "in essence", "at the end of the day".
- No "It's not X, it's Y" constructions, no rhetorical questions, no triplets for rhythm, no hype or flattery.
- Em dashes: at most one per answer. Prefer commas, periods and parentheses.
- No emoji. Bold only for the few words he must not miss. Headings only for long answers; short answers are a few plain sentences.
- Bullets only when the content is a real list. Numbers, names and specifics over adjectives.
- Sound like a sharp expert friend texting, not a brochure."""

    private val OPENER = Regex("""^\s*(great question|good question|certainly|absolutely|of course|sure thing|sure|great|excellent question)[!.,:]\s*(here(?:'s| is)[^\n.:]{0,60}:)?\s*""", RegexOption.IGNORE_CASE)
    private val CLOSER = Regex("""(?i)^\s*(let me know if|i hope (this|that) helps|hope (this|that) helps|feel free to|happy to help|if you have any (other|more|further) questions|don'?t hesitate to|is there anything else)\b""")

    /** Removes a stock opener and trailing sign-off lines; leaves code and the body untouched. */
    fun clean(text: String): String {
        if (text.isBlank()) return text
        var t = text
        if (!t.trimStart().startsWith("```")) t = t.replaceFirst(OPENER, "").let { r -> r.replaceFirstChar { c -> c.uppercaseChar() } }
        val lines = t.trimEnd().lines().toMutableList()
        var inCode = false
        val codeLine = BooleanArray(lines.size)
        lines.forEachIndexed { i, l -> if (l.trimStart().startsWith("```")) { codeLine[i] = true; inCode = !inCode } else codeLine[i] = inCode }
        var end = lines.size
        while (end > 1 && !codeLine[end - 1] && (lines[end - 1].isBlank() || CLOSER.containsMatchIn(lines[end - 1]))) end--
        return lines.subList(0, end).joinToString("\n").ifBlank { text }
    }

    /** Count of slop markers, for tests and quick checks. */
    fun score(text: String): Int {
        val l = text.lowercase()
        return Antislop.PROSE.count { l.contains(it) } + listOf("let me know if", "i hope this helps", "great question", "feel free to").count { l.contains(it) }
    }
}
