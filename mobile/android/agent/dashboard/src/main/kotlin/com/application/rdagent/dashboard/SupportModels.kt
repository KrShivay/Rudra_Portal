package com.application.rdagent.dashboard

import androidx.compose.runtime.Composable
import androidx.compose.ui.platform.LocalConfiguration
import com.application.rdagent.common.api.generated.AppCreateSupportTicketRequestServiceCode
import com.application.rdagent.common.api.generated.AppGetSupportTicketResponse
import com.application.rdagent.common.api.generated.AppGetSupportTicketResponseStatus
import com.application.rdagent.common.api.generated.AppGetSupportTicketResponseTransactionServiceCode
import com.application.rdagent.common.api.generated.AppGetSupportTicketResponseTransactionStatus
import com.application.rdagent.common.api.generated.AppListSupportTicketsResponseItemsItem
import com.application.rdagent.common.api.generated.AppListSupportTicketsResponseItemsItemServiceCode
import com.application.rdagent.common.api.generated.AppListSupportTicketsResponseItemsItemStatus
import com.application.rdagent.common.api.generated.AppLookupSupportTransactionResponse
import com.application.rdagent.common.api.generated.AppLookupSupportTransactionResponseServiceCode
import com.application.rdagent.common.api.generated.AppLookupSupportTransactionResponseStatus
import com.application.rdagent.common.net.AgentCallException
import dev.rd.kit.ui.components.KitStatus
import java.util.Locale

data class SupportMessageSet(
    val raise: String,
    val myComplaints: String,
    val unavailable: String,
    val loading: String,
    val empty: String,
    val write: String,
    val emptyHelp: String,
    val subject: String,
    val description: String,
    val submit: String,
    val submitting: String,
    val submitted: String,
    val service: String,
    val chooseService: String,
    val generalComplaint: String,
    val serviceRequired: String,
    val noServices: String,
    val transactionId: String,
    val transactionRequired: String,
    val lookup: String,
    val lookingUp: String,
    val lookupRequired: String,
    val transaction: String,
    val amount: String,
    val status: String,
    val date: String,
    val open: String,
    val inReview: String,
    val resolved: String,
    val pending: String,
    val success: String,
    val failed: String,
    val reversed: String,
    val created: String,
    val updated: String,
    val reference: String,
    val copyReference: String,
    val view: String,
    val hide: String,
    val remarks: String,
    val noRemarks: String,
    val agent: String,
    val staff: String,
    val remark: String,
    val addRemark: String,
    val addingRemark: String,
    val remarkLength: String,
    val subjectRequired: String,
    val descriptionRequired: String,
    val escalate: String,
    val retry: String,
    val previousPage: String,
    val nextPage: String,
    val pageFormat: String,
    val ticketResolved: String,
    val rateLimitedWithRetry: String,
    val rateLimited: String,
    val fieldServiceError: String,
    val fieldTransactionRequiredError: String,
    val fieldTransactionNotFoundError: String,
)

object SupportStrings {
    val en = SupportMessageSet(
        raise = "Raise a complaint",
        myComplaints = "My complaints",
        unavailable = "Complaints unavailable",
        loading = "Loading complaints",
        empty = "No complaints on this page",
        write = "Write a complaint",
        emptyHelp = "Use the complaint form to ask for help with a transaction.",
        subject = "Subject",
        description = "Description",
        submit = "Submit complaint",
        submitting = "Submitting…",
        submitted = "Complaint submitted. Your reference is",
        service = "Service",
        chooseService = "Choose a service or leave it blank for a general complaint.",
        generalComplaint = "General complaint",
        serviceRequired = "Choose a payment service.",
        noServices = "No payment services found",
        transactionId = "Transaction ID",
        transactionRequired = "Enter the transaction ID.",
        lookup = "Find transaction",
        lookingUp = "Finding transaction…",
        lookupRequired = "Find the transaction before submitting.",
        transaction = "Transaction details",
        amount = "Amount",
        status = "Status",
        date = "Date",
        open = "Open",
        inReview = "In review",
        resolved = "Resolved",
        pending = "Pending",
        success = "Successful",
        failed = "Failed",
        reversed = "Reversed",
        created = "Created",
        updated = "Updated",
        reference = "Reference",
        copyReference = "Copy complaint reference",
        view = "View complaint",
        hide = "Hide complaint",
        remarks = "Remarks",
        noRemarks = "No remarks yet",
        agent = "You",
        staff = "Support",
        remark = "Remark",
        addRemark = "Add remark",
        addingRemark = "Adding…",
        remarkLength = "Enter at least 2 characters.",
        subjectRequired = "Enter at least 3 characters.",
        descriptionRequired = "Enter at least 10 characters.",
        escalate = "Escalate an unresolved complaint",
        retry = "Try again",
        previousPage = "Previous",
        nextPage = "Next",
        pageFormat = "Page %d",
        ticketResolved = "This complaint is resolved. You can no longer add remarks.",
        rateLimitedWithRetry = "Too many requests. Try again in %d seconds.",
        rateLimited = "Too many requests. Please wait and try again.",
        fieldServiceError = "Choose an enabled payment service.",
        fieldTransactionRequiredError = "Enter the transaction ID.",
        fieldTransactionNotFoundError = "No transaction with this ID was found for the selected service.",
    )

    val hi = SupportMessageSet(
        raise = "शिकायत दर्ज करें",
        myComplaints = "मेरी शिकायतें",
        unavailable = "शिकायतें उपलब्ध नहीं हैं",
        loading = "शिकायतें लोड हो रही हैं",
        empty = "इस पेज पर कोई शिकायत नहीं है",
        write = "शिकायत लिखें",
        emptyHelp = "लेनदेन में मदद के लिए शिकायत फ़ॉर्म का उपयोग करें।",
        subject = "विषय",
        description = "विवरण",
        submit = "शिकायत भेजें",
        submitting = "भेज रहे हैं…",
        submitted = "शिकायत भेज दी गई। आपका संदर्भ है",
        service = "सेवा",
        chooseService = "सेवा चुनें या सामान्य शिकायत के लिए इसे खाली छोड़ें।",
        generalComplaint = "सामान्य शिकायत",
        serviceRequired = "भुगतान सेवा चुनें।",
        noServices = "कोई भुगतान सेवा नहीं मिली",
        transactionId = "लेनदेन आईडी",
        transactionRequired = "लेनदेन आईडी दर्ज करें।",
        lookup = "लेनदेन खोजें",
        lookingUp = "लेनदेन खोज रहे हैं…",
        lookupRequired = "भेजने से पहले लेनदेन खोजें।",
        transaction = "लेनदेन का विवरण",
        amount = "राशि",
        status = "स्थिति",
        date = "तारीख",
        open = "खुली",
        inReview = "समीक्षा में",
        resolved = "हल हुई",
        pending = "लंबित",
        success = "सफल",
        failed = "असफल",
        reversed = "वापस हुआ",
        created = "दर्ज हुई",
        updated = "अपडेट हुई",
        reference = "संदर्भ",
        copyReference = "शिकायत का संदर्भ कॉपी करें",
        view = "शिकायत देखें",
        hide = "शिकायत छिपाएँ",
        remarks = "टिप्पणियाँ",
        noRemarks = "अभी कोई टिप्पणी नहीं है",
        agent = "आप",
        staff = "सहायता टीम",
        remark = "टिप्पणी",
        addRemark = "टिप्पणी जोड़ें",
        addingRemark = "जोड़ रहे हैं…",
        remarkLength = "कम से कम 2 अक्षर दर्ज करें।",
        subjectRequired = "कम से कम 3 अक्षरों का विषय दर्ज करें।",
        descriptionRequired = "कम से कम 10 अक्षरों का विवरण दर्ज करें।",
        escalate = "अनसुलझी शिकायत आगे बढ़ाएँ",
        retry = "फिर कोशिश करें",
        previousPage = "पिछला",
        nextPage = "अगला",
        pageFormat = "पेज %d",
        ticketResolved = "यह शिकायत हल हो चुकी है। अब आप टिप्पणी नहीं जोड़ सकते।",
        rateLimitedWithRetry = "बहुत अधिक अनुरोध। %d सेकंड में फिर कोशिश करें।",
        rateLimited = "बहुत अधिक अनुरोध। कृपया प्रतीक्षा करें और फिर कोशिश करें।",
        fieldServiceError = "कोई चालू भुगतान सेवा चुनें।",
        fieldTransactionRequiredError = "लेनदेन आईडी दर्ज करें।",
        fieldTransactionNotFoundError = "चुनी गई सेवा में इस आईडी का कोई लेनदेन नहीं मिला।",
    )

    fun forLang(lang: String): SupportMessageSet =
        if (lang.equals("hi", ignoreCase = true)) hi else en

    fun forLocale(locale: Locale = Locale.getDefault()): SupportMessageSet =
        if (locale.language.equals("hi", ignoreCase = true)) hi else en
}

@Composable
fun rememberSupportStrings(): SupportMessageSet {
    val config = LocalConfiguration.current
    val locale = config.locales[0] ?: Locale.getDefault()
    return SupportStrings.forLocale(locale)
}

data class SupportFieldErrors(
    val serviceCode: String? = null,
    val transactionRef: String? = null,
    val subject: String? = null,
    val description: String? = null,
)

data class SupportTransactionSnapshot(
    val serviceCode: String,
    val transactionRef: String,
    val amountPaise: Long,
    val statusCode: String,
    val createdAtIso: String,
)

data class SupportUiState(
    val availableServices: List<String> = emptyList(),
    val selectedService: String? = null,
    val transactionRef: String = "",
    val lookedUpTransaction: SupportTransactionSnapshot? = null,
    val lookingUp: Boolean = false,
    val subject: String = "",
    val description: String = "",
    val fieldErrors: SupportFieldErrors = SupportFieldErrors(),
    val submitting: Boolean = false,
    val createdReference: String? = null,
    val formError: String? = null,
    val page: Int = 1,
    val loadingList: Boolean = false,
    val listError: String? = null,
    val tickets: List<AppListSupportTicketsResponseItemsItem> = emptyList(),
    val hasMore: Boolean = false,
    val selectedTicketId: String? = null,
    val loadingDetail: Boolean = false,
    val detailError: String? = null,
    val detail: AppGetSupportTicketResponse? = null,
    val remarkText: String = "",
    val remarkFieldError: String? = null,
    val addingRemark: Boolean = false,
    val remarkError: String? = null,
)

object SupportMapping {
    val lookupServiceOrder = listOf("recharge", "bbps", "bc", "settlement", "aeps")
    private val refPattern = Regex("^[a-zA-Z0-9][a-zA-Z0-9_-]{0,119}$")

    fun normalizeServiceCode(service: String?): String? {
        val trimmed = service?.trim()?.lowercase()?.takeIf { it.isNotEmpty() } ?: return null
        return if (trimmed == "dmt") "bc" else trimmed
    }

    fun isValidReferencePrefill(reference: String?): Boolean {
        val trimmed = reference?.trim() ?: return false
        return refPattern.matches(trimmed)
    }

    fun toCreateServiceCode(code: String): AppCreateSupportTicketRequestServiceCode? = when (code) {
        "recharge" -> AppCreateSupportTicketRequestServiceCode.RECHARGE
        "bbps" -> AppCreateSupportTicketRequestServiceCode.BBPS
        "bc" -> AppCreateSupportTicketRequestServiceCode.BC
        "settlement" -> AppCreateSupportTicketRequestServiceCode.SETTLEMENT
        "aeps" -> AppCreateSupportTicketRequestServiceCode.AEPS
        else -> null
    }

    fun serviceCode(code: AppListSupportTicketsResponseItemsItemServiceCode?): String? = when (code) {
        AppListSupportTicketsResponseItemsItemServiceCode.RECHARGE -> "recharge"
        AppListSupportTicketsResponseItemsItemServiceCode.BBPS -> "bbps"
        AppListSupportTicketsResponseItemsItemServiceCode.BC -> "bc"
        AppListSupportTicketsResponseItemsItemServiceCode.SETTLEMENT -> "settlement"
        AppListSupportTicketsResponseItemsItemServiceCode.AEPS -> "aeps"
        null -> null
    }

    fun serviceCode(code: AppLookupSupportTransactionResponseServiceCode): String = when (code) {
        AppLookupSupportTransactionResponseServiceCode.RECHARGE -> "recharge"
        AppLookupSupportTransactionResponseServiceCode.BBPS -> "bbps"
        AppLookupSupportTransactionResponseServiceCode.BC -> "bc"
        AppLookupSupportTransactionResponseServiceCode.SETTLEMENT -> "settlement"
        AppLookupSupportTransactionResponseServiceCode.AEPS -> "aeps"
    }

    fun serviceCode(code: AppGetSupportTicketResponseTransactionServiceCode): String = when (code) {
        AppGetSupportTicketResponseTransactionServiceCode.RECHARGE -> "recharge"
        AppGetSupportTicketResponseTransactionServiceCode.BBPS -> "bbps"
        AppGetSupportTicketResponseTransactionServiceCode.BC -> "bc"
        AppGetSupportTicketResponseTransactionServiceCode.SETTLEMENT -> "settlement"
        AppGetSupportTicketResponseTransactionServiceCode.AEPS -> "aeps"
    }

    fun statusCode(status: AppLookupSupportTransactionResponseStatus): String = when (status) {
        AppLookupSupportTransactionResponseStatus.PENDING -> "pending"
        AppLookupSupportTransactionResponseStatus.SUCCESS -> "success"
        AppLookupSupportTransactionResponseStatus.FAILED -> "failed"
        AppLookupSupportTransactionResponseStatus.REVERSED -> "reversed"
    }

    fun statusCode(status: AppGetSupportTicketResponseTransactionStatus): String = when (status) {
        AppGetSupportTicketResponseTransactionStatus.PENDING -> "pending"
        AppGetSupportTicketResponseTransactionStatus.SUCCESS -> "success"
        AppGetSupportTicketResponseTransactionStatus.FAILED -> "failed"
        AppGetSupportTicketResponseTransactionStatus.REVERSED -> "reversed"
    }

    fun AppLookupSupportTransactionResponse.toSnapshot() = SupportTransactionSnapshot(
        serviceCode = serviceCode(serviceCode),
        transactionRef = transactionRef,
        amountPaise = amount,
        statusCode = statusCode(status),
        createdAtIso = createdAt,
    )

    fun AppGetSupportTicketResponse.transactionSnapshot(): SupportTransactionSnapshot? =
        transaction?.let { tx ->
            SupportTransactionSnapshot(
                serviceCode = serviceCode(tx.serviceCode),
                transactionRef = tx.transactionRef,
                amountPaise = tx.amount,
                statusCode = statusCode(tx.status),
                createdAtIso = tx.createdAt,
            )
        }

    fun ticketStatusLabel(status: AppListSupportTicketsResponseItemsItemStatus, strings: SupportMessageSet): String =
        when (status) {
            AppListSupportTicketsResponseItemsItemStatus.OPEN -> strings.open
            AppListSupportTicketsResponseItemsItemStatus.IN_REVIEW -> strings.inReview
            AppListSupportTicketsResponseItemsItemStatus.RESOLVED -> strings.resolved
        }

    fun ticketStatusLabel(status: AppGetSupportTicketResponseStatus, strings: SupportMessageSet): String =
        when (status) {
            AppGetSupportTicketResponseStatus.OPEN -> strings.open
            AppGetSupportTicketResponseStatus.IN_REVIEW -> strings.inReview
            AppGetSupportTicketResponseStatus.RESOLVED -> strings.resolved
        }

    fun ticketKitStatus(status: AppListSupportTicketsResponseItemsItemStatus): KitStatus = when (status) {
        AppListSupportTicketsResponseItemsItemStatus.OPEN -> KitStatus.Info
        AppListSupportTicketsResponseItemsItemStatus.IN_REVIEW -> KitStatus.Pending
        AppListSupportTicketsResponseItemsItemStatus.RESOLVED -> KitStatus.Success
    }

    fun ticketKitStatus(status: AppGetSupportTicketResponseStatus): KitStatus = when (status) {
        AppGetSupportTicketResponseStatus.OPEN -> KitStatus.Info
        AppGetSupportTicketResponseStatus.IN_REVIEW -> KitStatus.Pending
        AppGetSupportTicketResponseStatus.RESOLVED -> KitStatus.Success
    }

    fun txnStatusLabel(statusCode: String, strings: SupportMessageSet): String = when (statusCode) {
        "pending" -> strings.pending
        "success" -> strings.success
        "failed" -> strings.failed
        "reversed" -> strings.reversed
        else -> statusCode
    }

    fun translateFieldError(raw: String, strings: SupportMessageSet): String = when (raw) {
        "FIELD_SUPPORT_SERVICE" -> strings.fieldServiceError
        "FIELD_SUPPORT_TRANSACTION_REQUIRED" -> strings.fieldTransactionRequiredError
        "FIELD_SUPPORT_TRANSACTION_NOT_FOUND" -> strings.fieldTransactionNotFoundError
        else -> raw
    }

    fun formatRateLimitError(ex: AgentCallException, strings: SupportMessageSet): String {
        val seconds = ex.retryAfterSeconds
        return if (seconds != null && seconds > 0) {
            String.format(Locale.US, strings.rateLimitedWithRetry, seconds)
        } else {
            ex.message.ifBlank { strings.rateLimited }
        }
    }
}
