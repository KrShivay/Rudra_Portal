package com.application.rdsales

import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.test.assertHeightIsAtLeast
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import com.application.rdsales.api.generated.FieldReportsDetailResponse
import com.application.rdsales.api.generated.FieldReportsDetailResponseDate
import com.application.rdsales.api.generated.FieldReportsDetailResponseDateMode
import com.application.rdsales.api.generated.FieldReportsDetailResponseFiltersItem
import com.application.rdsales.api.generated.FieldReportsDetailResponseFiltersItemKind
import com.application.rdsales.api.generated.FieldReportsDetailResponseFiltersItemOptionsItem
import com.application.rdsales.api.generated.FieldReportsDetailResponseFiltersItemValueType
import com.application.rdsales.api.generated.FieldReportsDetailResponseLevelsItem
import com.application.rdsales.api.generated.FieldReportsDetailResponseLevelsItemColumnsItem
import com.application.rdsales.api.generated.FieldReportsDetailResponseLevelsItemColumnsItemType
import com.application.rdsales.api.generated.FieldReportsDetailResponseOutput
import com.application.rdsales.api.generated.FieldReportsExportListResponseItemsItem
import com.application.rdsales.api.generated.FieldReportsExportListResponseItemsItemFailure
import com.application.rdsales.api.generated.FieldReportsExportListResponseItemsItemStatus
import com.application.rdsales.api.generated.FieldReportsListResponseItemsItem
import com.application.rdsales.api.generated.FieldReportsRunResponseItemsItem
import dev.rd.kit.ui.theme.KitTheme
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

@RunWith(RobolectricTestRunner::class)
class SalesReportsUiTest {
    @get:Rule
    val composeRule = createComposeRule()

    private val en = SalesStrings.forLang("en")
    private val hi = SalesStrings.forLang("hi")

    @Test
    fun groupedReportListOpensReportAndRespectsTouchTargets() {
        var openedId = ""
        val state = SalesReportsUiState(
            reports = listOf(
                FieldReportsListResponseItemsItem("r1", "v1", "Collection Summary", "Collections"),
                FieldReportsListResponseItemsItem("r2", "v1", "Lead Funnel", "Leads"),
            ),
        )
        composeRule.setContent {
            KitTheme {
                SalesReportsListScreen(
                    state = state,
                    strings = en,
                    actions = object : SalesReportsActions {
                        override fun openReport(id: String) { openedId = id }
                    },
                )
            }
        }
        composeRule.onNodeWithText("Collections").assertIsDisplayed()
        composeRule.onNodeWithText("Leads").assertIsDisplayed()
        composeRule.onNodeWithTag("sales-reports-item-r1").assertHeightIsAtLeast(48.dp).performClick()
        assertEquals("r1", openedId)
    }

    @Test
    fun reportDetailShowsCardsBreadcrumbsCappedLoadMoreAndFileButtons() {
        var clickedRow = -1
        var loadedMore = false
        var downloaded = false
        var prepared = false
        val def = FieldReportsDetailResponse(
            id = "r1",
            versionId = "v1",
            name = "Collection Summary",
            group = "Collections",
            levels = listOf(
                FieldReportsDetailResponseLevelsItem(
                    listOf(
                        FieldReportsDetailResponseLevelsItemColumnsItem("Employee", FieldReportsDetailResponseLevelsItemColumnsItemType.TEXT),
                        FieldReportsDetailResponseLevelsItemColumnsItem("Amount", FieldReportsDetailResponseLevelsItemColumnsItemType.MONEY),
                        FieldReportsDetailResponseLevelsItemColumnsItem("Date", FieldReportsDetailResponseLevelsItemColumnsItemType.DATE),
                    ),
                ),
                FieldReportsDetailResponseLevelsItem(
                    listOf(
                        FieldReportsDetailResponseLevelsItemColumnsItem("Shop", FieldReportsDetailResponseLevelsItemColumnsItemType.TEXT),
                    ),
                ),
            ),
            filters = listOf(
                FieldReportsDetailResponseFiltersItem(
                    key = "status",
                    label = "Status",
                    kind = FieldReportsDetailResponseFiltersItemKind.SELECT,
                    valueType = FieldReportsDetailResponseFiltersItemValueType.TEXT,
                    required = false,
                    options = listOf(FieldReportsDetailResponseFiltersItemOptionsItem("paid", "Paid")),
                ),
            ),
            date = FieldReportsDetailResponseDate("Period", FieldReportsDetailResponseDateMode.RANGE, true, 31, null),
            output = FieldReportsDetailResponseOutput(table = true, download = true, background = true),
        )
        val opened = OpenedReportState(
            reportId = "r1",
            reportName = "Collection Summary",
            definition = def,
            isDefinitionLoading = false,
            path = emptyList(),
            breadcrumbs = listOf("North Zone"),
            rows = listOf(FieldReportsRunResponseItemsItem(listOf("Asha Verma", "125050", null), "[\"emp-1\"]")),
            nextCursor = 20L,
            capped = true,
            hasRunOnce = true,
            fieldErrors = mapOf("date" to "Server date error"),
        )
        composeRule.setContent {
            KitTheme {
                SalesReportDetailScreen(
                    state = opened,
                    strings = en,
                    actions = object : SalesReportsActions {
                        override fun openRow(index: Int) { clickedRow = index }
                        override fun loadMore() { loadedMore = true }
                        override fun downloadReport() { downloaded = true }
                        override fun prepareExport() { prepared = true }
                    },
                )
            }
        }
        composeRule.onNodeWithTag("sales-reports-breadcrumbs").performScrollTo().assertIsDisplayed()
        composeRule.onNodeWithTag("sales-reports-capped").performScrollTo().assertIsDisplayed()
        composeRule.onNodeWithTag("sales-reports-date-err").performScrollTo().assertIsDisplayed()
        composeRule.onNodeWithText("₹1,250.50").performScrollTo().assertIsDisplayed()
        composeRule.onNodeWithText("—").performScrollTo().assertIsDisplayed()
        composeRule.onNodeWithTag("sales-reports-download").performScrollTo().assertHeightIsAtLeast(48.dp).performClick()
        assertEquals(true, downloaded)
        composeRule.onNodeWithTag("sales-reports-prepare").performScrollTo().assertHeightIsAtLeast(48.dp).performClick()
        assertEquals(true, prepared)

        composeRule.onNodeWithTag("sales-reports-row-0").performScrollTo().assertHeightIsAtLeast(48.dp).performClick()
        assertEquals(0, clickedRow)

        composeRule.onNodeWithTag("sales-reports-load-more").performScrollTo().assertHeightIsAtLeast(48.dp).performClick()
        assertEquals(true, loadedMore)
    }

    @Test
    fun hindiReportsStayUsableWithLargeFontScale() {
        val state = SalesReportsUiState(
            reports = listOf(
                FieldReportsListResponseItemsItem("r1", "v1", "कलेक्शन रिपोर्ट", "कलेक्शन"),
            ),
        )
        composeRule.setContent {
            CompositionLocalProvider(LocalDensity provides Density(density = 2f, fontScale = 2f)) {
                KitTheme {
                    SalesReportsListScreen(state = state, strings = hi, actions = object : SalesReportsActions {})
                }
            }
        }
        composeRule.onNodeWithText(hi.reports.menuTitle).assertIsDisplayed()
        composeRule.onNodeWithTag("sales-reports-refresh").assertHeightIsAtLeast(48.dp)
        composeRule.onNodeWithTag("sales-reports-item-r1").performScrollTo().assertIsDisplayed().assertHeightIsAtLeast(48.dp)
        composeRule.onNodeWithText(hi.reports.myFilesHeading).performScrollTo().assertIsDisplayed()
    }

    @Test
    fun outputFlagsAndFileOnlyReportRenderExpectedControls() {
        val fileOnlyDef = FieldReportsDetailResponse(
            id = "r1",
            versionId = "v1",
            name = "File Only",
            group = "Collections",
            levels = emptyList(),
            filters = emptyList(),
            date = FieldReportsDetailResponseDate("Period", FieldReportsDetailResponseDateMode.MONTH, true, 31, null),
            output = FieldReportsDetailResponseOutput(table = false, download = true, background = false),
        )
        val opened = OpenedReportState(
            reportId = "r1",
            reportName = "File Only",
            definition = fileOnlyDef,
            isDefinitionLoading = false,
            fileError = en.reports.downloadTooLongNoBackground,
            offerBackgroundOnTooLong = false,
        )
        composeRule.setContent {
            KitTheme {
                SalesReportDetailScreen(state = opened, strings = en, actions = object : SalesReportsActions {})
            }
        }
        composeRule.onNodeWithTag("sales-reports-date-month").performScrollTo().assertIsDisplayed()
        composeRule.onNodeWithTag("sales-reports-run").assertDoesNotExist()
        composeRule.onNodeWithTag("sales-reports-download").performScrollTo().assertIsDisplayed()
        composeRule.onNodeWithTag("sales-reports-prepare").assertDoesNotExist()
        composeRule.onNodeWithTag("sales-reports-no-table").performScrollTo().assertIsDisplayed()
        composeRule.onNodeWithTag("sales-reports-file-error").performScrollTo().assertIsDisplayed()
    }

    @Test
    fun myFilesShowsCappedExpiredFailedReasonsAndSavedOpenAction() {
        var openedUri = ""
        var downloadedId = ""
        val state = SalesReportsUiState(
            reports = listOf(FieldReportsListResponseItemsItem("r1", "v1", "Collection Summary", "Collections")),
            savedFileUri = "content://docs/42",
            exports = listOf(
                FieldReportsExportListResponseItemsItem(
                    id = "e-ready",
                    reportId = "r1",
                    name = "Collection Summary",
                    status = FieldReportsExportListResponseItemsItemStatus.READY,
                    failure = null,
                    rowCount = 50_000L,
                    capped = true,
                    createdAt = "2026-12-29T06:00:00Z",
                    expiresAt = "2026-12-30T06:00:00Z",
                ),
                FieldReportsExportListResponseItemsItem(
                    id = "e-expired",
                    reportId = "r1",
                    name = "Old Summary",
                    status = FieldReportsExportListResponseItemsItemStatus.EXPIRED,
                    failure = null,
                    rowCount = 120L,
                    capped = false,
                    createdAt = "2026-12-27T06:00:00Z",
                    expiresAt = "2026-12-28T06:00:00Z",
                ),
                FieldReportsExportListResponseItemsItem(
                    id = "e-fail-large",
                    reportId = "r1",
                    name = "Huge Report",
                    status = FieldReportsExportListResponseItemsItemStatus.FAILED,
                    failure = FieldReportsExportListResponseItemsItemFailure.TOO_LARGE,
                    rowCount = null,
                    capped = false,
                    createdAt = "2026-12-29T06:00:00Z",
                    expiresAt = null,
                ),
                FieldReportsExportListResponseItemsItem(
                    id = "e-fail-denied",
                    reportId = "r1",
                    name = "Restricted Report",
                    status = FieldReportsExportListResponseItemsItemStatus.FAILED,
                    failure = FieldReportsExportListResponseItemsItemFailure.NOT_ALLOWED,
                    rowCount = null,
                    capped = false,
                    createdAt = "2026-12-29T06:00:00Z",
                    expiresAt = null,
                ),
            ),
        )
        composeRule.setContent {
            KitTheme {
                SalesReportsListScreen(
                    state = state,
                    strings = en,
                    actions = object : SalesReportsActions {
                        override fun downloadExport(exportId: String) { downloadedId = exportId }
                        override fun openSavedFile(uri: String) { openedUri = uri }
                    },
                )
            }
        }
        composeRule.onNodeWithTag("sales-reports-saved-banner").assertIsDisplayed()
        composeRule.onNodeWithText(en.reports.openFileButton).performClick()
        assertEquals("content://docs/42", openedUri)

        composeRule.onNodeWithText(en.reports.rowsCapped(50_000L)).performScrollTo().assertIsDisplayed()
        composeRule.onNodeWithTag("sales-reports-export-download-e-ready").performScrollTo().assertHeightIsAtLeast(48.dp).performClick()
        assertEquals("e-ready", downloadedId)

        composeRule.onNodeWithTag("sales-reports-export-download-e-expired").assertDoesNotExist()
        composeRule.onNodeWithTag("sales-reports-export-failure-e-fail-large").performScrollTo().assertIsDisplayed()
        composeRule.onNodeWithText(en.reports.failureTooLarge).assertIsDisplayed()
        composeRule.onNodeWithTag("sales-reports-export-failure-e-fail-denied").performScrollTo().assertIsDisplayed()
        composeRule.onNodeWithText(en.reports.failureNotAllowed).assertIsDisplayed()
    }
}
