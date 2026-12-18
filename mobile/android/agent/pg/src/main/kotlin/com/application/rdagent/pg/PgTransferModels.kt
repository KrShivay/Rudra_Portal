package com.application.rdagent.pg

import com.application.rdagent.common.api.generated.AppConfirmPgImpsBeneficiaryRequest
import com.application.rdagent.common.api.generated.AppConfirmPgImpsBeneficiaryRequestService
import com.application.rdagent.common.api.generated.AppCreatePgImpsTransferRequest
import com.application.rdagent.common.api.generated.AppCreatePgImpsTransferRequestService
import com.application.rdagent.common.api.generated.AppCreatePgImpsTransferResponse
import com.application.rdagent.common.api.generated.AppCreatePgImpsTransferResponseStatus
import com.application.rdagent.common.api.generated.AppCreatePgInterTransferRequest
import com.application.rdagent.common.api.generated.AppCreatePgInterTransferRequestMode
import com.application.rdagent.common.api.generated.AppCreatePgInterTransferResponse
import com.application.rdagent.common.api.generated.AppCreatePgIntraTransferRequest
import com.application.rdagent.common.api.generated.AppCreatePgIntraTransferResponse
import com.application.rdagent.common.api.generated.AppCreatePgTopUpRequest
import com.application.rdagent.common.api.generated.AppDeactivatePgImpsBeneficiaryRequest
import com.application.rdagent.common.api.generated.AppDeactivatePgImpsBeneficiaryRequestService
import com.application.rdagent.common.api.generated.AppGetPgCreditRequestResponse
import com.application.rdagent.common.api.generated.AppGetPgCreditRequestResponseMode
import com.application.rdagent.common.api.generated.AppGetPgImpsTransferResponse
import com.application.rdagent.common.api.generated.AppGetPgImpsTransferResponseStatus
import com.application.rdagent.common.api.generated.AppGetPgTopUpResponse
import com.application.rdagent.common.api.generated.AppGetPgTransferConfigResponse
import com.application.rdagent.common.api.generated.AppListPgCreditAccountsResponseAccountsItem
import com.application.rdagent.common.api.generated.AppListPgCreditAccountsResponseAccountsItemModesItem
import com.application.rdagent.common.api.generated.AppListPgCreditAccountsResponseLimits
import com.application.rdagent.common.api.generated.AppListPgImpsBanksResponseItemsItem
import com.application.rdagent.common.api.generated.AppListPgImpsTransfersResponseItemsItem
import com.application.rdagent.common.api.generated.AppListPgInterAgentsResponseItemsItem
import com.application.rdagent.common.api.generated.AppListPgInterAgentsResponseItemsItemRelationship
import com.application.rdagent.common.api.generated.AppLookupPgImpsPincodeRequest
import com.application.rdagent.common.api.generated.AppLookupPgImpsSenderRequest
import com.application.rdagent.common.api.generated.AppLookupPgImpsSenderRequestService
import com.application.rdagent.common.api.generated.AppLookupPgIntraRecipientRequest
import com.application.rdagent.common.api.generated.AppLookupPgIntraRecipientResponse
import com.application.rdagent.common.api.generated.AppQuotePgImpsPennyDropRequest
import com.application.rdagent.common.api.generated.AppQuotePgImpsPennyDropRequestService
import com.application.rdagent.common.api.generated.AppQuotePgImpsPennyDropResponse
import com.application.rdagent.common.api.generated.AppQuotePgImpsTransferRequest
import com.application.rdagent.common.api.generated.AppQuotePgImpsTransferRequestService
import com.application.rdagent.common.api.generated.AppQuotePgImpsTransferResponse
import com.application.rdagent.common.api.generated.AppQuotePgIntraTransferRequest
import com.application.rdagent.common.api.generated.AppQuotePgIntraTransferResponse
import com.application.rdagent.common.api.generated.AppRegisterPgImpsSenderRequest
import com.application.rdagent.common.api.generated.AppRegisterPgImpsSenderRequestDocumentType
import com.application.rdagent.common.api.generated.AppRegisterPgImpsSenderRequestGender
import com.application.rdagent.common.api.generated.AppRegisterPgImpsSenderRequestService
import com.application.rdagent.common.api.generated.AppSearchPgInterAgentRequest
import com.application.rdagent.common.api.generated.AppSearchPgInterAgentResponse
import com.application.rdagent.common.api.generated.AppSearchPgInterAgentResponseRelationship
import com.application.rdagent.common.api.generated.AppVerifyPgImpsBeneficiaryRequest
import com.application.rdagent.common.api.generated.AppVerifyPgImpsBeneficiaryRequestService
import com.application.rdagent.common.api.generated.AppVerifyPgImpsBeneficiaryResponse
import com.application.rdagent.common.api.generated.AppVerifyPgImpsOtpRequest
import com.application.rdagent.common.api.generated.AppVerifyPgImpsOtpRequestService
import com.application.rdagent.common.ui.AgentStrings
import com.application.rdagent.common.ui.ReceiptAudience
import com.application.rdagent.common.ui.ReceiptModel
import com.application.rdagent.common.ui.ReceiptRow
import com.application.rdagent.common.ui.ReceiptStatus
import com.application.rdagent.common.ui.formatRupees
import java.math.BigDecimal
import java.time.LocalDate
import java.time.Period
import java.time.ZoneId
import com.application.rdagent.common.AgentHost
import com.application.rdagent.common.api.generated.AppRoute
import com.application.rdagent.common.net.AgentCallException
import com.application.rdagent.common.net.AppJson
import dev.rd.kit.core.KitError
import kotlinx.serialization.KSerializer
import kotlinx.serialization.Serializable
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put

enum class PgImpsService(val apiValue: String) {
    SENDER_TRANSFER("SENDER_TRANSFER"),
    VENDOR_TRANSFER("VENDOR_TRANSFER"),
}

enum class PgImpsGender(val apiValue: String) {
    MALE("male"),
    FEMALE("female"),
    OTHER("other"),
}

enum class PgImpsDocType(val apiValue: String) {
    AADHAAR("aadhaar"),
    VOTER_ID("voter_id"),
}

@Serializable
data class PgImpsBeneficiaryDto(
    val id: String,
    val bankName: String,
    val accountNumber: String,
    val ifsc: String,
    val nickname: String,
    val holderName: String,
    val status: String,
)

@Serializable
data class PgImpsSenderProfileDto(
    val firstName: String,
    val lastName: String,
    val dob: String,
    val gender: String,
    val pincode: String,
    val stateName: String,
    val address1: String,
    val address2: String? = null,
    val district: String,
    val city: String,
    val documentType: String,
    val idLast4: String,
)

sealed interface PgImpsLookupState {
    data object Idle : PgImpsLookupState
    data class Found(
        val name: String,
        val mobile: String,
        val profile: PgImpsSenderProfileDto,
        val remainingDailyLimit: Long,
        val dailyLimit: Long,
        val beneficiaries: List<PgImpsBeneficiaryDto>,
    ) : PgImpsLookupState

    data object OtpRequired : PgImpsLookupState
    data object RegistrationRequired : PgImpsLookupState
}

fun parsePgImpsLookupResponse(
    element: JsonElement,
    json: kotlinx.serialization.json.Json,
): PgImpsLookupState {
    val obj = element as? JsonObject ?: return PgImpsLookupState.Idle
    return when (obj["status"]?.jsonPrimitive?.contentOrNull) {
        "found" -> {
            val name = obj["name"]?.jsonPrimitive?.contentOrNull.orEmpty()
            val mobile = obj["mobile"]?.jsonPrimitive?.contentOrNull.orEmpty()
            val profileEl = obj["profile"] ?: return PgImpsLookupState.Idle
            val profile = json.decodeFromJsonElement(PgImpsSenderProfileDto.serializer(), profileEl)
            val remaining = obj["remainingDailyLimit"]?.jsonPrimitive?.contentOrNull?.toLongOrNull() ?: 0L
            val daily = obj["dailyLimit"]?.jsonPrimitive?.contentOrNull?.toLongOrNull() ?: 0L
            val benesEl = obj["beneficiaries"]
            val benes = if (benesEl != null) {
                json.decodeFromJsonElement(
                    kotlinx.serialization.builtins.ListSerializer(PgImpsBeneficiaryDto.serializer()),
                    benesEl,
                )
            } else {
                emptyList()
            }
            PgImpsLookupState.Found(
                name = name,
                mobile = mobile,
                profile = profile,
                remainingDailyLimit = remaining,
                dailyLimit = daily,
                beneficiaries = benes,
            )
        }
        "otp_required" -> PgImpsLookupState.OtpRequired
        "registration_required" -> PgImpsLookupState.RegistrationRequired
        else -> PgImpsLookupState.Idle
    }
}

data class PgImpsFieldErrors(
    val senderMobile: String? = null,
    val viewOtp: String? = null,
    val firstName: String? = null,
    val lastName: String? = null,
    val dob: String? = null,
    val pincode: String? = null,
    val stateName: String? = null,
    val district: String? = null,
    val city: String? = null,
    val address1: String? = null,
    val documentNumber: String? = null,
    val bank: String? = null,
    val accountNumber: String? = null,
    val ifsc: String? = null,
    val nickname: String? = null,
    val transferNickname: String? = null,
    val transferAmount: String? = null,
    val transferOtp: String? = null,
)

data class PgImpsUiState(
    val service: PgImpsService = PgImpsService.SENDER_TRANSFER,
    val transferConfig: AppGetPgTransferConfigResponse? = null,
    val loadingConfig: Boolean = false,
    val walletBalancePaise: Long? = null,
    val walletLoading: Boolean = false,
    val banks: List<AppListPgImpsBanksResponseItemsItem> = emptyList(),
    val senderMobileInput: String = "",
    val lookingUpSender: Boolean = false,
    val lookupState: PgImpsLookupState = PgImpsLookupState.Idle,
    // View OTP
    val viewOtpRef: String? = null,
    val viewOtpInput: String = "",
    val sendingViewOtp: Boolean = false,
    val verifyingViewOtp: Boolean = false,
    // Registration
    val regFirstName: String = "",
    val regLastName: String = "",
    val regDob: String = "",
    val regGender: PgImpsGender = PgImpsGender.MALE,
    val regPincode: String = "",
    val lookingUpPincode: Boolean = false,
    val regTehsils: List<String> = emptyList(),
    val regStateName: String = "",
    val regDistrict: String = "",
    val regCity: String = "",
    val regAddress1: String = "",
    val regAddress2: String = "",
    val regDocType: PgImpsDocType = PgImpsDocType.AADHAAR,
    val regDocNumber: String = "",
    val registeringSender: Boolean = false,
    // Add beneficiary
    val showAddBeneficiary: Boolean = false,
    val selectedBank: AppListPgImpsBanksResponseItemsItem? = null,
    val beneAccountNumber: String = "",
    val beneIfsc: String = "",
    val beneNickname: String = "",
    val quotingPennyDrop: Boolean = false,
    val pennyDropQuote: AppQuotePgImpsPennyDropResponse? = null,
    val verifyingPennyDrop: Boolean = false,
    val pennyDropResult: AppVerifyPgImpsBeneficiaryResponse? = null,
    val confirmingBeneficiary: Boolean = false,
    val pennyDropIdempotencyKey: String? = null,
    val deactivatingBeneficiaryId: String? = null,
    // Transfer
    val selectedBeneficiary: PgImpsBeneficiaryDto? = null,
    val transferNickname: String = "",
    val transferAmountInput: String = "",
    val isMerchantOtp: Boolean = false,
    val quotingTransfer: Boolean = false,
    val transferQuote: AppQuotePgImpsTransferResponse? = null,
    val transferOtpRef: String? = null,
    val transferOtpInput: String = "",
    val sendingTransferOtp: Boolean = false,
    val verifyingTransferOtp: Boolean = false,
    val transferOtpVerifiedRef: String? = null,
    val submittingTransfer: Boolean = false,
    val transferIdempotencyKey: String? = null,
    val recentTransfers: List<AppListPgImpsTransfersResponseItemsItem> = emptyList(),
    val loadingRecent: Boolean = false,
    val receipt: ReceiptModel? = null,
    val outcomeDialog: PgOutcomeDialogState? = null,
    val fieldErrors: PgImpsFieldErrors = PgImpsFieldErrors(),
    val validationErrorTick: Int = 0,
)

data class PgIntraFieldErrors(
    val recipientMobile: String? = null,
    val amount: String? = null,
    val customCharge: String? = null,
)

data class PgIntraFtUiState(
    val transferConfig: AppGetPgTransferConfigResponse? = null,
    val loadingConfig: Boolean = false,
    val walletBalancePaise: Long? = null,
    val walletLoading: Boolean = false,
    val recipientMobileInput: String = "",
    val lookingUpRecipient: Boolean = false,
    val recipient: AppLookupPgIntraRecipientResponse? = null,
    val amountInput: String = "",
    val customChargeInput: String = "0",
    val quoting: Boolean = false,
    val quote: AppQuotePgIntraTransferResponse? = null,
    val submitting: Boolean = false,
    val idempotencyKey: String? = null,
    val receipt: ReceiptModel? = null,
    val outcomeDialog: PgOutcomeDialogState? = null,
    val fieldErrors: PgIntraFieldErrors = PgIntraFieldErrors(),
    val validationErrorTick: Int = 0,
)

enum class PgInterMode(val apiValue: String) {
    PUSH("push"),
    PULL("pull"),
    PULL_ANY("pull_any"),
}

data class PgInterParty(
    val id: String,
    val name: String,
    val mobile: String,
    val zone: String,
    val balancePaise: Long?,
    val relationship: String, // "parent" | "sub_agent"
)

data class PgInterFieldErrors(
    val searchMobile: String? = null,
    val counterparty: String? = null,
    val mode: String? = null,
    val originalTransferId: String? = null,
    val amount: String? = null,
)

data class PgInterFtUiState(
    val transferConfig: AppGetPgTransferConfigResponse? = null,
    val loadingInitial: Boolean = false,
    val walletBalancePaise: Long? = null,
    val walletLoading: Boolean = false,
    val mappedAgents: List<PgInterParty> = emptyList(),
    val searchMobileInput: String = "",
    val searchingAgent: Boolean = false,
    val selectedParty: PgInterParty? = null,
    val mode: PgInterMode = PgInterMode.PUSH,
    val originalTransferIdInput: String = "",
    val reportPullCapPaise: Long? = null,
    val amountInput: String = "",
    val submitting: Boolean = false,
    val idempotencyKey: String? = null,
    val receipt: ReceiptModel? = null,
    val outcomeDialog: PgOutcomeDialogState? = null,
    val fieldErrors: PgInterFieldErrors = PgInterFieldErrors(),
    val validationErrorTick: Int = 0,
) {
    fun effectiveMaxCapPaise(): Long {
        val serverMax = transferConfig?.inter?.maxAmount ?: Long.MAX_VALUE
        val modeCap = when (mode) {
            PgInterMode.PUSH -> walletBalancePaise ?: Long.MAX_VALUE
            PgInterMode.PULL -> listOfNotNull(
                selectedParty?.balancePaise,
                reportPullCapPaise,
            ).minOrNull() ?: Long.MAX_VALUE
            PgInterMode.PULL_ANY -> selectedParty?.balancePaise ?: Long.MAX_VALUE
        }
        return minOf(serverMax, modeCap)
    }
}

data class PgAddFundsFieldErrors(
    val amount: String? = null,
)

data class PgAddFundsUiState(
    val transferConfig: AppGetPgTransferConfigResponse? = null,
    val loadingInitial: Boolean = false,
    val walletBalancePaise: Long? = null,
    val walletLoading: Boolean = false,
    val amountInput: String = "",
    val submitting: Boolean = false,
    val idempotencyKey: String? = null,
    val activeTopUpId: String? = null,
    val activeTopUpRequestId: String? = null,
    val hostedUrl: String? = null,
    val topUpStatus: AppGetPgTopUpResponse? = null,
    val pollingStatus: Boolean = false,
    val outcomeDialog: PgOutcomeDialogState? = null,
    val fieldErrors: PgAddFundsFieldErrors = PgAddFundsFieldErrors(),
    val validationErrorTick: Int = 0,
)

data class PgSlipDraft(
    val bytes: ByteArray,
    val contentType: String,
    val fileName: String,
    val slipId: String? = null,
) {
    override fun equals(other: Any?): Boolean =
        other is PgSlipDraft &&
            fileName == other.fileName &&
            contentType == other.contentType &&
            slipId == other.slipId &&
            bytes.contentEquals(other.bytes)

    override fun hashCode(): Int {
        var r = bytes.contentHashCode()
        r = 31 * r + contentType.hashCode()
        r = 31 * r + fileName.hashCode()
        r = 31 * r + (slipId?.hashCode() ?: 0)
        return r
    }
}

data class PgCreditFieldErrors(
    val accountId: String? = null,
    val mode: String? = null,
    val amount: String? = null,
    val depositDate: String? = null,
    val utr: String? = null,
    val branchName: String? = null,
    val branchCode: String? = null,
    val remarks: String? = null,
    val slip: String? = null,
)

data class PgCreditUiState(
    val loadingAccounts: Boolean = false,
    val accounts: List<AppListPgCreditAccountsResponseAccountsItem> = emptyList(),
    val limits: AppListPgCreditAccountsResponseLimits? = null,
    val selectedAccountId: String? = null,
    val selectedMode: AppListPgCreditAccountsResponseAccountsItemModesItem? = null,
    val amountInput: String = "",
    val depositDateInput: String = currentIstDateString(),
    val utrInput: String = "",
    val branchNameInput: String = "",
    val branchCodeInput: String = "",
    val remarksInput: String = "",
    val slip: PgSlipDraft? = null,
    val submitting: Boolean = false,
    val idempotencyKey: String? = null,
    val activeRequest: AppGetPgCreditRequestResponse? = null,
    val loadingStatus: Boolean = false,
    val outcomeDialog: PgOutcomeDialogState? = null,
    val fieldErrors: PgCreditFieldErrors = PgCreditFieldErrors(),
    val validationErrorTick: Int = 0,
) {
    fun selectedAccount(): AppListPgCreditAccountsResponseAccountsItem? =
        accounts.firstOrNull { it.id == selectedAccountId }
}

sealed interface PgTransferNavEvent {
    data object OpenImpsReceipt : PgTransferNavEvent
    data object OpenIntraReceipt : PgTransferNavEvent
    data object OpenInterReceipt : PgTransferNavEvent
    data class OpenTopUpHosted(val url: String) : PgTransferNavEvent
    data object OpenTopUpStatus : PgTransferNavEvent
    data object OpenCreditStatus : PgTransferNavEvent
    data object SessionExpired : PgTransferNavEvent
}

object PgTransferValidation {
    private val ALPHA_NAME_REGEX = Regex("^[A-Za-z]+(?: [A-Za-z]+)*$")
    private val PINCODE_REGEX = Regex("^[1-9]\\d{5}$")
    private val AADHAAR_REGEX = Regex("^\\d{12}$")
    private val VOTER_ID_REGEX = Regex("^[A-Za-z0-9]{10,15}$")
    private val NICKNAME_REGEX = Regex("^[A-Za-z0-9 .'-]{1,50}$")
    private val UTR_REGEX = Regex("^[A-Za-z0-9]{4,35}$")
    private val BRANCH_NAME_REGEX = Regex("^[A-Za-z0-9 .'-]{1,60}$")
    private val BRANCH_CODE_REGEX = Regex("^[A-Za-z0-9-]{1,15}$")
    private val PERCENT_REGEX = Regex("^\\d{1,3}(\\.\\d{1,2})?$")
    const val MAX_SLIP_BYTES = 1024 * 1024
    val ALLOWED_SLIP_TYPES = setOf("image/png", "image/jpeg")

    fun validAlphaName(value: String): Boolean {
        val t = value.trim()
        return t.length in 2..50 && ALPHA_NAME_REGEX.matches(t)
    }

    fun validDob(value: String): Boolean {
        val t = value.trim()
        val parsed = runCatching { LocalDate.parse(t) }.getOrNull() ?: return false
        val today = LocalDate.now(ZoneId.of("Asia/Kolkata"))
        val years = Period.between(parsed, today).years
        return years in 18..120
    }

    fun validPincode(value: String): Boolean = PINCODE_REGEX.matches(value.trim())

    fun validDocument(type: PgImpsDocType, number: String): Boolean {
        val t = number.trim()
        return when (type) {
            PgImpsDocType.AADHAAR -> AADHAAR_REGEX.matches(t)
            PgImpsDocType.VOTER_ID -> VOTER_ID_REGEX.matches(t)
        }
    }

    fun validNickname(value: String): Boolean = NICKNAME_REGEX.matches(value.trim())

    fun validUtr(value: String): Boolean = UTR_REGEX.matches(value.trim())

    fun validBranchName(value: String): Boolean = BRANCH_NAME_REGEX.matches(value.trim())

    fun validBranchCode(value: String): Boolean = BRANCH_CODE_REGEX.matches(value.trim())

    /** Converts a percentage string (0..100, up to 2 decimals) into integer basis points (0..10000). */
    fun parsePercentToBasisPoints(input: String): Long? {
        val t = input.trim()
        if (t.isEmpty()) return 0L
        if (!PERCENT_REGEX.matches(t)) return null
        return try {
            val bps = BigDecimal(t).movePointRight(2).longValueExact()
            if (bps in 0L..10000L) bps else null
        } catch (_: ArithmeticException) {
            null
        }
    }

    fun validateSlip(bytes: ByteArray, contentType: String, strings: PgTransferMessageSet): String? {
        if (contentType.lowercase() !in ALLOWED_SLIP_TYPES) return strings.slipRequired
        if (bytes.isEmpty() || bytes.size > MAX_SLIP_BYTES) return strings.slipRequired
        return null
    }

    fun mapImpsFieldErrors(fieldErrors: Map<String, List<String>>): PgImpsFieldErrors = PgImpsFieldErrors(
        senderMobile = fieldErrors["mobile"]?.firstOrNull(),
        viewOtp = fieldErrors["otp"]?.firstOrNull(),
        firstName = fieldErrors["firstName"]?.firstOrNull(),
        lastName = fieldErrors["lastName"]?.firstOrNull(),
        dob = fieldErrors["dob"]?.firstOrNull(),
        pincode = fieldErrors["pincode"]?.firstOrNull(),
        stateName = fieldErrors["stateName"]?.firstOrNull(),
        district = fieldErrors["district"]?.firstOrNull(),
        city = fieldErrors["city"]?.firstOrNull(),
        address1 = fieldErrors["address1"]?.firstOrNull(),
        documentNumber = (fieldErrors["idNumber"] ?: fieldErrors["documentType"])?.firstOrNull(),
        bank = fieldErrors["bankName"]?.firstOrNull(),
        accountNumber = fieldErrors["accountNumber"]?.firstOrNull(),
        ifsc = fieldErrors["ifsc"]?.firstOrNull(),
        nickname = fieldErrors["nickname"]?.firstOrNull(),
        transferNickname = fieldErrors["nickname"]?.firstOrNull(),
        transferAmount = fieldErrors["amount"]?.firstOrNull(),
        transferOtp = fieldErrors["otp"]?.firstOrNull(),
    )

    fun mapIntraFieldErrors(fieldErrors: Map<String, List<String>>): PgIntraFieldErrors = PgIntraFieldErrors(
        recipientMobile = (fieldErrors["mobile"] ?: fieldErrors["recipientId"])?.firstOrNull(),
        amount = (fieldErrors["amount"] ?: fieldErrors["expectedFinalAmount"])?.firstOrNull(),
        customCharge = fieldErrors["customBasisPoints"]?.firstOrNull(),
    )

    fun mapInterFieldErrors(fieldErrors: Map<String, List<String>>): PgInterFieldErrors = PgInterFieldErrors(
        searchMobile = fieldErrors["mobile"]?.firstOrNull(),
        counterparty = fieldErrors["counterpartyId"]?.firstOrNull(),
        mode = fieldErrors["mode"]?.firstOrNull(),
        originalTransferId = fieldErrors["originalTransferId"]?.firstOrNull(),
        amount = fieldErrors["amount"]?.firstOrNull(),
    )

    fun mapAddFundsFieldErrors(fieldErrors: Map<String, List<String>>): PgAddFundsFieldErrors =
        PgAddFundsFieldErrors(amount = fieldErrors["amount"]?.firstOrNull())

    fun mapCreditFieldErrors(fieldErrors: Map<String, List<String>>): PgCreditFieldErrors = PgCreditFieldErrors(
        accountId = fieldErrors["accountId"]?.firstOrNull(),
        mode = fieldErrors["mode"]?.firstOrNull(),
        amount = fieldErrors["amount"]?.firstOrNull(),
        depositDate = fieldErrors["depositDate"]?.firstOrNull(),
        utr = fieldErrors["utr"]?.firstOrNull(),
        branchName = fieldErrors["branchName"]?.firstOrNull(),
        branchCode = fieldErrors["branchCode"]?.firstOrNull(),
        remarks = fieldErrors["remarks"]?.firstOrNull(),
        slip = (fieldErrors["slipId"] ?: fieldErrors["slip"])?.firstOrNull(),
    )
}

object PgTransferBuilders {
    fun buildLookupSenderRequest(mobile: String, service: PgImpsService): AppLookupPgImpsSenderRequest =
        AppLookupPgImpsSenderRequest(
            mobile = mobile.trim(),
            service = if (service == PgImpsService.SENDER_TRANSFER) {
                AppLookupPgImpsSenderRequestService.SENDER_TRANSFER
            } else {
                AppLookupPgImpsSenderRequestService.VENDOR_TRANSFER
            },
        )

    fun buildPincodeRequest(pincode: String): AppLookupPgImpsPincodeRequest =
        AppLookupPgImpsPincodeRequest(pincode = pincode.trim())

    fun buildSendViewOtpJson(mobile: String, service: PgImpsService): JsonElement = buildJsonObject {
        put("purpose", "view")
        put("mobile", mobile.trim())
        put("service", service.apiValue)
    }

    fun buildSendTransferOtpJson(
        mobile: String,
        service: PgImpsService,
        beneficiaryId: String,
        amountPaise: Long,
        nickname: String,
        expectedChargesPaise: Long,
        isMerchantOtp: Boolean,
    ): JsonElement = buildJsonObject {
        put("purpose", "transfer")
        put("mobile", mobile.trim())
        put("service", service.apiValue)
        put("beneficiaryId", beneficiaryId)
        put("amount", amountPaise)
        put("nickname", nickname.trim())
        put("expectedCharges", expectedChargesPaise)
        put("isMerchantOtp", isMerchantOtp)
    }

    fun buildVerifyImpsOtpRequest(
        mobile: String,
        service: PgImpsService,
        otp: String,
        otpRef: String,
    ): AppVerifyPgImpsOtpRequest = AppVerifyPgImpsOtpRequest(
        mobile = mobile.trim(),
        service = if (service == PgImpsService.SENDER_TRANSFER) {
            AppVerifyPgImpsOtpRequestService.SENDER_TRANSFER
        } else {
            AppVerifyPgImpsOtpRequestService.VENDOR_TRANSFER
        },
        otp = otp.trim(),
        otpRef = otpRef,
    )

    fun buildRegisterSenderRequest(
        mobile: String,
        service: PgImpsService,
        firstName: String,
        lastName: String,
        dob: String,
        gender: PgImpsGender,
        pincode: String,
        stateName: String,
        address1: String,
        address2: String?,
        district: String,
        city: String,
        docType: PgImpsDocType,
        docNumber: String,
    ): AppRegisterPgImpsSenderRequest = AppRegisterPgImpsSenderRequest(
        mobile = mobile.trim(),
        service = if (service == PgImpsService.SENDER_TRANSFER) {
            AppRegisterPgImpsSenderRequestService.SENDER_TRANSFER
        } else {
            AppRegisterPgImpsSenderRequestService.VENDOR_TRANSFER
        },
        firstName = firstName.trim(),
        lastName = lastName.trim(),
        dob = dob.trim(),
        gender = when (gender) {
            PgImpsGender.MALE -> AppRegisterPgImpsSenderRequestGender.MALE
            PgImpsGender.FEMALE -> AppRegisterPgImpsSenderRequestGender.FEMALE
            PgImpsGender.OTHER -> AppRegisterPgImpsSenderRequestGender.OTHER
        },
        pincode = pincode.trim(),
        stateName = stateName.trim(),
        address1 = address1.trim(),
        address2 = address2?.trim()?.takeIf { it.isNotEmpty() },
        district = district.trim(),
        city = city.trim(),
        documentType = if (docType == PgImpsDocType.AADHAAR) {
            AppRegisterPgImpsSenderRequestDocumentType.AADHAAR
        } else {
            AppRegisterPgImpsSenderRequestDocumentType.VOTER_ID
        },
        idNumber = docNumber.trim(),
    )

    fun buildQuotePennyDropRequest(mobile: String, service: PgImpsService): AppQuotePgImpsPennyDropRequest =
        AppQuotePgImpsPennyDropRequest(
            mobile = mobile.trim(),
            service = if (service == PgImpsService.SENDER_TRANSFER) {
                AppQuotePgImpsPennyDropRequestService.SENDER_TRANSFER
            } else {
                AppQuotePgImpsPennyDropRequestService.VENDOR_TRANSFER
            },
        )

    fun buildVerifyBeneficiaryRequest(
        mobile: String,
        service: PgImpsService,
        bankName: String,
        accountNumber: String,
        ifsc: String,
        nickname: String,
        expectedChargesPaise: Long,
        tpin: String,
    ): AppVerifyPgImpsBeneficiaryRequest = AppVerifyPgImpsBeneficiaryRequest(
        mobile = mobile.trim(),
        service = if (service == PgImpsService.SENDER_TRANSFER) {
            AppVerifyPgImpsBeneficiaryRequestService.SENDER_TRANSFER
        } else {
            AppVerifyPgImpsBeneficiaryRequestService.VENDOR_TRANSFER
        },
        bankName = bankName.trim(),
        accountNumber = accountNumber.trim(),
        ifsc = ifsc.trim().uppercase(),
        nickname = nickname.trim(),
        expectedCharges = expectedChargesPaise,
        tpin = tpin,
    )

    fun buildConfirmBeneficiaryRequest(
        mobile: String,
        service: PgImpsService,
        verificationId: String,
    ): AppConfirmPgImpsBeneficiaryRequest = AppConfirmPgImpsBeneficiaryRequest(
        mobile = mobile.trim(),
        service = if (service == PgImpsService.SENDER_TRANSFER) {
            AppConfirmPgImpsBeneficiaryRequestService.SENDER_TRANSFER
        } else {
            AppConfirmPgImpsBeneficiaryRequestService.VENDOR_TRANSFER
        },
        verificationId = verificationId,
    )

    fun buildDeactivateBeneficiaryRequest(
        mobile: String,
        service: PgImpsService,
        beneficiaryId: String,
    ): AppDeactivatePgImpsBeneficiaryRequest = AppDeactivatePgImpsBeneficiaryRequest(
        mobile = mobile.trim(),
        service = if (service == PgImpsService.SENDER_TRANSFER) {
            AppDeactivatePgImpsBeneficiaryRequestService.SENDER_TRANSFER
        } else {
            AppDeactivatePgImpsBeneficiaryRequestService.VENDOR_TRANSFER
        },
        beneficiaryId = beneficiaryId,
    )

    fun buildQuoteImpsTransferRequest(
        mobile: String,
        service: PgImpsService,
        beneficiaryId: String,
        amountPaise: Long,
    ): AppQuotePgImpsTransferRequest = AppQuotePgImpsTransferRequest(
        mobile = mobile.trim(),
        service = if (service == PgImpsService.SENDER_TRANSFER) {
            AppQuotePgImpsTransferRequestService.SENDER_TRANSFER
        } else {
            AppQuotePgImpsTransferRequestService.VENDOR_TRANSFER
        },
        beneficiaryId = beneficiaryId,
        amount = amountPaise,
    )

    fun buildCreateImpsTransferRequest(
        mobile: String,
        service: PgImpsService,
        beneficiaryId: String,
        amountPaise: Long,
        nickname: String,
        expectedChargesPaise: Long,
        isMerchantOtp: Boolean,
        otpRef: String,
        tpin: String,
    ): AppCreatePgImpsTransferRequest = AppCreatePgImpsTransferRequest(
        mobile = mobile.trim(),
        service = if (service == PgImpsService.SENDER_TRANSFER) {
            AppCreatePgImpsTransferRequestService.SENDER_TRANSFER
        } else {
            AppCreatePgImpsTransferRequestService.VENDOR_TRANSFER
        },
        beneficiaryId = beneficiaryId,
        amount = amountPaise,
        nickname = nickname.trim(),
        expectedCharges = expectedChargesPaise,
        isMerchantOtp = isMerchantOtp,
        otpRef = otpRef,
        tpin = tpin,
    )

    fun buildLookupIntraRecipientRequest(mobile: String): AppLookupPgIntraRecipientRequest =
        AppLookupPgIntraRecipientRequest(mobile = mobile.trim())

    fun buildQuoteIntraRequest(
        recipientId: String,
        amountPaise: Long,
        customBasisPoints: Long,
    ): AppQuotePgIntraTransferRequest = AppQuotePgIntraTransferRequest(
        recipientId = recipientId,
        amount = amountPaise,
        customBasisPoints = customBasisPoints,
    )

    fun buildCreateIntraRequest(
        recipientId: String,
        amountPaise: Long,
        customBasisPoints: Long,
        expectedFinalAmountPaise: Long,
        tpin: String,
    ): AppCreatePgIntraTransferRequest = AppCreatePgIntraTransferRequest(
        recipientId = recipientId,
        amount = amountPaise,
        customBasisPoints = customBasisPoints,
        expectedFinalAmount = expectedFinalAmountPaise,
        tpin = tpin,
    )

    fun buildSearchInterAgentRequest(mobile: String): AppSearchPgInterAgentRequest =
        AppSearchPgInterAgentRequest(mobile = mobile.trim())

    fun buildCreateInterRequest(
        counterpartyId: String,
        amountPaise: Long,
        mode: PgInterMode,
        originalTransferId: String?,
        tpin: String,
    ): AppCreatePgInterTransferRequest = AppCreatePgInterTransferRequest(
        counterpartyId = counterpartyId,
        amount = amountPaise,
        mode = when (mode) {
            PgInterMode.PUSH -> AppCreatePgInterTransferRequestMode.PUSH
            PgInterMode.PULL -> AppCreatePgInterTransferRequestMode.PULL
            PgInterMode.PULL_ANY -> AppCreatePgInterTransferRequestMode.PULL_ANY
        },
        originalTransferId = if (mode == PgInterMode.PULL) originalTransferId?.trim() else null,
        tpin = tpin,
    )

    fun buildCreateTopUpRequest(amountPaise: Long, tpin: String): AppCreatePgTopUpRequest =
        AppCreatePgTopUpRequest(amount = amountPaise, tpin = tpin)

    fun buildCreatePgCreditRequestJson(
        accountId: String,
        mode: AppListPgCreditAccountsResponseAccountsItemModesItem,
        amountPaise: Long,
        depositDate: String,
        utr: String?,
        branchName: String,
        branchCode: String,
        remarks: String?,
        slipId: String?,
        tpin: String,
    ): JsonElement = buildJsonObject {
        put("accountId", accountId)
        put("mode", mode.name.lowercase())
        put("amount", amountPaise)
        put("depositDate", depositDate.trim())
        if (!utr.isNullOrBlank()) put("utr", utr.trim())
        put("branchName", branchName.trim())
        put("branchCode", branchCode.trim())
        if (!remarks.isNullOrBlank()) put("remarks", remarks.trim())
        if (!slipId.isNullOrBlank()) put("slipId", slipId)
        put("tpin", tpin)
    }
}

internal fun AppListPgInterAgentsResponseItemsItem.toInterParty(): PgInterParty = PgInterParty(
    id = id,
    name = name,
    mobile = mobile,
    zone = zone,
    balancePaise = balance,
    relationship = if (relationship == AppListPgInterAgentsResponseItemsItemRelationship.PARENT) "parent" else "sub_agent",
)

internal fun AppSearchPgInterAgentResponse.toInterParty(): PgInterParty = PgInterParty(
    id = id,
    name = name,
    mobile = mobile,
    zone = zone,
    balancePaise = balance,
    relationship = if (relationship == AppSearchPgInterAgentResponseRelationship.PARENT) "parent" else "sub_agent",
)

internal fun AppCreatePgImpsTransferResponse.toReceiptModel(lang: String = "en"): ReceiptModel {
    val s = PgTransferStrings.forLang(lang)
    val agentStrings = AgentStrings.forLocale(if (lang.equals("hi", ignoreCase = true)) java.util.Locale.forLanguageTag("hi") else java.util.Locale.ENGLISH)
    return ReceiptModel(
    title = agentStrings.receiptNeutralTitle,
    status = if (status == AppCreatePgImpsTransferResponseStatus.SUCCESS) ReceiptStatus.SUCCESS else ReceiptStatus.FAILED,
    amountPaise = amount,
    rows = listOfNotNull(
        ReceiptRow("transfer_id", s.receiptTransferId, id),
        ReceiptRow("service", agentStrings.receiptServiceLabel, service.name),
        ReceiptRow("mobile", s.receiptSenderMobile, mobile),
        ReceiptRow("holder", s.receiptAccountHolder, beneficiary.holderName),
        ReceiptRow("nickname", s.receiptNickname, nickname),
        ReceiptRow("account", s.receiptAccountNumber, beneficiary.accountNumber),
        ReceiptRow("bank", s.receiptBank, beneficiary.bankName),
        ReceiptRow("ifsc", s.receiptIfsc, beneficiary.ifsc),
        ReceiptRow("fee", s.receiptFee, formatRupees(fee)),
        ReceiptRow("gst", s.receiptGst, formatRupees(gst)),
        ReceiptRow("total_charges", s.receiptTotalCharges, formatRupees(totalCharges)),
        ReceiptRow("debit", s.receiptWalletDebit, formatRupees(debitAmount), audience = ReceiptAudience.Agent),
        ReceiptRow("remaining_daily", s.receiptRemainingDailyLimit, formatRupees(remainingDailyLimit), audience = ReceiptAudience.Agent),
        reason?.let { ReceiptRow("reason", s.receiptReason, it) },
    ),
    reference = id,
    occurredAtMillis = parseIsoMillis(createdAt),
    message = message,
)
}

internal fun AppGetPgImpsTransferResponse.toReceiptModel(lang: String = "en"): ReceiptModel {
    val s = PgTransferStrings.forLang(lang)
    val agentStrings = AgentStrings.forLocale(if (lang.equals("hi", ignoreCase = true)) java.util.Locale.forLanguageTag("hi") else java.util.Locale.ENGLISH)
    return ReceiptModel(
    title = agentStrings.receiptNeutralTitle,
    status = if (status == AppGetPgImpsTransferResponseStatus.SUCCESS) ReceiptStatus.SUCCESS else ReceiptStatus.FAILED,
    amountPaise = amount,
    rows = listOfNotNull(
        ReceiptRow("transfer_id", s.receiptTransferId, id),
        ReceiptRow("service", agentStrings.receiptServiceLabel, service.name),
        ReceiptRow("mobile", s.receiptSenderMobile, mobile),
        ReceiptRow("holder", s.receiptAccountHolder, beneficiary.holderName),
        ReceiptRow("nickname", s.receiptNickname, nickname),
        ReceiptRow("account", s.receiptAccountNumber, beneficiary.accountNumber),
        ReceiptRow("bank", s.receiptBank, beneficiary.bankName),
        ReceiptRow("ifsc", s.receiptIfsc, beneficiary.ifsc),
        ReceiptRow("fee", s.receiptFee, formatRupees(fee)),
        ReceiptRow("gst", s.receiptGst, formatRupees(gst)),
        ReceiptRow("total_charges", s.receiptTotalCharges, formatRupees(totalCharges)),
        ReceiptRow("debit", s.receiptWalletDebit, formatRupees(debitAmount), audience = ReceiptAudience.Agent),
        reason?.let { ReceiptRow("reason", s.receiptReason, it) },
    ),
    reference = id,
    occurredAtMillis = parseIsoMillis(createdAt),
    message = message,
)
}

internal fun AppCreatePgIntraTransferResponse.toReceiptModel(
    balancePaise: Long = balance,
    fallbackZone: String? = null,
    lang: String = "en",
): ReceiptModel {
    val s = PgTransferStrings.forLang(lang)
    val agentStrings = AgentStrings.forLocale(if (lang.equals("hi", ignoreCase = true)) java.util.Locale.forLanguageTag("hi") else java.util.Locale.ENGLISH)
    val resolvedZone = recipient.zone.ifBlank { fallbackZone.orEmpty() }
    return ReceiptModel(
        title = agentStrings.receiptNeutralTitle,
        status = ReceiptStatus.SUCCESS,
        amountPaise = finalAmount,
        rows = listOfNotNull(
            ReceiptRow("transfer_id", s.receiptTransferId, id),
            ReceiptRow("recipient", s.receiptRecipient, "${recipient.name} (${recipient.mobile})"),
            resolvedZone.takeIf { it.isNotBlank() }?.let { ReceiptRow("zone", s.receiptZone, it) },
            ReceiptRow("entered_amount", s.receiptEnteredAmount, formatRupees(amount)),
            ReceiptRow("fixed_charge", s.receiptFixedCharge, formatRupees(fixedCharge)),
            ReceiptRow("custom_charge", s.receiptCustomCharge, formatRupees(customCharge)),
            ReceiptRow("final_amount", s.receiptNetTransferred, formatRupees(finalAmount)),
            ReceiptRow("balance", s.receiptPgWalletBalance, formatRupees(balancePaise), audience = ReceiptAudience.Agent),
        ),
        reference = id,
        occurredAtMillis = parseIsoMillis(createdAt),
        message = message,
    )
}

internal fun AppCreatePgInterTransferResponse.toReceiptModel(lang: String = "en"): ReceiptModel {
    val s = PgTransferStrings.forLang(lang)
    val agentStrings = AgentStrings.forLocale(if (lang.equals("hi", ignoreCase = true)) java.util.Locale.forLanguageTag("hi") else java.util.Locale.ENGLISH)
    return ReceiptModel(
    title = agentStrings.receiptNeutralTitle,
    status = ReceiptStatus.SUCCESS,
    amountPaise = amount,
    rows = listOfNotNull(
        ReceiptRow("transfer_id", s.receiptTransferId, id),
        ReceiptRow("mode", s.receiptMode, mode.name.lowercase().replace('_', ' ')),
        ReceiptRow("counterparty", s.receiptCounterparty, "${counterparty.name} (${counterparty.mobile})"),
        counterparty.zone.takeIf { it.isNotBlank() }?.let { ReceiptRow("zone", s.receiptZone, it) },
        ReceiptRow("amount", s.receiptAmount, formatRupees(amount)),
        originalTransferId?.let { ReceiptRow("orig_id", s.receiptOriginalTransferId, it) },
        remaining?.let { ReceiptRow("remaining", s.receiptRemainingToPull, formatRupees(it), audience = ReceiptAudience.Agent) },
    ),
    reference = id,
    occurredAtMillis = parseIsoMillis(createdAt),
    message = message,
)
}

internal fun AppListPgCreditAccountsResponseAccountsItemModesItem.label(): String = when (this) {
    AppListPgCreditAccountsResponseAccountsItemModesItem.NEFT -> "NEFT"
    AppListPgCreditAccountsResponseAccountsItemModesItem.RTGS -> "RTGS"
    AppListPgCreditAccountsResponseAccountsItemModesItem.IMPS -> "IMPS"
    AppListPgCreditAccountsResponseAccountsItemModesItem.CASH -> "Cash"
}

internal fun AppGetPgCreditRequestResponseMode.label(): String = when (this) {
    AppGetPgCreditRequestResponseMode.NEFT -> "NEFT"
    AppGetPgCreditRequestResponseMode.RTGS -> "RTGS"
    AppGetPgCreditRequestResponseMode.IMPS -> "IMPS"
    AppGetPgCreditRequestResponseMode.CASH -> "Cash"
}

internal suspend fun <Res> AgentHost.callIdempotent(
    route: AppRoute,
    responseSerializer: KSerializer<Res>,
    jsonBody: String,
    idempotencyKey: String,
): Res = callIdempotentWithRequestId(route, responseSerializer, jsonBody, idempotencyKey).first

internal suspend fun <Res> AgentHost.callIdempotentWithRequestId(
    route: AppRoute,
    responseSerializer: KSerializer<Res>,
    jsonBody: String,
    idempotencyKey: String,
): Pair<Res, String?> {
    val headers = session.authHeaders()
        ?: throw AgentCallException("SESSION_EXPIRED", "Session expired", null, 401)
    val response = try {
        transport.postJson(route.path, jsonBody, idempotencyKey, route.requiresAuth, headers)
    } catch (error: KitError) {
        val obj = error.problemBody?.let { runCatching { AppJson.parseToJsonElement(it) as? JsonObject }.getOrNull() }
        val code = obj?.get("code")?.jsonPrimitive?.contentOrNull ?: error.code
        val detail = obj?.get("detail")?.jsonPrimitive?.contentOrNull ?: error.message
        val reqId = obj?.get("requestId")?.jsonPrimitive?.contentOrNull ?: error.requestId
        val st = obj?.get("status")?.jsonPrimitive?.contentOrNull?.toIntOrNull() ?: error.problemStatus
        throw AgentCallException(
            code = code,
            message = detail,
            requestId = reqId,
            status = st,
            fieldErrors = parseProblemFieldErrors(obj, (error as? KitError.Validation)?.fields.orEmpty()),
            errors = obj?.get("errors") as? JsonArray,
        )
    }
    if (response.status !in 200..299) {
        val obj = runCatching { AppJson.parseToJsonElement(response.bodyText) as? JsonObject }.getOrNull()
        val code = obj?.get("code")?.jsonPrimitive?.contentOrNull ?: "HTTP_${response.status}"
        val detail = obj?.get("detail")?.jsonPrimitive?.contentOrNull ?: "Request failed"
        val reqId = obj?.get("requestId")?.jsonPrimitive?.contentOrNull ?: response.requestId
        throw AgentCallException(
            code = code,
            message = detail,
            requestId = reqId,
            status = response.status,
            fieldErrors = parseProblemFieldErrors(obj),
            errors = obj?.get("errors") as? JsonArray,
        )
    }
    return try {
        AppJson.decodeFromString(responseSerializer, response.bodyText) to response.requestId
    } catch (_: SerializationException) {
        throw AgentCallException("UNEXPECTED_RESPONSE", "Unexpected response", response.requestId, response.status)
    }
}

private fun parseProblemFieldErrors(
    obj: JsonObject?,
    fallback: Map<String, List<String>> = emptyMap(),
): Map<String, List<String>> = buildMap {
    putAll(fallback)
    listOf("fields", "fieldErrors").forEach { key ->
        (obj?.get(key) as? JsonObject)?.forEach { (field, value) ->
            val messages = when (value) {
                is JsonArray -> value.mapNotNull { (it as? JsonPrimitive)?.takeIf { item -> item.isString }?.content }
                is JsonPrimitive -> if (value.isString) listOf(value.content) else emptyList()
                else -> emptyList()
            }
            if (messages.isNotEmpty()) put(field, (get(field).orEmpty() + messages).distinct())
        }
    }
}
