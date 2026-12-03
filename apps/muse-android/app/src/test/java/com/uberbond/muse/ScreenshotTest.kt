package com.uberbond.muse

import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.darkColorScheme
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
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
        vm.update(vm.settings.copy(cloudKey = "test-key", monthSpent = 0.42f, spentMonth = java.time.YearMonth.now().toString()))
        return vm
    }

    private fun show(vm: MuseViewModel) = compose.setContent {
        MaterialTheme(colorScheme = darkColorScheme()) { Surface(Modifier.fillMaxSize()) { MuseApp(vm) {} } }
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
}
