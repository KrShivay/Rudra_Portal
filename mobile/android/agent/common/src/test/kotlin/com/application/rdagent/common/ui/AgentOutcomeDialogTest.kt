package com.application.rdagent.common.ui

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import dev.rd.kit.ui.theme.KitTheme
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class AgentOutcomeDialogTest {

    @get:Rule
    val rule = createComposeRule()

    @Test
    fun successOutcomeCopiesSupportStripAndRequiresExplicitClose() {
        var closed = false
        var copied = ""
        rule.setContent {
            KitTheme {
                AgentOutcomeDialog(
                    status = ReceiptStatus.SUCCESS,
                    title = "Transfer complete",
                    message = "Money transfer succeeded.",
                    onClose = { closed = true },
                    onCopySupport = { copied = it },
                    support = SupportDetails(
                        agentCode = "AG-9001",
                        requestId = "req_success",
                        occurredAtMillis = 1765432200000L,
                        appVersionLabel = "App 1.0.0",
                    ),
                )
            }
        }

        rule.onNodeWithText("Money transfer succeeded.").assertIsDisplayed()
        rule.onNodeWithTag("kit-outcome-support-footer").assertIsDisplayed()
        rule.onNodeWithTag("kit-outcome-support-row").assertIsDisplayed()
        rule.onNodeWithText("Ref AG-9001 · req_succ").assertIsDisplayed()
        rule.onNodeWithTag("kit-outcome-details").assertDoesNotExist()
        rule.onNodeWithTag("kit-outcome-copy").performClick()
        assertTrue(copied.contains("req_success"))
        assertTrue(copied.contains("App 1.0.0"))
        assertTrue(copied.contains(formatIstDateTime(1765432200000L)))
        rule.onNodeWithTag("kit-outcome-close").performClick()
        assertTrue(closed)
    }

    @Test
    fun failedOutcomeCollapsesDetailsByDefaultAndExpandsOnToggle() {
        rule.setContent {
            KitTheme {
                AgentOutcomeDialog(
                    status = ReceiptStatus.FAILED,
                    title = "Transfer failed",
                    message = "Upstream bank timeout — please check status.",
                    onClose = {},
                    support = SupportDetails(
                        agentCode = "AG-9001",
                        requestId = "req_fail_42",
                        occurredAtMillis = 1765432200000L,
                        appVersionLabel = "App 1.0.0 (1)",
                    ),
                )
            }
        }

        rule.onNodeWithText("Upstream bank timeout — please check status.").assertIsDisplayed()
        rule.onNodeWithTag("kit-outcome-support-footer").assertIsDisplayed()
        rule.onNodeWithText("Ref AG-9001 · req_fail").assertIsDisplayed()
        rule.onNodeWithTag("kit-outcome-details").assertDoesNotExist()
        rule.onNodeWithText("Request req_fail_42").assertDoesNotExist()

        rule.onNodeWithTag("kit-outcome-details-toggle").performClick()
        rule.onNodeWithTag("kit-outcome-details").assertIsDisplayed()
        rule.onNodeWithText("Ref AG-9001").assertIsDisplayed()
        rule.onNodeWithText("Request req_fail_42").assertIsDisplayed()
        rule.onNodeWithText("App 1.0.0 (1)").assertIsDisplayed()
    }

    @Test
    fun raiseComplaintActionRendersInSupportFooterWhenProvided() {
        var raised = false
        rule.setContent {
            KitTheme {
                AgentOutcomeDialog(
                    status = ReceiptStatus.FAILED,
                    title = "Transfer failed",
                    message = "Timed out.",
                    onClose = {},
                    onRaiseComplaint = { raised = true },
                    support = SupportDetails(agentCode = "AG-9001", requestId = "req_123"),
                )
            }
        }
        rule.onNodeWithTag("kit-outcome-raise-complaint").performClick()
        assertTrue(raised)
    }
}
