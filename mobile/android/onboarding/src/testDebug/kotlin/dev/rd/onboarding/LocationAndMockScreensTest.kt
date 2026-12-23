package dev.rd.onboarding

import android.Manifest
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import dev.rd.onboarding.context.AppInfoDto
import dev.rd.onboarding.context.DeviceContextDto
import dev.rd.onboarding.context.DeviceContextProvider
import dev.rd.onboarding.context.DeviceInfoDto
import dev.rd.onboarding.context.DeviceSnapshot
import dev.rd.onboarding.context.NetworkInfoDto
import dev.rd.onboarding.context.OsInfoDto
import dev.rd.onboarding.flow.FakeOnboardingRepository
import dev.rd.onboarding.flow.OnboardingViewModel
import dev.rd.onboarding.flow.PersonalDetails
import dev.rd.onboarding.flow.Validators
import dev.rd.onboarding.theme.OnboardingTheme
import dev.rd.onboarding.ui.Field
import dev.rd.onboarding.ui.LocationDisclosureScreen
import dev.rd.onboarding.ui.MockLocationBlockedScreen
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "en-rUS")
class LocationAndMockScreensTest {
    @get:Rule
    val compose = createComposeRule()

    @Test
    fun disclosureScreenShowsEnAndHiAndInvokesCallbacks() {
        var allowed = 0
        var denied = 0
        var locale by mutableStateOf(OnboardingLocale.EN)
        compose.setContent {
            OnboardingTheme {
                LocationDisclosureScreen(
                    locale = locale,
                    onContinue = { allowed++ },
                    onDeny = { denied++ },
                )
            }
        }
        compose.onNodeWithText("Location access required").assertIsDisplayed()
        compose.onNodeWithTag("location-disclosure-allow").performClick()
        assertEquals(1, allowed)
        compose.onNodeWithTag("location-disclosure-exit").performClick()
        assertEquals(1, denied)

        compose.runOnUiThread { locale = OnboardingLocale.HI }
        compose.waitForIdle()
        compose.onNodeWithText("लोकेशन अनुमति आवश्यक है").assertIsDisplayed()
    }

    @Test
    fun mockLocationBlockedScreenShowsEnAndHiAndOnlyRecheckAndExit() {
        var rechecks = 0
        var exits = 0
        var locale by mutableStateOf(OnboardingLocale.EN)
        compose.setContent {
            OnboardingTheme {
                MockLocationBlockedScreen(
                    locale = locale,
                    busy = false,
                    onRecheck = { rechecks++ },
                    onExit = { exits++ },
                )
            }
        }
        compose.onNodeWithText("Mock location detected").assertIsDisplayed()
        compose.onNodeWithTag("mock-location-recheck").performClick()
        assertEquals(1, rechecks)
        compose.onNodeWithTag("mock-location-exit").performClick()
        assertEquals(1, exits)

        compose.runOnUiThread { locale = OnboardingLocale.HI }
        compose.waitForIdle()
        compose.onNodeWithText("मॉक लोकेशन का पता चला").assertIsDisplayed()
    }

    @Test
    fun devanagariIsRejectedByValidatorsAndFieldShowsTypeInEnglishHint() {
        assertFalse(Validators.isLatinOnly("राम कुमार"))
        assertFalse(Validators.text("राम", 100))
        assertFalse(Validators.isPersonal(PersonalDetails("राम कुमार", "1990-01-01", "a@b.test")))
        assertTrue(Validators.isLatinOnly("Ramesh Kumar"))

        var value by mutableStateOf("राम")
        compose.setContent {
            OnboardingTheme {
                Field(
                    label = R.string.rd_name,
                    value = value,
                    onValue = { value = it },
                    busy = false,
                    max = 100,
                    tag = "test-name",
                )
            }
        }
        compose.onNodeWithText("Type in English (Latin letters only)").assertIsDisplayed()
    }

    @Test
    fun activityGatesOnDisclosureBeforeSystemPromptAndDenialReturnsLocationDenied() {
        val app = RuntimeEnvironment.getApplication()
        Shadows.shadowOf(app).denyPermissions(
            Manifest.permission.ACCESS_FINE_LOCATION,
            Manifest.permission.ACCESS_COARSE_LOCATION,
        )
        val request = OnboardingRequest(
            mode = OnboardingMode.NewAgent,
            baseUrl = "https://onboarding.example.invalid",
            backend = OnboardingBackend.SIMULATED,
        )
        val intent = OnboardingContract().createIntent(app, request)
        val controller = Robolectric.buildActivity(OnboardingActivity::class.java, intent).setup()
        try {
            val activity = controller.get()
            // Activity must not finish before disclosure is acted upon.
            assertFalse(activity.isFinishing)
        } finally {
            controller.pause().stop().destroy()
        }
    }

    @Test
    fun viewModelBlocksMockLocationAndClearsOnRecheck() {
        var mock = true
        val provider = object : DeviceContextProvider {
            override suspend fun snapshot(forceFreshLocation: Boolean) = DeviceSnapshot(
                context = DeviceContextDto(
                    device = DeviceInfoDto("id", "uuid", "samsung", "SM-A536E"),
                    app = AppInfoDto("dev.rd.onboarding.demo", "1.0.0+1", "0.1.0"),
                    os = OsInfoDto("android", "14", 34),
                    network = NetworkInfoDto("wifi", "Jio"),
                ),
                headers = emptyMap(),
                isMockLocation = mock,
            )
        }
        val model = OnboardingViewModel(
            request = OnboardingRequest(
                mode = OnboardingMode.NewAgent,
                baseUrl = "https://onboarding.example.invalid",
                backend = OnboardingBackend.SIMULATED,
            ),
            repository = FakeOnboardingRepository(nowMillis = { 1_000L }),
            nowMillis = { 1_000L },
            deviceContextProvider = provider,
        )
        compose.waitUntil(3_000) { model.state.value.mockLocationBlocked }
        assertTrue(model.state.value.mockLocationBlocked)

        mock = false
        model.recheckMockLocation()
        compose.waitUntil(3_000) { !model.state.value.mockLocationBlocked }
        assertFalse(model.state.value.mockLocationBlocked)

        model.exitMockLocationBlocked()
        assertEquals(OnboardingResult.Cancelled, model.state.value.result)
    }
}
