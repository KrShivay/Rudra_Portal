package com.application.rdagent

import android.content.Context
import com.application.rdagent.signin.SimBindingProvider
import com.application.rdagent.signin.SimSlotInfo
import com.application.rdagent.signin.SmsSendResult

/**
 * Debug-only simulated SIM binding provider. Never calls [android.telephony.SmsManager].
 * Excluded from release builds (verified by `ReleaseBackendAbsenceTest`).
 */
class SimulatedSimBindingProvider(
    private val onSimulatedSmsSent: (challengeId: String) -> Unit,
) : SimBindingProvider {
    override fun hasPermissions(context: Context): Boolean = true

    override fun activeSims(context: Context): List<SimSlotInfo> = listOf(
        SimSlotInfo(subscriptionId = 1, slotIndex = 0, displayName = "SIM 1", carrierName = "Airtel (Sim)"),
        SimSlotInfo(subscriptionId = 2, slotIndex = 1, displayName = "SIM 2", carrierName = "Jio (Sim)"),
    )

    override suspend fun sendBindingSms(
        context: Context,
        subscriptionId: Int,
        destination: String,
        payload: String,
        challengeId: String,
    ): SmsSendResult {
        onSimulatedSmsSent(challengeId)
        return SmsSendResult.Sent
    }
}
