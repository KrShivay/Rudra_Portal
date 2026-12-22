package com.application.rdagent.aeps

import com.application.rdagent.common.aeps.RdCaptureOutcome
import com.application.rdagent.common.aeps.RdCaptureProvider
import com.application.rdagent.common.aeps.RdCaptureResult
import com.application.rdagent.common.aeps.RdDeviceInfo
import com.application.rdagent.common.aeps.RdDeviceProfile
import com.application.rdagent.common.aeps.RdPidOptionsCaptureProvider
import com.application.rdagent.common.aeps.RdPidOptionsOutcome
import java.util.Base64

/**
 * Simulated RD capture provider used in debug Fake / Local deploy builds where no physical
 * L1 scanner is attached. Produces a valid simulated PID block with `qScore >= 40`.
 */
class SimulatedRdCaptureProvider(
    private val qScore: Int = 75,
) : RdCaptureProvider, RdPidOptionsCaptureProvider {
    override suspend fun captureWithPidOptions(pidOptions: String): RdPidOptionsOutcome =
        RdPidOptionsOutcome.Captured(
            "<PidData><Resp errCode=\"0\" qScore=\"$qScore\"/><Data type=\"X\">SIMULATED_PID</Data></PidData>",
        )

    override suspend fun capture(profile: RdDeviceProfile, wadh: String?): RdCaptureOutcome {
        val (dpId, rdsId, mi) = when (profile) {
            RdDeviceProfile.MANTRA_L1 -> Triple("MANTRA.L1", "MANTRA.WIN.001", "MFS110")
            RdDeviceProfile.STARTEK_L1 -> Triple("STARTEK.L1", "STARTEK.WIN.001", "FM220U")
        }
        val samplePayload = Base64.getEncoder().encodeToString("SIMULATED_PID_${profile.apiValue}".toByteArray(Charsets.UTF_8))
        val pidXml = buildString {
            append("<PidData>")
            append("<Resp errCode=\"0\" errInfo=\"Success\" fCount=\"1\" fType=\"2\" qScore=\"$qScore\"/>")
            append("<DeviceInfo dpId=\"$dpId\" rdsId=\"$rdsId\" rdsVer=\"2.0\" dc=\"sim-dc-001\" mi=\"$mi\" mc=\"\"/>")
            append("<Skey ci=\"20261231\">SIM_SKEY</Skey>")
            append("<Hmac>SIM_HMAC</Hmac>")
            append("<Data type=\"X\">$samplePayload</Data>")
            append("</PidData>")
        }
        return RdCaptureOutcome.Success(
            RdCaptureResult(
                pidData = pidXml,
                deviceInfo = RdDeviceInfo(
                    dpId = dpId,
                    rdsId = rdsId,
                    mi = mi,
                    dc = "sim-dc-001",
                    profile = profile,
                    qScore = qScore,
                ),
            ),
        )
    }
}
