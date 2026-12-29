package com.application.rdsales

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.application.rdsales.api.generated.FieldDsrActivitiesResponseItemsItem
import dev.rd.session.SessionAuthException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class DsrActivitiesState(
    /** Null until a day is chosen in a longer range. */
    val date: String? = null,
    val items: List<FieldDsrActivitiesResponseItemsItem> = emptyList(),
    val nextCursor: String? = null,
    val isLoading: Boolean = false,
    val error: String? = null,
)

data class SalesDsrUiState(
    val showTeam: Boolean = false,
    /** Someone opened from the team list; null means the signed-in employee. */
    val opened: DsrPerson? = null,
    val preset: DsrPreset = DsrPreset.TODAY,
    val fromInput: String = "",
    val toInput: String = "",
    val rangeError: String? = null,
    val range: DsrRange? = null,
    val report: DsrReport? = null,
    val isReportLoading: Boolean = true,
    val reportError: String? = null,
    val activities: DsrActivitiesState = DsrActivitiesState(),
    val team: List<DsrPerson> = emptyList(),
    val teamCursor: String? = null,
    val isTeamLoading: Boolean = false,
    val isTeamLoadingMore: Boolean = false,
    val teamError: String? = null,
) {
    val showsTeamList: Boolean get() = showTeam && opened == null
}

class SalesDsrViewModel(
    private val employeeId: String,
    permissions: List<String>,
    private val api: SalesDsrApi,
    authHeadersProvider: suspend () -> Map<String, String>?,
    onSessionExpired: (SessionAuthException?) -> Unit = {},
    private val langProvider: () -> String = { "en" },
    private val clock: () -> Long = System::currentTimeMillis,
) : ViewModel() {
    private val canRead = "sales.dsr.read" in permissions
    val canReadTeam: Boolean = canRead && "sales.team.read" in permissions

    private val mutableState = MutableStateFlow(SalesDsrUiState())
    val state: StateFlow<SalesDsrUiState> = mutableState.asStateFlow()

    private val calls = SalesFieldCalls(authHeadersProvider, { strings() }, onSessionExpired)
    private var reportSeq = 0L
    private var activitySeq = 0L
    private var teamSeq = 0L

    private fun strings() = SalesStrings.forLang(langProvider())
    private fun today() = SalesDateTime.istDate(clock())

    fun start() {
        if (mutableState.value.range == null) choosePreset(DsrPreset.TODAY)
    }

    fun resetScreen() {
        reportSeq++
        activitySeq++
        teamSeq++
        mutableState.value = SalesDsrUiState()
    }

    // ---- What is shown ----
    fun choosePreset(preset: DsrPreset) {
        val range = preset.range(today())
        mutableState.update {
            it.copy(
                preset = preset,
                rangeError = null,
                fromInput = range?.from?.toString() ?: it.fromInput,
                toInput = range?.to?.toString() ?: it.toInput,
            )
        }
        // Own dates are only used once "Show" is pressed.
        if (range != null) show(range)
    }

    fun updateDates(from: String, to: String) =
        mutableState.update { it.copy(fromInput = from.take(10), toInput = to.take(10), rangeError = null) }

    fun applyDates() {
        val current = mutableState.value
        val range = DsrRange.parse(current.fromInput, current.toInput, today())
        if (range == null) mutableState.update { it.copy(rangeError = strings().dsr.rangeInvalid) } else show(range)
    }

    private fun show(range: DsrRange) {
        reportSeq++
        activitySeq++
        teamSeq++
        mutableState.update {
            it.copy(range = range, report = null, activities = DsrActivitiesState(), team = emptyList(), teamCursor = null)
        }
        load()
    }

    fun refresh() {
        val current = mutableState.value
        // "Today" must follow the calendar when the screen stays open past midnight.
        val range = current.preset.range(today()) ?: current.range ?: return
        if (range != current.range) choosePreset(current.preset) else load()
    }

    private fun load() = if (mutableState.value.showsTeamList) loadTeam() else loadReport()

    fun showTeam(team: Boolean) {
        if (team && !canReadTeam) return
        reportSeq++
        activitySeq++
        mutableState.update { it.copy(showTeam = team, opened = null, report = null, activities = DsrActivitiesState()) }
        load()
    }

    fun openPerson(id: String) {
        val person = mutableState.value.team.firstOrNull { it.employeeId == id } ?: return
        mutableState.update { it.copy(opened = person, report = null, activities = DsrActivitiesState()) }
        loadReport()
    }

    /** True when Back was used inside the screen. */
    fun back(): Boolean {
        if (mutableState.value.opened == null) return false
        reportSeq++
        activitySeq++
        mutableState.update { it.copy(opened = null, report = null, activities = DsrActivitiesState()) }
        // The dates may have changed while the person was open.
        if (mutableState.value.team.isEmpty()) loadTeam()
        return true
    }

    // ---- Team ----
    fun loadTeam(more: Boolean = false) {
        val before = mutableState.value
        val range = before.range ?: return
        if (!canReadTeam || (more && (before.isTeamLoadingMore || before.teamCursor == null))) return
        val seq = ++teamSeq
        mutableState.update { it.copy(isTeamLoading = !more, isTeamLoadingMore = more, teamError = null) }
        viewModelScope.launch {
            val answer = calls.attempt(
                fallback = strings().dsr.loadFailed,
                onError = { message, _ ->
                    if (seq == teamSeq) mutableState.update { it.copy(isTeamLoading = false, isTeamLoadingMore = false, teamError = message) }
                },
            ) { api.team(it, range, if (more) before.teamCursor else null) } ?: return@launch
            if (seq != teamSeq) return@launch
            mutableState.update {
                it.copy(
                    isTeamLoading = false,
                    isTeamLoadingMore = false,
                    team = if (more) (it.team + answer.first).distinctBy(DsrPerson::employeeId) else answer.first,
                    teamCursor = answer.second,
                )
            }
        }
    }

    // ---- One person ----
    fun loadReport() {
        val before = mutableState.value
        val range = before.range ?: return
        if (!canRead) return
        val seq = ++reportSeq
        mutableState.update { it.copy(isReportLoading = true, reportError = null) }
        // A one-day report has only one day to list; in a longer range the chosen day stays.
        val day = if (range.isOneDay) range.from.toString() else before.activities.date
        if (day != null) selectDay(day)
        viewModelScope.launch {
            val report = calls.attempt(
                fallback = strings().dsr.loadFailed,
                onError = { message, _ ->
                    if (seq == reportSeq) mutableState.update { it.copy(isReportLoading = false, reportError = message) }
                },
            ) { api.report(it, before.opened?.employeeId ?: employeeId, range) } ?: return@launch
            if (seq == reportSeq) mutableState.update { it.copy(isReportLoading = false, report = report) }
        }
    }

    fun selectDay(date: String) = loadActivities(date, cursor = null)

    fun moreActivities() {
        val current = mutableState.value.activities
        if (!current.isLoading) loadActivities(current.date ?: return, current.nextCursor ?: return)
    }

    fun retryActivities() {
        val current = mutableState.value.activities
        loadActivities(current.date ?: return, current.nextCursor)
    }

    private fun loadActivities(date: String, cursor: String?) {
        val subject = mutableState.value.opened?.employeeId ?: employeeId
        val seq = ++activitySeq
        mutableState.update {
            it.copy(
                activities = if (cursor == null) {
                    DsrActivitiesState(date = date, isLoading = true)
                } else {
                    it.activities.copy(isLoading = true, error = null)
                },
            )
        }
        viewModelScope.launch {
            val answer = calls.attempt(
                fallback = strings().dsr.loadFailed,
                onError = { message, _ ->
                    if (seq == activitySeq) {
                        mutableState.update { it.copy(activities = it.activities.copy(isLoading = false, error = message)) }
                    }
                },
            ) { api.activities(it, subject, date, cursor) } ?: return@launch
            if (seq != activitySeq) return@launch
            mutableState.update {
                it.copy(
                    activities = it.activities.copy(
                        items = it.activities.items + answer.items,
                        nextCursor = answer.nextCursor,
                        isLoading = false,
                    ),
                )
            }
        }
    }
}
