package com.uberbond.muse

import kotlinx.coroutines.runBlocking
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import java.io.File
import java.nio.file.Files
import java.time.LocalDate

class AccessTest {
    private fun tmp() = Files.createTempDirectory("acc").toFile()

    @Test fun fullAccessReachesAbsolutePathsAndTrashesOutsideDeletes() {
        val ws = Workspace(tmp(), fullAccess = true)
        val phone = tmp()   // stands in for /storage/emulated/0/Download
        val photo = File(phone, "Download/a/trip/photo.jpg").apply { parentFile.mkdirs(); writeText("jpg") }
        assertTrue(ws.read(photo.path).contains("jpg") || ws.read(photo.path).contains("image"))
        assertTrue(ws.write("${phone.path}/Download/a/new.txt", "hi").contains(phone.path))
        assertEquals("hi", File(phone, "Download/a/new.txt").readText())
        val r = ws.delete(photo.parentFile.path)
        assertTrue(r, r.startsWith("Moved") && r.contains(".trash"))
        assertFalse(photo.exists())
        assertTrue(File(ws.root, ".trash").walkTopDown().any { it.name == "photo.jpg" })
        assertTrue(ws.delete("/tmp").startsWith("Refusing"))
        // relative paths stay in the workspace and inside deletes are real deletes
        ws.write("x.txt", "1"); assertEquals("Deleted x.txt", ws.delete("x.txt"))
        assertThrows(IllegalArgumentException::class.java) { ws.resolve("../../etc") }
        // without full access, absolute paths are kept inside the workspace (never the real phone path)
        val closed = Workspace(tmp())
        assertTrue(closed.resolve(photo.path).path.startsWith(closed.root.canonicalPath))
    }

    @Test fun localShellRunsCommandsWithExitCodesAndTimeouts() = runBlocking {
        val sh = LocalShell("/bin/sh")
        val d = tmp()
        val out = sh.run("echo hello && printf 'a\\nb\\n' > f.txt && wc -l < f.txt && ls", d, 10_000)
        assertTrue(out, out.startsWith("exit 0") && out.contains("hello") && out.contains("2") && out.contains("f.txt"))
        assertTrue(sh.run("echo oops >&2; exit 3", d, 10_000).let { it.startsWith("exit 3") && it.contains("oops") })
        assertTrue(sh.run("sleep 5", d, 300).startsWith("timed out"))
        val big = sh.run("yes x | head -c 200000", d, 10_000)
        assertTrue(big.length < 40_000 && big.contains("chars cut"))
    }

    @Test fun termuxResultFormatting() {
        assertEquals("exit 0\nPython 3.13.1\n", TermuxShell.format("Python 3.13.1\n", "", 0, -1, null))
        assertTrue(TermuxShell.format("", "not found", 127, -1, null).let { it.startsWith("exit 127") && it.contains("[stderr]\nnot found") })
        assertEquals("Termux error 2: allow-external-apps is false", TermuxShell.format(null, null, -1, 2, "allow-external-apps is false"))
    }

    @Test fun agentUsesBashWithFullAccess() = runBlocking {
        val ws = Workspace(tmp(), fullAccess = true)
        val posts = mutableListOf<JSONObject>()
        val http = AgentTest.FakeHttp(emptyMap()) { b ->
            posts += b
            if (posts.size == 1) JSONObject().put("choices", JSONArray().put(JSONObject().put("message", JSONObject().put("role", "assistant").put("content", "")
                .put("tool_calls", JSONArray().put(JSONObject().put("id", "b1").put("type", "function").put("function", JSONObject().put("name", "bash")
                    .put("arguments", JSONObject().put("command", "echo 42 > answer.txt && cat answer.txt").put("env", "phone").toString())))))))
            else JSONObject().put("choices", JSONArray().put(JSONObject().put("message", JSONObject().put("role", "assistant").put("content", "It is 42."))))
        }
        val client = CloudClient("https://api.venice.ai/api/v1", "k", http); val budget = Budget(1.0)
        val events = mutableListOf<AgentEvent>()
        Agent(client, Research(http, client, budget = budget), AgentRoles(), budget, FileNotes(tmp()), { events += it },
            toolset = Agent.FULL_TOOLS, today = LocalDate.of(2026, 12, 3), workspace = ws, shells = mapOf("phone" to LocalShell("/bin/sh")))
            .run(emptyList(), "compute")
        val sys = posts[0].getJSONArray("messages").getJSONObject(0).getString("content")
        assertTrue(sys.contains("Full phone access") && sys.contains("Shells available for bash: phone"))
        assertTrue(posts[0].getJSONArray("tools").toString().contains("\"bash\""))
        assertTrue(posts[1].getJSONArray("messages").toString().contains("exit 0\\n42"))
        assertEquals("42\n", File(ws.root, "answer.txt").readText())
        // no shell configured -> no bash tool offered
        val http2 = AgentTest.FakeHttp(emptyMap()) { b -> posts += b; JSONObject().put("choices", JSONArray().put(JSONObject().put("message", JSONObject().put("role", "assistant").put("content", "ok")))) }
        val c2 = CloudClient("https://api.venice.ai/api/v1", "k", http2)
        Agent(c2, Research(http2, c2, budget = budget), AgentRoles(), budget, FileNotes(tmp()), {}, toolset = Agent.FULL_TOOLS, workspace = Workspace(tmp())).run(emptyList(), "x")
        assertFalse(posts.last().getJSONArray("tools").toString().contains("\"bash\""))
        assertFalse(posts.last().getJSONArray("messages").getJSONObject(0).getString("content").contains("Full phone access"))
    }
}
