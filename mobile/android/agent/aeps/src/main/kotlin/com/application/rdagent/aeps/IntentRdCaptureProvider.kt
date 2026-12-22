package com.application.rdagent.aeps

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Intent
import android.util.Xml
import androidx.activity.result.ActivityResult
import com.application.rdagent.common.aeps.RdCaptureOutcome
import com.application.rdagent.common.aeps.RdCaptureProvider
import com.application.rdagent.common.aeps.RdCaptureResult
import com.application.rdagent.common.aeps.RdDeviceInfo
import com.application.rdagent.common.aeps.RdDeviceProfile
import com.application.rdagent.common.aeps.RdPidOptionsCaptureProvider
import com.application.rdagent.common.aeps.RdPidOptionsOutcome
import java.io.IOException
import java.io.StringReader
import java.io.StringWriter
import org.xmlpull.v1.XmlPullParser
import org.xmlpull.v1.XmlPullParserException

class IntentRdCaptureProvider(
    private val langProvider: () -> String,
    private val launch: suspend (Intent) -> ActivityResult?,
) : RdCaptureProvider, RdPidOptionsCaptureProvider {
    constructor(launch: suspend (Intent) -> ActivityResult?) : this({ "en" }, launch)
    override suspend fun capture(profile: RdDeviceProfile, wadh: String?): RdCaptureOutcome {
        val lang = langProvider()
        return try {
            val info = launch(Intent(ACTION_INFO).setPackage(profile.packageName))
                ?: return RdCaptureOutcome.Failed(AepsStrings.rdCaptureUnavailable(lang))
            if (info.resultCode != Activity.RESULT_OK) return RdCaptureOutcome.Cancelled

            val status = parseRdServiceStatus(info.data?.getStringExtra(EXTRA_RD_SERVICE_INFO))
            val device = parseDeviceInfo(info.data?.getStringExtra(EXTRA_DEVICE_INFO))
            if (status != "READY" || device == null) {
                return RdCaptureOutcome.Failed(AepsStrings.rdServiceNotReady(profile.rdServiceAppName, lang))
            }

            val capture = launch(buildCaptureIntent(profile, wadh))
                ?: return RdCaptureOutcome.Failed(AepsStrings.rdCaptureUnavailable(lang))
            if (capture.resultCode != Activity.RESULT_OK) return RdCaptureOutcome.Cancelled
            parsePidData(capture.data?.getStringExtra(EXTRA_PID_DATA), profile, lang)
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
                val info = launch(Intent(ACTION_INFO).setPackage(profile.packageName))
                    ?: return RdPidOptionsOutcome.Failed(AepsStrings.rdCaptureUnavailable(lang))
                if (info.resultCode != Activity.RESULT_OK) return RdPidOptionsOutcome.Cancelled
                val status = parseRdServiceStatus(info.data?.getStringExtra(EXTRA_RD_SERVICE_INFO))
                val device = parseDeviceInfo(info.data?.getStringExtra(EXTRA_DEVICE_INFO))
                if (status != "READY" || device == null) {
                    lastFailure = RdPidOptionsOutcome.Failed(AepsStrings.rdServiceNotReady(profile.rdServiceAppName, lang))
                    continue
                }
                val capture = launch(
                    Intent(ACTION_CAPTURE).setPackage(profile.packageName).putExtra(EXTRA_PID_OPTIONS, pidOptions),
                ) ?: return RdPidOptionsOutcome.Failed(AepsStrings.rdCaptureUnavailable(lang))
                if (capture.resultCode != Activity.RESULT_OK) return RdPidOptionsOutcome.Cancelled
                return when (val parsed = parsePidData(capture.data?.getStringExtra(EXTRA_PID_DATA), profile, lang)) {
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
        private const val ACTION_INFO = "in.gov.uidai.rdservice.fp.INFO"
        private const val ACTION_CAPTURE = "in.gov.uidai.rdservice.fp.CAPTURE"
        private const val EXTRA_RD_SERVICE_INFO = "RD_SERVICE_INFO"
        private const val EXTRA_DEVICE_INFO = "DEVICE_INFO"
        private const val EXTRA_PID_OPTIONS = "PID_OPTIONS"
        private const val EXTRA_PID_DATA = "PID_DATA"

        internal fun buildCaptureIntent(profile: RdDeviceProfile, wadh: String?): Intent {
            val output = StringWriter()
            Xml.newSerializer().apply {
                setOutput(output)
                startTag(null, "PidOptions")
                attribute(null, "ver", "1.0")
                startTag(null, "Opts")
                attribute(null, "fCount", "1")
                attribute(null, "fType", "2")
                attribute(null, "iCount", "0")
                attribute(null, "pCount", "0")
                attribute(null, "format", "0")
                attribute(null, "pidVer", "2.0")
                attribute(null, "timeout", "10000")
                attribute(null, "env", "P")
                if (!wadh.isNullOrBlank()) attribute(null, "wadh", wadh)
                attribute(null, "posh", "UNKNOWN")
                endTag(null, "Opts")
                endTag(null, "PidOptions")
                flush()
            }
            return Intent(ACTION_CAPTURE)
                .setPackage(profile.packageName)
                .putExtra(EXTRA_PID_OPTIONS, output.toString())
        }

        private fun parseRdServiceStatus(xml: String?): String? {
            var status: String? = null
            val validXml = readXml(xml, "RDService") { element ->
                if (element.depth == 1) status = element.attribute("status")
            }
            return status.takeIf { validXml }
        }

        internal fun parseDeviceInfo(xml: String?): RdDeviceAttributes? {
            var device: RdDeviceAttributes? = null
            val validXml = readXml(xml, "DeviceInfo") { element ->
                if (element.depth == 1) device = element.readDeviceAttributes()
            }
            return device.takeIf { validXml }
        }

        internal fun parsePidData(xml: String?, profile: RdDeviceProfile, lang: String = "en"): RdCaptureOutcome {
            val malformed = RdCaptureOutcome.Failed(AepsStrings.rdInvalidCapture(lang))
            if (xml.isNullOrBlank()) return malformed
            var responseSeen = false
            var errCode: Int? = null
            var errInfo: String? = null
            var qScore: Int? = null
            var device: RdDeviceAttributes? = null
            val validXml = readXml(xml, "PidData") { element ->
                if (element.depth == 2) {
                    when (element.name) {
                        "Resp" -> {
                            require(!responseSeen)
                            responseSeen = true
                            errCode = element.attribute("errCode")?.toIntOrNull()
                            errInfo = element.attribute("errInfo")
                            qScore = element.attribute("qScore")?.toIntOrNull()
                        }
                        "DeviceInfo" -> device = element.readDeviceAttributes()
                    }
                }
            }
            val code = errCode ?: return malformed
            if (!validXml) return malformed
            if (code != 0) return RdCaptureOutcome.Failed(errInfo ?: AepsStrings.rdCaptureFailed(code, lang))

            val info = device ?: return malformed
            val score = qScore?.takeIf { it in 0..100 } ?: return malformed
            return RdCaptureOutcome.Success(
                RdCaptureResult(xml, RdDeviceInfo(info.dpId, info.rdsId, info.mi, info.dc, profile, score)),
            )
        }

        private fun readXml(xml: String?, root: String, onStartTag: (XmlPullParser) -> Unit): Boolean {
            if (xml.isNullOrBlank()) return false
            return try {
                val parser = Xml.newPullParser()
                parser.setInput(StringReader(xml.trim()))
                var rootSeen = false
                var rootClosed = false
                while (parser.eventType != XmlPullParser.END_DOCUMENT) {
                    when (parser.nextToken()) {
                        XmlPullParser.DOCDECL -> return false
                        XmlPullParser.START_TAG -> {
                            if (parser.depth == 1) {
                                if (rootSeen || parser.name != root) return false
                                rootSeen = true
                            }
                            onStartTag(parser)
                        }
                        // A truncated document must not pass: require the root's own end tag.
                        XmlPullParser.END_TAG -> if (parser.depth == 1) rootClosed = true
                    }
                }
                rootSeen && rootClosed
            } catch (_: XmlPullParserException) {
                false
            } catch (_: IOException) {
                false
            } catch (_: IllegalArgumentException) {
                false
            }
        }

        private fun XmlPullParser.readDeviceAttributes(): RdDeviceAttributes? {
            return RdDeviceAttributes(
                dpId = attribute("dpId") ?: return null,
                rdsId = attribute("rdsId") ?: return null,
                mi = attribute("mi") ?: return null,
                dc = attribute("dc") ?: return null,
            )
        }

        private fun XmlPullParser.attribute(name: String): String? =
            getAttributeValue(null, name)?.takeIf { it.isNotBlank() }
    }
}

internal data class RdDeviceAttributes(val dpId: String, val rdsId: String, val mi: String, val dc: String)
