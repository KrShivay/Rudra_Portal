package com.application.rdagent.dashboard

import com.application.rdagent.common.AgentHost
import com.application.rdagent.common.api.generated.AppGetRefundResponse
import com.application.rdagent.common.api.generated.AppListRefundsResponse
import com.application.rdagent.common.api.generated.AppListRefundsResponseItemsItem
import com.application.rdagent.common.api.generated.AppListRefundsResponseItemsItemService
import com.application.rdagent.common.api.generated.AppListRefundsResponseItemsItemStatus
import com.application.rdagent.common.api.generated.AppRoutes
import com.application.rdagent.common.net.call
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update

enum class RefundPeriod { LAST_7, TODAY, CUSTOM }

private val REFUND_IST_ZONE = ZoneId.of("Asia/Kolkata")
private val REFUND_DATE_FMT = DateTimeFormatter.ISO_LOCAL_DATE

internal fun refundRangeForPeriod(
    period: RefundPeriod,
    customRange: IstDateRange,
    today: LocalDate = LocalDate.now(REFUND_IST_ZONE),
): IstDateRange = when (period) {
    RefundPeriod.TODAY -> {
        val d = today.format(REFUND_DATE_FMT)
        IstDateRange(from = d, to = d)
    }
    RefundPeriod.LAST_7 -> IstDateRange(
        from = today.minusDays(6).format(REFUND_DATE_FMT),
        to = today.format(REFUND_DATE_FMT),
    )
    RefundPeriod.CUSTOM -> customRange
}

internal fun refundRangeError(range: IstDateRange): String? {
    val from = runCatching { LocalDate.parse(range.from.trim(), REFUND_DATE_FMT) }.getOrNull()
        ?: return "Invalid start date"
    val to = runCatching { LocalDate.parse(range.to.trim(), REFUND_DATE_FMT) }.getOrNull()
        ?: return "Invalid end date"
    return when {
        from.isAfter(to) -> "Start date must be on or before end date"
        else -> null
    }
}

/** Core transaction services supported by the refunds API, matching web RefundsPage. */
val REFUND_SERVICE_CODES: List<AppListRefundsResponseItemsItemService> = listOf(
    AppListRefundsResponseItemsItemService.RECHARGE,
    AppListRefundsResponseItemsItemService.BBPS,
    AppListRefundsResponseItemsItemService.BC,
    AppListRefundsResponseItemsItemService.SETTLEMENT,
    AppListRefundsResponseItemsItemService.AEPS,
)

internal fun AppListRefundsResponseItemsItemService.apiCode(): String = name.lowercase()

internal fun AppListRefundsResponseItemsItemStatus.apiCode(): String = name.lowercase()

data class RefundsUiState(
    val period: RefundPeriod = RefundPeriod.LAST_7,
    val customRange: IstDateRange = refundRangeForPeriod(RefundPeriod.LAST_7, IstDateRange("", "")),
    val rangeError: String? = null,
    val serviceFilter: AppListRefundsResponseItemsItemService? = null,
    val statusFilter: AppListRefundsResponseItemsItemStatus? = null,
    val entitledServices: List<AppListRefundsResponseItemsItemService> = emptyList(),
    val loading: Boolean = false,
    val loaded: Boolean = false,
    val items: List<AppListRefundsResponseItemsItem> = emptyList(),
    val nextCursor: String? = null,
    val cursorStack: List<String> = emptyList(),
    val error: UiError? = null,
    val selectedRefundId: String? = null,
    val detailLoading: Boolean = false,
    val detail: AppGetRefundResponse? = null,
    val detailError: UiError? = null,
) {
    val pageNumber: Int get() = cursorStack.size + 1
    val hasPreviousPage: Boolean get() = cursorStack.isNotEmpty()
    val hasNextPage: Boolean get() = !nextCursor.isNullOrBlank()
}

class RefundsViewModel(
    private val host: AgentHost,
    private val todayProvider: () -> LocalDate = { LocalDate.now(REFUND_IST_ZONE) },
) {
    private val _state = MutableStateFlow(
        RefundsUiState(
            customRange = refundRangeForPeriod(RefundPeriod.LAST_7, IstDateRange("", ""), todayProvider()),
        ),
    )
    val state: StateFlow<RefundsUiState> = _state.asStateFlow()

    fun refreshEntitledServices() {
        val enabled = host.services.value.enabledServices
        val entitled = if (enabled.isEmpty()) {
            REFUND_SERVICE_CODES
        } else {
            REFUND_SERVICE_CODES.filter { it.apiCode() in enabled }
        }
        _state.update { cur ->
            val nextService = cur.serviceFilter?.takeIf { it in entitled }
            cur.copy(entitledServices = entitled, serviceFilter = nextService)
        }
    }

    suspend fun load(resetCursor: Boolean = true, overrideCursorStack: List<String>? = null) {
        refreshEntitledServices()
        val cur = _state.value
        val activeRange = refundRangeForPeriod(cur.period, cur.customRange, todayProvider())
        val validationError = refundRangeError(activeRange)
        if (validationError != null) {
            _state.update { it.copy(rangeError = validationError) }
            return
        }
        val nextStack = when {
            overrideCursorStack != null -> overrideCursorStack
            resetCursor -> emptyList()
            else -> cur.cursorStack
        }
        val cursor = nextStack.lastOrNull()
        _state.update {
            it.copy(
                loading = true,
                error = null,
                rangeError = null,
                cursorStack = nextStack,
            )
        }
        try {
            val path = buildQueryPath(
                AppRoutes.appListRefunds().path,
                listOf(
                    "from" to activeRange.from,
                    "to" to activeRange.to,
                    "service" to cur.serviceFilter?.apiCode(),
                    "status" to cur.statusFilter?.apiCode(),
                    "cursor" to cursor,
                ),
            )
            val response = host.call(
                AppRoutes.appListRefunds(),
                AppListRefundsResponse.serializer(),
                pathOverride = path,
            )
            _state.update {
                it.copy(
                    loading = false,
                    loaded = true,
                    items = response.items,
                    nextCursor = response.nextCursor?.takeIf { c -> c.isNotBlank() },
                    error = null,
                )
            }
        } catch (t: Throwable) {
            if (t is CancellationException) {
                _state.update { it.copy(loading = false) }
                throw t
            }
            handlePossibleExpiry(host, t)
            _state.update { it.copy(loading = false, error = t.toUiError()) }
        }
    }

    suspend fun selectPeriod(period: RefundPeriod) {
        val currentRange = refundRangeForPeriod(_state.value.period, _state.value.customRange, todayProvider())
        _state.update {
            it.copy(
                period = period,
                customRange = if (period == RefundPeriod.CUSTOM) currentRange else it.customRange,
                rangeError = null,
            )
        }
        if (period != RefundPeriod.CUSTOM) {
            load(resetCursor = true)
        }
    }

    suspend fun applyCustomRange(from: String, to: String) {
        val range = IstDateRange(from = from.trim(), to = to.trim())
        val err = refundRangeError(range)
        if (err != null) {
            _state.update { it.copy(customRange = range, rangeError = err) }
            return
        }
        _state.update { it.copy(period = RefundPeriod.CUSTOM, customRange = range, rangeError = null) }
        load(resetCursor = true)
    }

    suspend fun selectService(service: AppListRefundsResponseItemsItemService?) {
        _state.update { it.copy(serviceFilter = service) }
        load(resetCursor = true)
    }

    suspend fun selectStatus(status: AppListRefundsResponseItemsItemStatus?) {
        _state.update { it.copy(statusFilter = status) }
        load(resetCursor = true)
    }

    suspend fun nextPage() {
        val next = _state.value.nextCursor?.takeIf { it.isNotBlank() } ?: return
        load(overrideCursorStack = _state.value.cursorStack + next)
    }

    suspend fun previousPage() {
        val stack = _state.value.cursorStack
        if (stack.isEmpty()) return
        load(overrideCursorStack = stack.dropLast(1))
    }

    suspend fun openDetail(id: String) {
        _state.update {
            it.copy(
                selectedRefundId = id,
                detailLoading = true,
                detail = null,
                detailError = null,
            )
        }
        try {
            val detail = host.call(
                AppRoutes.appGetRefund(id),
                AppGetRefundResponse.serializer(),
            )
            _state.update {
                if (it.selectedRefundId != id) it
                else it.copy(detailLoading = false, detail = detail, detailError = null)
            }
        } catch (t: Throwable) {
            if (t is CancellationException) {
                _state.update { it.copy(detailLoading = false) }
                throw t
            }
            handlePossibleExpiry(host, t)
            _state.update {
                if (it.selectedRefundId != id) it
                else it.copy(detailLoading = false, detailError = t.toUiError())
            }
        }
    }

    fun closeDetail() {
        _state.update {
            it.copy(
                selectedRefundId = null,
                detailLoading = false,
                detail = null,
                detailError = null,
            )
        }
    }
}
