package dev.rd.kit.biometric

import dev.rd.kit.core.FieldKit
import dev.rd.kit.core.i18n.KitStrings
import java.util.Locale

object BiometricStrings {
    const val KEY_IDLE = "sdk.biometric.idle"
    const val KEY_CHECKING = "sdk.biometric.checking"
    const val KEY_NO_RD_STATUS = "sdk.biometric.noRdApp.status"
    const val KEY_NO_RD_BODY = "sdk.biometric.noRdApp.body"
    const val KEY_NO_RD_INSTALL = "sdk.biometric.noRdApp.install"
    const val KEY_NOT_CONNECTED_STATUS = "sdk.biometric.notConnected.status"
    const val KEY_NOT_CONNECTED_BODY = "sdk.biometric.notConnected.body"
    const val KEY_NOT_READY = "sdk.biometric.notReady"
    const val KEY_READY = "sdk.biometric.ready"
    const val KEY_CAPTURING = "sdk.biometric.capturing"
    const val KEY_QUALITY_TOO_LOW = "sdk.biometric.qualityTooLow"
    const val KEY_CAPTURED = "sdk.biometric.captured"
    const val KEY_CAPTURED_WITH_SCORE = "sdk.biometric.capturedWithScore"
    const val KEY_CANCELLED = "sdk.biometric.cancelled"
    const val KEY_ACTION_CAPTURE = "sdk.biometric.action.capture"
    const val KEY_ACTION_CAPTURE_AGAIN = "sdk.biometric.action.captureAgain"
    const val KEY_ACTION_RETRY = "sdk.biometric.action.retry"

    val en: Map<String, String> = mapOf(
        KEY_IDLE to "Connect your fingerprint scanner and tap Capture.",
        KEY_CHECKING to "Checking RD service",
        KEY_NO_RD_STATUS to "RD service not installed",
        KEY_NO_RD_BODY to "Install a supported UIDAI RD Service app before capturing.",
        KEY_NO_RD_INSTALL to "Install {appName}",
        KEY_NOT_CONNECTED_STATUS to "Scanner not connected",
        KEY_NOT_CONNECTED_BODY to "Connect {deviceName} via USB OTG and enable OTG in device settings.",
        KEY_NOT_READY to "RD service not ready ({status})",
        KEY_READY to "Ready: {deviceName}",
        KEY_CAPTURING to "Place finger on {deviceName}",
        KEY_QUALITY_TOO_LOW to "Low quality ({qScore}/{minQuality}). Reposition and retry.",
        KEY_CAPTURED to "Captured",
        KEY_CAPTURED_WITH_SCORE to "Captured (Quality {qScore}/100)",
        KEY_CANCELLED to "Capture cancelled",
        KEY_ACTION_CAPTURE to "Capture fingerprint",
        KEY_ACTION_CAPTURE_AGAIN to "Capture again",
        KEY_ACTION_RETRY to "Retry capture",
    )

    val hi: Map<String, String> = mapOf(
        KEY_IDLE to "अपना फ़िंगरप्रिंट स्कैनर कनेक्ट करें और कैप्चर पर टैप करें।",
        KEY_CHECKING to "RD सेवा जाँची जा रही है",
        KEY_NO_RD_STATUS to "RD सेवा इंस्टॉल नहीं है",
        KEY_NO_RD_BODY to "कैप्चर करने से पहले समर्थित UIDAI RD सेवा ऐप इंस्टॉल करें।",
        KEY_NO_RD_INSTALL to "{appName} इंस्टॉल करें",
        KEY_NOT_CONNECTED_STATUS to "स्कैनर कनेक्ट नहीं है",
        KEY_NOT_CONNECTED_BODY to "USB OTG के माध्यम से {deviceName} कनेक्ट करें और डिवाइस सेटिंग्स में OTG चालू करें।",
        KEY_NOT_READY to "RD सेवा तैयार नहीं है ({status})",
        KEY_READY to "तैयार: {deviceName}",
        KEY_CAPTURING to "{deviceName} पर उंगली रखें",
        KEY_QUALITY_TOO_LOW to "कम गुणवत्ता ({qScore}/{minQuality})। उंगली ठीक से रखकर पुनः प्रयास करें।",
        KEY_CAPTURED to "कैप्चर किया गया",
        KEY_CAPTURED_WITH_SCORE to "कैप्चर किया गया (गुणवत्ता {qScore}/100)",
        KEY_CANCELLED to "कैप्चर रद्द किया गया",
        KEY_ACTION_CAPTURE to "फ़िंगरप्रिंट कैप्चर करें",
        KEY_ACTION_CAPTURE_AGAIN to "फिर से कैप्चर करें",
        KEY_ACTION_RETRY to "पुनः कैप्चर करें",
    )

    fun text(
        key: String,
        defaultEn: String = en[key] ?: key,
        args: Map<String, Any> = emptyMap(),
        locale: String? = null,
    ): String {
        val resolvedLocale = locale?.takeIf { it.isNotBlank() }
            ?: if (FieldKit.isInitialized) FieldKit.strings.currentLocale.value else Locale.getDefault().language

        if (FieldKit.isInitialized &&
            resolvedLocale.equals(FieldKit.strings.currentLocale.value, ignoreCase = true)
        ) {
            val fromKit = FieldKit.strings.resolve(
                key = key,
                defaultEn = MISSING_SENTINEL,
                args = args,
                namespace = KitStrings.NAMESPACE_CHROME,
            )
            if (fromKit != MISSING_SENTINEL) return fromKit
        }

        val table = if (resolvedLocale.startsWith("hi", ignoreCase = true)) hi else en
        return formatFallback(table[key] ?: defaultEn, args)
    }

    private fun formatFallback(template: String, args: Map<String, Any>): String {
        var out = template
        for ((k, v) in args) {
            out = out.replace("{$k}", v.toString())
        }
        return out
    }

    private const val MISSING_SENTINEL = "__RD_BIOMETRIC_MISSING__"
}
