package dev.rd.onboarding.flow

import dev.rd.onboarding.config.ConfigRepository

internal fun createSimulatedRepository(configRepository: ConfigRepository): OnboardingRepository =
    throw IllegalStateException("OnboardingBackend.SIMULATED is not supported in release builds.")
