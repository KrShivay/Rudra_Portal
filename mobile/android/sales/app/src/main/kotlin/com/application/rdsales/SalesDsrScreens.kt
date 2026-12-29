package com.application.rdsales

import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import com.application.rdsales.api.generated.FieldDsrActivitiesResponseItemsItem
import dev.rd.kit.ui.components.KitButtonVariant
import dev.rd.kit.ui.components.KitEmptyState
import dev.rd.kit.ui.components.KitErrorState
import dev.rd.kit.ui.components.KitKeyValueList
import dev.rd.kit.ui.components.KitKeyValueRow
import dev.rd.kit.ui.components.KitTextField
import dev.rd.kit.ui.theme.KitTheme
import kotlin.math.roundToLong

/** Everything the daily activity screen can ask for. */
interface SalesDsrActions {
    fun back() {}
    fun refresh() {}
    fun showTeam(team: Boolean) {}
    fun preset(value: DsrPreset) {}
    fun dates(from: String, to: String) {}
    fun applyDates() {}
    fun open(employeeId: String) {}
    fun moreTeam() {}
    fun day(date: String) {}
    fun moreActivities() {}
    fun retryActivities() {}
}

@Composable
fun SalesDsrRoute(vm: SalesDsrViewModel, strings: SalesMessageSet, onBack: () -> Unit) {
    val state by vm.state.collectAsState()
    LaunchedEffect(vm) { vm.start() }
    val actions = object : SalesDsrActions {
        override fun back() { if (!vm.back()) onBack() }
        override fun refresh() = vm.refresh()
        override fun showTeam(team: Boolean) = vm.showTeam(team)
        override fun preset(value: DsrPreset) = vm.choosePreset(value)
        override fun dates(from: String, to: String) = vm.updateDates(from, to)
        override fun applyDates() = vm.applyDates()
        override fun open(employeeId: String) = vm.openPerson(employeeId)
        override fun moreTeam() = vm.loadTeam(more = true)
        override fun day(date: String) = vm.selectDay(date)
        override fun moreActivities() = vm.moreActivities()
        override fun retryActivities() = vm.retryActivities()
    }
    SalesDsrScreen(state, vm.canReadTeam, strings, actions)
}

@Composable
fun SalesDsrScreen(state: SalesDsrUiState, canReadTeam: Boolean, strings: SalesMessageSet, actions: SalesDsrActions) {
    val d = strings.dsr
    OverduePage(
        title = state.opened?.name ?: d.menuTitle,
        backLabel = if (state.opened != null) d.backToTeam else strings.attendance.back,
        tag = "sales-dsr-screen",
        onBack = actions::back,
        actions = {
            IconButton(
                onClick = actions::refresh,
                modifier = Modifier
                    .defaultMinSize(minWidth = 48.dp, minHeight = 48.dp)
                    .testTag("sales-dsr-refresh"),
            ) { Icon(Icons.Filled.Refresh, contentDescription = strings.attendance.refresh) }
        },
    ) {
        if (canReadTeam && state.opened == null) {
            ChipRow {
                Chip(d.myActivity, !state.showTeam, "sales-dsr-mine") { actions.showTeam(false) }
                Chip(d.team, state.showTeam, "sales-dsr-team") { actions.showTeam(true) }
            }
        }
        RangePicker(state, d, actions)
        if (state.showsTeamList) TeamList(state, strings, actions) else Report(state, strings, actions)
    }
}

@Composable
private fun ChipRow(content: @Composable () -> Unit) = Row(
    modifier = Modifier
        .fillMaxWidth()
        .horizontalScroll(rememberScrollState()),
    horizontalArrangement = Arrangement.spacedBy(8.dp),
) { content() }

@Composable
private fun RangePicker(state: SalesDsrUiState, d: SalesDsrStrings, actions: SalesDsrActions) {
    ChipRow {
        listOf(
            DsrPreset.TODAY to d.today,
            DsrPreset.YESTERDAY to d.yesterday,
            DsrPreset.LAST_7_DAYS to d.last7Days,
            DsrPreset.THIS_MONTH to d.thisMonth,
            DsrPreset.CUSTOM to d.custom,
        ).forEach { (preset, label) ->
            Chip(label, state.preset == preset, "sales-dsr-range-${preset.name.lowercase()}") { actions.preset(preset) }
        }
    }
    if (state.preset == DsrPreset.CUSTOM) {
        OverdueCard("sales-dsr-dates") {
            KitTextField(
                value = state.fromInput,
                onValueChange = { actions.dates(it, state.toInput) },
                label = d.fromDate,
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("sales-dsr-from"),
            )
            KitTextField(
                value = state.toInput,
                onValueChange = { actions.dates(state.fromInput, it) },
                label = d.toDate,
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("sales-dsr-to"),
            )
            state.rangeError?.let { Caption(it, KitTheme.colors.error, "sales-dsr-range-error") }
            ActionButton(d.showReport, "sales-dsr-show", variant = KitButtonVariant.Primary, onClick = actions::applyDates)
        }
    }
    state.range?.let { range ->
        val from = SalesDateTime.formatDisplayDate(range.from.toString()).orEmpty()
        val to = SalesDateTime.formatDisplayDate(range.to.toString()).orEmpty()
        Caption(if (range.isOneDay) from else "$from – $to", tag = "sales-dsr-range-label")
    }
}

@Composable
private fun TeamList(state: SalesDsrUiState, strings: SalesMessageSet, actions: SalesDsrActions) {
    val d = strings.dsr
    when {
        state.isTeamLoading -> Loading("sales-dsr-team-loading")
        state.teamError != null && state.team.isEmpty() -> KitErrorState(
            title = d.loadFailed,
            message = state.teamError,
            retryLabel = strings.retryButton,
            onRetry = actions::refresh,
            modifier = Modifier.testTag("sales-dsr-team-error"),
        )
        state.team.isEmpty() -> KitEmptyState(
            title = d.teamEmptyTitle,
            description = d.teamEmptyMessage,
            modifier = Modifier.testTag("sales-dsr-team-empty"),
        )
        else -> {
            state.teamError?.let { Caption(it, KitTheme.colors.error, "sales-dsr-team-list-error") }
            state.team.forEach { person ->
                OverdueCard("sales-dsr-person-${person.employeeId}", { actions.open(person.employeeId) }) {
                    Text(person.name, style = KitTheme.type.sectionTitle, color = KitTheme.colors.textPrimary)
                    Caption(listOfNotNull(person.employeeCode, d.inactive.takeIf { !person.active }).joinToString(" · "))
                    TotalsSummary(person.totals, state.range?.isOneDay == true, d)
                }
            }
            if (state.teamCursor != null) {
                ActionButton(
                    strings.joiners.loadMore, "sales-dsr-team-more", loading = state.isTeamLoadingMore,
                    enabled = !state.isTeamLoadingMore, onClick = actions::moreTeam,
                )
            }
        }
    }
}

@Composable
private fun TotalsSummary(totals: DsrTotals, oneDay: Boolean, d: SalesDsrStrings) {
    val attendance = when {
        !oneDay -> d.rowPresentDays(totals.daysPresent)
        totals.firstInAt == null -> d.absent
        else -> "${SalesDateTime.formatIstTime(totals.firstInAt)} – ${SalesDateTime.formatIstTime(totals.lastOutAt) ?: d.notRecorded}"
    }
    Text(attendance, style = KitTheme.type.bodyMedium, color = KitTheme.colors.textPrimary)
    Text(
        d.rowSummary(totals.leadsCreated, totals.visits, totals.overdueCalls),
        style = KitTheme.type.body,
        color = KitTheme.colors.textSecondary,
    )
    Text(d.rowOnboarding(totals.kycSubmitted, totals.approved), style = KitTheme.type.body, color = KitTheme.colors.textSecondary)
}

@Composable
private fun Report(state: SalesDsrUiState, strings: SalesMessageSet, actions: SalesDsrActions) {
    val d = strings.dsr
    val report = state.report
    when {
        report == null && state.isReportLoading -> Loading("sales-dsr-loading")
        report == null -> KitErrorState(
            title = d.loadFailed,
            message = state.reportError ?: d.loadFailed,
            retryLabel = strings.retryButton,
            onRetry = actions::refresh,
            modifier = Modifier.testTag("sales-dsr-error"),
        )
        else -> {
            state.reportError?.let { Caption(it, KitTheme.colors.error, "sales-dsr-report-error") }
            val oneDay = report.days.size == 1
            TotalsCards(report.person.totals, oneDay, d)
            if (oneDay) Activities(state.activities, strings, actions) else DayList(report.days, state.activities, strings, actions)
        }
    }
}

@Composable
private fun TotalsCards(totals: DsrTotals, oneDay: Boolean, d: SalesDsrStrings) {
    OverdueCard("sales-dsr-attendance") {
        Heading(d.attendanceHeading)
        KitKeyValueList(
            if (oneDay) {
                listOf(
                    KitKeyValueRow(d.firstIn, SalesDateTime.formatIstTime(totals.firstInAt) ?: d.notRecorded),
                    KitKeyValueRow(d.lastOut, SalesDateTime.formatIstTime(totals.lastOutAt) ?: d.notRecorded),
                )
            } else {
                listOf(KitKeyValueRow(d.daysPresent, totals.daysPresent.toString()))
            },
        )
    }
    OverdueCard("sales-dsr-leads") {
        Heading(d.leadsHeading)
        KitKeyValueList(
            listOf(
                KitKeyValueRow(d.leadsCreated, totals.leadsCreated.toString()),
                KitKeyValueRow(d.movedToOnboarding, totals.leadsMovedToOnboarding.toString()),
                KitKeyValueRow(d.kycSubmitted, totals.kycSubmitted.toString()),
                KitKeyValueRow(d.approved, totals.approved.toString()),
                KitKeyValueRow(d.rejected, totals.rejected.toString()),
            ),
        )
    }
    OverdueCard("sales-dsr-field-work") {
        Heading(d.fieldWorkHeading)
        KitKeyValueList(
            listOf(
                KitKeyValueRow(d.leadVisits, totals.leadVisits.toString()),
                KitKeyValueRow(d.agentVisits, totals.agentVisits.toString()),
                KitKeyValueRow(d.overdueVisits, totals.overdueVisits.toString()),
                KitKeyValueRow(d.overdueCalls, totals.overdueCalls.toString()),
            ),
        )
        if (totals.reportedPaymentCount > 0) {
            KitKeyValueList(
                listOf(
                    KitKeyValueRow(
                        d.reportedPayments,
                        "${totals.reportedPaymentCount} · ${SalesMoney.format(totals.reportedPaymentPaise)}",
                    ),
                ),
            )
            Caption(d.reportedPaymentNote)
        }
    }
}

@Composable
private fun DayList(
    days: List<Pair<String, DsrTotals>>,
    activities: DsrActivitiesState,
    strings: SalesMessageSet,
    actions: SalesDsrActions,
) {
    val d = strings.dsr
    Heading(d.byDayHeading)
    Caption(d.byDayNote)
    days.asReversed().forEach { (date, totals) ->
        val isChosen = date == activities.date
        OverdueCard("sales-dsr-day-$date", { actions.day(date) }) {
            Text(
                SalesDateTime.formatDisplayDate(date) ?: date,
                style = KitTheme.type.sectionTitle,
                color = if (isChosen) KitTheme.colors.primary else KitTheme.colors.textPrimary,
                modifier = Modifier.semantics { selected = isChosen },
            )
            TotalsSummary(totals, oneDay = true, d)
        }
        // Right under the chosen day, so the answer appears where the user tapped.
        if (isChosen) Activities(activities, strings, actions)
    }
}

@Composable
private fun Activities(state: DsrActivitiesState, strings: SalesMessageSet, actions: SalesDsrActions) {
    val d = strings.dsr
    if (state.date == null) return
    Heading(d.activitiesHeading(SalesDateTime.formatDisplayDate(state.date) ?: state.date))
    state.items.forEach { ActivityCard(it, d) }
    when {
        state.isLoading && state.items.isEmpty() -> Loading("sales-dsr-activities-loading")
        state.error != null -> {
            Caption(state.error, KitTheme.colors.error, "sales-dsr-activities-error")
            ActionButton(strings.retryButton, "sales-dsr-activities-retry", onClick = actions::retryActivities)
        }
        state.items.isEmpty() -> Caption(d.noActivities, tag = "sales-dsr-no-activities")
        state.nextCursor != null -> ActionButton(
            strings.joiners.loadMore, "sales-dsr-activities-more", loading = state.isLoading,
            enabled = !state.isLoading, onClick = actions::moreActivities,
        )
    }
}

@Composable
private fun ActivityCard(item: FieldDsrActivitiesResponseItemsItem, d: SalesDsrStrings) {
    OverdueCard("sales-dsr-activity") {
        Text(
            listOfNotNull(SalesDateTime.formatIstTime(item.time), item.label).joinToString(" · "),
            style = KitTheme.type.bodyMedium,
            color = KitTheme.colors.textPrimary,
        )
        val subject = if (item.subjectHidden) d.subjectHidden else item.subjectName
        subject?.let { Text(it, style = KitTheme.type.body, color = KitTheme.colors.textSecondary) }
        val facts = listOfNotNull(item.outcomeLabel, item.distanceM?.let { d.distance(it.roundToLong()) })
        if (facts.isNotEmpty()) Caption(facts.joinToString(" · "))
    }
}
