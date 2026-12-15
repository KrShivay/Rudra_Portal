package dev.rd.onboarding.context

import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.roundToLong
import kotlin.math.sin
import kotlin.math.sqrt

internal object DeviceContextFormatter {
    private val androidIdInvalid = Regex("[^A-Za-z0-9_-]")
    private val hexDigits = "0123456789ABCDEF"

    fun sanitizeAndroidId(raw: String?): String {
        val clean = raw.orEmpty().replace(androidIdInvalid, "").take(64)
        return clean.ifEmpty { "unknown" }
    }

    fun isContextText(value: String): Boolean {
        var i = 0
        while (i < value.length) {
            val cp = value.codePointAt(i)
            if (Character.isISOControl(cp) || Character.getType(cp) == Character.CONTROL.toInt()) {
                return false
            }
            val script = Character.UnicodeScript.of(cp)
            val allowed = script == Character.UnicodeScript.LATIN ||
                script == Character.UnicodeScript.COMMON ||
                script == Character.UnicodeScript.INHERITED
            if (!allowed) return false
            i += Character.charCount(cp)
        }
        return true
    }

    fun sanitizeContextText(raw: String?, maxLen: Int): String? {
        val trimmed = raw?.trim()?.takeIf { it.isNotEmpty() } ?: return null
        val capped = trimmed.take(maxLen)
        return capped.takeIf(::isContextText)
    }

    fun sanitizeGeocode(raw: GeocodeInfoDto?): GeocodeInfoDto? {
        if (raw == null) return null
        val subLocality = sanitizeContextText(raw.subLocality, 500)
        val locality = sanitizeContextText(raw.locality, 500)
        val district = sanitizeContextText(raw.district, 500)
        val state = sanitizeContextText(raw.state, 500)
        val pincode = sanitizeContextText(raw.pincode, 500)
        val country = sanitizeContextText(raw.country, 500)
        val line = sanitizeContextText(raw.line, 500) ?: listOfNotNull(
            subLocality,
            locality,
            district,
            state,
            pincode,
            country,
        ).joinToString(", ").takeIf { it.isNotEmpty() }?.take(500)
        val sanitized = GeocodeInfoDto(
            line = line,
            subLocality = subLocality,
            locality = locality,
            district = district,
            state = state,
            pincode = pincode,
            country = country,
        )
        return sanitized.takeIf {
            listOf(it.line, it.subLocality, it.locality, it.district, it.state, it.pincode, it.country)
                .any { field -> field != null }
        }
    }

    fun roundCoord6(value: Double): Double =
        (value * 1_000_000.0).roundToLong() / 1_000_000.0

    fun formatFixAt(epochMs: Long): String = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US).apply {
        timeZone = TimeZone.getTimeZone("UTC")
    }.format(Date(epochMs))

    fun percentEncode(value: String): String {
        val bytes = value.toByteArray(Charsets.UTF_8)
        val out = StringBuilder(bytes.size)
        for (byte in bytes) {
            val code = byte.toInt() and 0xFF
            if (isUnreserved(code)) {
                out.append(code.toChar())
            } else {
                out.append('%')
                out.append(hexDigits[(code ushr 4) and 0x0F])
                out.append(hexDigits[code and 0x0F])
            }
        }
        return out.toString()
    }

    fun truncatePercentEncoded(encoded: String, maxLen: Int): String {
        if (encoded.length <= maxLen) return encoded
        if (maxLen <= 0) return ""
        var end = maxLen
        if (end >= 1 && encoded[end - 1] == '%') {
            end -= 1
        } else if (end >= 2 && encoded[end - 2] == '%') {
            end -= 2
        }
        return encoded.substring(0, end)
    }

    fun formatAppHeader(
        packageName: String,
        versionName: String,
        versionCode: Long,
        sdkVersion: String,
    ): String = "$packageName@$versionName+$versionCode;sdk=$sdkVersion".take(200)

    fun formatDeviceHeader(manufacturer: String, model: String): String {
        val encManufacturer = percentEncode(manufacturer)
        val encModel = percentEncode(model)
        if (encManufacturer.length + 1 + encModel.length <= 200) {
            return "$encManufacturer;$encModel"
        }
        val mPart = truncatePercentEncoded(encManufacturer, minOf(encManufacturer.length, 99))
        val dPart = truncatePercentEncoded(encModel, 200 - 1 - mPart.length)
        return "$mPart;$dPart"
    }

    fun formatOsHeader(release: String, apiLevel: Int): String =
        "android;${release.ifBlank { apiLevel.toString() }};$apiLevel"

    fun formatNetworkHeader(type: String, carrier: String?): String =
        "$type;${carrier?.takeIf { it.isNotBlank() }?.let(::percentEncode).orEmpty()}"

    fun formatGeoHeader(fix: GeoFix): String {
        val lat = String.format(Locale.US, "%.6f", fix.latitude)
        val lon = String.format(Locale.US, "%.6f", fix.longitude)
        val mockFlag = if (fix.mock) 1 else 0
        return "$lat;$lon;${fix.accuracyM};${fix.fixEpochMs};$mockFlag;${fix.precision}"
    }

    fun formatGeoAddressHeader(line: String?): String? {
        val trimmed = line?.trim()?.takeIf { it.isNotEmpty() } ?: return null
        // Contract: max 500 chars after decoding.
        return percentEncode(trimmed.take(500))
    }

    fun buildHeaders(
        device: DeviceInfoDto,
        packageName: String,
        versionName: String,
        versionCode: Long,
        sdkVersion: String,
        os: OsInfoDto,
        network: NetworkInfoDto,
        fix: GeoFix?,
        geocode: GeocodeInfoDto?,
    ): Map<String, String> = buildMap {
        put(DeviceContextHeaders.DEVICE_ID, device.androidId)
        put(DeviceContextHeaders.INSTALL_ID, device.installId)
        put(DeviceContextHeaders.APP, formatAppHeader(packageName, versionName, versionCode, sdkVersion))
        put(DeviceContextHeaders.DEVICE, formatDeviceHeader(device.manufacturer, device.model))
        put(DeviceContextHeaders.OS, formatOsHeader(os.release, os.apiLevel))
        put(DeviceContextHeaders.NETWORK, formatNetworkHeader(network.type, network.carrier))
        if (fix != null) {
            put(DeviceContextHeaders.GEO, formatGeoHeader(fix))
        }
        formatGeoAddressHeader(geocode?.line)?.let { put(DeviceContextHeaders.GEO_ADDRESS, it) }
    }

    fun distanceMeters(lat1: Double, lon1: Double, lat2: Double, lon2: Double): Double {
        val earthRadiusM = 6_371_000.0
        val dLat = Math.toRadians(lat2 - lat1)
        val dLon = Math.toRadians(lon2 - lon1)
        val a = sin(dLat / 2) * sin(dLat / 2) +
            cos(Math.toRadians(lat1)) * cos(Math.toRadians(lat2)) *
            sin(dLon / 2) * sin(dLon / 2)
        return earthRadiusM * 2 * atan2(sqrt(a), sqrt(1 - a))
    }

    private fun isUnreserved(code: Int): Boolean =
        (code in 'A'.code..'Z'.code) ||
            (code in 'a'.code..'z'.code) ||
            (code in '0'.code..'9'.code) ||
            code == '-'.code ||
            code == '_'.code ||
            code == '.'.code ||
            code == '~'.code
}
