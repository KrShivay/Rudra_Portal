package dev.rd.onboarding.demo

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertTextEquals
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

/**
 * Verifies the in-app location disclosure screen appears before the system prompt when
 * location permission has not been granted, and denying returns [dev.rd.onboarding.OnboardingResult.LocationDenied].
 * Intended to be run with location permissions revoked (e.g. `pm revoke` before `am instrument`).
 */
@RunWith(AndroidJUnit4::class)
class LocationDisclosureDeviceTest {
    @get:Rule
    val compose = createAndroidComposeRule<DemoActivity>()

    @Test
    fun disclosureAppearsBeforeSystemPromptAndDenialReturnsLocationDenied() {
        compose.onNodeWithTag("demo-new-agent").performClick()
        compose.waitUntil(timeoutMillis = 10_000) {
            runCatching {
                compose.onNodeWithTag("step-GET_STARTED").assertIsDisplayed()
                true
            }.getOrDefault(false)
        }
        compose.onNodeWithTag("step-continue").performClick()
        compose.waitUntil(timeoutMillis = 10_000) {
            runCatching {
                compose.onNodeWithTag("location-disclosure-title").assertIsDisplayed()
                true
            }.getOrDefault(false)
        }
        compose.onNodeWithTag("location-disclosure-exit").performClick()
        compose.waitUntil(timeoutMillis = 10_000) {
            runCatching {
                compose.onNodeWithTag("demo-result")
                    .assertTextEquals(compose.activity.getString(R.string.demo_location_denied))
                true
            }.getOrDefault(false)
        }
    }
}
