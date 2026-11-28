package dev.rd.onboarding

import android.content.pm.ApplicationInfo
import android.view.WindowManager
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class OnboardingActivitySecurityTest {
    private val baseUrl = "https://onboarding.example.invalid"

    @Test
    fun requestDefaultsToSecureWindowAndSetsFlagSecure() {
        val request = OnboardingRequest(
            mode = OnboardingMode.NewAgent,
            baseUrl = baseUrl,
            backend = OnboardingBackend.SIMULATED,
        )
        assertTrue(request.secureWindow)

        val intent = OnboardingContract().createIntent(RuntimeEnvironment.getApplication(), request)
        val activity = Robolectric.buildActivity(OnboardingActivity::class.java, intent).create().get()
        assertNotEquals(0, activity.window.attributes.flags and WindowManager.LayoutParams.FLAG_SECURE)
    }

    @Test
    fun secureWindowFalseIsHonoredOnlyWhenDebuggable() {
        val app = RuntimeEnvironment.getApplication()
        val originalFlags = app.applicationInfo.flags
        try {
            val request = OnboardingRequest(
                mode = OnboardingMode.NewAgent,
                baseUrl = baseUrl,
                backend = OnboardingBackend.SIMULATED,
                secureWindow = false,
            )

            app.applicationInfo.flags = originalFlags or ApplicationInfo.FLAG_DEBUGGABLE
            val debugIntent = OnboardingContract().createIntent(app, request)
            val debugActivity = Robolectric.buildActivity(OnboardingActivity::class.java, debugIntent).create().get()
            assertEquals(0, debugActivity.window.attributes.flags and WindowManager.LayoutParams.FLAG_SECURE)

            app.applicationInfo.flags = originalFlags and ApplicationInfo.FLAG_DEBUGGABLE.inv()
            val releaseIntent = OnboardingContract().createIntent(app, request)
            val releaseActivity = Robolectric.buildActivity(OnboardingActivity::class.java, releaseIntent).create().get()
            assertNotEquals(0, releaseActivity.window.attributes.flags and WindowManager.LayoutParams.FLAG_SECURE)
        } finally {
            app.applicationInfo.flags = originalFlags
        }
    }
}
