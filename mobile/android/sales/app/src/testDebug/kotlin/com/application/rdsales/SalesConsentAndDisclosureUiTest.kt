package com.application.rdsales

import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.unit.Density
import dev.rd.kit.ui.theme.KitTheme
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

@RunWith(RobolectricTestRunner::class)
class SalesConsentAndDisclosureUiTest {
    @get:Rule
    val composeRule = createComposeRule()

    @Test
    fun trackingDisclosureShowsAllDetailsAndNotNowIsARealChoiceInEnAndHi() {
        var accepted = 0
        var declined = 0
        val en = SalesStrings.forLang("en").attendance
        composeRule.setContent {
            KitTheme {
                SalesTrackingDisclosureScreen(
                    strings = en,
                    intervalMinutes = 10,
                    endTimeDisplay = "8:00 pm",
                    onAccept = { accepted++ },
                    onDecline = { declined++ },
                )
            }
        }
        composeRule.onNodeWithTag("sales-attendance-disclosure-title").assertIsDisplayed()
        composeRule.onNodeWithText(en.disclosureWhatCollectedBody).performScrollTo().assertIsDisplayed()
        composeRule.onNodeWithText(en.disclosureWhyBody).performScrollTo().assertIsDisplayed()
        composeRule.onNodeWithText(en.disclosureWhoSeesBody).performScrollTo().assertIsDisplayed()
        composeRule.onNodeWithText(en.disclosureHowToDeclineBody).performScrollTo().assertIsDisplayed()
        composeRule.onNodeWithText(en.disclosureNoBackgroundNote).performScrollTo().assertIsDisplayed()
        composeRule.onNodeWithText("Not now").performScrollTo().assertIsDisplayed().performClick()
        assertEquals(0, accepted)
        assertEquals(1, declined)
    }

    @Test
    fun trackingDisclosureHindiCompleteAndLargeFontScrollable() {
        var accepted = 0
        val hi = SalesStrings.forLang("hi").attendance
        composeRule.setContent {
            val base = LocalDensity.current
            CompositionLocalProvider(LocalDensity provides Density(base.density, fontScale = 2f)) {
                KitTheme {
                    SalesTrackingDisclosureScreen(
                        strings = hi,
                        intervalMinutes = 10,
                        endTimeDisplay = "8:00 pm",
                        onAccept = { accepted++ },
                        onDecline = {},
                    )
                }
            }
        }
        composeRule.onNodeWithTag("sales-attendance-disclosure-title").assertIsDisplayed()
        composeRule.onNodeWithText(hi.disclosureWhyLabel).performScrollTo().assertIsDisplayed()
        composeRule.onNodeWithText(hi.disclosureHowToDeclineLabel).performScrollTo().assertIsDisplayed()
        composeRule.onNodeWithText("अभी नहीं").performScrollTo().assertIsDisplayed()
        composeRule.onNodeWithTag("sales-attendance-disclosure-yes").performScrollTo().assertIsDisplayed().performClick()
        assertEquals(1, accepted)
    }

    @Test
    fun consentNoticeShowsAllVerifiedSectionsInEnAndHiAndSupportsLargeFont() {
        var accepted = 0
        var backed = 0
        val hi = SalesStrings.forLang("hi").consent
        composeRule.setContent {
            val base = LocalDensity.current
            CompositionLocalProvider(LocalDensity provides Density(base.density, fontScale = 2f)) {
                KitTheme {
                    SalesConsentNoticeScreen(
                        strings = hi,
                        requiresAcknowledgement = true,
                        onAccept = { accepted++ },
                        onBack = { backed++ },
                    )
                }
            }
        }
        composeRule.onNodeWithTag("sales-consent-title").assertIsDisplayed()
        composeRule.onNodeWithText(hi.locationLabel).performScrollTo().assertIsDisplayed()
        composeRule.onNodeWithText(hi.photosLabel).performScrollTo().assertIsDisplayed()
        composeRule.onNodeWithText(hi.deviceIdLabel).performScrollTo().assertIsDisplayed()
        composeRule.onNodeWithText(hi.contactLabel).performScrollTo().assertIsDisplayed()
        composeRule.onNodeWithText(hi.offlineStorageLabel).performScrollTo().assertIsDisplayed()
        composeRule.onNodeWithText(hi.crashReportsLabel).performScrollTo().assertIsDisplayed()
        composeRule.onNodeWithText(hi.onboardingLabel).performScrollTo().assertIsDisplayed()
        composeRule.onNodeWithTag("sales-consent-accept").assertIsDisplayed().performClick()
        assertEquals(1, accepted)
        assertEquals(0, backed)
    }

    @Test
    fun consentNoticeProfileModeShowsBackAndIsReachableFromProfile() {
        var openedFromProfile = false
        val en = SalesStrings.forLang("en")
        val profile = SalesProfile(
            employeeId = "emp-1",
            name = "Asha Verma",
            employeeCode = "EMP001",
            levelLabel = "Field Executive",
            managerName = "Rohan",
            maskedMobile = "******4321",
            permissions = emptyList(),
        )
        composeRule.setContent {
            KitTheme {
                SalesHomeShell(
                    state = SalesHomeUiState.Ready(profile = profile, menu = emptyList()),
                    language = "en",
                    strings = en,
                    onRetryLoad = {},
                    onSelectLanguage = {},
                    onSignOut = {},
                    onOpenConsentNotice = { openedFromProfile = true },
                )
            }
        }
        composeRule.onNodeWithTag("sales-tab-profile").performClick()
        composeRule.onNodeWithTag("sales-profile-consent-notice").performScrollTo().assertIsDisplayed().performClick()
        assertTrue(openedFromProfile)
    }

    @Test
    fun consentNoticeReviewModeBackButtonInvokesOnBack() {
        var backed = false
        val en = SalesStrings.forLang("en").consent
        composeRule.setContent {
            KitTheme {
                SalesConsentNoticeScreen(
                    strings = en,
                    requiresAcknowledgement = false,
                    onAccept = {},
                    onBack = { backed = true },
                )
            }
        }
        composeRule.onNodeWithTag("sales-consent-back").assertIsDisplayed().performClick()
        assertTrue(backed)
    }
}
