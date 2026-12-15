package com.application.rdagent.common.ui

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.getUnclippedBoundsInRoot
import androidx.compose.ui.test.hasScrollToNodeAction
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import dev.rd.kit.ui.components.KitButton
import dev.rd.kit.ui.theme.KitTheme
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class ReportListTest {

    @get:Rule
    val rule = createComposeRule()

    private val sampleRow = ReportRow(
        id = "r1",
        title = "Airtel Recharge",
        subtitle = "9876543210",
        amountPaise = 29900L,
        status = ReceiptStatus.SUCCESS,
        occurredAtMillis = 1765432200000L,
        reference = "REF-1001",
    )

    @Test
    fun transitionsThroughSkeletonRowsEmptyErrorRetryAndLoadMore() {
        var rows by mutableStateOf<List<ReportRow>>(emptyList())
        var loading by mutableStateOf(true)
        var error by mutableStateOf<String?>(null)
        var endReached by mutableStateOf(false)
        var retried = false
        var loadedMore = false
        var clickedId: String? = null

        rule.setContent {
            KitTheme {
                ReportList(
                    rows = rows,
                    loading = loading,
                    error = error,
                    endReached = endReached,
                    onRetry = { retried = true },
                    onLoadMore = { loadedMore = true },
                    onRowClick = { clickedId = it.id },
                    onInvoice = {},
                )
            }
        }

        // Initial skeleton
        rule.onNodeWithTag("report-skeleton").assertIsDisplayed()

        // Loaded rows with load more
        rule.runOnIdle {
            loading = false
            rows = listOf(sampleRow)
        }
        rule.onNodeWithTag("report-list").assertIsDisplayed()
        rule.onNodeWithText("Airtel Recharge").assertIsDisplayed()
        rule.onNodeWithTag("report-row-r1").performClick()
        assertEquals("r1", clickedId)
        rule.onNode(hasScrollToNodeAction()).performScrollToNode(hasTestTag("report-load-more"))
        rule.onNodeWithTag("report-load-more").performClick()
        assertTrue(loadedMore)

        // Empty state
        rule.runOnIdle {
            rows = emptyList()
            endReached = true
        }
        rule.onNodeWithTag("report-empty").assertIsDisplayed()

        // Error + retry state
        rule.runOnIdle {
            error = "Network unavailable"
        }
        rule.onNodeWithTag("report-error").assertIsDisplayed()
        rule.onNodeWithText("Network unavailable").assertIsDisplayed()
        rule.onNodeWithText(AgentStrings.reportRetry).performClick()
        assertTrue(retried)
    }

    @Test
    fun sameFilterRefreshRetainsRowsAndChangedFiltersUseTheEmptyAction() {
        var rows by mutableStateOf(listOf(sampleRow))
        var filter by mutableStateOf("all")
        var refreshing by mutableStateOf(false)
        var cleared = false
        rule.setContent {
            KitTheme {
                ReportList(
                    rows = rows, loading = false, error = null, endReached = true,
                    onRetry = {}, onLoadMore = {}, onRowClick = {},
                    filterKey = filter,
                    refreshing = refreshing,
                    emptyDescription = "Try another filter.",
                    emptyAction = { KitButton(label = "Clear filters", onClick = { cleared = true }) },
                )
            }
        }

        val timeY = rule.onNodeWithTag("report-time", useUnmergedTree = true).getUnclippedBoundsInRoot().top
        val counterpartyY = rule.onNodeWithTag("report-counterparty", useUnmergedTree = true)
            .getUnclippedBoundsInRoot().top
        assertTrue(timeY < counterpartyY)

        rule.runOnIdle {
            refreshing = true
            rows = emptyList()
        }
        rule.onNodeWithTag("report-refresh").assertIsDisplayed()
        rule.onNodeWithTag("report-row-r1").assertIsDisplayed()
        rule.runOnIdle { filter = "failed" }
        rule.onNodeWithTag("report-row-r1").assertDoesNotExist()
        rule.runOnIdle { refreshing = false }
        rule.onNodeWithText("Try another filter.").assertIsDisplayed()
        rule.onNodeWithText("Clear filters").performClick()
        assertTrue(cleared)
    }
}
