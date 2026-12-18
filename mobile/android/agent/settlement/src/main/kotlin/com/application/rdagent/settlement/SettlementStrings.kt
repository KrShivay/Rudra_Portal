package com.application.rdagent.settlement

import androidx.compose.runtime.Composable
import androidx.compose.ui.platform.LocalConfiguration
import java.util.Locale

data class SettlementMessageSet(
    val title: String,
    val addAccountTitle: String,
    val reviewPayoutTitle: String,
    val pendingTitle: String,
    val receiptTitle: String,
    val tabPayout: String,
    val tabAccounts: String,
    val tabToday: String,
    val quickAddLabel: String,
    val manualAddLabel: String,
    val searchBankDirectory: String,
    val bankDirectoryTitle: String,
    val selectBankLabel: String,
    val selectStateLabel: String,
    val selectDistrictLabel: String,
    val selectBranchLabel: String,
    val bankNameLabel: String,
    val bankNamePlaceholder: String,
    val ifscLabel: String,
    val ifscPlaceholder: String,
    val accountNumberLabel: String,
    val accountNumberPlaceholder: String,
    val confirmAccountNumberLabel: String,
    val confirmAccountNumberPlaceholder: String,
    val holderNameLabel: String,
    val holderNamePlaceholder: String,
    val chequeSectionTitle: String,
    val chequeHelper: String,
    val pickCamera: String,
    val pickGallery: String,
    val pickFile: String,
    val clearSlip: String,
    val slipRequiredError: String,
    val slipTypeError: String,
    val slipSizeError: String,
    val bankNameError: String,
    val ifscFormatError: String,
    val ifscLookupRequiredError: String,
    val accountNumberError: String,
    val confirmAccountNumberError: String,
    val holderNameError: String,
    val otpCodeError: String,
    val otpMismatchTitle: String,
    val sendOtpButton: String,
    val otpCodeLabel: String,
    val otpCodePlaceholder: String,
    val verifyOtpButton: String,
    val resendOtpButton: String,
    val submitManualButton: String,
    val submitManualBusy: String,
    val authorizeManualTitle: String,
    val pendingAccountsHeader: String,
    val deniedAccountsHeader: String,
    val pendingStatus: String,
    val deniedStatus: String,
    val activeStatus: String,
    val verifiedStatus: String,
    val accountLimitMessage: (Int) -> String,
    val coolingDownHint: (Long) -> String,
    val payoutAmountLabel: String,
    val payoutAmountPlaceholder: String,
    val payoutLimitHint: (String, String, String) -> String,
    val useAvailable: (String) -> String,
    // Screens & dialogs
    val reviewPayoutButton: String,
    val pendingSettlementFoundTitle: String,
    val availableBalanceLabel: String,
    val accountsUnavailableTitle: String,
    val noBankAccountsTitle: String,
    val noBankAccountsDesc: String,
    val addAccountButton: String,
    val retryButton: String = "Retry",
    val settlementLimitsTitle: String = "Settlement limits",
    val minimumPayoutLabel: String = "Minimum payout",
    val impsMaximumLabel: String = "IMPS maximum",
    val neftMaximumLabel: String = "NEFT maximum",
    val dailyRemainingLabel: String = "Daily remaining",
    val otpExpiresInPrefix: String = "Expires in",
    val noActiveAccountsTitle: String,
    val noActiveAccountsDesc: String,
    val refreshButton: String,
    val todaysPayoutsUnavailableTitle: String,
    val noPayoutsTodayTitle: String,
    val noPayoutsTodayDesc: String,
    val deleteAccountDialogTitle: String,
    val continueToTpinButton: String,
    val cancelButton: String,
    val settlementAccountLabel: String,
    val selectBankAccountPlaceholder: String,
    val deleteButton: String,
    val getNewQuoteButton: String,
    val quoteUnavailableTitle: String,
    val quoteUnavailableDesc: String,
    val nextButton: String,
    val backButton: String,
    val verifyAgainButton: String,
    val confirmAndAddButton: String,
    val retryIfscLookupButton: String,
    val checkStatusButton: String,
    // Models & ViewModel
    val coolingDownLabel: String,
    val availableFromPrefix: String,
    val quoteExpiredLabel: String,
    val quoteExpiresInPrefix: String,
    val quoteFailedTitle: String,
    val confirmDeleteTpinTitle: String,
    val deleteAccountFailedTitle: String,
    val deleteAccountPendingTitle: String,
    val authorizePayoutTpinTitle: String,
    val verificationQuoteFailedTitle: String,
    val authorizeVerificationTpinTitle: String,
    val addAccountFailedTitle: String,
    val slipUploadFailedTitle: String,
    val submissionPendingTitle: String,
    val resumeSettlementTitle: String,
    val statusCheckFailedTitle: String,
    val verificationIncompleteTitle: String,
    val verificationIncompleteMessage: String,
    val verificationPendingTitle: String,
    // Receipt rows
    val receiptServiceValue: String,
    val receiptAccountHolder: String,
    val receiptBank: String,
    val receiptAccountNumber: String,
    val receiptMode: String,
    val receiptBankReceives: String,
    val receiptFee: String,
    val receiptGst: String,
    val receiptUtr: String,
    val receiptBankReference: String,
    val receiptReference: String,
)

/**
 * User-facing EN/HI strings for Settlement module.
 */
object SettlementStrings {
    val en = SettlementMessageSet(
        title = "Settlement",
        addAccountTitle = "Add bank account",
        reviewPayoutTitle = "Review payout",
        pendingTitle = "Settlement pending",
        receiptTitle = "Settlement receipt",
        tabPayout = "Payout",
        tabAccounts = "Accounts",
        tabToday = "Today",
        quickAddLabel = "Quick add",
        manualAddLabel = "Manual add",
        searchBankDirectory = "Find IFSC by bank & branch",
        bankDirectoryTitle = "Find IFSC",
        selectBankLabel = "Bank",
        selectStateLabel = "State",
        selectDistrictLabel = "District",
        selectBranchLabel = "Branch",
        bankNameLabel = "Bank name",
        bankNamePlaceholder = "Enter bank name",
        ifscLabel = "IFSC",
        ifscPlaceholder = "e.g. HDFC0000240",
        accountNumberLabel = "Account number",
        accountNumberPlaceholder = "6 to 25 letters or digits",
        confirmAccountNumberLabel = "Confirm account number",
        confirmAccountNumberPlaceholder = "Re-enter account number",
        holderNameLabel = "Account holder name",
        holderNamePlaceholder = "Enter name as per bank records",
        chequeSectionTitle = "Cancelled cheque or bank proof",
        chequeHelper = "Upload PNG, JPEG or PDF (up to 1 MB).",
        pickCamera = "Camera",
        pickGallery = "Gallery",
        pickFile = "PDF / File",
        clearSlip = "Remove",
        slipRequiredError = "Upload a cancelled cheque or bank document.",
        slipTypeError = "Choose a PNG, JPEG or PDF file.",
        slipSizeError = "Choose a file no larger than 1 MB.",
        bankNameError = "Enter a valid bank name.",
        ifscFormatError = "Enter a valid 11-character IFSC.",
        ifscLookupRequiredError = "Look up a valid IFSC first.",
        accountNumberError = "Enter 6 to 25 letters or digits.",
        confirmAccountNumberError = "The account numbers do not match.",
        holderNameError = "Enter the account holder name.",
        otpCodeError = "Enter the 6-digit OTP.",
        otpMismatchTitle = "Name verification needed",
        sendOtpButton = "Send OTP",
        otpCodeLabel = "SMS OTP",
        otpCodePlaceholder = "6-digit OTP",
        verifyOtpButton = "Verify OTP & add",
        resendOtpButton = "Resend OTP",
        submitManualButton = "Submit with TPIN",
        submitManualBusy = "Submitting…",
        authorizeManualTitle = "Authorize manual bank account",
        pendingAccountsHeader = "Pending approval",
        deniedAccountsHeader = "Denied accounts",
        pendingStatus = "Pending",
        deniedStatus = "Denied",
        activeStatus = "Active",
        verifiedStatus = "Verified",
        accountLimitMessage = { max -> "You can have up to $max active or pending accounts. Delete an active account to add another." },
        coolingDownHint = { hours -> "New accounts have a ${hours}-hour waiting period before payouts are enabled." },
        payoutAmountLabel = "Payout amount (₹)",
        payoutAmountPlaceholder = "Enter amount",
        payoutLimitHint = { min, modeLabel, modeMax -> "Min $min · $modeLabel max $modeMax" },
        useAvailable = { available -> "Use available ($available)" },
        reviewPayoutButton = "Review payout",
        pendingSettlementFoundTitle = "Pending settlement found",
        availableBalanceLabel = "Available balance:",
        accountsUnavailableTitle = "Settlement accounts unavailable",
        noBankAccountsTitle = "No bank accounts",
        noBankAccountsDesc = "Add a bank account to receive payouts.",
        addAccountButton = "Add account",
        noActiveAccountsTitle = "No active accounts",
        noActiveAccountsDesc = "Add a bank account to receive settlement payouts.",
        refreshButton = "Refresh",
        todaysPayoutsUnavailableTitle = "Today's payouts unavailable",
        noPayoutsTodayTitle = "No payouts today",
        noPayoutsTodayDesc = "Completed or pending settlement payouts from today appear here.",
        deleteAccountDialogTitle = "Delete account?",
        continueToTpinButton = "Continue to TPIN",
        cancelButton = "Cancel",
        settlementAccountLabel = "Settlement account",
        selectBankAccountPlaceholder = "Select bank account",
        deleteButton = "Delete",
        getNewQuoteButton = "Get new quote",
        quoteUnavailableTitle = "Quote unavailable",
        quoteUnavailableDesc = "Go back and select an account and amount.",
        nextButton = "Next",
        backButton = "Back",
        verifyAgainButton = "Verify again",
        confirmAndAddButton = "Confirm & add",
        retryIfscLookupButton = "Retry IFSC lookup",
        checkStatusButton = "Check status",
        coolingDownLabel = "Cooling down",
        availableFromPrefix = "Available from",
        quoteExpiredLabel = "Quote expired",
        quoteExpiresInPrefix = "Quote expires in",
        quoteFailedTitle = "Quote failed",
        confirmDeleteTpinTitle = "Confirm deletion with TPIN",
        deleteAccountFailedTitle = "Delete account failed",
        deleteAccountPendingTitle = "Delete account pending",
        authorizePayoutTpinTitle = "Authorize settlement payout",
        verificationQuoteFailedTitle = "Verification quote failed",
        authorizeVerificationTpinTitle = "Authorize account verification",
        addAccountFailedTitle = "Add account failed",
        slipUploadFailedTitle = "Slip upload failed",
        submissionPendingTitle = "Submission pending",
        resumeSettlementTitle = "Resume settlement",
        statusCheckFailedTitle = "Status check failed",
        verificationIncompleteTitle = "Verification incomplete",
        verificationIncompleteMessage = "Could not load verified account details. Please try again.",
        verificationPendingTitle = "Verification pending",
        receiptServiceValue = "Settlement payout",
        receiptAccountHolder = "Account holder",
        receiptBank = "Bank",
        receiptAccountNumber = "Account number",
        receiptMode = "Mode",
        receiptBankReceives = "Bank receives",
        receiptFee = "Fee",
        receiptGst = "GST",
        receiptUtr = "UTR",
        receiptBankReference = "Bank reference",
        receiptReference = "Reference",
    )

    val hi = SettlementMessageSet(
        title = "सेटलमेंट",
        addAccountTitle = "बैंक खाता जोड़ें",
        reviewPayoutTitle = "सेटलमेंट की समीक्षा करें",
        pendingTitle = "सेटलमेंट लंबित",
        receiptTitle = "सेटलमेंट रसीद",
        tabPayout = "सेटलमेंट",
        tabAccounts = "खाते",
        tabToday = "आज",
        quickAddLabel = "त्वरित जोड़ें",
        manualAddLabel = "मैन्युअल जोड़ें",
        searchBankDirectory = "बैंक और शाखा से IFSC खोजें",
        bankDirectoryTitle = "IFSC खोजें",
        selectBankLabel = "बैंक",
        selectStateLabel = "राज्य",
        selectDistrictLabel = "ज़िला",
        selectBranchLabel = "शाखा",
        bankNameLabel = "बैंक का नाम",
        bankNamePlaceholder = "बैंक का नाम दर्ज करें",
        ifscLabel = "IFSC",
        ifscPlaceholder = "जैसे HDFC0000240",
        accountNumberLabel = "खाता संख्या",
        accountNumberPlaceholder = "6 से 25 अक्षर या अंक",
        confirmAccountNumberLabel = "खाता संख्या की पुष्टि करें",
        confirmAccountNumberPlaceholder = "खाता संख्या पुनः दर्ज करें",
        holderNameLabel = "खाताधारक का नाम",
        holderNamePlaceholder = "बैंक रिकॉर्ड के अनुसार नाम दर्ज करें",
        chequeSectionTitle = "कैंसल चेक या बैंक प्रमाण",
        chequeHelper = "PNG, JPEG या PDF अपलोड करें (अधिकतम 1 MB)।",
        pickCamera = "कैमरा",
        pickGallery = "गैलरी",
        pickFile = "PDF / फ़ाइल",
        clearSlip = "हटाएँ",
        slipRequiredError = "कैंसल चेक या बैंक दस्तावेज़ अपलोड करें।",
        slipTypeError = "PNG, JPEG या PDF फ़ाइल चुनें।",
        slipSizeError = "1 MB से बड़ी फ़ाइल न चुनें।",
        bankNameError = "मान्य बैंक नाम दर्ज करें।",
        ifscFormatError = "मान्य 11-अक्षरों का IFSC दर्ज करें।",
        ifscLookupRequiredError = "पहले मान्य IFSC खोजें।",
        accountNumberError = "6 से 25 अक्षर या अंक दर्ज करें।",
        confirmAccountNumberError = "खाता संख्याएँ मेल नहीं खातीं।",
        holderNameError = "खाताधारक का नाम दर्ज करें।",
        otpCodeError = "6 अंकों का OTP दर्ज करें।",
        otpMismatchTitle = "नाम सत्यापन आवश्यक है",
        sendOtpButton = "OTP भेजें",
        otpCodeLabel = "SMS OTP",
        otpCodePlaceholder = "6 अंकों का OTP",
        verifyOtpButton = "OTP सत्यापित करें और जोड़ें",
        resendOtpButton = "OTP पुनः भेजें",
        submitManualButton = "TPIN से सबमिट करें",
        submitManualBusy = "सबमिट हो रहा है…",
        authorizeManualTitle = "मैन्युअल बैंक खाता स्वीकृत करें",
        pendingAccountsHeader = "स्वीकृति लंबित",
        deniedAccountsHeader = "अस्वीकृत खाते",
        pendingStatus = "लंबित",
        deniedStatus = "अस्वीकृत",
        activeStatus = "सक्रिय",
        verifiedStatus = "सत्यापित",
        accountLimitMessage = { max -> "आपके पास अधिकतम $max सक्रिय या लंबित खाते हो सकते हैं। नया जोड़ने के लिए एक सक्रिय खाता हटाएँ।" },
        coolingDownHint = { hours -> "नए खातों में सेटलमेंट शुरू होने से पहले ${hours} घंटे की प्रतीक्षा अवधि होती है।" },
        payoutAmountLabel = "सेटलमेंट राशि (₹)",
        payoutAmountPlaceholder = "राशि दर्ज करें",
        payoutLimitHint = { min, modeLabel, modeMax -> "न्यूनतम $min · $modeLabel अधिकतम $modeMax" },
        useAvailable = { available -> "उपलब्ध चुनें ($available)" },
        reviewPayoutButton = "सेटलमेंट की समीक्षा करें",
        pendingSettlementFoundTitle = "लंबित सेटलमेंट मिला",
        availableBalanceLabel = "उपलब्ध बैलेंस:",
        accountsUnavailableTitle = "सेटलमेंट खाते उपलब्ध नहीं हैं",
        noBankAccountsTitle = "कोई बैंक खाता नहीं",
        noBankAccountsDesc = "सेटलमेंट प्राप्त करने के लिए बैंक खाता जोड़ें।",
        addAccountButton = "खाता जोड़ें",
        noActiveAccountsTitle = "कोई सक्रिय खाता नहीं",
        noActiveAccountsDesc = "सेटलमेंट प्राप्त करने के लिए बैंक खाता जोड़ें।",
        refreshButton = "रीफ़्रेश करें",
        retryButton = "पुनः प्रयास करें",
        settlementLimitsTitle = "सेटलमेंट सीमाएँ",
        minimumPayoutLabel = "न्यूनतम पेआउट",
        impsMaximumLabel = "IMPS अधिकतम",
        neftMaximumLabel = "NEFT अधिकतम",
        dailyRemainingLabel = "दैनिक शेष",
        otpExpiresInPrefix = "समाप्ति:",
        todaysPayoutsUnavailableTitle = "आज के सेटलमेंट उपलब्ध नहीं हैं",
        noPayoutsTodayTitle = "आज कोई सेटलमेंट नहीं",
        noPayoutsTodayDesc = "आज के पूर्ण या लंबित सेटलमेंट यहाँ दिखाई देंगे।",
        deleteAccountDialogTitle = "खाता हटाएँ?",
        continueToTpinButton = "TPIN पर आगे बढ़ें",
        cancelButton = "रद्द करें",
        settlementAccountLabel = "सेटलमेंट खाता",
        selectBankAccountPlaceholder = "बैंक खाता चुनें",
        deleteButton = "हटाएँ",
        getNewQuoteButton = "नया कोट प्राप्त करें",
        quoteUnavailableTitle = "कोट उपलब्ध नहीं है",
        quoteUnavailableDesc = "वापस जाएँ और खाता व राशि चुनें।",
        nextButton = "आगे",
        backButton = "वापस",
        verifyAgainButton = "पुनः सत्यापित करें",
        confirmAndAddButton = "पुष्टि करें और जोड़ें",
        retryIfscLookupButton = "IFSC खोज पुनः प्रयास करें",
        checkStatusButton = "स्थिति जाँचें",
        coolingDownLabel = "प्रतीक्षा अवधि",
        availableFromPrefix = "उपलब्ध:",
        quoteExpiredLabel = "कोट समाप्त हो गया",
        quoteExpiresInPrefix = "कोट समाप्त होने में शेष:",
        quoteFailedTitle = "कोट विफल",
        confirmDeleteTpinTitle = "TPIN से हटाने की पुष्टि करें",
        deleteAccountFailedTitle = "खाता हटाना विफल",
        deleteAccountPendingTitle = "खाता हटाना लंबित",
        authorizePayoutTpinTitle = "सेटलमेंट स्वीकृत करें",
        verificationQuoteFailedTitle = "सत्यापन कोट विफल",
        authorizeVerificationTpinTitle = "खाता सत्यापन स्वीकृत करें",
        addAccountFailedTitle = "खाता जोड़ना विफल",
        slipUploadFailedTitle = "दस्तावेज़ अपलोड विफल",
        submissionPendingTitle = "सबमिशन लंबित",
        resumeSettlementTitle = "सेटलमेंट फिर शुरू करें",
        statusCheckFailedTitle = "स्थिति जाँच विफल",
        verificationIncompleteTitle = "सत्यापन अधूरा",
        verificationIncompleteMessage = "सत्यापित खाता विवरण लोड नहीं हो सका। कृपया पुनः प्रयास करें।",
        verificationPendingTitle = "सत्यापन लंबित",
        receiptServiceValue = "सेटलमेंट पेआउट",
        receiptAccountHolder = "खाताधारक",
        receiptBank = "बैंक",
        receiptAccountNumber = "खाता संख्या",
        receiptMode = "मोड",
        receiptBankReceives = "बैंक को प्राप्त",
        receiptFee = "शुल्क",
        receiptGst = "GST",
        receiptUtr = "UTR",
        receiptBankReference = "बैंक संदर्भ",
        receiptReference = "संदर्भ",
    )

    fun forLang(lang: String): SettlementMessageSet =
        if (lang.equals("hi", ignoreCase = true)) hi else en

    fun forLocale(locale: Locale = Locale.getDefault()): SettlementMessageSet =
        if (locale.language.equals("hi", ignoreCase = true)) hi else en

    const val title = "Settlement"
    const val addAccountTitle = "Add bank account"
    const val reviewPayoutTitle = "Review payout"
    const val pendingTitle = "Settlement pending"
    const val receiptTitle = "Settlement receipt"

    const val quickAddLabel = "Quick add"
    const val manualAddLabel = "Manual add"

    const val searchBankDirectory = "Find IFSC by bank & branch"
    const val bankDirectoryTitle = "Find IFSC"
    const val selectBankLabel = "Bank"
    const val selectStateLabel = "State"
    const val selectDistrictLabel = "District"
    const val selectBranchLabel = "Branch"

    const val bankNameLabel = "Bank name"
    const val bankNamePlaceholder = "Enter bank name"
    const val ifscLabel = "IFSC"
    const val ifscPlaceholder = "e.g. HDFC0000240"
    const val accountNumberLabel = "Account number"
    const val accountNumberPlaceholder = "6 to 25 letters or digits"
    const val confirmAccountNumberLabel = "Confirm account number"
    const val confirmAccountNumberPlaceholder = "Re-enter account number"
    const val holderNameLabel = "Account holder name"
    const val holderNamePlaceholder = "Enter name as per bank records"

    const val chequeSectionTitle = "Cancelled cheque or bank proof"
    const val chequeHelper = "Upload PNG, JPEG or PDF (up to 1 MB)."
    const val pickCamera = "Camera"
    const val pickGallery = "Gallery"
    const val pickFile = "PDF / File"
    const val clearSlip = "Remove"

    const val slipRequiredError = "Upload a cancelled cheque or bank document."
    const val slipTypeError = "Choose a PNG, JPEG or PDF file."
    const val slipSizeError = "Choose a file no larger than 1 MB."
    const val bankNameError = "Enter a valid bank name."
    const val ifscFormatError = "Enter a valid 11-character IFSC."
    const val ifscLookupRequiredError = "Look up a valid IFSC first."
    const val accountNumberError = "Enter 6 to 25 letters or digits."
    const val confirmAccountNumberError = "The account numbers do not match."
    const val holderNameError = "Enter the account holder name."
    const val otpCodeError = "Enter the 6-digit OTP."

    const val otpMismatchTitle = "Name verification needed"
    const val sendOtpButton = "Send OTP"
    const val otpCodeLabel = "SMS OTP"
    const val otpCodePlaceholder = "6-digit OTP"
    const val verifyOtpButton = "Verify OTP & add"
    const val resendOtpButton = "Resend OTP"

    const val submitManualButton = "Submit with TPIN"
    const val submitManualBusy = "Submitting…"
    const val authorizeManualTitle = "Authorize manual bank account"

    const val pendingAccountsHeader = "Pending approval"
    const val deniedAccountsHeader = "Denied accounts"
    const val pendingStatus = "Pending"
    const val deniedStatus = "Denied"
    const val activeStatus = "Active"

    fun accountLimitMessage(max: Int): String =
        "You can have up to $max active or pending accounts. Delete an active account to add another."

    fun coolingDownHint(hours: Long): String =
        "New accounts have a ${hours}-hour waiting period before payouts are enabled."
}

@Composable
fun rememberSettlementStrings(): SettlementMessageSet {
    val config = LocalConfiguration.current
    val locale = config.locales[0] ?: Locale.getDefault()
    return SettlementStrings.forLocale(locale)
}
