package com.uberbond.muse

import org.junit.Assert.*
import org.junit.Test

class SlopTest {
    @Test fun stripsStockOpenersAndSignOffsOnly() {
        assertEquals("Bitcoin is at \$91,200.", Slop.clean("Great question! Bitcoin is at \$91,200.\n\nI hope this helps! Let me know if you need anything else."))
        assertEquals("Paris is the capital.", Slop.clean("Certainly! Here's the answer: Paris is the capital."))
        assertEquals("Sure-fire way: ship it.", Slop.clean("Sure-fire way: ship it."))          // not an opener
        assertEquals("Surely not.", Slop.clean("Surely not."))
        val code = "```js\nconsole.log(1)\n// let me know if this breaks\n```"
        assertEquals(code, Slop.clean(code))                                                   // never touches code
        assertEquals("Feel free to ignore this.", Slop.clean("Feel free to ignore this."))      // never empties an answer
        assertEquals("A\n\nB", Slop.clean("A\n\nB\n\nFeel free to ask follow-up questions!"))
    }

    @Test fun styleRulesAreInEveryAgentPrompt() {
        assertTrue(Slop.STYLE.contains("delve") && Slop.STYLE.contains("Let me know if"))
        assertEquals(0, Slop.score("Bitcoin closed at 91k after the ETF news."))
        assertTrue(Slop.score("Let's delve into this vibrant tapestry. I hope this helps!") >= 4)
    }
}
