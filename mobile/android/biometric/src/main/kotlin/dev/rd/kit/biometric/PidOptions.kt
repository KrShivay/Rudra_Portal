package dev.rd.kit.biometric

import android.util.Xml
import java.io.StringWriter

data class PidOptionsRequest(
    val fCount: Int = 1,
    val fType: Int = 2,
    val iCount: Int = 0,
    val pCount: Int = 0,
    val format: Int = 0,
    val pidVer: String = "2.0",
    val timeoutMs: Int = 10_000,
    val env: String = "P",
    val wadh: String? = null,
    val posh: String = "UNKNOWN",
)

object PidOptionsBuilder {
    fun buildXml(request: PidOptionsRequest = PidOptionsRequest()): String {
        val output = StringWriter()
        Xml.newSerializer().apply {
            setOutput(output)
            startTag(null, "PidOptions")
            attribute(null, "ver", "1.0")
            startTag(null, "Opts")
            attribute(null, "fCount", request.fCount.toString())
            attribute(null, "fType", request.fType.toString())
            attribute(null, "iCount", request.iCount.toString())
            attribute(null, "pCount", request.pCount.toString())
            attribute(null, "format", request.format.toString())
            attribute(null, "pidVer", request.pidVer)
            attribute(null, "timeout", request.timeoutMs.toString())
            attribute(null, "env", request.env)
            if (!request.wadh.isNullOrBlank()) {
                attribute(null, "wadh", request.wadh)
            }
            attribute(null, "posh", request.posh)
            endTag(null, "Opts")
            endTag(null, "PidOptions")
            flush()
        }
        return output.toString()
    }
}
