package dev.rd.kit.core

import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class ReleaseBackendGuardTest {

    @Test
    fun simulatedEnvironmentIsRejectedInReleaseBuilds() {
        val app = RuntimeEnvironment.getApplication()
        try {
            FieldKit.init(
                context = app,
                config = KitConfig(
                    baseUrl = "https://sdk.example.invalid",
                    environment = KitEnvironment.SIMULATED,
                ),
            )
            fail("Expected IllegalStateException for SIMULATED in release")
        } catch (e: IllegalStateException) {
            assertTrue(e.message?.contains("release") == true)
        }
    }

    @Test
    fun allowInsecureForTestsIsRejectedInReleaseBuilds() {
        val app = RuntimeEnvironment.getApplication()
        try {
            FieldKit.init(
                context = app,
                config = KitConfig(
                    baseUrl = "https://sdk.example.invalid",
                    allowInsecureForTests = true,
                ),
            )
            fail("Expected IllegalStateException for allowInsecureForTests=true in release")
        } catch (e: IllegalStateException) {
            assertTrue(e.message?.contains("release") == true)
        }
    }

    @Test
    fun releaseClasspathHasNoDebugSimulatedBackendClass() {
        try {
            Class.forName("dev.rd.kit.core.SimulatedBackend")
            fail("Release build must not contain dev.rd.kit.core.SimulatedBackend")
        } catch (_: ClassNotFoundException) {
            // expected
        }
    }
}
