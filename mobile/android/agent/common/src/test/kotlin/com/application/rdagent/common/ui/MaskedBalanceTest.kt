package com.application.rdagent.common.ui

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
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

@RunWith(RobolectricTestRunner::class)
class MaskedBalanceTest {

    @get:Rule
    val rule = createComposeRule()

    @Test
    fun maskedByDefaultTogglesRevealAndNeverExposesBalanceWhileMasked() {
        var refreshCalls = 0
        rule.setContent {
            KitTheme {
                MaskedBalance(
                    amountPaise = 1_460_050L,
                    heldPaise = 50_000L,
                    onRefresh = { refreshCalls += 1 },
                    label = "Available balance:",
                )
            }
        }

        // Masked by default; balance & held amounts are not in the UI/accessibility tree.
        rule.onNodeWithText("₹ ••••").assertIsDisplayed()
        rule.onNodeWithText("₹14,600.50").assertDoesNotExist()
        rule.onNodeWithText("Held ₹500.00").assertDoesNotExist()

        // Toggle eye -> reveals balance and held amount.
        rule.onNodeWithTag("masked-balance-toggle").performClick()
        rule.onNodeWithText("₹14,600.50").assertIsDisplayed()
        rule.onNodeWithText("Held ₹500.00").assertIsDisplayed()

        // Refresh triggers callback.
        rule.onNodeWithTag("masked-balance-refresh").performClick()
        assertEquals(1, refreshCalls)

        // Toggle eye again -> hides balance.
        rule.onNodeWithTag("masked-balance-toggle").performClick()
        rule.onNodeWithText("₹ ••••").assertIsDisplayed()
        rule.onNodeWithText("₹14,600.50").assertDoesNotExist()
    }

    @Test
    fun remasksWhenSessionLockedAndAfterTimeout() {
        var locked by mutableStateOf(false)
        rule.setContent {
            KitTheme {
                MaskedBalance(
                    amountPaise = 500_000L,
                    onRefresh = {},
                    sessionLocked = locked,
                    autoRemaskMillis = 150L,
                )
            }
        }

        rule.onNodeWithTag("masked-balance-toggle").performClick()
        rule.onNodeWithText("₹5,000.00").assertIsDisplayed()

        // Session lock immediately re-masks.
        locked = true
        rule.waitForIdle()
        rule.onNodeWithText("₹ ••••").assertIsDisplayed()

        // Unlock, reveal, and verify auto-remask timeout.
        locked = false
        rule.waitForIdle()
        rule.onNodeWithTag("masked-balance-toggle").performClick()
        rule.onNodeWithText("₹5,000.00").assertIsDisplayed()

        rule.mainClock.advanceTimeBy(200L)
        rule.waitForIdle()
        rule.onNodeWithText("₹ ••••").assertIsDisplayed()
    }
}
