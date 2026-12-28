package com.application.rdagent.pg

import android.content.res.Configuration
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.platform.LocalConfiguration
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
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performScrollToIndex
import androidx.compose.ui.test.performScrollToNode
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
import com.application.rdagent.common.api.generated.AppGetPgStatsResponse
import com.application.rdagent.common.api.generated.AppGetPgStatsResponsePeriod
import com.application.rdagent.common.api.generated.AppGetPgStatsResponseTotalsItem
import com.application.rdagent.common.api.generated.AppGetPgStatsResponseTotalsItemCategory
import com.application.rdagent.common.api.generated.AppListPgAccountsResponseItemsItem
import com.application.rdagent.common.api.generated.AppListPgAccountsResponseItemsItemStatus
import com.application.rdagent.common.api.generated.AppListPgCustomerAccountsResponseItemsItem
import com.application.rdagent.common.api.generated.AppListPgCustomerAccountsResponseItemsItemStatus
import com.application.rdagent.common.api.generated.AppListPgReportsResponseItemsItem
import com.application.rdagent.common.api.generated.AppLookupPgCustomerResponse
import com.application.rdagent.common.api.generated.AppLookupPgCustomerResponseStatus
import com.application.rdagent.common.api.generated.AppQuotePgSettlementResponse
import dev.rd.kit.ui.theme.KitTheme
import java.util.Locale
import org.junit.Assert.assertEquals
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
        rule.onNodeWithTag("pg-home-list").performScrollToIndex(1)
        rule.onNodeWithTag("pg-stats-tabs").assertIsDisplayed()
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
        // The agent's own balance is hidden in the quote too (UX-1.3).
        rule.onNodeWithTag("pg-settle-quote-balance").assertExists()
        rule.onNodeWithText("₹2,500.00", substring = true).assertDoesNotExist()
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

    @Test
    fun homeHubTilesAndMoreSheetTriggerExpectedDestinations() {
        val opened = mutableListOf<String>()
        val state = PgUiState(config = sampleConfig, pgWalletBalancePaise = 250_000L)

        rule.setContent {
            KitTheme {
                PgHomeScreen(
                    state = state,
                    agentCode = "10000001",
                    onBack = {},
                    onRetryInitial = {},
                    onRefreshWallet = {},
                    onOpenSettle = { opened += "settle" },
                    onOpenAccounts = { opened += "accounts" },
                    onOpenReports = { opened += "reports" },
                    onOpenDmp = { opened += "dmp" },
                    onOpenVendorTransfer = { opened += "vendor" },
                    onOpenIntraFt = { opened += "intra" },
                    onOpenInterFt = { opened += "inter" },
                    onOpenAddFunds = { opened += "add_funds" },
                    onOpenCreditRequest = { opened += "credit" },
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
                    onContinue = {},
                    onDismissOutcome = {},
                )
            }
        }

        rule.onNodeWithTag("pg-settle-button").performClick()
        rule.onNodeWithTag("pg-accounts-button").performClick()
        rule.onNodeWithTag("pg-reports-button").performClick()
        rule.onNodeWithTag("pg-intra-ft-button").performClick()
        rule.onNodeWithTag("pg-inter-ft-button").performClick()
        rule.onNodeWithTag("pg-add-funds-button").performClick()

        rule.onNodeWithTag("pg-more-button").performClick()
        rule.onNodeWithTag("pg-dmp-button").assertIsDisplayed().performClick()
        rule.onNodeWithTag("pg-more-button").performClick()
        rule.onNodeWithTag("pg-vendor-button").assertIsDisplayed().performClick()
        rule.onNodeWithTag("pg-more-button").performClick()
        rule.onNodeWithTag("pg-credit-request-button").assertIsDisplayed().performClick()

        assertEquals(
            listOf("settle", "accounts", "reports", "intra", "inter", "add_funds", "dmp", "vendor", "credit"),
            opened,
        )
    }

    @Test
    fun quickStatsHidesAllZeroRowsBehindToggleAndLocalizesLabels() {
        val zeroStats = AppGetPgStatsResponse(
            period = AppGetPgStatsResponsePeriod.DAILY,
            from = "2026-12-16",
            to = "2026-12-16",
            totals = listOf(
                AppGetPgStatsResponseTotalsItem(AppGetPgStatsResponseTotalsItemCategory.TRAVEL, 0L, 0L, 0L, 0L),
                AppGetPgStatsResponseTotalsItem(AppGetPgStatsResponseTotalsItemCategory.UTILITY, 0L, 0L, 0L, 0L),
                AppGetPgStatsResponseTotalsItem(AppGetPgStatsResponseTotalsItemCategory.FASTAG, 0L, 0L, 0L, 0L),
                AppGetPgStatsResponseTotalsItem(AppGetPgStatsResponseTotalsItemCategory.EDUCATION, 0L, 0L, 0L, 0L),
            ),
        )
        val state = PgUiState(config = sampleConfig, stats = zeroStats)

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
                    onContinue = {},
                    onDismissOutcome = {},
                )
            }
        }

        rule.onNodeWithTag("pg-home-list").performScrollToIndex(1)
        rule.onNodeWithText("No completed payments yet.").assertIsDisplayed()
        rule.onNodeWithText("Travel (0)").assertDoesNotExist()
        rule.onNodeWithTag("pg-stats-toggle").performClick()
        rule.onNodeWithText("Travel (0)").assertIsDisplayed()
        rule.onNodeWithText("Utility (0)").assertIsDisplayed()
        rule.onNodeWithText("FASTag (0)").assertIsDisplayed()
        rule.onNodeWithText("Education (0)").assertExists()
    }

    @Test
    fun collectCategoryPickerShowsLimitHelperAndDisablesPresetsAboveMax() {
        var selectedCategory: AppGetPgConfigResponseCategoriesItemId? = null
        val configWithTwoCategories = sampleConfig.copy(
            categories = listOf(
                AppGetPgConfigResponseCategoriesItem(
                    id = AppGetPgConfigResponseCategoriesItemId.TRAVEL,
                    minAmount = 100_000L,
                    maxAmount = 150_000L,
                    suggestedAmounts = listOf(100_000L, 250_000L),
                ),
                AppGetPgConfigResponseCategoriesItem(
                    id = AppGetPgConfigResponseCategoriesItemId.UTILITY,
                    minAmount = 50_000L,
                    maxAmount = 500_000L,
                    suggestedAmounts = listOf(50_000L, 100_000L),
                ),
            ),
        )
        val state = PgUiState(
            config = configWithTwoCategories,
            mode = PgMode.SETTLE_LATER,
            selectedCategory = AppGetPgConfigResponseCategoriesItemId.TRAVEL,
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
                    onSelectCategory = { selectedCategory = it },
                    onBinChange = {},
                    onLast4Change = {},
                    onAmountChange = {},
                    onSelectSuggestedAmount = {},
                    onContinue = {},
                    onDismissOutcome = {},
                )
            }
        }

        rule.onNodeWithTag("pg-home-list").performScrollToIndex(3)
        rule.onNodeWithTag("pg-category-select").assertIsDisplayed()
        rule.onNodeWithText("₹1,000.00 – ₹1,500.00").assertIsDisplayed()
        rule.onNodeWithTag("amount-preset-1000").assertIsEnabled()
        rule.onNodeWithTag("amount-preset-2500").assertIsNotEnabled()
        rule.onNodeWithText("₹1,000").assertExists()

        rule.onNodeWithTag("pg-category-select").performClick()
        rule.onNodeWithText("Utility").performClick()
        assertEquals(AppGetPgConfigResponseCategoriesItemId.UTILITY, selectedCategory)
    }

    @Test
    fun reportsDatePickersDisplayIstFormatWhileKeepingIsoInState() {
        val state = PgUiState(
            reportCatalogue = listOf(AppListPgReportsResponseItemsItem("settle-now", "Settle Now Report", emptyList())),
            selectedReportId = "settle-now",
            reportFromDate = "2026-12-16",
            reportToDate = "2026-12-18",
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
                    onRowAction = {},
                    onDismissOutcome = {},
                )
            }
        }

        rule.onNodeWithTag("pg-report-from-date").assertIsDisplayed()
        rule.onNodeWithText("16 Dec 2026").assertIsDisplayed()
        rule.onNodeWithText("18 Dec 2026").assertIsDisplayed()
        rule.onNodeWithText("2026-12-16").assertDoesNotExist()
        assertEquals("16 Dec 2026", formatIstReportDate("2026-12-16"))
        val millis = parseIsoDateToIstMillis("2026-12-16")!!
        assertEquals("2026-12-16", formatMillisToIstIsoDate(millis))
    }

    @Test
    fun homeScreenRendersHindiLabelsInHindiLocale() {
        val state = PgUiState(
            config = sampleConfig,
            mode = PgMode.SETTLE_LATER,
            selectedCategory = AppGetPgConfigResponseCategoriesItemId.TRAVEL,
        )

        rule.setContent {
            val baseConfig = LocalConfiguration.current
            val hiConfig = Configuration(baseConfig).apply {
                setLocale(Locale.forLanguageTag("hi"))
            }
            CompositionLocalProvider(LocalConfiguration provides hiConfig) {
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
                        onContinue = {},
                        onDismissOutcome = {},
                    )
                }
            }
        }

        rule.onNodeWithText("सेटल करें").assertIsDisplayed()
        rule.onNodeWithText("अधिक").assertExists()
        rule.onNodeWithTag("pg-home-list").performScrollToIndex(1)
        rule.onAllNodesWithText("त्वरित आँकड़े").onFirst().assertIsDisplayed()
        rule.onNodeWithTag("pg-home-list").performScrollToIndex(3)
        rule.onNodeWithText("यात्रा").assertExists()
    }

    @Test
    fun pgReportsEmptyStateTitleUsesHindiReportLabel() {
        val state = PgUiState(
            reportCatalogue = listOf(AppListPgReportsResponseItemsItem("settle-now", "Settle Now Report", emptyList())),
            selectedReportId = "settle-now",
            reportData = com.application.rdagent.common.api.generated.AppGetPgReportResponse(
                rows = listOf(listOf("Header")),
                nextCursor = null,
                actions = emptyList(),
            ),
        )
        rule.setContent {
            val baseConfig = LocalConfiguration.current
            val hiConfig = Configuration(baseConfig).apply { setLocale(Locale.forLanguageTag("hi")) }
            CompositionLocalProvider(LocalConfiguration provides hiConfig) {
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
                        onRowAction = {},
                        onDismissOutcome = {},
                    )
                }
            }
        }
        assertEquals(2, rule.onAllNodesWithText("तुरंत सेटल रिपोर्ट").fetchSemanticsNodes().size)
    }

    @Test
    fun allClickableNodesHaveTestTags() {
        rule.setContent {
            KitTheme {
                PgHomeScreen(
                    state = PgUiState(),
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
                    onContinue = {},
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
}
