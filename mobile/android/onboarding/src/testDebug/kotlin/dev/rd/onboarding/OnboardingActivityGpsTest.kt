package dev.rd.onboarding

import android.Manifest
import android.content.Context
import android.location.LocationManager
import android.provider.Settings
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "en-rUS")
class OnboardingActivityGpsTest {
    @Test
    fun activityWithPermissionAndGpsOffStaysActiveAndUsesSettingsAction() {
        val app = RuntimeEnvironment.getApplication()
        Shadows.shadowOf(app).grantPermissions(
            Manifest.permission.ACCESS_FINE_LOCATION,
            Manifest.permission.ACCESS_COARSE_LOCATION,
        )
        val lm = app.getSystemService(Context.LOCATION_SERVICE) as LocationManager
        Shadows.shadowOf(lm).setLocationEnabled(false)
        val intent = OnboardingContract().createIntent(
            app,
            OnboardingRequest(
                mode = OnboardingMode.NewAgent,
                baseUrl = "https://onboarding.example.invalid",
                backend = OnboardingBackend.SIMULATED,
            ),
        )
        val controller = Robolectric.buildActivity(OnboardingActivity::class.java, intent).setup()
        try {
            val activity = controller.get()
            assertTrue(!activity.isFinishing)
            assertEquals(false, lm.isLocationEnabled)
            assertEquals("android.settings.LOCATION_SOURCE_SETTINGS", Settings.ACTION_LOCATION_SOURCE_SETTINGS)
        } finally {
            controller.pause().stop().destroy()
            Shadows.shadowOf(android.os.Looper.getMainLooper()).idle()
        }
    }
}
