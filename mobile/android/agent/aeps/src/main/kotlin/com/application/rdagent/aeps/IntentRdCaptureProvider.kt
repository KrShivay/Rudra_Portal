package com.application.rdagent.aeps

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Intent
import androidx.activity.result.ActivityResult
import com.application.rdagent.common.aeps.RdCaptureOutcome
import com.application.rdagent.common.aeps.RdCaptureProvider
import com.application.rdagent.common.aeps.RdCaptureResult
import com.application.rdagent.common.aeps.RdDeviceInfo
import com.application.rdagent.common.aeps.RdDeviceProfile
import com.application.rdagent.common.aeps.RdPidOptionsCaptureProvider
import com.application.rdagent.common.aeps.RdPidOptionsOutcome
import dev.rd.kit.biometric.IntentBiometricClient
import dev.rd.kit.biometric.PidOptionsBuilder
import dev.rd.kit.biometric.PidOptionsRequest
import dev.rd.kit.biometric.PidParseOutcome
import dev.rd.kit.biometric.PidXmlParser
import dev.rd.kit.biometric.RdServiceDiscovery

class IntentRdCaptureProvider(
    private val langProvider: () -> String,
    private val launch: suspend (Intent) -> ActivityResult?,
) : RdCaptureProvider, RdPidOptionsCaptureProvider {
    constructor(launch: suspend (Intent) -> ActivityResult?) : this({ "en" }, launch)

    override suspend fun capture(profile: RdDeviceProfile, wadh: String?): RdCaptureOutcome {
        val lang = langProvider()
        return try {
            val info = launch(Intent(RdServiceDiscovery.ACTION_INFO).setPackage(profile.packageName))
                ?: return RdCaptureOutcome.Failed(AepsStrings.rdCaptureUnavailable(lang))
            if (info.resultCode != Activity.RESULT_OK) return RdCaptureOutcome.Cancelled

            val status = PidXmlParser.parseRdServiceInfo(
                info.data?.getStringExtra(IntentBiometricClient.EXTRA_RD_SERVICE_INFO),
            )?.status
            val device = parseDeviceInfo(
                info.data?.getStringExtra(IntentBiometricClient.EXTRA_DEVICE_INFO),
            )
            if (status != "READY" || device == null) {
                return RdCaptureOutcome.Failed(AepsStrings.rdServiceNotReady(profile.rdServiceAppName, lang))
            }

            val capture = launch(buildCaptureIntent(profile, wadh))
                ?: return RdCaptureOutcome.Failed(AepsStrings.rdCaptureUnavailable(lang))
            if (capture.resultCode != Activity.RESULT_OK) return RdCaptureOutcome.Cancelled
            parsePidData(capture.data?.getStringExtra(IntentBiometricClient.EXTRA_PID_DATA), profile, lang)
        } catch (_: ActivityNotFoundException) {
            RdCaptureOutcome.Failed(AepsStrings.rdServiceMissing(profile.rdServiceAppName, lang))
        } catch (_: SecurityException) {
            RdCaptureOutcome.Failed(AepsStrings.rdServiceInaccessible(profile.rdServiceAppName, lang))
        }
    }

    /** Registration capture: the server supplies the PID options; tries each supported RD service. */
    override suspend fun captureWithPidOptions(pidOptions: String): RdPidOptionsOutcome {
        val lang = langProvider()
        var lastFailure: RdPidOptionsOutcome? = null
        for (profile in RdDeviceProfile.entries) {
            try {
                val info = launch(Intent(RdServiceDiscovery.ACTION_INFO).setPackage(profile.packageName))
                    ?: return RdPidOptionsOutcome.Failed(AepsStrings.rdCaptureUnavailable(lang))
                if (info.resultCode != Activity.RESULT_OK) return RdPidOptionsOutcome.Cancelled
                val status = PidXmlParser.parseRdServiceInfo(
                    info.data?.getStringExtra(IntentBiometricClient.EXTRA_RD_SERVICE_INFO),
                )?.status
                val device = parseDeviceInfo(
                    info.data?.getStringExtra(IntentBiometricClient.EXTRA_DEVICE_INFO),
                )
                if (status != "READY" || device == null) {
                    lastFailure = RdPidOptionsOutcome.Failed(AepsStrings.rdServiceNotReady(profile.rdServiceAppName, lang))
                    continue
                }
                val capture = launch(
                    Intent(RdServiceDiscovery.ACTION_CAPTURE)
                        .setPackage(profile.packageName)
                        .putExtra(IntentBiometricClient.EXTRA_PID_OPTIONS, pidOptions),
                ) ?: return RdPidOptionsOutcome.Failed(AepsStrings.rdCaptureUnavailable(lang))
                if (capture.resultCode != Activity.RESULT_OK) return RdPidOptionsOutcome.Cancelled
                return when (val parsed = parsePidData(
                    capture.data?.getStringExtra(IntentBiometricClient.EXTRA_PID_DATA),
                    profile,
                    lang,
                )) {
                    is RdCaptureOutcome.Success -> RdPidOptionsOutcome.Captured(parsed.result.pidData)
                    is RdCaptureOutcome.Failed -> RdPidOptionsOutcome.Failed(parsed.message)
                    RdCaptureOutcome.Cancelled -> RdPidOptionsOutcome.Cancelled
                }
            } catch (_: ActivityNotFoundException) {
                continue
            } catch (_: SecurityException) {
                lastFailure = RdPidOptionsOutcome.Failed(AepsStrings.rdServiceInaccessible(profile.rdServiceAppName, lang))
            }
        }
        return lastFailure ?: RdPidOptionsOutcome.RdMissing
    }

    companion object {
        internal fun buildCaptureIntent(profile: RdDeviceProfile, wadh: String?): Intent {
            val xml = PidOptionsBuilder.buildXml(PidOptionsRequest(wadh = wadh))
            return Intent(RdServiceDiscovery.ACTION_CAPTURE)
                .setPackage(profile.packageName)
                .putExtra(IntentBiometricClient.EXTRA_PID_OPTIONS, xml)
        }

        internal fun parseDeviceInfo(xml: String?): RdDeviceAttributes? =
            PidXmlParser.parseDeviceInfo(xml)?.let {
                RdDeviceAttributes(it.dpId, it.rdsId, it.mi, it.dc)
            }

        internal fun parsePidData(xml: String?, profile: RdDeviceProfile, lang: String = "en"): RdCaptureOutcome {
            val malformed = RdCaptureOutcome.Failed(AepsStrings.rdInvalidCapture(lang))
            return when (val parsed = PidXmlParser.parsePidData(xml, minQuality = 0)) {
                is PidParseOutcome.Success -> {
                    val data = parsed.data
                    val score = data.qScore ?: return malformed
                    RdCaptureOutcome.Success(
                        RdCaptureResult(
                            data.pidData,
                            RdDeviceInfo(
                                data.deviceInfo.dpId,
                                data.deviceInfo.rdsId,
                                data.deviceInfo.mi,
                                data.deviceInfo.dc,
                                profile,
                                score,
                            ),
                        ),
                    )
                }
                is PidParseOutcome.Failed -> {
                    val code = parsed.errCode?.toIntOrNull() ?: return malformed
                    RdCaptureOutcome.Failed(parsed.errInfo ?: AepsStrings.rdCaptureFailed(code, lang))
                }
                is PidParseOutcome.Timeout -> {
                    val code = parsed.errCode.toIntOrNull() ?: 700
                    RdCaptureOutcome.Failed(parsed.errInfo ?: AepsStrings.rdCaptureFailed(code, lang))
                }
                is PidParseOutcome.RdNotReady -> {
                    val code = parsed.errCode.toIntOrNull() ?: 710
                    RdCaptureOutcome.Failed(parsed.errInfo ?: AepsStrings.rdCaptureFailed(code, lang))
                }
                is PidParseOutcome.PoorQuality, PidParseOutcome.Malformed -> malformed
            }
        }
    }
}

internal data class RdDeviceAttributes(val dpId: String, val rdsId: String, val mi: String, val dc: String)
