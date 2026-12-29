package com.application.rdagent.settlement

import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsNode
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollToIndex
import androidx.navigation.compose.composable
import com.application.rdagent.common.WalletBalance
import com.application.rdagent.common.api.generated.AppListSettlementAccountsResponse
import com.application.rdagent.common.api.generated.AppListSettlementAccountsResponseItemsItem
import com.application.rdagent.common.api.generated.AppListSettlementAccountsResponseItemsItemStatus
import com.application.rdagent.common.api.generated.AppListSettlementAccountsResponseLimits
import dev.rd.kit.ui.theme.KitTheme
import kotlinx.serialization.json.JsonPrimitive
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
class SettlementScreensTest {

    @get:Rule
    val composeRule = createComposeRule()

    @Test
    fun payoutHomeFormRendersAccountsLimitsAndActions() {
        val account = AppListSettlementAccountsResponseItemsItem(
            id = "acc-1",
            bankName = "HDFC Bank",
            ifsc = "HDFC0000240",
            accountMasked = "XXXXXX4321",
            holderName = "Demo Agent Enterprises",
            status = AppListSettlementAccountsResponseItemsItemStatus.ACTIVE,
            addedAt = "2026-10-01T08:00:00Z",
            payoutAllowedAt = "2026-10-01T08:30:00Z",
            deletedAt = null,
            accountNumber = "50100012344321",
        )
        val state = SettlementUiState(
            accountsData = AppListSettlementAccountsResponse(
                items = listOf(account),
                limits = AppListSettlementAccountsResponseLimits(
                    minPaise = 10_000L,
                    impsMaxPaise = 20_000_000L,
                    neftMaxPaise = 50_000_000L,
                    dailyMaxPaise = 100_000_000L,
                    dailyUsedPaise = 0L,
                    maxAccounts = JsonPrimitive(5),
                    payoutWaitHours = 24L,
                ),
            ),
            selectedAccountId = account.id,
        )

        composeRule.setContent {
            KitTheme {
                SettlementHomeScreen(
                    state = state,
                    wallet = WalletBalance(1_000_000L, 0L),
                    agentCode = "10000001",
                    onBack = {},
                    onSelectTab = {},
                    onRetryAccounts = {},
                    onRefreshToday = {},
                    onSelectAccount = {},
                    onAmountChange = {},
                    onApplyAvailable = { },
                    onSelectMode = {},
                    onReviewPayout = {},
                    onOpenAddAccount = {},
                    onOpenTransaction = {},
                    onResumePending = {},
                    onDismissOutcome = {},
                )
            }
        }

        composeRule.onNodeWithText("Settlement").assertIsDisplayed()
        composeRule.onNodeWithTag("settlement-home-list").performScrollToIndex(3)
        composeRule.onNodeWithTag("settlement-account-picker").assertIsDisplayed()
        composeRule.onNodeWithTag("settlement-amount-input").assertIsDisplayed()
        composeRule.onNodeWithTag("settlement-use-available").assertIsDisplayed()
        composeRule.onNodeWithTag("settlement-mode-group").assertExists()
        composeRule.onNodeWithTag("settlement-review-payout").assertIsDisplayed()
    }

    @Test
    fun useAvailableActionTriggersCallback() {
        var applied = false
        val account = AppListSettlementAccountsResponseItemsItem(
            id = "acc-1",
            bankName = "HDFC Bank",
            ifsc = "HDFC0000240",
            accountMasked = "XXXXXX4321",
            holderName = "Demo Agent Enterprises",
            status = AppListSettlementAccountsResponseItemsItemStatus.ACTIVE,
            addedAt = "2026-10-01T08:00:00Z",
            payoutAllowedAt = "2026-10-01T08:30:00Z",
            deletedAt = null,
            accountNumber = "50100012344321",
        )
        val state = SettlementUiState(
            accountsData = AppListSettlementAccountsResponse(
                items = listOf(account),
                limits = AppListSettlementAccountsResponseLimits(
                    minPaise = 10_000L,
                    impsMaxPaise = 20_000_000L,
                    neftMaxPaise = 50_000_000L,
                    dailyMaxPaise = 100_000_000L,
                    dailyUsedPaise = 0L,
                    maxAccounts = JsonPrimitive(5),
                    payoutWaitHours = 24L,
                ),
            ),
            selectedAccountId = account.id,
        )

        composeRule.setContent {
            KitTheme {
                SettlementHomeScreen(
                    state = state,
                    wallet = WalletBalance(1_000_000L, 0L),
                    agentCode = "10000001",
                    onBack = {},
                    onSelectTab = {},
                    onRetryAccounts = {},
                    onRefreshToday = {},
                    onSelectAccount = {},
                    onAmountChange = {},
                    onApplyAvailable = { applied = true },
                    onSelectMode = {},
                    onReviewPayout = {},
                    onOpenAddAccount = {},
                    onOpenTransaction = {},
                    onResumePending = {},
                    onDismissOutcome = {},
                )
            }
        }

        composeRule.onNodeWithTag("settlement-home-list").performScrollToIndex(3)
        composeRule.onNodeWithText("₹10,000.00").assertDoesNotExist()
        composeRule.onNodeWithTag("settlement-use-available").performClick()
        // While hidden, tapping "Use available" asks for confirmation before revealing and filling.
        assertTrue(!applied)
        composeRule.onNodeWithTag("settlement-reveal-fill-dialog").assertIsDisplayed()
        composeRule.onNodeWithText("Show and fill").performClick()
        assertTrue(applied)
        composeRule.onNodeWithTag("settlement-home-list").performScrollToIndex(0)
        composeRule.onNodeWithText("₹10,000.00").assertIsDisplayed()
    }

    @Test
    @Config(qualifiers = "hi")
    fun settlementHomeScreenRendersHindiStrings() {
        val account = AppListSettlementAccountsResponseItemsItem(
            id = "acc-1",
            bankName = "HDFC Bank",
            ifsc = "HDFC0000240",
            accountMasked = "XXXXXX4321",
            holderName = "Demo Agent Enterprises",
            status = AppListSettlementAccountsResponseItemsItemStatus.ACTIVE,
            addedAt = "2026-10-01T08:00:00Z",
            payoutAllowedAt = "2026-10-01T08:30:00Z",
            deletedAt = null,
            accountNumber = "50100012344321",
        )
        val state = SettlementUiState(
            accountsData = AppListSettlementAccountsResponse(
                items = listOf(account),
                limits = AppListSettlementAccountsResponseLimits(
                    minPaise = 10_000L,
                    impsMaxPaise = 20_000_000L,
                    neftMaxPaise = 50_000_000L,
                    dailyMaxPaise = 100_000_000L,
                    dailyUsedPaise = 0L,
                    maxAccounts = JsonPrimitive(5),
                    payoutWaitHours = 24L,
                ),
            ),
            selectedAccountId = account.id,
        )
        composeRule.setContent {
            KitTheme {
                SettlementHomeScreen(
                    state = state,
                    wallet = WalletBalance(1_000_000L, 0L),
                    agentCode = "10000001",
                    onBack = {},
                    onSelectTab = {},
                    onRetryAccounts = {},
                    onRefreshToday = {},
                    onSelectAccount = {},
                    onAmountChange = {},
                    onApplyAvailable = {},
                    onSelectMode = {},
                    onReviewPayout = {},
                    onOpenAddAccount = {},
                    onOpenTransaction = {},
                    onResumePending = {},
                    onDismissOutcome = {},
                )
            }
        }

        composeRule.onNodeWithText(SettlementStrings.hi.tabAccounts).assertIsDisplayed()
        composeRule.onNodeWithText(SettlementStrings.hi.reviewPayoutButton).assertExists()
        composeRule.onNodeWithText(SettlementStrings.hi.settlementLimitsTitle).assertExists()
        composeRule.onNodeWithText(SettlementStrings.hi.minimumPayoutLabel).assertExists()
        composeRule.onNodeWithText(SettlementStrings.hi.impsMaximumLabel).assertExists()
        composeRule.onNodeWithText(SettlementStrings.hi.neftMaximumLabel).assertExists()
        composeRule.onNodeWithText(SettlementStrings.hi.dailyRemainingLabel).assertExists()
        org.junit.Assert.assertEquals("समाप्ति:", SettlementStrings.hi.otpExpiresInPrefix)
    }

    @Test
    fun allClickableNodesHaveTestTags() {
        composeRule.setContent {
            KitTheme {
                SettlementHomeScreen(
                    state = SettlementUiState(),
                    wallet = WalletBalance(1_000_000L, 0L),
                    agentCode = "10000001",
                    onBack = {},
                    onSelectTab = {},
                    onRetryAccounts = {},
                    onRefreshToday = {},
                    onSelectAccount = {},
                    onAmountChange = {},
                    onApplyAvailable = {},
                    onSelectMode = {},
                    onReviewPayout = {},
                    onOpenAddAccount = {},
                    onOpenTransaction = {},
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
    fun cancellingFirstLoadOnLeaveStillLoadsOnSecondVisit() {
        var accountsCalls = 0
        val host = FakeSettlementHost(
            getHandler = { path ->
                if (path == "/app/settlement/v1/accounts") {
                    accountsCalls++
                    if (accountsCalls == 1) throw kotlinx.coroutines.CancellationException("left screen")
                    dev.rd.kit.core.http.RawHttpResponse(200, """{"accounts":[],"cooldownHours":24,"dailyLimit":100000,"perTxnMin":1000,"perTxnMax":50000,"modes":["IMPS"]}""".toByteArray(), null, "req-1", 5)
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
                    SettlementModule.register(this, host)
                }
            }
        }
        composeRule.runOnIdle { nav.navigate(SettlementRoutes.HOME) }
        composeRule.waitUntil(3_000L) { accountsCalls == 1 }
        composeRule.runOnIdle { nav.popBackStack() }
        composeRule.mainClock.advanceTimeBy(1_000L)
        composeRule.runOnIdle { nav.navigate(SettlementRoutes.HOME) }
        composeRule.waitUntil(3_000L) { accountsCalls == 2 }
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
