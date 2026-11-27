package dev.rd.onboarding

import androidx.compose.foundation.layout.Column
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextReplacement
import dev.rd.onboarding.theme.OnboardingTheme
import dev.rd.onboarding.ui.MobilePanScreen
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "en-rUS")
class MobilePanScreenTest {
    @get:Rule val compose = createComposeRule()

    @Test fun invalidMobileAndPanBlockContinueUntilBothAreValid() {
        var submitted: Pair<String, String>? = null
        compose.setContent {
            OnboardingTheme {
                Column {
                    MobilePanScreen("", "", false, { mobile, pan -> submitted = mobile to pan }, {})
                }
            }
        }

        compose.onNodeWithTag("mobile").performTextReplacement("5876543210")
        compose.onNodeWithTag("pan").performTextReplacement("ABCD12345F")
        compose.onNodeWithText("Continue").performClick()
        val mobileError = "Enter a 10-digit mobile number starting with 6, 7, 8 or 9."
        val panError = "Enter a PAN in the format ABCDE1234F."
        compose.onNodeWithText(mobileError).assertIsDisplayed()
        compose.onNodeWithText(panError).assertIsDisplayed()
        compose.runOnIdle { assertNull(submitted) }

        compose.onNodeWithTag("mobile").performTextReplacement("9876543210")
        compose.onNodeWithTag("pan").performTextReplacement("abcde1234f")
        compose.onNodeWithText(mobileError).assertDoesNotExist()
        compose.onNodeWithText(panError).assertDoesNotExist()
        compose.onNodeWithText("Continue").performClick()
        compose.runOnIdle { assertEquals("9876543210" to "ABCDE1234F", submitted) }
    }
}
