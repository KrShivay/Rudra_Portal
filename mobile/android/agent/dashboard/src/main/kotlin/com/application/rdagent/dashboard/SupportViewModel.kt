package com.application.rdagent.dashboard

import com.application.rdagent.common.AgentHost
import com.application.rdagent.common.api.generated.AppAddSupportRemarkRequest
import com.application.rdagent.common.api.generated.AppCreateSupportTicketRequest
import com.application.rdagent.common.api.generated.AppGetSupportTicketResponse
import com.application.rdagent.common.api.generated.AppListSupportTicketsResponse
import com.application.rdagent.common.api.generated.AppListSupportTicketsResponseItemsItem
import com.application.rdagent.common.api.generated.AppLookupSupportTransactionResponse
import com.application.rdagent.common.api.generated.AppRoutes
import com.application.rdagent.common.net.AgentCallException
import com.application.rdagent.common.net.AppJson
import com.application.rdagent.common.net.call
import com.application.rdagent.dashboard.SupportMapping.toSnapshot
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.serialization.encodeToString

class SupportViewModel(
    private val host: AgentHost,
    initialService: String? = null,
    initialReference: String? = null,
) {
    private val _state = MutableStateFlow(buildInitialState(initialService, initialReference))
    val state: StateFlow<SupportUiState> = _state.asStateFlow()

    private fun strings(): SupportMessageSet = SupportStrings.forLang(host.language.value)

    private fun enabledLookupServices(): List<String> {
        val enabled = host.services.value.let { it.enabledServices + it.switchedOffServices }
            .mapNotNull { SupportMapping.normalizeServiceCode(it) }
            .toSet()
        return if (enabled.isEmpty()) {
            SupportMapping.lookupServiceOrder
        } else {
            SupportMapping.lookupServiceOrder.filter { it in enabled }
        }
    }

    private fun buildInitialState(initialService: String?, initialReference: String?): SupportUiState {
        val services = enabledLookupServices()
        val ref = initialReference?.trim().orEmpty()
        val rawSvc = initialService?.trim()?.lowercase().orEmpty()
        val normalizedSvc = SupportMapping.normalizeServiceCode(rawSvc)
        val hasRef = SupportMapping.isValidReferencePrefill(ref)
        val matchedService = if (hasRef && normalizedSvc != null && normalizedSvc in services) normalizedSvc else null
        val isKnownGeneralService =
            matchedService == null &&
                hasRef &&
                (rawSvc in DashboardServiceLabels.allReportServices || rawSvc == "credit")
        return SupportUiState(
            availableServices = services,
            selectedService = matchedService,
            transactionRef = if (matchedService != null) ref else "",
            description = if (isKnownGeneralService) "Service: $rawSvc. Reference: $ref." else "",
        )
    }

    private var ticketsRequest = 0

    fun refreshServices() {
        _state.update { it.copy(availableServices = enabledLookupServices()) }
    }

    fun onSelectService(service: String?) {
        _state.update { current ->
            current.copy(
                selectedService = service,
                transactionRef = if (service == null) "" else current.transactionRef,
                lookedUpTransaction = null,
                createdReference = null,
                formError = null,
                fieldErrors = current.fieldErrors.copy(serviceCode = null, transactionRef = null),
            )
        }
    }

    fun onTransactionRefChange(value: String) {
        val clipped = value.take(120)
        _state.update { current ->
            current.copy(
                transactionRef = clipped,
                lookedUpTransaction = null,
                createdReference = null,
                formError = null,
                fieldErrors = current.fieldErrors.copy(transactionRef = null),
            )
        }
    }

    fun onSubjectChange(value: String) {
        val clipped = value.take(120)
        _state.update { current ->
            current.copy(
                subject = clipped,
                createdReference = null,
                formError = null,
                fieldErrors = current.fieldErrors.copy(subject = null),
            )
        }
    }

    fun onDescriptionChange(value: String) {
        val clipped = value.take(2000)
        _state.update { current ->
            current.copy(
                description = clipped,
                createdReference = null,
                formError = null,
                fieldErrors = current.fieldErrors.copy(description = null),
            )
        }
    }

    fun onRemarkTextChange(value: String) {
        val clipped = value.take(2000)
        _state.update { current ->
            current.copy(
                remarkText = clipped,
                remarkFieldError = null,
                remarkError = null,
            )
        }
    }

    suspend fun loadTickets(page: Int = _state.value.page) {
        val targetPage = page.coerceAtLeast(1)
        val request = ++ticketsRequest
        _state.update {
            it.copy(
                page = targetPage,
                loadingList = true,
                listError = null,
                selectedTicketId = if (targetPage != it.page) null else it.selectedTicketId,
                detail = if (targetPage != it.page) null else it.detail,
                detailError = if (targetPage != it.page) null else it.detailError,
            )
        }
        try {
            val base = AppRoutes.appListSupportTickets()
            val response = host.call(
                route = base,
                responseSerializer = AppListSupportTicketsResponse.serializer(),
                pathOverride = "${base.path}?page=$targetPage",
            )
            if (request != ticketsRequest) return
            _state.update {
                it.copy(
                    loadingList = false,
                    tickets = response.items,
                    hasMore = response.hasMore,
                    listError = null,
                )
            }
        } catch (t: Throwable) {
            if (t is CancellationException) {
                if (request == ticketsRequest) { _state.update { it.copy(loadingList = false) } }
                throw t
            }
            handlePossibleExpiry(host, t)
            if (request != ticketsRequest) return
            _state.update {
                it.copy(
                    loadingList = false,
                    listError = (t as? AgentCallException)?.message?.takeIf(String::isNotBlank)
                        ?: strings().unavailable,
                )
            }
        }
    }

    suspend fun lookupTransaction() {
        val current = _state.value
        if (current.lookingUp || current.submitting) return
        val str = strings()
        val svc = current.selectedService
        val ref = current.transactionRef.trim()
        val svcErr = if (svc == null) str.serviceRequired else null
        val refErr = if (ref.isEmpty()) str.transactionRequired else null
        if (svcErr != null || refErr != null) {
            _state.update {
                it.copy(
                    formError = null,
                    fieldErrors = it.fieldErrors.copy(serviceCode = svcErr, transactionRef = refErr),
                )
            }
            return
        }
        _state.update { it.copy(lookingUp = true, formError = null) }
        try {
            val found = host.call(
                route = AppRoutes.appLookupSupportTransaction(svc!!, ref),
                responseSerializer = AppLookupSupportTransactionResponse.serializer(),
            )
            _state.update {
                it.copy(
                    lookingUp = false,
                    lookedUpTransaction = found.toSnapshot(),
                    fieldErrors = it.fieldErrors.copy(serviceCode = null, transactionRef = null),
                )
            }
        } catch (t: Throwable) {
            handlePossibleExpiry(host, t)
            applyFormError(t, str)
            _state.update { it.copy(lookingUp = false, lookedUpTransaction = null) }
        }
    }

    suspend fun submitTicket() {
        val current = _state.value
        if (current.lookingUp || current.submitting) return
        val str = strings()
        val subj = current.subject.trim()
        val desc = current.description.trim()
        val ref = current.transactionRef.trim()
        val svc = current.selectedService
        val matchedSnapshot = current.lookedUpTransaction?.takeIf {
            it.serviceCode == svc && it.transactionRef.equals(ref, ignoreCase = true)
        }

        val subjErr = if (subj.length < 3) str.subjectRequired else null
        val descErr = if (desc.length < 10) str.descriptionRequired else null
        val refErr = if (svc != null && matchedSnapshot == null) {
            if (ref.isEmpty()) str.transactionRequired else str.lookupRequired
        } else null

        if (subjErr != null || descErr != null || refErr != null) {
            _state.update {
                it.copy(
                    createdReference = null,
                    formError = null,
                    fieldErrors = it.fieldErrors.copy(
                        subject = subjErr,
                        description = descErr,
                        transactionRef = refErr,
                    ),
                )
            }
            return
        }

        _state.update { it.copy(submitting = true, createdReference = null, formError = null) }
        try {
            val req = AppCreateSupportTicketRequest(
                subject = subj,
                description = desc,
                serviceCode = matchedSnapshot?.let { SupportMapping.toCreateServiceCode(it.serviceCode) },
                transactionRef = matchedSnapshot?.transactionRef,
            )
            val created = host.call(
                route = AppRoutes.appCreateSupportTicket(),
                responseSerializer = AppListSupportTicketsResponseItemsItem.serializer(),
                jsonBody = AppJson.encodeToString(req),
            )
            _state.update {
                it.copy(
                    submitting = false,
                    subject = "",
                    description = "",
                    selectedService = null,
                    transactionRef = "",
                    lookedUpTransaction = null,
                    fieldErrors = SupportFieldErrors(),
                    createdReference = created.reference,
                )
            }
            loadTickets(page = 1)
        } catch (t: Throwable) {
            handlePossibleExpiry(host, t)
            applyFormError(t, str)
            _state.update { it.copy(submitting = false) }
        }
    }

    suspend fun toggleTicketDetail(ticketId: String) {
        val current = _state.value
        if (current.selectedTicketId == ticketId) {
            _state.update {
                it.copy(
                    selectedTicketId = null,
                    detail = null,
                    detailError = null,
                    remarkText = "",
                    remarkFieldError = null,
                    remarkError = null,
                )
            }
            return
        }
        _state.update {
            it.copy(
                selectedTicketId = ticketId,
                loadingDetail = true,
                detailError = null,
                detail = null,
                remarkText = "",
                remarkFieldError = null,
                remarkError = null,
            )
        }
        loadTicketDetail(ticketId)
    }

    suspend fun loadTicketDetail(ticketId: String) {
        _state.update { it.copy(loadingDetail = true, detailError = null) }
        try {
            val detail = host.call(
                route = AppRoutes.appGetSupportTicket(ticketId),
                responseSerializer = AppGetSupportTicketResponse.serializer(),
            )
            _state.update {
                it.copy(
                    loadingDetail = false,
                    detail = detail,
                    detailError = null,
                )
            }
        } catch (t: Throwable) {
            if (t is CancellationException) {
                _state.update { it.copy(loadingDetail = false) }
                throw t
            }
            handlePossibleExpiry(host, t)
            _state.update {
                it.copy(
                    loadingDetail = false,
                    detailError = (t as? AgentCallException)?.message?.takeIf(String::isNotBlank)
                        ?: strings().unavailable,
                )
            }
        }
    }

    suspend fun submitRemark() {
        val current = _state.value
        val ticketId = current.selectedTicketId ?: return
        if (current.addingRemark) return
        val str = strings()
        val trimmed = current.remarkText.trim()
        if (trimmed.length < 2) {
            _state.update { it.copy(remarkFieldError = str.remarkLength, remarkError = null) }
            return
        }
        _state.update { it.copy(addingRemark = true, remarkFieldError = null, remarkError = null) }
        try {
            val updated = host.call(
                route = AppRoutes.appAddSupportRemark(ticketId),
                responseSerializer = AppGetSupportTicketResponse.serializer(),
                jsonBody = AppJson.encodeToString(AppAddSupportRemarkRequest(text = trimmed)),
            )
            _state.update {
                it.copy(
                    addingRemark = false,
                    detail = updated,
                    remarkText = "",
                    remarkFieldError = null,
                    remarkError = null,
                )
            }
            loadTickets(page = current.page)
        } catch (t: Throwable) {
            handlePossibleExpiry(host, t)
            val ex = t as? AgentCallException
            val fieldErr = ex?.fieldErrors?.get("text")?.firstOrNull()
                ?.let { SupportMapping.translateFieldError(it, str) }
            val resolvedConflict = ex != null && (ex.status == 409 || ex.code == "SUPPORT_TICKET_RESOLVED")
            val rateLimited = ex != null && (ex.status == 429 || ex.code == "RATE_LIMITED")
            val errMsg = when {
                fieldErr != null -> null
                resolvedConflict -> str.ticketResolved
                rateLimited -> SupportMapping.formatRateLimitError(ex!!, str)
                else -> ex?.message?.ifBlank { str.unavailable } ?: str.unavailable
            }
            _state.update {
                it.copy(
                    addingRemark = false,
                    remarkFieldError = fieldErr,
                    remarkError = errMsg,
                )
            }
            if (resolvedConflict) {
                loadTicketDetail(ticketId)
            }
        }
    }

    private fun applyFormError(t: Throwable, str: SupportMessageSet) {
        val ex = t as? AgentCallException
        val fe = ex?.fieldErrors.orEmpty()
        if (fe.isNotEmpty()) {
            _state.update {
                it.copy(
                    fieldErrors = SupportFieldErrors(
                        serviceCode = fe["serviceCode"]?.firstOrNull()?.let { c -> SupportMapping.translateFieldError(c, str) },
                        transactionRef = fe["transactionRef"]?.firstOrNull()?.let { c -> SupportMapping.translateFieldError(c, str) },
                        subject = fe["subject"]?.firstOrNull()?.let { c -> SupportMapping.translateFieldError(c, str) },
                        description = fe["description"]?.firstOrNull()?.let { c -> SupportMapping.translateFieldError(c, str) },
                    ),
                    formError = null,
                )
            }
            return
        }
        val msg = when {
            ex != null && (ex.status == 429 || ex.code == "RATE_LIMITED") ->
                SupportMapping.formatRateLimitError(ex, str)
            ex != null && ex.message.isNotBlank() -> ex.message
            else -> str.unavailable
        }
        _state.update { it.copy(formError = msg) }
    }
}
