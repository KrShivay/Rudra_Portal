package com.application.rdagent.common.ui

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import dev.rd.kit.ui.theme.KitTheme
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class ReceiptScreenTest {

    @get:Rule
    val rule = createComposeRule()

    @Test
    fun filtersAadhaarAndPidRowsShowsMessageAndHandlesShare() {
        var shared = false
        var printed = false
        var invoiced = false

        val receipt = ReceiptModel(
            title = "AePS receipt",
            status = ReceiptStatus.SUCCESS,
            amountPaise = 150000L,
            rows = listOf(
                ReceiptRow("mobile", "Customer mobile", "9876543210"),
                ReceiptRow("aadhaar_masked", "Aadhaar", "XXXX XXXX 1234"),
                ReceiptRow("biometric_pid", "PID data", "SENSITIVE-PID"),
                ReceiptRow("utr", "UTR", "UTR1234567890"),
            ),
            reference = "RRN-778899",
            occurredAtMillis = 1765432200000L,
            message = "Withdrawal processed by bank.",
        )

        rule.setContent {
            KitTheme {
                ReceiptScreen(
                    receipt = receipt,
                    onShare = { shared = true },
                    onPrint = { printed = true },
                    onInvoice = { invoiced = true },
                    onDone = {},
                )
            }
        }

        rule.onNodeWithText("9876543210").assertIsDisplayed()
        rule.onNodeWithText("UTR1234567890").assertIsDisplayed()
        rule.onNodeWithText("RRN-778899").performScrollTo().assertIsDisplayed()
        rule.onNodeWithText("Withdrawal processed by bank.").performScrollTo().assertIsDisplayed()
        rule.onNodeWithText("XXXX XXXX 1234").assertDoesNotExist()
        rule.onNodeWithText("SENSITIVE-PID").assertDoesNotExist()

        rule.onNodeWithTag("receipt-share").performScrollTo().performClick()
        assertTrue(shared)

        rule.onNodeWithTag("receipt-print").performScrollTo().assertIsDisplayed().performClick()
        assertTrue(printed)

        rule.onNodeWithTag("receipt-invoice").performScrollTo().performClick()
        assertTrue(invoiced)
    }

    @Test
    fun newTransactionActionAppearsOnlyForAFinalFreshReceipt() {
        var status by mutableStateOf(ReceiptStatus.PENDING)
        var fresh by mutableStateOf(true)
        var started = false
        rule.setContent {
            KitTheme {
                ReceiptScreen(
                    receipt = ReceiptModel(
                        title = "Transfer",
                        status = status,
                        amountPaise = null,
                        rows = emptyList(),
                        reference = null,
                        occurredAtMillis = 1765432200000L,
                        message = null,
                    ),
                    onShare = {},
                    onDone = {},
                    onNewTransaction = if (fresh) ({ started = true }) else null,
                )
            }
        }

        rule.onNodeWithText(AgentStrings.newTransaction).assertDoesNotExist()
        rule.runOnIdle { status = ReceiptStatus.SUCCESS }
        rule.onNodeWithText(AgentStrings.newTransaction).performScrollTo().performClick()
        assertTrue(started)
        rule.runOnIdle { fresh = false }
        rule.onNodeWithText(AgentStrings.receiptDone).performScrollTo().assertIsDisplayed()
    }
}
