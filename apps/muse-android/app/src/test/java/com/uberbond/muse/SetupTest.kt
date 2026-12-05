package com.uberbond.muse

import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextInput
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

/** First-launch setup: one button, every step, and the app opens on it until it's done or skipped. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class SetupTest {
    @get:Rule val compose = createComposeRule()
    private val app get() = RuntimeEnvironment.getApplication()

    private fun freshVm() = MuseViewModel(app).also { it.update(it.settings.copy(cloudKey = "", setupDone = false)) }

    @Test fun listsEverythingAndStartsWithTheKey() {
        val vm = freshVm()
        val steps = setupSteps(app, vm)
        assertEquals(listOf("key", "notif", "files", "screen", "battery"), steps.map { it.key })
        assertTrue(steps.none { it.done })
        vm.update(vm.settings.copy(cloudKey = "k"))
        assertTrue(setupSteps(app, vm).first().done)
        // without full access there is nothing to ask about files
        vm.update(vm.settings.copy(fullAccess = false))
        assertFalse(setupSteps(app, vm).any { it.key == "files" })
    }

    @Test fun appOpensOnSetupThenContinueWalksTheSteps() {
        val vm = freshVm()
        compose.setContent { MuseTheme { MuseApp(vm) {} } }
        compose.onNodeWithText("Get Muse ready").assertExists()
        compose.onNodeWithText("Continue").assertIsNotEnabled()
        compose.onNode(hasSetTextAction() and hasText("Paste your key")).performTextInput("venice-key")
        compose.onNodeWithText("Continue").performScrollTo().performClick(); compose.waitForIdle()
        assertEquals("venice-key", vm.settings.cloudKey)
        // next step is notifications: Continue asks Android in place
        compose.onNodeWithText("Continue").performScrollTo().performClick(); compose.waitForIdle()
        shadowOf(app).grantPermissions(android.Manifest.permission.POST_NOTIFICATIONS)
        // all files access opens the system page
        compose.onNodeWithText("Skip for now").performScrollTo().performClick(); compose.waitForIdle()
        assertTrue(vm.settings.setupDone)
        compose.onNodeWithText("Finish setup", substring = true).assertExists()
    }

    @Test fun allFilesStepOpensTheSystemPage() {
        val vm = freshVm(); vm.update(vm.settings.copy(cloudKey = "k"))
        shadowOf(app).grantPermissions(android.Manifest.permission.POST_NOTIFICATIONS)
        val files = setupSteps(app, vm).first { !it.done }
        assertEquals("files", files.key)
        files.open()
        val started = shadowOf(app).nextStartedActivity
        assertEquals(android.provider.Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION, started.action)
    }
}
