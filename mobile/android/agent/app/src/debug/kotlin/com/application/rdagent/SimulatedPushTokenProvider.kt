package com.application.rdagent

import android.content.Context
import com.application.rdagent.push.PushTokenProvider

/**
 * Debug-only simulated FCM token provider.
 * Excluded from release builds (verified by `ReleaseBackendAbsenceTest`).
 */
class SimulatedPushTokenProvider(
    private val installIdProvider: () -> String,
) : PushTokenProvider {
    override suspend fun currentToken(context: Context): String =
        "sim-fcm-token-${installIdProvider().ifBlank { "default-install" }}"
}
