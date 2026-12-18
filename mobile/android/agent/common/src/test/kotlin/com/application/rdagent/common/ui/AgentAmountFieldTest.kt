package com.application.rdagent.common.ui

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import dev.rd.kit.ui.theme.KitTheme
import java.time.Instant
import java.util.Locale
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class AgentAmountFieldTest {
    @get:Rule val rule = createComposeRule()

    @Test
    fun amountFieldShowsSeparateRupeePrefixAndInlineError() {
        rule.setContent {
            KitTheme {
                AgentAmountField("50", {}, label = "Amount", error = "Minimum is 100")
            }
        }
        rule.onNodeWithText("₹", useUnmergedTree = true).assertIsDisplayed()
        rule.onNodeWithText("Minimum is 100").assertIsDisplayed()
    }

    @Test
    fun amountFieldSuppressesCounterAndPresetsDisableAboveMax() {
        var amount by mutableStateOf("")
        var lastPreset: Long? = null
        rule.setContent {
            KitTheme {
                AgentAmountFieldWithPresets(
                    value = amount,
                    onValueChange = { amount = it },
                    label = "Amount",
                    maxLength = 10,
                    maxPaise = 1500_00L,
                    onPresetSelected = { lastPreset = it },
                )
            }
        }

        rule.onNodeWithText("0/10").assertDoesNotExist()
        rule.onNodeWithText("₹100").assertIsDisplayed()
        rule.onNodeWithText("₹1,000").assertIsDisplayed()
        rule.onNodeWithText("₹100.00").assertDoesNotExist()
        rule.onNodeWithTag("amount-preset-1000").assertIsEnabled()
        rule.onNodeWithTag("amount-preset-2000").performScrollTo().assertIsNotEnabled()
        rule.onNodeWithTag("amount-preset-5000").performScrollTo().assertIsNotEnabled()

        rule.onNodeWithTag("amount-preset-1000").performScrollTo().performClick()
        assertEquals("1000", amount)
        assertEquals(1000L, lastPreset)
        rule.onNodeWithTag("amount-preset-1000").assertIsSelected()
    }
}

class IstDateTimeTest {
    @Test
    fun formatsUtcInstantsInIstIncludingTheNextCalendarDay() {
        val morning = Instant.parse("2026-12-14T06:10:00Z").toEpochMilli()
        val nextDay = Instant.parse("2026-12-14T20:10:00Z").toEpochMilli()

        assertEquals("14 Dec 2026, 11:40 AM", formatIstDateTime(morning, Locale.ENGLISH))
        assertEquals("15 Dec 2026, 01:40 AM", formatIstDateTime(nextDay, Locale.ENGLISH))
    }
}
