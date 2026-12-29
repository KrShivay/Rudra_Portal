package com.application.rdagent.recharge

import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsNode
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.navigation.compose.composable
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performScrollToNode
import com.application.rdagent.common.WalletBalance
import com.application.rdagent.common.api.generated.AppGetDthCustomerInfoResponse
import com.application.rdagent.common.api.generated.AppListRechargeCirclesResponseItemsItem
import com.application.rdagent.common.api.generated.AppListRechargeOperatorsResponseItemsItem
import com.application.rdagent.common.api.generated.AppListRechargeOperatorsResponseItemsItemKind
import com.application.rdagent.common.api.generated.AppListRechargePlansResponseItemsItem
import dev.rd.kit.ui.theme.KitTheme
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

@RunWith(RobolectricTestRunner::class)
class RechargeScreensTest {

    @get:Rule
    val rule = createComposeRule()

    @Test
    fun homeFormDisplaysBalanceFieldsAndBrowsePlans() {
        var browseClicked = false
        var continueClicked = false
        val state = RechargeUiState(
            kind = RechargeKind.PREPAID,
            number = "9876543210",
            operatorCode = "JIO",
            circleCode = "DEL",
            amountInput = "299.00",
            operators = listOf(
                AppListRechargeOperatorsResponseItemsItem(
                    code = "JIO",
                    name = "Reliance Jio",
                    kind = AppListRechargeOperatorsResponseItemsItemKind.PREPAID,
                ),
            ),
            circles = listOf(
                AppListRechargeCirclesResponseItemsItem(code = "DEL", name = "Delhi NCR"),
            ),
        )

        rule.setContent {
            KitTheme {
                RechargeHomeScreen(
                    state = state,
                    wallet = WalletBalance(1_460_050L, 0L),
                    agentCode = "10000001",
                    onBack = {},
                    onRetryCatalogue = {},
                    onSelectKind = {},
                    onNumberChange = {},
                    onSelectOperator = {},
                    onSelectCircle = {},
                    onAmountChange = {},
                    onApplySuggestion = {},
                    onBrowsePlans = { browseClicked = true },
                    onContinueToConfirm = { continueClicked = true },
                    onResumePending = {},
                    onDismissPendingBanner = {},
                    onDismissOutcome = {},
                )
            }
        }

        rule.onNodeWithText("₹ ••••").assertIsDisplayed()
        rule.onNodeWithTag("recharge-home-list").performScrollToNode(hasTestTag("recharge-browse-plans"))
        rule.onNodeWithTag("recharge-browse-plans").assertIsDisplayed().performClick()
        assertTrue(browseClicked)
        rule.onNodeWithTag("recharge-continue").assertIsDisplayed().performClick()
        assertTrue(continueClicked)
    }

    @Test
    fun prepaidIsPlanOnlyAndHidesFreeAmountInput() {
        val plan = AppListRechargePlansResponseItemsItem("p-299", "unlimited", 29900L, "28 days", "2 GB/day")
        val state = RechargeUiState(
            kind = RechargeKind.PREPAID,
            number = "9876543210",
            operatorCode = "JIO",
            circleCode = "DEL",
            selectedPlan = plan,
            operators = listOf(
                AppListRechargeOperatorsResponseItemsItem(
                    code = "JIO",
                    name = "Reliance Jio",
                    kind = AppListRechargeOperatorsResponseItemsItemKind.PREPAID,
                ),
            ),
            circles = listOf(
                AppListRechargeCirclesResponseItemsItem(code = "DEL", name = "Delhi NCR"),
            ),
        )

        rule.setContent {
            KitTheme {
                RechargeHomeScreen(
                    state = state,
                    wallet = WalletBalance(1_460_050L, 0L),
                    agentCode = "10000001",
                    onBack = {},
                    onRetryCatalogue = {},
                    onSelectKind = {},
                    onNumberChange = {},
                    onSelectOperator = {},
                    onSelectCircle = {},
                    onAmountChange = {},
                    onApplySuggestion = {},
                    onBrowsePlans = {},
                    onContinueToConfirm = {},
                    onResumePending = {},
                    onDismissPendingBanner = {},
                    onDismissOutcome = {},
                )
            }
        }

        rule.onNodeWithTag("recharge-amount-input").assertDoesNotExist()
        rule.onNodeWithTag("recharge-home-list").performScrollToNode(hasTestTag("recharge-browse-plans"))
        rule.onNodeWithText("₹299.00 · 28 days").assertIsDisplayed()
    }

    @Test
    fun ottShowsEmailFieldAndPlanPickerAndHidesCircleAndAmountInput() {
        val state = RechargeUiState(
            kind = RechargeKind.OTT,
            number = "9876543210",
            operatorCode = "HOTSTAR",
            email = "agent@example.com",
            operators = listOf(
                AppListRechargeOperatorsResponseItemsItem(
                    code = "HOTSTAR",
                    name = "Disney+ Hotstar",
                    kind = AppListRechargeOperatorsResponseItemsItemKind.OTT,
                ),
            ),
        )

        rule.setContent {
            KitTheme {
                RechargeHomeScreen(
                    state = state,
                    wallet = WalletBalance(1_460_050L, 0L),
                    agentCode = "10000001",
                    onBack = {},
                    onRetryCatalogue = {},
                    onSelectKind = {},
                    onNumberChange = {},
                    onSelectOperator = {},
                    onSelectCircle = {},
                    onAmountChange = {},
                    onApplySuggestion = {},
                    onBrowsePlans = {},
                    onContinueToConfirm = {},
                    onResumePending = {},
                    onDismissPendingBanner = {},
                    onDismissOutcome = {},
                )
            }
        }

        rule.onNodeWithTag("recharge-home-list").performScrollToNode(hasTestTag("recharge-email-input"))
        rule.onNodeWithTag("recharge-email-input").assertIsDisplayed()
        rule.onNodeWithTag("recharge-circle-select").assertDoesNotExist()
        rule.onNodeWithTag("recharge-amount-input").assertDoesNotExist()
        rule.onNodeWithTag("recharge-home-list").performScrollToNode(hasTestTag("recharge-browse-plans"))
        rule.onNodeWithTag("recharge-browse-plans").assertIsDisplayed()
    }

    @Test
    fun dthDisplaysCheckSubscriberInfoButtonAndResultCard() {
        var checkClicked = false
        val state = RechargeUiState(
            kind = RechargeKind.DTH,
            number = "1234567890",
            operatorCode = "TATA_PLAY",
            operators = listOf(
                AppListRechargeOperatorsResponseItemsItem(
                    code = "TATA_PLAY",
                    name = "Tata Play",
                    kind = AppListRechargeOperatorsResponseItemsItemKind.DTH,
                    minAmountPaise = 5000L,
                    maxAmountPaise = 999900L,
                ),
            ),
            dthCustomerInfo = AppGetDthCustomerInfoResponse(
                operatorCode = "TATA_PLAY",
                number = "1234567890",
                customerName = "Ramesh Verma",
                balance = 24500L,
                nextDueDate = "2026-12-28",
                planName = "Hindi Family HD",
                status = "Active",
            ),
        )

        rule.setContent {
            KitTheme {
                RechargeHomeScreen(
                    state = state,
                    wallet = WalletBalance(1_460_050L, 0L),
                    agentCode = "10000001",
                    onBack = {},
                    onRetryCatalogue = {},
                    onSelectKind = {},
                    onNumberChange = {},
                    onSelectOperator = {},
                    onSelectCircle = {},
                    onAmountChange = {},
                    onApplySuggestion = {},
                    onCheckDthInfo = { checkClicked = true },
                    onBrowsePlans = {},
                    onContinueToConfirm = {},
                    onResumePending = {},
                    onDismissPendingBanner = {},
                    onDismissOutcome = {},
                )
            }
        }

        rule.onNodeWithTag("recharge-home-list").performScrollToNode(hasTestTag("recharge-dth-check-info"))
        rule.onNodeWithTag("recharge-dth-check-info").assertIsDisplayed().performClick()
        assertTrue(checkClicked)
        rule.onNodeWithTag("recharge-home-list").performScrollToNode(hasTestTag("recharge-dth-info-card"))
        rule.onNodeWithText("Ramesh Verma").assertIsDisplayed()
        rule.onNodeWithText("Hindi Family HD").assertIsDisplayed()
    }

    @Test
    fun allClickableNodesHaveTestTags() {
        rule.setContent {
            KitTheme {
                RechargeHomeScreen(
                    state = RechargeUiState(),
                    wallet = WalletBalance(1_460_050L, 0L),
                    agentCode = "10000001",
                    onBack = {},
                    onRetryCatalogue = {},
                    onSelectKind = {},
                    onNumberChange = {},
                    onSelectOperator = {},
                    onSelectCircle = {},
                    onAmountChange = {},
                    onApplySuggestion = {},
                    onCheckDthInfo = {},
                    onBrowsePlans = {},
                    onContinueToConfirm = {},
                    onResumePending = {},
                    onDismissPendingBanner = {},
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
    fun raiseComplaintActionAppearsOnPendingAndOutcomeDialogWithTransactionId() {
        val raised = mutableListOf<String?>()
        val showDialog = androidx.compose.runtime.mutableStateOf(true)
        rule.setContent {
            KitTheme {
                RechargePendingScreen(
                    state = RechargeUiState(
                        pending = RechargePendingState(
                            transactionId = "txn-rch-123",
                            message = "Pending",
                        ),
                        outcomeDialog = if (showDialog.value) {
                            RechargeOutcomeDialogState(
                                status = com.application.rdagent.common.ui.ReceiptStatus.FAILED,
                                title = "Recharge failed",
                                message = "Failed",
                                transactionId = "txn-rch-123",
                            )
                        } else null,
                    ),
                    agentCode = "10000001",
                    onBack = {},
                    onCheckStatus = {},
                    onDismissOutcome = { showDialog.value = false },
                    onRaiseComplaint = { ref -> raised.add("${RechargeModule.id}:$ref") },
                )
            }
        }
        rule.onNodeWithTag("kit-outcome-raise-complaint").performClick()
        rule.onNodeWithTag("kit-outcome-close").performClick()
        rule.waitForIdle()
        rule.onNodeWithTag("recharge-pending-raise-complaint").performScrollTo().performClick()
        org.junit.Assert.assertEquals(listOf("recharge:txn-rch-123", "recharge:txn-rch-123"), raised)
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
    fun plansReloadOnEveryVisit() {
        var planCalls = 0
        val host = FakeRechargeHost(getHandler = { path ->
            val body = if (path.contains("plans")) {
                planCalls++
                """{"items":[{"id":"p$planCalls","category":"Topup","amount":1000,"validity":"28d","description":"Plan"}],"version":"v1"}"""
            } else {
                """{"items":[]}"""
            }
            dev.rd.kit.core.http.RawHttpResponse(200, body.toByteArray(), null, "req-1", 5)
        })
        val vm = RechargeModule.viewModelFor(host)
        vm.selectOperator("OP1")
        vm.selectCircle("C1")
        lateinit var nav: androidx.navigation.NavHostController
        rule.setContent {
            nav = androidx.navigation.compose.rememberNavController()
            KitTheme {
                androidx.navigation.compose.NavHost(navController = nav, startDestination = "start") {
                    composable("start") {}
                    RechargeModule.register(this, host)
                }
            }
        }
        rule.runOnIdle { nav.navigate(RechargeRoutes.PLANS) }
        rule.waitUntil(3_000L) { planCalls == 1 }
        rule.runOnIdle { nav.popBackStack() }
        rule.mainClock.advanceTimeBy(1_000L)
        rule.runOnIdle { nav.navigate(RechargeRoutes.PLANS) }
        rule.waitUntil(3_000L) { planCalls == 2 }
    }
}
