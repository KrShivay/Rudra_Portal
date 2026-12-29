package com.application.rdagent.credit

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
import com.application.rdagent.common.WalletBalance
import com.application.rdagent.common.api.generated.AppGetCreditAccountsResponseAccountsItem
import com.application.rdagent.common.api.generated.AppGetCreditAccountsResponseAccountsItemModesItem
import com.application.rdagent.common.api.generated.AppGetCreditAccountsResponseLimits
import com.application.rdagent.common.ui.formatIstDate
import com.application.rdagent.common.ui.formatMillisToIstIsoDate
import com.application.rdagent.common.ui.parseIsoDateToIstMillis
import dev.rd.kit.ui.theme.KitTheme
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
class CreditScreensTest {

    @get:Rule
    val rule = createComposeRule()

    @Test
    fun homeFormDisplaysBalanceAccountsRequiredFieldsAndContinue() {
        var continueClicked = false
        var depositBanksClicked = false
        val account = AppGetCreditAccountsResponseAccountsItem(
            bankName = "HDFC Bank",
            accountLast4 = "4821",
            id = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
            ifsc = "HDFC0000240",
            modes = listOf(
                AppGetCreditAccountsResponseAccountsItemModesItem.NEFT,
                AppGetCreditAccountsResponseAccountsItemModesItem.CASH,
            ),
        )
        val state = CreditUiState(
            accounts = listOf(account),
            limits = AppGetCreditAccountsResponseLimits(
                minAmount = 10_000L,
                maxAmount = 50_000_000L,
                depositDateWindowDays = 30L,
            ),
            selectedAccountId = account.id,
            selectedMode = AppGetCreditAccountsResponseAccountsItemModesItem.NEFT,
            amountInput = "5000.00",
            depositDate = "2026-12-12",
            utr = "UTR123456",
            branchName = "Main Branch",
            branchCode = "MB01",
            remarks = "Morning float",
        )

        rule.setContent {
            KitTheme {
                CreditHomeScreen(
                    state = state,
                    wallet = WalletBalance(1_460_050L, 0L),
                    agentCode = "10000001",
                    onBack = {},
                    onOpenDepositBanks = { depositBanksClicked = true },
                    onSelectTab = {},
                    onRetryAccounts = {},
                    onSelectAccount = {},
                    onSelectMode = {},
                    onAmountChange = {},
                    onDepositDateChange = {},
                    onUtrChange = {},
                    onBranchNameChange = {},
                    onBranchCodeChange = {},
                    onRemarksChange = {},
                    onSlipPicked = { _, _, _ -> },
                    onClearSlip = {},
                    onCancelEdit = {},
                    onContinueToConfirm = { continueClicked = true },
                    onResumePending = {},
                    onDismissPendingBanner = {},
                    onRetryRequests = {},
                    onFilterRequests = {},
                    onOpenDetail = {},
                    onEditRequest = {},
                    onPromptCancelRequest = {},
                    onCancelRemarksChange = {},
                    onConfirmCancelRequest = {},
                    onDismissOutcome = {},
                )
            }
        }

        rule.onNodeWithText("₹ ••••").assertIsDisplayed()
        rule.onNodeWithText("Where to deposit").assertIsDisplayed().performClick()
        assertTrue(depositBanksClicked)
        rule.onNodeWithTag("credit-home-list").performScrollToNode(hasTestTag("credit-amount-field"))
        rule.onNodeWithTag("credit-amount-field").assertIsDisplayed()
        rule.onNodeWithText("0/10").assertDoesNotExist()
        rule.onNodeWithTag("credit-date-field").performScrollTo().assertIsDisplayed()
        rule.onNodeWithText("12 Dec 2026").assertIsDisplayed()
        rule.onNodeWithText("2026-12-12").assertDoesNotExist()
        rule.onNodeWithTag("credit-branch-name-field").assertExists()
        rule.onNodeWithTag("credit-branch-code-field").assertExists()
        rule.onNodeWithTag("credit-continue").assertIsDisplayed().performClick()
        assertTrue(continueClicked)
    }

    @Test
    fun depositDateHelpersFormatIstAndRoundTripIso() {
        assertEquals("16 Dec 2026", formatIstDate("2026-12-16"))
        val millis = parseIsoDateToIstMillis("2026-12-16")!!
        assertEquals("2026-12-16", formatMillisToIstIsoDate(millis))
    }

    @Test
    fun paymentModeUsesKitSelectWhenMoreThanThreeModes() {
        val account = AppGetCreditAccountsResponseAccountsItem(
            bankName = "HDFC Bank",
            accountLast4 = "4821",
            id = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
            ifsc = "HDFC0000240",
            modes = listOf(
                AppGetCreditAccountsResponseAccountsItemModesItem.NEFT,
                AppGetCreditAccountsResponseAccountsItemModesItem.RTGS,
                AppGetCreditAccountsResponseAccountsItemModesItem.IMPS,
                AppGetCreditAccountsResponseAccountsItemModesItem.CASH,
            ),
        )
        val state = CreditUiState(
            accounts = listOf(account),
            selectedAccountId = account.id,
            selectedMode = AppGetCreditAccountsResponseAccountsItemModesItem.NEFT,
        )

        rule.setContent {
            KitTheme {
                CreditHomeScreen(
                    state = state,
                    wallet = WalletBalance(1_460_050L, 0L),
                    agentCode = "10000001",
                    onBack = {},
                    onOpenDepositBanks = {},
                    onSelectTab = {},
                    onRetryAccounts = {},
                    onSelectAccount = {},
                    onSelectMode = {},
                    onAmountChange = {},
                    onDepositDateChange = {},
                    onUtrChange = {},
                    onBranchNameChange = {},
                    onBranchCodeChange = {},
                    onRemarksChange = {},
                    onSlipPicked = { _, _, _ -> },
                    onClearSlip = {},
                    onCancelEdit = {},
                    onContinueToConfirm = {},
                    onResumePending = {},
                    onDismissPendingBanner = {},
                    onRetryRequests = {},
                    onFilterRequests = {},
                    onOpenDetail = {},
                    onEditRequest = {},
                    onPromptCancelRequest = {},
                    onCancelRemarksChange = {},
                    onConfirmCancelRequest = {},
                    onDismissOutcome = {},
                )
            }
        }

        rule.onNodeWithTag("credit-home-list").performScrollToNode(hasTestTag("credit-mode-select"))
        rule.onNodeWithTag("credit-mode-select").assertIsDisplayed()
    }

    @Test
    @Config(qualifiers = "hi")
    fun creditHomeScreenRendersHindiStrings() {
        val account = AppGetCreditAccountsResponseAccountsItem(
            bankName = "HDFC Bank",
            accountLast4 = "4821",
            id = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
            ifsc = "HDFC0000240",
            modes = listOf(AppGetCreditAccountsResponseAccountsItemModesItem.IMPS),
        )
        val state = CreditUiState(
            accounts = listOf(account),
            selectedAccountId = account.id,
        )
        rule.setContent {
            KitTheme {
                CreditHomeScreen(
                    state = state,
                    wallet = WalletBalance(1_000_000L, 0L),
                    agentCode = "10000001",
                    onBack = {},
                    onSelectTab = {},
                    onOpenDepositBanks = {},
                    onRetryAccounts = {},
                    onSelectAccount = {},
                    onSelectMode = {},
                    onAmountChange = {},
                    onDepositDateChange = {},
                    onUtrChange = {},
                    onBranchNameChange = {},
                    onBranchCodeChange = {},
                    onRemarksChange = {},
                    onSlipPicked = { _, _, _ -> },
                    onClearSlip = {},
                    onCancelEdit = {},
                    onContinueToConfirm = {},
                    onResumePending = {},
                    onDismissPendingBanner = {},
                    onRetryRequests = {},
                    onFilterRequests = {},
                    onOpenDetail = {},
                    onEditRequest = {},
                    onPromptCancelRequest = {},
                    onCancelRemarksChange = {},
                    onConfirmCancelRequest = {},
                    onDismissOutcome = {},
                )
            }
        }

        rule.onNodeWithText(CreditStrings.hi.screenTitle).assertIsDisplayed()
        rule.onNodeWithText(CreditStrings.hi.tabNewRequest).assertIsDisplayed()
    }

    @Test
    fun allClickableNodesHaveTestTags() {
        rule.setContent {
            KitTheme {
                CreditHomeScreen(
                    state = CreditUiState(),
                    wallet = WalletBalance(1_000_000L, 0L),
                    agentCode = "10000001",
                    onBack = {},
                    onOpenDepositBanks = {},
                    onSelectTab = {},
                    onRetryAccounts = {},
                    onSelectAccount = {},
                    onSelectMode = {},
                    onAmountChange = {},
                    onDepositDateChange = {},
                    onUtrChange = {},
                    onBranchNameChange = {},
                    onBranchCodeChange = {},
                    onRemarksChange = {},
                    onSlipPicked = { _, _, _ -> },
                    onClearSlip = {},
                    onCancelEdit = {},
                    onContinueToConfirm = {},
                    onResumePending = {},
                    onDismissPendingBanner = {},
                    onRetryRequests = {},
                    onFilterRequests = {},
                    onOpenDetail = {},
                    onEditRequest = {},
                    onPromptCancelRequest = {},
                    onCancelRemarksChange = {},
                    onConfirmCancelRequest = {},
                    onDismissOutcome = {},
                )
            }
        }
        val untagged = rule.onAllNodes(hasClickAction()).fetchSemanticsNodes().filter { node ->
            SemanticsProperties.TestTag !in node.config &&
                !((SemanticsActions.SetText in node.config || SemanticsProperties.EditableText in node.config) && hasTaggedAncestor(node))
        }
        assertTrue(
            "Untagged clickable nodes: ${untagged.map { it.config.getOrNull(SemanticsProperties.Text) ?: it.config.getOrNull(SemanticsProperties.ContentDescription) }}",
            untagged.isEmpty(),
        )
    }

    @Test
    fun homeFormShowsOnlyWhitelistedDepositBanks() {
        val whitelisted = AppGetCreditAccountsResponseAccountsItem(
            bankName = "HDFC Bank",
            accountLast4 = "4821",
            id = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
            ifsc = "HDFC0000240",
            modes = listOf(AppGetCreditAccountsResponseAccountsItemModesItem.NEFT),
        )
        val nonWhitelisted = AppGetCreditAccountsResponseAccountsItem(
            bankName = "Blocked Bank",
            accountLast4 = "9999",
            id = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2",
            ifsc = "BLCK0000001",
            modes = listOf(AppGetCreditAccountsResponseAccountsItemModesItem.NEFT),
        )
        val depositBank = com.application.rdagent.common.api.generated.AppListCreditDepositBanksResponseBanksItem(
            id = whitelisted.id,
            bankName = whitelisted.bankName,
            accountLast4 = whitelisted.accountLast4,
            ifsc = whitelisted.ifsc,
            modes = listOf(com.application.rdagent.common.api.generated.AppListCreditDepositBanksResponseBanksItemModesItem.NEFT),
            depositDetails = null,
            hasCashBranches = false,
        )
        val state = CreditUiState(
            accounts = listOf(whitelisted, nonWhitelisted),
            depositBanks = listOf(depositBank),
            depositBanksLoaded = true,
        )
        rule.setContent {
            KitTheme {
                CreditHomeScreen(
                    state = state,
                    wallet = WalletBalance(100_000L, 0L),
                    agentCode = "10000001",
                    onBack = {},
                    onOpenDepositBanks = {},
                    onSelectTab = {},
                    onRetryAccounts = {},
                    onSelectAccount = {},
                    onSelectMode = {},
                    onAmountChange = {},
                    onDepositDateChange = {},
                    onUtrChange = {},
                    onBranchNameChange = {},
                    onBranchCodeChange = {},
                    onRemarksChange = {},
                    onSlipPicked = { _, _, _ -> },
                    onClearSlip = {},
                    onCancelEdit = {},
                    onContinueToConfirm = {},
                    onResumePending = {},
                    onDismissPendingBanner = {},
                    onRetryRequests = {},
                    onFilterRequests = {},
                    onOpenDetail = {},
                    onEditRequest = {},
                    onPromptCancelRequest = {},
                    onCancelRemarksChange = {},
                    onConfirmCancelRequest = {},
                    onDismissOutcome = {},
                )
            }
        }
        rule.onNodeWithTag("credit-account-${whitelisted.id}").assertIsDisplayed()
        rule.onNodeWithTag("credit-account-${nonWhitelisted.id}").assertDoesNotExist()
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
