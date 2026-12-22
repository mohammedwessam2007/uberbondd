package com.uberbond.muse

import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.darkColorScheme
import androidx.compose.ui.Modifier
import androidx.compose.foundation.layout.padding
import androidx.compose.ui.unit.dp
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.performTextInput
import com.github.takahirom.roborazzi.captureRoboImage
import org.junit.Assume.assumeTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Renders the real Brain screen to PNGs (run with -PmuseShots=true). Phone-sized, dark theme like the app. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], qualifiers = "w412dp-h915dp-xxhdpi")
class ScreenshotTest {
    @get:Rule val compose = createComposeRule()
    private val out = System.getProperty("museShotsDir") ?: "build/shots"

    @Before fun gate() { assumeTrue(System.getProperty("museShots") == "true") }

    private fun vm(): MuseViewModel {
        val vm = MuseViewModel(RuntimeEnvironment.getApplication())
        vm.update(vm.settings.copy(cloudKey = "test-key", setupDone = true, monthSpent = 0.42f, spentMonth = java.time.YearMonth.now().toString()))
        return vm
    }

    private var dark = true
    private fun show(vm: MuseViewModel) = compose.setContent {
        MuseTheme(dark = dark) { Surface(Modifier.fillMaxSize()) { MuseApp(vm) {} } }
    }

    private val answer = """
        ## Tianwen-3 at a glance
        China plans to launch **Tianwen-3** in *late 2028* on two Long March 5 rockets [1](https://spacenews.com/t3), returning samples around **2031**.

        | Mission | Launch | Samples home |
        |---|---|---|
        | Tianwen-3 (China) | 2028 | ~2031 |
        | MSR (NASA/ESA) | Cancelled | — |

        - Lander and ascent vehicle on the first launch
          - Orbiter and return capsule on the second
        - Landing site: still being chosen from 3 candidates

        ```python
        years = 2031 - 2028
        print(f"{years} years round trip")
        ```

        > Unverified: the exact landing site has not been announced.
    """.trimIndent()

    private fun steps(running: Boolean) = listOf(
        AgentRow(2, Kind.NOTE, "\"Tianwen-3 launch date\" in web, news", "web_search", "Muse", sources = List(9) { WebResult("Source $it", "https://ex.com/$it", "", "", "Web") }),
        AgentRow(3, Kind.NOTE, "https://spacenews.com/tianwen-3", "read_page", "Muse", sources = listOf(WebResult("SpaceNews", "https://spacenews.com/t3", "", "", "page"))),
        AgentRow(4, Kind.NOTE, "uploads/mission-notes.pdf", "read_file", "Muse"),
        AgentRow(5, Kind.NOTE, "3 researchers: Mars sample return timelines", "deep_research", "Muse", running = running),
    )

    @Test fun empty() {
        val vm = vm(); show(vm); compose.waitForIdle()
        compose.onRoot().captureRoboImage("$out/1-empty-agent.png")
    }

    @Test fun conversation() {
        val vm = vm()
        vm.agent.preview(listOf(AgentRow(1, Kind.USER, "When does China's Tianwen-3 launch and how does it compare to NASA's plan?", attachments = listOf("mission-notes.pdf"))) +
            steps(false) + AgentRow(6, Kind.MUSE, answer), runningIn = false, spent = 0.031)
        show(vm); compose.waitForIdle()
        compose.onRoot().captureRoboImage("$out/2-answer.png")
        compose.onNodeWithContentDescription("Show steps").performClick(); compose.waitForIdle()
        compose.onRoot().captureRoboImage("$out/3-steps-open.png")
    }

    @Test fun streaming() {
        val vm = vm()
        vm.agent.preview(listOf(AgentRow(1, Kind.USER, "Research Mars sample return deeply")) + steps(true) +
            AgentRow(7, Kind.MUSE, "## Early findings\nThe three researchers agree that **NASA's MSR** was", running = true), runningIn = true, spent = 0.012)
        show(vm); compose.waitForIdle()
        compose.onRoot().captureRoboImage("$out/4-streaming.png")
    }

    @Test fun chatModeError() {
        val vm = vm(); vm.agent.mode = ChatMode.CHAT
        vm.agent.preview(listOf(AgentRow(1, Kind.USER, "yo what's up")), runningIn = false, errorIn = "HTTP 402: Insufficient balance")
        show(vm); compose.waitForIdle()
        compose.onRoot().captureRoboImage("$out/5-chat-error.png")
    }

    private fun installFixtures(vm: MuseViewModel) {
        val d = java.nio.file.Files.createTempDirectory("fx").toFile()
        fun put(p: String, t: String) = java.io.File(d, p).apply { parentFile.mkdirs(); writeText(t) }
        put(".claude-plugin/plugin.json", """{"name":"superpowers"}""")
        listOf("brainstorming" to "Turn rough ideas into designs", "writing-plans" to "Write a step-by-step plan", "systematic-debugging" to "Find root causes before fixing",
            "test-driven-development" to "Write the failing test first").forEach { (n, desc) -> put("skills/$n/SKILL.md", "---\nname: $n\ndescription: $desc\n---\nbody") }
        put("commands/brainstorm.md", "---\ndescription: Start a brainstorming session\n---\nBrainstorm \$ARGUMENTS")
        put("agents/code-reviewer.md", "---\nname: code-reviewer\ndescription: Reviews code\n---\nYou review.")
        put("hooks/hooks.json", "{}")
        vm.agent.plugins.installDir("obra/superpowers", "github", d)
    }

    @Test fun pluginsScreen() {
        val vm = vm(); installFixtures(vm)
        compose.setContent { MuseTheme(dark = dark) { Surface(Modifier.fillMaxSize()) { PluginsContent(vm) {} } } }
        compose.waitForIdle()
        compose.onRoot().captureRoboImage("$out/6-plugins.png")
    }

    @Test fun agentWithTodosAndPlan() {
        val vm = vm(); vm.agent.mode = ChatMode.PLAN
        vm.agent.preview(listOf(AgentRow(1, Kind.USER, "Build me a landing page for my clinic"),
            AgentRow(2, Kind.NOTE, "brainstorming", "skill", "Muse"),
            AgentRow(3, Kind.NOTE, "query-docs /tailwindlabs/tailwindcss", "mcp__context7__query-docs", "Muse"),
            AgentRow(4, Kind.NOTE, "code-reviewer: check layout", "task", "Muse"),
            AgentRow(5, Kind.MUSE, "Here is my plan:\n\n1. Read your notes in `uploads/`\n2. Draft copy with the **brainstorming** skill\n3. Build `site/index.html` with Tailwind\n4. Review with the code-reviewer subagent")),
            runningIn = false, spent = 0.004,
            todosIn = listOf(Todo("Read uploads", "completed"), Todo("Draft copy", "in_progress"), Todo("Build index.html", "pending"), Todo("Review", "pending")),
            plan = "1. Read\n2. Draft")
        show(vm); compose.waitForIdle()
        compose.onRoot().captureRoboImage("$out/7-plan-todos.png")
    }

    @Test fun slashMenu() {
        val vm = vm(); installFixtures(vm)
        show(vm); compose.waitForIdle()
        compose.onAllNodes(hasSetTextAction()).onLast().performTextInput("/"); compose.waitForIdle()
        compose.onRoot().captureRoboImage("$out/8-slash.png")
    }

    @Test fun phoneTaskWithImage() {
        val vm = vm()
        val png = java.io.File.createTempFile("fox", ".png")
        val bmp = android.graphics.Bitmap.createBitmap(512, 512, android.graphics.Bitmap.Config.ARGB_8888)
        val cv = android.graphics.Canvas(bmp)
        cv.drawPaint(android.graphics.Paint().apply { shader = android.graphics.LinearGradient(0f, 0f, 512f, 512f, 0xFFF3C9A8.toInt(), 0xFF8A3B1C.toInt(), android.graphics.Shader.TileMode.CLAMP) })
        cv.drawCircle(256f, 256f, 150f, android.graphics.Paint().apply { color = 0xFFFFF4EA.toInt(); isAntiAlias = true })
        cv.drawPath(android.graphics.Path().apply { moveTo(170f, 200f); lineTo(200f, 120f); lineTo(240f, 190f); lineTo(272f, 190f); lineTo(312f, 120f); lineTo(342f, 200f); lineTo(256f, 340f); close() },
            android.graphics.Paint().apply { color = 0xFFC2622D.toInt(); isAntiAlias = true })
        png.outputStream().use { bmp.compress(android.graphics.Bitmap.CompressFormat.PNG, 100, it) }
        vm.agent.preview(listOf(AgentRow(1, Kind.USER, "Set an alarm for 6:30, then draw my clinic logo as a copper fox"),
            AgentRow(2, Kind.NOTE, "set_alarm 6 30 Gym", "phone", "Muse"),
            AgentRow(3, Kind.NOTE, "a copper fox head, minimal clinic logo", "generate_image", "Muse"),
            AgentRow(4, Kind.MUSE, "", images = listOf(png.absolutePath)),
            AgentRow(5, Kind.MUSE, "Alarm set for **6:30** (Gym). The logo cost about \$0.01; the area of the circle is \$\\pi r^2\$ with \$r = 40\$px.")),
            runningIn = false, spent = 0.012)
        show(vm); compose.waitForIdle()
        compose.onRoot().captureRoboImage("$out/13-phone-image.png")
    }

    private fun page(vm: MuseViewModel, title: String, content: @androidx.compose.runtime.Composable () -> Unit) = compose.setContent {
        MuseTheme(dark = dark) { Surface(Modifier.fillMaxSize()) { androidx.compose.foundation.layout.Column { PageHeader(title) {}; content() } } }
    }

    private fun nyx() = CharacterCard("cnyx", "Nyx", description = "A sharp-tongued thief in a rainy port city who never pays for anything.",
        firstMes = "*Nyx leans on the rail, flipping a stolen coin.* Lost, darling? The harbor eats tourists.", alternateGreetings = listOf("Back again?"),
        creator = "you", lore = listOf(listOf("harbor") to "Run by the Gull Syndicate."))

    @Test fun charactersPage() {
        val vm = vm(); vm.agent.saveCharacter(nyx()); vm.agent.saveCharacter(CharacterCard("cdoc", "Dr. Hale", description = "A blunt ER physician who quizzes you on cases."))
        page(vm, "Characters") { CharactersContent(vm) {} }; compose.waitForIdle()
        compose.onRoot().captureRoboImage("$out/14-characters.png")
    }

    @Test fun characterChat() {
        val vm = vm(); vm.agent.saveCharacter(nyx()); vm.agent.startCharacter(nyx())
        vm.agent.preview(vm.agent.rows.toList() + AgentRow(90, Kind.USER, "Just looking for a ship north.") +
            AgentRow(91, Kind.MUSE, "*She pockets the coin.* North means the Syndicate's docks. I can get you aboard, for a price you won't like."), runningIn = false, spent = 0.002)
        show(vm); compose.waitForIdle()
        compose.onRoot().captureRoboImage("$out/15-character-chat.png")
    }

    @Test fun knowledgePage() {
        val vm = vm()
        vm.agent.knowledge.add("clinic-handbook.pdf.txt", ("Refund policy: patients may cancel up to 48 hours before an appointment for a full refund. " +
            "Later cancellations pay 50 percent. ").repeat(30).toByteArray())
        vm.agent.knowledge.add("anatomy-notes.md", "The brachial plexus is formed by the ventral rami of C5 to T1. ".repeat(60).toByteArray())
        vm.agent.knowledgeVersion++
        page(vm, "Knowledge") { KnowledgeContent(vm) }; compose.waitForIdle()
        compose.onRoot().captureRoboImage("$out/16-knowledge.png")
    }

    @Test fun computerAccess() {
        val vm = vm()
        compose.setContent { MuseTheme(dark = dark) { Surface(Modifier.fillMaxSize()) {
            androidx.compose.foundation.layout.Column(Modifier.fillMaxSize()) {
                AccessBanner(vm) {}
                androidx.compose.foundation.layout.Column(Modifier.padding(16.dp)) { AccessSettings(vm) }
            }
        } } }
        compose.waitForIdle()
        compose.onRoot().captureRoboImage("$out/9-access.png")
    }

    @Test fun lightThemeAnswerAndDrawer() {
        dark = false
        val vm = vm()
        vm.agent.preview(listOf(AgentRow(1, Kind.USER, "When does China's Tianwen-3 launch and how does it compare to NASA's plan?")) +
            steps(false) + AgentRow(6, Kind.MUSE, answer), runningIn = false, spent = 0.031)
        show(vm); compose.waitForIdle()
        compose.onRoot().captureRoboImage("$out/10-light-answer.png")
        compose.onNodeWithContentDescription("Chats and menu").performClick(); compose.waitForIdle()
        compose.mainClock.advanceTimeBy(1000); compose.waitForIdle()
        compose.onRoot().captureRoboImage("$out/11-light-drawer.png")
    }

    @Test fun lightEmpty() {
        dark = false
        val vm = vm(); show(vm); compose.waitForIdle()
        compose.onRoot().captureRoboImage("$out/12-light-empty.png")
    }

    @Test fun setupScreen() {
        val vm = vm(); vm.update(vm.settings.copy(cloudKey = "", setupDone = false))
        compose.setContent { MuseTheme(dark = dark) { Surface(Modifier.fillMaxSize()) { MuseApp(vm) {} } } }; compose.waitForIdle()
        compose.onRoot().captureRoboImage("$out/17-setup.png")
    }
}
