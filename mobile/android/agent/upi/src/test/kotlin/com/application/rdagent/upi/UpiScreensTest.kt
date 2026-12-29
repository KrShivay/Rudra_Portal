package com.application.rdagent.upi

import androidx.navigation.compose.composable
import androidx.lifecycle.Lifecycle
import androidx.navigation.compose.composable
import androidx.lifecycle.LifecycleOwner
import androidx.navigation.compose.composable
import androidx.lifecycle.LifecycleRegistry
import androidx.lifecycle.compose.LocalLifecycleOwner
import org.junit.Assert.assertEquals
import android.content.res.Configuration
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsNode
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performScrollToNode
import com.application.rdagent.common.WalletBalance
import com.application.rdagent.common.api.generated.AppGetUpiLimitsResponse
import dev.rd.kit.ui.theme.KitTheme
import java.util.Locale
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

@RunWith(RobolectricTestRunner::class)
class UpiScreensTest {

    @get:Rule
    val rule = createComposeRule()

    @Test
    fun homeFormDisplaysBalanceLimitsAndReview() {
        var reviewClicked = false
        val state = UpiUiState(
            limits = AppGetUpiLimitsResponse(
                minAmount = 10_000L,
                maxAmount = 1_000_000L,
                step = 10_000L,
                dailyMax = 5_000_000L,
                dailyUsed = 500_000L,
                quickAmounts = listOf(20_000L, 50_000L),
                qrValiditySeconds = 300L,
            ),
            customerMobile = "9876543210",
            amountInput = "500",
        )

        rule.setContent {
            KitTheme {
                UpiHomeScreen(
                    state = state,
                    wallet = WalletBalance(1_460_050L, 0L),
                    agentCode = "10000001",
                    onBack = {},
                    onSelectTab = {},
                    onRetryLimits = {},
                    onMobileChange = {},
                    onAmountChange = {},
                    onQuickAmountSelect = {},
                    onReview = { reviewClicked = true },
                    onResumePending = {},
                    onDismissPendingBanner = {},
                    onRetryHistory = {},
                    onFilterHistory = {},
                    onLoadMoreHistory = {},
                    onOpenHistoryItem = {},
                    onDismissOutcome = {},
                )
            }
        }

        rule.onNodeWithText("₹ ••••").assertIsDisplayed()
        rule.onNodeWithTag("upi-home-list").performScrollToNode(hasTestTag("upi-mobile-field"))
        rule.onNodeWithTag("upi-mobile-field").assertIsDisplayed()
        rule.onNodeWithTag("upi-home-list").performScrollToNode(hasTestTag("upi-amount-field"))
        rule.onNodeWithTag("upi-amount-field").assertIsDisplayed()
        rule.onNodeWithTag("upi-review").assertIsDisplayed().performClick()
        assertTrue(reviewClicked)
    }

    @Test
    fun dynamicQrWaitingBannerShowsCollectionCopy() {
        val state = UpiUiState(
            activeCollection = UpiCollectionView(
                id = "dyn-1",
                clientRef = "ref-1",
                customerMobile = "",
                amount = 50_000L,
                fee = 500L,
                payable = 50_500L,
                commission = 0L,
                status = "pending",
                reasonMessage = null,
                qrPayload = "upi://pay?pa=merchant@bank&am=505.00",
                expiresAt = "2099-01-01T00:00:00Z",
                utr = null,
                walletCredit = null,
                createdAt = "2026-12-16T00:00:00Z",
                updatedAt = "2026-12-16T00:00:00Z",
                completedAt = null,
                message = null,
                isDynamicQr = true,
                kind = "dynamic_qr",
            ),
        )

        rule.setContent {
            KitTheme {
                UpiQrPanelScreen(
                    state = state,
                    onBack = {},
                    onRefreshStatus = {},
                    onCancelQr = {},
                    onViewReceipt = {},
                    onDone = {},
                )
            }
        }

        rule.onNodeWithTag("upi-qr-waiting-banner").assertIsDisplayed()
        rule.onNodeWithText("Waiting for customer payment").assertIsDisplayed()
        rule.onNodeWithText("Do not hand cash yet").assertDoesNotExist()
    }

    @Test
    fun withdrawalQrWaitingBannerShowsCashCopy() {
        val state = UpiUiState(
            activeCollection = UpiCollectionView(
                id = "wd-1",
                clientRef = "ref-2",
                customerMobile = "9876543210",
                amount = 50_000L,
                fee = 500L,
                payable = 50_500L,
                commission = 0L,
                status = "pending",
                reasonMessage = null,
                qrPayload = "upi://pay?pa=agent@bank&am=505.00",
                expiresAt = "2099-01-01T00:00:00Z",
                utr = null,
                walletCredit = null,
                createdAt = "2026-12-16T00:00:00Z",
                updatedAt = "2026-12-16T00:00:00Z",
                completedAt = null,
                message = null,
                isDynamicQr = false,
                kind = "cash_withdrawal",
            ),
        )

        rule.setContent {
            KitTheme {
                UpiQrPanelScreen(
                    state = state,
                    onBack = {},
                    onRefreshStatus = {},
                    onCancelQr = {},
                    onViewReceipt = {},
                    onDone = {},
                )
            }
        }

        rule.onNodeWithTag("upi-qr-waiting-banner").assertIsDisplayed()
        rule.onNodeWithText("Do not hand cash yet").assertIsDisplayed()
        rule.onNodeWithTag("upi-qr-code").assertIsDisplayed()
        rule.onNodeWithTag("upi-qr-payload").assertDoesNotExist()
        rule.onNodeWithTag("upi-copy-link").assertDoesNotExist()
        rule.onNodeWithTag("upi-share-link").assertDoesNotExist()
        rule.onNodeWithText("UPI pay link / payload").assertDoesNotExist()
        rule.onNodeWithText("upi://pay?pa=agent@bank&am=505.00").assertDoesNotExist()
        rule.onNodeWithText("Copy link").assertDoesNotExist()
        rule.onNodeWithText("Share link").assertDoesNotExist()
    }

    @Test
    fun expiredQrHidesQrImageAndShowsRetry() {
        val state = UpiUiState(
            activeCollection = UpiCollectionView(
                id = "wd-exp",
                clientRef = "ref-exp",
                customerMobile = "9876543210",
                amount = 50_000L,
                fee = 500L,
                payable = 50_500L,
                commission = 0L,
                status = "pending",
                reasonMessage = null,
                qrPayload = "upi://pay?pa=agent@bank&am=505.00",
                expiresAt = "2020-01-01T00:00:00Z",
                utr = null,
                walletCredit = null,
                createdAt = "2020-01-01T00:00:00Z",
                updatedAt = "2020-01-01T00:00:00Z",
                completedAt = null,
                message = null,
                isDynamicQr = false,
                kind = "cash_withdrawal",
            ),
        )

        rule.setContent {
            KitTheme {
                UpiQrPanelScreen(
                    state = state,
                    onBack = {},
                    onRefreshStatus = {},
                    onCancelQr = {},
                    onViewReceipt = {},
                    onDone = {},
                )
            }
        }

        rule.onNodeWithTag("upi-qr-code").assertDoesNotExist()
        rule.onNodeWithTag("upi-qr-expired-banner").assertIsDisplayed()
        rule.onNodeWithTag("upi-qr-retry").assertIsDisplayed()
    }

    @Test
    fun withdrawChipsHaveNoDecimalsAndDisableAboveLimit() {
        val state = UpiUiState(
            limits = AppGetUpiLimitsResponse(
                minAmount = 10_000L,
                maxAmount = 200_000L,
                step = 10_000L,
                dailyMax = 5_000_000L,
                dailyUsed = 0L,
                quickAmounts = listOf(10_000L, 50_000L, 500_000L),
                qrValiditySeconds = 300L,
            ),
        )

        rule.setContent {
            KitTheme {
                UpiHomeScreen(
                    state = state,
                    wallet = WalletBalance(1_000_000L, 0L),
                    agentCode = "10000001",
                    onBack = {},
                    onSelectTab = {},
                    onRetryLimits = {},
                    onMobileChange = {},
                    onAmountChange = {},
                    onQuickAmountSelect = {},
                    onReview = {},
                    onResumePending = {},
                    onDismissPendingBanner = {},
                    onRetryHistory = {},
                    onFilterHistory = {},
                    onLoadMoreHistory = {},
                    onOpenHistoryItem = {},
                    onDismissOutcome = {},
                )
            }
        }

        rule.onNodeWithTag("upi-home-list").performScrollToNode(hasTestTag("amount-presets-row"))
        rule.onNodeWithText("₹100").assertExists()
        rule.onNodeWithText("₹500").assertExists()
        rule.onNodeWithText("₹100.00").assertDoesNotExist()
        rule.onNodeWithTag("amount-preset-5000").assertIsNotEnabled()
    }

    @Test
    fun upiHomeRendersHindiLabelsInHiLocale() {
        val state = UpiUiState(
            limits = AppGetUpiLimitsResponse(
                minAmount = 10_000L,
                maxAmount = 1_000_000L,
                step = 10_000L,
                dailyMax = 5_000_000L,
                dailyUsed = 500_000L,
                quickAmounts = listOf(50_000L),
                qrValiditySeconds = 300L,
            ),
        )

        rule.setContent {
            val baseConfig = LocalConfiguration.current
            val hiConfig = Configuration(baseConfig).apply { setLocale(Locale.forLanguageTag("hi")) }
            CompositionLocalProvider(LocalConfiguration provides hiConfig) {
                KitTheme {
                    UpiHomeScreen(
                        state = state,
                        wallet = WalletBalance(1_000_000L, 0L),
                        agentCode = "10000001",
                        onBack = {},
                        onSelectTab = {},
                        onRetryLimits = {},
                        onMobileChange = {},
                        onAmountChange = {},
                        onQuickAmountSelect = {},
                        onReview = {},
                        onResumePending = {},
                        onDismissPendingBanner = {},
                        onRetryHistory = {},
                        onFilterHistory = {},
                        onLoadMoreHistory = {},
                        onOpenHistoryItem = {},
                        onDismissOutcome = {},
                    )
                }
            }
        }

        rule.onNodeWithText(UpiStrings.hi.tabWithdraw).assertIsDisplayed()
        rule.onNodeWithText(UpiStrings.hi.tabDynamicQr).assertIsDisplayed()
        rule.onNodeWithText(UpiStrings.hi.tabHistory).assertIsDisplayed()
        rule.onNodeWithText(UpiStrings.hi.reviewAction).assertIsDisplayed()
        rule.onNodeWithText(UpiStrings.hi.customerMobileLabel).assertIsDisplayed()
    }

    @Test
    fun allClickableNodesHaveTestTags() {
        rule.setContent {
            KitTheme {
                UpiHomeScreen(
                    state = UpiUiState(),
                    wallet = WalletBalance(1_000_000L, 0L),
                    agentCode = "10000001",
                    onBack = {},
                    onSelectTab = {},
                    onRetryLimits = {},
                    onMobileChange = {},
                    onAmountChange = {},
                    onQuickAmountSelect = {},
                    onReview = {},
                    onResumePending = {},
                    onDismissPendingBanner = {},
                    onRetryHistory = {},
                    onFilterHistory = {},
                    onLoadMoreHistory = {},
                    onOpenHistoryItem = {},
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

    private fun hasTaggedAncestor(node: SemanticsNode): Boolean {
        var cur = node.parent
        while (cur != null) {
            if (SemanticsProperties.TestTag in cur.config) return true
            cur = cur.parent
        }
        return false
    }

    @Test
    fun qrStatusIsPolledOnlyInTheForeground() {
        val owner = object : LifecycleOwner {
            val registry = LifecycleRegistry.createUnsafe(this)
            override val lifecycle: Lifecycle get() = registry
        }
        var refreshes = 0
        val state = UpiUiState(
            activeCollection = UpiCollectionView(
                id = "c-1", clientRef = "r-1", customerMobile = "9876543210", amount = 50_000L, fee = 0L,
                payable = 50_000L, commission = 0L, status = "pending", reasonMessage = null, qrPayload = "upi://pay",
                expiresAt = "2099-01-01T00:00:00Z", utr = null, walletCredit = null,
                createdAt = "2026-12-12T10:00:00Z", updatedAt = "2026-12-12T10:00:00Z", completedAt = null, message = null,
            ),
        )
        rule.mainClock.autoAdvance = false
        rule.runOnUiThread { owner.registry.currentState = Lifecycle.State.RESUMED }
        rule.setContent {
            CompositionLocalProvider(LocalLifecycleOwner provides owner) {
                KitTheme {
                    UpiQrPanelScreen(
                        state = state,
                        onBack = {},
                        onRefreshStatus = { refreshes++ },
                        onCancelQr = {},
                        onViewReceipt = {},
                        onDone = {},
                    )
                }
            }
        }
        rule.mainClock.advanceTimeBy(10_000L)
        val inForeground = refreshes
        assertTrue(inForeground > 0)

        rule.runOnUiThread { owner.registry.currentState = Lifecycle.State.CREATED }
        rule.mainClock.advanceTimeBy(30_000L)
        assertEquals(inForeground, refreshes)

        rule.runOnUiThread { owner.registry.currentState = Lifecycle.State.RESUMED }
        rule.mainClock.advanceTimeBy(10_000L)
        assertTrue(refreshes > inForeground)
    }

    @Test
    fun cancellingFirstLoadOnLeaveStillLoadsOnSecondVisit() {
        var limitsCalls = 0
        val host = FakeUpiHost(
            getHandler = { path ->
                if (path == "/app/upi/v1/limits") {
                    limitsCalls++
                    if (limitsCalls == 1) throw kotlinx.coroutines.CancellationException("left screen")
                    dev.rd.kit.core.http.RawHttpResponse(200, """{"minAmount":100,"maxAmount":100000,"dailyLimit":500000,"feeRate":0.0}""".toByteArray(), null, "req-1", 5)
                } else if (path == "/app/upi/v1/dynamic-qr/limits") {
                    dev.rd.kit.core.http.RawHttpResponse(200, """{"minAmount":100,"maxAmount":100000,"dailyLimit":500000,"feeRate":0.0}""".toByteArray(), null, "req-1", 5)
                } else {
                    dev.rd.kit.core.http.RawHttpResponse(200, """{"items":[],"nextCursor":null}""".toByteArray(), null, "req-1", 5)
                }
            },
        )
        lateinit var nav: androidx.navigation.NavHostController
        rule.setContent {
            nav = androidx.navigation.compose.rememberNavController()
            KitTheme {
                androidx.navigation.compose.NavHost(navController = nav, startDestination = "start") {
                    composable("start") {}
                    UpiModule.register(this, host)
                }
            }
        }
        rule.runOnIdle { nav.navigate(UpiRoutes.HOME) }
        rule.waitUntil(3_000L) { limitsCalls == 1 }
        rule.runOnIdle { nav.popBackStack() }
        rule.mainClock.advanceTimeBy(1_000L)
        rule.runOnIdle { nav.navigate(UpiRoutes.HOME) }
        rule.waitUntil(3_000L) { limitsCalls == 2 }
    }
}
