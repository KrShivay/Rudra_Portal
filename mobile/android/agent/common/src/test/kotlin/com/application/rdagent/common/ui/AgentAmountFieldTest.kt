package com.application.rdagent.common.ui

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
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
