package com.application.rdagent.network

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
import androidx.compose.ui.test.performScrollToIndex
import androidx.compose.ui.test.performScrollToNode
import androidx.navigation.compose.composable
import com.application.rdagent.common.WalletBalance
import com.application.rdagent.common.api.generated.AppListNetworkMembersResponseItemsItem
import com.application.rdagent.common.api.generated.AppListNetworkMembersResponseItemsItemStatus
import dev.rd.kit.ui.theme.KitTheme
import org.junit.Assert.assertTrue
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
            balance = 0,
            reversible = false,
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

    @Test
    fun allClickableNodesHaveTestTags() {
        val member = AppListNetworkMembersResponseItemsItem(
            id = "m-1",
            name = "Aarav Telecom",
            mobile = "9811122233",
            status = AppListNetworkMembersResponseItemsItemStatus.ACTIVE,
            consented = true,
            balance = 0,
            reversible = false,
        )
        composeRule.setContent {
            KitTheme {
                NetworkHomeScreen(
                    state = NetworkUiState(canSend = true, profileLoaded = true, members = listOf(member), selectedMember = member),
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
        val untagged = composeRule.onAllNodes(hasClickAction()).fetchSemanticsNodes().filter { node ->
            SemanticsProperties.TestTag !in node.config &&
                !((SemanticsActions.SetText in node.config || SemanticsProperties.EditableText in node.config) && hasTaggedAncestor(node))
        }
        assertTrue(
            "Untagged clickable nodes: ${untagged.map { it.config.getOrNull(SemanticsProperties.Text) ?: it.config.getOrNull(SemanticsProperties.ContentDescription) }}",
            untagged.isEmpty(),
        )
    }

    @Test
    fun reversalScreensAllClickableNodesHaveTestTags() {
        val member1 = AppListNetworkMembersResponseItemsItem(
            id = "m-1",
            name = "Aarav Telecom",
            mobile = "9811122233",
            status = AppListNetworkMembersResponseItemsItemStatus.ACTIVE,
            consented = true,
            balance = 250000L,
            reversible = true,
        )
        composeRule.setContent {
            KitTheme {
                NetworkHomeScreen(
                    state = NetworkUiState(
                        kind = NetworkKind.REVERSAL,
                        canSend = true,
                        profileLoaded = true,
                        members = listOf(member1),
                        selectedMember = member1,
                        amountInput = "500",
                    ),
                    wallet = WalletBalance(100_000L, 0L),
                    agentCode = "10000001",
                    onBack = {},
                    onSelectKind = {},
                    onMemberSearchChange = {},
                    onRetryMembers = {},
                    onSelectMember = {},
                    onSelectReversalMember = {},
                    onClearReversalMember = {},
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
        val untagged = composeRule.onAllNodes(hasClickAction()).fetchSemanticsNodes().filter { node ->
            SemanticsProperties.TestTag !in node.config &&
                !((SemanticsActions.SetText in node.config || SemanticsProperties.EditableText in node.config) && hasTaggedAncestor(node))
        }
        assertTrue(
            "Untagged clickable nodes in reversal screen: ${untagged.map { it.config.getOrNull(SemanticsProperties.Text) ?: it.config.getOrNull(SemanticsProperties.ContentDescription) }}",
            untagged.isEmpty(),
        )
    }

    @Test
    fun cancellingFirstLoadOnLeaveStillLoadsOnSecondVisit() {
        var profileCalls = 0
        val host = FakeNetworkHost(
            getHandler = { path ->
                if (path == "/app/dashboard/v1/profile") {
                    profileCalls++
                    if (profileCalls == 1) throw kotlinx.coroutines.CancellationException("left screen")
                    dev.rd.kit.core.http.RawHttpResponse(200, """{"role":"agent","canSend":false,"consented":true}""".toByteArray(), null, "req-1", 5)
                } else {
                    dev.rd.kit.core.http.RawHttpResponse(200, """{"items":[],"nextCursor":null}""".toByteArray(), null, "req-1", 5)
                }
            },
        )
        lateinit var nav: androidx.navigation.NavHostController
        composeRule.setContent {
            nav = androidx.navigation.compose.rememberNavController()
            KitTheme {
                androidx.navigation.compose.NavHost(navController = nav, startDestination = "start") {
                    composable("start") {}
                    NetworkModule.register(this, host)
                }
            }
        }
        composeRule.runOnIdle { nav.navigate(NetworkRoutes.HOME) }
        composeRule.waitUntil(3_000L) { profileCalls == 1 }
        composeRule.runOnIdle { nav.popBackStack() }
        composeRule.mainClock.advanceTimeBy(1_000L)
        composeRule.runOnIdle { nav.navigate(NetworkRoutes.HOME) }
        composeRule.waitUntil(3_000L) { profileCalls == 2 }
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
