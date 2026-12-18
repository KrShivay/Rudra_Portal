package com.application.rdagent.network

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performScrollToIndex
import androidx.compose.ui.test.performScrollToNode
import com.application.rdagent.common.WalletBalance
import com.application.rdagent.common.api.generated.AppListNetworkMembersResponseItemsItem
import com.application.rdagent.common.api.generated.AppListNetworkMembersResponseItemsItemStatus
import dev.rd.kit.ui.theme.KitTheme
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

@RunWith(RobolectricTestRunner::class)
class NetworkScreensTest {

    @get:Rule
    val composeRule = createComposeRule()

    @Test
    fun networkDistributorFormRendersMemberPickerAmountRemarksAndReview() {
        val member = AppListNetworkMembersResponseItemsItem(
            id = "m-1",
            name = "Aarav Telecom",
            mobile = "9811122233",
            status = AppListNetworkMembersResponseItemsItemStatus.ACTIVE,
            consented = true,
        )
        val state = NetworkUiState(
            canSend = true,
            profileLoaded = true,
            members = listOf(member),
            selectedMember = member,
        )

        composeRule.setContent {
            KitTheme {
                NetworkHomeScreen(
                    state = state,
                    wallet = WalletBalance(1_000_000L, 0L),
                    agentCode = "10000001",
                    onBack = {},
                    onSelectKind = {},
                    onMemberSearchChange = {},
                    onRetryMembers = {},
                    onSelectMember = {},
                    onNextMembersPage = {},
                    onResetMembersPage = {},
                    onIdentifierChange = {},
                    onAmountChange = {},
                    onRemarksChange = {},
                    onReviewAndQuote = {},
                    onSelectDirectionFilter = {},
                    onRefreshHistory = {},
                    onPreviousHistoryPage = {},
                    onNextHistoryPage = {},
                    onOpenTransfer = {},
                    onResumePending = {},
                    onDismissOutcome = {},
                )
            }
        }

        composeRule.onNodeWithText("Network transfers").assertIsDisplayed()
        composeRule.onNodeWithTag("network-home-list").performScrollToIndex(2)
        composeRule.onNodeWithTag("network-member-picker").assertIsDisplayed()
        composeRule.onNodeWithTag("network-member-search").assertDoesNotExist()
        composeRule.onNodeWithTag("network-amount-input").assertIsDisplayed()
        composeRule.onNodeWithText("0/10").assertDoesNotExist()
        composeRule.onNodeWithText("0/100").assertDoesNotExist()
        composeRule.onNodeWithTag("network-remarks-input").assertExists()
        composeRule.onNodeWithText("0/140").assertExists()
        composeRule.onNodeWithTag("network-review-transfer").assertIsDisplayed()
        composeRule.onNodeWithTag("network-home-list").performScrollToNode(hasTestTag("network-filter-all"))
        composeRule.onNodeWithTag("network-filter-all").assertIsDisplayed()
        composeRule.onNodeWithTag("network-filter-sent").assertIsDisplayed()
        composeRule.onNodeWithTag("network-filter-received").assertIsDisplayed()
        composeRule.onNodeWithTag("network-home-list").performScrollToNode(hasTestTag("network-history-empty"))
        composeRule.onNodeWithText("No transfers today").assertIsDisplayed()
        composeRule.onNodeWithText("Transfers from today appear here.").assertIsDisplayed()
    }
}
