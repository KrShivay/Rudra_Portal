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
import dev.rd.kit.core.http.GeoFix
import dev.rd.kit.ui.theme.KitTheme
import java.time.LocalDate
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

@RunWith(RobolectricTestRunner::class)
class SalesDsrUiTest {
    @get:Rule
    val composeRule = createComposeRule()

    private val en = SalesStrings.forLang("en")
    private val hi = SalesStrings.forLang("hi")
    private val api = DefaultSalesDsrApi { FakeFieldTransport(geoProvider = { GeoFix(28.6, 77.2, 10, 1000L, "precise", mock = false) }) }
    private val day = LocalDate.parse("2026-12-29")
    private val me = "11111111-1111-4111-8111-111111111111"

    private suspend fun state(range: DsrRange, chosen: String?) = SalesDsrUiState(
        range = range,
        isReportLoading = false,
        report = api.report(emptyMap(), me, range),
        activities = chosen?.let { DsrActivitiesState(it, api.activities(emptyMap(), me, it, null).items) } ?: DsrActivitiesState(),
    )

    @Test
    fun aDayShowsCountsActivitiesAndNoMoneyReceived() = runTest {
        val state = state(DsrRange(day, day), day.toString())
        composeRule.setContent { KitTheme { SalesDsrScreen(state, false, en, object : SalesDsrActions {}) } }
        composeRule.onNodeWithTag("sales-dsr-team").assertDoesNotExist()
        composeRule.onNodeWithText(en.dsr.reportedPaymentNote).performScrollTo().assertIsDisplayed()
        composeRule.onNodeWithText("1 · ₹1,250.50").performScrollTo().assertIsDisplayed()
        composeRule.onNodeWithText(en.dsr.subjectHidden).performScrollTo().assertIsDisplayed()
        composeRule.onNodeWithText("Interested · 42 m from the shop").performScrollTo().assertIsDisplayed()
    }

    @Test
    fun aLongerRangeListsDaysAndOpensOne() = runTest {
        var opened = ""
        val state = state(DsrRange(day.minusDays(1), day), null)
        composeRule.setContent {
            KitTheme {
                SalesDsrScreen(state, true, en, object : SalesDsrActions {
                    override fun day(date: String) { opened = date }
                })
            }
        }
        composeRule.onNodeWithTag("sales-dsr-day-2026-12-28").performScrollTo().performClick()
        assertEquals("2026-12-28", opened)
        composeRule.onNodeWithTag("sales-dsr-activity").assertDoesNotExist()
    }

    @Test
    fun theHindiTeamListStaysUsableWithLargeText() = runTest {
        val range = DsrRange(day, day)
        val (team, _) = api.team(emptyMap(), range, null)
        var opened = ""
        val state = SalesDsrUiState(showTeam = true, preset = DsrPreset.CUSTOM, range = range, team = team, teamCursor = "x", rangeError = hi.dsr.rangeInvalid)
        composeRule.setContent {
            CompositionLocalProvider(LocalDensity provides Density(density = 2f, fontScale = 2f)) {
                KitTheme {
                    SalesDsrScreen(state, true, hi, object : SalesDsrActions {
                        override fun open(employeeId: String) { opened = employeeId }
                    })
                }
            }
        }
        listOf("mine", "team", "range-today", "range-custom", "show", "team-more").forEach {
            composeRule.onNodeWithTag("sales-dsr-$it").performScrollTo().assertIsDisplayed().assertHeightIsAtLeast(48.dp)
        }
        composeRule.onNodeWithTag("sales-dsr-range-error").performScrollTo().assertIsDisplayed()
        composeRule.onNodeWithTag("sales-dsr-person-${team.last().employeeId}").performScrollTo().performClick()
        assertEquals(team.last().employeeId, opened)
    }
}
