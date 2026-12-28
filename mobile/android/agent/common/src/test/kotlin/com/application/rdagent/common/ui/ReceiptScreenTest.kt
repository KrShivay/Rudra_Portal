package com.application.rdagent.common.ui

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import dev.rd.kit.ui.theme.KitTheme
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.util.Locale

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
    fun walletBalanceRowStaysHiddenUntilRevealedAndAgainAfterTimeoutAndLeaving() {
        val receipt = ReceiptModel(
            title = "Transfer",
            status = ReceiptStatus.SUCCESS,
            amountPaise = 99_300L,
            rows = listOf(
                ReceiptRow("amount", "Amount", "₹1,000.00"),
                ReceiptRow(
                    "balance",
                    "PG wallet balance",
                    "₹24,000.00",
                    audience = ReceiptAudience.Agent,
                    walletBalancePaise = 2_400_000L,
                ),
            ),
            reference = "T-1",
            occurredAtMillis = 1765432200000L,
            message = null,
        )
        var onScreen by mutableStateOf(true)
        rule.setContent {
            KitTheme {
                if (onScreen) ReceiptScreen(receipt = receipt, onShare = {}, onDone = {})
            }
        }

        fun assertHidden() {
            rule.onNodeWithText("₹24,000.00", substring = true).assertDoesNotExist()
            rule.onNodeWithContentDescription("24,000", substring = true).assertDoesNotExist()
            rule.onNodeWithText("₹ ••••").assertExists()
        }

        fun reveal() {
            rule.onNodeWithTag("masked-balance-toggle").performScrollTo().performClick()
            rule.onNodeWithText("₹24,000.00").assertExists()
        }

        assertHidden()
        rule.onNodeWithTag("masked-balance-refresh").assertDoesNotExist()
        // The transaction amounts stay readable.
        rule.onNodeWithText("₹1,000.00").assertExists()
        assertTrue(receipt.customerRows().none { it.labelKey == "balance" })

        reveal()
        rule.mainClock.advanceTimeBy(30_100L)
        rule.waitForIdle()
        assertHidden()

        reveal()
        onScreen = false
        rule.waitForIdle()
        onScreen = true
        rule.waitForIdle()
        assertHidden()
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

    @Test
    fun customerRowsExcludeAgentRowsDuplicateReferenceAndZeroFees() {
        val receipt = ReceiptModel(
            title = AgentStrings.forLocale(Locale.ENGLISH).receiptNeutralTitle,
            status = ReceiptStatus.SUCCESS,
            amountPaise = 50000L,
            rows = listOf(
                ReceiptRow("transfer_id", "Transfer ID", "TXN-999"),
                ReceiptRow("custom_charge", "Custom charge", "₹0.00"),
                ReceiptRow("fee", "Fee", "₹5.00"),
                ReceiptRow("commission", "Commission", "₹2.50", audience = ReceiptAudience.Agent),
                ReceiptRow("balance", "PG wallet balance", "₹1,000.00", audience = ReceiptAudience.Agent),
            ),
            reference = "TXN-999",
            occurredAtMillis = 1765432200000L,
            message = null,
        )

        assertEquals("Payment receipt", AgentStrings.forLocale(Locale.ENGLISH).receiptNeutralTitle)
        assertEquals("भुगतान रसीद", AgentStrings.forLocale(Locale("hi")).receiptNeutralTitle)

        val customer = receipt.customerRows()
        assertEquals(listOf("transfer_id", "fee"), customer.map { it.labelKey })
        assertNull(receipt.displayReference())
        assertEquals(listOf("commission", "balance"), receipt.agentRows().map { it.labelKey })

        rule.setContent {
            KitTheme {
                ReceiptScreen(
                    receipt = receipt,
                    onShare = {},
                    onDone = {},
                )
            }
        }

        rule.onNodeWithText("Payment receipt").assertIsDisplayed()
        rule.onNodeWithText("TXN-999").assertIsDisplayed()
        rule.onNodeWithText("Custom charge").assertDoesNotExist()
        rule.onNodeWithTag("receipt-agent-section").performScrollTo().assertIsDisplayed()
        rule.onNodeWithText("Commission").performScrollTo().assertIsDisplayed()
    }

    @Test
    fun raiseComplaintActionAppearsOnScreenAndInvokesCallback() {
        var raised = false
        val receipt = ReceiptModel(
            title = "Payment receipt",
            status = ReceiptStatus.SUCCESS,
            amountPaise = 10000L,
            rows = listOf(ReceiptRow("mobile", "Mobile", "9876543210")),
            reference = "TXN-555",
            occurredAtMillis = 1765432200000L,
            message = null,
        )
        rule.setContent {
            KitTheme {
                ReceiptScreen(
                    receipt = receipt,
                    onShare = {},
                    onDone = {},
                    onRaiseComplaint = { raised = true },
                )
            }
        }
        rule.onNodeWithTag("receipt-raise-complaint").performScrollTo().performClick()
        assertTrue(raised)
    }
}
