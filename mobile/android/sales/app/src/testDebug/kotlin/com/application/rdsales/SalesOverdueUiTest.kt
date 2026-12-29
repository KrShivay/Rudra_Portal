package com.application.rdsales

import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.test.assertHeightIsAtLeast
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertTextContains
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import com.application.rdsales.api.generated.FieldOverdueDetailResponse
import com.application.rdsales.api.generated.FieldOverdueHistoryResponse
import com.application.rdsales.api.generated.FieldOverdueOptionsResponse
import dev.rd.kit.core.http.GeoFix
import dev.rd.kit.ui.theme.KitTheme
import dev.rd.session.SessionJson
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

@RunWith(RobolectricTestRunner::class)
class SalesOverdueUiTest {
    @get:Rule
    val composeRule = createComposeRule()

    private val en = SalesStrings.forLang("en")
    private val hi = SalesStrings.forLang("hi")
    private val id = FakeFieldTransport.DEBUG_OVERDUE_ID
    private val server = FakeFieldTransport(geoProvider = { GeoFix(28.6, 77.2, 10, 1000L, "precise", mock = false) })

    private suspend fun detail(): FieldOverdueDetailResponse =
        SessionJson.decodeFromString(server.get("/field/overdue/v1/$id", true).body.decodeToString())

    private fun showDetail(state: SalesOverdueUiState, canRecord: Boolean, actions: SalesOverdueActions = object : SalesOverdueActions {}) =
        composeRule.setContent {
            KitTheme { SalesOverdueDetailScreen(state, canRecord, en, overdueRecordStrings("en", en.visits), actions) }
        }

    @Test
    fun detailOffersContactOnlyWithTheFullMobile() = runTest {
        var dialled = ""
        showDetail(
            SalesOverdueUiState(mode = SalesOverdueScreenMode.DETAIL, activeId = id, detail = detail()), canRecord = true,
            actions = object : SalesOverdueActions {
                override fun dial(mobile: String) { dialled = mobile }
            },
        )
        composeRule.onNodeWithText("₹12,500.50").assertIsDisplayed()
        composeRule.onNodeWithTag("sales-overdue-dial").performScrollTo().performClick()
        assertEquals("9876505566", dialled)
        composeRule.onNodeWithTag("sales-overdue-record-call").performScrollTo().assertHeightIsAtLeast(48.dp)
        composeRule.onNodeWithTag("sales-overdue-record-visit").assertIsDisplayed()
    }

    @Test
    fun aDelistedLoanIsReadOnlyAndMasked() = runTest {
        val gone = detail().copy(listed = false, canRecordVisit = false, customerMobile = null)
        showDetail(SalesOverdueUiState(activeId = id, detail = gone), canRecord = false)
        composeRule.onNodeWithText(en.overdue.delistedBanner).assertIsDisplayed()
        composeRule.onNodeWithTag("sales-overdue-dial").assertDoesNotExist()
        composeRule.onNodeWithTag("sales-overdue-record-call").assertDoesNotExist()
        composeRule.onNodeWithText("******5566").performScrollTo().assertIsDisplayed()
    }

    @Test
    fun historyCallsAPaymentTheCustomersWord() = runTest {
        server.postJson(
            "/field/overdue/v1/$id/visit",
            """{"ownerId":"o","outcome":"paid","paymentMade":true,"paymentAmountPaise":125050,"paymentProofFileId":"p","shopPhotoFileId":"s"}""",
            idempotencyKey = "k",
        )
        val history = SessionJson.decodeFromString<FieldOverdueHistoryResponse>(server.get("/field/overdue/v1/$id/history?limit=20", true).body.decodeToString())
        showDetail(
            SalesOverdueUiState(activeId = id, detail = detail(), history = OverdueHistoryState(items = history.items, figures = history.figureHistory)),
            canRecord = true,
        )
        composeRule.onNodeWithText(en.overdue.customerSaysPaid("₹1,250.50")).performScrollTo().assertIsDisplayed()
        composeRule.onNodeWithTag("sales-overdue-photo-proof-${history.items.single().id}").performScrollTo().assertIsDisplayed()
        composeRule.onNodeWithTag("sales-overdue-figures").performScrollTo().assertIsDisplayed()
    }

    @Test
    fun theHindiVisitFormStaysUsableWithLargeText() = runTest {
        val options = SessionJson.decodeFromString<FieldOverdueOptionsResponse>(server.get("/field/overdue/v1/options", true).body.decodeToString())
        val form = OverdueFormState(
            draft = VisitFormDraft(subjectType = VisitFormDraft.SUBJECT_OVERDUE, subjectId = id, subjectLabel = "सीमा", paymentMade = true),
            options = options,
            fieldErrors = mapOf("paymentAmountPaise" to hi.overdue.amountInvalid),
        )
        composeRule.setContent {
            CompositionLocalProvider(LocalDensity provides Density(density = 2f, fontScale = 2f)) {
                KitTheme { SalesOverdueRecordScreen(form, hi, overdueRecordStrings("hi", hi.visits), object : SalesOverdueActions {}) }
            }
        }
        listOf("take-photo", "paid-yes", "paid-no", "take-proof", "submit").forEach {
            composeRule.onNodeWithTag("sales-overdue-$it").performScrollTo().assertIsDisplayed().assertHeightIsAtLeast(48.dp)
        }
        composeRule.onNodeWithTag("sales-overdue-err-paymentAmountPaise").performScrollTo().assertTextContains(hi.overdue.amountInvalid)
        composeRule.onNodeWithText(hi.overdue.changesHeading).performScrollTo().assertIsDisplayed()
    }

    @Test
    fun theDebugServerAnswersLeadAndJoinerDetailInTheCurrentShape() = runTest {
        val joiner = server.get("/field/joiners/v1/${FakeFieldTransport.DEBUG_ACTIVE_JOINER_ID}", true).body.decodeToString()
        SessionJson.decodeFromString<com.application.rdsales.api.generated.FieldJoinersDetailResponse>(joiner)
        val lead = server.get("/field/leads/v1/${FakeFieldTransport.DEBUG_REJECTED_LEAD_ID}", true).body.decodeToString()
        SessionJson.decodeFromString<com.application.rdsales.api.generated.FieldLeadsDetailResponse>(lead)
    }
}
