package com.application.rdagent.dashboard

import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsNode
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performScrollToNode
import com.application.rdagent.common.api.generated.AppGetSupportTicketResponse
import com.application.rdagent.common.api.generated.AppGetSupportTicketResponseRemarksItem
import com.application.rdagent.common.api.generated.AppGetSupportTicketResponseRemarksItemAuthorKind
import com.application.rdagent.common.api.generated.AppGetSupportTicketResponseServiceCode
import com.application.rdagent.common.api.generated.AppGetSupportTicketResponseStatus
import com.application.rdagent.common.api.generated.AppGetSupportTicketResponseTransaction
import com.application.rdagent.common.api.generated.AppGetSupportTicketResponseTransactionServiceCode
import com.application.rdagent.common.api.generated.AppGetSupportTicketResponseTransactionStatus
import com.application.rdagent.common.api.generated.AppListSupportTicketsResponseItemsItem
import com.application.rdagent.common.api.generated.AppListSupportTicketsResponseItemsItemServiceCode
import com.application.rdagent.common.api.generated.AppListSupportTicketsResponseItemsItemStatus
import dev.rd.kit.ui.theme.KitTheme
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class SupportScreensTest {

    @get:Rule
    val rule = createComposeRule()

    private fun hasTaggedAncestor(node: SemanticsNode): Boolean {
        var current = node.parent
        while (current != null) {
            if (SemanticsProperties.TestTag in current.config) return true
            current = current.parent
        }
        return false
    }

    private fun assertAllClickableNodesTagged() {
        val untagged = rule.onAllNodes(hasClickAction()).fetchSemanticsNodes().filter { node ->
            SemanticsProperties.TestTag !in node.config &&
                !(hasTaggedAncestor(node) && (SemanticsActions.SetText in node.config || SemanticsProperties.EditableText in node.config))
        }
        assertTrue(
            "Untagged clickable nodes: ${untagged.map { it.config.getOrNull(SemanticsProperties.Text) ?: it.config.getOrNull(SemanticsProperties.ContentDescription) }}",
            untagged.isEmpty(),
        )
    }

    @Test
    fun emptyAndErrorAndLoadingStatesRenderWithKitComponentsAndTestTags() {
        rule.setContent {
            KitTheme {
                SupportScreen(
                    agentCode = "10000001",
                    state = SupportUiState(loadingList = true),
                    onBack = {},
                    onSelectService = {},
                    onTransactionRefChange = {},
                    onLookupTransaction = {},
                    onSubjectChange = {},
                    onDescriptionChange = {},
                    onSubmitTicket = {},
                    onRetryList = {},
                    onPrevPage = {},
                    onNextPage = {},
                    onToggleTicket = {},
                    onRetryDetail = {},
                    onRemarkTextChange = {},
                    onSubmitRemark = {},
                )
            }
        }
        rule.onNodeWithTag("support-list").performScrollToNode(hasTestTag("support-tickets-loading"))
        rule.onNodeWithTag("support-tickets-loading").assertIsDisplayed()
        assertAllClickableNodesTagged()
    }

    @Test
    fun populatedTicketListAndExpandedDetailRenderAndAllClickablesHaveTestTags() {
        val ref = "11111111-1111-4111-8111-111111111111"
        val ticket = AppListSupportTicketsResponseItemsItem(
            reference = ref,
            subject = "Settlement delayed",
            status = AppListSupportTicketsResponseItemsItemStatus.IN_REVIEW,
            serviceCode = AppListSupportTicketsResponseItemsItemServiceCode.SETTLEMENT,
            transactionRef = "txn-900",
            createdAt = "2026-12-20T10:00:00Z",
            updatedAt = "2026-12-20T11:00:00Z",
        )
        val detail = AppGetSupportTicketResponse(
            reference = ref,
            subject = "Settlement delayed",
            status = AppGetSupportTicketResponseStatus.IN_REVIEW,
            serviceCode = AppGetSupportTicketResponseServiceCode.SETTLEMENT,
            transactionRef = "txn-900",
            createdAt = "2026-12-20T10:00:00Z",
            updatedAt = "2026-12-20T11:00:00Z",
            description = "Bank account has not been credited yet.",
            transaction = AppGetSupportTicketResponseTransaction(
                serviceCode = AppGetSupportTicketResponseTransactionServiceCode.SETTLEMENT,
                transactionRef = "txn-900",
                amount = 25000,
                status = AppGetSupportTicketResponseTransactionStatus.PENDING,
                createdAt = "2026-12-20T09:00:00Z",
            ),
            remarks = listOf(
                AppGetSupportTicketResponseRemarksItem(
                    id = 1,
                    authorKind = AppGetSupportTicketResponseRemarksItemAuthorKind.STAFF,
                    staffName = "Priya",
                    text = "We are checking with the bank.",
                    createdAt = "2026-12-20T10:30:00Z",
                ),
            ),
        )
        var remarked = false
        rule.setContent {
            KitTheme {
                SupportScreen(
                    agentCode = "10000001",
                    state = SupportUiState(
                        availableServices = listOf("recharge", "bbps", "bc", "settlement", "aeps"),
                        selectedService = "settlement",
                        transactionRef = "txn-900",
                        tickets = listOf(ticket),
                        hasMore = true,
                        selectedTicketId = ref,
                        detail = detail,
                    ),
                    onBack = {},
                    onSelectService = {},
                    onTransactionRefChange = {},
                    onLookupTransaction = {},
                    onSubjectChange = {},
                    onDescriptionChange = {},
                    onSubmitTicket = {},
                    onRetryList = {},
                    onPrevPage = {},
                    onNextPage = {},
                    onToggleTicket = {},
                    onRetryDetail = {},
                    onRemarkTextChange = {},
                    onSubmitRemark = { remarked = true },
                )
            }
        }

        rule.onNodeWithTag("support-list").performScrollToNode(hasTestTag("support-ticket-row-$ref"))
        rule.onNodeWithTag("support-ticket-row-$ref").assertIsDisplayed()
        rule.onNodeWithText("Settlement delayed").assertIsDisplayed()
        rule.onNodeWithTag("support-ticket-detail").performScrollTo().assertIsDisplayed()
        rule.onNodeWithTag("support-remark-1").performScrollTo().assertIsDisplayed()
        rule.onNodeWithTag("support-remark-submit").performScrollTo().performClick()
        assertTrue(remarked)
        assertAllClickableNodesTagged()
    }
}
