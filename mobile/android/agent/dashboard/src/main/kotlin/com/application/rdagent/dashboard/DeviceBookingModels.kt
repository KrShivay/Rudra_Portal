package com.application.rdagent.dashboard

import androidx.compose.runtime.Composable
import androidx.compose.ui.platform.LocalConfiguration
import com.application.rdagent.common.api.generated.AppCreateDeviceBookingRequest
import com.application.rdagent.common.api.generated.AppCreateDeviceBookingRequestAddress
import com.application.rdagent.common.api.generated.AppGetDeviceBookingResponse
import com.application.rdagent.common.api.generated.AppListDeviceCatalogueResponseItemsItem
import com.application.rdagent.common.money.PendingMoneyRecord
import java.util.Locale

data class DeviceBookingMessageSet(
    val bookAction: String,
    val unavailableAction: String,
    val priceLabel: String,
    val depositLabel: String,
    val gstLabel: String,
    val totalPerUnitLabel: String,
    val dialogTitleFormat: String,
    val quantityLabel: String,
    val deliveryAddressTitle: String,
    val recipientLabel: String,
    val line1Label: String,
    val line2Label: String,
    val cityLabel: String,
    val stateLabel: String,
    val postalCodeLabel: String,
    val requiredError: String,
    val postalCodeError: String,
    val totalToPayLabel: String,
    val walletBalanceLabel: String,
    val continueToTpinLabel: String,
    val retryWithTpinLabel: String,
    val submittingLabel: String,
    val cancelLabel: String,
    val closeLabel: String,
    val confirmTpinTitle: String,
    val pendingBannerTitle: String,
    val pendingBannerMessage: String,
    val pendingResumeLabel: String,
    val pendingCheckStatusLabel: String,
    val pendingCheckingLabel: String,
    val resultSuccessTitle: String,
    val resultPendingTitle: String,
    val resultFailedTitle: String,
    val bookingIdLabel: String,
    val deviceLabel: String,
    val totalPaidLabel: String,
    val courierLabel: String,
    val trackingNumberLabel: String,
    val statusLabel: String,
    val historyTitle: String,
    val detailsTitle: String,
    val detailsUnavailableTitle: String,
    val trackAction: String,
    val priceChangedNotice: String,
    val insufficientBalanceNotice: String,
    val tpinLockedNotice: String,
    val statusPending: String,
    val statusFailed: String,
    val statusBooked: String,
    val statusDispatched: String,
    val statusDelivered: String,
    val statusCancelled: String,
    val statusRefunded: String,
    val retryLabel: String,
)

object DeviceBookingStrings {
    val en = DeviceBookingMessageSet(
        bookAction = "Book",
        unavailableAction = "Unavailable",
        priceLabel = "Device price",
        depositLabel = "Refundable deposit",
        gstLabel = "GST",
        totalPerUnitLabel = "Total per unit",
        dialogTitleFormat = "Book %s",
        quantityLabel = "Quantity",
        deliveryAddressTitle = "Delivery address",
        recipientLabel = "Recipient name",
        line1Label = "Address line 1",
        line2Label = "Address line 2 (optional)",
        cityLabel = "City",
        stateLabel = "State",
        postalCodeLabel = "PIN code",
        requiredError = "Required",
        postalCodeError = "Enter a 6-digit PIN code",
        totalToPayLabel = "Total to pay",
        walletBalanceLabel = "Wallet balance",
        continueToTpinLabel = "Continue to TPIN",
        retryWithTpinLabel = "Retry with TPIN",
        submittingLabel = "Booking…",
        cancelLabel = "Cancel",
        closeLabel = "Close",
        confirmTpinTitle = "Confirm booking with TPIN",
        pendingBannerTitle = "Device booking pending",
        pendingBannerMessage = "Your earlier booking is still waiting for confirmation. Check status or retry with a fresh TPIN.",
        pendingResumeLabel = "Retry with TPIN",
        pendingCheckStatusLabel = "Check status",
        pendingCheckingLabel = "Checking…",
        resultSuccessTitle = "Device booked",
        resultPendingTitle = "Booking pending",
        resultFailedTitle = "Booking failed",
        bookingIdLabel = "Booking ID",
        deviceLabel = "Device",
        totalPaidLabel = "Total paid",
        courierLabel = "Courier",
        trackingNumberLabel = "Tracking number",
        statusLabel = "Status",
        historyTitle = "Booking history",
        detailsTitle = "Booking details",
        detailsUnavailableTitle = "Booking details unavailable",
        trackAction = "Track",
        priceChangedNotice = "The device price changed. Review the updated price and try again.",
        insufficientBalanceNotice = "Insufficient wallet balance for this booking.",
        tpinLockedNotice = "TPIN locked — contact support.",
        statusPending = "Pending",
        statusFailed = "Failed",
        statusBooked = "Booked",
        statusDispatched = "Dispatched",
        statusDelivered = "Delivered",
        statusCancelled = "Cancelled",
        statusRefunded = "Refunded",
        retryLabel = "Retry",
    )

    val hi = DeviceBookingMessageSet(
        bookAction = "बुक करें",
        unavailableAction = "उपलब्ध नहीं",
        priceLabel = "डिवाइस कीमत",
        depositLabel = "वापसी योग्य जमा",
        gstLabel = "GST",
        totalPerUnitLabel = "प्रति यूनिट कुल",
        dialogTitleFormat = "%s बुक करें",
        quantityLabel = "संख्या",
        deliveryAddressTitle = "डिलीवरी पता",
        recipientLabel = "प्राप्तकर्ता का नाम",
        line1Label = "पता पंक्ति 1",
        line2Label = "पता पंक्ति 2 (वैकल्पिक)",
        cityLabel = "शहर",
        stateLabel = "राज्य",
        postalCodeLabel = "पिन कोड",
        requiredError = "आवश्यक है",
        postalCodeError = "6 अंकों का पिन कोड दर्ज करें",
        totalToPayLabel = "कुल भुगतान",
        walletBalanceLabel = "वॉलेट बैलेंस",
        continueToTpinLabel = "TPIN पर आगे बढ़ें",
        retryWithTpinLabel = "TPIN से दोबारा कोशिश करें",
        submittingLabel = "बुक हो रहा है…",
        cancelLabel = "रद्द करें",
        closeLabel = "बंद करें",
        confirmTpinTitle = "TPIN से बुकिंग की पुष्टि करें",
        pendingBannerTitle = "डिवाइस बुकिंग लंबित है",
        pendingBannerMessage = "आपकी पिछली बुकिंग की पुष्टि अभी बाकी है। स्थिति जांचें या नए TPIN से दोबारा कोशिश करें।",
        pendingResumeLabel = "TPIN से दोबारा कोशिश करें",
        pendingCheckStatusLabel = "स्थिति देखें",
        pendingCheckingLabel = "जांच हो रही है…",
        resultSuccessTitle = "डिवाइस बुक हो गया",
        resultPendingTitle = "बुकिंग लंबित है",
        resultFailedTitle = "बुकिंग विफल रही",
        bookingIdLabel = "बुकिंग आईडी",
        deviceLabel = "डिवाइस",
        totalPaidLabel = "कुल भुगतान",
        courierLabel = "कूरियर",
        trackingNumberLabel = "ट्रैकिंग नंबर",
        statusLabel = "स्थिति",
        historyTitle = "बुकिंग इतिहास",
        detailsTitle = "बुकिंग विवरण",
        detailsUnavailableTitle = "बुकिंग विवरण उपलब्ध नहीं है",
        trackAction = "ट्रैक करें",
        priceChangedNotice = "डिवाइस की कीमत बदल गई है। नई कीमत देखकर फिर कोशिश करें।",
        insufficientBalanceNotice = "इस बुकिंग के लिए वॉलेट में पर्याप्त बैलेंस नहीं है।",
        tpinLockedNotice = "TPIN लॉक है — सपोर्ट से संपर्क करें।",
        statusPending = "लंबित",
        statusFailed = "विफल",
        statusBooked = "बुक हुआ",
        statusDispatched = "भेज दिया गया",
        statusDelivered = "डिलीवर हुआ",
        statusCancelled = "रद्द",
        statusRefunded = "रिफंड हुआ",
        retryLabel = "फिर कोशिश करें",
    )

    fun forLang(lang: String): DeviceBookingMessageSet = if (lang == "hi") hi else en
}

@Composable
internal fun rememberDeviceBookingStrings(): DeviceBookingMessageSet {
    val locale = LocalConfiguration.current.locales.get(0) ?: Locale.getDefault()
    return DeviceBookingStrings.forLang(locale.language)
}

data class DeviceBookingDraft(
    val model: AppListDeviceCatalogueResponseItemsItem,
    val quantity: Int = 1,
    val recipient: String = "",
    val line1: String = "",
    val line2: String = "",
    val city: String = "",
    val state: String = "",
    val postalCode: String = "",
) {
    val totalPaise: Long get() = model.total * quantity.toLong()

    fun payloadSignature(): String = listOf(
        model.id,
        quantity.toString(),
        totalPaise.toString(),
        recipient.trim(),
        line1.trim(),
        line2.trim(),
        city.trim(),
        state.trim(),
        postalCode.trim(),
    ).joinToString("|")

    fun toRequest(tpin: String): AppCreateDeviceBookingRequest = AppCreateDeviceBookingRequest(
        modelId = model.id,
        quantity = quantity.toLong(),
        total = totalPaise,
        address = AppCreateDeviceBookingRequestAddress(
            recipient = recipient.trim(),
            line1 = line1.trim(),
            line2 = line2.trim().takeIf { it.isNotEmpty() },
            city = city.trim(),
            state = state.trim(),
            postalCode = postalCode.trim(),
        ),
        tpin = tpin,
    )
}

data class DeviceBookingFieldErrors(
    val recipient: String? = null,
    val line1: String? = null,
    val city: String? = null,
    val state: String? = null,
    val postalCode: String? = null,
) {
    val hasAny: Boolean
        get() = recipient != null || line1 != null || city != null || state != null || postalCode != null
}

enum class DeviceBookingOutcomeKind { SUCCESS, PENDING, FAILED }

data class DeviceBookingResult(
    val kind: DeviceBookingOutcomeKind,
    val booking: AppGetDeviceBookingResponse? = null,
    val message: String? = null,
    val requestId: String? = null,
    val code: String? = null,
)

data class PendingDeviceBookingUi(
    val record: PendingMoneyRecord,
    val checking: Boolean = false,
)

internal fun validateDeviceBookingDraft(
    draft: DeviceBookingDraft,
    strings: DeviceBookingMessageSet,
): DeviceBookingFieldErrors = DeviceBookingFieldErrors(
    recipient = if (draft.recipient.trim().isEmpty()) strings.requiredError else null,
    line1 = if (draft.line1.trim().isEmpty()) strings.requiredError else null,
    city = if (draft.city.trim().isEmpty()) strings.requiredError else null,
    state = if (draft.state.trim().isEmpty()) strings.requiredError else null,
    postalCode = if (!Regex("^[1-9][0-9]{5}$").matches(draft.postalCode.trim())) strings.postalCodeError else null,
)

internal fun deviceBookingStatusLabel(statusName: String, strings: DeviceBookingMessageSet): String = when (statusName.uppercase()) {
    "PENDING" -> strings.statusPending
    "FAILED" -> strings.statusFailed
    "BOOKED" -> strings.statusBooked
    "DISPATCHED" -> strings.statusDispatched
    "DELIVERED" -> strings.statusDelivered
    "CANCELLED" -> strings.statusCancelled
    "REFUNDED" -> strings.statusRefunded
    else -> statusName.lowercase().replaceFirstChar { it.uppercaseChar() }
}
