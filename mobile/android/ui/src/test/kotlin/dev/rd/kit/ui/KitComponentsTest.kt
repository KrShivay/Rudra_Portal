package dev.rd.kit.ui

import android.content.ClipboardManager
import android.content.Context
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.rd.kit.ui.components.KitButton
import dev.rd.kit.ui.components.KitDigitInput
import dev.rd.kit.ui.components.KitOutcomeDialog
import dev.rd.kit.ui.components.KitOutcomeStatus
import dev.rd.kit.ui.components.KitResendTimer
import dev.rd.kit.ui.components.KitSearchSelect
import dev.rd.kit.ui.components.KitSkeletonBox
import dev.rd.kit.ui.components.KitTextField
import dev.rd.kit.ui.theme.KitTheme
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config

@RunWith(AndroidJUnit4::class)
@Config(sdk = [35])
class KitComponentsTest {

    @get:Rule
    val rule = createComposeRule()

    @Test
    fun loadingButtonBlocksDoubleTapAndShowsBusyLabel() {
        var clicks by mutableIntStateOf(0)
        var loading by mutableStateOf(false)

        rule.setContent {
            KitTheme {
                KitButton(
                    label = "Submit",
                    busyLabel = "Submitting…",
                    loading = loading,
                    onClick = {
                        clicks += 1
                        loading = true
                    },
                )
            }
        }

        rule.onNodeWithText("Submit").performClick()
        assertEquals(1, clicks)

        rule.onNodeWithText("Submitting…").assertIsDisplayed()
        rule.onNodeWithText("Submitting…").assertIsNotEnabled()
        rule.onNodeWithText("Submitting…").performClick()
        assertEquals(1, clicks)
    }

    @Test
    fun outcomeDialogCopiesSupportDetails() {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager

        rule.setContent {
            KitTheme {
                KitOutcomeDialog(
                    status = KitOutcomeStatus.Failed,
                    title = "Request failed",
                    message = "Network timeout",
                    closeLabel = "Close",
                    onClose = {},
                    supportRef = "RD-12345",
                    requestId = "req_999",
                    occurredAtMillis = 1765432200000L,
                    appVersionLabel = "App 1.0 (1)",
                    sdkVersionLabel = "SDK 0.1.0",
                )
            }
        }

        rule.onNodeWithTag("kit-outcome-copy").performClick()
        rule.onNodeWithText("Copied").assertIsDisplayed()
        val clip = clipboard.primaryClip?.getItemAt(0)?.text?.toString().orEmpty()
        assertTrue(clip.contains("RD-12345"))
        assertTrue(clip.contains("req_999"))
        assertTrue(clip.contains("IST"))
    }

    @Test
    fun searchSelectFiltersOptions() {
        var selected by mutableStateOf<String?>(null)
        rule.setContent {
            KitTheme {
                KitSearchSelect(
                    label = "State",
                    options = listOf("Delhi", "Haryana", "Karnataka", "Maharashtra"),
                    selected = selected,
                    onSelect = { selected = it },
                    optionLabel = { it },
                )
            }
        }

        rule.onNodeWithTag("kit-select-trigger").performClick()
        rule.onNode(hasSetTextAction()).performTextInput("har")
        rule.onNodeWithText("Haryana").assertIsDisplayed()
        rule.onNodeWithText("Delhi").assertDoesNotExist()
        rule.onNodeWithText("Haryana").performClick()
        assertEquals("Haryana", selected)
    }

    @Test
    fun digitInputFiltersNonDigitsAndCapsLength() {
        var otp by mutableStateOf("")
        rule.setContent {
            KitTheme {
                KitDigitInput(
                    value = otp,
                    onValueChange = { otp = it },
                    label = "OTP",
                    length = 6,
                )
            }
        }

        rule.onNodeWithTag("kit-digit-input").performTextInput("12a34b5678")
        assertEquals("123456", otp)
    }

    @Test
    fun resendTimerShowsStates() {
        var resendIn by mutableStateOf<Int?>(30)
        var sendsLeft by mutableStateOf<Int?>(2)
        var resends = 0

        rule.setContent {
            KitTheme {
                KitResendTimer(
                    resendInSeconds = resendIn,
                    sendsLeft = sendsLeft,
                    onResend = { resends += 1 },
                )
            }
        }

        rule.onNodeWithTag("kit-resend-countdown").assertIsDisplayed()

        rule.runOnUiThread { resendIn = 0 }
        rule.onNodeWithTag("kit-resend-button").assertIsDisplayed()
        rule.onNodeWithTag("kit-resend-button").performClick()
        assertEquals(1, resends)

        rule.runOnUiThread { sendsLeft = 0 }
        rule.onNodeWithTag("kit-resend-exhausted").assertIsDisplayed()
    }

    @Test
    fun skeletonRespectsReducedMotion() {
        rule.setContent {
            KitTheme {
                KitSkeletonBox(
                    modifier = Modifier.fillMaxWidth(),
                    reducedMotion = true,
                )
            }
        }
        rule.onNodeWithTag("kit-skeleton-static").assertIsDisplayed()
    }

    @Test
    fun searchSelectRendersPinnedOptionsFirstWithoutDuplicatesAndSubtitlesAndCustomTag() {
        var selected by mutableStateOf<Pair<String, String>?>(null)
        val sbi = "State Bank" to "IIN 607094"
        val hdfc = "HDFC Bank" to "IIN 607152"
        val icici = "ICICI Bank" to "IIN 508534"

        rule.setContent {
            KitTheme {
                KitSearchSelect(
                    label = "Bank",
                    options = listOf(sbi, hdfc, icici),
                    selected = selected,
                    onSelect = { selected = it },
                    optionLabel = { it.first },
                    optionSubtitle = { it.second },
                    pinnedOptions = listOf(hdfc),
                    modifier = Modifier.testTag("custom-bank-picker"),
                )
            }
        }

        rule.onNodeWithTag("kit-select-trigger").assertDoesNotExist()
        rule.onNodeWithTag("custom-bank-picker").performClick()
        rule.onNodeWithTag("kit-search-select-recent-header").assertIsDisplayed()
        rule.onAllNodesWithText("HDFC Bank").assertCountEquals(1)
        rule.onNodeWithText("IIN 607152").assertIsDisplayed()
        rule.onNodeWithText("IIN 607094").assertIsDisplayed()

        rule.onNodeWithText("HDFC Bank").performClick()
        assertEquals(hdfc, selected)
    }

    @Test
    fun textFieldCanSuppressCounterWhenMaxLengthIsSet() {
        rule.setContent {
            KitTheme {
                KitTextField(
                    value = "12",
                    onValueChange = {},
                    label = "Amount",
                    maxLength = 10,
                    showCounter = false,
                )
            }
        }

        rule.onNodeWithText("2/10").assertDoesNotExist()
    }
}
