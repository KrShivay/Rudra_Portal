package com.application.rdagent.pg

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollToIndex
import androidx.compose.ui.test.performScrollToNode
import com.application.rdagent.common.api.generated.AppCreatePgIntraTransferResponse
import com.application.rdagent.common.api.generated.AppCreatePgIntraTransferResponseRecipient
import com.application.rdagent.common.api.generated.AppGetPgCreditRequestResponse
import com.application.rdagent.common.api.generated.AppGetPgCreditRequestResponseAccount
import com.application.rdagent.common.api.generated.AppGetPgCreditRequestResponseMode
import com.application.rdagent.common.api.generated.AppGetPgCreditRequestResponseState
import com.application.rdagent.common.api.generated.AppGetPgTopUpResponse
import com.application.rdagent.common.api.generated.AppGetPgTopUpResponseStatus
import com.application.rdagent.common.api.generated.AppGetPgTransferConfigResponse
import com.application.rdagent.common.api.generated.AppGetPgTransferConfigResponseImps
import com.application.rdagent.common.api.generated.AppGetPgTransferConfigResponseInter
import com.application.rdagent.common.api.generated.AppGetPgTransferConfigResponseIntra
import com.application.rdagent.common.api.generated.AppGetPgTransferConfigResponseTopUp
import com.application.rdagent.common.api.generated.AppListPgCreditAccountsResponseAccountsItem
import com.application.rdagent.common.api.generated.AppListPgCreditAccountsResponseAccountsItemModesItem
import com.application.rdagent.common.api.generated.AppListPgCreditAccountsResponseLimits
import com.application.rdagent.common.api.generated.AppLookupPgIntraRecipientResponse
import com.application.rdagent.common.api.generated.AppQuotePgIntraTransferResponse
import com.application.rdagent.common.api.generated.AppVerifyPgImpsBeneficiaryResponse
import com.application.rdagent.common.ui.customerRows
import com.application.rdagent.common.ui.displayReference
import dev.rd.kit.ui.theme.KitTheme
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

@RunWith(RobolectricTestRunner::class)
class PgTransferScreensTest {

    @get:Rule
    val rule = createComposeRule()

    private val sampleTransferConfig = AppGetPgTransferConfigResponse(
        imps = AppGetPgTransferConfigResponseImps(10_000L, 500_000L, 2_500_000L, 500L, 100L, 1800L),
        intra = AppGetPgTransferConfigResponseIntra(10_000L, 10_000_000L, 20L),
        inter = AppGetPgTransferConfigResponseInter(10_000L, 10_000_000L, 100L),
        topUp = AppGetPgTransferConfigResponseTopUp(20_000L, 500_000L, 10_000L, 180L),
    )

    @Test
    fun dmpScreenShowsOtpRequiredAndRegistrationAndFoundStates() {
        val state = PgImpsUiState(
            service = PgImpsService.SENDER_TRANSFER,
            transferConfig = sampleTransferConfig,
            walletBalancePaise = 2_500_000L,
            senderMobileInput = "9876543210",
            lookupState = PgImpsLookupState.Found(
                name = "Ramesh Kumar",
                mobile = "9876543210",
                profile = PgImpsSenderProfileDto(
                    firstName = "Ramesh",
                    lastName = "Kumar",
                    dob = "1990-05-12",
                    gender = "male",
                    pincode = "110001",
                    stateName = "Delhi",
                    address1 = "12 CP",
                    district = "New Delhi",
                    city = "CP",
                    documentType = "aadhaar",
                    idLast4 = "4321",
                ),
                remainingDailyLimit = 2_500_000L,
                dailyLimit = 2_500_000L,
                beneficiaries = emptyList(),
            ),
            showAddBeneficiary = true,
            pennyDropResult = AppVerifyPgImpsBeneficiaryResponse(
                bankName = "HDFC Bank",
                accountNumber = "1234567890",
                ifsc = "HDFC0001234",
                nickname = "Ramesh",
                fee = 500L,
                gst = 90L,
                totalCharges = 590L,
                verificationId = "ver-1",
                holderName = "Ramesh Kumar",
                expiresAt = "2026-12-15T12:00:00Z",
            ),
        )

        rule.setContent {
            KitTheme {
                PgImpsScreen(
                    state = state,
                    agentCode = "10000001",
                    onBack = {},
                    onRefreshWallet = {},
                    onSenderMobileChange = {},
                    onLookupSender = {},
                    onChangeSender = {},
                    onSendViewOtp = {},
                    onViewOtpChange = {},
                    onVerifyViewOtp = {},
                    onRegFirstNameChange = {},
                    onRegLastNameChange = {},
                    onRegDobChange = {},
                    onRegGenderSelect = {},
                    onRegPincodeChange = {},
                    onLookupPincode = {},
                    onRegStateChange = {},
                    onRegDistrictChange = {},
                    onRegCityChange = {},
                    onRegAddress1Change = {},
                    onRegAddress2Change = {},
                    onRegDocTypeSelect = {},
                    onRegDocNumberChange = {},
                    onRegisterSender = {},
                    onToggleAddBeneficiary = {},
                    onSelectBank = {},
                    onBeneAccountChange = {},
                    onBeneIfscChange = {},
                    onBeneNicknameChange = {},
                    onQuotePennyDrop = {},
                    onVerifyPennyDrop = {},
                    onConfirmBeneficiary = {},
                    onDeactivateBeneficiary = {},
                    onSelectBeneficiary = {},
                    onClearSelectedBeneficiary = {},
                    onTransferNicknameChange = {},
                    onTransferAmountChange = {},
                    onSetMerchantOtp = {},
                    onQuoteTransfer = {},
                    onSendTransferOtp = {},
                    onTransferOtpChange = {},
                    onVerifyTransferOtp = {},
                    onSubmitTransfer = {},
                    onOpenRecentReceipt = {},
                    onDismissOutcome = {},
                )
            }
        }

        rule.onNodeWithTag("pg-imps-sender-summary").assertIsDisplayed()
        rule.onNodeWithTag("pg-imps-list").performScrollToIndex(3)
        rule.onNodeWithTag("pg-imps-penny-verified").assertExists()
    }

    @Test
    fun intraFtScreenShowsQuoteSummaryAndInlineFieldErrors() {
        val state = PgIntraFtUiState(
            transferConfig = sampleTransferConfig,
            walletBalancePaise = 2_500_000L,
            recipient = AppLookupPgIntraRecipientResponse("rec-1", "Anil Verma", "9811111111", "DL"),
            amountInput = "1000",
            customChargeInput = "0.50",
            quote = AppQuotePgIntraTransferResponse(
                recipientId = "rec-1",
                amount = 100_000L,
                customBasisPoints = 50L,
                fixedBasisPoints = 20L,
                fixedCharge = 200L,
                customCharge = 500L,
                finalAmount = 99_300L,
                balance = 2_500_000L,
            ),
            fieldErrors = PgIntraFieldErrors(amount = "Enter a valid amount."),
        )

        rule.setContent {
            KitTheme {
                PgIntraFtScreen(
                    state = state,
                    agentCode = "10000001",
                    onBack = {},
                    onRefreshWallet = {},
                    onMobileChange = {},
                    onLookupRecipient = {},
                    onClearRecipient = {},
                    onAmountChange = {},
                    onCustomChargeChange = {},
                    onQuote = {},
                    onSubmit = {},
                    onDismissOutcome = {},
                )
            }
        }

        rule.onNodeWithTag("pg-intra-list").performScrollToIndex(2)
        rule.onNodeWithText("Enter a valid amount.").assertIsDisplayed()
        rule.onNodeWithTag("pg-intra-quote-summary").assertIsDisplayed()
        // The agent's own balance is hidden in the quote too (UX-1.3); the amounts are not.
        rule.onNodeWithTag("pg-intra-quote-balance").assertExists()
        rule.onNodeWithText("₹25,000.00", substring = true).assertDoesNotExist()
        rule.onNodeWithText("₹993.00").assertExists()
        rule.onNode(
            hasTestTag("masked-balance-toggle") and hasAnyAncestor(hasTestTag("pg-intra-quote-balance")),
        ).performScrollTo().performClick()
        rule.onNodeWithText("₹25,000.00").assertExists()
    }

    @Test
    fun interFtScreenShowsPullModeOriginalTransferAndCap() {
        val party = PgInterParty("cp-1", "Sub Agent", "9822222222", "DL", 500_000L, "sub_agent")
        val state = PgInterFtUiState(
            transferConfig = sampleTransferConfig,
            walletBalancePaise = 2_500_000L,
            mappedAgents = listOf(party),
            selectedParty = party,
            mode = PgInterMode.PULL,
            originalTransferIdInput = "orig-1",
            reportPullCapPaise = 30_000L,
        )

        rule.setContent {
            KitTheme {
                PgInterFtScreen(
                    state = state,
                    agentCode = "10000001",
                    onBack = {},
                    onSearchMobileChange = {},
                    onSearchAgent = {},
                    onSelectParty = {},
                    onSelectMode = {},
                    onOriginalTransferIdChange = {},
                    onAmountChange = {},
                    onSubmit = {},
                    onDismissOutcome = {},
                )
            }
        }

        rule.onNodeWithTag("pg-inter-list").performScrollToIndex(2)
        rule.onNodeWithTag("pg-inter-original-id").assertExists()
        rule.onNodeWithTag("pg-inter-cap-label").assertExists()
    }

    @Test
    fun addFundsScreenShowsStatusCard() {
        val state = PgAddFundsUiState(
            transferConfig = sampleTransferConfig,
            walletBalancePaise = 2_600_000L,
            activeTopUpId = "topup-1",
            topUpStatus = AppGetPgTopUpResponse(
                id = "topup-1",
                amount = 100_000L,
                status = AppGetPgTopUpResponseStatus.SUCCESS,
                redirectUrl = null,
                expiresAt = "2026-12-15T12:00:00Z",
                createdAt = "2026-12-15T10:00:00Z",
                completedAt = "2026-12-15T10:01:00Z",
                message = "Wallet topped up.",
            ),
        )

        rule.setContent {
            KitTheme {
                PgAddFundsScreen(
                    state = state,
                    agentCode = "10000001",
                    onBack = {},
                    onAmountChange = {},
                    onStartTopUp = {},
                    onCheckStatus = {},
                    onDismissOutcome = {},
                )
            }
        }

        rule.onNodeWithTag("pg-add-funds-list").performScrollToNode(hasTestTag("pg-add-funds-status-card"))
        rule.onNodeWithTag("pg-add-funds-status-card").assertIsDisplayed()
        rule.onAllNodesWithText("Success").onFirst().assertIsDisplayed()
        rule.onNodeWithTag("pg-add-funds-form-card").assertDoesNotExist()
        rule.onNodeWithTag("pg-add-funds-refresh-status").assertDoesNotExist()
        rule.onNodeWithTag("pg-add-funds-add-more").assertIsDisplayed()
        rule.onNodeWithTag("pg-add-funds-done").assertIsDisplayed()
        rule.onNodeWithText(PgTransferStrings.en.topUpSuccessBanner).assertIsDisplayed()
    }

    @Test
    fun creditRequestScreenShowsSlipErrorAndStatusCard() {
        val state = PgCreditUiState(
            accounts = listOf(
                AppListPgCreditAccountsResponseAccountsItem(
                    bankName = "HDFC Bank",
                    accountLast4 = "4321",
                    id = "acct-1",
                    ifsc = "HDFC0001234",
                    modes = listOf(AppListPgCreditAccountsResponseAccountsItemModesItem.NEFT),
                ),
            ),
            limits = AppListPgCreditAccountsResponseLimits(10_000L, 50_000_000L, 30L),
            selectedAccountId = "acct-1",
            selectedMode = AppListPgCreditAccountsResponseAccountsItemModesItem.NEFT,
            fieldErrors = PgCreditFieldErrors(slip = "Attach a PNG or JPEG deposit slip."),
        )

        rule.setContent {
            KitTheme {
                PgCreditRequestScreen(
                    state = state,
                    agentCode = "10000001",
                    onBack = {},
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
                    onSubmit = {},
                    onRefreshStatus = {},
                    onNewRequest = {},
                    onDismissOutcome = {},
                )
            }
        }

        rule.onNodeWithTag("pg-credit-list").performScrollToIndex(2)
        rule.onNodeWithTag("pg-credit-slip-error").assertIsDisplayed()
    }

    @Test
    fun intraFtReceiptOmitsZeroCustomChargeAndDuplicateReference() {
        val zeroChargeRes = AppCreatePgIntraTransferResponse(
            recipientId = "rec-1",
            amount = 100_000L,
            customBasisPoints = 0L,
            fixedBasisPoints = 100L,
            fixedCharge = 1_000L,
            customCharge = 0L,
            finalAmount = 99_000L,
            balance = 2_400_000L,
            id = "tx-intra-1",
            recipient = AppCreatePgIntraTransferResponseRecipient("rec-1", "Anil Verma", "9811111111", "DL"),
            status = "success",
            createdAt = "2026-12-16T10:00:00Z",
            message = "Transferred",
        )
        val receipt = zeroChargeRes.toReceiptModel()
        val keys = receipt.customerRows().map { it.labelKey }
        assertTrue("transfer_id" in keys)
        assertFalse("custom_charge" in keys)
        assertNull(receipt.displayReference())

        val withChargeReceipt = zeroChargeRes.copy(customCharge = 500L).toReceiptModel()
        assertTrue("custom_charge" in withChargeReceipt.customerRows().map { it.labelKey })
    }

    @Test
    fun interFtCounterpartyPickerShowsSubtitleAndSelectedSummaryCard() {
        var picked: PgInterParty? = null
        val party = PgInterParty("cp-1", "Sub Agent", "9822222222", "DL", 500_000L, "sub_agent")
        val state = PgInterFtUiState(
            transferConfig = sampleTransferConfig,
            walletBalancePaise = 2_500_000L,
            mappedAgents = listOf(party),
            selectedParty = party,
        )

        rule.setContent {
            KitTheme {
                PgInterFtScreen(
                    state = state,
                    agentCode = "10000001",
                    onBack = {},
                    onSearchMobileChange = {},
                    onSearchAgent = {},
                    onSelectParty = { picked = it },
                    onSelectMode = {},
                    onOriginalTransferIdChange = {},
                    onAmountChange = {},
                    onSubmit = {},
                    onDismissOutcome = {},
                )
            }
        }

        rule.onNodeWithTag("pg-inter-counterparty-select").assertIsDisplayed().performClick()
        rule.onAllNodesWithText("Sub Agent (9822222222)").onFirst().assertIsDisplayed()
        rule.onNodeWithText("Sub-agent · ₹5,000.00").assertIsDisplayed().performClick()
        assertEquals("cp-1", picked?.id)
        rule.onNodeWithTag("pg-inter-selected-party").assertExists()
    }

    @Test
    fun impsMasksAadhaarAndUsesBeneficiaryPickerWithDeactivateOnSelectedCard() {
        var deactivatedId: String? = null
        val bene = PgImpsBeneficiaryDto(
            id = "bene-1",
            nickname = "Rahul",
            holderName = "Rahul Sharma",
            bankName = "HDFC Bank",
            accountNumber = "1234567890",
            ifsc = "HDFC0001234",
            status = "active",
        )
        val regState = PgImpsUiState(
            service = PgImpsService.SENDER_TRANSFER,
            transferConfig = sampleTransferConfig,
            senderMobileInput = "9876543210",
            lookupState = PgImpsLookupState.RegistrationRequired,
            regDocType = PgImpsDocType.AADHAAR,
            regDocNumber = "123456789012",
        )

        rule.setContent {
            KitTheme {
                PgImpsScreen(
                    state = regState,
                    agentCode = "10000001",
                    onBack = {},
                    onRefreshWallet = {},
                    onSenderMobileChange = {},
                    onLookupSender = {},
                    onChangeSender = {},
                    onSendViewOtp = {},
                    onViewOtpChange = {},
                    onVerifyViewOtp = {},
                    onRegFirstNameChange = {},
                    onRegLastNameChange = {},
                    onRegDobChange = {},
                    onRegGenderSelect = {},
                    onRegPincodeChange = {},
                    onLookupPincode = {},
                    onRegStateChange = {},
                    onRegDistrictChange = {},
                    onRegCityChange = {},
                    onRegAddress1Change = {},
                    onRegAddress2Change = {},
                    onRegDocTypeSelect = {},
                    onRegDocNumberChange = {},
                    onRegisterSender = {},
                    onToggleAddBeneficiary = {},
                    onSelectBank = {},
                    onBeneAccountChange = {},
                    onBeneIfscChange = {},
                    onBeneNicknameChange = {},
                    onQuotePennyDrop = {},
                    onVerifyPennyDrop = {},
                    onConfirmBeneficiary = {},
                    onDeactivateBeneficiary = {},
                    onSelectBeneficiary = {},
                    onClearSelectedBeneficiary = {},
                    onTransferNicknameChange = {},
                    onTransferAmountChange = {},
                    onSetMerchantOtp = {},
                    onQuoteTransfer = {},
                    onSendTransferOtp = {},
                    onTransferOtpChange = {},
                    onVerifyTransferOtp = {},
                    onSubmitTransfer = {},
                    onOpenRecentReceipt = {},
                    onDismissOutcome = {},
                )
            }
        }

        rule.onNodeWithTag("pg-imps-list").performScrollToNode(hasTestTag("pg-imps-reg-doc-number"))
        rule.onNodeWithTag("pg-imps-reg-doc-number").assertExists()
        rule.onNodeWithText("123456789012").assertDoesNotExist()
    }

    @Test
    fun impsBeneficiaryPickerSelectsAndDeactivatesOnSelectedCard() {
        var deactivatedId: String? = null
        val bene = PgImpsBeneficiaryDto(
            id = "bene-1",
            nickname = "Rahul",
            holderName = "Rahul Sharma",
            bankName = "HDFC Bank",
            accountNumber = "1234567890",
            ifsc = "HDFC0001234",
            status = "active",
        )
        val foundState = PgImpsUiState(
            service = PgImpsService.SENDER_TRANSFER,
            transferConfig = sampleTransferConfig,
            senderMobileInput = "9876543210",
            lookupState = PgImpsLookupState.Found(
                name = "Ramesh Kumar",
                mobile = "9876543210",
                profile = PgImpsSenderProfileDto(
                    firstName = "Ramesh",
                    lastName = "Kumar",
                    dob = "1990-05-12",
                    gender = "male",
                    pincode = "110001",
                    stateName = "Delhi",
                    address1 = "12 CP",
                    district = "New Delhi",
                    city = "CP",
                    documentType = "aadhaar",
                    idLast4 = "4321",
                ),
                remainingDailyLimit = 2_500_000L,
                dailyLimit = 2_500_000L,
                beneficiaries = listOf(bene),
            ),
            selectedBeneficiary = bene,
        )

        rule.setContent {
            KitTheme {
                PgImpsScreen(
                    state = foundState,
                    agentCode = "10000001",
                    onBack = {},
                    onRefreshWallet = {},
                    onSenderMobileChange = {},
                    onLookupSender = {},
                    onChangeSender = {},
                    onSendViewOtp = {},
                    onViewOtpChange = {},
                    onVerifyViewOtp = {},
                    onRegFirstNameChange = {},
                    onRegLastNameChange = {},
                    onRegDobChange = {},
                    onRegGenderSelect = {},
                    onRegPincodeChange = {},
                    onLookupPincode = {},
                    onRegStateChange = {},
                    onRegDistrictChange = {},
                    onRegCityChange = {},
                    onRegAddress1Change = {},
                    onRegAddress2Change = {},
                    onRegDocTypeSelect = {},
                    onRegDocNumberChange = {},
                    onRegisterSender = {},
                    onToggleAddBeneficiary = {},
                    onSelectBank = {},
                    onBeneAccountChange = {},
                    onBeneIfscChange = {},
                    onBeneNicknameChange = {},
                    onQuotePennyDrop = {},
                    onVerifyPennyDrop = {},
                    onConfirmBeneficiary = {},
                    onDeactivateBeneficiary = { deactivatedId = it },
                    onSelectBeneficiary = {},
                    onClearSelectedBeneficiary = {},
                    onTransferNicknameChange = {},
                    onTransferAmountChange = {},
                    onSetMerchantOtp = {},
                    onQuoteTransfer = {},
                    onSendTransferOtp = {},
                    onTransferOtpChange = {},
                    onVerifyTransferOtp = {},
                    onSubmitTransfer = {},
                    onOpenRecentReceipt = {},
                    onDismissOutcome = {},
                )
            }
        }

        rule.onNodeWithTag("pg-imps-list").performScrollToNode(hasTestTag("pg-imps-bene-select"))
        rule.onNodeWithTag("pg-imps-bene-select").assertIsDisplayed()
        rule.onNodeWithTag("pg-imps-list").performScrollToNode(hasTestTag("pg-imps-deactivate-bene"))
        rule.onNodeWithTag("pg-imps-deactivate-bene").assertIsDisplayed().performClick()
        assertEquals("bene-1", deactivatedId)
    }

    @Test
    fun intraTransferReceiptSupportsHindiRowLabels() {
        val res = AppCreatePgIntraTransferResponse(
            recipientId = "rec-1",
            amount = 100_000L,
            customBasisPoints = 50L,
            fixedBasisPoints = 100L,
            fixedCharge = 1_000L,
            customCharge = 500L,
            finalAmount = 98_500L,
            balance = 2_400_000L,
            id = "tx-intra-hi",
            recipient = AppCreatePgIntraTransferResponseRecipient("rec-1", "Anil Verma", "9811111111", "DL"),
            status = "success",
            createdAt = "2026-12-16T10:00:00Z",
            message = "Transferred",
        )
        val receipt = res.toReceiptModel(lang = "hi")
        val labelsByKey = receipt.rows.associate { it.labelKey to it.label }
        assertEquals("ट्रांसफर ID", labelsByKey["transfer_id"])
        assertEquals("प्राप्तकर्ता", labelsByKey["recipient"])
        assertEquals("ज़ोन", labelsByKey["zone"])
        assertEquals("शुद्ध ट्रांसफर", labelsByKey["final_amount"])
        assertEquals("PG वॉलेट बैलेंस", labelsByKey["balance"])
    }
}
