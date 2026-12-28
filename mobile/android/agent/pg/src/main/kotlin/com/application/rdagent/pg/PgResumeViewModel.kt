package com.application.rdagent.pg

import com.application.rdagent.common.AgentHost
import com.application.rdagent.common.api.generated.*
import com.application.rdagent.common.money.MoneyAction
import com.application.rdagent.common.money.MoneyOutcome
import com.application.rdagent.common.money.PendingMoneyRecord
import com.application.rdagent.common.money.TxnState
import com.application.rdagent.common.net.AgentCallException
import com.application.rdagent.common.net.AppJson
import com.application.rdagent.common.net.call
import com.application.rdagent.common.ui.ReceiptModel
import com.application.rdagent.common.ui.ReceiptStatus
import java.net.URLDecoder
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.getAndUpdate
import kotlinx.coroutines.flow.update
import kotlinx.serialization.KSerializer
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.longOrNull

/** The PG writes that can be left unfinished, told apart by their saved route. */
enum class PgPendingKind(private val path: Regex, internal val amountField: String?) {
    SESSION(Regex("/app/pg/v1/sessions"), "amount"),
    SETTLEMENT(Regex("/app/pg/v1/settlements"), "amount"),
    PENNY_DROP(Regex("/app/pg/v1/imps/penny-drop"), "expectedCharges"),
    IMPS_TRANSFER(Regex("/app/pg/v1/imps/transfers"), "amount"),
    INTRA(Regex("/app/pg/v1/intra-ft/transfers"), "expectedFinalAmount"),
    INTER(Regex("/app/pg/v1/inter-ft/transfers"), "amount"),
    TOP_UP(Regex("/app/pg/v1/add-funds/sessions"), "amount"),
    CREDIT(Regex("/app/pg/v1/credit/requests"), "amount"),
    ADD_ACCOUNT(Regex("/app/pg/v1/accounts"), null),
    ADD_CUSTOMER_ACCOUNT(Regex("/app/pg/v1/customers/([^/]+)/accounts"), null),
    ACCOUNT_STATUS(Regex("/app/pg/v1/accounts/([^/]+)/status"), null),
    ;

    internal fun idIn(routePath: String): String =
        URLDecoder.decode(path.matchEntire(routePath)?.groupValues?.getOrNull(1).orEmpty(), "UTF-8")

    companion object {
        internal fun of(routePath: String): PgPendingKind? = entries.firstOrNull { it.path.matches(routePath) }
    }
}

data class PgPendingEntry(
    val record: PendingMoneyRecord,
    val kind: PgPendingKind?,
    val amountPaise: Long?,
)

data class PgResumeDialog(
    val status: ReceiptStatus,
    val title: String,
    val message: String,
    val requestId: String? = null,
    /** Set after a resumed penny drop: the verified account still has to be saved. */
    val beneficiary: AppConfirmPgImpsBeneficiaryRequest? = null,
)

sealed interface PgResumeEvent {
    data object OpenReceipt : PgResumeEvent
    data class OpenHostedPayment(val url: String) : PgResumeEvent
    data object OpenPaymentStatus : PgResumeEvent
    data object OpenTopUp : PgResumeEvent
    data object OpenCreditRequest : PgResumeEvent
}

data class PgResumeUiState(
    val entries: List<PgPendingEntry> = emptyList(),
    val resuming: Boolean = false,
    val receipt: ReceiptModel? = null,
    val receiptKind: PgPendingKind? = null,
    val dialog: PgResumeDialog? = null,
)

/** Sends saved PG payments again: same key and fields, with a fresh TPIN. */
class PgResumeViewModel(
    private val host: AgentHost,
    private val pgVm: PgViewModel,
    private val topUpCreditVm: PgTopUpCreditViewModel,
) {
    private val _state = MutableStateFlow(PgResumeUiState())
    val state: StateFlow<PgResumeUiState> = _state.asStateFlow()

    private val _event = MutableStateFlow<PgResumeEvent?>(null)
    val event: StateFlow<PgResumeEvent?> = _event.asStateFlow()

    fun takeEvent(): PgResumeEvent? = _event.getAndUpdate { null }

    private fun strings(): PgMessageSet = PgStrings.forLang(host.language.value)

    fun refresh() {
        val entries = host.money.pendingRecords("pg").map { record ->
            val kind = PgPendingKind.of(record.routePath)
            val amount = kind?.amountField?.let { field -> (savedBody(record)?.get(field) as? JsonPrimitive)?.longOrNull }
            PgPendingEntry(record, kind, amount)
        }
        _state.update { it.copy(entries = entries) }
    }

    fun dismissDialog() {
        _state.update { it.copy(dialog = null) }
    }

    private fun savedBody(record: PendingMoneyRecord): JsonObject? =
        runCatching { AppJson.parseToJsonElement(record.bodyWithoutTpinJson) as? JsonObject }.getOrNull()

    private fun <T> JsonObject.read(serializer: KSerializer<T>): T? =
        runCatching { AppJson.decodeFromJsonElement(serializer, withTpin("")) }.getOrNull()

    private fun JsonObject.withTpin(tpin: String): JsonObject = JsonObject(this + ("tpin" to JsonPrimitive(tpin)))

    suspend fun resume(record: PendingMoneyRecord) {
        if (_state.value.resuming) return
        _state.update { it.copy(resuming = true, dialog = null) }
        try {
            val kind = PgPendingKind.of(record.routePath)
            val body = savedBody(record)
            if (kind == null || body == null || !send(kind, record, body)) showCannotResume()
        } finally {
            _state.update { it.copy(resuming = false) }
            refresh()
        }
    }

    private fun showCannotResume() {
        val s = strings()
        showDialog(PgResumeDialog(ReceiptStatus.FAILED, s.cannotResumeTitle, s.cannotResumeMessage))
    }

    private fun showDialog(dialog: PgResumeDialog) {
        _state.update { it.copy(dialog = dialog) }
    }

    private fun showReceipt(kind: PgPendingKind, receipt: ReceiptModel) {
        _state.update { it.copy(receipt = receipt, receiptKind = kind) }
        _event.value = PgResumeEvent.OpenReceipt
    }

    /** False when the saved body cannot be read; nothing is sent then. */
    private suspend fun send(kind: PgPendingKind, record: PendingMoneyRecord, body: JsonObject): Boolean {
        val lang = host.language.value
        val s = strings()
        when (kind) {
            PgPendingKind.SESSION -> {
                if (body["amount"] == null) return false
                submit(
                    kind, record, body, AppRoutes.appCreatePgSession(), AppCreatePgSessionResponse.serializer(),
                    stateOf = {
                        when (it.status) {
                            AppCreatePgSessionResponseStatus.SUCCESS -> TxnState.SUCCESS
                            AppCreatePgSessionResponseStatus.PENDING -> TxnState.PENDING
                            else -> TxnState.FAILED
                        }
                    },
                    referenceOf = { it.id },
                    messageOf = { it.message },
                ) { res, pending, requestId ->
                    if (pending) {
                        pgVm.adoptResumedSession(res.id, res.redirectUrl, requestId, record.idempotencyKey)
                        val url = res.redirectUrl
                        _event.value = if (url != null) PgResumeEvent.OpenHostedPayment(url) else PgResumeEvent.OpenPaymentStatus
                    } else {
                        val receipt = try {
                            host.call(
                                route = AppRoutes.appGetPgPayment(res.id),
                                responseSerializer = AppGetPgPaymentResponse.serializer(),
                            ).toReceiptModel(lang)
                        } catch (error: AgentCallException) {
                            null
                        }
                        if (receipt != null) {
                            showReceipt(kind, receipt)
                        } else {
                            pgVm.adoptResumedSession(res.id, null, requestId, record.idempotencyKey)
                            _event.value = PgResumeEvent.OpenPaymentStatus
                        }
                    }
                }
            }
            PgPendingKind.SETTLEMENT -> {
                body.read(AppCreatePgSettlementRequest.serializer()) ?: return false
                submit(
                    kind, record, body, AppRoutes.appCreatePgSettlement(), AppCreatePgSettlementResponse.serializer(),
                    referenceOf = { it.id },
                    messageOf = { it.message },
                ) { res, _, _ ->
                    pgVm.updateWalletBalanceFromTransfer(res.availableBalance)
                    showReceipt(kind, res.toReceiptModel(lang))
                }
            }
            PgPendingKind.PENNY_DROP -> {
                val saved = body.read(AppVerifyPgImpsBeneficiaryRequest.serializer()) ?: return false
                submit(
                    kind, record, body, AppRoutes.appVerifyPgImpsBeneficiary(), AppVerifyPgImpsBeneficiaryResponse.serializer(),
                    referenceOf = { it.verificationId },
                    messageOf = { it.message },
                ) { res, _, _ ->
                    showDialog(
                        PgResumeDialog(
                            status = ReceiptStatus.SUCCESS,
                            title = s.accountVerifiedTitle,
                            message = "${res.holderName} · ${res.bankName} · •••• ${res.accountNumber.takeLast(4)}",
                            beneficiary = PgTransferBuilders.buildConfirmBeneficiaryRequest(
                                saved.mobile,
                                PgImpsService.valueOf(saved.service.name),
                                res.verificationId,
                            ),
                        ),
                    )
                    pgVm.refreshWallet()
                }
            }
            PgPendingKind.IMPS_TRANSFER -> {
                body.read(AppCreatePgImpsTransferRequest.serializer()) ?: return false
                submit(
                    kind, record, body, AppRoutes.appCreatePgImpsTransfer(), AppCreatePgImpsTransferResponse.serializer(),
                    referenceOf = { it.id },
                    messageOf = { it.message },
                ) { res, _, _ ->
                    showReceipt(kind, res.toReceiptModel(lang))
                    pgVm.refreshWallet()
                }
            }
            PgPendingKind.INTRA -> {
                body.read(AppCreatePgIntraTransferRequest.serializer()) ?: return false
                submit(
                    kind, record, body, AppRoutes.appCreatePgIntraTransfer(), AppCreatePgIntraTransferResponse.serializer(),
                    stateOf = { if (it.status.equals("success", ignoreCase = true)) TxnState.SUCCESS else TxnState.FAILED },
                    referenceOf = { it.id },
                    messageOf = { it.message },
                ) { res, _, _ ->
                    showReceipt(kind, res.toReceiptModel(lang = lang))
                    pgVm.refreshWallet()
                }
            }
            PgPendingKind.INTER -> {
                body.read(AppCreatePgInterTransferRequest.serializer()) ?: return false
                submit(
                    kind, record, body, AppRoutes.appCreatePgInterTransfer(), AppCreatePgInterTransferResponse.serializer(),
                    stateOf = { if (it.status.equals("success", ignoreCase = true)) TxnState.SUCCESS else TxnState.FAILED },
                    referenceOf = { it.id },
                    messageOf = { it.message },
                ) { res, _, _ ->
                    showReceipt(kind, res.toReceiptModel(lang))
                    pgVm.refreshWallet()
                }
            }
            PgPendingKind.TOP_UP -> {
                body.read(AppCreatePgTopUpRequest.serializer()) ?: return false
                submit(
                    kind, record, body, AppRoutes.appCreatePgTopUp(), AppCreatePgTopUpResponse.serializer(),
                    stateOf = {
                        when (it.status) {
                            AppCreatePgTopUpResponseStatus.SUCCESS -> TxnState.SUCCESS
                            AppCreatePgTopUpResponseStatus.PENDING -> TxnState.PENDING
                            else -> TxnState.FAILED
                        }
                    },
                    referenceOf = { it.id },
                    messageOf = { it.message },
                ) { res, pending, requestId ->
                    topUpCreditVm.adoptResumedTopUp(res, requestId, record.idempotencyKey, pending)
                    _event.value = PgResumeEvent.OpenTopUp
                }
            }
            PgPendingKind.CREDIT -> {
                if (body["accountId"] == null || body["amount"] == null) return false
                submit(
                    kind, record, body, AppRoutes.appCreatePgCreditRequest(), AppCreatePgCreditRequestResponse.serializer(),
                    stateOf = {
                        when (it.state) {
                            AppCreatePgCreditRequestResponseState.SUCCESS -> TxnState.SUCCESS
                            AppCreatePgCreditRequestResponseState.PENDING -> TxnState.PENDING
                            AppCreatePgCreditRequestResponseState.FAILED -> TxnState.FAILED
                        }
                    },
                    referenceOf = { it.id },
                    messageOf = { it.message },
                ) { res, pending, _ ->
                    topUpCreditVm.adoptResumedCredit(res, record.idempotencyKey, pending)
                    _event.value = PgResumeEvent.OpenCreditRequest
                }
            }
            PgPendingKind.ADD_ACCOUNT -> {
                body.read(AppAddPgAccountRequest.serializer()) ?: return false
                submit(
                    kind, record, body, AppRoutes.appAddPgAccount(), AppAddPgAccountResponse.serializer(),
                    referenceOf = { it.id },
                    messageOf = { it.message },
                ) { res, _, _ -> accountSaved(res.message) }
            }
            PgPendingKind.ADD_CUSTOMER_ACCOUNT -> {
                body.read(AppAddPgCustomerAccountRequest.serializer()) ?: return false
                submit(
                    kind, record, body, AppRoutes.appAddPgCustomerAccount(kind.idIn(record.routePath)),
                    AppAddPgCustomerAccountResponse.serializer(),
                    referenceOf = { it.id },
                    messageOf = { it.message },
                ) { res, _, _ -> accountSaved(res.message) }
            }
            PgPendingKind.ACCOUNT_STATUS -> {
                body.read(AppSetPgAccountStatusRequest.serializer()) ?: return false
                submit(
                    kind, record, body, AppRoutes.appSetPgAccountStatus(kind.idIn(record.routePath)),
                    AppSetPgAccountStatusResponse.serializer(),
                    referenceOf = { it.id },
                    messageOf = { null },
                ) { _, _, _ -> accountSaved(null) }
            }
        }
        return true
    }

    private suspend fun accountSaved(message: String?) {
        val s = strings()
        showDialog(PgResumeDialog(ReceiptStatus.SUCCESS, s.accountUpdatedTitle, message ?: s.accountUpdatedTitle))
        pgVm.loadAccounts()
    }

    private suspend fun <Res> submit(
        kind: PgPendingKind,
        record: PendingMoneyRecord,
        body: JsonObject,
        route: AppRoute,
        responseSerializer: KSerializer<Res>,
        stateOf: (Res) -> TxnState = { TxnState.SUCCESS },
        referenceOf: (Res) -> String?,
        messageOf: (Res) -> String?,
        onResponse: suspend (response: Res, pending: Boolean, requestId: String?) -> Unit,
    ) {
        val s = strings()
        val action = MoneyAction(
            serviceId = "pg",
            route = route,
            title = s.kindLabel(kind),
            amountPaise = kind.amountField?.let { (body[it] as? JsonPrimitive)?.longOrNull },
            buildBody = { tpin -> body.withTpin(tpin) },
            serializer = JsonElement.serializer(),
            responseSerializer = responseSerializer,
            stateOf = stateOf,
            referenceOf = referenceOf,
            messageOf = messageOf,
            tpinRequired = true,
        )
        when (val outcome = host.money.resume(record, action)) {
            is MoneyOutcome.Success -> onResponse(outcome.response, false, outcome.requestId)
            is MoneyOutcome.Pending -> {
                val response = outcome.response
                if (response != null) {
                    onResponse(response, true, outcome.requestId)
                } else {
                    showDialog(
                        PgResumeDialog(
                            ReceiptStatus.PENDING,
                            s.paymentPendingTitle,
                            outcome.message ?: s.paymentPendingTitle,
                            outcome.requestId,
                        ),
                    )
                }
            }
            is MoneyOutcome.Failed -> {
                val title = when (kind) {
                    PgPendingKind.SETTLEMENT -> s.settlementFailedTitle
                    PgPendingKind.PENNY_DROP,
                    PgPendingKind.ADD_ACCOUNT,
                    PgPendingKind.ADD_CUSTOMER_ACCOUNT,
                    PgPendingKind.ACCOUNT_STATUS,
                    -> s.accountFailedTitle
                    else -> s.paymentFailedTitle
                }
                showDialog(PgResumeDialog(ReceiptStatus.FAILED, title, outcome.message ?: title, outcome.requestId))
            }
            MoneyOutcome.Cancelled -> Unit
            MoneyOutcome.SessionExpired -> host.navigator.sessionExpired()
        }
    }

    suspend fun saveBeneficiary() {
        val request = _state.value.dialog?.beneficiary ?: return
        if (_state.value.resuming) return
        val s = strings()
        _state.update { it.copy(resuming = true) }
        try {
            val saved = host.call(
                route = AppRoutes.appConfirmPgImpsBeneficiary(),
                responseSerializer = AppConfirmPgImpsBeneficiaryResponse.serializer(),
                jsonBody = AppJson.encodeToString(request),
            )
            showDialog(PgResumeDialog(ReceiptStatus.SUCCESS, s.accountUpdatedTitle, saved.message ?: saved.holderName))
        } catch (error: AgentCallException) {
            if (error.isSessionExpired) {
                host.navigator.sessionExpired()
            } else {
                // The verification stays on screen so it can be saved again.
                _state.update {
                    it.copy(dialog = it.dialog?.copy(message = error.message ?: s.accountFailedTitle, requestId = error.requestId))
                }
            }
        } finally {
            _state.update { it.copy(resuming = false) }
        }
    }
}
