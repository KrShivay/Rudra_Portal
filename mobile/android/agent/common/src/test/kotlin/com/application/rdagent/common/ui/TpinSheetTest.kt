package com.application.rdagent.common.ui

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.geometry.Offset
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.remember
import androidx.compose.ui.platform.LocalConfiguration
import android.content.res.Configuration
import java.util.Locale
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.click
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipeDown
import dev.rd.kit.ui.theme.KitTheme
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowDialog

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class TpinSheetTest {

    @get:Rule
    val rule = createComposeRule()

    @Test
    fun submitDisabledUntilSixDigitsThenEnabledAndSubmits() {
        var submitted: String? = null

        rule.setContent {
            KitTheme {
                TpinSheet(
                    title = AgentStrings.tpinTitle,
                    amountPaise = 29900L,
                    error = null,
                    attemptsLeft = 3,
                    busy = false,
                    onSubmit = { submitted = it },
                    onDismiss = {},
                )
            }
        }

        rule.onNodeWithTag("tpin-amount").assertIsDisplayed()
        rule.onNodeWithTag("tpin-submit").assertIsNotEnabled()

        rule.onNodeWithTag("kit-digit-input").performTextInput("12345")
        rule.onNodeWithTag("tpin-submit").assertIsNotEnabled()

        rule.onNodeWithTag("kit-digit-input").performTextInput("6")
        rule.onNodeWithTag("tpin-submit").assertIsEnabled()

        rule.onNodeWithTag("tpin-submit").performClick()
        assertEquals("123456", submitted)
    }

    @Test
    fun errorChangeClearsEnteredDigitsAndShowsFeedback() {
        var error by mutableStateOf<String?>(null)

        rule.setContent {
            KitTheme {
                TpinSheet(
                    title = AgentStrings.tpinTitle,
                    amountPaise = 50000L,
                    error = error,
                    attemptsLeft = 2,
                    busy = false,
                    onSubmit = {},
                    onDismiss = {},
                )
            }
        }

        rule.onNodeWithTag("kit-digit-input").performTextInput("654321")
        rule.onNodeWithTag("tpin-submit").assertIsEnabled()

        rule.runOnIdle {
            error = "Incorrect TPIN."
        }
        rule.waitForIdle()

        rule.onNodeWithText("Incorrect TPIN. 2 attempts left.").assertIsDisplayed()
        rule.onNodeWithTag("tpin-submit").assertIsNotEnabled()
    }

    @Test
    fun onlyExplicitCancelDismissesSheet() {
        var dismissed = false

        rule.setContent {
            KitTheme {
                TpinSheet(
                    title = AgentStrings.tpinTitle,
                    amountPaise = null,
                    error = null,
                    attemptsLeft = null,
                    busy = false,
                    onSubmit = {},
                    onDismiss = { dismissed = true },
                )
            }
        }

        @Suppress("DEPRECATION")
        rule.runOnIdle { ShadowDialog.getLatestDialog().onBackPressed() }
        val sheet = rule.onNodeWithTag("tpin-sheet")
        sheet.performTouchInput { click(Offset(centerX, -20f)) }
        sheet.performTouchInput { swipeDown() }
        rule.onNodeWithTag("tpin-cancel").assertIsDisplayed()
        assertFalse(dismissed)

        rule.onNodeWithTag("tpin-cancel").performClick()
        assertTrue(dismissed)
    }

    @Test
    fun hindiLocaleLocalizesAttemptsLeftAndMasksTpinInvalidCode() {
        rule.setContent {
            val baseConfig = LocalConfiguration.current
            val hiConfig = remember(baseConfig) {
                Configuration(baseConfig).apply { setLocale(Locale.forLanguageTag("hi")) }
            }
            CompositionLocalProvider(LocalConfiguration provides hiConfig) {
                KitTheme {
                    TpinSheet(
                        title = "TPIN दर्ज करें",
                        amountPaise = 50_250L,
                        error = "TPIN_INVALID",
                        attemptsLeft = 2,
                        busy = false,
                        onSubmit = {},
                        onDismiss = {},
                    )
                }
            }
        }

        rule.waitForIdle()
        rule.onNodeWithText("पाँच सौ दो रुपये और पचास पैसे").assertExists()
        rule.onNodeWithText("गलत TPIN। कृपया पुनः प्रयास करें। 2 प्रयास शेष।").assertExists()
        rule.onNodeWithText(AgentStrings.hi.tpinCancel).assertExists()
        rule.onNodeWithText(AgentStrings.hi.tpinSubmit).assertExists()
    }
}
