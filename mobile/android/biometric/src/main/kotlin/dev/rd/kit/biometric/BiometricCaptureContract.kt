package dev.rd.kit.biometric

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Intent
import androidx.activity.result.ActivityResult

data class BiometricCaptureConfig(
    val options: PidOptionsRequest = PidOptionsRequest(),
    val minQuality: Int = 40,
    val requiredLevel: SecurityLevel? = null,
    val preferredDeviceId: String? = null,
)

sealed interface BiometricCaptureState {
    data object Idle : BiometricCaptureState
    data object Checking : BiometricCaptureState
    data class NoRdApp(val suggestions: List<RdDeviceSpec>) : BiometricCaptureState
    data class DeviceNotConnected(val device: RdDeviceSpec) : BiometricCaptureState
    data class NotReady(val device: RdDeviceSpec, val status: String) : BiometricCaptureState
    data class Ready(val device: RdDeviceSpec, val deviceInfo: ParsedDeviceInfo?) : BiometricCaptureState
    data class Capturing(val device: RdDeviceSpec) : BiometricCaptureState
    data class QualityTooLow(val device: RdDeviceSpec, val qScore: Int, val minQuality: Int) : BiometricCaptureState
    data class Captured(val device: RdDeviceSpec, val result: PidDataSuccess) : BiometricCaptureState
    data class Failed(val message: String, val errCode: String? = null) : BiometricCaptureState
    data object Cancelled : BiometricCaptureState
}

sealed interface PidOptionsCaptureResult {
    class Captured(val pidData: String) : PidOptionsCaptureResult {
        override fun toString(): String = "Captured(pidData=<redacted>)"
    }
    data object RdMissing : PidOptionsCaptureResult
    data class Failed(val message: String, val errCode: String? = null) : PidOptionsCaptureResult
    data object Cancelled : PidOptionsCaptureResult
}

interface BiometricClient {
    suspend fun capture(
        config: BiometricCaptureConfig = BiometricCaptureConfig(),
        onState: (BiometricCaptureState) -> Unit = {},
    ): BiometricCaptureState

    suspend fun captureWithPidOptions(pidOptionsXml: String): PidOptionsCaptureResult
}

class IntentBiometricClient(
    private val launch: suspend (Intent) -> ActivityResult?,
    private val installedDevices: () -> List<RdDeviceSpec> = { RdDeviceRegistry.devices },
) : BiometricClient {
    override suspend fun capture(
        config: BiometricCaptureConfig,
        onState: (BiometricCaptureState) -> Unit,
    ): BiometricCaptureState {
        fun emit(state: BiometricCaptureState): BiometricCaptureState {
            onState(state)
            return state
        }

        emit(BiometricCaptureState.Checking)
        val candidates = resolveCandidates(config)
        if (candidates.isEmpty()) {
            return emit(BiometricCaptureState.NoRdApp(RdDeviceRegistry.devices.filter {
                config.requiredLevel == null || it.level == config.requiredLevel
            }))
        }

        var lastFailure: BiometricCaptureState? = null
        for (device in candidates) {
            if (config.requiredLevel != null && device.level != config.requiredLevel) {
                lastFailure = BiometricCaptureState.Failed("Device ${device.name} does not meet ${config.requiredLevel} requirement.")
                continue
            }
            try {
                val infoResult = launch(Intent(RdServiceDiscovery.ACTION_INFO).setPackage(device.packageName))
                    ?: return emit(BiometricCaptureState.Failed("Biometric capture unavailable."))
                if (infoResult.resultCode != Activity.RESULT_OK) {
                    return emit(BiometricCaptureState.Cancelled)
                }

                val serviceInfo = PidXmlParser.parseRdServiceInfo(
                    infoResult.data?.getStringExtra(EXTRA_RD_SERVICE_INFO),
                )
                val deviceInfo = PidXmlParser.parseDeviceInfo(
                    infoResult.data?.getStringExtra(EXTRA_DEVICE_INFO),
                )
                val status = serviceInfo?.status ?: "UNKNOWN"
                if (status != "READY" || deviceInfo == null) {
                    lastFailure = if (status == "NOTREADY") {
                        BiometricCaptureState.DeviceNotConnected(device)
                    } else {
                        BiometricCaptureState.NotReady(device, status)
                    }
                    continue
                }

                emit(BiometricCaptureState.Ready(device, deviceInfo))
                emit(BiometricCaptureState.Capturing(device))

                val pidOptionsXml = PidOptionsBuilder.buildXml(config.options)
                val captureIntent = Intent(RdServiceDiscovery.ACTION_CAPTURE)
                    .setPackage(device.packageName)
                    .putExtra(EXTRA_PID_OPTIONS, pidOptionsXml)
                val captureResult = launch(captureIntent)
                    ?: return emit(BiometricCaptureState.Failed("Biometric capture unavailable."))
                if (captureResult.resultCode != Activity.RESULT_OK) {
                    return emit(BiometricCaptureState.Cancelled)
                }

                val parsed = PidXmlParser.parsePidData(
                    captureResult.data?.getStringExtra(EXTRA_PID_DATA),
                    minQuality = config.minQuality,
                )
                return emit(
                    when (parsed) {
                        is PidParseOutcome.Success -> BiometricCaptureState.Captured(device, parsed.data)
                        is PidParseOutcome.PoorQuality -> BiometricCaptureState.QualityTooLow(
                            device,
                            parsed.qScore,
                            config.minQuality,
                        )
                        is PidParseOutcome.Timeout -> BiometricCaptureState.Failed(
                            "Capture timed out.",
                            parsed.errCode,
                        )
                        is PidParseOutcome.RdNotReady -> BiometricCaptureState.NotReady(device, parsed.errCode)
                        is PidParseOutcome.Failed -> BiometricCaptureState.Failed(
                            parsed.errInfo ?: "Fingerprint capture failed.",
                            parsed.errCode,
                        )
                        PidParseOutcome.Malformed -> BiometricCaptureState.Failed("Invalid biometric capture response.")
                    },
                )
            } catch (_: ActivityNotFoundException) {
                continue
            } catch (_: SecurityException) {
                lastFailure = BiometricCaptureState.Failed("Cannot access ${device.rdServiceAppName}.")
            }
        }
        return emit(lastFailure ?: BiometricCaptureState.NoRdApp(candidates))
    }

    override suspend fun captureWithPidOptions(pidOptionsXml: String): PidOptionsCaptureResult {
        var lastFailure: PidOptionsCaptureResult? = null
        for (device in installedDevices()) {
            try {
                val infoResult = launch(Intent(RdServiceDiscovery.ACTION_INFO).setPackage(device.packageName))
                    ?: return PidOptionsCaptureResult.Failed("Biometric capture unavailable.")
                if (infoResult.resultCode != Activity.RESULT_OK) return PidOptionsCaptureResult.Cancelled

                val serviceInfo = PidXmlParser.parseRdServiceInfo(
                    infoResult.data?.getStringExtra(EXTRA_RD_SERVICE_INFO),
                )
                val deviceInfo = PidXmlParser.parseDeviceInfo(
                    infoResult.data?.getStringExtra(EXTRA_DEVICE_INFO),
                )
                if (serviceInfo?.status != "READY" || deviceInfo == null) {
                    lastFailure = PidOptionsCaptureResult.Failed("${device.rdServiceAppName} is not ready.")
                    continue
                }

                val captureResult = launch(
                    Intent(RdServiceDiscovery.ACTION_CAPTURE)
                        .setPackage(device.packageName)
                        .putExtra(EXTRA_PID_OPTIONS, pidOptionsXml),
                ) ?: return PidOptionsCaptureResult.Failed("Biometric capture unavailable.")
                if (captureResult.resultCode != Activity.RESULT_OK) return PidOptionsCaptureResult.Cancelled

                val rawPid = captureResult.data?.getStringExtra(EXTRA_PID_DATA)
                return when (val parsed = PidXmlParser.parsePidData(rawPid, minQuality = 0)) {
                    is PidParseOutcome.Success -> PidOptionsCaptureResult.Captured(parsed.data.pidData)
                    is PidParseOutcome.PoorQuality -> PidOptionsCaptureResult.Failed("Fingerprint quality too low.")
                    is PidParseOutcome.Timeout -> PidOptionsCaptureResult.Failed("Capture timed out.", parsed.errCode)
                    is PidParseOutcome.RdNotReady -> PidOptionsCaptureResult.Failed("${device.rdServiceAppName} is not ready.", parsed.errCode)
                    is PidParseOutcome.Failed -> PidOptionsCaptureResult.Failed(
                        parsed.errInfo ?: "Fingerprint capture failed.",
                        parsed.errCode,
                    )
                    PidParseOutcome.Malformed -> PidOptionsCaptureResult.Failed("Invalid biometric capture response.")
                }
            } catch (_: ActivityNotFoundException) {
                continue
            } catch (_: SecurityException) {
                lastFailure = PidOptionsCaptureResult.Failed("Cannot access ${device.rdServiceAppName}.")
            }
        }
        return lastFailure ?: PidOptionsCaptureResult.RdMissing
    }

    private fun resolveCandidates(config: BiometricCaptureConfig): List<RdDeviceSpec> {
        val preferred = config.preferredDeviceId?.let(RdDeviceRegistry::byId)
        if (preferred != null) return listOf(preferred)
        return installedDevices()
    }

    companion object {
        const val EXTRA_RD_SERVICE_INFO = "RD_SERVICE_INFO"
        const val EXTRA_DEVICE_INFO = "DEVICE_INFO"
        const val EXTRA_PID_OPTIONS = "PID_OPTIONS"
        const val EXTRA_PID_DATA = "PID_DATA"
    }
}
