package com.application.rdagent.network

import androidx.compose.runtime.Composable
import androidx.compose.ui.platform.LocalConfiguration
import java.util.Locale

data class NetworkMessageSet(
    val networkAgentLabel: String,
    val networkAgentPlaceholder: String,
    val loadingAgentsPlaceholder: String,
    val searchAgentPlaceholder: String,
    val noMatchingAgents: String,
    val amountLabel: String,
    val amountPlaceholder: String,
    val remarksLabel: String,
    val remarksPlaceholder: String,
    val noTransfersTitle: String,
    val noTransfersDescription: String,
    val filterAll: String,
    val filterSent: String,
    val filterReceived: String,
    val title: String = "Network transfers",
    val reviewTransferButton: String = "Review transfer",
    val pendingTransferFoundTitle: String = "Pending transfer found",
    val availableBalanceLabel: String = "Available balance:",
    val transferHistoryTitle: String = "Transfer history",
    val refreshButton: String = "Refresh",
    val transferHistoryUnavailable: String = "Transfer history unavailable",
    val previousButton: String = "Previous",
    val nextButton: String = "Next",
    val couldNotLoadAgents: String = "Could not load network agents",
    val firstMatchesLabel: String = "First matches",
    val moreMatchesLabel: String = "More matches",
    val agentIdOrMobileLabel: String = "Agent ID or mobile number",
    val agentIdOrMobilePlaceholder: String = "10-digit mobile or agent UUID",
    val continueToTpinButton: String = "Continue to TPIN",
    val quoteUnavailableTitle: String = "Quote unavailable",
    val quoteUnavailableDesc: String = "Go back and enter recipient and amount.",
    val transferPendingTitle: String = "Transfer pending",
    val checkStatusButton: String = "Check status",
    val pendingBadge: String = "Pending",
    val transferReceiptTitle: String = "Transfer receipt",
    val transferDetailsUnavailable: String = "Transfer details unavailable",
    // Receipt rows
    val serviceCreditToNetwork: String = "Credit to network",
    val serviceInterNetwork: String = "Inter-network transfer",
    val serviceNetworkReversal: String = "Network reversal",
    val reversalTabLabel: String = "Reversal",
    val reversalMembersTitle: String = "Network members",
    val memberBalanceLabel: String = "Agent balance",
    val reversalConsentLabel: String = "Reversal consent",
    val consentAcceptedLabel: String = "Consent accepted",
    val consentRequiredLabel: String = "Consent required",
    val reverseActionLabel: String = "Reverse",
    val changeMemberLabel: String = "Change",
    val reversalAmountPlaceholder: String = "Whole rupees (₹1–₹5,000)",
    val reversalRemarksPlaceholder: String = "Up to 30 English letters, digits or spaces",
    val reviewReversalButton: String = "Review reversal",
    val confirmReversalButton: String = "Confirm reversal",
    val reversalPendingTitle: String = "Reversal pending",
    val reversalHistoryTitle: String = "Reversal history",
    val noReversalsTitle: String = "No reversals today",
    val noReversalsDescription: String = "Reversals from today appear here.",
    val retryWithTpinButton: String = "Retry same reversal",
    val memberDebitLabel: String = "Member wallet debit",
    val walletCreditLabel: String = "Your wallet credit",
    val reversalTpinHint: String = "You will be asked to enter your 6-digit TPIN to authorize this reversal.",
    val receiptRecipient: String = "Recipient",
    val receiptSender: String = "Sender",
    val receiptRecipientId: String = "Recipient ID",
    val receiptSenderId: String = "Sender ID",
    val receiptMobileNumber: String = "Mobile number",
    val receiptAmount: String = "Amount",
    val receiptServiceFee: String = "Service fee",
    val receiptRemarks: String = "Remarks",
) {
    fun directionFilterLabel(filter: NetworkDirectionFilter): String = when (filter) {
        NetworkDirectionFilter.ALL -> filterAll
        NetworkDirectionFilter.SENT -> filterSent
        NetworkDirectionFilter.RECEIVED -> filterReceived
    }

    fun kindLabel(kind: NetworkKind): String = when (kind) {
        NetworkKind.CREDIT -> serviceCreditToNetwork
        NetworkKind.INTER_NETWORK -> serviceInterNetwork
        NetworkKind.REVERSAL -> reversalTabLabel
    }
}

object NetworkStrings {
    val en = NetworkMessageSet(
        networkAgentLabel = "Network agent",
        networkAgentPlaceholder = "Select network agent",
        loadingAgentsPlaceholder = "Loading agents…",
        searchAgentPlaceholder = "Search by name or mobile…",
        noMatchingAgents = "No matching agents",
        amountLabel = "Amount (₹)",
        amountPlaceholder = "Enter amount (min ₹1)",
        remarksLabel = "Remarks (optional)",
        remarksPlaceholder = "Optional note",
        noTransfersTitle = "No transfers today",
        noTransfersDescription = "Transfers from today appear here.",
        filterAll = "All",
        filterSent = "Sent",
        filterReceived = "Received",
    )

    val hi = NetworkMessageSet(
        networkAgentLabel = "नेटवर्क एजेंट",
        networkAgentPlaceholder = "नेटवर्क एजेंट चुनें",
        loadingAgentsPlaceholder = "एजेंट लोड हो रहे हैं…",
        searchAgentPlaceholder = "नाम या मोबाइल से खोजें…",
        noMatchingAgents = "कोई मिलता-जुलता एजेंट नहीं मिला",
        amountLabel = "राशि (₹)",
        amountPlaceholder = "राशि दर्ज करें (न्यूनतम ₹1)",
        remarksLabel = "टिप्पणी (वैकल्पिक)",
        remarksPlaceholder = "वैकल्पिक नोट",
        noTransfersTitle = "आज कोई ट्रांसफर नहीं",
        noTransfersDescription = "आज के ट्रांसफर यहाँ दिखाई देंगे।",
        filterAll = "सभी",
        filterSent = "भेजे गए",
        filterReceived = "प्राप्त",
        title = "नेटवर्क ट्रांसफर",
        reviewTransferButton = "ट्रांसफर की समीक्षा करें",
        pendingTransferFoundTitle = "लंबित ट्रांसफर मिला",
        availableBalanceLabel = "उपलब्ध बैलेंस:",
        transferHistoryTitle = "ट्रांसफर इतिहास",
        refreshButton = "रीफ़्रेश करें",
        transferHistoryUnavailable = "ट्रांसफर इतिहास उपलब्ध नहीं है",
        previousButton = "पिछला",
        nextButton = "अगला",
        couldNotLoadAgents = "नेटवर्क एजेंट लोड नहीं हो सके",
        firstMatchesLabel = "पहले परिणाम",
        moreMatchesLabel = "अधिक परिणाम",
        agentIdOrMobileLabel = "एजेंट ID या मोबाइल नंबर",
        agentIdOrMobilePlaceholder = "10 अंकों का मोबाइल या एजेंट UUID",
        continueToTpinButton = "TPIN पर आगे बढ़ें",
        quoteUnavailableTitle = "कोट उपलब्ध नहीं है",
        quoteUnavailableDesc = "वापस जाएँ और प्राप्तकर्ता व राशि दर्ज करें।",
        transferPendingTitle = "ट्रांसफर लंबित",
        checkStatusButton = "स्थिति जाँचें",
        pendingBadge = "लंबित",
        transferReceiptTitle = "ट्रांसफर रसीद",
        transferDetailsUnavailable = "ट्रांसफर विवरण उपलब्ध नहीं",
        serviceCreditToNetwork = "नेटवर्क क्रेडिट",
        serviceInterNetwork = "इंटर-नेटवर्क ट्रांसफर",
        serviceNetworkReversal = "नेटवर्क रिवर्सल",
        reversalTabLabel = "रिवर्सल",
        reversalMembersTitle = "नेटवर्क के सदस्य",
        memberBalanceLabel = "एजेंट का बैलेंस",
        reversalConsentLabel = "रिवर्सल की सहमति",
        consentAcceptedLabel = "सहमति मिली",
        consentRequiredLabel = "सहमति चाहिए",
        reverseActionLabel = "रिवर्स करें",
        changeMemberLabel = "बदलें",
        reversalAmountPlaceholder = "पूरे रुपये (₹1–₹5,000)",
        reversalRemarksPlaceholder = "अधिकतम 30 अंग्रेज़ी अक्षर, अंक या स्पेस",
        reviewReversalButton = "रिवर्सल की समीक्षा करें",
        confirmReversalButton = "रिवर्सल की पुष्टि करें",
        reversalPendingTitle = "रिवर्सल लंबित",
        reversalHistoryTitle = "रिवर्सल का इतिहास",
        noReversalsTitle = "आज कोई रिवर्सल नहीं है",
        noReversalsDescription = "आज के रिवर्सल यहाँ दिखाई देंगे।",
        retryWithTpinButton = "वही रिवर्सल फिर भेजें",
        memberDebitLabel = "सदस्य के वॉलेट से कटेगा",
        walletCreditLabel = "आपके वॉलेट में जुड़ेगा",
        reversalTpinHint = "इस रिवर्सल की पुष्टि के लिए आपसे 6 अंकों का TPIN माँगा जाएगा।",
        receiptRecipient = "प्राप्तकर्ता",
        receiptSender = "प्रेषक",
        receiptRecipientId = "प्राप्तकर्ता ID",
        receiptSenderId = "प्रेषक ID",
        receiptMobileNumber = "मोबाइल नंबर",
        receiptAmount = "राशि",
        receiptServiceFee = "सेवा शुल्क",
        receiptRemarks = "टिप्पणी",
    )

    fun forLang(lang: String): NetworkMessageSet =
        if (lang.equals("hi", ignoreCase = true)) hi else en

    fun forLocale(locale: Locale = Locale.getDefault()): NetworkMessageSet =
        if (locale.language.equals("hi", ignoreCase = true)) hi else en
}

@Composable
fun rememberNetworkStrings(): NetworkMessageSet {
    val config = LocalConfiguration.current
    val locale = config.locales[0] ?: Locale.getDefault()
    return NetworkStrings.forLocale(locale)
}
