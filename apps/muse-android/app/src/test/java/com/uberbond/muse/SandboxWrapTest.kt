package com.uberbond.muse

import org.junit.Assert.assertEquals
import org.junit.Assume.assumeTrue
import org.junit.Test
import java.io.File

/** Runs AndroidTools.wrap() through Node (when installed) to check the sandbox wrapper and decoder end to end. */
class SandboxWrapTest {
    private fun node(code: String): String {
        val f = File.createTempFile("wrap", ".js")
        // evaluateJavascript hands back the value JSON-encoded; mimic that
        f.writeText("var __v = " + AndroidTools.wrap(code) + ";\nprocess.stdout.write(JSON.stringify(__v));")
        val p = ProcessBuilder("node", f.path).redirectErrorStream(true).start()
        return AndroidTools.decode(p.inputStream.bufferedReader().readText().trim())
    }

    @Test fun wrapperCapturesLogsResultsAndErrors() {
        assumeTrue(runCatching { ProcessBuilder("node", "--version").start().waitFor() == 0 }.getOrDefault(false))
        assertEquals("a 1 {\"x\":2}\n=> 42", node("console.log('a', 1, {x:2}); 40+2"))
        assertEquals("=> [1,4,9]", node("[1,2,3].map(n => n*n)"))
        assertEquals("before\nError: ReferenceError: nope is not defined", node("console.log('before'); nope()"))
        assertEquals("line\"quote\"\nnew", node("console.log('line\"quote\"\\nnew')"))
        assertEquals("(no output)", node("var z = 1"))
    }
}
