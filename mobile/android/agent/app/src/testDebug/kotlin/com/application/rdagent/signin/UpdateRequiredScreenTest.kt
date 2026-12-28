package com.application.rdagent.signin

import android.content.ActivityNotFoundException
import android.content.Intent
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.activity.ComponentActivity
import com.application.rdagent.AppStrings
import dev.rd.kit.ui.theme.KitTheme
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class UpdateRequiredScreenTest {
    @get:Rule
    val composeRule = createAndroidComposeRule<ComponentActivity>()

    private var closed = 0

    private fun show() {
        composeRule.setContent {
            KitTheme {
                SignInFlowScreen(
                    state = SignInUiState(step = SignInStep.UNLOCK, updateRequired = true),
                    appVersionLabel = "v0.1.0",
                    onSubmitLogin = { _, _, _ -> },
                    onRefreshCaptcha = {},
                    onSubmitOtp = {},
                    onResendOtp = {},
                    onBackToSignIn = {},
                    onSubmitPinSetup = { _, _ -> },
                    onEnableBiometric = {},
                    onSkipBiometric = {},
                    onSubmitUnlockPin = {},
                    onUnlockWithBiometric = {},
                    onForgotPin = {},
                    onDismissOutcome = {},
                    onCloseApp = { closed += 1 },
                )
            }
        }
    }

    @Test
    fun showsTitleAndOpensThePlayStore() {
        show()

        composeRule.onNodeWithText(AppStrings.updateRequiredTitle)
            .assertIsDisplayed()
            .assert(SemanticsMatcher.keyIsDefined(SemanticsProperties.Heading))
        composeRule.onNodeWithTag("update-required-update").assert(hasClickAction()).performClick()

        val started = shadowOf(composeRule.activity).nextStartedActivity
        assertEquals("market://details?id=${composeRule.activity.packageName}", started.dataString)
    }

    @Test
    fun closeAndBackLeaveTheApp() {
        show()

        composeRule.onNodeWithTag("update-required-close").performClick()
        composeRule.runOnUiThread { composeRule.activity.onBackPressedDispatcher.onBackPressed() }
        composeRule.waitForIdle()

        assertEquals(2, closed)
    }

    @Test
    fun fallsBackToTheWebPageWhenThereIsNoStoreApp() {
        val tried = mutableListOf<String?>()

        val opened = openPlayListing("com.example.app") { intent: Intent ->
            tried += intent.dataString
            if (intent.data?.scheme == "market") throw ActivityNotFoundException()
        }

        assertTrue(opened)
        assertEquals(
            listOf("market://details?id=com.example.app", "https://play.google.com/store/apps/details?id=com.example.app"),
            tried,
        )
    }

    @Test
    fun reportsWhenNeitherOpens() {
        assertFalse(openPlayListing("com.example.app") { throw ActivityNotFoundException() })
    }
}
