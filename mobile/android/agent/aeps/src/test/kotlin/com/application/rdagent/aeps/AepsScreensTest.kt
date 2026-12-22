package com.application.rdagent.aeps

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsNode
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.performTextInput
import com.application.rdagent.common.WalletBalance
import com.application.rdagent.common.api.generated.AppListAepsBanksResponseItemsItem
import com.application.rdagent.common.api.generated.AppListAepsBanksResponseRecentItem
import dev.rd.kit.biometric.BiometricCaptureState
import dev.rd.kit.biometric.RdDeviceRegistry
import dev.rd.kit.ui.theme.KitTheme
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

@RunWith(RobolectricTestRunner::class)
class AepsScreensTest {

    @get:Rule
    val rule = createComposeRule()

    private fun sampleState(
        aadhaar: String = "",
        maxAmountPaise: Long = 1_000_000L,
    ) = AepsUiState(
        dailyAuthenticated = true,
        aadhaarInput = aadhaar,
        banks = listOf(
            AppListAepsBanksResponseItemsItem(iin = "900001", name = "Acorn Bank"),
            AppListAepsBanksResponseItemsItem(iin = "900002", name = "Banyan Bank"),
            AppListAepsBanksResponseItemsItem(iin = "900003", name = "Cedar Bank"),
        ),
        recentBanks = listOf(
            AppListAepsBanksResponseRecentItem(iin = "900003", name = "Cedar Bank"),
        ),
        limits = AepsLimits(
            minAmountPaise = 10_000L,
            maxAmountPaise = maxAmountPaise,
            stepPaise = 5_000L,
            bankSteps = emptyMap(),
        ),
    )

    @Test
    fun aadhaarInputKeepsTwelveDigitsWhileMasked() {
        var aadhaar by mutableStateOf("")

        rule.setContent {
            KitTheme {
                AepsHomeScreen(
                    state = sampleState(aadhaar = aadhaar),
                    wallet = WalletBalance(1_000_000L, 0L),
                    agentCode = "10000001",
                    lang = "en",
                    onBack = {},
                    onRetryInit = {},
                    onPerformDailyAuth = {},
                    onSelectKind = {},
                    onSelectBank = { _, _ -> },
                    onAadhaarChange = { input -> aadhaar = input.filter(Char::isDigit).take(12) },
                    onMobileChange = {},
                    onAmountChange = {},
                    onQuickAmount = {},
                    onConsentChange = {},
                    onSelectDeviceProfile = {},
                    onContinue = {},
                    onDismissOutcome = {},
                    onOpenUpiHandoff = {},
                )
            }
        }

        rule.onNodeWithTag("aeps-home-list").performScrollToNode(hasTestTag("aeps-aadhaar"))
        val aadhaarInput = rule.onNode(hasSetTextAction() and hasAnyAncestor(hasTestTag("aeps-aadhaar")))
        aadhaarInput.assert(SemanticsMatcher.keyIsDefined(SemanticsProperties.Password))
        aadhaarInput.performTextInput("999999990019")
        rule.waitForIdle()
        assertEquals("999999990019", aadhaar)
        aadhaarInput.assert(SemanticsMatcher.keyIsDefined(SemanticsProperties.Password))
        rule.onNodeWithText("Show Aadhaar").assertDoesNotExist()
    }

    @Test
    fun bankPickerShowsPinnedRecentsFirstWithIinSubtitle() {
        var selectedIin: String? = null

        rule.setContent {
            KitTheme {
                AepsHomeScreen(
                    state = sampleState(),
                    wallet = WalletBalance(1_000_000L, 0L),
                    agentCode = "10000001",
                    lang = "en",
                    onBack = {},
                    onRetryInit = {},
                    onPerformDailyAuth = {},
                    onSelectKind = {},
                    onSelectBank = { iin, _ -> selectedIin = iin },
                    onAadhaarChange = {},
                    onMobileChange = {},
                    onAmountChange = {},
                    onQuickAmount = {},
                    onConsentChange = {},
                    onSelectDeviceProfile = {},
                    onContinue = {},
                    onDismissOutcome = {},
                    onOpenUpiHandoff = {},
                )
            }
        }

        rule.onNodeWithTag("aeps-home-list").performScrollToNode(hasTestTag("aeps-bank-select"))
        rule.onNodeWithTag("aeps-bank-select").performClick()
        rule.waitForIdle()

        rule.onNodeWithTag("kit-search-select-recent-header").assertIsDisplayed()
        rule.onNodeWithText("900003").assertIsDisplayed()
        rule.onNodeWithText("Cedar Bank").performClick()
        assertEquals("900003", selectedIin)
    }

    @Test
    fun quickAmountChipsDisableAboveAepsMax() {
        rule.setContent {
            KitTheme {
                AepsHomeScreen(
                    state = sampleState(maxAmountPaise = 200_000L),
                    wallet = WalletBalance(1_000_000L, 0L),
                    agentCode = "10000001",
                    lang = "en",
                    onBack = {},
                    onRetryInit = {},
                    onPerformDailyAuth = {},
                    onSelectKind = {},
                    onSelectBank = { _, _ -> },
                    onAadhaarChange = {},
                    onMobileChange = {},
                    onAmountChange = {},
                    onQuickAmount = {},
                    onConsentChange = {},
                    onSelectDeviceProfile = {},
                    onContinue = {},
                    onDismissOutcome = {},
                    onOpenUpiHandoff = {},
                )
            }
        }

        rule.onNodeWithTag("aeps-home-list").performScrollToNode(hasTestTag("amount-presets-row"))
        rule.onNodeWithText("₹500").assertExists()
        rule.onNodeWithTag("amount-preset-5000").assertIsNotEnabled()
    }

    @Test
    fun hindiLabelsAndTabsRenderInHiMode() {
        rule.setContent {
            KitTheme {
                AepsHomeScreen(
                    state = sampleState(),
                    wallet = WalletBalance(1_000_000L, 0L),
                    agentCode = "10000001",
                    lang = "hi",
                    onBack = {},
                    onRetryInit = {},
                    onPerformDailyAuth = {},
                    onSelectKind = {},
                    onSelectBank = { _, _ -> },
                    onAadhaarChange = {},
                    onMobileChange = {},
                    onAmountChange = {},
                    onQuickAmount = {},
                    onConsentChange = {},
                    onSelectDeviceProfile = {},
                    onContinue = {},
                    onDismissOutcome = {},
                    onOpenUpiHandoff = {},
                )
            }
        }

        rule.onNodeWithText(AepsStrings.statusVerified("hi")).assertIsDisplayed()
        rule.onNodeWithText(AepsStrings.rdDeviceProfileLabel("hi")).assertIsDisplayed()
        rule.onNodeWithText(AepsStrings.continueAction(true, "hi")).assertIsDisplayed()
        AepsKind.entries.forEach { kind ->
            rule.onNodeWithTag("aeps-kind-${kind.apiValue}").assertExists()
        }
        rule.onNodeWithText(AepsStrings.kindLabel(AepsKind.WITHDRAWAL, "hi")).assertIsDisplayed()
        rule.onNodeWithText(AepsStrings.kindLabel(AepsKind.CASH_DEPOSIT, "hi")).assertIsDisplayed()
    }

    @Test
    fun allClickableNodesHaveTestTags() {
        rule.setContent {
            KitTheme {
                AepsHomeScreen(
                    state = sampleState(),
                    wallet = WalletBalance(1_000_000L, 0L),
                    agentCode = "10000001",
                    lang = "en",
                    onBack = {},
                    onRetryInit = {},
                    onPerformDailyAuth = {},
                    onSelectKind = {},
                    onSelectBank = { _, _ -> },
                    onAadhaarChange = {},
                    onMobileChange = {},
                    onAmountChange = {},
                    onQuickAmount = {},
                    onConsentChange = {},
                    onSelectDeviceProfile = {},
                    onContinue = {},
                    onDismissOutcome = {},
                    onOpenUpiHandoff = {},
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
    fun raiseComplaintActionAppearsOnPendingAndOutcomeDialogWithTransactionId() {
        val raised = mutableListOf<String?>()
        val showDialog = androidx.compose.runtime.mutableStateOf(true)
        rule.setContent {
            KitTheme {
                AepsPendingScreen(
                    state = sampleState().copy(
                        pendingTransactionId = "txn-aeps-789",
                        outcomeDialog = if (showDialog.value) {
                            AepsOutcomeDialogState(
                                status = com.application.rdagent.common.ui.ReceiptStatus.FAILED,
                                title = "AePS failed",
                                message = "Failed",
                                transactionId = "txn-aeps-789",
                            )
                        } else null,
                    ),
                    agentCode = "10000001",
                    lang = "en",
                    onBack = {},
                    onCheckStatus = {},
                    onDismissOutcome = { showDialog.value = false },
                    onOpenUpiHandoff = {},
                    onRaiseComplaint = { ref -> raised.add("${AepsModule.id}:$ref") },
                )
            }
        }
        rule.onNodeWithTag("kit-outcome-raise-complaint").performClick()
        rule.onNodeWithTag("kit-outcome-close").performClick()
        rule.waitForIdle()
        rule.onNodeWithTag("aeps-pending-raise-complaint").performClick()
        org.junit.Assert.assertEquals(listOf("aeps:txn-aeps-789", "aeps:txn-aeps-789"), raised)
    }

    @Test
    fun dailyAuthDueBlocksMoneyFlowContinueAndShowsGuidedBiometricStep() {
        rule.setContent {
            KitTheme {
                AepsHomeScreen(
                    state = sampleState().copy(
                        dailyAuthenticated = false,
                        dailyAuthBiometricState = BiometricCaptureState.NoRdApp(
                            listOf(RdDeviceRegistry.byId("mantra-l1")!!),
                        ),
                    ),
                    wallet = WalletBalance(1_000_000L, 0L),
                    agentCode = "10000001",
                    lang = "en",
                    onBack = {},
                    onRetryInit = {},
                    onPerformDailyAuth = {},
                    onSelectKind = {},
                    onSelectBank = { _, _ -> },
                    onAadhaarChange = {},
                    onMobileChange = {},
                    onAmountChange = {},
                    onQuickAmount = {},
                    onConsentChange = {},
                    onSelectDeviceProfile = {},
                    onContinue = {},
                    onDismissOutcome = {},
                    onOpenUpiHandoff = {},
                )
            }
        }
        rule.onNodeWithTag("aeps-daily-2fa-card").assertIsDisplayed()
        rule.onNodeWithTag("aeps-daily-2fa-install").performScrollTo().assertIsDisplayed()
        rule.onNodeWithTag("aeps-daily-2fa-capture").performScrollTo().assertIsDisplayed()
        rule.onNodeWithTag("aeps-continue").assertIsNotEnabled()
        val untagged = rule.onAllNodes(hasClickAction()).fetchSemanticsNodes().filter { node ->
            SemanticsProperties.TestTag !in node.config &&
                !((SemanticsActions.SetText in node.config || SemanticsProperties.EditableText in node.config) && hasTaggedAncestor(node))
        }
        assertTrue("Untagged clickable nodes: $untagged", untagged.isEmpty())
    }

    @Test
    fun proofsScreenGuidedBiometricStatesHaveTestTags() {
        rule.setContent {
            KitTheme {
                AepsProofsAndCaptureScreen(
                    state = sampleState().copy(
                        customerBiometricState = BiometricCaptureState.QualityTooLow(
                            RdDeviceRegistry.byId("mantra-l1")!!,
                            qScore = 20,
                            minQuality = 40,
                        ),
                    ),
                    agentCode = "10000001",
                    lang = "en",
                    onBack = {},
                    onSendOtp = {},
                    onOtpChange = {},
                    onVerifyOtp = {},
                    onCaptureEkyc = {},
                    onCaptureAgentPerTxn = {},
                    onCaptureCustomer = {},
                    onSubmit = {},
                    onDismissOutcome = {},
                    onOpenUpiHandoff = {},
                )
            }
        }
        rule.onNodeWithTag("aeps-proofs-list").performScrollToNode(hasTestTag("aeps-customer-capture"))
        rule.onNodeWithTag("aeps-customer-capture").assertIsDisplayed()
        rule.onNodeWithTag("aeps-customer-capture-capture").performScrollTo().assertIsDisplayed()
        val untagged = rule.onAllNodes(hasClickAction()).fetchSemanticsNodes().filter { node ->
            SemanticsProperties.TestTag !in node.config &&
                !((SemanticsActions.SetText in node.config || SemanticsProperties.EditableText in node.config) && hasTaggedAncestor(node))
        }
        assertTrue("Untagged clickable nodes: $untagged", untagged.isEmpty())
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
