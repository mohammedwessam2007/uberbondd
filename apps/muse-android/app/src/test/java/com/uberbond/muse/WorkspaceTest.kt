package com.uberbond.muse

import kotlinx.coroutines.runBlocking
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import java.io.ByteArrayOutputStream
import java.io.File
import java.nio.file.Files
import java.time.LocalDate
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream

class WorkspaceTest {
    private fun ws() = Workspace(Files.createTempDirectory("ws").toFile())

    private fun zip(vararg entries: Pair<String, String>): ByteArray = ByteArrayOutputStream().also { bo ->
        ZipOutputStream(bo).use { z -> entries.forEach { (n, t) -> z.putNextEntry(ZipEntry(n)); z.write(t.toByteArray()); z.closeEntry() } }
    }.toByteArray()

    @Test fun writeReadEditSearchDelete() {
        val w = ws()
        assertTrue(w.write("src/app.js", "const a = 1;\nconsole.log(a);\nconst b = 1;\n").startsWith("Created"))
        assertTrue(w.read("src/app.js").contains("    2  console.log(a);"))
        assertTrue(w.edit("src/app.js", "= 1;", "= 2;").contains("appears 2 times"))
        assertEquals("Edited src/app.js (1 replacement)", w.edit("src/app.js", "const a = 1;", "const a = 42;"))
        assertTrue(w.edit("src/app.js", "nope", "x").contains("not found"))
        assertEquals("Edited src/app.js (2 replacements)", w.edit("src/app.js", "const", "let", all = true))
        assertTrue(w.search("let \\w+ = 42").contains("src/app.js:1:"))
        assertTrue(w.list().contains("src/app.js"))
        assertTrue(w.delete("src").startsWith("Deleted"))
        assertEquals("(empty)", w.list())
    }

    @Test fun pathsCannotEscapeTheWorkspace() {
        val w = ws()
        assertThrows(IllegalArgumentException::class.java) { w.resolve("../../etc/passwd") }
        assertThrows(IllegalArgumentException::class.java) { w.write("/../x.txt", "y") }
        assertEquals("Refusing to delete the workspace root", w.delete("."))
    }

    @Test fun pagedReading() {
        val w = ws(); w.write("big.txt", (1..1000).joinToString("\n") { "line $it" })
        val first = w.read("big.txt", 1, 10)
        assertTrue(first.contains("   10  line 10") && first.contains("990 more lines (read again with offset 11)"))
        assertTrue(w.read("big.txt", 995, 50).contains(" 1000  line 1000"))
    }

    @Test fun officeDocumentsBecomeText() {
        val docx = zip("word/document.xml" to "<w:document><w:body><w:p><w:r><w:t>Hello &amp; welcome</w:t></w:r></w:p><w:p><w:r><w:t>Second para</w:t></w:r></w:p></w:body></w:document>")
        assertEquals("Hello & welcome\nSecond para", Workspace.officeText(docx, "docx"))
        val xlsx = zip("xl/sharedStrings.xml" to "<sst><si><t>Name</t></si><si><t>Mars</t></si></sst>",
            "xl/worksheets/sheet1.xml" to "<worksheet><sheetData><row r=\"1\"><c r=\"A1\" t=\"s\"><v>0</v></c><c r=\"B1\"><v>7</v></c></row><row r=\"2\"><c r=\"A2\" t=\"s\"><v>1</v></c><c r=\"B2\"><v>2028</v></c></row></sheetData></worksheet>")
        assertEquals("--- sheet1 ---\nName\t7\nMars\t2028", Workspace.officeText(xlsx, "xlsx"))
        val pptx = zip("ppt/slides/slide2.xml" to "<p:sld><a:p><a:r><a:t>Two</a:t></a:r></a:p></p:sld>", "ppt/slides/slide10.xml" to "<p:sld><a:p><a:t>Ten</a:t></a:p></p:sld>",
            "ppt/slides/slide1.xml" to "<p:sld><a:p><a:t>One</a:t></a:p></p:sld>")
        val t = Workspace.officeText(pptx, "pptx")
        assertTrue(t.indexOf("One") < t.indexOf("Two") && t.indexOf("Two") < t.indexOf("Ten"))
    }

    @Test fun anyFileTypeGetsSomethingUseful() {
        val d = Files.createTempDirectory("f").toFile()
        val bin = File(d, "blob.bin").apply { writeBytes(byteArrayOf(0, 1, 2, 3, 0, -1)) }
        assertTrue(Workspace.extractText(bin).startsWith("[binary file blob.bin"))
        val unknownText = File(d, "notes.weird").apply { writeText("plain words") }
        assertEquals("plain words", Workspace.extractText(unknownText))
        assertTrue(Workspace.extractText(File(d, "p.png").apply { writeBytes(byteArrayOf(1)) }).contains("view_image"))
    }

    @Test fun imagesSerializeAsVisionContentAndChatsRoundTrip() {
        val m = ChatMsg("user", "what is this", images = listOf("data:image/png;base64,AAAA"))
        val c = m.toJson().getJSONArray("content")
        assertEquals("text", c.getJSONObject(0).getString("type"))
        assertEquals("data:image/png;base64,AAAA", c.getJSONObject(1).getJSONObject("image_url").getString("url"))
        val t = ChatMsg("assistant", "", listOf(ToolCall("1", "read_file", "{\"path\":\"a\"}")))
        assertEquals(m, chatMsgFromStore(m.toStore())); assertEquals(t, chatMsgFromStore(t.toStore()))
        assertEquals("plain", ChatMsg("user", "plain").toJson().getString("content"))
    }

    @Test fun agentWorksOnFilesSeesImagesAndRunsCode() = runBlocking {
        val w = ws()
        w.write("uploads/data.csv", "city,pop\nCairo,22\nAlex,5\n")
        File(w.root, "uploads/pic.png").writeBytes(byteArrayOf(9, 9, 9))
        val posts = mutableListOf<JSONObject>()
        var step = 0
        val http = AgentTest.FakeHttp(emptyMap()) { b ->
            posts += b
            fun r(vararg calls: Pair<String, JSONObject>) = JSONObject().put("choices", JSONArray().put(JSONObject().put("message",
                JSONObject().put("role", "assistant").put("content", "").put("tool_calls", JSONArray(calls.mapIndexed { i, (n, a) ->
                    JSONObject().put("id", "s$step-$i").put("type", "function").put("function", JSONObject().put("name", n).put("arguments", a.toString())) }))))).put("cost", JSONObject().put("usd", 0.001))
            when (step++) {
                0 -> r("read_file" to JSONObject().put("path", "uploads/data.csv"), "view_image" to JSONObject().put("path", "uploads/pic.png"))
                1 -> r("run_code" to JSONObject().put("code", "22+5"))
                2 -> r("write_file" to JSONObject().put("path", "report.md", ).put("content", "Total: 27\n"))
                3 -> r("edit_file" to JSONObject().put("path", "report.md").put("old_text", "27").put("new_text", "27 million"))
                else -> JSONObject().put("choices", JSONArray().put(JSONObject().put("message", JSONObject().put("role", "assistant").put("content", "Done: report.md"))))
            }
        }
        val events = mutableListOf<AgentEvent>()
        val client = CloudClient("https://api.venice.ai/api/v1", "k", http)
        val budget = Budget(1.0)
        val agent = Agent(client, Research(http, client, budget = budget), AgentRoles(), budget, FileNotes(Files.createTempDirectory("n").toFile()),
            { synchronized(events) { events += it } }, toolset = Agent.AGENT_TOOLS, today = LocalDate.of(2026, 12, 3),
            workspace = w, runner = { code, _ -> if (code == "22+5") "=> 27" else "?" })
        agent.run(emptyList(), "Summarise my data", images = listOf("data:image/jpeg;base64,UP"))
        assertEquals("Total: 27 million\n", File(w.root, "report.md").readText())
        assertEquals("Done: report.md", events.filterIsInstance<AgentEvent.Final>().single().text)
        // the user's own image went with the first request
        assertTrue(posts[0].getJSONArray("messages").toString().contains("data:image/jpeg;base64,UP"))
        // view_image put the picture in front of the model on the next request
        val second = posts[1].getJSONArray("messages")
        val last = second.getJSONObject(second.length() - 1)
        assertEquals("user", last.getString("role"))
        assertTrue(last.getJSONArray("content").toString().contains("data:image/png;base64,CQkJ"))
        // tool results reached the model
        assertTrue(second.toString().contains("Cairo,22"))
        assertTrue(posts[2].getJSONArray("messages").toString().contains("=> 27"))
        assertEquals(setOf("read_file", "view_image"), events.filterIsInstance<AgentEvent.ToolDone>().take(2).map { it.name }.toSet())   // parallel
        assertEquals(listOf("run_code", "write_file", "edit_file"), events.filterIsInstance<AgentEvent.ToolDone>().drop(2).map { it.name })
    }

    @Test fun chatModeOffersOnlyLightTools() {
        assertFalse("write_file" in Agent.CHAT_TOOLS); assertFalse("deep_research" in Agent.CHAT_TOOLS)
        assertTrue("web_search" in Agent.CHAT_TOOLS && "read_file" in Agent.CHAT_TOOLS)
        assertTrue(Agent.AGENT_TOOLS.containsAll(Agent.FILE_TOOLS + Agent.ALL_TOOLS))
    }

    @Test fun arabicPhoneLocaleKeepsPlainDigits() {
        val old = java.util.Locale.getDefault()
        try {
            java.util.Locale.setDefault(java.util.Locale.forLanguageTag("ar-EG"))
            val w = ws(); w.write("a.txt", "x\ny")
            assertTrue(w.read("a.txt").contains("    2  y"))
            assertEquals("1.5 MB", Workspace.human(1_572_864))
        } finally { java.util.Locale.setDefault(old) }
    }
}
