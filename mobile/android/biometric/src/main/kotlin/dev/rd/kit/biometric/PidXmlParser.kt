package dev.rd.kit.biometric

import android.util.Xml
import java.io.IOException
import java.io.StringReader
import org.xmlpull.v1.XmlPullParser
import org.xmlpull.v1.XmlPullParserException

data class ParsedRdServiceInfo(
    val status: String,
    val info: String,
    val matchedDevice: RdDeviceSpec?,
)

data class ParsedDeviceInfo(
    val dpId: String,
    val rdsId: String,
    val rdsVer: String?,
    val mi: String,
    val mc: String?,
    val dc: String,
)

data class PidDataSuccess(
    val pidData: String,
    val qScore: Int?,
    val nmPoints: Int?,
    val fCount: Int?,
    val deviceInfo: ParsedDeviceInfo,
    val hasSkey: Boolean,
    val hasHmac: Boolean,
    val hasData: Boolean,
) {
    override fun toString(): String =
        "PidDataSuccess(pidData=<redacted>, qScore=$qScore, deviceInfo=$deviceInfo)"
}

sealed interface PidParseOutcome {
    data class Success(val data: PidDataSuccess) : PidParseOutcome
    data class Timeout(val errCode: String, val errInfo: String? = null) : PidParseOutcome
    data class RdNotReady(val errCode: String, val errInfo: String? = null) : PidParseOutcome
    data class PoorQuality(val qScore: Int) : PidParseOutcome
    data class Failed(val errCode: String?, val errInfo: String?) : PidParseOutcome
    data object Malformed : PidParseOutcome
}

object PidXmlParser {
    private val UNSAFE_ERR_INFO_REGEX = Regex("[<>\\r\\n]")
    private val ERR_CODE_REGEX = Regex("^\\d{1,5}$")
    private val QSCORE_REGEX = Regex("^(?:\\d{1,2}|100)$")

    fun parseRdServiceInfo(xml: String?): ParsedRdServiceInfo? {
        var status: String? = null
        var info = ""
        val valid = readXml(xml, "RDService") { event, parser ->
            if (event == XmlPullParser.START_TAG && parser.depth == 1) {
                status = parser.attr("status")?.trim()?.uppercase()?.takeIf { it.isNotEmpty() }
                info = parser.attr("info") ?: ""
            }
        }
        val resolvedStatus = status?.takeIf { valid } ?: return null
        return ParsedRdServiceInfo(
            status = resolvedStatus,
            info = info,
            matchedDevice = RdDeviceRegistry.matchByInfo(info),
        )
    }

    fun parseDeviceInfo(xml: String?): ParsedDeviceInfo? {
        var device: ParsedDeviceInfo? = null
        val valid = readXml(xml, "DeviceInfo") { event, parser ->
            if (event == XmlPullParser.START_TAG && parser.depth == 1) {
                device = parser.readDeviceInfo()
            }
        }
        return device.takeIf { valid }
    }

    fun parsePidData(xml: String?, minQuality: Int = 40): PidParseOutcome {
        if (xml.isNullOrBlank()) return PidParseOutcome.Malformed
        var responseCount = 0
        var errCode: String? = null
        var rawErrInfo: String? = null
        var qScoreRaw: String? = null
        var nmPoints: Int? = null
        var fCount: Int? = null
        var device: ParsedDeviceInfo? = null
        var hasSkey = false
        var hasHmac = false
        var hasData = false
        val payloads = mutableListOf<String>()
        var currentPayloadTag: String? = null
        val currentText = StringBuilder()

        val valid = readXml(xml, "PidData") { event, parser ->
            when (event) {
                XmlPullParser.START_TAG -> {
                    if (parser.depth == 2) {
                        when (parser.name) {
                            "Resp" -> {
                                responseCount++
                                errCode = parser.attr("errCode")?.trim()
                                rawErrInfo = parser.attr("errInfo")
                                qScoreRaw = parser.attr("qScore")?.trim()
                                nmPoints = parser.attr("nmPoints")?.trim()?.toIntOrNull()
                                fCount = parser.attr("fCount")?.trim()?.toIntOrNull()
                            }
                            "DeviceInfo" -> device = parser.readDeviceInfo()
                            "Skey", "Hmac", "Data" -> {
                                currentPayloadTag = parser.name
                                currentText.setLength(0)
                            }
                        }
                    }
                }
                XmlPullParser.TEXT -> {
                    if (currentPayloadTag != null) {
                        currentText.append(parser.text ?: "")
                    }
                }
                XmlPullParser.END_TAG -> {
                    if (parser.depth == 2 && parser.name == currentPayloadTag) {
                        val trimmed = currentText.toString().trim()
                        if (trimmed.isNotEmpty()) {
                            payloads += trimmed
                            when (currentPayloadTag) {
                                "Skey" -> hasSkey = true
                                "Hmac" -> hasHmac = true
                                "Data" -> hasData = true
                            }
                        }
                        currentPayloadTag = null
                    }
                }
            }
        }

        if (!valid || responseCount != 1) return PidParseOutcome.Malformed
        val code = errCode ?: return PidParseOutcome.Malformed
        if (!ERR_CODE_REGEX.matches(code)) return PidParseOutcome.Malformed

        if (code == "700") return PidParseOutcome.Timeout(code, sanitizeErrInfo(rawErrInfo, payloads))
        if (code == "710" || code == "720" || code == "740") {
            return PidParseOutcome.RdNotReady(code, sanitizeErrInfo(rawErrInfo, payloads))
        }
        if (code != "0") {
            val sanitizedInfo = sanitizeErrInfo(rawErrInfo, payloads)
            return PidParseOutcome.Failed(code, sanitizedInfo)
        }

        val qScore = if (qScoreRaw.isNullOrEmpty()) {
            null
        } else {
            if (!QSCORE_REGEX.matches(qScoreRaw!!)) return PidParseOutcome.Malformed
            qScoreRaw!!.toInt()
        }
        if (qScore != null && qScore < minQuality) {
            return PidParseOutcome.PoorQuality(qScore)
        }

        val resolvedDevice = device ?: return PidParseOutcome.Malformed
        return PidParseOutcome.Success(
            PidDataSuccess(
                pidData = xml,
                qScore = qScore,
                nmPoints = nmPoints,
                fCount = fCount,
                deviceInfo = resolvedDevice,
                hasSkey = hasSkey,
                hasHmac = hasHmac,
                hasData = hasData,
            ),
        )
    }

    private fun sanitizeErrInfo(diagnostic: String?, payloads: List<String>): String? {
        if (diagnostic.isNullOrEmpty()) return null
        if (diagnostic.length > 160 || UNSAFE_ERR_INFO_REGEX.containsMatchIn(diagnostic)) return null
        if (payloads.any { payload -> diagnostic.contains(payload) }) return null
        return diagnostic
    }

    private fun readXml(
        xml: String?,
        root: String,
        onEvent: (Int, XmlPullParser) -> Unit,
    ): Boolean {
        if (xml.isNullOrBlank()) return false
        return try {
            val parser = Xml.newPullParser()
            parser.setInput(StringReader(xml.trim()))
            var rootSeen = false
            var rootClosed = false
            while (parser.eventType != XmlPullParser.END_DOCUMENT) {
                val token = parser.nextToken()
                when (token) {
                    XmlPullParser.DOCDECL -> return false
                    XmlPullParser.START_TAG -> {
                        if (parser.depth == 1) {
                            if (rootSeen || parser.name != root) return false
                            rootSeen = true
                        }
                        onEvent(token, parser)
                    }
                    XmlPullParser.TEXT -> onEvent(token, parser)
                    XmlPullParser.END_TAG -> {
                        onEvent(token, parser)
                        if (parser.depth == 1) rootClosed = true
                    }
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

    private fun XmlPullParser.readDeviceInfo(): ParsedDeviceInfo? {
        val dpId = attr("dpId")?.takeIf { it.isNotEmpty() } ?: return null
        val rdsId = attr("rdsId")?.takeIf { it.isNotEmpty() } ?: return null
        val mi = attr("mi")?.takeIf { it.isNotEmpty() } ?: return null
        val dc = attr("dc")?.takeIf { it.isNotEmpty() } ?: return null
        return ParsedDeviceInfo(
            dpId = dpId,
            rdsId = rdsId,
            rdsVer = attr("rdsVer"),
            mi = mi,
            mc = attr("mc"),
            dc = dc,
        )
    }

    private fun XmlPullParser.attr(name: String): String? = getAttributeValue(null, name)
}
