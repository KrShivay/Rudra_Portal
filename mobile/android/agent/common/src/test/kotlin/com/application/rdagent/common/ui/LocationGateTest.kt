package com.application.rdagent.common.ui

import android.Manifest
import android.app.Application
import android.content.Intent
import android.location.LocationManager
import android.provider.Settings
import androidx.compose.material3.Text
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import dev.rd.kit.core.http.GeoFix
import dev.rd.kit.location.FixAcquireResult
import dev.rd.kit.ui.components.KitButton
import dev.rd.kit.ui.theme.KitTheme
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class LocationGateTest {

    @get:Rule
    val rule = createComposeRule()

    private fun app(): Application = RuntimeEnvironment.getApplication()

    private fun setLocationPermission(granted: Boolean) {
        val shadowApp = shadowOf(app())
        if (granted) {
            shadowApp.grantPermissions(
                Manifest.permission.ACCESS_FINE_LOCATION,
                Manifest.permission.ACCESS_COARSE_LOCATION,
            )
        } else {
            shadowApp.denyPermissions(
                Manifest.permission.ACCESS_FINE_LOCATION,
                Manifest.permission.ACCESS_COARSE_LOCATION,
            )
        }
    }

    private fun setGpsEnabled(enabled: Boolean) {
        val lm = app().getSystemService(LocationManager::class.java)
        shadowOf(lm).setLocationEnabled(enabled)
        shadowOf(lm).setProviderEnabled(LocationManager.GPS_PROVIDER, enabled)
    }

    @Test
    fun grantedPermissionAndGpsOnProceedsImmediatelyWithoutDialog() {
        setLocationPermission(true)
        setGpsEnabled(true)
        assertEquals(LocationGateStatus.READY, evaluateLocationGate(app()))

        var proceeded = false
        rule.setContent {
            KitTheme {
                val gate = rememberLocationSubmitGate { proceeded = true }
                KitButton(label = "Submit", onClick = gate)
            }
        }

        rule.onNodeWithText("Submit").performClick()
        assertTrue(proceeded)
        rule.onNodeWithTag("location-gate-dialog").assertDoesNotExist()
    }

    @Test
    fun deniedPermissionBlocksSubmitAndShowsAllowDialog() {
        setLocationPermission(false)
        setGpsEnabled(true)
        assertEquals(LocationGateStatus.PERMISSION_REQUIRED, evaluateLocationGate(app()))

        var proceeded = false
        rule.setContent {
            KitTheme {
                val gate = rememberLocationSubmitGate { proceeded = true }
                KitButton(label = "Submit", onClick = gate)
            }
        }

        rule.onNodeWithText("Submit").performClick()
        assertFalse(proceeded)
        rule.onNodeWithTag("location-gate-dialog").assertIsDisplayed()
        rule.onNodeWithText(AgentStrings.en.locationSubmitPermissionTitle).assertIsDisplayed()
        rule.onNodeWithText(AgentStrings.en.locationAllow).assertIsDisplayed()

        rule.onNodeWithText(AgentStrings.en.locationCancel).performClick()
        rule.onNodeWithTag("location-gate-dialog").assertDoesNotExist()
        assertFalse(proceeded)
    }

    @Test
    fun gpsOffBlocksSubmitAndOpensLocationSettings() {
        setLocationPermission(true)
        setGpsEnabled(false)
        assertEquals(LocationGateStatus.GPS_DISABLED, evaluateLocationGate(app()))

        var proceeded = false
        rule.setContent {
            KitTheme {
                val gate = rememberLocationSubmitGate { proceeded = true }
                KitButton(label = "Submit", onClick = gate)
            }
        }

        rule.onNodeWithText("Submit").performClick()
        assertFalse(proceeded)
        rule.onNodeWithTag("location-gate-dialog").assertIsDisplayed()
        rule.onNodeWithText(AgentStrings.en.locationGpsTitle).assertIsDisplayed()
        rule.onNodeWithText(AgentStrings.en.locationOpenSettings).performClick()

        val started = shadowOf(app()).nextStartedActivity
        assertEquals(Settings.ACTION_LOCATION_SOURCE_SETTINGS, started?.action)
        assertFalse(proceeded)
    }

    @Test
    fun appLocationGateBlocksWhenPermissionRevokedOrGpsOffAndShowsContentWhenReady() {
        setLocationPermission(false)
        setGpsEnabled(true)

        rule.setContent {
            KitTheme {
                AppLocationGate {
                    Text("Signed-in content")
                }
            }
        }

        rule.onNodeWithTag("location-gate").assertIsDisplayed()
        rule.onNodeWithTag("location-gate-retry").assertIsDisplayed()
        rule.onNodeWithTag("location-gate-settings").performClick()
        assertEquals(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, shadowOf(app()).nextStartedActivity?.action)
        rule.onNodeWithText("Signed-in content").assertDoesNotExist()
    }

    @Test
    fun appLocationGateWaitsForColdCacheThenOpensAndRecoversOnRetry() {
        setLocationPermission(true)
        setGpsEnabled(true)

        val firstFix = CompletableDeferred<FixAcquireResult>()
        var failNext = false
        val coordinator = LocationFixCoordinator(
            statusEvaluator = ::evaluateLocationGate,
            cachedFixProvider = { null },
            activeFixFetcher = { _, _ ->
                if (failNext) {
                    FixAcquireResult.Unavailable
                } else if (!firstFix.isCompleted) {
                    firstFix.await()
                } else {
                    FixAcquireResult.Success(
                        GeoFix(12.9716, 77.5946, 15, System.currentTimeMillis(), "precise", mock = false),
                    )
                }
            },
            scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate),
        )

        rule.setContent {
            KitTheme {
                AppLocationGate(coordinator = coordinator) {
                    Text("Signed-in content")
                }
            }
        }

        // Cold cache: gate waits in acquiring state.
        rule.onNodeWithTag("location-gate-acquiring").assertIsDisplayed()
        rule.onNodeWithText("Signed-in content").assertDoesNotExist()

        // First fix arrives -> gate opens.
        firstFix.complete(
            FixAcquireResult.Success(
                GeoFix(12.9716, 77.5946, 15, System.currentTimeMillis(), "precise", mock = false),
            ),
        )
        rule.waitForIdle()
        rule.onNodeWithText("Signed-in content").assertIsDisplayed()

        // 428 / renewal failure -> blocks with retry, then retry recovers.
        failNext = true
        coordinator.onLocationRequiredFromServer(app())
        rule.waitForIdle()
        rule.onNodeWithTag("location-gate-retry").assertIsDisplayed()
        rule.onNodeWithText("Signed-in content").assertDoesNotExist()

        failNext = false
        rule.onNodeWithTag("location-gate-retry").performClick()
        rule.waitForIdle()
        rule.onNodeWithText("Signed-in content").assertIsDisplayed()
    }
}
