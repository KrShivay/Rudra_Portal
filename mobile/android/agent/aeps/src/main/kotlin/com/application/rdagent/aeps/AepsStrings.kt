package com.application.rdagent.aeps

import java.util.Locale

object AepsStrings {
    const val rdCaptureUnavailable = "Fingerprint capture is unavailable."
    const val rdInvalidCapture = "The RD service returned an invalid fingerprint capture."

    fun rdCaptureUnavailable(lang: String = "en"): String =
        if (hi(lang)) "फिंगरप्रिंट कैप्चर उपलब्ध नहीं है।" else rdCaptureUnavailable

    fun rdInvalidCapture(lang: String = "en"): String =
        if (hi(lang)) "RD सेवा ने अमान्य फिंगरप्रिंट कैप्चर लौटाया।" else rdInvalidCapture

    fun rdServiceMissing(appName: String, lang: String = "en"): String =
        if (hi(lang)) "फिंगरप्रिंट कैप्चर करने के लिए $appName इंस्टॉल करें।" else "Install $appName to capture fingerprints."

    fun rdServiceNotReady(appName: String, lang: String = "en"): String =
        if (hi(lang)) "$appName तैयार नहीं है। स्कैनर कनेक्ट करें और पुनः प्रयास करें।" else "$appName is not ready. Connect the scanner and try again."

    fun rdServiceInaccessible(appName: String, lang: String = "en"): String =
        if (hi(lang)) "$appName खोला नहीं जा सका।" else "$appName could not be opened."

    fun rdCaptureFailed(code: Int, lang: String = "en"): String =
        if (hi(lang)) "फिंगरप्रिंट कैप्चर विफल रहा (RD त्रुटि $code)।" else "Fingerprint capture failed (RD error $code)."

    private fun hi(lang: String): Boolean = lang.equals("hi", ignoreCase = true)

    fun screenTitle(lang: String = "en"): String =
        if (hi(lang)) "AePS" else "AePS"

    fun consentText(lang: String = "en"): String = if (hi(lang)) {
        "मैं पुष्टि करता हूँ कि ग्राहक ने इस AePS लेनदेन के लिए आधार आधारित प्रमाणीकरण की सहमति दी है।"
    } else {
        "I confirm the customer has consented to Aadhaar-based authentication for this AePS transaction."
    }

    fun readAloudLabel(lang: String = "en"): String =
        if (hi(lang)) "सहमति सुनें" else "Read aloud"

    fun stopReadAloudLabel(lang: String = "en"): String =
        if (hi(lang)) "रोकें" else "Stop"

    fun dailyAuthBannerTitle(authenticated: Boolean, lang: String = "en"): String = when {
        authenticated && hi(lang) -> "दैनिक 2FA पूर्ण"
        authenticated -> "Daily 2FA verified"
        hi(lang) -> "दैनिक एजेंट 2FA आवश्यक"
        else -> "Daily agent 2FA required"
    }

    fun statusVerified(lang: String = "en"): String =
        if (hi(lang)) "सत्यापित" else "Verified"

    fun statusRequired(lang: String = "en"): String =
        if (hi(lang)) "आवश्यक" else "Required"

    fun statusCaptured(lang: String = "en"): String =
        if (hi(lang)) "कैप्चर किया गया" else "Captured"

    fun dailyAuthFailedTitle(lang: String = "en"): String =
        if (hi(lang)) "दैनिक 2FA विफल" else "Daily 2FA failed"

    fun completeDailyAuthAction(lang: String = "en"): String =
        if (hi(lang)) "दैनिक 2FA पूरा करें" else "Complete daily 2FA"

    fun verifyAgentTitle(lang: String = "en"): String =
        if (hi(lang)) "एजेंट सत्यापित करें" else "Verify agent"

    fun dailyAuthRequiredMessage(lang: String = "en"): String =
        if (hi(lang)) "AePS लेनदेन शुरू करने से पहले अपना फ़िंगरप्रिंट सत्यापित करें।"
        else "Verify your fingerprint before starting an AePS money transaction."

    fun loadErrorTitle(lang: String = "en"): String =
        if (hi(lang)) "AePS लोड नहीं हो सका" else "Unable to load AePS"

    fun kindLabel(kind: AepsKind, lang: String = "en"): String = when (kind) {
        AepsKind.WITHDRAWAL -> if (hi(lang)) "नकद निकासी" else "Cash withdrawal"
        AepsKind.AADHAAR_PAY -> if (hi(lang)) "आधार पे" else "Aadhaar Pay"
        AepsKind.CASH_DEPOSIT -> if (hi(lang)) "नकद जमा" else "Cash deposit"
        AepsKind.BALANCE -> if (hi(lang)) "बैलेंस पूछताछ" else "Balance enquiry"
        AepsKind.MINI_STATEMENT -> if (hi(lang)) "मिनी स्टेटमेंट" else "Mini statement"
    }

    fun rdDeviceProfileLabel(lang: String = "en"): String =
        if (hi(lang)) "RD डिवाइस प्रोफ़ाइल" else "RD device profile"

    fun bankLabel(lang: String = "en"): String =
        if (hi(lang)) "बैंक" else "Bank"

    fun selectBankPlaceholder(lang: String = "en"): String =
        if (hi(lang)) "बैंक चुनें" else "Select bank"

    fun searchBankLabel(lang: String = "en"): String =
        if (hi(lang)) "बैंक खोजें" else "Search bank"

    fun recentBanksLabel(lang: String = "en"): String =
        if (hi(lang)) "हाल के बैंक" else "Recent"

    fun noMatchingBanksLabel(lang: String = "en"): String =
        if (hi(lang)) "कोई मिलान वाला बैंक नहीं" else "No matching banks"

    fun customerAadhaarLabel(lang: String = "en"): String =
        if (hi(lang)) "ग्राहक का आधार" else "Customer Aadhaar"

    fun aadhaarPlaceholder(lang: String = "en"): String =
        if (hi(lang)) "12 अंकों का आधार" else "12-digit Aadhaar"

    fun customerMobileLabel(lang: String = "en"): String =
        if (hi(lang)) "ग्राहक का मोबाइल" else "Customer mobile"

    fun mobilePlaceholder(lang: String = "en"): String =
        if (hi(lang)) "10 अंकों का मोबाइल" else "10-digit mobile"

    fun amountLabel(lang: String = "en"): String =
        if (hi(lang)) "राशि (₹)" else "Amount (₹)"

    fun amountPlaceholder(lang: String = "en"): String =
        if (hi(lang)) "राशि दर्ज करें" else "Enter amount"

    fun amountLimitsHelper(min: String, max: String, step: String, lang: String = "en"): String =
        if (hi(lang)) "सीमा: $min – $max (गुणज $step)" else "Limits: $min – $max (step $step)"

    fun continueAction(isMoney: Boolean, lang: String = "en"): String = when {
        isMoney && hi(lang) -> "आगे बढ़ें"
        isMoney -> "Continue"
        hi(lang) -> "कैप्चर पर आगे बढ़ें"
        else -> "Continue to capture"
    }

    fun startingBusyLabel(lang: String = "en"): String =
        if (hi(lang)) "शुरू हो रहा है…" else "Starting…"

    fun verifyAndCaptureTitle(lang: String = "en"): String =
        if (hi(lang)) "सत्यापन और कैप्चर" else "Verify & capture"

    fun submitAction(isMoney: Boolean, lang: String = "en"): String = when {
        isMoney && hi(lang) -> "TPIN पर आगे बढ़ें"
        isMoney -> "Continue to TPIN"
        hi(lang) -> "पूछताछ सबमिट करें"
        else -> "Submit enquiry"
    }

    fun submittingBusyLabel(lang: String = "en"): String =
        if (hi(lang)) "सबमिट हो रहा है…" else "Submitting…"

    fun serviceRowLabel(lang: String = "en"): String =
        if (hi(lang)) "सेवा" else "Service"

    fun aadhaarRowLabel(lang: String = "en"): String =
        if (hi(lang)) "आधार" else "Aadhaar"

    fun amountRowLabel(lang: String = "en"): String =
        if (hi(lang)) "राशि" else "Amount"

    fun customerOtpTitle(lang: String = "en"): String =
        if (hi(lang)) "ग्राहक SMS OTP" else "Customer SMS OTP"

    fun sendOtpAction(lang: String = "en"): String =
        if (hi(lang)) "OTP भेजें" else "Send OTP"

    fun enterOtpLabel(lang: String = "en"): String =
        if (hi(lang)) "6 अंकों का OTP दर्ज करें" else "Enter 6-digit OTP"

    fun verifyOtpAction(lang: String = "en"): String =
        if (hi(lang)) "OTP सत्यापित करें" else "Verify OTP"

    fun agentEkycTitle(lang: String = "en"): String =
        if (hi(lang)) "एजेंट eKYC" else "Agent eKYC"

    fun ekycFailedTitle(lang: String = "en"): String =
        if (hi(lang)) "eKYC विफल" else "eKYC failed"

    fun captureEkycAction(lang: String = "en"): String =
        if (hi(lang)) "एजेंट eKYC कैप्चर और सत्यापित करें" else "Capture & verify agent eKYC"

    fun perTxnAgent2faTitle(lang: String = "en"): String =
        if (hi(lang)) "प्रति-लेनदेन एजेंट 2FA" else "Per-transaction agent 2FA"

    fun agentCaptureFailedTitle(lang: String = "en"): String =
        if (hi(lang)) "एजेंट कैप्चर विफल" else "Agent capture failed"

    fun captureAgentFingerAction(recapture: Boolean, lang: String = "en"): String = when {
        recapture && hi(lang) -> "एजेंट की उंगली फिर कैप्चर करें"
        recapture -> "Re-capture agent finger"
        hi(lang) -> "एजेंट की उंगली कैप्चर करें"
        else -> "Capture agent finger"
    }

    fun customerBiometricTitle(lang: String = "en"): String =
        if (hi(lang)) "ग्राहक बायोमेट्रिक" else "Customer biometric"

    fun customerCaptureFailedTitle(lang: String = "en"): String =
        if (hi(lang)) "ग्राहक कैप्चर विफल" else "Customer capture failed"

    fun captureCustomerFingerAction(recapture: Boolean, profileLabel: String, lang: String = "en"): String = when {
        recapture && hi(lang) -> "ग्राहक की उंगली फिर कैप्चर करें"
        recapture -> "Re-capture customer finger"
        hi(lang) -> "ग्राहक की उंगली कैप्चर करें ($profileLabel)"
        else -> "Capture customer finger ($profileLabel)"
    }

    fun pendingScreenTitle(lang: String = "en"): String =
        if (hi(lang)) "AePS लंबित" else "AePS pending"

    fun checkStatusAction(lang: String = "en"): String =
        if (hi(lang)) "स्थिति जांचें" else "Check status"

    fun pendingBannerTitle(lang: String = "en"): String =
        if (hi(lang)) "लेनदेन लंबित है" else "Transaction pending"

    fun pendingBannerFallback(lang: String = "en"): String =
        if (hi(lang)) "पुनः प्रयास करने से पहले स्थिति जांचें।" else "Check status before retrying."

    fun transactionIdLabel(lang: String = "en"): String =
        if (hi(lang)) "लेनदेन ID" else "Transaction ID"

    fun closeAction(lang: String = "en"): String =
        if (hi(lang)) "बंद करें" else "Close"

    fun handoffMessage(amountFormatted: String, lang: String = "en"): String =
        if (hi(lang)) "इसके बजाय UPI QR से $amountFormatted कलेक्शन करें।" else "Collect $amountFormatted via UPI QR instead."

    fun handoffActionLabel(lang: String = "en"): String =
        if (hi(lang)) "UPI QR से कलेक्शन करें" else "Collect via UPI QR"

    fun startFailedTitle(lang: String = "en"): String =
        if (hi(lang)) "AePS शुरू नहीं हो सका" else "Unable to start AePS"

    fun confirmTpinTitle(kind: AepsKind, lang: String = "en"): String =
        if (hi(lang)) "${kindLabel(kind, lang)} की पुष्टि करें" else "Confirm ${kindLabel(kind, lang)}"

    fun stillPendingMessage(lang: String = "en"): String =
        if (hi(lang)) "लेनदेन अभी भी लंबित है।" else "Transaction is still pending."

    fun aepsPendingMessage(lang: String = "en"): String =
        if (hi(lang)) "AePS लेनदेन लंबित है।" else "The AePS transaction is pending."

    fun aepsFailedTitle(lang: String = "en"): String =
        if (hi(lang)) "AePS विफल" else "AePS failed"

    fun aepsFailedFallback(lang: String = "en"): String =
        if (hi(lang)) "लेनदेन पूरा नहीं हो सका।" else "The transaction could not be completed."

    fun bankRequiredError(lang: String = "en"): String =
        if (hi(lang)) "बैंक चुनें।" else "Select a bank."

    fun aadhaarInvalidError(lang: String = "en"): String =
        if (hi(lang)) "मान्य 12 अंकों का आधार नंबर दर्ज करें।" else "Enter a valid 12-digit Aadhaar number."

    fun mobileInvalidError(lang: String = "en"): String =
        if (hi(lang)) "मान्य 10 अंकों का मोबाइल नंबर दर्ज करें।" else "Enter a valid 10-digit customer mobile number."

    fun amountInvalidError(lang: String = "en"): String =
        if (hi(lang)) "मान्य राशि दर्ज करें।" else "Enter a valid amount."

    fun amountMinError(minLabel: String, lang: String = "en"): String =
        if (hi(lang)) "न्यूनतम राशि $minLabel है।" else "Minimum amount is $minLabel."

    fun amountMaxError(maxLabel: String, lang: String = "en"): String =
        if (hi(lang)) "अधिकतम राशि $maxLabel है।" else "Maximum amount is $maxLabel."

    fun amountStepError(stepLabel: String, lang: String = "en"): String =
        if (hi(lang)) "राशि $stepLabel के गुणज में होनी चाहिए।" else "Amount must be a multiple of $stepLabel."

    fun consentRequiredError(lang: String = "en"): String =
        if (hi(lang)) "ग्राहक की सहमति आवश्यक है।" else "Confirm customer Aadhaar consent."

    fun otpInvalidError(lang: String = "en"): String =
        if (hi(lang)) "6 अंकों का OTP दर्ज करें।" else "Enter the 6-digit OTP."

    fun isHindi(locale: Locale = Locale.getDefault()): Boolean = locale.language == "hi"
}
