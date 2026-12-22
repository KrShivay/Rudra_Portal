package dev.rd.kit.location

import android.app.Activity
import androidx.compose.material3.Text
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import dev.rd.kit.location.ui.LocationDisclosureScreen
import dev.rd.kit.location.ui.LocationGate
import dev.rd.kit.location.ui.NearbyPlacesPicker
import dev.rd.kit.ui.theme.KitTheme
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.emptyFlow
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

private class ComposeFakeLocationProvider(
    var permission: PermissionStatus = PermissionStatus.NONE,
    var permanent: Boolean = false,
    var enabled: Boolean = true,
    var lastKnown: FixCandidate? = null,
) : LocationProvider {
    override fun isGmsAvailable(): Boolean = false
    override fun hasPermission(): PermissionStatus = permission
    override fun isPermanentlyDenied(activity: Activity?, hasRequestedOnce: Boolean): Boolean = permanent
    override fun isLocationEnabled(): Boolean = enabled
    override fun isAirplaneMode(): Boolean = false
    override suspend fun getLastKnownFix(): FixCandidate? = lastKnown
    override fun locationUpdates(request: LocationRequest): Flow<FixCandidate> = emptyFlow()
}

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class LocationUiComposeTest {

    @get:Rule
    val rule = createComposeRule()

    @Test
    fun disclosureRequiresAffirmativeTap() {
        var allowed = false
        var dismissed = false
        rule.setContent {
            KitTheme {
                LocationDisclosureScreen(
                    config = LocationDisclosureConfig(features = listOf("attendance", "shop visit")),
                    onAllow = { allowed = true },
                    onDismiss = { dismissed = true },
                )
            }
        }
        rule.onNodeWithTag("location-disclosure-screen").assertIsDisplayed()
        rule.onNodeWithTag("location-disclosure-dismiss").performClick()
        assertTrue(dismissed)
        assertTrue(!allowed)

        rule.onNodeWithTag("location-disclosure-allow").performClick()
        assertTrue(allowed)
    }

    @Test
    fun locationGateShowsServicesOffThenMockBlockedThenReadyStates() {
        val now = System.currentTimeMillis()
        val provider = ComposeFakeLocationProvider(
            permission = PermissionStatus.PRECISE,
            enabled = false,
        )
        rule.setContent {
            KitTheme {
                LocationGate(
                    providerFactory = { provider },
                ) { fix ->
                    Text("Ready: ${fix.lat}")
                }
            }
        }
        rule.onNodeWithTag("location-services-off").assertIsDisplayed()

        // Enable services with a mock fix -> click secondary ("Try again") to re-evaluate
        provider.enabled = true
        provider.lastKnown = FixCandidate(28.61, 77.20, 10f, now, "gps", isMock = true, LocationPrecision.PRECISE)
        rule.onNodeWithTag("location-services-off-secondary").performClick()
        rule.onNodeWithTag("location-mock-blocked").assertIsDisplayed()

        // Replace with real fix -> click Check again
        provider.lastKnown = FixCandidate(28.6139, 77.2090, 10f, now, "gps", isMock = false, LocationPrecision.PRECISE)
        rule.onNodeWithTag("location-mock-recheck").performClick()
        rule.onNodeWithText("Ready: 28.6139").assertIsDisplayed()
    }

    @Test
    fun nearbyPlacesPickerFiltersAndSelectsOrFallsBackToManual() {
        var selected: AddressResult? = null
        var manual = false
        val places = listOf(
            NearbyPlace(AddressResult(line = "Alpha Store", city = "Delhi", pincode = "110001"), 25.0),
            NearbyPlace(AddressResult(line = "Beta Mart", city = "Delhi", pincode = "110002"), 80.0),
        )
        rule.setContent {
            KitTheme {
                NearbyPlacesPicker(
                    places = places,
                    onSelect = { selected = it },
                    onManualEntry = { manual = true },
                )
            }
        }
        rule.onNode(hasSetTextAction()).performTextInput("Beta")
        rule.onNodeWithText("Beta Mart").assertIsDisplayed()
        rule.onNodeWithTag("nearby-place-item-0").performClick()
        assertEquals("Beta Mart", selected?.line)

        rule.onNodeWithTag("nearby-places-manual").performClick()
        assertTrue(manual)
    }
}
