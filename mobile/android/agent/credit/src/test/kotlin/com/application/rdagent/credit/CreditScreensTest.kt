package com.application.rdagent.credit

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollToNode
import com.application.rdagent.common.WalletBalance
import com.application.rdagent.common.api.generated.AppGetCreditAccountsResponseAccountsItem
import com.application.rdagent.common.api.generated.AppGetCreditAccountsResponseAccountsItemModesItem
import com.application.rdagent.common.api.generated.AppGetCreditAccountsResponseLimits
import dev.rd.kit.ui.theme.KitTheme
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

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
        rule.onNodeWithTag("credit-branch-name-field").assertExists()
        rule.onNodeWithTag("credit-branch-code-field").assertExists()
        rule.onNodeWithTag("credit-continue").assertIsDisplayed().performClick()
        assertTrue(continueClicked)
    }
}
