package com.application.rdagent.cms

import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsNode
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import com.application.rdagent.common.WalletBalance
import com.application.rdagent.common.api.generated.AppFetchCmsReferenceResponse
import com.application.rdagent.common.api.generated.AppListCmsBillersResponseItemsItem
import com.application.rdagent.common.api.generated.AppListCmsBillersResponseItemsItemFieldsItem
import com.application.rdagent.common.api.generated.AppListCmsBillersResponseItemsItemFieldsItemFormat
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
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

    @Test
    fun allClickableNodesHaveTestTags() {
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
        rule.setContent {
            KitTheme {
                CmsHomeScreen(
                    state = CmsUiState(billers = listOf(biller), selectedBiller = biller),
                    wallet = WalletBalance(1_460_050L, 0L),
                    agentCode = "10000001",
                    onBack = {},
                    onRetryBillers = {},
                    onSelectBiller = {},
                    onFieldChange = { _, _ -> },
                    onFetchReference = {},
                    onOpenReports = {},
                    onResumePending = {},
                    onDismissPendingBanner = {},
                    onDismissOutcome = {},
                )
            }
        }
        val untagged = rule.onAllNodes(hasClickAction()).fetchSemanticsNodes().filter { node ->
            SemanticsProperties.TestTag !in node.config &&
                !((SemanticsActions.SetText in node.config || SemanticsProperties.EditableText in node.config) && hasTaggedAncestor(node))
        }
        assertTrue(
            "Untagged clickable nodes: ${untagged.map { it.config.getOrNull(SemanticsProperties.Text) ?: it.config.getOrNull(SemanticsProperties.ContentDescription) }}",
            untagged.isEmpty(),
        )
    }

    @Test
    fun cashPickupAllClickableNodesHaveTestTags() {
        val employee = com.application.rdagent.common.api.generated.AppLookupCmsEmployeeResponse(
            code = "1234567",
            name = "Ravi Kumar",
            branch = "Indiranagar",
            hub = "Bengaluru",
            state = "Karnataka",
            maskedMobile = "******4321",
        )
        rule.setContent {
            KitTheme {
                CmsHomeScreen(
                    state = CmsUiState(
                        activeTab = CmsTab.CASH_PICKUP,
                        pickupCode = "1234567",
                        pickupEmployee = employee,
                        pickupAmount = "500",
                    ),
                    wallet = WalletBalance(1_460_050L, 0L),
                    agentCode = "10000001",
                    onBack = {},
                    onRetryBillers = {},
                    onSelectBiller = {},
                    onFieldChange = { _, _ -> },
                    onFetchReference = {},
                    onOpenReports = {},
                    onResumePending = {},
                    onDismissPendingBanner = {},
                    onDismissOutcome = {},
                )
            }
        }
        val untagged = rule.onAllNodes(hasClickAction()).fetchSemanticsNodes().filter { node ->
            SemanticsProperties.TestTag !in node.config &&
                !((SemanticsActions.SetText in node.config || SemanticsProperties.EditableText in node.config) && hasTaggedAncestor(node))
        }
        assertTrue(
            "Untagged clickable nodes in Cash pickup: ${untagged.map { it.config.getOrNull(SemanticsProperties.Text) ?: it.config.getOrNull(SemanticsProperties.ContentDescription) }}",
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
    fun amountScreenMasksWalletBalanceUntilRevealed() {
        val ref = AppFetchCmsReferenceResponse(
            billerId = "b1",
            billerName = "Demo Biller",
            reference = "REF-12345",
            fetchRef = "00000000-0000-0000-0000-000000000001",
            customerName = "Ravi Kumar",
            dueDate = "2026-12-31",
            amountRule = buildJsonObject {
                put("kind", "fixed")
                put("amount", 50_000L)
            },
            expiresAt = "2099-01-01T00:00:00Z",
        )
        rule.setContent {
            KitTheme {
                CmsAmountScreen(
                    state = CmsUiState(
                        reference = ref,
                        amountRule = CmsAmountRule.Fixed(50_000L),
                    ),
                    wallet = WalletBalance(1_460_050L, 0L),
                    agentCode = "10000001",
                    onBack = {},
                    onAmountChange = {},
                    onContinue = {},
                    onDismissOutcome = {},
                )
            }
        }

        // Transaction amount stays readable; wallet balance stays hidden until revealed.
        rule.onNodeWithText("₹500.00").performScrollTo().assertIsDisplayed()
        rule.onNodeWithText("₹14,600.50").assertDoesNotExist()
        rule.onNodeWithTag("masked-balance-toggle").performScrollTo().performClick()
        rule.onNodeWithText("₹14,600.50").assertIsDisplayed()
    }
}
