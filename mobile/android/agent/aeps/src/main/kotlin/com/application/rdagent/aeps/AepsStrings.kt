package com.application.rdagent.aeps

import java.util.Locale

object AepsStrings {
    const val rdCaptureUnavailable = "Fingerprint capture is unavailable."
    const val rdInvalidCapture = "The RD service returned an invalid fingerprint capture."
    fun rdServiceMissing(appName: String) = "Install $appName to capture fingerprints."
    fun rdServiceNotReady(appName: String) = "$appName is not ready. Connect the scanner and try again."
    fun rdServiceInaccessible(appName: String) = "$appName could not be opened."
    fun rdCaptureFailed(code: Int) = "Fingerprint capture failed (RD error $code)."

    fun screenTitle(lang: String = "en"): String =
        if (lang == "hi") "AePS" else "AePS"

    fun consentText(lang: String = "en"): String = if (lang == "hi") {
        "मैं पुष्टि करता हूँ कि ग्राहक ने इस AePS लेनदेन के लिए आधार आधारित प्रमाणीकरण की सहमति दी है।"
    } else {
        "I confirm the customer has consented to Aadhaar-based authentication for this AePS transaction."
    }

    fun readAloudLabel(lang: String = "en"): String =
        if (lang == "hi") "सहमति सुनें" else "Read aloud"

    fun stopReadAloudLabel(lang: String = "en"): String =
        if (lang == "hi") "रोकें" else "Stop"

    fun dailyAuthBannerTitle(authenticated: Boolean, lang: String = "en"): String = when {
        authenticated && lang == "hi" -> "दैनिक 2FA पूर्ण"
        authenticated -> "Daily 2FA verified"
        lang == "hi" -> "दैनिक एजेंट 2FA आवश्यक"
        else -> "Daily agent 2FA required"
    }

    fun handoffActionLabel(lang: String = "en"): String =
        if (lang == "hi") "UPI QR से कलेक्शन करें" else "Collect via UPI QR"

    fun bankRequiredError(lang: String = "en"): String =
        if (lang == "hi") "बैंक चुनें।" else "Select a bank."

    fun aadhaarInvalidError(lang: String = "en"): String =
        if (lang == "hi") "मान्य 12 अंकों का आधार नंबर दर्ज करें।" else "Enter a valid 12-digit Aadhaar number."

    fun mobileInvalidError(lang: String = "en"): String =
        if (lang == "hi") "मान्य 10 अंकों का मोबाइल नंबर दर्ज करें।" else "Enter a valid 10-digit customer mobile number."

    fun amountInvalidError(lang: String = "en"): String =
        if (lang == "hi") "मान्य राशि दर्ज करें।" else "Enter a valid amount."

    fun amountMinError(minLabel: String, lang: String = "en"): String =
        if (lang == "hi") "न्यूनतम राशि $minLabel है।" else "Minimum amount is $minLabel."

    fun amountMaxError(maxLabel: String, lang: String = "en"): String =
        if (lang == "hi") "अधिकतम राशि $maxLabel है।" else "Maximum amount is $maxLabel."

    fun amountStepError(stepLabel: String, lang: String = "en"): String =
        if (lang == "hi") "राशि $stepLabel के गुणज में होनी चाहिए।" else "Amount must be a multiple of $stepLabel."

    fun consentRequiredError(lang: String = "en"): String =
        if (lang == "hi") "ग्राहक की सहमति आवश्यक है।" else "Confirm customer Aadhaar consent."

    fun otpInvalidError(lang: String = "en"): String =
        if (lang == "hi") "6 अंकों का OTP दर्ज करें।" else "Enter the 6-digit OTP."

    fun isHindi(locale: Locale = Locale.getDefault()): Boolean = locale.language == "hi"
}
