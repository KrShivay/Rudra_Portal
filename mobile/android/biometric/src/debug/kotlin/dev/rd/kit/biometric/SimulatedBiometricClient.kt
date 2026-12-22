package dev.rd.kit.biometric

import java.util.Base64

/**
 * Debug-only simulated biometric client used when no physical RD scanner is attached.
 */
class SimulatedBiometricClient(
    private val qScore: Int = 75,
) : BiometricClient {
    override suspend fun capture(
        config: BiometricCaptureConfig,
        onState: (BiometricCaptureState) -> Unit,
    ): BiometricCaptureState {
        val device = config.preferredDeviceId?.let(RdDeviceRegistry::byId)
            ?: RdDeviceRegistry.byId("mantra-l1")!!
        onState(BiometricCaptureState.Checking)
        onState(BiometricCaptureState.Ready(device, null))
        onState(BiometricCaptureState.Capturing(device))

        val (dpId, rdsId, mi) = when (device.id) {
            "startek-l1" -> Triple("STARTEK.L1", "STARTEK.WIN.001", "FM220U")
            else -> Triple("MANTRA.L1", "MANTRA.WIN.001", "MFS110")
        }
        val payload = Base64.getEncoder().encodeToString("SIMULATED_PID_${device.id}".toByteArray(Charsets.UTF_8))
        val pidXml = buildString {
            append("<PidData>")
            append("<Resp errCode=\"0\" errInfo=\"Success\" fCount=\"1\" fType=\"2\" qScore=\"$qScore\"/>")
            append("<DeviceInfo dpId=\"$dpId\" rdsId=\"$rdsId\" rdsVer=\"2.0\" dc=\"sim-dc-001\" mi=\"$mi\" mc=\"\"/>")
            append("<Skey ci=\"20261231\">SIM_SKEY</Skey>")
            append("<Hmac>SIM_HMAC</Hmac>")
            append("<Data type=\"X\">$payload</Data>")
            append("</PidData>")
        }
        val outcome = when (val parsed = PidXmlParser.parsePidData(pidXml, minQuality = config.minQuality)) {
            is PidParseOutcome.Success -> BiometricCaptureState.Captured(device, parsed.data)
            is PidParseOutcome.PoorQuality -> BiometricCaptureState.QualityTooLow(device, parsed.qScore, config.minQuality)
            else -> BiometricCaptureState.Failed("Simulated capture failed.")
        }
        onState(outcome)
        return outcome
    }

    override suspend fun captureWithPidOptions(pidOptionsXml: String): PidOptionsCaptureResult =
        PidOptionsCaptureResult.Captured(
            "<PidData><Resp errCode=\"0\" qScore=\"$qScore\"/><Data type=\"X\">SIMULATED_PID</Data></PidData>",
        )
}
