package com.application.rdagent.bbps

import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsNode
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollToNode
import com.application.rdagent.common.WalletBalance
import com.application.rdagent.common.api.generated.AppFetchBbpsBillResponse
import com.application.rdagent.common.api.generated.AppListBbpsBillersResponseItemsItem
import com.application.rdagent.common.api.generated.AppListBbpsBillersResponseItemsItemAmountRule
import com.application.rdagent.common.api.generated.AppListBbpsBillersResponseItemsItemParamsItem
import com.application.rdagent.common.api.generated.AppListBbpsBillersResponseItemsItemParamsItemOptionsItem
import com.application.rdagent.common.api.generated.AppListBbpsCategoriesResponseItemsItem
import com.application.rdagent.common.api.generated.AppListBbpsComplaintReasonsResponseItemsItem
import com.application.rdagent.common.api.generated.AppListBbpsComplaintsResponseItemsItem
import com.application.rdagent.common.api.generated.AppListBbpsComplaintsResponseItemsItemStatus
import dev.rd.kit.ui.theme.KitTheme
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(qualifiers = "w411dp-h915dp-xxhdpi")
class BbpsScreensTest {

    @get:Rule
    val rule = createComposeRule()

    @Test
    fun payScreenDisplaysFetchedBillAndReviewButton() {
        var reviewClicked = false
        val biller = AppListBbpsBillersResponseItemsItem(
            id = "elec-bses",
            name = "BSES Rajdhani",
            category = "ELEC",
            fetchRequired = true,
            amountRule = AppListBbpsBillersResponseItemsItemAmountRule.EXACT,
            params = listOf(
                AppListBbpsBillersResponseItemsItemParamsItem(
                    name = "consumerNo",
                    label = "Consumer number",
                    regex = "^[0-9]{10}$",
                    required = true,
                    maxLength = 10,
                ),
            ),
        )
        val bill = AppFetchBbpsBillResponse(
            fetchRef = "f-1",
            customerName = "Amit Kumar",
            billNumber = "B-2026-001",
            dueDate = "2026-12-25",
            amount = 125000L,
            expiresAt = "2099-01-01T00:00:00Z",
        )
        val state = BbpsUiState(
            selectedBiller = biller,
            paramValues = mapOf("consumerNo" to "1234567890"),
            fetchedBill = bill,
        )

        rule.setContent {
            KitTheme {
                BbpsPayScreen(
                    state = state,
                    wallet = WalletBalance(1_460_050L, 0L),
                    agentCode = "10000001",
                    onBack = {},
                    onParamChange = { _, _ -> },
                    onAmountChange = {},
                    onUseBillAmount = {},
                    onFetchBill = {},
                    onReviewPayment = { reviewClicked = true },
                    onDismissOutcome = {},
                )
            }
        }

        rule.onNodeWithTag("bbps-pay-list").performScrollToNode(hasText("Amit Kumar"))
        rule.onNodeWithText("Amit Kumar").assertIsDisplayed()
        rule.onAllNodesWithText("₹1,250.00").onFirst().assertIsDisplayed()
        rule.onNodeWithTag("bbps-review-payment").assertIsDisplayed().performClick()
        assertTrue(reviewClicked)
    }

    @Test
    fun consentGateBlocksCategoriesUntilAccepted() {
        var acceptedClicked = false
        var goHomeClicked = false
        val state = BbpsUiState(
            consentStatus = BbpsConsentStatus.PENDING,
            consentMessage = "Please accept BBPS operating terms.",
            consentCheckboxError = "Confirm the BBPS terms before continuing.",
            categories = listOf(AppListBbpsCategoriesResponseItemsItem("ELEC", "Electricity")),
        )

        rule.setContent {
            KitTheme {
                BbpsCategoriesScreen(
                    state = state,
                    agentCode = "10000001",
                    onBack = { goHomeClicked = true },
                    onRetry = {},
                    onSubmitConsent = { acceptedClicked = true },
                    onSelectCategory = {},
                    onResumePending = {},
                    onDismissOutcome = {},
                )
            }
        }

        rule.onNodeWithTag("bbps-categories-grid").assertDoesNotExist()
        rule.onNodeWithTag("bbps-consent-dialog").assertIsDisplayed()
        rule.onNodeWithText("Please accept BBPS operating terms.").assertIsDisplayed()
        rule.onNodeWithTag("bbps-consent-checkbox-error").assertIsDisplayed()
        rule.onNodeWithText("Accept & continue").performClick()
        assertTrue(acceptedClicked)
        rule.onNodeWithText("Go to Home").performClick()
        assertTrue(goHomeClicked)
    }

    @Test
    fun paramWithOptionsRendersPicker() {
        val biller = AppListBbpsBillersResponseItemsItem(
            id = "elec-bses",
            name = "BSES Rajdhani",
            category = "ELEC",
            fetchRequired = true,
            amountRule = AppListBbpsBillersResponseItemsItemAmountRule.EXACT,
            params = listOf(
                AppListBbpsBillersResponseItemsItemParamsItem(
                    name = "circle",
                    label = "Circle",
                    regex = "^[A-Z]+$",
                    required = true,
                    maxLength = 32,
                    options = listOf(
                        AppListBbpsBillersResponseItemsItemParamsItemOptionsItem("SOUTH", "South Delhi"),
                        AppListBbpsBillersResponseItemsItemParamsItemOptionsItem("WEST", "West Delhi"),
                    ),
                ),
            ),
        )
        val state = BbpsUiState(
            selectedBiller = biller,
            paramValues = mapOf("circle" to "SOUTH"),
        )

        rule.setContent {
            KitTheme {
                BbpsPayScreen(
                    state = state,
                    wallet = WalletBalance(1_460_050L, 0L),
                    agentCode = "10000001",
                    onBack = {},
                    onParamChange = { _, _ -> },
                    onAmountChange = {},
                    onUseBillAmount = {},
                    onFetchBill = {},
                    onReviewPayment = {},
                    onDismissOutcome = {},
                )
            }
        }

        rule.onNodeWithTag("bbps-param-circle").assertIsDisplayed()
        rule.onNodeWithText("South Delhi").assertIsDisplayed()
    }

    @Test
    fun raiseComplaintDialogShowsInlineValidationErrors() {
        var submitClicked = false
        val state = BbpsUiState(
            complaintDialogTxnId = "txn-1",
            complaintReasons = listOf(
                AppListBbpsComplaintReasonsResponseItemsItem("TXN_FAILED_DEBITED", "Transaction failed, amount debited"),
            ),
            complaintErrors = ComplaintFieldErrors(
                disposition = "Select a complaint type.",
                description = "Enter complaint details.",
            ),
        )

        rule.setContent {
            KitTheme {
                BbpsRaiseComplaintDialog(
                    state = state,
                    onDismiss = {},
                    onRetryReasons = {},
                    onDispositionChange = {},
                    onDescriptionChange = {},
                    onSubmit = { submitClicked = true },
                )
            }
        }

        rule.onNodeWithTag("bbps-raise-complaint-dialog").assertIsDisplayed()
        rule.onNodeWithText("Select a complaint type.").assertIsDisplayed()
        rule.onNodeWithText("Enter complaint details.").assertIsDisplayed()
        rule.onNodeWithText("Submit complaint").performClick()
        assertTrue(submitClicked)
    }

    @Test
    fun complaintsTabDisplaysListAndLoadMore() {
        var loadMoreClicked = false
        val state = BbpsUiState(
            consentStatus = BbpsConsentStatus.ACCEPTED,
            homeTab = BbpsHomeTab.COMPLAINTS,
            complaints = listOf(
                AppListBbpsComplaintsResponseItemsItem(
                    id = "c-1",
                    complaintRef = "CMP-1001",
                    transactionId = "txn-1",
                    disposition = "TXN_FAILED_DEBITED",
                    dispositionLabel = "Transaction failed, amount debited",
                    description = "Amount debited but bill not updated",
                    status = AppListBbpsComplaintsResponseItemsItemStatus.OPEN,
                    resolution = null,
                    createdAt = "2026-12-14T10:30:00Z",
                    updatedAt = "2026-12-14T10:30:00Z",
                ),
            ),
            complaintsNextCursor = "cursor-2",
        )

        rule.setContent {
            KitTheme {
                BbpsCategoriesScreen(
                    state = state,
                    agentCode = "10000001",
                    onBack = {},
                    onRetry = {},
                    onSelectCategory = {},
                    onLoadMoreComplaints = { loadMoreClicked = true },
                    onResumePending = {},
                    onDismissOutcome = {},
                )
            }
        }

        rule.onNodeWithText("CMP-1001").assertIsDisplayed()
        rule.onNodeWithText("Transaction failed, amount debited").assertIsDisplayed()
        rule.onNodeWithTag("bbps-complaints-load-more").performClick()
        assertTrue(loadMoreClicked)
    }

    @Test
    fun allClickableNodesHaveTestTags() {
        rule.setContent {
            KitTheme {
                BbpsCategoriesScreen(
                    state = BbpsUiState(
                        consentStatus = BbpsConsentStatus.ACCEPTED,
                        categories = listOf(
                            AppListBbpsCategoriesResponseItemsItem(
                                code = "electricity",
                                name = "Electricity",
                            ),
                        ),
                    ),
                    agentCode = "10000001",
                    onBack = {},
                    onRetry = {},
                    onSelectCategory = {},
                    onResumePending = {},
                    onDismissOutcome = {},
                )
            }
        }
        val untagged = rule.onAllNodes(hasClickAction()).fetchSemanticsNodes().filter { node ->
            SemanticsProperties.TestTag !in node.config &&
                !(SemanticsActions.SetText in node.config && hasTaggedAncestor(node))
        }
        assertTrue(
            "Untagged clickable nodes: ${untagged.map { it.config.getOrNull(SemanticsProperties.Text) ?: it.config.getOrNull(SemanticsProperties.ContentDescription) }}",
            untagged.isEmpty(),
        )
    }

    private fun hasTaggedAncestor(node: SemanticsNode): Boolean {
        var cur = node.parent
        while (cur != null) {
            if (SemanticsProperties.TestTag in cur.config) return true
            cur = cur.parent
        }
        return false
    }
}
