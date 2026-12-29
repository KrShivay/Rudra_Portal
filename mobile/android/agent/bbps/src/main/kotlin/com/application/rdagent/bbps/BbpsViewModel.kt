package com.application.rdagent.bbps

import com.application.rdagent.common.AgentHost
import com.application.rdagent.common.api.generated.AppCreateTransactionRequest
import com.application.rdagent.common.api.generated.AppCreateTransactionRequestService
import com.application.rdagent.common.api.generated.AppCreateTransactionResponse
import com.application.rdagent.common.api.generated.AppCreateTransactionResponseState
import com.application.rdagent.common.api.generated.AppFetchBbpsBillRequest
import com.application.rdagent.common.api.generated.AppFetchBbpsBillResponse
import com.application.rdagent.common.api.generated.AppGetBbpsConsentResponse
import com.application.rdagent.common.api.generated.AppGetBbpsConsentResponseStatus
import com.application.rdagent.common.api.generated.AppGetTransactionResponse
import com.application.rdagent.common.api.generated.AppGetTransactionResponseState
import com.application.rdagent.common.api.generated.AppListBbpsBillersResponse
import com.application.rdagent.common.api.generated.AppListBbpsBillersResponseItemsItem
import com.application.rdagent.common.api.generated.AppListBbpsBillersResponseItemsItemAmountRule
import com.application.rdagent.common.api.generated.AppListBbpsCategoriesResponse
import com.application.rdagent.common.api.generated.AppListBbpsCategoriesResponseItemsItem
import com.application.rdagent.common.api.generated.AppListBbpsComplaintReasonsResponse
import com.application.rdagent.common.api.generated.AppListBbpsComplaintReasonsResponseItemsItem
import com.application.rdagent.common.api.generated.AppListBbpsComplaintsResponse
import com.application.rdagent.common.api.generated.AppListBbpsComplaintsResponseItemsItem
import com.application.rdagent.common.api.generated.AppListBbpsComplaintsResponseItemsItemStatus
import com.application.rdagent.common.api.generated.AppListTransactionsResponse
import com.application.rdagent.common.api.generated.AppListTransactionsResponseItemsItem
import com.application.rdagent.common.api.generated.AppListTransactionsResponseItemsItemService
import com.application.rdagent.common.api.generated.AppListTransactionsResponseItemsItemState
import com.application.rdagent.common.api.generated.AppLookupPostalCodeResponse
import com.application.rdagent.common.api.generated.AppQuoteBbpsPaymentRequest
import com.application.rdagent.common.api.generated.AppQuoteBbpsPaymentResponse
import com.application.rdagent.common.api.generated.AppRaiseBbpsComplaintRequest
import com.application.rdagent.common.api.generated.AppRoutes
import com.application.rdagent.common.api.generated.AppSubmitBbpsConsentRequest
import com.application.rdagent.common.api.generated.AppSubmitBbpsConsentResponse
import com.application.rdagent.common.api.generated.AppSubmitBbpsConsentResponseStatus
import com.application.rdagent.common.money.MoneyAction
import com.application.rdagent.common.money.MoneyOutcome
import com.application.rdagent.common.money.PendingMoneyRecord
import com.application.rdagent.common.money.PendingStatusPoller
import com.application.rdagent.common.money.TxnState
import com.application.rdagent.common.net.AgentCallException
import com.application.rdagent.common.net.AppJson
import com.application.rdagent.common.net.call
import com.application.rdagent.common.ui.AgentLeavePolicy
import com.application.rdagent.common.ui.ReceiptStatus
import java.util.Locale
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

data class BbpsOutcomeDialogState(
    val status: ReceiptStatus,
    val title: String,
    val message: String,
    val requestId: String? = null,
)

data class BbpsPendingState(
    val transactionId: String? = null,
    val message: String,
    val requestId: String? = null,
    val checking: Boolean = false,
    val record: PendingMoneyRecord? = null,
)

data class BbpsUiState(
    val homeTab: BbpsHomeTab = BbpsHomeTab.PAY,
    val consentStatus: BbpsConsentStatus = BbpsConsentStatus.UNKNOWN,
    val consentMessage: String = "",
    val consentLoading: Boolean = false,
    val consentError: String? = null,
    val consentChecked: Boolean = false,
    val consentCheckboxError: String? = null,
    val consentSubmitting: Boolean = false,
    val consentSubmitError: String? = null,
    val categories: List<AppListBbpsCategoriesResponseItemsItem> = emptyList(),
    val categoriesLoading: Boolean = false,
    val categoriesError: String? = null,
    val selectedCategory: AppListBbpsCategoriesResponseItemsItem? = null,
    val billers: List<AppListBbpsBillersResponseItemsItem> = emptyList(),
    val billersNextCursor: String? = null,
    val billersLoading: Boolean = false,
    val billersLoadingMore: Boolean = false,
    val billersError: String? = null,
    val billerSearchQuery: String = "",
    val selectedBiller: AppListBbpsBillersResponseItemsItem? = null,
    val paramValues: Map<String, String> = emptyMap(),
    val paramErrors: Map<String, String> = emptyMap(),
    val fetchedBill: AppFetchBbpsBillResponse? = null,
    val fetchingBill: Boolean = false,
    val amountInput: String = "",
    val amountError: String? = null,
    val quoteNotice: String? = null,
    val quote: AppQuoteBbpsPaymentResponse? = null,
    val quoting: Boolean = false,
    val payerValues: PayerFormValues = PayerFormValues(),
    val payerErrors: PayerFieldErrors = PayerFieldErrors(),
    val postOffices: List<String> = emptyList(),
    val lookingUpPin: Boolean = false,
    val prepared: PreparedBbpsPayment? = null,
    val submitting: Boolean = false,
    val outcomeDialog: BbpsOutcomeDialogState? = null,
    val pending: BbpsPendingState? = null,
    val availablePendingRecord: PendingMoneyRecord? = null,
    val todayItems: List<AppListTransactionsResponseItemsItem> = emptyList(),
    val todayNextCursor: String? = null,
    val todayLoading: Boolean = false,
    val todayError: String? = null,
    val receiptTxn: AppGetTransactionResponse? = null,
    val receiptLoading: Boolean = false,
    val receiptError: String? = null,
    val complaintDialogTxnId: String? = null,
    val complaintReasons: List<AppListBbpsComplaintReasonsResponseItemsItem> = emptyList(),
    val complaintReasonsLoading: Boolean = false,
    val complaintReasonsError: String? = null,
    val complaintDisposition: String = "",
    val complaintDescription: String = "",
    val complaintErrors: ComplaintFieldErrors = ComplaintFieldErrors(),
    val complaintSubmitting: Boolean = false,
    val complaintSubmitError: String? = null,
    val complaintSuccessMessage: String? = null,
    val complaints: List<AppListBbpsComplaintsResponseItemsItem> = emptyList(),
    val complaintsNextCursor: String? = null,
    val complaintsLoading: Boolean = false,
    val complaintsLoadingMore: Boolean = false,
    val complaintsError: String? = null,
    val complaintSearchDraft: String = "",
    val complaintSearch: String = "",
    val complaintStatusFilter: AppListBbpsComplaintsResponseItemsItemStatus? = null,
)

sealed interface BbpsNavEvent {
    data class OpenReceipt(val transactionId: String) : BbpsNavEvent
    data object OpenPayer : BbpsNavEvent
    data object OpenConfirm : BbpsNavEvent
    data object OpenPending : BbpsNavEvent
    data object RequireConsent : BbpsNavEvent
    data object SessionExpired : BbpsNavEvent
}

internal fun bbpsLeavePolicy(state: BbpsUiState, strings: BbpsMessageSet): AgentLeavePolicy? = when {
    state.submitting -> AgentLeavePolicy.Block(strings.leaveSubmitting)
    state.fetchingBill -> AgentLeavePolicy.Block(strings.leaveFetching)
    state.quoting -> AgentLeavePolicy.Block(strings.leaveQuoting)
    else -> null
}

/** Payer details are typed by hand: ask before Back throws them away. */
internal fun bbpsPayerLeavePolicy(state: BbpsUiState, strings: BbpsMessageSet): AgentLeavePolicy? =
    bbpsLeavePolicy(state, strings) ?: if (state.payerValues != PayerFormValues()) {
        AgentLeavePolicy.Confirm(strings.leavePayerEntry)
    } else {
        null
    }

/** Clears what was typed for the biller, so the next payment starts empty. */
private fun BbpsUiState.withoutEntry() = copy(
    paramValues = selectedBiller?.params?.associate { it.name to "" }.orEmpty(),
    paramErrors = emptyMap(),
    fetchedBill = null,
    amountInput = "",
    amountError = null,
    quoteNotice = null,
    quote = null,
    payerValues = PayerFormValues(),
    payerErrors = PayerFieldErrors(),
    postOffices = emptyList(),
    prepared = null,
)

class BbpsViewModel(
    private val host: AgentHost,
    private val pendingRecordsProvider: () -> List<PendingMoneyRecord> = { emptyList() },
    private val nowEpochMs: () -> Long = System::currentTimeMillis,
) {
    private val _state = MutableStateFlow(BbpsUiState())
    val state: StateFlow<BbpsUiState> = _state.asStateFlow()

    private val _lastNavEvent = MutableStateFlow<BbpsNavEvent?>(null)
    val lastNavEvent: StateFlow<BbpsNavEvent?> = _lastNavEvent.asStateFlow()


    private val pendingPollers = mutableMapOf<String, PendingStatusPoller>()
    private var consentRequest = 0
    private var categoriesRequest = 0

    private fun strings(): BbpsMessageSet = BbpsStrings.forLang(host.language.value)

    /** One poller per pending ID, shared by the automatic checks and the Check status button. */
    fun pendingPoller(transactionId: String): PendingStatusPoller =
        pendingPollers.getOrPut(transactionId) { PendingStatusPoller() }

    fun consumeNavEvent() {
        _lastNavEvent.value = null
    }

    fun checkStoredPendingRecords() {
        val pending = pendingRecordsProvider().firstOrNull { it.serviceId == "bbps" }
        _state.update { it.copy(availablePendingRecord = pending) }
    }

    suspend fun loadConsent(force: Boolean = false) {
        val current = _state.value
        if (!force && current.consentStatus == BbpsConsentStatus.ACCEPTED) {
            if (current.categories.isEmpty()) {
                loadCategories()
            }
            return
        }
        val request = ++consentRequest
        _state.update {
            it.copy(
                consentLoading = true,
                consentError = null,
                consentSubmitError = null,
                consentCheckboxError = null,
            )
        }
        try {
            val res = host.call(
                route = AppRoutes.appGetBbpsConsent(),
                responseSerializer = AppGetBbpsConsentResponse.serializer(),
            )
            if (request != consentRequest) return
            val status = when (res.status) {
                AppGetBbpsConsentResponseStatus.ACCEPTED -> BbpsConsentStatus.ACCEPTED
                AppGetBbpsConsentResponseStatus.PENDING -> BbpsConsentStatus.PENDING
            }
            _state.update {
                it.copy(
                    consentStatus = status,
                    consentMessage = res.message,
                    consentLoading = false,
                    consentError = null,
                    consentChecked = false,
                )
            }
            if (status == BbpsConsentStatus.ACCEPTED && _state.value.categories.isEmpty()) {
                loadCategories()
            }
        } catch (cancelled: kotlinx.coroutines.CancellationException) {
            if (request == consentRequest) {
                _state.update { it.copy(consentLoading = false) }
            }
            throw cancelled
        } catch (error: AgentCallException) {
            if (error.isSessionExpired) {
                host.navigator.sessionExpired()
                _lastNavEvent.value = BbpsNavEvent.SessionExpired
                return
            }
            if (request != consentRequest) return
            _state.update { it.copy(consentLoading = false, consentError = error.message) }
        }
    }

    fun updateConsentChecked(checked: Boolean) {
        _state.update {
            it.copy(
                consentChecked = checked,
                consentCheckboxError = if (checked) null else it.consentCheckboxError,
            )
        }
    }

    suspend fun submitConsent(strings: BbpsMessageSet = BbpsStrings.en) {
        val current = _state.value
        if (!current.consentChecked) {
            _state.update { it.copy(consentCheckboxError = strings.consentCheckboxError) }
            return
        }
        if (current.consentSubmitting) return
        _state.update { it.copy(consentSubmitting = true, consentSubmitError = null, consentCheckboxError = null) }
        try {
            val req = AppJson.encodeToString(AppSubmitBbpsConsentRequest(accepted = JsonPrimitive(true)))
            val res = host.call(
                route = AppRoutes.appSubmitBbpsConsent(),
                responseSerializer = AppSubmitBbpsConsentResponse.serializer(),
                jsonBody = req,
            )
            val accepted = res.status == AppSubmitBbpsConsentResponseStatus.ACCEPTED
            _state.update {
                it.copy(
                    consentSubmitting = false,
                    consentStatus = if (accepted) BbpsConsentStatus.ACCEPTED else BbpsConsentStatus.PENDING,
                    consentMessage = res.message,
                )
            }
            if (accepted && _state.value.categories.isEmpty()) {
                loadCategories()
            }
        } catch (error: AgentCallException) {
            if (error.isSessionExpired) {
                host.navigator.sessionExpired()
                _lastNavEvent.value = BbpsNavEvent.SessionExpired
                return
            }
            _state.update { it.copy(consentSubmitting = false, consentSubmitError = error.message) }
        }
    }

    private suspend fun handleConsentRequired() {
        _state.update {
            it.copy(
                consentStatus = BbpsConsentStatus.PENDING,
                consentChecked = false,
                consentCheckboxError = null,
                consentSubmitError = null,
                fetchingBill = false,
                quoting = false,
                submitting = false,
            )
        }
        loadConsent(force = true)
        _lastNavEvent.value = BbpsNavEvent.RequireConsent
    }

    suspend fun loadCategories() {
        val request = ++categoriesRequest
        _state.update { it.copy(categoriesLoading = true, categoriesError = null) }
        try {
            val response = host.call(
                route = AppRoutes.appListBbpsCategories(),
                responseSerializer = AppListBbpsCategoriesResponse.serializer(),
            )
            if (request != categoriesRequest) return
            _state.update {
                it.copy(
                    categories = response.items,
                    categoriesLoading = false,
                    categoriesError = null,
                )
            }
        } catch (cancelled: kotlinx.coroutines.CancellationException) {
            if (request == categoriesRequest) {
                _state.update { it.copy(categoriesLoading = false) }
            }
            throw cancelled
        } catch (error: AgentCallException) {
            if (error.isSessionExpired) {
                host.navigator.sessionExpired()
                _lastNavEvent.value = BbpsNavEvent.SessionExpired
                return
            }
            if (request != categoriesRequest) return
            _state.update { it.copy(categoriesLoading = false, categoriesError = error.message) }
        }
    }

    fun selectCategory(categoryCode: String) {
        val cat = _state.value.categories.firstOrNull { it.code == categoryCode }
            ?: AppListBbpsCategoriesResponseItemsItem(code = categoryCode, name = categoryCode)
        _state.update {
            it.copy(
                selectedCategory = cat,
                billers = emptyList(),
                billersNextCursor = null,
                billerSearchQuery = "",
                billersError = null,
            )
        }
    }

    fun updateBillerSearchQuery(query: String) {
        _state.update { it.copy(billerSearchQuery = query) }
    }

    suspend fun loadBillers(categoryCode: String, query: String = _state.value.billerSearchQuery, cursor: String? = null) {
        val trimmed = query.trim()
        val effectiveQuery = if (trimmed.length >= 2) trimmed else null
        val isLoadMore = cursor != null
        _state.update {
            if (isLoadMore) it.copy(billersLoadingMore = true)
            else it.copy(billersLoading = true, billersError = null)
        }
        val path = "${AppRoutes.appListBbpsBillers().path}?${
            encodeQuery("category" to categoryCode, "q" to effectiveQuery, "cursor" to cursor)
        }"
        try {
            val response = host.call(
                route = AppRoutes.appListBbpsBillers(),
                responseSerializer = AppListBbpsBillersResponse.serializer(),
                pathOverride = path,
            )
            _state.update {
                it.copy(
                    billers = if (isLoadMore) it.billers + response.items else response.items,
                    billersNextCursor = response.nextCursor,
                    billersLoading = false,
                    billersLoadingMore = false,
                    billersError = null,
                )
            }
        } catch (cancelled: kotlinx.coroutines.CancellationException) {
            _state.update { it.copy(billersLoadingMore = false, billersLoading = false) }
            throw cancelled
        } catch (error: AgentCallException) {
            if (error.isSessionExpired) {
                host.navigator.sessionExpired()
                _lastNavEvent.value = BbpsNavEvent.SessionExpired
                return
            }
            _state.update {
                it.copy(
                    billersLoading = false,
                    billersLoadingMore = false,
                    billersError = if (isLoadMore) it.billersError else error.message,
                )
            }
        }
    }

    fun selectBiller(billerId: String) {
        val biller = _state.value.billers.firstOrNull { it.id == billerId } ?: return
        if (_state.value.selectedBiller?.id == biller.id) return
        _state.update {
            it.copy(
                selectedBiller = biller,
                paramValues = biller.params.associate { p -> p.name to "" },
                paramErrors = emptyMap(),
                fetchedBill = null,
                amountInput = "",
                amountError = null,
                quoteNotice = null,
                quote = null,
                payerValues = PayerFormValues(),
                payerErrors = PayerFieldErrors(),
                postOffices = emptyList(),
                prepared = null,
            )
        }
    }

    fun updateParam(name: String, value: String) {
        _state.update { s ->
            val maxLen = s.selectedBiller?.params?.firstOrNull { it.name == name }?.maxLength?.toInt() ?: 128
            s.copy(
                paramValues = s.paramValues + (name to value.take(maxLen)),
                paramErrors = s.paramErrors - name,
                fetchedBill = null,
                quote = null,
                quoteNotice = null,
                amountInput = if (s.selectedBiller?.fetchRequired == true) "" else s.amountInput,
                amountError = null,
            )
        }
    }

    fun updateAmount(value: String) {
        _state.update { it.copy(amountInput = value, amountError = null, quote = null, quoteNotice = null) }
    }

    fun applyFetchedBillAmount() {
        val bill = _state.value.fetchedBill ?: return
        _state.update {
            it.copy(
                amountInput = BbpsValidation.formatPaiseAsInput(bill.amount),
                amountError = null,
            )
        }
    }

    private fun validateParams(biller: AppListBbpsBillersResponseItemsItem): Boolean {
        val errors = mutableMapOf<String, String>()
        biller.params.forEach { param ->
            val value = _state.value.paramValues[param.name].orEmpty()
            if (!BbpsValidation.validParam(param, value)) {
                errors[param.name] = strings().checkParam(param.label.lowercase(Locale.ROOT))
            }
        }
        _state.update { it.copy(paramErrors = errors) }
        return errors.isEmpty()
    }

    private fun buildParamsJson(biller: AppListBbpsBillersResponseItemsItem): JsonObject = buildJsonObject {
        biller.params.forEach { param ->
            val value = _state.value.paramValues[param.name]?.trim().orEmpty()
            if (value.isNotEmpty()) put(param.name, value)
        }
    }

    suspend fun fetchBill() = try {
        fetchBillNow()
    } finally {
        _state.update { it.copy(fetchingBill = false) }
    }

    private suspend fun fetchBillNow() {
        val biller = _state.value.selectedBiller ?: return
        if (!validateParams(biller)) return
        _state.update {
            it.copy(
                fetchingBill = true,
                quoteNotice = null,
                fetchedBill = null,
                amountInput = "",
                amountError = null,
                quote = null,
            )
        }
        try {
            val req = AppJson.encodeToString(
                AppFetchBbpsBillRequest(
                    billerId = biller.id,
                    params = buildParamsJson(biller),
                ),
            )
            val bill = host.call(
                route = AppRoutes.appFetchBbpsBill(),
                responseSerializer = AppFetchBbpsBillResponse.serializer(),
                jsonBody = req,
            )
            if (BbpsValidation.isExpired(bill.expiresAt, nowEpochMs())) {
                _state.update {
                    it.copy(
                        fetchingBill = false,
                        quoteNotice = strings().billQuoteExpired,
                    )
                }
                return
            }
            _state.update {
                it.copy(
                    fetchingBill = false,
                    fetchedBill = bill,
                    amountInput = if (biller.amountRule == AppListBbpsBillersResponseItemsItemAmountRule.EXACT) {
                        BbpsValidation.formatPaiseAsInput(bill.amount)
                    } else {
                        it.amountInput
                    },
                )
            }
        } catch (error: AgentCallException) {
            if (error.isSessionExpired) {
                host.navigator.sessionExpired()
                _lastNavEvent.value = BbpsNavEvent.SessionExpired
                return
            }
            if (error.code == "BBPS_CONSENT_REQUIRED") {
                handleConsentRequired()
                return
            }
            val msg = if (error.code == "BILL_NOT_FOUND") {
                strings().billNotFound
            } else {
                error.message
            }
            _state.update { it.copy(fetchingBill = false, quoteNotice = msg) }
        }
    }

    suspend fun prepareReview(): Boolean = try {
        prepareReviewNow()
    } finally {
        _state.update { it.copy(quoting = false) }
    }

    private suspend fun prepareReviewNow(): Boolean {
        val s = _state.value
        val biller = s.selectedBiller ?: return false
        if (biller.fetchRequired && s.fetchedBill == null) {
            fetchBill()
            return false
        }
        if (!validateParams(biller)) return false
        val exact = s.fetchedBill != null && biller.amountRule == AppListBbpsBillersResponseItemsItemAmountRule.EXACT
        val effectiveInput = if (exact) {
            BbpsValidation.formatPaiseAsInput(s.fetchedBill!!.amount)
        } else {
            s.amountInput
        }
        val (amountPaise, amountErr) = BbpsValidation.paymentAmount(biller, effectiveInput, s.fetchedBill, nowEpochMs(), strings())
        if (amountPaise == null) {
            _state.update { it.copy(amountError = amountErr) }
            return false
        }

        _state.update {
            it.copy(
                quoting = true,
                quoteNotice = null,
                quote = null,
                payerValues = PayerFormValues(),
                payerErrors = PayerFieldErrors(),
                postOffices = emptyList(),
                prepared = null,
            )
        }
        try {
            val req = AppJson.encodeToString(
                AppQuoteBbpsPaymentRequest(
                    billerId = biller.id,
                    params = buildParamsJson(biller),
                    fetchRef = s.fetchedBill?.fetchRef,
                    billAmount = amountPaise,
                ),
            )
            val quote = host.call(
                route = AppRoutes.appQuoteBbpsPayment(),
                responseSerializer = AppQuoteBbpsPaymentResponse.serializer(),
                jsonBody = req,
            )
            val details = BbpsValidation.buildBbpsDetailsJson(
                billerId = biller.id,
                params = s.paramValues,
                fetchRef = s.fetchedBill?.fetchRef,
                quoteRef = quote.quoteRef,
            )
            val prepared = PreparedBbpsPayment(
                billAmountPaise = quote.billAmount,
                totalAmountPaise = quote.total,
                feePaise = quote.fee,
                details = details,
            )
            _state.update { it.copy(quoting = false, quote = quote, prepared = prepared) }
            _lastNavEvent.value = if (quote.payerRequired) BbpsNavEvent.OpenPayer else BbpsNavEvent.OpenConfirm
            return true
        } catch (error: AgentCallException) {
            if (error.isSessionExpired) {
                host.navigator.sessionExpired()
                _lastNavEvent.value = BbpsNavEvent.SessionExpired
                return false
            }
            if (error.code == "BBPS_CONSENT_REQUIRED") {
                handleConsentRequired()
                return false
            }
            _state.update { it.copy(quoting = false, quoteNotice = error.message) }
            return false
        }
    }

    fun updatePayerField(transform: (PayerFormValues) -> PayerFormValues) {
        _state.update { s ->
            val updated = transform(s.payerValues)
            s.copy(
                payerValues = updated,
                payerErrors = PayerFieldErrors(),
                postOffices = if (updated.pinCode != s.payerValues.pinCode) emptyList() else s.postOffices,
            )
        }
    }

    suspend fun lookupPostalCode(pinCode: String = _state.value.payerValues.pinCode) {
        if (!BbpsValidation.PIN_REGEX.matches(pinCode.trim())) return
        _state.update { it.copy(lookingUpPin = true) }
        try {
            val response = host.call(
                route = AppRoutes.appLookupPostalCode(pinCode.trim()),
                responseSerializer = AppLookupPostalCodeResponse.serializer(),
            )
            _state.update {
                if (it.payerValues.pinCode.trim() == pinCode.trim()) {
                    it.copy(lookingUpPin = false, postOffices = response.offices.map { o -> o.postOffice })
                } else {
                    it.copy(lookingUpPin = false)
                }
            }
        } catch (error: AgentCallException) {
            if (error.isSessionExpired) {
                host.navigator.sessionExpired()
                _lastNavEvent.value = BbpsNavEvent.SessionExpired
                return
            }
            _state.update { it.copy(lookingUpPin = false, postOffices = emptyList()) }
        }
    }

    fun validatePayerForConfirm(): Boolean {
        val s = _state.value
        val biller = s.selectedBiller ?: return false
        val quote = s.quote ?: return false
        val errors = BbpsValidation.validatePayer(s.payerValues, s.postOffices, strings = strings())
        _state.update { it.copy(payerErrors = errors) }
        if (errors.hasErrors) return false

        val details = BbpsValidation.buildBbpsDetailsJson(
            billerId = biller.id,
            params = s.paramValues,
            fetchRef = s.fetchedBill?.fetchRef,
            quoteRef = quote.quoteRef,
            payer = s.payerValues,
        )
        _state.update {
            it.copy(
                prepared = PreparedBbpsPayment(
                    billAmountPaise = quote.billAmount,
                    totalAmountPaise = quote.total,
                    feePaise = quote.fee,
                    details = details,
                ),
            )
        }
        _lastNavEvent.value = BbpsNavEvent.OpenConfirm
        return true
    }

    suspend fun submitPayment() {
        val s = _state.value
        val prepared = s.prepared ?: return
        val quote = s.quote ?: return
        if (s.submitting) return

        if (s.fetchedBill != null && BbpsValidation.isExpired(s.fetchedBill.expiresAt, nowEpochMs())) {
            _state.update {
                it.copy(
                    fetchedBill = null,
                    quoteNotice = strings().billQuoteExpired,
                )
            }
            return
        }
        if (BbpsValidation.isExpired(quote.expiresAt, nowEpochMs())) {
            _state.update {
                it.copy(
                    quote = null,
                    prepared = null,
                    quoteNotice = strings().paymentQuoteExpired,
                )
            }
            return
        }

        val action = buildMoneyAction(prepared)
        _state.update { it.copy(submitting = true, outcomeDialog = null) }
        val outcome = host.money.submit(action)
        handleMoneyOutcome(outcome, null)
    }

    /** Always rebuilt from the saved record: fresh TPIN, same idempotency key and fields. */
    suspend fun resumePending(record: PendingMoneyRecord? = _state.value.availablePendingRecord ?: _state.value.pending?.record) {
        if (record == null || _state.value.submitting) return
        val action = buildResumeActionFromRecord(record)
        if (action == null) {
            // The record stays: the payment may have reached the server.
            _state.update {
                it.copy(
                    outcomeDialog = BbpsOutcomeDialogState(
                        status = ReceiptStatus.FAILED,
                        title = strings().cannotResumeTitle,
                        message = strings().cannotResumeMessage,
                    ),
                )
            }
            return
        }
        _state.update {
            it.copy(
                submitting = true,
                pending = (
                    it.pending?.takeIf { pending -> pending.record == record }
                        ?: BbpsPendingState(message = strings().checkingStatus, record = record)
                    ).copy(
                    checking = true,
                    record = record,
                ),
            )
        }
        val outcome = host.money.resume(record, action)
        handleMoneyOutcome(outcome, record)
    }

    /** Returns true once there is nothing left to check. [automatic] checks stay quiet on errors. */
    suspend fun checkPendingStatusById(transactionId: String, automatic: Boolean = false): Boolean {
        if (automatic && _state.value.pending == null) return true
        if (!automatic) _state.update { it.copy(pending = it.pending?.copy(checking = true)) }
        try {
            val latest = host.call(
                route = AppRoutes.appGetTransaction(transactionId),
                responseSerializer = AppGetTransactionResponse.serializer(),
            )
            when (latest.state) {
                AppGetTransactionResponseState.SUCCESS -> {
                    clearFinishedRecord(transactionId)
                    _state.update { it.copy(pending = null, submitting = false).withoutEntry() }
                    _lastNavEvent.value = BbpsNavEvent.OpenReceipt(latest.id)
                }
                AppGetTransactionResponseState.PENDING -> {
                    _state.update {
                        it.copy(
                            pending = it.pending?.copy(
                                checking = false,
                                message = latest.message ?: strings().paymentStillPending,
                            ),
                        )
                    }
                }
                AppGetTransactionResponseState.FAILED,
                AppGetTransactionResponseState.REVERSED,
                -> {
                    clearFinishedRecord(transactionId)
                    _state.update {
                        it.copy(
                            pending = null,
                            outcomeDialog = BbpsOutcomeDialogState(
                                status = ReceiptStatus.FAILED,
                                title = if (latest.state == AppGetTransactionResponseState.REVERSED) {
                                    strings().billPaymentReversedTitle
                                } else {
                                    strings().billPaymentFailedTitle
                                },
                                message = latest.message ?: strings().paymentFailedDefault,
                            ),
                        )
                    }
                }
            }
        } catch (error: AgentCallException) {
            if (error.isSessionExpired) {
                host.navigator.sessionExpired()
                _lastNavEvent.value = BbpsNavEvent.SessionExpired
                return true
            }
            if (!automatic) {
                _state.update { it.copy(pending = it.pending?.copy(checking = false, message = error.message)) }
            }
            return false
        }
        return _state.value.pending == null
    }

    /** A status check by ID returned a final result: the saved payment for it is no longer needed. */
    private fun clearFinishedRecord(statusId: String) {
        val record = _state.value.pending?.takeIf { it.transactionId == statusId }?.record ?: return
        host.money.clearAfterFinalStatus(record)
        checkStoredPendingRecords()
    }

    fun selectHomeTab(tab: BbpsHomeTab) {
        _state.update { it.copy(homeTab = tab, complaintSuccessMessage = null) }
    }

    /** Today's successful BBPS payments; [cursor] appends the next page. */
    suspend fun loadTodayPayments(cursor: String? = null) {
        _state.update {
            it.copy(
                todayLoading = true,
                todayError = null,
                todayItems = if (cursor == null) emptyList() else it.todayItems,
            )
        }
        try {
            val today = istTodayDate(nowEpochMs())
            val route = AppRoutes.appListTransactions()
            val query = encodeQuery("service" to "bbps", "from" to today, "to" to today, "cursor" to cursor)
            val response = host.call(
                route = route,
                responseSerializer = AppListTransactionsResponse.serializer(),
                pathOverride = "${route.path}?$query",
            )
            // Standing rule: success-only lists.
            val successful = response.items.filter {
                it.service == AppListTransactionsResponseItemsItemService.BBPS &&
                    it.state == AppListTransactionsResponseItemsItemState.SUCCESS
            }
            _state.update {
                it.copy(
                    todayItems = if (cursor == null) successful else it.todayItems + successful,
                    todayNextCursor = response.nextCursor,
                    todayLoading = false,
                    todayError = null,
                )
            }
        } catch (cancelled: kotlinx.coroutines.CancellationException) {
            _state.update { it.copy(todayLoading = false) }
            throw cancelled
        } catch (error: AgentCallException) {
            if (error.isSessionExpired) {
                host.navigator.sessionExpired()
                _lastNavEvent.value = BbpsNavEvent.SessionExpired
                return
            }
            _state.update { it.copy(todayLoading = false, todayError = error.message) }
        }
    }

    suspend fun loadReceipt(txnId: String) {
        _state.update { it.copy(receiptLoading = true, receiptError = null, receiptTxn = null) }
        try {
            val txn = host.call(
                route = AppRoutes.appGetTransaction(txnId),
                responseSerializer = AppGetTransactionResponse.serializer(),
            )
            _state.update { it.copy(receiptTxn = txn, receiptLoading = false, receiptError = null) }
        } catch (cancelled: kotlinx.coroutines.CancellationException) {
            _state.update { it.copy(receiptLoading = false) }
            throw cancelled
        } catch (error: AgentCallException) {
            if (error.isSessionExpired) {
                host.navigator.sessionExpired()
                _lastNavEvent.value = BbpsNavEvent.SessionExpired
                return
            }
            _state.update { it.copy(receiptLoading = false, receiptError = error.message) }
        }
    }

    suspend fun openRaiseComplaint(transactionId: String) {
        _state.update {
            it.copy(
                complaintDialogTxnId = transactionId,
                complaintDisposition = "",
                complaintDescription = "",
                complaintErrors = ComplaintFieldErrors(),
                complaintSubmitError = null,
            )
        }
        if (_state.value.complaintReasons.isEmpty()) {
            loadComplaintReasons()
        }
    }

    fun dismissRaiseComplaint() {
        _state.update {
            it.copy(
                complaintDialogTxnId = null,
                complaintDisposition = "",
                complaintDescription = "",
                complaintErrors = ComplaintFieldErrors(),
                complaintSubmitError = null,
                complaintSubmitting = false,
            )
        }
    }

    suspend fun loadComplaintReasons() {
        _state.update { it.copy(complaintReasonsLoading = true, complaintReasonsError = null) }
        try {
            val response = host.call(
                route = AppRoutes.appListBbpsComplaintReasons(),
                responseSerializer = AppListBbpsComplaintReasonsResponse.serializer(),
            )
            _state.update {
                it.copy(
                    complaintReasons = response.items,
                    complaintReasonsLoading = false,
                    complaintReasonsError = null,
                )
            }
        } catch (cancelled: kotlinx.coroutines.CancellationException) {
            _state.update { it.copy(complaintReasonsLoading = false) }
            throw cancelled
        } catch (error: AgentCallException) {
            if (error.isSessionExpired) {
                host.navigator.sessionExpired()
                _lastNavEvent.value = BbpsNavEvent.SessionExpired
                return
            }
            _state.update { it.copy(complaintReasonsLoading = false, complaintReasonsError = error.message) }
        }
    }

    fun updateComplaintDisposition(code: String) {
        _state.update {
            it.copy(
                complaintDisposition = code,
                complaintErrors = it.complaintErrors.copy(disposition = null),
                complaintSubmitError = null,
            )
        }
    }

    fun updateComplaintDescription(description: String) {
        _state.update {
            it.copy(
                complaintDescription = description.take(500),
                complaintErrors = it.complaintErrors.copy(description = null),
                complaintSubmitError = null,
            )
        }
    }

    suspend fun submitComplaint(strings: BbpsMessageSet = BbpsStrings.en): Boolean {
        val s = _state.value
        val txnId = s.complaintDialogTxnId ?: return false
        val errors = BbpsValidation.validateComplaint(s.complaintDisposition, s.complaintDescription, strings)
        if (errors.hasErrors) {
            _state.update { it.copy(complaintErrors = errors) }
            return false
        }
        if (s.complaintSubmitting) return false
        _state.update { it.copy(complaintSubmitting = true, complaintSubmitError = null, complaintErrors = ComplaintFieldErrors()) }
        try {
            val req = AppJson.encodeToString(
                AppRaiseBbpsComplaintRequest(
                    transactionId = txnId,
                    disposition = s.complaintDisposition,
                    description = s.complaintDescription.trim(),
                ),
            )
            val created = host.call(
                route = AppRoutes.appRaiseBbpsComplaint(),
                responseSerializer = AppListBbpsComplaintsResponseItemsItem.serializer(),
                jsonBody = req,
            )
            _state.update {
                it.copy(
                    complaintSubmitting = false,
                    complaintDialogTxnId = null,
                    complaintDisposition = "",
                    complaintDescription = "",
                    complaintSuccessMessage = "${strings.complaintRaisedPrefix}${created.complaintRef}",
                    homeTab = BbpsHomeTab.COMPLAINTS,
                )
            }
            loadComplaints()
            return true
        } catch (error: AgentCallException) {
            if (error.isSessionExpired) {
                host.navigator.sessionExpired()
                _lastNavEvent.value = BbpsNavEvent.SessionExpired
                return false
            }
            val dispErr = error.fieldErrors["disposition"]?.firstOrNull()
            val descErr = error.fieldErrors["description"]?.firstOrNull()
            val fieldErrs = ComplaintFieldErrors(disposition = dispErr, description = descErr)
            _state.update {
                it.copy(
                    complaintSubmitting = false,
                    complaintErrors = fieldErrs,
                    complaintSubmitError = if (fieldErrs.hasErrors) null else error.message,
                )
            }
            return false
        }
    }

    suspend fun loadComplaints(cursor: String? = null) {
        val s = _state.value
        val isLoadMore = cursor != null
        _state.update {
            if (isLoadMore) it.copy(complaintsLoadingMore = true)
            else it.copy(complaintsLoading = true, complaintsError = null)
        }
        val path = "${AppRoutes.appListBbpsComplaints().path}?${
            encodeQuery(
                "status" to s.complaintStatusFilter?.name?.lowercase(Locale.ROOT),
                "search" to s.complaintSearch.trim().ifBlank { null },
                "cursor" to cursor,
                "limit" to "25",
            )
        }"
        try {
            val response = host.call(
                route = AppRoutes.appListBbpsComplaints(),
                responseSerializer = AppListBbpsComplaintsResponse.serializer(),
                pathOverride = path,
            )
            _state.update {
                it.copy(
                    complaints = if (isLoadMore) it.complaints + response.items else response.items,
                    complaintsNextCursor = response.nextCursor,
                    complaintsLoading = false,
                    complaintsLoadingMore = false,
                    complaintsError = null,
                )
            }
        } catch (cancelled: kotlinx.coroutines.CancellationException) {
            _state.update { it.copy(complaintsLoadingMore = false, complaintsLoading = false) }
            throw cancelled
        } catch (error: AgentCallException) {
            if (error.isSessionExpired) {
                host.navigator.sessionExpired()
                _lastNavEvent.value = BbpsNavEvent.SessionExpired
                return
            }
            _state.update {
                it.copy(
                    complaintsLoading = false,
                    complaintsLoadingMore = false,
                    complaintsError = if (isLoadMore) it.complaintsError else error.message,
                )
            }
        }
    }

    fun updateComplaintSearchDraft(query: String) {
        _state.update { it.copy(complaintSearchDraft = query.take(100)) }
    }

    suspend fun applyComplaintSearch() {
        _state.update { it.copy(complaintSearch = it.complaintSearchDraft.trim()) }
        loadComplaints()
    }

    suspend fun selectComplaintStatus(status: AppListBbpsComplaintsResponseItemsItemStatus?) {
        _state.update { it.copy(complaintStatusFilter = status) }
        loadComplaints()
    }

    suspend fun clearComplaintFilters() {
        _state.update { it.copy(complaintSearchDraft = "", complaintSearch = "", complaintStatusFilter = null) }
        loadComplaints()
    }

    fun dismissOutcomeDialog() {
        _state.update { it.copy(outcomeDialog = null) }
    }

    private fun handleMoneyOutcome(
        outcome: MoneyOutcome<AppCreateTransactionResponse>,
        record: PendingMoneyRecord?,
    ) {
        // A resume that ends here drops the spinner, and a failed one may have removed the record.
        if (record != null && (outcome is MoneyOutcome.Failed || outcome == MoneyOutcome.Cancelled)) {
            _state.update { it.copy(pending = it.pending?.copy(checking = false)) }
            if (outcome is MoneyOutcome.Failed) checkStoredPendingRecords()
        }
        when (outcome) {
            is MoneyOutcome.Success -> {
                _state.update {
                    it.copy(submitting = false, pending = null, availablePendingRecord = null).withoutEntry()
                }
                _lastNavEvent.value = BbpsNavEvent.OpenReceipt(outcome.response.id)
            }
            is MoneyOutcome.Pending -> {
                val msg = outcome.message
                    ?: strings().paymentPendingDefault
                val sent = record ?: pendingRecordsProvider().lastOrNull { r -> r.serviceId == "bbps" }
                _state.update {
                    it.copy(
                        submitting = false,
                        // A sent entry is spent: another payment needs a new bill or quote and review.
                        amountInput = if (record == null) "" else it.amountInput,
                        fetchedBill = if (record == null) null else it.fetchedBill,
                        quote = if (record == null) null else it.quote,
                        prepared = if (record == null) null else it.prepared,
                        pending = BbpsPendingState(
                            transactionId = outcome.response?.id,
                            message = msg,
                            requestId = outcome.requestId,
                            checking = false,
                            record = sent,
                        ),
                    )
                }
                _lastNavEvent.value = BbpsNavEvent.OpenPending
            }
            is MoneyOutcome.Failed -> {
                if (outcome.code == "BBPS_CONSENT_REQUIRED") {
                    _state.update {
                        it.copy(
                            submitting = false,
                            consentStatus = BbpsConsentStatus.PENDING,
                            consentChecked = false,
                            consentCheckboxError = null,
                            consentSubmitError = null,
                        )
                    }
                    _lastNavEvent.value = BbpsNavEvent.RequireConsent
                    return
                }
                _state.update {
                    it.copy(
                        submitting = false,
                        outcomeDialog = BbpsOutcomeDialogState(
                            status = ReceiptStatus.FAILED,
                            title = strings().billPaymentFailedTitle,
                            message = outcome.message ?: strings().paymentFailedDefault,
                            requestId = outcome.requestId,
                        ),
                    )
                }
            }
            MoneyOutcome.Cancelled -> {
                _state.update { it.copy(submitting = false) }
            }
            MoneyOutcome.SessionExpired -> {
                _state.update { it.copy(submitting = false) }
                host.navigator.sessionExpired()
                _lastNavEvent.value = BbpsNavEvent.SessionExpired
            }
        }
    }

    private fun buildMoneyAction(
        prepared: PreparedBbpsPayment,
    ): MoneyAction<AppCreateTransactionRequest, AppCreateTransactionResponse> = MoneyAction(
        serviceId = "bbps",
        route = AppRoutes.appCreateTransaction(),
        title = strings().confirmPaymentTitle,
        amountPaise = prepared.totalAmountPaise,
        buildBody = { tpin ->
            AppCreateTransactionRequest(
                service = AppCreateTransactionRequestService.BBPS,
                amount = prepared.totalAmountPaise,
                details = prepared.details,
                tpin = tpin,
            )
        },
        serializer = AppCreateTransactionRequest.serializer(),
        responseSerializer = AppCreateTransactionResponse.serializer(),
        stateOf = { res ->
            when (res.state) {
                AppCreateTransactionResponseState.SUCCESS -> TxnState.SUCCESS
                AppCreateTransactionResponseState.PENDING -> TxnState.PENDING
                AppCreateTransactionResponseState.FAILED,
                AppCreateTransactionResponseState.REVERSED,
                -> TxnState.FAILED
            }
        },
        referenceOf = { it.partnerRef ?: it.id },
        messageOf = { it.message },
        poll = { prev ->
            val latest = host.call(
                route = AppRoutes.appGetTransaction(prev.id),
                responseSerializer = AppGetTransactionResponse.serializer(),
            )
            prev.copy(
                state = when (latest.state) {
                    AppGetTransactionResponseState.SUCCESS -> AppCreateTransactionResponseState.SUCCESS
                    AppGetTransactionResponseState.PENDING -> AppCreateTransactionResponseState.PENDING
                    AppGetTransactionResponseState.FAILED -> AppCreateTransactionResponseState.FAILED
                    AppGetTransactionResponseState.REVERSED -> AppCreateTransactionResponseState.REVERSED
                },
                partnerRef = latest.partnerRef ?: prev.partnerRef,
                updatedAt = latest.updatedAt,
                completedAt = latest.completedAt,
                reversedAt = latest.reversedAt,
                message = latest.message ?: prev.message,
            )
        },
    )

    private fun buildResumeActionFromRecord(
        record: PendingMoneyRecord,
    ): MoneyAction<AppCreateTransactionRequest, AppCreateTransactionResponse>? = try {
        val base = AppJson.decodeFromString(AppCreateTransactionRequest.serializer(), record.bodyWithoutTpinJson)
        buildMoneyAction(
            PreparedBbpsPayment(
                billAmountPaise = base.amount,
                totalAmountPaise = base.amount,
                feePaise = 0L,
                details = base.details as JsonObject,
            ),
        )
    } catch (_: Exception) {
        null
    }
}
