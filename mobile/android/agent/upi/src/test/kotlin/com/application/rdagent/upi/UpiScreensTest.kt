package com.application.rdagent.upi

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollToNode
import com.application.rdagent.common.WalletBalance
import com.application.rdagent.common.api.generated.AppGetUpiLimitsResponse
import dev.rd.kit.ui.theme.KitTheme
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
    }
}
