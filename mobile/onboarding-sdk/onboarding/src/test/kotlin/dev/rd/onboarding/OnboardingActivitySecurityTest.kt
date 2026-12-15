package dev.rd.onboarding

import android.content.pm.ApplicationInfo
import android.os.Looper
import android.view.WindowManager
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows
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
            backend = OnboardingBackend.LIVE,
        )
        assertTrue(request.secureWindow)

        val intent = OnboardingContract().createIntent(RuntimeEnvironment.getApplication(), request)
        val controller = Robolectric.buildActivity(OnboardingActivity::class.java, intent).create()
        try {
            val activity = controller.get()
            assertNotEquals(0, activity.window.attributes.flags and WindowManager.LayoutParams.FLAG_SECURE)
        } finally {
            controller.destroy()
            Shadows.shadowOf(Looper.getMainLooper()).idle()
        }
    }

    @Test
    fun secureWindowFalseIsHonoredOnlyWhenDebuggable() {
        val app = RuntimeEnvironment.getApplication()
        val originalFlags = app.applicationInfo.flags
        try {
            val request = OnboardingRequest(
                mode = OnboardingMode.NewAgent,
                baseUrl = baseUrl,
                backend = OnboardingBackend.LIVE,
                secureWindow = false,
            )

            app.applicationInfo.flags = originalFlags or ApplicationInfo.FLAG_DEBUGGABLE
            val debugIntent = OnboardingContract().createIntent(app, request)
            val debugController = Robolectric.buildActivity(OnboardingActivity::class.java, debugIntent).create()
            try {
                val debugActivity = debugController.get()
                assertEquals(0, debugActivity.window.attributes.flags and WindowManager.LayoutParams.FLAG_SECURE)
            } finally {
                debugController.destroy()
                Shadows.shadowOf(Looper.getMainLooper()).idle()
            }

            app.applicationInfo.flags = originalFlags and ApplicationInfo.FLAG_DEBUGGABLE.inv()
            val releaseIntent = OnboardingContract().createIntent(app, request)
            val releaseController = Robolectric.buildActivity(OnboardingActivity::class.java, releaseIntent).create()
            try {
                val releaseActivity = releaseController.get()
                assertNotEquals(0, releaseActivity.window.attributes.flags and WindowManager.LayoutParams.FLAG_SECURE)
            } finally {
                releaseController.destroy()
                Shadows.shadowOf(Looper.getMainLooper()).idle()
            }
        } finally {
            app.applicationInfo.flags = originalFlags
        }
    }
}
