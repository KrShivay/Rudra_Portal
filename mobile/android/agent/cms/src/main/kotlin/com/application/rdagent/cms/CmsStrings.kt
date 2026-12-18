package com.application.rdagent.cms

import androidx.compose.runtime.Composable
import androidx.compose.ui.platform.LocalConfiguration
import java.util.Locale

data class CmsMessageSet(
    val title: String,
    val reportsContentDescription: String,
    val fetchReference: String,
    val fetching: String,
    val availableBalanceLabel: String,
    val unfinishedTitle: String,
    val unfinishedMessage: String,
    val resume: String,
    val billersUnavailable: String,
    val retry: String,
    val billerLabel: String,
    val selectBillerPlaceholder: String,
    val amountScreenTitle: String,
    val reviewAndConfirm: String,
    val gettingQuote: String,
    val noReferenceTitle: String,
    val noReferenceDesc: String,
    val customerReferenceLabel: String,
    val customerLabel: String,
    val dueDateLabel: String,
    val amountDueLabel: String,
    val availableToSpendLabel: String,
    val cashCollectedLabel: String,
    val confirmCollection: String,
    val submitting: String,
    val quoteUnavailableTitle: String,
    val quoteUnavailableDesc: String,
    val collectedAmountLabel: String,
    val serviceFeeLabel: String,
    val totalWalletDebitLabel: String,
    val pendingScreenTitle: String,
    val checkStatus: String,
    val checking: String,
    val pendingBadge: String,
    val pendingDefaultMessage: String,
    val paymentIdLabel: String,
    val receiptUnavailable: String,
    val reportsTitle: String,
    val refresh: String,
    val tabAll: String,
    val tabSuccess: String,
    val tabPending: String,
    val tabFailed: String,
    val providerReferenceLabel: String = "Provider reference",
) {
    fun reportTabLabel(tab: String): String = when (tab) {
        "all" -> tabAll
        "success" -> tabSuccess
        "pending" -> tabPending
        "failed" -> tabFailed
        else -> tab
    }
}

object CmsStrings {
    val en = CmsMessageSet(
        title = "Cash collection",
        reportsContentDescription = "Reports",
        fetchReference = "Fetch reference",
        fetching = "Fetching...",
        availableBalanceLabel = "Available balance:",
        unfinishedTitle = "Unfinished cash collection",
        unfinishedMessage = "You have a pending collection attempt that can be resumed.",
        resume = "Resume",
        billersUnavailable = "Billers unavailable",
        retry = "Retry",
        billerLabel = "Biller",
        selectBillerPlaceholder = "Select a biller",
        amountScreenTitle = "Collection amount",
        reviewAndConfirm = "Review & confirm",
        gettingQuote = "Getting quote...",
        noReferenceTitle = "No reference loaded",
        noReferenceDesc = "Go back and fetch a customer reference.",
        customerReferenceLabel = "Customer reference",
        customerLabel = "Customer",
        dueDateLabel = "Due date",
        amountDueLabel = "Amount due",
        availableToSpendLabel = "Available to spend",
        cashCollectedLabel = "Cash collected (₹)",
        confirmCollection = "Confirm collection",
        submitting = "Submitting...",
        quoteUnavailableTitle = "Quote unavailable",
        quoteUnavailableDesc = "Go back and review the amount.",
        collectedAmountLabel = "Collected amount",
        serviceFeeLabel = "Service fee",
        totalWalletDebitLabel = "Total wallet debit",
        pendingScreenTitle = "Collection pending",
        checkStatus = "Check status",
        checking = "Checking...",
        pendingBadge = "Pending",
        pendingDefaultMessage = "Collection is pending confirmation.",
        paymentIdLabel = "Payment ID",
        receiptUnavailable = "Receipt unavailable",
        reportsTitle = "Cash collection reports",
        refresh = "Refresh",
        tabAll = "All",
        tabSuccess = "Success",
        tabPending = "Pending",
        tabFailed = "Failed",
        providerReferenceLabel = "Provider reference",
    )

    val hi = CmsMessageSet(
        title = "नकद कलेक्शन",
        reportsContentDescription = "रिपोर्ट",
        fetchReference = "संदर्भ प्राप्त करें",
        fetching = "प्राप्त हो रहा है...",
        availableBalanceLabel = "उपलब्ध बैलेंस:",
        unfinishedTitle = "अधूरा नकद कलेक्शन",
        unfinishedMessage = "आपका एक लंबित कलेक्शन प्रयास है जिसे फिर से शुरू किया जा सकता है।",
        resume = "फिर शुरू करें",
        billersUnavailable = "बिलर उपलब्ध नहीं हैं",
        retry = "पुनः प्रयास करें",
        billerLabel = "बिलर",
        selectBillerPlaceholder = "बिलर चुनें",
        amountScreenTitle = "कलेक्शन राशि",
        reviewAndConfirm = "समीक्षा करें और पुष्टि करें",
        gettingQuote = "शुल्क की जाँच हो रही है...",
        noReferenceTitle = "कोई संदर्भ लोड नहीं है",
        noReferenceDesc = "वापस जाएँ और ग्राहक संदर्भ प्राप्त करें।",
        customerReferenceLabel = "ग्राहक संदर्भ",
        customerLabel = "ग्राहक",
        dueDateLabel = "देय तिथि",
        amountDueLabel = "देय राशि",
        availableToSpendLabel = "खर्च के लिए उपलब्ध",
        cashCollectedLabel = "प्राप्त नकद (₹)",
        confirmCollection = "कलेक्शन की पुष्टि करें",
        submitting = "सबमिट हो रहा है...",
        quoteUnavailableTitle = "शुल्क विवरण उपलब्ध नहीं है",
        quoteUnavailableDesc = "वापस जाएँ और राशि की समीक्षा करें।",
        collectedAmountLabel = "कलेक्शन राशि",
        serviceFeeLabel = "सेवा शुल्क",
        totalWalletDebitLabel = "कुल वॉलेट डेबिट",
        pendingScreenTitle = "कलेक्शन लंबित",
        checkStatus = "स्थिति जाँचें",
        checking = "जाँच हो रही है...",
        pendingBadge = "लंबित",
        pendingDefaultMessage = "कलेक्शन की पुष्टि लंबित है।",
        paymentIdLabel = "भुगतान आईडी",
        receiptUnavailable = "रसीद उपलब्ध नहीं है",
        reportsTitle = "नकद कलेक्शन रिपोर्ट",
        refresh = "रिफ़्रेश करें",
        tabAll = "सभी",
        tabSuccess = "सफल",
        tabPending = "लंबित",
        tabFailed = "विफल",
        providerReferenceLabel = "प्रदाता संदर्भ",
    )

    fun forLang(lang: String): CmsMessageSet =
        if (lang.equals("hi", ignoreCase = true)) hi else en

    fun forLocale(locale: Locale = Locale.getDefault()): CmsMessageSet =
        if (locale.language.equals("hi", ignoreCase = true)) hi else en
}

@Composable
fun rememberCmsStrings(): CmsMessageSet {
    val config = LocalConfiguration.current
    val locale = config.locales[0] ?: Locale.getDefault()
    return CmsStrings.forLocale(locale)
}
