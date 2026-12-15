package dev.rd.onboarding.flow

import android.os.SystemClock
import dev.rd.onboarding.config.ConfigRepository

internal fun createSimulatedRepository(configRepository: ConfigRepository): OnboardingRepository =
    FakeOnboardingRepository(SystemClock::elapsedRealtime, configRepository = configRepository)
