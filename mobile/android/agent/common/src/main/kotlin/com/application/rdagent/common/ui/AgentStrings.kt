package com.application.rdagent.common.ui

import androidx.compose.runtime.Composable
import androidx.compose.ui.platform.LocalConfiguration
import java.util.Locale

data class AgentMessageSet(
    val receiptTitle: String,
    val receiptReferenceLabel: String,
    val receiptCompletedLabel: String,
    val receiptOccurredLabel: String,
    val receiptShare: String,
    val receiptPrint: String,
    val receiptInvoice: String,
    val receiptDone: String,
    val newTransaction: String,
    val copy: String = AgentStrings.copy,
    val copied: String = AgentStrings.copied,
    val show: String = AgentStrings.show,
    val hide: String = AgentStrings.hide,
    val recent: String = AgentStrings.recent,
    val clear: String = AgentStrings.clear,
    val searchPlaceholder: String = AgentStrings.searchPlaceholder,
    val noMatchingOptions: String = AgentStrings.noMatchingOptions,
    val receiptServiceLabel: String = AgentStrings.receiptServiceLabel,
    val outcomeClose: String = AgentStrings.outcomeClose,
    val outcomeDetails: String = AgentStrings.outcomeDetails,
    val raiseComplaint: String = AgentStrings.raiseComplaint,
    val receiptNeutralTitle: String = AgentStrings.receiptNeutralTitle,
    val receiptAgentOnlyHeading: String = AgentStrings.receiptAgentOnlyHeading,
    val statusSuccess: String,
    val statusPending: String,
    val statusFailed: String,
    val shareReceiptChooser: String,
    val printReceiptJobTitle: String,
    val printUnavailable: String,
    val locationSubmitPermissionTitle: String,
    val locationSubmitPermissionBody: String,
    val locationSubmitDeniedBody: String,
    val locationGpsTitle: String,
    val locationGpsBody: String,
    val locationAllow: String,
    val locationRetry: String,
    val locationOpenSettings: String,
    val locationCancel: String,
    val signInLocationTitle: String,
    val signInLocationBody: String,
    val signInLocationRefusedTitle: String,
    val signInLocationRefusedBody: String,
    val locationGateTitle: String,
    val locationGatePermissionBody: String,
    val locationGateGpsBody: String,
    val locationAcquiringTitle: String = "Getting your location…",
    val locationAcquiringBody: String = "Waiting for a fresh device location fix before continuing.",
    val serviceUnavailable: String = "This service is not available. Contact support.",
    val serviceContactSupport: String = "Contact support",
    val serviceViewReports: String = "View reports",
    val serviceRegisterMessage: String = "This service is not active on your account. Register to start using it.",
    val serviceRegister: String = "Register",
    val serviceRegisterHint: String = "Register to use",
    val locationUnavailableTitle: String = "Location fix unavailable",
    val locationUnavailableBody: String = "Could not get a current device location. Check GPS signal and try again.",
    val moneyOutcomeUnknown: String,
    val integrityRequiredError: String = "We could not verify this device for the transaction. Please try again. If this keeps happening on your phone, ask your admin for a bypass.",
    val integrityFailedError: String = "This device or app could not be verified. Install the app from Google Play on a supported device, or ask your admin for a bypass.",
    val integrityUnavailableError: String = "We could not verify this device right now. Please try again in a few minutes, or ask your admin for a bypass.",
    val locationUntrustedError: String = "We could not confirm your location for this transaction. Move to open sky, turn off any location-changing app, and try again.",
    val showBalance: String = AgentStrings.showBalance,
    val hideBalance: String = AgentStrings.hideBalance,
    val refreshBalance: String = AgentStrings.refreshBalance,
    val balanceLoading: String = AgentStrings.balanceLoading,
    val heldBalancePrefix: String = AgentStrings.heldBalancePrefix,
    val reportEmptyTitle: String = AgentStrings.reportEmptyTitle,
    val reportEmptyDescription: String = AgentStrings.reportEmptyDescription,
    val reportErrorTitle: String = AgentStrings.reportErrorTitle,
    val reportRetry: String = AgentStrings.reportRetry,
    val reportLoadMore: String = AgentStrings.reportLoadMore,
    val reportLoadingMore: String = AgentStrings.reportLoadingMore,
    val reportTransactionId: String = AgentStrings.reportTransactionId,
    val reportInvoice: String = AgentStrings.reportInvoice,
    val tpinLabel: String = AgentStrings.tpinLabel,
    val tpinHelper: String = AgentStrings.tpinHelper,
    val tpinSubmit: String = AgentStrings.tpinSubmit,
    val tpinBusyLabel: String = AgentStrings.tpinBusyLabel,
    val tpinCancel: String = AgentStrings.tpinCancel,
    val tpinInvalidError: String = "Incorrect TPIN. Please try again.",
    val attemptsLeftSingular: String = "attempt",
    val attemptsLeftPlural: String = "attempts",
    val attemptsLeftSuffix: String = "left.",
    val backContentDescription: String = "Back",
    val closeSheetContentDescription: String = "Close sheet",
    val leaveTitle: String = AgentStrings.leaveTitle,
    val leaveWaitTitle: String = AgentStrings.leaveWaitTitle,
    val leave: String = AgentStrings.leave,
    val stay: String = AgentStrings.stay,
    val stepProgressFormat: (Int, Int) -> String = { current, total -> "$current of $total" },
) {
    fun attemptsLeftText(attemptsLeft: Int): String =
        "$attemptsLeft ${if (attemptsLeft == 1) attemptsLeftSingular else attemptsLeftPlural} $attemptsLeftSuffix"
}

/**
 * English UI string defaults matching the web/BFF wording.
 * Language packs will override these via the kit i18n layer in a later work package.
 */
object AgentStrings {
    const val tpinTitle = "Confirm with TPIN"
    const val tpinLabel = "TPIN"
    const val tpinHelper = "Enter your 6-digit transaction PIN."
    const val tpinSubmit = "Confirm"
    const val tpinBusyLabel = "Sending…"
    const val tpinCancel = "Cancel"

    const val receiptTitle = "Receipt"
    const val receiptReferenceLabel = "Reference"
    const val receiptCompletedLabel = "Completed"
    const val receiptOccurredLabel = "Time"
    const val receiptShare = "Share"
    const val receiptPrint = "Print"
    const val receiptInvoice = "Invoice"
    const val receiptDone = "Done"
    const val newTransaction = "New transaction"
    const val rupeePrefix = "₹"

    const val leaveTitle = "Leave this screen?"
    const val leaveWaitTitle = "Please wait"
    const val leave = "Leave"
    const val stay = "Stay"

    const val statusSuccess = "Successful"
    const val statusPending = "Pending"
    const val statusFailed = "Failed"

    const val reportEmptyTitle = "No transactions yet"
    const val reportEmptyDescription = "Successful transactions will appear here."
    const val reportErrorTitle = "Couldn't load transactions"
    const val reportRetry = "Retry"
    const val reportLoadMore = "Load more"
    const val reportLoadingMore = "Loading more…"
    const val reportTransactionId = "Transaction ID"
    const val reportInvoice = "Invoice"

    const val outcomeClose = "Close"
    const val outcomeDetails = "Details"
    const val raiseComplaint = "Raise a complaint"
    const val copy = "Copy"
    const val copied = "Copied"
    const val show = "Show"
    const val hide = "Hide"
    const val recent = "Recent"
    const val clear = "Clear"
    const val searchPlaceholder = "Search…"
    const val noMatchingOptions = "No matching options"
    const val receiptServiceLabel = "Service"
    const val receiptNeutralTitle = "Payment receipt"
    const val receiptAgentOnlyHeading = "Agent details"
    const val shareReceiptChooser = "Share receipt"

    const val balanceMask = "₹ ••••"
    const val balanceLoading = "Loading…"
    const val balanceUnavailable = "—"
    const val showBalance = "Show balance"
    const val hideBalance = "Hide balance"
    const val refreshBalance = "Refresh balance"
    const val heldBalancePrefix = "Held"

    val en = AgentMessageSet(
        receiptTitle = receiptTitle,
        receiptReferenceLabel = receiptReferenceLabel,
        receiptCompletedLabel = receiptCompletedLabel,
        receiptOccurredLabel = receiptOccurredLabel,
        receiptShare = receiptShare,
        receiptPrint = receiptPrint,
        receiptInvoice = receiptInvoice,
        receiptDone = receiptDone,
        newTransaction = newTransaction,
        copy = copy,
        copied = copied,
        show = show,
        hide = hide,
        recent = recent,
        clear = clear,
        searchPlaceholder = searchPlaceholder,
        noMatchingOptions = noMatchingOptions,
        receiptServiceLabel = receiptServiceLabel,
        outcomeClose = outcomeClose,
        outcomeDetails = outcomeDetails,
        raiseComplaint = raiseComplaint,
        receiptNeutralTitle = receiptNeutralTitle,
        receiptAgentOnlyHeading = receiptAgentOnlyHeading,
        statusSuccess = statusSuccess,
        statusPending = statusPending,
        statusFailed = statusFailed,
        shareReceiptChooser = shareReceiptChooser,
        printReceiptJobTitle = "Transaction receipt",
        printUnavailable = "Printing is not available on this device.",
        locationSubmitPermissionTitle = "Location permission required",
        locationSubmitPermissionBody = "To submit this transaction, the app needs your device location. It reads your location only now, when you submit a money transaction, and saves it with the transaction for regulatory and fraud checks. Location is never collected in the background. You can change this later in app settings.",
        locationSubmitDeniedBody = "Location permission was denied. Allow location access or open app settings to submit this transaction.",
        locationGpsTitle = "Turn on device location",
        locationGpsBody = "Device location (GPS) must be turned on before submitting this transaction. Open location settings to enable it.",
        locationAllow = "Allow",
        locationRetry = "Try again",
        locationOpenSettings = "Open settings",
        locationCancel = "Cancel",
        signInLocationTitle = "Allow location access",
        signInLocationBody = "Location is required to sign in and use the app, for regulatory and fraud checks. Background location is never collected.",
        signInLocationRefusedTitle = "Location permission required",
        signInLocationRefusedBody = "You must allow location access to sign in and use the app. Open app settings to grant permission, then try again.",
        locationGateTitle = "Location required",
        locationGatePermissionBody = "Location permission is required to continue using the app. Allow location access or open app settings, then try again.",
        locationGateGpsBody = "Device location (GPS) is turned off. Turn on location services in settings, then try again.",
        locationAcquiringTitle = "Getting your location…",
        locationAcquiringBody = "Waiting for a fresh device location fix before continuing.",
        serviceUnavailable = "This service is not available. Contact support.",
        serviceContactSupport = "Contact support",
        serviceViewReports = "View reports",
        serviceRegisterMessage = "This service is not active on your account. Register to start using it.",
        serviceRegister = "Register",
        serviceRegisterHint = "Register to use",
        locationUnavailableTitle = "Location fix unavailable",
        locationUnavailableBody = "Could not get a current device location. Check GPS signal and try again.",
        moneyOutcomeUnknown = "We could not confirm the status. Check the transaction history before trying again.",
    )

    val hi = AgentMessageSet(
        receiptTitle = "रसीद",
        receiptReferenceLabel = "संदर्भ",
        receiptCompletedLabel = "पूर्ण",
        receiptOccurredLabel = "समय",
        receiptShare = "साझा करें",
        receiptPrint = "प्रिंट",
        receiptInvoice = "इनवॉइस",
        receiptDone = "हो गया",
        newTransaction = "नया लेनदेन",
        copy = "कॉपी करें",
        copied = "कॉपी हो गया",
        show = "दिखाएँ",
        hide = "छुपाएँ",
        recent = "हाल के",
        clear = "साफ़ करें",
        searchPlaceholder = "खोजें…",
        noMatchingOptions = "कोई मिलान नहीं",
        receiptServiceLabel = "सेवा",
        outcomeClose = "बंद करें",
        outcomeDetails = "विवरण",
        raiseComplaint = "शिकायत दर्ज करें",
        receiptNeutralTitle = "भुगतान रसीद",
        receiptAgentOnlyHeading = "एजेंट विवरण",
        statusSuccess = "सफल",
        statusPending = "लंबित",
        statusFailed = "विफल",
        shareReceiptChooser = "रसीद साझा करें",
        printReceiptJobTitle = "लेनदेन रसीद",
        printUnavailable = "इस डिवाइस पर प्रिंटिंग उपलब्ध नहीं है।",
        locationSubmitPermissionTitle = "स्थान अनुमति आवश्यक है",
        locationSubmitPermissionBody = "यह लेनदेन सबमिट करने के लिए ऐप को आपके डिवाइस के स्थान की आवश्यकता है। ऐप आपका स्थान केवल अभी, धन लेनदेन सबमिट करते समय पढ़ता है और नियामक तथा धोखाधड़ी जाँच के लिए इसे लेनदेन के साथ सहेजता है। बैकग्राउंड में स्थान कभी एकत्र नहीं किया जाता। आप इसे बाद में ऐप सेटिंग्स में बदल सकते हैं।",
        locationSubmitDeniedBody = "स्थान अनुमति अस्वीकार कर दी गई। इस लेनदेन को सबमिट करने के लिए स्थान अनुमति दें या ऐप सेटिंग्स खोलें।",
        locationGpsTitle = "डिवाइस लोकेशन चालू करें",
        locationGpsBody = "यह लेनदेन सबमिट करने से पहले डिवाइस लोकेशन (GPS) चालू होना आवश्यक है। इसे सक्षम करने के लिए लोकेशन सेटिंग्स खोलें।",
        locationAllow = "अनुमति दें",
        locationRetry = "पुनः प्रयास करें",
        locationOpenSettings = "सेटिंग्स खोलें",
        locationCancel = "रद्द करें",
        signInLocationTitle = "स्थान अनुमति दें",
        signInLocationBody = "नियामक और धोखाधड़ी जाँच के लिए साइन इन करने और ऐप का उपयोग करने हेतु स्थान आवश्यक है। बैकग्राउंड स्थान कभी एकत्र नहीं किया जाता।",
        signInLocationRefusedTitle = "स्थान अनुमति आवश्यक है",
        signInLocationRefusedBody = "साइन इन करने और ऐप का उपयोग करने के लिए स्थान अनुमति देना आवश्यक है। अनुमति देने के लिए ऐप सेटिंग्स खोलें, फिर पुनः प्रयास करें।",
        locationGateTitle = "स्थान आवश्यक है",
        locationGatePermissionBody = "ऐप का उपयोग जारी रखने के लिए स्थान अनुमति आवश्यक है। स्थान अनुमति दें या ऐप सेटिंग्स खोलें, फिर पुनः प्रयास करें।",
        locationGateGpsBody = "डिवाइस लोकेशन (GPS) बंद है। सेटिंग्स में लोकेशन चालू करें, फिर पुनः प्रयास करें।",
        locationAcquiringTitle = "आपका स्थान प्राप्त किया जा रहा है…",
        locationAcquiringBody = "आगे बढ़ने से पहले डिवाइस के ताज़ा स्थान की प्रतीक्षा की जा रही है।",
        serviceUnavailable = "यह सेवा उपलब्ध नहीं है। सहायता टीम से संपर्क करें।",
        serviceContactSupport = "सहायता टीम से संपर्क करें",
        serviceViewReports = "रिपोर्ट देखें",
        serviceRegisterMessage = "यह सेवा आपके खाते पर चालू नहीं है। इसका उपयोग शुरू करने के लिए पंजीकरण करें।",
        serviceRegister = "पंजीकरण करें",
        serviceRegisterHint = "उपयोग के लिए पंजीकरण करें",
        locationUnavailableTitle = "स्थान उपलब्ध नहीं है",
        locationUnavailableBody = "वर्तमान डिवाइस स्थान प्राप्त नहीं हो सका। GPS सिग्नल जाँचें और पुनः प्रयास करें।",
        moneyOutcomeUnknown = "हम स्थिति की पुष्टि नहीं कर सके। पुनः प्रयास करने से पहले लेनदेन इतिहास जाँचें।",
        integrityRequiredError = "हम इस लेन-देन के लिए आपके डिवाइस की पुष्टि नहीं कर सके। कृपया पुनः प्रयास करें। यदि आपके फ़ोन पर यह समस्या बनी रहती है, तो अपने एडमिन से बायपास के लिए कहें।",
        integrityFailedError = "इस डिवाइस या ऐप की पुष्टि नहीं हो सकी। समर्थित डिवाइस पर Google Play से ऐप इंस्टॉल करें, या अपने एडमिन से बायपास के लिए कहें।",
        integrityUnavailableError = "हम अभी इस डिवाइस की पुष्टि नहीं कर सके। कृपया कुछ मिनट बाद पुनः प्रयास करें, या अपने एडमिन से बायपास के लिए कहें।",
        locationUntrustedError = "हम इस लेन-देन के लिए आपकी लोकेशन की पुष्टि नहीं कर सके। खुले स्थान पर जाएँ, कोई भी लोकेशन बदलने वाला ऐप बंद करें, और पुनः प्रयास करें।",
        showBalance = "बैलेंस दिखाएँ",
        hideBalance = "बैलेंस छुपाएँ",
        refreshBalance = "बैलेंस रीफ़्रेश करें",
        balanceLoading = "लोड हो रहा है…",
        heldBalancePrefix = "रोका गया",
        reportEmptyTitle = "अभी कोई लेनदेन नहीं",
        reportEmptyDescription = "सफल लेनदेन यहाँ दिखाई देंगे।",
        reportErrorTitle = "लेनदेन लोड नहीं हो सके",
        reportRetry = "पुनः प्रयास करें",
        reportLoadMore = "और लोड करें",
        reportLoadingMore = "और लोड हो रहा है…",
        reportTransactionId = "लेनदेन आईडी",
        reportInvoice = "इनवॉइस",
        tpinLabel = "TPIN",
        tpinHelper = "अपना 6 अंकों का लेनदेन पिन दर्ज करें।",
        tpinSubmit = "पुष्टि करें",
        tpinBusyLabel = "भेजा जा रहा है…",
        tpinCancel = "रद्द करें",
        tpinInvalidError = "गलत TPIN। कृपया पुनः प्रयास करें।",
        attemptsLeftSingular = "प्रयास",
        attemptsLeftPlural = "प्रयास",
        attemptsLeftSuffix = "शेष।",
        backContentDescription = "वापस",
        closeSheetContentDescription = "शीट बंद करें",
        leaveTitle = "क्या आप यह स्क्रीन छोड़ना चाहते हैं?",
        leaveWaitTitle = "कृपया प्रतीक्षा करें",
        leave = "छोड़ें",
        stay = "यहीं रहें",
        stepProgressFormat = { current, total -> "$total में से $current" },
    )

    fun forLocale(locale: Locale = Locale.getDefault()): AgentMessageSet =
        if (locale.language.equals("hi", ignoreCase = true)) hi else en

    fun supportTime(dateTime: String): String = "$dateTime IST"

    fun appVersion(versionName: String): String = "App $versionName"

    fun attemptsLeftText(attemptsLeft: Int): String =
        "$attemptsLeft ${if (attemptsLeft == 1) "attempt" else "attempts"} left."
}

@Composable
fun rememberAgentStrings(): AgentMessageSet {
    val config = LocalConfiguration.current
    val locale = config.locales[0] ?: Locale.getDefault()
    return AgentStrings.forLocale(locale)
}

fun AgentMessageSet.messageForProblemCode(code: String?, fallbackDetail: String?): String? = when (code) {
    "INTEGRITY_FAILED" -> integrityFailedError
    "INTEGRITY_REQUIRED" -> integrityRequiredError
    "INTEGRITY_UNAVAILABLE" -> integrityUnavailableError
    "LOCATION_UNTRUSTED" -> locationUntrustedError
    else -> fallbackDetail
}
