package com.application.rdagent.dmt

import com.application.rdagent.common.ui.ReceiptStatus
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsNode
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performScrollToNode
import com.application.rdagent.common.WalletBalance
import com.application.rdagent.common.api.generated.AppGetDmtChunkResponseReceipt
import com.application.rdagent.common.api.generated.AppGetTransactionResponseDmtChunksItemState
import com.application.rdagent.common.api.generated.AppListDmtBeneficiariesResponseItemsItem
import com.application.rdagent.common.api.generated.AppQuoteDmtResponse
import dev.rd.kit.biometric.BiometricCaptureState
import dev.rd.kit.biometric.RdDeviceRegistry
import dev.rd.kit.ui.theme.KitTheme
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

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
        rule.onNodeWithTag("dmt-sender-list").performScrollToNode(hasTestTag("dmt-lookup-button"))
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

    @Test
    fun amountScreenUsesSharedPresetsAndRespectsAvailableLimit() {
        var appliedAmount: Long? = null
        var changedInput: String? = null
        val state = DmtUiState(
            sender = DmtSender(
                mobile = "9876543210",
                name = "Aarav Sharma",
                status = DmtSenderStatus.ACTIVE,
                kyc = DmtKycStatus.VERIFIED,
                aadhaarMasked = "XXXXXXXX1234",
                monthlyLimitPaise = 2_500_000L,
                usedLimitPaise = 2_000_000L,
                availableLimitPaise = 500_000L, // ₹5,000 max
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
                    onAmountChange = { changedInput = it },
                    onApplyQuickAmount = { appliedAmount = it },
                    onSelectMode = {},
                    onRefreshQuote = {},
                    onContinueToConfirm = {},
                )
            }
        }

        rule.onNodeWithTag("amount-preset-1000").assertIsDisplayed().assertIsEnabled()
        rule.onNodeWithTag("amount-preset-2000").assertIsDisplayed().assertIsEnabled().performClick()
        assertEquals(2000L, appliedAmount)
        assertEquals("2000", changedInput)
        rule.onNodeWithTag("amount-preset-10000").assertIsDisplayed().assertIsNotEnabled()
    }

    @Test
    fun chunkReceiptUsesNeutralTitleAndTransferPartRow() {
        val state = DmtUiState(
            pending = DmtPendingState(
                transactionId = "tx-1",
                message = "Processing",
                chunks = listOf(
                    DmtChunkStatusItem(
                        id = "c-1",
                        index = 1,
                        amountPaise = 500_000L,
                        feePaise = 5_000L,
                        reference = "REF1",
                        state = AppGetTransactionResponseDmtChunksItemState.SUCCESS,
                        message = null,
                        completedAt = null,
                    ),
                    DmtChunkStatusItem(
                        id = "c-2",
                        index = 2,
                        amountPaise = 500_000L,
                        feePaise = 5_000L,
                        reference = "REF2",
                        state = AppGetTransactionResponseDmtChunksItemState.PENDING,
                        message = null,
                        completedAt = null,
                    ),
                ),
                chunkReceiptIndex = 1,
                chunkReceipt = AppGetDmtChunkResponseReceipt(
                    kind = "transfer",
                    beneficiaryName = "Neha Gupta",
                    bankName = "SBI",
                    accountNumber = "123456789012",
                    ifsc = "SBIN0000001",
                    mode = "imps",
                    amount = 500_000L,
                    fee = 5_000L,
                    bankRef = "REF1",
                    completedAt = null,
                    senderMobile = "9876543210",
                ),
            ),
        )

        rule.setContent {
            KitTheme {
                DmtPendingScreen(
                    state = state,
                    agentCode = "10000001",
                    onBack = {},
                    onCheckStatus = {},
                    onCheckChunkStatus = {},
                    onOpenChunkReceipt = {},
                    onDismissChunkReceipt = {},
                    onDismissOutcome = {},
                )
            }
        }

        rule.onNodeWithText("Payment receipt").assertIsDisplayed()
        rule.onNodeWithText("Chunk receipt").assertDoesNotExist()
        rule.onNodeWithText("Transfer 1 of 2").assertIsDisplayed()
    }

    @Test
    @Config(qualifiers = "hi")
    fun chunkReceiptUsesHindiLabelsWhenLanguageIsHindi() {
        val state = DmtUiState(
            pending = DmtPendingState(
                transactionId = "tx-1",
                message = "Processing",
                chunks = listOf(
                    DmtChunkStatusItem(
                        id = "c-1",
                        index = 1,
                        amountPaise = 500_000L,
                        feePaise = 5_000L,
                        reference = "REF1",
                        state = AppGetTransactionResponseDmtChunksItemState.SUCCESS,
                        message = null,
                        completedAt = null,
                    ),
                    DmtChunkStatusItem(
                        id = "c-2",
                        index = 2,
                        amountPaise = 500_000L,
                        feePaise = 5_000L,
                        reference = "REF2",
                        state = AppGetTransactionResponseDmtChunksItemState.PENDING,
                        message = null,
                        completedAt = null,
                    ),
                ),
                chunkReceiptIndex = 1,
                chunkReceipt = AppGetDmtChunkResponseReceipt(
                    kind = "transfer",
                    beneficiaryName = "Neha Gupta",
                    bankName = "SBI",
                    accountNumber = "123456789012",
                    ifsc = "SBIN0000001",
                    mode = "imps",
                    amount = 500_000L,
                    fee = 5_000L,
                    bankRef = "REF1",
                    completedAt = null,
                    senderMobile = "9876543210",
                ),
            ),
        )

        rule.setContent {
            KitTheme {
                DmtPendingScreen(
                    state = state,
                    agentCode = "10000001",
                    onBack = {},
                    onCheckStatus = {},
                    onCheckChunkStatus = {},
                    onOpenChunkReceipt = {},
                    onDismissChunkReceipt = {},
                    onDismissOutcome = {},
                )
            }
        }

        rule.onNodeWithText("लाभार्थी").assertIsDisplayed()
        rule.onNodeWithText("बैंक संदर्भ").assertIsDisplayed()
        rule.onNodeWithText("ट्रांसफर 1 / 2").assertIsDisplayed()
    }

    @Test
    fun allClickableNodesHaveTestTags() {
        rule.setContent {
            KitTheme {
                DmtSenderScreen(
                    state = DmtUiState(),
                    wallet = WalletBalance(1_000_000L, 0L),
                    agentCode = "10000001",
                    onBack = {},
                    onMobileChange = {},
                    onLookupSender = {},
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
        val untagged = rule.onAllNodes(hasClickAction()).fetchSemanticsNodes().filter { node ->
            SemanticsProperties.TestTag !in node.config &&
                !(SemanticsActions.SetText in node.config && hasTaggedAncestor(node))
        }
        assertTrue(
            "Untagged clickable nodes: ${untagged.map { it.config.getOrNull(SemanticsProperties.Text) ?: it.config.getOrNull(SemanticsProperties.ContentDescription) }}",
            untagged.isEmpty(),
        )
    }

    @Test
    fun raiseComplaintActionAppearsOnPendingAndOutcomeDialogWithTransactionId() {
        val raised = mutableListOf<String?>()
        val showDialog = androidx.compose.runtime.mutableStateOf(true)
        rule.setContent {
            KitTheme {
                DmtPendingScreen(
                    state = DmtUiState(
                        pending = DmtPendingState(
                            transactionId = "txn-dmt-456",
                            message = "Pending",
                        ),
                        outcomeDialog = if (showDialog.value) {
                            DmtOutcomeDialogState(
                                status = com.application.rdagent.common.ui.ReceiptStatus.FAILED,
                                title = "Transfer failed",
                                message = "Failed",
                                transactionId = "txn-dmt-456",
                            )
                        } else null,
                    ),
                    agentCode = "10000001",
                    onBack = {},
                    onCheckStatus = {},
                    onDismissOutcome = { showDialog.value = false },
                    onRaiseComplaint = { ref -> raised.add("${DmtModule.id}:$ref") },
                )
            }
        }
        rule.onNodeWithTag("kit-outcome-raise-complaint").performClick()
        rule.onNodeWithTag("kit-outcome-close").performClick()
        rule.waitForIdle()
        rule.onNodeWithTag("dmt-pending-list").performScrollToNode(androidx.compose.ui.test.hasTestTag("dmt-pending-raise-complaint"))
        rule.onNodeWithTag("dmt-pending-raise-complaint").performClick()
        org.junit.Assert.assertEquals(listOf("dmt:txn-dmt-456", "dmt:txn-dmt-456"), raised)
    }

    @Test
    fun kycFingerprintTabRendersBiometricCaptureStepAndAllClickablesHaveTestTags() {
        rule.setContent {
            KitTheme {
                DmtSenderScreen(
                    state = DmtUiState(
                        lookedUpMobile = "9876543211",
                        sender = DmtSender(
                            mobile = "9876543211",
                            name = "Priya Verma",
                            status = DmtSenderStatus.ACTIVE,
                            kyc = DmtKycStatus.NONE,
                            aadhaarMasked = null,
                            monthlyLimitPaise = 1_000_000L,
                            usedLimitPaise = 0L,
                            availableLimitPaise = 1_000_000L,
                        ),
                        showKyc = true,
                        kycTab = DmtKycTab.FINGERPRINT,
                        kycBiometricState = BiometricCaptureState.NoRdApp(
                            listOf(RdDeviceRegistry.byId("mantra-l1")!!),
                        ),
                    ),
                    wallet = WalletBalance(1_000_000L, 0L),
                    agentCode = "10000001",
                    onBack = {},
                    onMobileChange = {},
                    onLookupSender = {},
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
        rule.onNodeWithTag("dmt-sender-list").performScrollToNode(androidx.compose.ui.test.hasTestTag("dmt-kyc-biometric"))
        rule.onNodeWithTag("dmt-kyc-biometric-install").performScrollTo().assertIsDisplayed()
        rule.onNodeWithTag("dmt-kyc-biometric-capture").performScrollTo().assertIsDisplayed()
        rule.onNodeWithTag("dmt-kyc-submit-biometric").performScrollTo().assertIsDisplayed()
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

    @Test
    fun verifyResultLeadsWithTheNameMismatchAndShowsBothNames() {
        val bene = AppListDmtBeneficiariesResponseItemsItem(
            id = "b1",
            name = "Neha Gupta",
            bankName = "State Bank of India",
            ifsc = "SBIN0000001",
            accountMasked = "••••9012",
            verified = false,
            verifiedName = null,
            accountNumber = "123456789012",
        )
        val state = DmtUiState(
            verifyDialog = DmtVerifyDialogState(
                existingBeneficiary = bene,
                outcomeStatus = ReceiptStatus.SUCCESS,
                verifiedName = "RAVI KUMAR",
            ),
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
                    onAddDirectly = {},
                    onVerifyAndAdd = {},
                    onCloseAdd = {},
                    onRetryVerifyQuote = {},
                    onSubmitVerify = {},
                    onSaveVerifiedDraft = {},
                    onCloseVerify = {},
                    onDismissOutcome = {},
                )
            }
        }

        rule.onNodeWithText(DmtStrings.en.nameDiffersTitle).assertIsDisplayed()
        rule.onNodeWithText(DmtStrings.en.verificationSuccessful).assertDoesNotExist()
        rule.onNodeWithText("Neha Gupta", useUnmergedTree = true).assertExists()
        rule.onNodeWithText("RAVI KUMAR", useUnmergedTree = true).assertExists()
    }

    @Test
    fun amountScreenMasksWalletBalanceAndAfterTransferUntilRevealed() {
        val state = DmtUiState(
            sender = DmtSender(
                mobile = "9876543210",
                name = "Aarav Sharma",
                status = DmtSenderStatus.ACTIVE,
                kyc = DmtKycStatus.VERIFIED,
                aadhaarMasked = "XXXXXXXX1234",
                monthlyLimitPaise = 2_500_000L,
                usedLimitPaise = 500_000L,
                availableLimitPaise = 2_000_000L, // ₹20,000 sender limit (> ₹14,600.50 wallet)
            ),
            selectedBeneficiaryId = "ben-1",
            beneficiaries = listOf(
                AppListDmtBeneficiariesResponseItemsItem(
                    id = "ben-1",
                    name = "Neha Gupta",
                    accountMasked = "••••9012",
                    accountNumber = "123456789012",
                    ifsc = "HDFC0000123",
                    bankName = "HDFC Bank",
                    verified = true,
                    verifiedName = "NEHA GUPTA",
                ),
            ),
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
                    wallet = WalletBalance(1_460_050L, 0L),
                    onBack = {},
                    onChangeSender = {},
                    onChangeBeneficiary = {},
                    onAmountChange = {},
                    onApplyQuickAmount = {},
                    onSelectMode = {},
                    onRefreshQuote = {},
                    onContinueToConfirm = {},
                )
            }
        }

        // Hidden by default: wallet balance and after-transfer balance must not appear.
        rule.onNodeWithText("₹14,600.50").assertDoesNotExist()
        rule.onNodeWithText("₹13,590.50").assertDoesNotExist()
        rule.onNodeWithTag("dmt-amount-list").performScrollToNode(hasTestTag("masked-balance-toggle"))
        rule.onNodeWithTag("masked-balance-toggle").performClick()
        rule.onNodeWithText("₹14,600.50").assertIsDisplayed()
        rule.onNodeWithTag("dmt-amount-list").performScrollToNode(hasTestTag("dmt-after-transfer"))
        rule.onNodeWithText("After this transfer: ₹13,590.50").assertIsDisplayed()
    }
}
