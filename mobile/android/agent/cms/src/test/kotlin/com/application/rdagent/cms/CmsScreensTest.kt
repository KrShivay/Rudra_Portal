package com.application.rdagent.cms

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import com.application.rdagent.common.WalletBalance
import com.application.rdagent.common.api.generated.AppListCmsBillersResponseItemsItem
import com.application.rdagent.common.api.generated.AppListCmsBillersResponseItemsItemFieldsItem
import com.application.rdagent.common.api.generated.AppListCmsBillersResponseItemsItemFieldsItemFormat
import dev.rd.kit.ui.theme.KitTheme
import java.util.Locale
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

@RunWith(RobolectricTestRunner::class)
class CmsScreensTest {

    @get:Rule
    val rule = createComposeRule()

    @Test
    fun homeFormDisplaysBalanceBillerFieldsAndTriggersFetch() {
        var fetchClicked = false
        val biller = AppListCmsBillersResponseItemsItem(
            id = "bajaj_finserv",
            name = "Bajaj Finserv EMI",
            fields = listOf(
                AppListCmsBillersResponseItemsItemFieldsItem(
                    id = "loan_account",
                    label = "Loan account number",
                    format = AppListCmsBillersResponseItemsItemFieldsItemFormat.DIGITS,
                    required = true,
                    minLength = 8,
                    maxLength = 16,
                ),
            ),
        )
        val state = CmsUiState(
            billers = listOf(biller),
            selectedBiller = biller,
            fieldValues = mapOf("loan_account" to "400012345678"),
        )

        rule.setContent {
            KitTheme {
                CmsHomeScreen(
                    state = state,
                    wallet = WalletBalance(1_460_050L, 0L),
                    agentCode = "10000001",
                    onBack = {},
                    onRetryBillers = {},
                    onSelectBiller = {},
                    onFieldChange = { _, _ -> },
                    onFetchReference = { fetchClicked = true },
                    onOpenReports = {},
                    onResumePending = {},
                    onDismissPendingBanner = {},
                    onDismissOutcome = {},
                )
            }
        }

        rule.onNodeWithText("₹ ••••").assertIsDisplayed()
        rule.onNodeWithTag("cms-biller-select").assertIsDisplayed()
        rule.onNodeWithTag("cms-field-loan_account").assertIsDisplayed()
        rule.onNodeWithTag("cms-fetch-button").assertIsDisplayed().performClick()
        assertTrue(fetchClicked)
    }

    @Test
    fun hindiCatalogueUsesApprovedTermsAndNeutralReceiptTitle() {
        val hi = CmsStrings.forLocale(Locale("hi"))
        assertEquals("नकद कलेक्शन", hi.title)
        assertTrue(hi.amountScreenTitle.contains("कलेक्शन"))
        assertEquals("बिलर", hi.billerLabel)

        val en = CmsStrings.forLocale(Locale.ENGLISH)
        assertEquals("Cash collection", en.title)
    }
}
