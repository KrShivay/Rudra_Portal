package com.application.rdsales

import android.content.Intent
import android.graphics.BitmapFactory
import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.compose.foundation.Image
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Call
import androidx.compose.material.icons.filled.Place
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.application.rdsales.api.generated.FieldOverdueDetailResponse
import com.application.rdsales.api.generated.FieldOverdueHistoryResponseItemsItem
import com.application.rdsales.api.generated.FieldOverdueHistoryResponseItemsItemInteractionType
import dev.rd.kit.camera.CameraLens
import dev.rd.kit.camera.CaptureContract
import dev.rd.kit.camera.CaptureMode
import dev.rd.kit.camera.CaptureRequest
import dev.rd.kit.camera.CaptureResult
import dev.rd.kit.ui.components.KitAlertBanner
import dev.rd.kit.ui.components.KitAlertSeverity
import dev.rd.kit.ui.components.KitButton
import dev.rd.kit.ui.components.KitButtonVariant
import dev.rd.kit.ui.components.KitCard
import dev.rd.kit.ui.components.KitEmptyState
import dev.rd.kit.ui.components.KitErrorState
import dev.rd.kit.ui.components.KitKeyValueList
import dev.rd.kit.ui.components.KitKeyValueRow
import dev.rd.kit.ui.components.KitModalDialog
import dev.rd.kit.ui.components.KitTextField
import dev.rd.kit.ui.components.KitTopAppBar
import dev.rd.kit.ui.theme.KitTheme

/** Everything the three overdue screens can ask for. */
interface SalesOverdueActions {
    fun back() {}
    fun refresh() {}
    fun loadMore() {}
    fun open(id: String) {}
    fun search(value: String) {}
    fun runSearch() {}
    fun clearSearch() {}
    fun filters(value: OverdueFilters) {}
    fun applyFilters() {}
    fun clearFilters() {}
    fun dial(mobile: String) {}
    fun whatsApp(mobile: String) {}
    fun map(query: String) {}
    fun record(call: Boolean) {}
    fun retryHistory() {}
    fun moreHistory() {}
    fun photo(recordId: String, kind: String) {}
    fun retryQueued(localId: String) {}
    fun removeQueued(localId: String) {}
    fun dismissBanner() {}
    fun takePhoto(proof: Boolean) {}
    fun retryLocation() {}
    fun retryOptions() {}
    fun edit(change: (VisitFormDraft) -> VisitFormDraft) {}
    fun submit() {}
    fun confirmDiscard() {}
    fun dismissDiscard() {}
}

@Composable
fun SalesOverdueRoute(
    vm: SalesOverdueViewModel,
    strings: SalesMessageSet,
    language: String,
    onBack: () -> Unit,
) {
    val state by vm.state.collectAsState()
    val context = LocalContext.current
    val shopCamera = rememberLauncherForActivityResult(CaptureContract()) { result ->
        (result as? CaptureResult.Success)?.files?.firstOrNull()?.let { vm.onPhotoCaptured(it.path, it.mimeType, proof = false) }
    }
    val proofCamera = rememberLauncherForActivityResult(CaptureContract()) { result ->
        (result as? CaptureResult.Success)?.files?.firstOrNull()?.let { vm.onPhotoCaptured(it.path, it.mimeType, proof = true) }
    }
    LaunchedEffect(vm) { vm.start() }

    fun view(action: String, uri: String) {
        runCatching { context.startActivity(Intent(action, Uri.parse(uri))) }
    }
    val actions = object : SalesOverdueActions {
        override fun back() = when (state.mode) {
            SalesOverdueScreenMode.LIST -> onBack()
            SalesOverdueScreenMode.DETAIL -> vm.backFromDetail()
            SalesOverdueScreenMode.RECORD -> vm.requestBackFromForm()
        }
        override fun refresh() = if (state.mode == SalesOverdueScreenMode.LIST) vm.loadList() else state.activeId?.let(vm::openDetail) ?: Unit
        override fun loadMore() = vm.loadList(more = true)
        override fun open(id: String) = vm.openDetail(id)
        override fun search(value: String) = vm.updateSearch(value)
        override fun runSearch() = vm.runSearch()
        override fun clearSearch() = vm.clearSearch()
        override fun filters(value: OverdueFilters) = vm.updateFilters(value)
        override fun applyFilters() = vm.applyFilters()
        override fun clearFilters() = vm.clearFilters()
        // ACTION_DIAL only fills the dialler: the app needs no call permission.
        override fun dial(mobile: String) = view(Intent.ACTION_DIAL, "tel:$mobile")
        override fun whatsApp(mobile: String) = view(Intent.ACTION_VIEW, "https://wa.me/91$mobile")
        override fun map(query: String) = view(Intent.ACTION_VIEW, "https://www.google.com/maps/search/?api=1&query=${Uri.encode(query)}")
        override fun record(call: Boolean) = vm.openRecord(call)
        override fun retryHistory() = vm.loadHistory()
        override fun moreHistory() = vm.loadHistory(more = true)
        override fun photo(recordId: String, kind: String) = vm.loadPhoto(recordId, kind)
        override fun retryQueued(localId: String) = vm.retryQueued(localId)
        override fun removeQueued(localId: String) = vm.removeQueued(localId)
        override fun dismissBanner() = vm.dismissBanner()
        override fun takePhoto(proof: Boolean) {
            // A receipt often arrives on the phone, so only the proof may come from the gallery.
            val request = CaptureRequest(mode = CaptureMode.PHOTO, lens = CameraLens.BACK, allowGallery = proof)
            (if (proof) proofCamera else shopCamera).launch(request)
        }
        override fun retryLocation() = vm.refreshLocation()
        override fun retryOptions() = vm.loadOptions()
        override fun edit(change: (VisitFormDraft) -> VisitFormDraft) = vm.updateDraft(change)
        override fun submit() = vm.submit()
        override fun confirmDiscard() = vm.confirmDiscard()
        override fun dismissDiscard() = vm.dismissDiscard()
    }
    val records = remember(language, strings) { overdueRecordStrings(language, strings.visits) }
    when (state.mode) {
        SalesOverdueScreenMode.LIST -> SalesOverdueListScreen(state, vm.canReadTeam, strings, records, actions)
        SalesOverdueScreenMode.DETAIL -> SalesOverdueDetailScreen(state, vm.canRecord(state), strings, records, actions)
        SalesOverdueScreenMode.RECORD -> state.form?.let { SalesOverdueRecordScreen(it, strings, records, actions) }
    }
}

@Composable
internal fun OverduePage(
    title: String,
    backLabel: String,
    tag: String,
    onBack: () -> Unit,
    canGoBack: Boolean = true,
    actions: @Composable RowScope.() -> Unit = {},
    content: @Composable ColumnScope.() -> Unit,
) {
    // While saving, Back is swallowed so the record is not left half sent.
    BackHandler { if (canGoBack) onBack() }
    Scaffold(
        modifier = Modifier
            .fillMaxSize()
            .safeDrawingPadding()
            .testTag(tag),
        containerColor = KitTheme.colors.background,
        topBar = {
            KitTopAppBar(
                title = title,
                onBack = if (canGoBack) onBack else null,
                backContentDescription = backLabel,
                actions = actions,
            )
        },
    ) { inner ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(inner)
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
            content = content,
        )
    }
}

@Composable
internal fun OverdueCard(tag: String, onClick: (() -> Unit)? = null, content: @Composable ColumnScope.() -> Unit) {
    val body: @Composable () -> Unit = {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
            content = content,
        )
    }
    val modifier = Modifier
        .fillMaxWidth()
        .testTag(tag)
    if (onClick != null) KitCard(modifier = modifier, onClick = onClick) { body() } else KitCard(modifier = modifier) { body() }
}

@Composable
internal fun Heading(text: String) = Text(
    text = text,
    style = KitTheme.type.sectionTitle,
    color = KitTheme.colors.textPrimary,
    modifier = Modifier.semantics { heading() },
)

@Composable
internal fun Caption(text: String, color: Color = KitTheme.colors.textSecondary, tag: String? = null) = Text(
    text = text,
    style = KitTheme.type.caption,
    color = color,
    modifier = if (tag != null) Modifier.testTag(tag) else Modifier,
)

@Composable
private fun FieldError(errors: Map<String, String>, field: String) {
    errors[field]?.let { Caption(it, KitTheme.colors.error, "sales-overdue-err-$field") }
}

@Composable
internal fun ActionButton(
    label: String,
    tag: String,
    modifier: Modifier = Modifier.fillMaxWidth(),
    variant: KitButtonVariant = KitButtonVariant.Secondary,
    enabled: Boolean = true,
    loading: Boolean = false,
    icon: androidx.compose.ui.graphics.vector.ImageVector? = null,
    onClick: () -> Unit,
) = KitButton(
    label = label,
    onClick = onClick,
    variant = variant,
    enabled = enabled,
    loading = loading,
    leadingIcon = icon,
    modifier = modifier
        .defaultMinSize(minHeight = 48.dp)
        .testTag(tag),
)

@Composable
internal fun Chip(label: String, selected: Boolean, tag: String, onClick: () -> Unit) = FilterChip(
    selected = selected,
    onClick = onClick,
    label = { Text(label) },
    modifier = Modifier
        .defaultMinSize(minHeight = 48.dp)
        .testTag(tag),
)

@Composable
internal fun Loading(tag: String) = Box(
    modifier = Modifier
        .fillMaxWidth()
        .padding(vertical = 32.dp)
        .testTag(tag),
    contentAlignment = Alignment.Center,
) { CircularProgressIndicator() }

@Composable
private fun Banner(state: SalesOverdueUiState, strings: SalesMessageSet, actions: SalesOverdueActions) {
    val message = state.bannerMessage ?: return
    KitAlertBanner(
        severity = if (state.bannerIsError) KitAlertSeverity.Error else KitAlertSeverity.Success,
        message = message,
        actionLabel = strings.okButton,
        onAction = actions::dismissBanner,
        modifier = Modifier
            .fillMaxWidth()
            .testTag("sales-overdue-banner"),
    )
}

private val numberKeys = KeyboardOptions(keyboardType = KeyboardType.Number)

@Composable
fun SalesOverdueListScreen(
    state: SalesOverdueUiState,
    canReadTeam: Boolean,
    strings: SalesMessageSet,
    records: SalesVisitsStrings,
    actions: SalesOverdueActions,
) {
    val o = strings.overdue
    val j = strings.joiners
    val filters = state.filters
    OverduePage(
        title = o.menuTitle,
        backLabel = strings.attendance.back,
        tag = "sales-overdue-screen",
        onBack = actions::back,
        actions = {
            IconButton(
                onClick = actions::refresh,
                modifier = Modifier
                    .defaultMinSize(minWidth = 48.dp, minHeight = 48.dp)
                    .testTag("sales-overdue-refresh"),
            ) { Icon(Icons.Filled.Refresh, contentDescription = strings.attendance.refresh) }
        },
    ) {
        QueuedVisitsSection(state.queued, records, actions::retryQueued, actions::removeQueued)

        OverdueCard("sales-overdue-search-form") {
            Heading(o.searchHeading)
            KitTextField(
                value = state.searchInput,
                onValueChange = actions::search,
                label = j.searchLabel,
                placeholder = o.searchHint,
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("sales-overdue-search-input"),
            )
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                ActionButton(
                    j.searchButton, "sales-overdue-search-submit", Modifier.weight(1f), KitButtonVariant.Primary,
                    enabled = state.searchInput.isNotBlank(), onClick = actions::runSearch,
                )
                if (state.appliedSearch.isNotBlank()) {
                    ActionButton(j.clearSearch, "sales-overdue-search-clear", Modifier.weight(1f), KitButtonVariant.Outline, onClick = actions::clearSearch)
                }
            }
        }

        OverdueCard("sales-overdue-filters") {
            Heading(o.filtersHeading)
            if (canReadTeam && state.teamMembers.isNotEmpty()) {
                Caption(j.ownerLabel)
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Chip(j.allOwners, filters.ownerId.isBlank(), "sales-overdue-owner-all") { actions.filters(filters.copy(ownerId = "")) }
                    state.teamMembers.forEach { member ->
                        Chip(
                            "${member.name} (${member.employeeCode})",
                            filters.ownerId == member.employeeId,
                            "sales-overdue-owner-${member.employeeId}",
                        ) { actions.filters(filters.copy(ownerId = member.employeeId)) }
                    }
                }
            }
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                KitTextField(
                    value = filters.minDpd,
                    onValueChange = { actions.filters(filters.copy(minDpd = it)) },
                    label = o.minDpd,
                    keyboardOptions = numberKeys,
                    modifier = Modifier
                        .weight(1f)
                        .testTag("sales-overdue-min-dpd"),
                )
                KitTextField(
                    value = filters.maxDpd,
                    onValueChange = { actions.filters(filters.copy(maxDpd = it)) },
                    label = o.maxDpd,
                    keyboardOptions = numberKeys,
                    modifier = Modifier
                        .weight(1f)
                        .testTag("sales-overdue-max-dpd"),
                )
            }
            KitTextField(
                value = filters.disbursalMonth,
                onValueChange = { actions.filters(filters.copy(disbursalMonth = it)) },
                label = o.disbursalMonth,
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("sales-overdue-month"),
            )
            KitTextField(
                value = filters.notContactedSince,
                onValueChange = { actions.filters(filters.copy(notContactedSince = it)) },
                label = o.notContactedSince,
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("sales-overdue-since"),
            )
            state.filterError?.let { Caption(it, KitTheme.colors.error, "sales-overdue-filter-error") }
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                ActionButton(j.applyFilters, "sales-overdue-apply", Modifier.weight(1f), onClick = actions::applyFilters)
                ActionButton(j.clearFilters, "sales-overdue-clear", Modifier.weight(1f), KitButtonVariant.Outline, onClick = actions::clearFilters)
            }
        }

        when {
            state.isListLoading -> Loading("sales-overdue-loading")
            state.listError != null && state.items.isEmpty() -> KitErrorState(
                title = o.loadFailed,
                message = state.listError,
                retryLabel = strings.retryButton,
                onRetry = actions::refresh,
                modifier = Modifier.testTag("sales-overdue-error"),
            )
            state.items.isEmpty() -> KitEmptyState(
                title = o.emptyTitle,
                description = o.emptyMessage,
                modifier = Modifier.testTag("sales-overdue-empty"),
            )
            else -> {
                // Rows from before stay visible when a refresh or the next page fails.
                state.listError?.let { Caption(it, KitTheme.colors.error, "sales-overdue-list-error") }
                state.items.forEach { row -> OverdueRowCard(row, o, j.ownerLabel) { actions.open(row.id) } }
                if (state.nextCursor != null) {
                    ActionButton(
                        j.loadMore, "sales-overdue-load-more", loading = state.isLoadingMore,
                        enabled = !state.isLoadingMore, onClick = actions::loadMore,
                    )
                }
            }
        }
    }
}

@Composable
private fun OverdueRowCard(row: OverdueRow, o: SalesOverdueStrings, ownerLabel: String, onClick: () -> Unit) {
    val colors = KitTheme.colors
    OverdueCard("sales-overdue-row-${row.id}", onClick) {
        Text(row.customerName, style = KitTheme.type.sectionTitle, color = colors.textPrimary)
        Text(
            text = listOfNotNull(row.shopName, row.customerMobileMasked).joinToString(" · "),
            style = KitTheme.type.body,
            color = colors.textSecondary,
        )
        Text(
            text = "${SalesMoney.format(row.overdueAmountPaise)} · ${o.daysOverdue(row.dpd)}",
            style = KitTheme.type.bodyMedium,
            color = colors.error,
        )
        Caption(
            listOfNotNull(
                "${o.loanId}: ${row.loanId}",
                row.ediPaise?.let { "${o.dailyInstalment}: ${SalesMoney.format(it)}" },
                "$ownerLabel: ${row.ownerName}",
            ).joinToString(" · "),
        )
    }
}

@Composable
fun SalesOverdueDetailScreen(
    state: SalesOverdueUiState,
    canRecord: Boolean,
    strings: SalesMessageSet,
    records: SalesVisitsStrings,
    actions: SalesOverdueActions,
) {
    val o = strings.overdue
    val detail = state.detail
    OverduePage(
        title = detail?.customerName ?: state.row?.customerName ?: o.menuTitle,
        backLabel = o.backToList,
        tag = "sales-overdue-detail-screen",
        onBack = actions::back,
    ) {
        Banner(state, strings, actions)
        when {
            state.isDetailLoading -> Loading("sales-overdue-detail-loading")
            detail == null -> {
                KitErrorState(
                    title = o.loadFailed,
                    message = state.detailError ?: o.loadFailed,
                    retryLabel = strings.retryButton,
                    onRetry = actions::refresh,
                    modifier = Modifier.testTag("sales-overdue-detail-error"),
                )
                if (canRecord) RecordButtons(o, actions)
            }
            else -> OverdueLoanCards(detail, canRecord, strings, actions)
        }
        QueuedVisitsSection(
            state.queued.filter { it.draft.subjectId == state.activeId }, records, actions::retryQueued, actions::removeQueued,
        )
        if (detail != null) OverdueHistory(state.history, strings, records, actions)
    }
}

@Composable
private fun RecordButtons(o: SalesOverdueStrings, actions: SalesOverdueActions) =
    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        ActionButton(o.recordCall, "sales-overdue-record-call", Modifier.weight(1f), KitButtonVariant.Primary) { actions.record(call = true) }
        ActionButton(o.recordVisit, "sales-overdue-record-visit", Modifier.weight(1f), KitButtonVariant.Primary) { actions.record(call = false) }
    }

@Composable
private fun OverdueLoanCards(
    detail: FieldOverdueDetailResponse,
    canRecord: Boolean,
    strings: SalesMessageSet,
    actions: SalesOverdueActions,
) {
    val o = strings.overdue
    val l = strings.leads
    if (!canRecord) {
        KitAlertBanner(
            severity = KitAlertSeverity.Warning,
            message = if (detail.listed) o.readOnlyBanner else o.delistedBanner,
            modifier = Modifier
                .fillMaxWidth()
                .testTag("sales-overdue-read-only"),
        )
    }
    OverdueCard("sales-overdue-summary") {
        Caption(o.overdueAmount)
        Text(
            text = SalesMoney.format(detail.overdueAmountPaise),
            style = KitTheme.type.pageTitle,
            color = KitTheme.colors.textPrimary,
            modifier = Modifier.semantics { heading() },
        )
        Text(o.daysOverdue(detail.dpd), style = KitTheme.type.bodyMedium, color = KitTheme.colors.error)
        Caption(o.asOf(SalesDateTime.formatDisplayDate(detail.asOfDate) ?: detail.asOfDate))
        detail.customerMobile?.let { mobile ->
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                ActionButton(l.actionCall, "sales-overdue-dial", Modifier.weight(1f), icon = Icons.Filled.Call) { actions.dial(mobile) }
                ActionButton(strings.joiners.actionWhatsApp, "sales-overdue-whatsapp", Modifier.weight(1f)) { actions.whatsApp(mobile) }
            }
        }
        val latitude = detail.latitude
        val longitude = detail.longitude
        val place = if (latitude != null && longitude != null) "$latitude,$longitude" else "${detail.shopAddress}, ${detail.pincode}"
        ActionButton(strings.joiners.actionOpenMap, "sales-overdue-map", variant = KitButtonVariant.Outline, icon = Icons.Filled.Place) { actions.map(place) }
        if (canRecord) RecordButtons(o, actions)
    }
    val rows = buildList {
        add(KitKeyValueRow(o.loanId, detail.loanId))
        detail.shopName?.let { add(KitKeyValueRow(l.fieldShopName, it)) }
        add(KitKeyValueRow(l.detailMobileLabel, detail.customerMobile ?: detail.customerMobileMasked))
        detail.alternateMobile?.let { add(KitKeyValueRow(l.detailAltMobileLabel, it)) }
        add(KitKeyValueRow(l.detailAddressLabel, "${detail.shopAddress} - ${detail.pincode}"))
        detail.ediPaise?.let { add(KitKeyValueRow(o.dailyInstalment, SalesMoney.format(it))) }
        detail.loanAmountPaise?.let { add(KitKeyValueRow(o.loanAmount, SalesMoney.format(it))) }
        SalesDateTime.formatDisplayDate(detail.disbursalDate)?.let { add(KitKeyValueRow(o.disbursedOn, it)) }
        SalesDateTime.formatDisplayDate(detail.lastPaymentDate)?.let { add(KitKeyValueRow(o.lastPayment, it)) }
        detail.lender?.let { add(KitKeyValueRow(o.lender, it)) }
        detail.agentCode?.let { add(KitKeyValueRow(strings.joiners.codeLabel, it)) }
        add(KitKeyValueRow(l.detailOwnerLabel, "${detail.ownerName} (${detail.ownerEmployeeCode})"))
    }
    KitCard(modifier = Modifier.fillMaxWidth()) { KitKeyValueList(rows = rows, modifier = Modifier.padding(16.dp)) }
}

@Composable
private fun OverdueHistory(
    history: OverdueHistoryState,
    strings: SalesMessageSet,
    records: SalesVisitsStrings,
    actions: SalesOverdueActions,
) {
    val o = strings.overdue
    Heading(records.historyHeading)
    when {
        history.isLoading && history.items.isEmpty() -> Loading("sales-overdue-history-loading")
        history.error != null && history.items.isEmpty() -> KitErrorState(
            title = records.historyLoadFailed,
            message = history.error,
            retryLabel = strings.retryButton,
            onRetry = actions::retryHistory,
            modifier = Modifier.testTag("sales-overdue-history-error"),
        )
        history.items.isEmpty() -> KitEmptyState(
            title = records.noVisits,
            description = records.noVisitsHint,
            modifier = Modifier.testTag("sales-overdue-history-empty"),
        )
        else -> {
            history.items.forEach { OverdueRecordCard(it, history, strings, records, actions) }
            history.error?.let { Caption(it, KitTheme.colors.error) }
            if (history.nextCursor != null) {
                ActionButton(
                    records.loadMore, "sales-overdue-history-more", loading = history.isLoading,
                    enabled = !history.isLoading, onClick = actions::moreHistory,
                )
            }
        }
    }
    if (history.figures.isNotEmpty()) {
        Heading(o.figuresHeading)
        OverdueCard("sales-overdue-figures") {
            history.figures.forEach { figure ->
                val date = SalesDateTime.formatDisplayDate(figure.asOfDate) ?: figure.asOfDate
                val value = if (figure.listed) {
                    "${SalesMoney.format(figure.overdueAmountPaise)} · ${o.daysOverdue(figure.dpd)}"
                } else {
                    o.figureRemoved
                }
                Text("$date: $value", style = KitTheme.type.body, color = KitTheme.colors.textPrimary)
            }
        }
    }
}

@Composable
private fun OverdueRecordCard(
    record: FieldOverdueHistoryResponseItemsItem,
    history: OverdueHistoryState,
    strings: SalesMessageSet,
    records: SalesVisitsStrings,
    actions: SalesOverdueActions,
) {
    val o = strings.overdue
    val colors = KitTheme.colors
    val isVisit = record.interactionType == FieldOverdueHistoryResponseItemsItemInteractionType.VISIT
    OverdueCard("sales-overdue-record-${record.id}") {
        Heading("${if (isVisit) o.typeVisit else o.typeCall} · ${record.outcomeLabel}")
        Caption(SalesDateTime.formatIstDateTime(record.createdAt) ?: record.createdAt)
        Caption("${records.employeeLabel}: ${record.employeeName} (${record.employeeCode})")
        val amount = record.paymentAmountPaise
        val reason = record.nonPaymentReasonLabel
        if (record.paymentMade == true && amount != null) {
            Text(o.customerSaysPaid(SalesMoney.format(amount)), style = KitTheme.type.body, color = colors.textPrimary)
        } else if (reason != null) {
            Text(o.notPaid(reason), style = KitTheme.type.body, color = colors.textPrimary)
        }
        record.remarks?.takeIf { it.isNotBlank() }?.let {
            Text("${records.remarksLabel}: $it", style = KitTheme.type.body, color = colors.textPrimary)
        }
        SalesDateTime.formatIstDateTime(record.nextVisitAt)?.let { Caption("${records.nextVisitLabel}: $it") }
        val address = listOfNotNull(record.shopAddress, record.pincode).joinToString(" - ")
        if (address.isNotBlank()) Caption("${o.changedAddress}: $address")
        record.alternateMobile?.let { Caption("${o.changedMobile}: $it") }
        if (isVisit) Caption(record.distanceM?.let { records.distanceFromShop(Math.round(it)) } ?: records.unknownDistance)
        if (record.hasShopPhoto) RecordPhoto(record.id, "shop", o.shopPhoto, history, records, actions)
        if (record.hasPaymentProof) RecordPhoto(record.id, "proof", o.proofPhoto, history, records, actions)
    }
}

@Composable
private fun RecordPhoto(
    recordId: String,
    kind: String,
    label: String,
    history: OverdueHistoryState,
    records: SalesVisitsStrings,
    actions: SalesOverdueActions,
) {
    val key = "$recordId/$kind"
    val bytes = history.photos[key]
    val bitmap = remember(bytes) {
        bytes?.let { runCatching { BitmapFactory.decodeByteArray(it, 0, it.size)?.asImageBitmap() }.getOrNull() }
    }
    if (bitmap != null) {
        Image(
            bitmap = bitmap,
            contentDescription = label,
            contentScale = ContentScale.Fit,
            modifier = Modifier
                .fillMaxWidth()
                .height(200.dp)
                .testTag("sales-overdue-image-$kind-$recordId"),
        )
        return
    }
    val loading = key in history.loadingPhotos
    ActionButton(
        "${records.showPhotoButton}: $label", "sales-overdue-photo-$kind-$recordId", loading = loading, enabled = !loading,
    ) { actions.photo(recordId, kind) }
    if (key in history.failedPhotos || bytes != null) Caption(records.photoUnavailable, KitTheme.colors.error)
}

@Composable
fun SalesOverdueRecordScreen(
    form: OverdueFormState,
    strings: SalesMessageSet,
    records: SalesVisitsStrings,
    actions: SalesOverdueActions,
) {
    val o = strings.overdue
    val colors = KitTheme.colors
    val draft = form.draft
    val errors = form.fieldErrors
    val editable = !form.isSaving
    OverduePage(
        title = if (draft.needsShopPhoto) records.recordVisitTitle else o.callTitle,
        backLabel = strings.attendance.back,
        tag = "sales-overdue-form",
        onBack = actions::back,
        canGoBack = editable,
    ) {
        Heading(draft.subjectLabel)

        // Step 1: a visit starts with the shop photo; both kinds need a real location.
        OverdueCard("sales-overdue-evidence") {
            if (draft.needsShopPhoto) {
                Heading(records.stepPhotoTitle)
                Caption(records.stepPhotoSubtitle)
                if (draft.photoMediaKey != null) Caption(records.photoCapturedLabel, colors.success, "sales-overdue-photo-captured")
                FieldError(errors, "shopPhotoFileId")
                ActionButton(
                    if (draft.photoMediaKey != null) records.retakePhotoButton else records.takePhotoButton,
                    "sales-overdue-take-photo", enabled = editable,
                ) { actions.takePhoto(proof = false) }
            } else {
                Caption(o.callHint)
            }
            if (form.isLocating) CircularProgressIndicator(modifier = Modifier.testTag("sales-overdue-locating"))
            if (draft.latitude != null) Caption(records.locationCapturedLabel, colors.success, "sales-overdue-location-ok")
            form.locationNotice?.let { Caption(it, colors.error, "sales-overdue-location-notice") }
            if (form.locationNotice == null) FieldError(errors, "location")
            val waitsForLocation = draft.latitude == null && !form.isLocating && (!draft.needsShopPhoto || draft.photoMediaKey != null)
            if (waitsForLocation) {
                ActionButton(
                    records.retryLocationButton, "sales-overdue-location-retry", variant = KitButtonVariant.Outline,
                    enabled = editable, onClick = actions::retryLocation,
                )
            }
        }

        Heading(records.outcomeLabel)
        val options = form.options
        when {
            form.isOptionsLoading -> CircularProgressIndicator(modifier = Modifier.testTag("sales-overdue-options-loading"))
            options == null -> KitAlertBanner(
                severity = KitAlertSeverity.Warning,
                message = form.optionsError ?: records.outcomesLoadFailed,
                actionLabel = strings.retryButton,
                onAction = actions::retryOptions,
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("sales-overdue-options-error"),
            )
            else -> options.outcomes.forEach { option ->
                Chip(option.label, draft.outcome == option.value, "sales-overdue-outcome-${option.value}") {
                    actions.edit { it.copy(outcome = option.value, outcomeLabel = option.label) }
                }
            }
        }
        FieldError(errors, "outcome")

        OverdueCard("sales-overdue-payment") {
            Heading(o.paymentHeading)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Chip(o.paymentYes, draft.paymentMade == true, "sales-overdue-paid-yes") { actions.edit { it.copy(paymentMade = true) } }
                Chip(o.paymentNo, draft.paymentMade == false, "sales-overdue-paid-no") { actions.edit { it.copy(paymentMade = false) } }
            }
            FieldError(errors, "paymentMade")
            if (draft.paymentMade == true) {
                Caption(o.paymentNote)
                KitTextField(
                    value = draft.paymentAmount,
                    onValueChange = { value -> actions.edit { it.copy(paymentAmount = value.take(12)) } },
                    label = o.amountLabel,
                    enabled = editable,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("sales-overdue-amount"),
                )
                FieldError(errors, "paymentAmountPaise")
                if (draft.proofMediaKey != null) Caption(o.proofCaptured, colors.success, "sales-overdue-proof-captured")
                ActionButton(
                    if (draft.proofMediaKey != null) o.retakeProof else o.takeProof, "sales-overdue-take-proof", enabled = editable,
                ) { actions.takePhoto(proof = true) }
                FieldError(errors, "paymentProofFileId")
            }
            if (draft.paymentMade == false && options != null) {
                Caption(o.reasonLabel)
                options.nonPaymentReasons.forEach { reason ->
                    Chip(reason.label, draft.nonPaymentReason == reason.value, "sales-overdue-reason-${reason.value}") {
                        actions.edit { it.copy(nonPaymentReason = reason.value) }
                    }
                }
                FieldError(errors, "nonPaymentReason")
            }
        }

        FormField(
            draft.remarks, if (draft.paymentMade == false) o.remarksNeededLabel else records.remarksInputLabel,
            "remarks", errors, editable, limit = 500,
        ) { value -> actions.edit { it.copy(remarks = value) } }
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            KitTextField(
                value = draft.nextVisitDate,
                onValueChange = { value -> actions.edit { it.copy(nextVisitDate = value) } },
                label = records.nextVisitDateLabel,
                enabled = editable,
                modifier = Modifier
                    .weight(1f)
                    .testTag("sales-overdue-next-date"),
            )
            KitTextField(
                value = draft.nextVisitTime,
                onValueChange = { value -> actions.edit { it.copy(nextVisitTime = value) } },
                label = records.nextVisitTimeLabel,
                enabled = editable,
                modifier = Modifier
                    .weight(1f)
                    .testTag("sales-overdue-next-time"),
            )
        }
        FieldError(errors, "nextVisitAt")

        if (draft.needsShopPhoto) {
            OverdueCard("sales-overdue-changes") {
                Heading(o.changesHeading)
                FormField(draft.shopAddress, o.addressLabel, "shopAddress", errors, editable, limit = 500) { value ->
                    actions.edit { it.copy(shopAddress = value) }
                }
                FormField(draft.pincode, o.pincodeLabel, "pincode", errors, editable, limit = 6, keys = numberKeys) { value ->
                    actions.edit { it.copy(pincode = value) }
                }
                FormField(draft.alternateMobile, o.alternateMobileLabel, "alternateMobile", errors, editable, limit = 10, keys = numberKeys) { value ->
                    actions.edit { it.copy(alternateMobile = value) }
                }
            }
        }
        ActionButton(
            if (form.isSaving) records.savingVisit else records.submitVisitButton, "sales-overdue-submit",
            variant = KitButtonVariant.Primary, loading = form.isSaving, enabled = editable && !form.isLocating, onClick = actions::submit,
        )
    }
    if (form.showDiscardDialog) {
        KitModalDialog(
            title = records.discardTitle,
            onDismissRequest = actions::dismissDiscard,
            confirmLabel = records.discardConfirm,
            onConfirm = actions::confirmDiscard,
            dismissLabel = records.discardCancel,
            onDismiss = actions::dismissDiscard,
            dismissible = true,
            modifier = Modifier.testTag("sales-overdue-discard"),
        ) { Text(records.discardMessage, style = KitTheme.type.body, color = colors.textPrimary) }
    }
}

@Composable
private fun FormField(
    value: String,
    label: String,
    name: String,
    errors: Map<String, String>,
    enabled: Boolean,
    limit: Int,
    keys: KeyboardOptions = KeyboardOptions.Default,
    onChange: (String) -> Unit,
) {
    KitTextField(
        value = value,
        onValueChange = { onChange(it.take(limit)) },
        label = label,
        enabled = enabled,
        keyboardOptions = keys,
        modifier = Modifier
            .fillMaxWidth()
            .testTag("sales-overdue-$name"),
    )
    FieldError(errors, name)
}
