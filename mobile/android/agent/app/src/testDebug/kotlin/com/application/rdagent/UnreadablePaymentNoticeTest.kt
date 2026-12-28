package com.application.rdagent

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import dev.rd.kit.ui.theme.KitTheme
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class UnreadablePaymentNoticeTest {
    @get:Rule
    val composeRule = createComposeRule()

    @Test
    fun tellsTheAgentToCheckAndRecordsTheAcknowledgement() {
        var acknowledged = 0
        composeRule.setContent {
            KitTheme { UnreadablePaymentNotice(isNeeded = { true }, onAcknowledge = { acknowledged += 1 }) }
        }

        composeRule.onNodeWithText(AppStrings.unreadablePaymentBody).assertIsDisplayed()
        composeRule.onNodeWithTag("kit-outcome-close").performClick()

        composeRule.onNodeWithText(AppStrings.unreadablePaymentBody).assertDoesNotExist()
        assertEquals(1, acknowledged)
    }
}
