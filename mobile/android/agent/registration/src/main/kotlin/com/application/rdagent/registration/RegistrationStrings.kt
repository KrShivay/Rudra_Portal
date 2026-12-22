package com.application.rdagent.registration

import com.application.rdagent.common.api.generated.AppListRegistrationsResponseItemsItemStatus as ListStatus

/** EN/HI text for the registration screens. Screens and view models hold no literal text. */
internal object RegistrationStrings {
    private fun hi(lang: String) = lang.equals("hi", ignoreCase = true)
    private fun t(lang: String, en: String, hi: String) = if (hi(lang)) hi else en

    fun title(lang: String) = t(lang, "Registration", "पंजीकरण")
    fun back(lang: String) = t(lang, "Back", "वापस")
    fun loading(lang: String) = t(lang, "Loading…", "लोड हो रहा है…")
    fun loadErrorTitle(lang: String) = t(lang, "Registration could not load", "पंजीकरण लोड नहीं हो सका")
    fun tryAgain(lang: String) = t(lang, "Try again", "दोबारा प्रयास करें")
    fun emptyTitle(lang: String) = t(lang, "No registrations", "कोई पंजीकरण नहीं")
    fun emptyBody(lang: String) = t(lang, "There is nothing to register right now.", "अभी पंजीकरण के लिए कुछ नहीं है।")
    fun sessionExpired(lang: String) = t(lang, "Your session ended. Sign in again.", "आपका सत्र समाप्त हो गया। फिर से साइन इन करें।")
    fun uncertain(lang: String) = t(
        lang,
        "We could not confirm the last step. Try again; it will not be sent twice.",
        "पिछले चरण की पुष्टि नहीं हो सकी। दोबारा प्रयास करें; यह दो बार नहीं भेजा जाएगा।",
    )
    fun stepChanged(lang: String) = t(
        lang,
        "This step changed. Showing the current step.",
        "यह चरण बदल गया है। मौजूदा चरण दिखाया जा रहा है।",
    )
    fun unsupportedStep(lang: String) = t(
        lang,
        "This step needs a newer version of the app. Update the app to continue.",
        "इस चरण के लिए ऐप का नया संस्करण चाहिए। जारी रखने के लिए ऐप अपडेट करें।",
    )

    // List
    fun open(lang: String) = t(lang, "Open", "खोलें")
    fun continueRegistration(lang: String) = t(lang, "Continue", "जारी रखें")
    fun view(lang: String) = t(lang, "View", "देखें")
    fun retry(lang: String) = t(lang, "Retry", "दोबारा करें")
    fun statusLabel(status: ListStatus, lang: String) = when (status) {
        ListStatus.NOT_STARTED -> t(lang, "Not started", "शुरू नहीं हुआ")
        ListStatus.IN_PROGRESS -> t(lang, "In progress", "प्रगति में")
        ListStatus.PENDING_REVIEW -> t(lang, "Pending review", "समीक्षा लंबित")
        ListStatus.ACTIVE -> t(lang, "Active", "सक्रिय")
        ListStatus.REJECTED -> t(lang, "Rejected", "अस्वीकृत")
    }

    // Form
    fun formContinue(lang: String) = t(lang, "Continue", "आगे बढ़ें")
    fun fieldRequired(lang: String) = t(lang, "This field is required.", "यह फ़ील्ड ज़रूरी है।")
    fun fieldInvalid(lang: String) = t(lang, "Enter a valid value.", "सही मान दर्ज करें।")
    fun fieldUnknown(lang: String) = t(lang, "Submit only the fields shown in this step.", "केवल इस चरण में दिखाए गए फ़ील्ड भरें।")
    fun fieldUnsupported(lang: String) = t(
        lang,
        "This field is not available in the app. Use the web portal.",
        "यह फ़ील्ड ऐप में उपलब्ध नहीं है। वेब पोर्टल का उपयोग करें।",
    )
    fun formHasErrors(lang: String) = t(lang, "Check the highlighted fields.", "चिह्नित फ़ील्ड जाँचें।")
    fun selectPlaceholder(lang: String) = t(lang, "Select", "चुनें")
    fun dateHint(lang: String) = t(lang, "YYYY-MM-DD", "वर्ष-माह-दिन (YYYY-MM-DD)")

    // OTP
    fun otpTitle(lang: String) = t(lang, "Enter the OTP", "ओटीपी दर्ज करें")
    fun otpBody(lang: String) = t(lang, "Enter the code sent to you.", "आपको भेजा गया कोड दर्ज करें।")
    fun otpLabel(lang: String) = t(lang, "OTP", "ओटीपी")
    fun otpVerify(lang: String) = t(lang, "Verify", "सत्यापित करें")
    fun otpResend(lang: String) = t(lang, "Resend OTP", "ओटीपी दोबारा भेजें")
    fun otpInvalidInput(lang: String) = t(lang, "Enter the OTP.", "ओटीपी दर्ज करें।")
    fun otpExpired(lang: String) = t(lang, "The OTP expired. Request a new one.", "ओटीपी की समय सीमा समाप्त हो गई है। नया ओटीपी माँगें।")
    fun otpExpiresIn(minutes: Int, seconds: Int, lang: String): String {
        val mm = minutes.toString()
        val ss = seconds.toString().padStart(2, '0')
        return t(lang, "Expires in $mm:$ss", "$mm:$ss में समाप्त होगा")
    }
    fun otpResendIn(seconds: Int, lang: String): String {
        val mm = (seconds / 60).toString()
        val ss = (seconds % 60).toString().padStart(2, '0')
        return t(lang, "Resend in $mm:$ss", "$mm:$ss में दोबारा भेजें")
    }

    // Biometric
    fun biometricTitle(lang: String) = t(lang, "Verify your identity", "अपनी पहचान सत्यापित करें")
    fun biometricBody(modality: String, lang: String) =
        if (modality == "face") {
            t(lang, "Capture your face with your registered device.", "अपने पंजीकृत डिवाइस से चेहरा कैप्चर करें।")
        } else {
            t(lang, "Place your finger on your registered scanner.", "अपने पंजीकृत स्कैनर पर उंगली रखें।")
        }
    fun capture(lang: String) = t(lang, "Capture", "कैप्चर करें")
    fun capturing(lang: String) = t(lang, "Capturing…", "कैप्चर हो रहा है…")
    fun captureCancelled(lang: String) = t(lang, "Capture was cancelled. Try again.", "कैप्चर रद्द हुआ। दोबारा प्रयास करें।")

    // Info and done
    fun infoContinue(lang: String) = t(lang, "Continue", "जारी रखें")
    fun doneTitle(status: DoneStatus, lang: String) = when (status) {
        DoneStatus.Active -> t(lang, "Registration active", "पंजीकरण सक्रिय है")
        DoneStatus.PendingReview -> t(lang, "Submitted for review", "समीक्षा के लिए भेजा गया")
        DoneStatus.Rejected -> t(lang, "Registration rejected", "पंजीकरण अस्वीकृत")
    }
    fun doneBody(status: DoneStatus, lang: String) = when (status) {
        DoneStatus.Active -> t(lang, "You are all set.", "सब तैयार है।")
        DoneStatus.PendingReview -> t(lang, "We will tell you once it is reviewed.", "समीक्षा होने पर हम आपको बताएँगे।")
        DoneStatus.Rejected -> t(lang, "This registration was not approved.", "यह पंजीकरण स्वीकृत नहीं हुआ।")
    }
    fun backToList(lang: String) = t(lang, "Back to registrations", "पंजीकरण सूची पर वापस")

    /** Message and title codes the BFF sends; unknown codes fall back to a generic line. */
    fun codeText(code: String?, lang: String): String? = when (code) {
        null, "" -> null
        "REGISTRATION_EXAMPLE_BANK" -> t(lang, "Example bank", "उदाहरण बैंक")
        "REGISTRATION_BUSINESS_DETAILS" -> t(lang, "Business details", "व्यवसाय का विवरण")
        "REGISTRATION_RD_MISSING" -> t(lang, "Connect your registered device and try again.", "अपना पंजीकृत डिवाइस कनेक्ट करें और दोबारा प्रयास करें।")
        "REGISTRATION_CAPTURE_FAILED" -> t(lang, "Biometric capture failed. Try again.", "बायोमेट्रिक कैप्चर विफल रहा। दोबारा प्रयास करें।")
        "REGISTRATION_REJECTED" -> t(lang, "The registration was rejected.", "पंजीकरण अस्वीकार कर दिया गया।")
        "REGISTRATION_REQUIRED" -> t(lang, "Complete the required registration.", "ज़रूरी पंजीकरण पूरा करें।")
        "REGISTRATION_NOT_FOUND" -> t(lang, "Registration option unavailable.", "पंजीकरण का विकल्प उपलब्ध नहीं है।")
        "REGISTRATION_STEP_STALE" -> stepChanged(lang)
        "REGISTRATION_RETRY_REFUSED" -> t(lang, "This registration cannot be retried.", "इस पंजीकरण के लिए दोबारा प्रयास नहीं किया जा सकता।")
        "REGISTRATION_OTP_COOLDOWN" -> t(lang, "Wait before requesting another OTP.", "दूसरा ओटीपी माँगने से पहले प्रतीक्षा करें।")
        "REGISTRATION_OTP_EXPIRED" -> otpExpired(lang)
        "REGISTRATION_OTP_INVALID" -> t(lang, "Enter the correct OTP.", "सही ओटीपी दर्ज करें।")
        "REGISTRATION_INPUT_INVALID" -> t(lang, "Check the registration details and try again.", "पंजीकरण का विवरण जाँचें और दोबारा प्रयास करें।")
        "REGISTRATION_FORM_INVALID" -> formHasErrors(lang)
        "REGISTRATION_FIELD_REQUIRED" -> fieldRequired(lang)
        "REGISTRATION_FIELD_UNKNOWN" -> fieldUnknown(lang)
        "REGISTRATION_FIELD_VALUE_INVALID" -> fieldInvalid(lang)
        else -> null
    }

    fun genericMessage(lang: String) = t(lang, "Follow the next step to continue.", "जारी रखने के लिए अगला चरण पूरा करें।")

    /** Title fallback for an option whose title and code are both unknown: the option id. */
    fun optionFallbackTitle(option: String): String = option.replace('_', ' ').replace('-', ' ')
        .replaceFirstChar { it.uppercase() }

    fun notSupportedHint(lang: String) = fieldUnsupported(lang)

    fun maskedAadhaarHint(lang: String) = t(lang, "Hidden for privacy. Tap show to check.", "गोपनीयता के लिए छिपा है। जाँचने के लिए दिखाएँ दबाएँ।")
}
