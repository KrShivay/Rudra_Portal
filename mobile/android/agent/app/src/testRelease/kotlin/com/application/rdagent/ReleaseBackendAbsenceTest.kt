package com.application.rdagent

import com.application.rdagent.aeps.IntentRdCaptureProvider
import dev.rd.kit.biometric.IntentBiometricClient
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test

class ReleaseBackendAbsenceTest {
    @Test
    fun releaseClasspathHasNoDebugBackendOrSettings() {
        assertClassAbsent("com.application.rdagent.FakeAppTransport")
        assertClassAbsent("com.application.rdagent.BackendMode")
        assertClassAbsent("com.application.rdagent.DebugScreenshotSettings")
        assertClassAbsent("com.application.rdagent.DeveloperSettingsDialogKt")
        assertClassAbsent("com.application.rdagent.DebugSettingsStrings")
    }

    @Test
    fun developerPanelUnavailableInRelease() {
        assertNull(createBackendFactory().developerPanel)
    }

    @Test
    fun screenshotSwitchUnavailableInRelease() {
        assertFalse(createBackendFactory().allowScreenshotsAvailable)
    }

    @Test
    fun releaseUsesIntentCaptureAndExcludesSimulatedCapture() {
        val factory = createBackendFactory()
        val provider = factory.createRdCaptureProvider { error("Unexpected RD launch") }
        assertEquals(IntentRdCaptureProvider::class.java, provider.javaClass)
        assertClassAbsent("com.application.rdagent.aeps.SimulatedRdCaptureProvider")

        val client = factory.createBiometricClient { error("Unexpected RD launch") }
        assertEquals(IntentBiometricClient::class.java, client.javaClass)
        assertClassAbsent("dev.rd.kit.biometric.SimulatedBiometricClient")
    }

    @Test
    fun releaseExcludesSimulatedSimBindingAndPushProviders() {
        assertClassAbsent("com.application.rdagent.SimulatedSimBindingProvider")
        assertClassAbsent("com.application.rdagent.SimulatedPushTokenProvider")
        assertClassAbsent("com.application.rdagent.SimulatedIntegrityTokenSource")
        assertTrue(
            "Release BuildConfig must not declare INTEGRITY_SIM_KEY",
            BuildConfig::class.java.declaredFields.none { it.name == "INTEGRITY_SIM_KEY" },
        )
    }

    private fun assertClassAbsent(name: String) {
        try {
            Class.forName(name, false, javaClass.classLoader)
            fail("Release build must not contain $name")
        } catch (_: ClassNotFoundException) {
            // Expected.
        }
    }
}
