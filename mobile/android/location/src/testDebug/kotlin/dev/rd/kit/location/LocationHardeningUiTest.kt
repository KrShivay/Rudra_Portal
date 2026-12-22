package dev.rd.kit.location

import android.app.Activity
import androidx.compose.material3.Text
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.junit4.StateRestorationTester
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertHasClickAction
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import androidx.compose.ui.unit.Density
import dev.rd.kit.location.ui.LocationDisclosureScreen
import dev.rd.kit.location.ui.LocationGate
import dev.rd.kit.ui.theme.KitTheme
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.emptyFlow
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

private class HardeningFakeProvider(
    var permission: PermissionStatus = PermissionStatus.NONE,
    var enabled: Boolean = true,
) : LocationProvider {
    override fun isGmsAvailable(): Boolean = false
    override fun hasPermission(): PermissionStatus = permission
    override fun isPermanentlyDenied(activity: Activity?, hasRequestedOnce: Boolean): Boolean = false
    override fun isLocationEnabled(): Boolean = enabled
    override fun isAirplaneMode(): Boolean = false
    override suspend fun getLastKnownFix(): FixCandidate? = null
    override fun locationUpdates(request: LocationRequest): Flow<FixCandidate> = emptyFlow()
}

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class LocationHardeningUiTest {

    @get:Rule
    val rule = createComposeRule()

    private val isButton = SemanticsMatcher.expectValue(SemanticsProperties.Role, Role.Button)

    @Test
    fun disclosureAtFontScale200KeepsActionsReachableAndAnnounced() {
        rule.setContent {
            val base = LocalDensity.current
            CompositionLocalProvider(LocalDensity provides Density(base.density, fontScale = 2f)) {
                KitTheme {
                    LocationDisclosureScreen(config = LocationDisclosureConfig(), onAllow = {}, onDismiss = {})
                }
            }
        }
        rule.onNodeWithTag("location-disclosure-screen").assertIsDisplayed()
        rule.onNodeWithTag("location-disclosure-allow").assertIsDisplayed().assertHasClickAction().assert(isButton)
        rule.onNodeWithTag("location-disclosure-dismiss").assertIsDisplayed().assertHasClickAction().assert(isButton)
    }

    @Test
    fun gateStatesAtFontScale200ShowPrimaryAction() {
        val provider = HardeningFakeProvider(permission = PermissionStatus.PRECISE, enabled = false)
        rule.setContent {
            val base = LocalDensity.current
            CompositionLocalProvider(LocalDensity provides Density(base.density, fontScale = 2f)) {
                KitTheme {
                    LocationGate(providerFactory = { provider }) { Text("ready") }
                }
            }
        }
        rule.onNodeWithTag("location-services-off").assertIsDisplayed()
        rule.onNodeWithTag("location-services-settings").assertIsDisplayed().assertHasClickAction().assert(isButton)
        rule.onNodeWithTag("location-services-off-secondary").assertIsDisplayed().assertHasClickAction()
    }

    @Test
    fun disclosureAcceptedSurvivesActivityRecreation() {
        val restoration = StateRestorationTester(rule)
        val provider = HardeningFakeProvider(permission = PermissionStatus.NONE)
        restoration.setContent {
            KitTheme {
                LocationGate(providerFactory = { provider }) { Text("ready") }
            }
        }
        rule.onNodeWithTag("location-disclosure-screen").assertIsDisplayed()
        rule.onNodeWithTag("location-disclosure-allow").performClick()
        rule.onNodeWithTag("location-permission-screen").assertIsDisplayed()

        restoration.emulateSavedInstanceStateRestore()

        // The disclosure must not be shown a second time after rotation or process death.
        rule.onNodeWithTag("location-permission-screen").assertIsDisplayed()
        rule.onNodeWithTag("location-disclosure-screen").assertDoesNotExist()
    }
}
