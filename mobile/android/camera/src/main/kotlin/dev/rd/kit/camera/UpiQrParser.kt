package dev.rd.kit.camera

import java.net.URLDecoder
import kotlinx.serialization.Serializable

@Serializable
data class UpiQrResult(
    val pa: String,
    val pn: String? = null,
    val am: String? = null,
    val cu: String? = null,
    val tn: String? = null,
    val tr: String? = null,
    val mc: String? = null,
    val rawData: String,
) {
    override fun toString(): String = "UpiQrResult(<redacted>)"
}

object UpiQrParser {
    fun parse(rawData: String?): UpiQrResult? {
        val raw = rawData?.trim().orEmpty()
        if (!raw.startsWith("upi://pay", ignoreCase = true)) return null
        val query = raw.substringAfter('?', missingDelimiterValue = "")
        if (query.isEmpty()) return null

        val params = mutableMapOf<String, String>()
        for (pair in query.split('&')) {
            if (pair.isEmpty()) continue
            val key = pair.substringBefore('=').lowercase()
            val value = pair.substringAfter('=', "").let {
                runCatching { URLDecoder.decode(it, "UTF-8") }.getOrDefault(it)
            }
            if (key.isNotEmpty() && value.isNotEmpty()) {
                params[key] = value
            }
        }
        val pa = params["pa"] ?: return null
        return UpiQrResult(
            pa = pa,
            pn = params["pn"],
            am = params["am"],
            cu = params["cu"],
            tn = params["tn"],
            tr = params["tr"],
            mc = params["mc"],
            rawData = raw,
        )
    }
}

object OcrExtractor {
    fun extract(text: String, kind: OcrExtractorKind, customRegex: String? = null): String? = when (kind) {
        OcrExtractorKind.PAN -> PanCardParser.extractPANNumber(text)
        OcrExtractorKind.REGEX -> {
            val pattern = customRegex?.takeIf { it.isNotBlank() } ?: return null
            runCatching { Regex(pattern).find(text)?.value }.getOrNull()
        }
    }
}
