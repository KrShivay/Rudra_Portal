package com.application.rdagent.common.legal

import androidx.compose.material3.Text
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performScrollToNode
import dev.rd.kit.ui.theme.KitTheme
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

@RunWith(RobolectricTestRunner::class)
class LegalDocumentScreenTest {
    @get:Rule
    val rule = createComposeRule()

    @Test
    fun everyDocumentHasSections() {
        LegalDocument.entries.forEach { assertTrue(it.name, it.sections().isNotEmpty()) }
    }

    @Test
    fun privacyShowsAppDataAndLinksToGrievance() {
        var opened: LegalDocument? = null
        rule.setContent {
            KitTheme {
                LegalDocumentScreen(LegalDocument.PRIVACY, onBack = {}, onOpenDocument = { opened = it })
            }
        }
        rule.onNodeWithText("Privacy policy").assertIsDisplayed()
        rule.onNodeWithText("Information the app collects from your device").assertIsDisplayed()
        rule.onNodeWithTag("legal-list").performScrollToNode(hasTestTag("legal-open-grievance"))
        rule.onNodeWithTag("legal-open-grievance").performClick()
        assertEquals(LegalDocument.GRIEVANCE, opened)
    }

    @Test
    fun permissionsListsDeclaredPermissionsAndSettingsButton() {
        rule.setContent {
            KitTheme { LegalDocumentScreen(LegalDocument.PERMISSIONS, onBack = {}) }
        }
        rule.onNodeWithText("Location (precise and approximate)").assertIsDisplayed()
        rule.onNodeWithTag("legal-list").performScrollToNode(hasText("Fingerprint and face unlock"))
        rule.onNodeWithText("Fingerprint and face unlock").assertIsDisplayed()
        rule.onNodeWithTag("legal-list").performScrollToNode(hasTestTag("legal-open-app-settings"))
        rule.onNodeWithTag("legal-open-app-settings").assertIsDisplayed()
    }

    @Test
    fun footerAndVersionAreShown() {
        rule.setContent {
            KitTheme {
                LegalDocumentScreen(
                    LegalDocument.TERMS,
                    onBack = {},
                    version = "3.1",
                    footer = { Text("footer-slot") },
                )
            }
        }
        rule.onNodeWithText("Version 3.1").assertIsDisplayed()
        rule.onNodeWithText("footer-slot").assertIsDisplayed()
    }
}
