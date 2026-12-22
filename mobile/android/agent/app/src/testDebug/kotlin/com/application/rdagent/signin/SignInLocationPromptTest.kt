package com.application.rdagent.signin

import android.Manifest
import android.app.Application
import android.location.Location
import android.location.LocationManager
import android.provider.Settings
import androidx.activity.compose.LocalActivityResultRegistryOwner
import androidx.activity.result.ActivityResultRegistry
import androidx.activity.result.ActivityResultRegistryOwner
import androidx.activity.result.contract.ActivityResultContract
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.core.app.ActivityOptionsCompat
import com.application.rdagent.common.ui.AgentStrings
import com.application.rdagent.common.ui.LocationFixCoordinator
import dev.rd.kit.ui.theme.KitTheme
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class SignInLocationPromptTest {

    @get:Rule
    val rule = createComposeRule()

    @Before
    fun resetCoordinator() {
        LocationFixCoordinator.shared.resetForTest()
    }

    private fun app(): Application = RuntimeEnvironment.getApplication()

    private fun setGpsEnabled(enabled: Boolean) {
        val lm = app().getSystemService(LocationManager::class.java)
        shadowOf(lm).setLocationEnabled(enabled)
        shadowOf(lm).setProviderEnabled(LocationManager.GPS_PROVIDER, enabled)
    }

    private fun deniedPermissionRegistryOwner(): ActivityResultRegistryOwner =
        object : ActivityResultRegistryOwner {
            override val activityResultRegistry: ActivityResultRegistry = object : ActivityResultRegistry() {
                override fun <I, O> onLaunch(
                    requestCode: Int,
                    contract: ActivityResultContract<I, O>,
                    input: I,
                    options: ActivityOptionsCompat?,
                ) {
                    @Suppress("UNCHECKED_CAST")
                    dispatchResult(
                        requestCode,
                        mapOf(
                            Manifest.permission.ACCESS_FINE_LOCATION to false,
                            Manifest.permission.ACCESS_COARSE_LOCATION to false,
                        ) as O,
                    )
                }
            }
        }

    @Test
    fun blocksSignInWhenPermissionMissingWithNoSkipOption() {
        shadowOf(app()).denyPermissions(
            Manifest.permission.ACCESS_FINE_LOCATION,
            Manifest.permission.ACCESS_COARSE_LOCATION,
        )
        setGpsEnabled(true)

        rule.setContent {
            KitTheme {
                SignInLocationPrompt()
            }
        }

        rule.onNodeWithTag("signin-location-dialog").assertIsDisplayed()
        rule.onNodeWithText(AgentStrings.en.signInLocationTitle).assertIsDisplayed()
        rule.onNodeWithText(AgentStrings.en.locationAllow).assertIsDisplayed()
        rule.onNodeWithText("Not now").assertDoesNotExist()
        rule.onNodeWithText("Continue to sign in").assertDoesNotExist()
    }

    @Test
    fun refusedPermissionBlocksWithOpenSettingsAndRetry() {
        shadowOf(app()).denyPermissions(
            Manifest.permission.ACCESS_FINE_LOCATION,
            Manifest.permission.ACCESS_COARSE_LOCATION,
        )
        setGpsEnabled(true)

        rule.setContent {
            CompositionLocalProvider(LocalActivityResultRegistryOwner provides deniedPermissionRegistryOwner()) {
                KitTheme {
                    SignInLocationPrompt()
                }
            }
        }

        rule.onNodeWithText(AgentStrings.en.locationAllow).performClick()
        rule.onNodeWithTag("signin-location-refused-banner").assertIsDisplayed()
        rule.onNodeWithText(AgentStrings.en.locationRetry).assertIsDisplayed()
        rule.onNodeWithText(AgentStrings.en.locationOpenSettings).performClick()

        val started = shadowOf(app()).nextStartedActivity
        assertEquals(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, started?.action)
        rule.onNodeWithTag("signin-location-dialog").assertIsDisplayed()
    }

    @Test
    fun gpsDisabledBlocksWithOpenLocationSettingsAndRetry() {
        shadowOf(app()).grantPermissions(
            Manifest.permission.ACCESS_FINE_LOCATION,
            Manifest.permission.ACCESS_COARSE_LOCATION,
        )
        setGpsEnabled(false)

        rule.setContent {
            KitTheme {
                SignInLocationPrompt()
            }
        }

        rule.onNodeWithTag("signin-location-dialog").assertIsDisplayed()
        rule.onNodeWithText(AgentStrings.en.locationGpsTitle).assertIsDisplayed()
        rule.onNodeWithText(AgentStrings.en.locationRetry).assertIsDisplayed()
        rule.onNodeWithText(AgentStrings.en.locationOpenSettings).performClick()

        val started = shadowOf(app()).nextStartedActivity
        assertEquals(Settings.ACTION_LOCATION_SOURCE_SETTINGS, started?.action)
        rule.onNodeWithTag("signin-location-dialog").assertIsDisplayed()
    }

    @Test
    fun doesNotShowPromptWhenPermissionAndGpsReady() {
        LocationFixCoordinator.shared.resetForTest()
        shadowOf(app()).grantPermissions(
            Manifest.permission.ACCESS_FINE_LOCATION,
            Manifest.permission.ACCESS_COARSE_LOCATION,
        )
        setGpsEnabled(true)
        val lm = app().getSystemService(LocationManager::class.java)
        val loc = Location(LocationManager.GPS_PROVIDER).apply {
            latitude = 12.9716
            longitude = 77.5946
            accuracy = 15f
            time = System.currentTimeMillis()
        }
        shadowOf(lm).setLastKnownLocation(LocationManager.GPS_PROVIDER, loc)

        rule.setContent {
            KitTheme {
                SignInLocationPrompt()
            }
        }
        rule.waitForIdle()

        rule.onNodeWithTag("signin-location-dialog").assertDoesNotExist()
    }
}
