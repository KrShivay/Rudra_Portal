package dev.rd.onboarding

import dev.rd.onboarding.config.ConfigRepository
import dev.rd.onboarding.flow.createSimulatedRepository
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class ReleaseBackendGuardTest {
    @Test
    fun createSimulatedRepositoryRejectsReleaseBuilds() {
        val app = RuntimeEnvironment.getApplication()
        val configRepository = ConfigRepository.create(app, OnboardingLogger.None)
        try {
            createSimulatedRepository(configRepository)
            fail("Expected IllegalStateException for SIMULATED backend in release build")
        } catch (error: IllegalStateException) {
            assertTrue(error.message?.contains("release") == true)
        }
    }

    @Test
    fun launchingActivityWithSimulatedBackendFailsInReleaseBuilds() {
        val app = RuntimeEnvironment.getApplication()
        val request = OnboardingRequest(
            mode = OnboardingMode.NewAgent,
            baseUrl = "https://onboarding.example.invalid",
            backend = OnboardingBackend.SIMULATED,
        )
        val intent = OnboardingContract().createIntent(app, request)
        try {
            Robolectric.buildActivity(OnboardingActivity::class.java, intent).create().get()
            fail("Expected IllegalStateException when launching OnboardingActivity with SIMULATED in release")
        } catch (error: IllegalStateException) {
            assertTrue(error.message?.contains("release") == true)
        }
    }
}
