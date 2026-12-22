package com.application.rdagent.aeps

import com.application.rdagent.common.aeps.RdCaptureOutcome
import com.application.rdagent.common.aeps.RdCaptureProvider
import com.application.rdagent.common.aeps.RdCaptureResult
import com.application.rdagent.common.aeps.RdDeviceInfo
import com.application.rdagent.common.aeps.RdDeviceProfile
import com.application.rdagent.common.aeps.RdPidOptionsCaptureProvider
import com.application.rdagent.common.aeps.RdPidOptionsOutcome
import dev.rd.kit.biometric.BiometricCaptureConfig
import dev.rd.kit.biometric.BiometricCaptureState
import dev.rd.kit.biometric.PidOptionsCaptureResult
import dev.rd.kit.biometric.SimulatedBiometricClient

/**
 * Simulated RD capture provider used in debug Fake / Local deploy builds where no physical
 * L1 scanner is attached. Produces a valid simulated PID block with `qScore >= 40`.
 */
class SimulatedRdCaptureProvider(
    private val qScore: Int = 75,
) : RdCaptureProvider, RdPidOptionsCaptureProvider {
    private val client = SimulatedBiometricClient(qScore = qScore)

    override suspend fun captureWithPidOptions(pidOptions: String): RdPidOptionsOutcome =
        when (val result = client.captureWithPidOptions(pidOptions)) {
            is PidOptionsCaptureResult.Captured -> RdPidOptionsOutcome.Captured(result.pidData)
            PidOptionsCaptureResult.RdMissing -> RdPidOptionsOutcome.RdMissing
            is PidOptionsCaptureResult.Failed -> RdPidOptionsOutcome.Failed(result.message)
            PidOptionsCaptureResult.Cancelled -> RdPidOptionsOutcome.Cancelled
        }

    override suspend fun capture(profile: RdDeviceProfile, wadh: String?): RdCaptureOutcome {
        val state = client.capture(
            BiometricCaptureConfig(
                minQuality = 0,
                preferredDeviceId = profile.apiValue,
            ),
        )
        return when (state) {
            is BiometricCaptureState.Captured -> RdCaptureOutcome.Success(
                RdCaptureResult(
                    pidData = state.result.pidData,
                    deviceInfo = RdDeviceInfo(
                        dpId = state.result.deviceInfo.dpId,
                        rdsId = state.result.deviceInfo.rdsId,
                        mi = state.result.deviceInfo.mi,
                        dc = state.result.deviceInfo.dc,
                        profile = profile,
                        qScore = state.result.qScore ?: qScore,
                    ),
                ),
            )
            is BiometricCaptureState.Failed -> RdCaptureOutcome.Failed(state.message)
            BiometricCaptureState.Cancelled -> RdCaptureOutcome.Cancelled
            else -> RdCaptureOutcome.Failed("Simulated capture failed.")
        }
    }
}
