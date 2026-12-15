package com.application.rdagent.pg

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performScrollToIndex
import com.application.rdagent.common.api.generated.AppGetPgConfigResponse
import com.application.rdagent.common.api.generated.AppGetPgConfigResponseCategoriesItem
import com.application.rdagent.common.api.generated.AppGetPgConfigResponseCategoriesItemId
import com.application.rdagent.common.api.generated.AppGetPgConfigResponseFeeSlabsItem
import com.application.rdagent.common.api.generated.AppGetPgConfigResponseFeeSlabsItemCardType
import com.application.rdagent.common.api.generated.AppGetPgConfigResponseFeeSlabsItemMethod
import com.application.rdagent.common.api.generated.AppGetPgConfigResponseSettlement
import com.application.rdagent.common.api.generated.AppGetPgReportResponse
import com.application.rdagent.common.api.generated.AppGetPgReportResponseActionsItem
import com.application.rdagent.common.api.generated.AppGetPgReportResponseActionsItemActionsItem
import com.application.rdagent.common.api.generated.AppListPgAccountsResponseItemsItem
import com.application.rdagent.common.api.generated.AppListPgAccountsResponseItemsItemStatus
import com.application.rdagent.common.api.generated.AppListPgCustomerAccountsResponseItemsItem
import com.application.rdagent.common.api.generated.AppListPgCustomerAccountsResponseItemsItemStatus
import com.application.rdagent.common.api.generated.AppListPgReportsResponseItemsItem
import com.application.rdagent.common.api.generated.AppLookupPgCustomerResponse
import com.application.rdagent.common.api.generated.AppLookupPgCustomerResponseStatus
import com.application.rdagent.common.api.generated.AppQuotePgSettlementResponse
import dev.rd.kit.ui.theme.KitTheme
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

@RunWith(RobolectricTestRunner::class)
class PgScreensTest {

    @get:Rule
    val rule = createComposeRule()

    private val sampleConfig = AppGetPgConfigResponse(
        minAmount = 100_000L,
        maxAmount = 20_000_000L,
        sessionValiditySeconds = 180L,
        feeSlabs = listOf(
            AppGetPgConfigResponseFeeSlabsItem(
                method = AppGetPgConfigResponseFeeSlabsItemMethod.CARD,
                cardType = AppGetPgConfigResponseFeeSlabsItemCardType.DEBIT,
                minAmount = 100_000L,
                maxAmount = 20_000_000L,
                basisPoints = 125L,
                scheme = "Visa",
            ),
        ),
        categories = listOf(
            AppGetPgConfigResponseCategoriesItem(
                id = AppGetPgConfigResponseCategoriesItemId.TRAVEL,
                minAmount = 100_000L,
                maxAmount = 1_500_000L,
                suggestedAmounts = listOf(100_000L, 250_000L),
            ),
        ),
        settlement = AppGetPgConfigResponseSettlement(
            minAmount = 10_000L,
            maxAmount = 20_000_000L,
            serviceFeeBasisPoints = 50L,
            gstBasisPoints = 1800L,
        ),
    )

    @Test
    fun homeScreenDisplaysMaskedWalletStatsModeAndSettleNowFields() {
        var continueClicked = false
        val state = PgUiState(
            config = sampleConfig,
            pgWalletBalancePaise = 250_000L,
            mode = PgMode.SETTLE_NOW,
            selectedCategory = AppGetPgConfigResponseCategoriesItemId.TRAVEL,
            customer = AppLookupPgCustomerResponse(
                id = "cust-1",
                mobile = "9876543210",
                status = AppLookupPgCustomerResponseStatus.VERIFIED,
                name = "Asha Verma",
                email = "asha@example.com",
                digiLockerVerified = true,
            ),
            customerEmailInput = "asha@example.com",
            customerAccounts = listOf(
                AppListPgCustomerAccountsResponseItemsItem(
                    accountNumber = "123456789012",
                    holderName = "Asha Verma",
                    bankName = "Fictional Bank",
                    ifsc = "FICT0000001",
                    id = "cust-acct-1",
                    last4 = "9012",
                    status = AppListPgCustomerAccountsResponseItemsItemStatus.ACTIVE,
                    otpExpiresAt = null,
                ),
            ),
            selectedCustomerAccountId = "cust-acct-1",
            binInput = "411111",
            last4Input = "4242",
            amountInput = "1500",
        )

        rule.setContent {
            KitTheme {
                PgHomeScreen(
                    state = state,
                    agentCode = "10000001",
                    onBack = {},
                    onRetryInitial = {},
                    onRefreshWallet = {},
                    onOpenSettle = {},
                    onOpenAccounts = {},
                    onOpenReports = {},
                    onSelectStatsPeriod = {},
                    onSelectMode = {},
                    onCustomerMobileChange = {},
                    onLookupCustomer = {},
                    onChangeCustomer = {},
                    onSendOnboardingOtp = {},
                    onOnboardingOtpChange = {},
                    onVerifyOnboardingOtp = {},
                    onStartKyc = {},
                    onCheckKycStatus = {},
                    onCustomerEmailChange = {},
                    onSaveCustomerEmail = {},
                    onSelectCustomerAccount = {},
                    onAddCustomerAccount = {},
                    onPayerMobileChange = {},
                    onSelectMethod = {},
                    onSelectCategory = {},
                    onBinChange = {},
                    onLast4Change = {},
                    onAmountChange = {},
                    onSelectSuggestedAmount = {},
                    onContinue = { continueClicked = true },
                    onDismissOutcome = {},
                )
            }
        }

        rule.onNodeWithText("₹ ••••").assertIsDisplayed()
        rule.onNodeWithTag("pg-stats-tabs").performScrollTo().assertIsDisplayed()
        rule.onNodeWithTag("pg-home-list").performScrollToIndex(2)
        rule.onNodeWithTag("pg-mode-tabs").assertIsDisplayed()
        rule.onNodeWithText("Asha Verma").assertExists()
        rule.onNodeWithTag("pg-continue").assertIsDisplayed().performClick()
        assertTrue(continueClicked)
    }

    @Test
    fun accountsScreenShowsPennyDropPreviewAndInlineFieldError() {
        var confirmClicked = false
        val state = PgUiState(
            ifscInput = "BAD",
            pennyDropPreview = PgPennyDropPreview(
                verificationId = "ver-1",
                accountNumber = "123456789012",
                holderName = "Priya Sharma",
                bankName = "Fictional Bank",
                ifsc = "FICT0000001",
                accountType = PgAccountType.SAVINGS,
                expiresAt = "2026-12-14T10:10:00Z",
            ),
            fieldErrors = PgFieldErrors(ifsc = "Enter a valid 11-character IFSC code."),
        )

        rule.setContent {
            KitTheme {
                PgAccountsScreen(
                    state = state,
                    agentCode = "10000001",
                    onBack = {},
                    onRetry = {},
                    onIfscChange = {},
                    onLookupIfsc = {},
                    onAccountNumberChange = {},
                    onSelectAccountType = {},
                    onVerifyPennyDrop = {},
                    onConfirmAddAccount = { confirmClicked = true },
                    onOpenOtp = {},
                    onOtpChange = {},
                    onVerifyOtp = {},
                    onDismissOtp = {},
                    onToggleStatus = {},
                    onDismissOutcome = {},
                )
            }
        }

        rule.onNodeWithText("Enter a valid 11-character IFSC code.").assertIsDisplayed()
        rule.onNodeWithText("Priya Sharma").performScrollTo().assertIsDisplayed()
        rule.onNodeWithTag("pg-confirm-add-account").performScrollTo().assertIsDisplayed().performClick()
        assertTrue(confirmClicked)
    }

    @Test
    fun settleScreenShowsChargesBreakdownAndConfirmButton() {
        var settleClicked = false
        val state = PgUiState(
            pgWalletBalancePaise = 250_000L,
            accounts = listOf(
                AppListPgAccountsResponseItemsItem(
                    accountNumber = "50100012344321",
                    holderName = "Priya Sharma",
                    bankName = "HDFC Bank",
                    ifsc = "HDFC0001234",
                    id = "acct-1",
                    last4 = "4321",
                    status = AppListPgAccountsResponseItemsItemStatus.ACTIVE,
                    otpExpiresAt = null,
                ),
            ),
            settleAccountId = "acct-1",
            settleAmountInput = "500",
            settlementQuote = AppQuotePgSettlementResponse(
                accountId = "acct-1",
                amount = 50_000L,
                serviceFee = 250L,
                gst = 45L,
                totalCharges = 295L,
                debitAmount = 50_295L,
                availableBalance = 250_000L,
            ),
        )

        rule.setContent {
            KitTheme {
                PgSettleScreen(
                    state = state,
                    agentCode = "10000001",
                    onBack = {},
                    onRefreshWallet = {},
                    onSelectAccount = {},
                    onOpenAccounts = {},
                    onAmountChange = {},
                    onCalculateCharges = {},
                    onConfirmSettle = { settleClicked = true },
                    onDismissOutcome = {},
                )
            }
        }

        rule.onNodeWithText("₹ ••••").assertIsDisplayed()
        rule.onNodeWithTag("pg-settle-list").performScrollToIndex(2)
        rule.onNodeWithText("Service fee").assertExists()
        rule.onNodeWithTag("pg-settle-confirm").assertIsDisplayed().performClick()
        assertTrue(settleClicked)
    }

    @Test
    fun reportsScreenRendersDynamicHeadersRowsAndServerRowAction() {
        var actionTriggered = false
        val state = PgUiState(
            reportCatalogue = listOf(
                AppListPgReportsResponseItemsItem(
                    id = "settle-now",
                    label = "Settle Now Report",
                    filters = emptyList(),
                ),
            ),
            selectedReportId = "settle-now",
            reportData = AppGetPgReportResponse(
                rows = listOf(
                    listOf("Payment ID", "Amount", "Account"),
                    listOf("pay-1", "₹1,500.00", "123456"),
                ),
                nextCursor = null,
                actions = listOf(
                    AppGetPgReportResponseActionsItem(
                        rowIndex = 1L,
                        actions = listOf(
                            AppGetPgReportResponseActionsItemActionsItem(
                                name = "details",
                                label = "Details",
                                reference = "pay-1",
                            ),
                        ),
                    ),
                ),
            ),
        )

        rule.setContent {
            KitTheme {
                PgReportsScreen(
                    state = state,
                    onBack = {},
                    onSelectReport = {},
                    onFromDateChange = {},
                    onToDateChange = {},
                    onSearchFieldChange = {},
                    onSearchValueChange = {},
                    onApplyFilters = {},
                    onExportCsv = {},
                    onLoadMore = {},
                    onRowAction = { actionTriggered = true },
                    onDismissOutcome = {},
                )
            }
        }

        rule.onNodeWithTag("pg-reports-list").performScrollToIndex(2)
        rule.onNodeWithTag("pg-report-table").assertIsDisplayed()
        rule.onNodeWithText("Payment ID").assertIsDisplayed()
        rule.onNodeWithText("pay-1").assertIsDisplayed()
        rule.onNodeWithText("Details").performScrollTo().performClick()
        assertTrue(actionTriggered)
    }
}
