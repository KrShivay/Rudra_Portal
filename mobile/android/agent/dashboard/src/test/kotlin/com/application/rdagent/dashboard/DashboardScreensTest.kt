package com.application.rdagent.dashboard

import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertTextEquals
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performScrollToNode
import com.application.rdagent.common.api.generated.AppGetDashboardSummaryResponse
import com.application.rdagent.common.api.generated.AppGetDashboardSummaryResponseToday
import com.application.rdagent.common.api.generated.AppGetDashboardSummaryResponseYesterday
import com.application.rdagent.common.api.generated.AppGetIibfCertificateResponse
import com.application.rdagent.common.api.generated.AppGetIibfCertificateResponseStatus
import com.application.rdagent.common.api.generated.AppGetProfileResponse
import com.application.rdagent.common.api.generated.AppGetProfileTermsResponseDocumentsItem
import com.application.rdagent.common.api.generated.AppGetProfileTermsResponseDocumentsItemDocument
import com.application.rdagent.common.api.generated.AppGetProfileResponseFactors
import com.application.rdagent.common.api.generated.AppGetWalletResponse
import com.application.rdagent.common.api.generated.AppGetWalletStatementResponseItemsItem
import com.application.rdagent.common.api.generated.AppGetWalletStatementResponseItemsItemDirection
import com.application.rdagent.common.api.generated.AppListReportResponseCounts
import com.application.rdagent.common.ui.ReceiptStatus
import com.application.rdagent.common.ui.ReportRow
import dev.rd.kit.ui.theme.KitTheme
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

@RunWith(RobolectricTestRunner::class)
class DashboardScreensTest {

    @get:Rule
    val rule = createComposeRule()

    @Test
    fun homeDisplaysBalanceAndShortcuts() {
        var openedService: String? = null
        val state = HomeUiState(
            wallet = AppGetWalletResponse("INR", 1485050L, 25000L, 1460050L, "2026-12-12T10:00:00Z"),
            summary = AppGetDashboardSummaryResponse(
                asOf = "2026-12-12T10:00:00Z",
                today = AppGetDashboardSummaryResponseToday(842500L, 14),
                yesterday = AppGetDashboardSummaryResponseYesterday(610000L, 11),
                last7Days = emptyList(),
                serviceMix = emptyList(),
            ),
        )

        rule.setContent {
            KitTheme {
                HomeScreen(
                    state = state,
                    enabledServiceCodes = listOf("recharge", "bbps", "credit"),
                    agentCode = "10000001",
                    onBack = {},
                    onRefresh = {},
                    onSelectRecentFilter = {},
                    onOpenService = { openedService = it },
                    onOpenStatement = {},
                    onOpenReports = {},
                    onOpenReceipt = {},
                    onDismissOutcome = {},
                )
            }
        }

        rule.onNodeWithText("₹ ••••").assertIsDisplayed()
        rule.onNodeWithText("₹14,600.50").assertDoesNotExist()
        rule.onNodeWithTag("home-success-rate").assertDoesNotExist()
        rule.onNodeWithTag("home-recent-tabs").assertDoesNotExist()
        rule.onNodeWithTag("masked-balance-toggle").performClick()
        rule.onNodeWithText("₹14,600.50").assertIsDisplayed()
        rule.onNodeWithTag("home-list").performScrollToNode(hasTestTag("shortcut-recharge"))
        rule.onNodeWithTag("shortcut-recharge").assertIsDisplayed().performClick()
        assertTrue(openedService == "recharge")
    }

    @Test
    fun reportsDisplaysRowsAndOpensFilterSheet() {
        var invoiceClicked = false
        val state = ReportsUiState(
            selectedService = "recharge",
            rows = listOf(
                ReportRow(
                    id = "r1",
                    title = "Recharge · Prepaid",
                    subtitle = "Jio · 9876543210",
                    amountPaise = 29900L,
                    status = ReceiptStatus.SUCCESS,
                    occurredAtMillis = parseIsoMillis("2026-12-12T10:15:00Z"),
                    reference = "OPR123",
                ),
            ),
            counts = AppListReportResponseCounts(success = 1),
        )

        rule.setContent {
            KitTheme {
                ReportsScreen(
                    state = state,
                    availableServices = listOf("recharge", "bbps"),
                    agentCode = "10000001",
                    onBack = {},
                    onRefresh = {},
                    onLoadMore = {},
                    onApplyFilters = { _, _, _, _ -> },
                    onClearFilters = {},
                    onRowClick = {},
                    onInvoiceClick = { invoiceClicked = true },
                    onDismissOutcome = {},
                )
            }
        }

        rule.onNodeWithTag("report-row-r1").assertIsDisplayed()
        rule.onNodeWithTag("report-invoice-r1").performScrollTo().performClick()
        assertTrue(invoiceClicked)

        rule.onNodeWithTag("reports-filter-chip").performClick()
        rule.onNodeWithTag("reports-filter-sheet").assertIsDisplayed()
    }

    @Test
    fun ledgerRowOrderShowsTimeBeforeNarrationAndBalanceSummary() {
        val state = StatementUiState(
            items = listOf(
                AppGetWalletStatementResponseItemsItem(
                    id = "s1",
                    direction = AppGetWalletStatementResponseItemsItemDirection.DEBIT,
                    amount = 25000L,
                    balanceAfter = 100000L,
                    narration = "Prepaid recharge 9876543210",
                    at = "2026-12-12T10:15:00Z",
                    transactionReference = "t1",
                    service = null,
                ),
            ),
        )
        rule.setContent {
            KitTheme {
                StatementScreen(
                    state = state,
                    agentCode = "10000001",
                    onBack = {},
                    onRefresh = {},
                    onLoadMore = {},
                    onApplyRange = { _, _ -> },
                    onOpenReceipt = {},
                    onDismissOutcome = {},
                    onOpenReports = {},
                )
            }
        }

        rule.onNodeWithTag("statement-balance-summary").assertIsDisplayed()
        rule.onNodeWithTag("statement-open-reports").assertIsDisplayed()
        val timeBounds = rule.onNodeWithTag("statement-entry-time-s1").fetchSemanticsNode().boundsInRoot
        val narrationBounds = rule.onNodeWithTag("statement-entry-narration-s1").fetchSemanticsNode().boundsInRoot
        assertTrue("Date+time must render above narration", timeBounds.top < narrationBounds.top)
    }

    @Test
    fun statementBalancesMaskedByDefaultRevealWithEyeAndRemaskOnLeave() {
        val state = StatementUiState(
            items = listOf(
                AppGetWalletStatementResponseItemsItem(
                    id = "s1",
                    direction = AppGetWalletStatementResponseItemsItemDirection.DEBIT,
                    amount = 25000L,
                    balanceAfter = 100000L,
                    narration = "Prepaid recharge 9876543210",
                    at = "2026-12-12T10:15:00Z",
                    transactionReference = "t1",
                    service = null,
                ),
            ),
        )
        var showStatement by androidx.compose.runtime.mutableStateOf(true)
        rule.setContent {
            KitTheme {
                if (showStatement) {
                    StatementScreen(
                        state = state,
                        agentCode = "10000001",
                        onBack = {},
                        onRefresh = {},
                        onLoadMore = {},
                        onApplyRange = { _, _ -> },
                        onOpenReceipt = {},
                        onDismissOutcome = {},
                        onOpenReports = {},
                    )
                }
            }
        }

        // Masked by default
        rule.onNodeWithTag("statement-opening-balance").assertTextEquals("₹ ••••")
        rule.onNodeWithTag("statement-closing-balance").assertTextEquals("₹ ••••")
        rule.onNodeWithTag("statement-entry-balance-s1").assertTextEquals("Balance: ₹ ••••")

        // Reveal via single eye toggle
        rule.onNodeWithTag("masked-balance-toggle").performClick()
        rule.onNodeWithTag("statement-opening-balance").assertTextEquals("₹1,250.00")
        rule.onNodeWithTag("statement-closing-balance").assertTextEquals("₹1,000.00")
        rule.onNodeWithTag("statement-entry-balance-s1").assertTextEquals("Balance: ₹1,000.00")

        // Re-mask on leaving the screen and returning
        rule.runOnUiThread { showStatement = false }
        rule.waitForIdle()
        rule.runOnUiThread { showStatement = true }
        rule.waitForIdle()
        rule.onNodeWithTag("statement-opening-balance").assertTextEquals("₹ ••••")
        rule.onNodeWithTag("statement-closing-balance").assertTextEquals("₹ ••••")
        rule.onNodeWithTag("statement-entry-balance-s1").assertTextEquals("Balance: ₹ ••••")
    }

    @Test
    fun profileHubNavigatesToSubPages() {
        val navigated = mutableListOf<String>()
        val state = ProfileUiState(
            profile = AppGetProfileResponse(
                id = "a1",
                name = "Test Agent",
                mobile = "9876543210",
                status = "active",
                role = "agent",
                createdAt = "2026-01-01T00:00:00Z",
                entitlements = listOf("recharge"),
                factors = AppGetProfileResponseFactors(pinSet = true, tpinSet = true, tpinChangedAt = null),
                moneyBlockedUntil = null,
            ),
            sessionAgentCode = "10000001",
        )
        rule.setContent {
            KitTheme {
                ProfileScreen(
                    state = state,
                    biometricState = null,
                    onSetBiometricEnabled = {},
                    onBack = {},
                    onRefresh = {},
                    onAcceptTerms = { _, _ -> },
                    onSignOut = {},
                    onDismissOutcome = {},
                    onOpenDetails = { navigated.add("details") },
                    onOpenSecurity = { navigated.add("security") },
                    onOpenDevices = { navigated.add("devices") },
                    onOpenTerms = { navigated.add("terms") },
                    onOpenIibf = { navigated.add("iibf") },
                    onOpenSupport = { navigated.add("support") },
                    onOpenReferrals = { navigated.add("referrals") },
                )
            }
        }

        rule.onNodeWithTag("profile-nav-details").performScrollTo().performClick()
        rule.onNodeWithTag("profile-nav-security").performScrollTo().performClick()
        rule.onNodeWithTag("profile-nav-devices").performScrollTo().performClick()
        rule.onNodeWithTag("profile-nav-terms").performScrollTo().performClick()
        rule.onNodeWithTag("profile-nav-iibf").performScrollTo().performClick()
        rule.onNodeWithTag("profile-nav-referrals").performScrollTo().performClick()
        rule.onNodeWithTag("profile-nav-support").performScrollTo().performClick()

        assertEquals(listOf("details", "security", "devices", "terms", "iibf", "referrals", "support"), navigated)
    }

    private val termsState = ProfileUiState(
        terms = listOf(
            AppGetProfileTermsResponseDocumentsItem(
                document = AppGetProfileTermsResponseDocumentsItemDocument.TERMS,
                currentVersion = "2.0",
                acceptedVersion = "1.0",
                acceptedAt = "2026-01-01T00:00:00Z",
            ),
            AppGetProfileTermsResponseDocumentsItem(
                document = AppGetProfileTermsResponseDocumentsItemDocument.REFERRAL_TERMS,
                currentVersion = "1.0",
                acceptedVersion = "1.0",
                acceptedAt = "2026-01-01T00:00:00Z",
            ),
        ),
    )

    @Test
    fun termsScreenListsDocumentsWithoutIibfAndOpensReader() {
        val read = mutableListOf<AppGetProfileTermsResponseDocumentsItemDocument>()
        rule.setContent {
            KitTheme {
                ProfileTermsScreen(state = termsState, onBack = {}, onReadTerms = { read.add(it) })
            }
        }
        rule.onNodeWithTag("profile-terms-card").assertIsDisplayed()
        rule.onNodeWithTag("profile-iibf-card").assertDoesNotExist()
        rule.onNodeWithTag("accept-terms-terms").assertDoesNotExist()
        rule.onNodeWithTag("read-terms-terms").performScrollTo().performClick()
        rule.onNodeWithTag("read-terms-referral_terms").performScrollTo().performClick()
        assertEquals(
            listOf(
                AppGetProfileTermsResponseDocumentsItemDocument.TERMS,
                AppGetProfileTermsResponseDocumentsItemDocument.REFERRAL_TERMS,
            ),
            read,
        )
    }

    @Test
    fun termsReaderShowsTextVersionAndAcceptWhenPending() {
        val accepted = mutableListOf<Pair<AppGetProfileTermsResponseDocumentsItemDocument, String>>()
        rule.setContent {
            KitTheme {
                ProfileTermsReadScreen(
                    document = AppGetProfileTermsResponseDocumentsItemDocument.TERMS,
                    state = termsState,
                    onBack = {},
                    onAcceptTerms = { doc, v -> accepted.add(doc to v) },
                )
            }
        }
        rule.onNodeWithText("Using the app").assertIsDisplayed()
        rule.onNodeWithTag("legal-version").assertIsDisplayed()
        rule.onNodeWithText("Version 2.0").assertIsDisplayed()
        rule.onNodeWithTag("accept-terms-terms").performClick()
        assertEquals(listOf(AppGetProfileTermsResponseDocumentsItemDocument.TERMS to "2.0"), accepted)
    }

    @Test
    fun termsReaderHidesAcceptWhenCurrentVersionAccepted() {
        rule.setContent {
            KitTheme {
                ProfileTermsReadScreen(
                    document = AppGetProfileTermsResponseDocumentsItemDocument.REFERRAL_TERMS,
                    state = termsState,
                    onBack = {},
                    onAcceptTerms = { _, _ -> },
                )
            }
        }
        rule.onNodeWithText("Referral programme").assertIsDisplayed()
        rule.onNodeWithTag("accept-terms-referral_terms").assertDoesNotExist()
    }

    @Test
    fun iibfScreenRendersCertificateStatus() {
        val state = ProfileUiState(
            iibf = AppGetIibfCertificateResponse(
                status = AppGetIibfCertificateResponseStatus.PENDING_REVIEW,
                contentType = null,
                size = null,
                uploadedAt = null,
                reviewReason = null,
            ),
        )
        rule.setContent {
            KitTheme { ProfileIibfScreen(state = state, onBack = {}, onRefresh = {}) }
        }
        rule.onNodeWithTag("profile-iibf-card").assertIsDisplayed()
        rule.onNodeWithText("Pending review").assertIsDisplayed()
    }

    @Test
    fun posterCarouselRendersBundledFallbackAndBanners() {
        val posters = listOf(
            PosterItem(id = "b1", title = "Promo Banner", body = "Zero fee today", link = "https://example.com/promo"),
        ) + bundledStarterPosters()

        rule.setContent {
            KitTheme {
                PosterCarousel(items = posters)
            }
        }

        rule.onNodeWithTag("poster-carousel").assertIsDisplayed()
        rule.onNodeWithTag("poster-card-b1").assertIsDisplayed()
        assertTrue(isSafeHttpsLink("https://example.com/promo"))
        assertFalse(isSafeHttpsLink("http://example.com/promo"))
        assertFalse(isSafeHttpsLink("javascript:alert(1)"))
    }

    @Test
    fun reportsScopeChipFormatsIstDateForDisplay() {
        val state = ReportsUiState(
            range = IstDateRange(from = "2026-12-18", to = "2026-12-18"),
        )
        rule.setContent {
            KitTheme {
                ReportsScreen(
                    state = state,
                    availableServices = listOf("recharge"),
                    agentCode = "10000001",
                    onBack = {},
                    onRefresh = {},
                    onLoadMore = {},
                    onRowClick = {},
                    onInvoiceClick = {},
                    onApplyFilters = { _, _, _, _ -> },
                    onClearFilters = {},
                    onDismissOutcome = {},
                )
            }
        }
        rule.onNodeWithText("All · 18 Dec 2026").assertIsDisplayed()
    }
}
