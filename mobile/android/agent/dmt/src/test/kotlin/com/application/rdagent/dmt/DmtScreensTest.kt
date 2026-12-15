package com.application.rdagent.dmt

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performScrollToNode
import com.application.rdagent.common.WalletBalance
import com.application.rdagent.common.api.generated.AppListDmtBeneficiariesResponseItemsItem
import com.application.rdagent.common.api.generated.AppQuoteDmtResponse
import dev.rd.kit.ui.theme.KitTheme
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

@RunWith(RobolectricTestRunner::class)
class DmtScreensTest {

    @get:Rule
    val rule = createComposeRule()

    @Test
    fun senderLookupAndCardRenderCorrectly() {
        var lookupClicked = false
        val state = DmtUiState(mobileInput = "9876543210")

        rule.setContent {
            KitTheme {
                DmtSenderScreen(
                    state = state,
                    wallet = WalletBalance(1_000_000L, 0L),
                    agentCode = "10000001",
                    onBack = {},
                    onMobileChange = {},
                    onLookupSender = { lookupClicked = true },
                    onClearSender = {},
                    onRegisterNameChange = {},
                    onRegisterSender = {},
                    onRegisterOtpChange = {},
                    onVerifySenderOtp = {},
                    onOpenKyc = {},
                    onSelectKycTab = {},
                    onKycAadhaarChange = {},
                    onKycConsentChange = {},
                    onStartKycOtp = {},
                    onKycOtpChange = {},
                    onVerifyKycOtp = {},
                    onResetKycOtp = {},
                    onContinueToBeneficiaries = {},
                    onResumePending = {},
                    onDismissOutcome = {},
                )
            }
        }

        rule.onNodeWithText("₹ ••••").assertIsDisplayed()
        rule.onNodeWithTag("dmt-lookup-button").assertIsDisplayed().performClick()
        assertTrue(lookupClicked)
    }

    @Test
    fun beneficiariesAndAddDialogShowBothVerifyAndAddButtons() {
        var verifyAndAddClicked = false
        var addOnlyClicked = false
        val bene = AppListDmtBeneficiariesResponseItemsItem(
            id = "b1",
            name = "Neha Gupta",
            bankName = "State Bank of India",
            ifsc = "SBIN0000001",
            accountMasked = "••••9012",
            verified = true,
            verifiedName = "NEHA GUPTA",
            accountNumber = "123456789012",
        )
        val state = DmtUiState(
            sender = DmtSender(
                mobile = "9876543210",
                name = "Aarav Sharma",
                status = DmtSenderStatus.ACTIVE,
                kyc = DmtKycStatus.VERIFIED,
                aadhaarMasked = "XXXXXXXX1234",
                monthlyLimitPaise = 2_500_000L,
                usedLimitPaise = 500_000L,
                availableLimitPaise = 2_000_000L,
            ),
            beneficiaries = listOf(bene),
            selectedBeneficiaryId = "b1",
            showAddBeneficiary = true,
        )

        rule.setContent {
            KitTheme {
                DmtBeneficiariesScreen(
                    state = state,
                    agentCode = "10000001",
                    onBack = {},
                    onRetryBeneficiaries = {},
                    onSearchChange = {},
                    onSelectBeneficiary = {},
                    onOpenAddBeneficiary = {},
                    onVerifyExisting = {},
                    onRequestDelete = {},
                    onConfirmDelete = {},
                    onCancelDelete = {},
                    onContinueToAmount = {},
                    onAddNameChange = {},
                    onAddAccountChange = {},
                    onAddConfirmAccountChange = {},
                    onAddIfscChange = {},
                    onRetryIfsc = {},
                    onAddDirectly = { addOnlyClicked = true },
                    onVerifyAndAdd = { verifyAndAddClicked = true },
                    onCloseAdd = {},
                    onRetryVerifyQuote = {},
                    onSubmitVerify = {},
                    onSaveVerifiedDraft = {},
                    onCloseVerify = {},
                    onDismissOutcome = {},
                )
            }
        }

        rule.onNodeWithTag("dmt-verify-and-add-btn").performScrollTo().assertIsDisplayed().performClick()
        assertTrue(verifyAndAddClicked)
        rule.onNodeWithTag("dmt-add-only-btn").performScrollTo().assertIsDisplayed().performClick()
        assertTrue(addOnlyClicked)
    }

    @Test
    fun amountScreenDisplaysQuoteAndModes() {
        var nextClicked = false
        val bene = AppListDmtBeneficiariesResponseItemsItem(
            id = "b1",
            name = "Neha Gupta",
            bankName = "State Bank of India",
            ifsc = "SBIN0000001",
            accountMasked = "••••9012",
            verified = true,
            verifiedName = "NEHA GUPTA",
            accountNumber = "123456789012",
        )
        val state = DmtUiState(
            sender = DmtSender(
                mobile = "9876543210",
                name = "Aarav Sharma",
                status = DmtSenderStatus.ACTIVE,
                kyc = DmtKycStatus.VERIFIED,
                aadhaarMasked = "XXXXXXXX1234",
                monthlyLimitPaise = 2_500_000L,
                usedLimitPaise = 500_000L,
                availableLimitPaise = 2_000_000L,
            ),
            beneficiaries = listOf(bene),
            selectedBeneficiaryId = "b1",
            amountInput = "1000",
            transferQuote = AppQuoteDmtResponse(
                quoteRef = "q-1",
                amount = 100_000L,
                fee = 1_000L,
                total = 101_000L,
                expiresAt = "2099-01-01T00:00:00Z",
            ),
        )

        rule.setContent {
            KitTheme {
                DmtAmountScreen(
                    state = state,
                    wallet = WalletBalance(1_000_000L, 0L),
                    onBack = {},
                    onChangeSender = {},
                    onChangeBeneficiary = {},
                    onAmountChange = {},
                    onApplyQuickAmount = {},
                    onSelectMode = {},
                    onRefreshQuote = {},
                    onContinueToConfirm = { nextClicked = true },
                )
            }
        }

        rule.onNodeWithTag("dmt-amount-list").performScrollToNode(hasTestTag("dmt-mode-imps"))
        rule.onNodeWithTag("dmt-mode-imps").assertIsDisplayed()
        rule.onNodeWithTag("dmt-amount-list").performScrollToNode(hasTestTag("dmt-mode-neft"))
        rule.onNodeWithTag("dmt-mode-neft").assertIsDisplayed()
        rule.onNodeWithTag("dmt-amount-next").assertIsDisplayed().performClick()
        assertTrue(nextClicked)
    }
}
