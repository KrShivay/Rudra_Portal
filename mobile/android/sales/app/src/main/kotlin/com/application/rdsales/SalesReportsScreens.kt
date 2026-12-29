package com.application.rdsales

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material3.Checkbox
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.application.rdsales.api.generated.FieldReportsDetailResponse
import com.application.rdsales.api.generated.FieldReportsDetailResponseDate
import com.application.rdsales.api.generated.FieldReportsDetailResponseDateMode
import com.application.rdsales.api.generated.FieldReportsDetailResponseFiltersItem
import com.application.rdsales.api.generated.FieldReportsDetailResponseFiltersItemKind
import com.application.rdsales.api.generated.FieldReportsDetailResponseFiltersItemValueType
import com.application.rdsales.api.generated.FieldReportsDetailResponseLevelsItem
import com.application.rdsales.api.generated.FieldReportsExportListResponseItemsItem
import com.application.rdsales.api.generated.FieldReportsExportListResponseItemsItemFailure
import com.application.rdsales.api.generated.FieldReportsExportListResponseItemsItemStatus
import com.application.rdsales.api.generated.FieldReportsRunResponseItemsItem
import dev.rd.kit.ui.components.KitAlertBanner
import dev.rd.kit.ui.components.KitAlertSeverity
import dev.rd.kit.ui.components.KitButtonVariant
import dev.rd.kit.ui.components.KitEmptyState
import dev.rd.kit.ui.components.KitErrorState
import dev.rd.kit.ui.components.KitKeyValueList
import dev.rd.kit.ui.components.KitKeyValueRow
import dev.rd.kit.ui.components.KitStatus
import dev.rd.kit.ui.components.KitStatusPill
import dev.rd.kit.ui.components.KitTextField
import dev.rd.kit.ui.theme.KitTheme
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

interface SalesReportsActions {
    fun back() {}
    fun refreshList() {}
    fun dismissBanner() {}
    fun openReport(id: String) {}
    fun retryDefinition() {}
    fun dismissNotice() {}
    fun toggleSelect(filterKey: String, option: ReportOption) {}
    fun textFilter(filterKey: String, text: String) {}
    fun numberFilter(filterKey: String, min: String, max: String) {}
    fun dateRange(from: String, to: String) {}
    fun dateMonth(month: String) {}
    fun lookupSearch(filterKey: String, query: String) {}
    fun runReport() {}
    fun retryRun() {}
    fun loadMore() {}
    fun openRow(index: Int) {}
    fun downloadReport() {}
    fun prepareExport() {}
    fun refreshExports() {}
    fun downloadExport(exportId: String) {}
    fun openSavedFile(uri: String) {}
    fun dismissSaveNotice() {}
}

@Composable
fun SalesReportsRoute(
    vm: SalesReportsViewModel,
    strings: SalesMessageSet,
    onBack: () -> Unit,
) {
    val state by vm.state.collectAsState()
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current

    LaunchedEffect(vm) { vm.start() }

    DisposableEffect(lifecycleOwner, vm) {
        val observer = LifecycleEventObserver { _, event ->
            when (event) {
                Lifecycle.Event.ON_START -> vm.setScreenStarted(true)
                Lifecycle.Event.ON_STOP -> vm.setScreenStarted(false)
                else -> Unit
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        if (lifecycleOwner.lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED)) {
            vm.setScreenStarted(true)
        }
        onDispose {
            lifecycleOwner.lifecycle.removeObserver(observer)
            vm.setScreenStarted(false)
        }
    }

    SaveCsvEffect(pendingSave = state.pendingSave, onResult = vm::onSaveResult)

    val actions = object : SalesReportsActions {
        override fun back() { if (!vm.back()) onBack() }
        override fun refreshList() = vm.loadList()
        override fun dismissBanner() = vm.dismissBanner()
        override fun openReport(id: String) = vm.openReport(id)
        override fun retryDefinition() = vm.retryDefinition()
        override fun dismissNotice() = vm.dismissNotice()
        override fun toggleSelect(filterKey: String, option: ReportOption) = vm.toggleSelectOption(filterKey, option)
        override fun textFilter(filterKey: String, text: String) = vm.updateTextFilter(filterKey, text)
        override fun numberFilter(filterKey: String, min: String, max: String) = vm.updateNumberFilter(filterKey, min, max)
        override fun dateRange(from: String, to: String) = vm.updateDateRange(from, to)
        override fun dateMonth(month: String) = vm.updateDateMonth(month)
        override fun lookupSearch(filterKey: String, query: String) = vm.updateLookupSearch(filterKey, query)
        override fun runReport() = vm.applyAndRun()
        override fun retryRun() = vm.retryRun()
        override fun loadMore() = vm.loadMore()
        override fun openRow(index: Int) = vm.openRow(index)
        override fun downloadReport() = vm.downloadReport()
        override fun prepareExport() = vm.prepareExport()
        override fun refreshExports() = vm.loadExports()
        override fun downloadExport(exportId: String) = vm.downloadExport(exportId)
        override fun openSavedFile(uri: String) {
            val intent = Intent(Intent.ACTION_VIEW)
                .setDataAndType(Uri.parse(uri), "text/csv")
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            runCatching { context.startActivity(intent) }.onFailure { vm.onOpenFileFailed() }
        }
        override fun dismissSaveNotice() = vm.dismissSaveNotice()
    }

    val opened = state.opened
    if (opened == null) {
        SalesReportsListScreen(state, strings, actions)
    } else {
        SalesReportDetailScreen(
            state = opened,
            strings = strings,
            actions = actions,
            savedFileUri = state.savedFileUri,
            saveError = state.saveError,
            openFileError = state.openFileError,
        )
    }
}

@Composable
private fun SaveCsvEffect(
    pendingSave: PendingCsvSave?,
    onResult: (SaveCsvResult, String?) -> Unit,
) {
    if (pendingSave == null) return
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val launcher = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("text/csv")) { uri ->
        if (uri == null) {
            onResult(SaveCsvResult.CANCELLED, null)
        } else {
            scope.launch {
                val saved = withContext(Dispatchers.IO) { writeCsvToUri(context, uri, pendingSave.bytes) }
                onResult(if (saved) SaveCsvResult.SAVED else SaveCsvResult.FAILED, uri.toString().takeIf { saved })
            }
        }
    }
    // The picker outlives a recreated activity, so open it once per file.
    var openedFor by rememberSaveable { mutableStateOf("") }
    LaunchedEffect(pendingSave) {
        if (openedFor == pendingSave.token) return@LaunchedEffect
        openedFor = pendingSave.token
        runCatching { launcher.launch(pendingSave.name) }
            .onFailure { onResult(SaveCsvResult.FAILED, null) }
    }
}

private fun writeCsvToUri(context: Context, uri: Uri, bytes: ByteArray): Boolean = runCatching {
    requireNotNull(context.contentResolver.openOutputStream(uri, "wt")).use { out ->
        out.write(bytes)
        out.flush()
    }
}.isSuccess

@Composable
private fun SaveFileBanners(
    savedFileUri: String?,
    saveError: String?,
    openFileError: String?,
    strings: SalesMessageSet,
    actions: SalesReportsActions,
) {
    val r = strings.reports
    savedFileUri?.let { uri ->
        KitAlertBanner(
            severity = KitAlertSeverity.Success,
            message = r.fileSaved,
            actionLabel = r.openFileButton,
            onAction = { actions.openSavedFile(uri) },
            modifier = Modifier
                .fillMaxWidth()
                .testTag("sales-reports-saved-banner"),
        )
    }
    saveError?.let { msg ->
        KitAlertBanner(
            severity = KitAlertSeverity.Error,
            message = msg,
            actionLabel = strings.okButton,
            onAction = actions::dismissSaveNotice,
            modifier = Modifier
                .fillMaxWidth()
                .testTag("sales-reports-save-error"),
        )
    }
    openFileError?.let { msg ->
        KitAlertBanner(
            severity = KitAlertSeverity.Warning,
            message = msg,
            actionLabel = strings.okButton,
            onAction = actions::dismissSaveNotice,
            modifier = Modifier
                .fillMaxWidth()
                .testTag("sales-reports-open-error"),
        )
    }
}

@Composable
fun SalesReportsListScreen(
    state: SalesReportsUiState,
    strings: SalesMessageSet,
    actions: SalesReportsActions,
) {
    val r = strings.reports
    OverduePage(
        title = r.menuTitle,
        backLabel = strings.attendance.back,
        tag = "sales-reports-screen",
        onBack = actions::back,
        actions = {
            IconButton(
                onClick = actions::refreshList,
                modifier = Modifier
                    .defaultMinSize(minWidth = 48.dp, minHeight = 48.dp)
                    .testTag("sales-reports-refresh"),
            ) { Icon(Icons.Filled.Refresh, contentDescription = strings.attendance.refresh) }
        },
    ) {
        SaveFileBanners(
            savedFileUri = state.savedFileUri,
            saveError = state.saveError,
            openFileError = state.openFileError,
            strings = strings,
            actions = actions,
        )
        state.bannerMessage?.let { msg ->
            KitAlertBanner(
                severity = KitAlertSeverity.Warning,
                message = msg,
                actionLabel = strings.okButton,
                onAction = actions::dismissBanner,
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("sales-reports-banner"),
            )
        }
        when {
            state.isListLoading && state.reports.isEmpty() -> Loading("sales-reports-loading")
            state.listError != null && state.reports.isEmpty() -> KitErrorState(
                title = r.loadFailed,
                message = state.listError,
                retryLabel = strings.retryButton,
                onRetry = actions::refreshList,
                modifier = Modifier.testTag("sales-reports-error"),
            )
            state.reports.isEmpty() -> KitEmptyState(
                title = r.emptyTitle,
                description = r.emptyMessage,
                modifier = Modifier.testTag("sales-reports-empty"),
            )
            else -> {
                state.groups.forEachIndexed { index, group ->
                    if (group.name.isNotBlank()) {
                        Text(
                            text = group.name,
                            style = KitTheme.type.sectionTitle,
                            color = KitTheme.colors.textPrimary,
                            modifier = Modifier.testTag("sales-reports-group-$index"),
                        )
                    }
                    group.items.forEach { report ->
                        OverdueCard(
                            tag = "sales-reports-item-${report.id}",
                            onClick = { actions.openReport(report.id) },
                        ) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .defaultMinSize(minHeight = 48.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(
                                    text = report.name,
                                    style = KitTheme.type.bodyMedium,
                                    color = KitTheme.colors.textPrimary,
                                    modifier = Modifier.weight(1f),
                                )
                                Icon(
                                    imageVector = Icons.AutoMirrored.Filled.KeyboardArrowRight,
                                    contentDescription = null,
                                    tint = KitTheme.colors.textSecondary,
                                )
                            }
                        }
                    }
                }
            }
        }
        MyFilesSection(state, strings, actions)
    }
}

@Composable
private fun MyFilesSection(
    state: SalesReportsUiState,
    strings: SalesMessageSet,
    actions: SalesReportsActions,
) {
    val r = strings.reports
    Heading(r.myFilesHeading)
    when {
        state.isExportsLoading && state.exports.isEmpty() -> Loading("sales-reports-exports-loading")
        state.exportsError != null && state.exports.isEmpty() -> KitErrorState(
            title = r.myFilesLoadFailed,
            message = state.exportsError,
            retryLabel = strings.retryButton,
            onRetry = actions::refreshExports,
            modifier = Modifier.testTag("sales-reports-exports-error"),
        )
        state.exports.isEmpty() -> Caption(r.myFilesEmpty, tag = "sales-reports-exports-empty")
        else -> {
            state.exports.forEach { item ->
                ExportItemCard(
                    item = item,
                    downloading = item.id in state.downloadingExportIds,
                    enabled = state.downloadingExportIds.isEmpty(),
                    r = r,
                    onDownload = { actions.downloadExport(item.id) },
                )
            }
        }
    }
}

@Composable
private fun ExportItemCard(
    item: FieldReportsExportListResponseItemsItem,
    downloading: Boolean,
    enabled: Boolean,
    r: SalesReportsStrings,
    onDownload: () -> Unit,
) {
    OverdueCard("sales-reports-export-${item.id}") {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = item.name,
                style = KitTheme.type.sectionTitle,
                color = KitTheme.colors.textPrimary,
                modifier = Modifier.weight(1f),
            )
            KitStatusPill(
                status = exportStatusKind(item.status),
                label = exportStatusLabel(item.status, r),
                modifier = Modifier.testTag("sales-reports-export-status-${item.id}"),
            )
        }
        val details = buildList {
            add(
                KitKeyValueRow(
                    label = r.createdAtLabel,
                    value = SalesDateTime.formatIstDateTime(item.createdAt) ?: item.createdAt,
                ),
            )
            if (
                item.expiresAt != null &&
                (item.status == FieldReportsExportListResponseItemsItemStatus.READY ||
                    item.status == FieldReportsExportListResponseItemsItemStatus.EXPIRED)
            ) {
                add(
                    KitKeyValueRow(
                        label = r.expiresAtLabel,
                        value = SalesDateTime.formatIstDateTime(item.expiresAt) ?: item.expiresAt,
                    ),
                )
            }
        }
        KitKeyValueList(details)
        item.rowCount?.let { count ->
            Caption(
                text = if (item.capped) r.rowsCapped(count) else r.rowsCount(count),
                tag = "sales-reports-export-rows-${item.id}",
            )
        }
        if (item.status == FieldReportsExportListResponseItemsItemStatus.FAILED) {
            Caption(
                text = exportFailureText(item.failure, r),
                color = KitTheme.colors.error,
                tag = "sales-reports-export-failure-${item.id}",
            )
        }
        if (item.status == FieldReportsExportListResponseItemsItemStatus.READY) {
            ActionButton(
                label = r.downloadButton,
                tag = "sales-reports-export-download-${item.id}",
                loading = downloading,
                enabled = enabled,
                onClick = onDownload,
            )
        }
    }
}

private fun exportStatusKind(status: FieldReportsExportListResponseItemsItemStatus): KitStatus = when (status) {
    FieldReportsExportListResponseItemsItemStatus.QUEUED -> KitStatus.Pending
    FieldReportsExportListResponseItemsItemStatus.RUNNING -> KitStatus.Info
    FieldReportsExportListResponseItemsItemStatus.READY -> KitStatus.Success
    FieldReportsExportListResponseItemsItemStatus.FAILED -> KitStatus.Failed
    FieldReportsExportListResponseItemsItemStatus.EXPIRED -> KitStatus.Neutral
}

private fun exportStatusLabel(
    status: FieldReportsExportListResponseItemsItemStatus,
    r: SalesReportsStrings,
): String = when (status) {
    FieldReportsExportListResponseItemsItemStatus.QUEUED -> r.statusQueued
    FieldReportsExportListResponseItemsItemStatus.RUNNING -> r.statusRunning
    FieldReportsExportListResponseItemsItemStatus.READY -> r.statusReady
    FieldReportsExportListResponseItemsItemStatus.FAILED -> r.statusFailed
    FieldReportsExportListResponseItemsItemStatus.EXPIRED -> r.statusExpired
}

private fun exportFailureText(
    failure: FieldReportsExportListResponseItemsItemFailure?,
    r: SalesReportsStrings,
): String = when (failure) {
    FieldReportsExportListResponseItemsItemFailure.TOO_LARGE -> r.failureTooLarge
    FieldReportsExportListResponseItemsItemFailure.NOT_ALLOWED -> r.failureNotAllowed
    FieldReportsExportListResponseItemsItemFailure.ERROR, null -> r.failureError
}

@Composable
fun SalesReportDetailScreen(
    state: OpenedReportState,
    strings: SalesMessageSet,
    actions: SalesReportsActions,
    savedFileUri: String? = null,
    saveError: String? = null,
    openFileError: String? = null,
) {
    val r = strings.reports
    val backLabel = if (state.path.isNotEmpty()) r.backToLevel else r.backToList
    OverduePage(
        title = state.reportName.ifBlank { r.menuTitle },
        backLabel = backLabel,
        tag = "sales-reports-detail-screen",
        onBack = actions::back,
    ) {
        SaveFileBanners(
            savedFileUri = savedFileUri,
            saveError = saveError,
            openFileError = openFileError,
            strings = strings,
            actions = actions,
        )
        state.notice?.let { msg ->
            KitAlertBanner(
                severity = KitAlertSeverity.Info,
                message = msg,
                actionLabel = strings.okButton,
                onAction = actions::dismissNotice,
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("sales-reports-notice"),
            )
        }

        val definition = state.definition
        when {
            state.isDefinitionLoading && definition == null -> Loading("sales-reports-detail-loading")
            definition == null -> KitErrorState(
                title = r.detailLoadFailed,
                message = state.definitionError ?: r.detailLoadFailed,
                retryLabel = strings.retryButton,
                onRetry = actions::retryDefinition,
                modifier = Modifier.testTag("sales-reports-detail-error"),
            )
            else -> ReportContent(state, definition, strings, actions)
        }
    }
}

@Composable
private fun ReportContent(
    state: OpenedReportState,
    definition: FieldReportsDetailResponse,
    strings: SalesMessageSet,
    actions: SalesReportsActions,
) {
    val r = strings.reports
    if (definition.filters.isNotEmpty() || definition.date != null) {
        OverdueCard("sales-reports-filters-card") {
            Heading(r.filtersHeading)
            definition.date?.let { dateSpec ->
                DateFilterSection(dateSpec, state, r, actions)
            }
            definition.filters.forEach { filter ->
                FilterFieldSection(filter, state, r, actions)
            }
            if (definition.output.table) {
                ActionButton(
                    label = r.runButton,
                    tag = "sales-reports-run",
                    variant = KitButtonVariant.Primary,
                    enabled = !state.isRunning,
                    loading = state.isRunning && state.rows.isEmpty(),
                    onClick = actions::runReport,
                )
            }
        }
    }

    if (definition.output.download || definition.output.background) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .testTag("sales-reports-file-actions"),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            if (definition.output.download) {
                ActionButton(
                    label = r.downloadButton,
                    tag = "sales-reports-download",
                    variant = if (definition.output.table) KitButtonVariant.Secondary else KitButtonVariant.Primary,
                    enabled = !state.isDownloading && !state.isPreparing,
                    loading = state.isDownloading,
                    onClick = actions::downloadReport,
                )
            }
            if (definition.output.background) {
                ActionButton(
                    label = r.prepareFileButton,
                    tag = "sales-reports-prepare",
                    variant = KitButtonVariant.Secondary,
                    enabled = !state.isPreparing && !state.isDownloading,
                    loading = state.isPreparing,
                    onClick = actions::prepareExport,
                )
            }
            state.fileError?.let { err ->
                KitAlertBanner(
                    severity = KitAlertSeverity.Error,
                    message = err,
                    actionLabel = if (state.offerBackgroundOnTooLong) r.prepareFileButton else null,
                    onAction = if (state.offerBackgroundOnTooLong) actions::prepareExport else null,
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("sales-reports-file-error"),
                )
            }
        }
    }

    if (!definition.output.table) {
        Caption(r.noTable, tag = "sales-reports-no-table")
        return
    }

    if (state.breadcrumbs.isNotEmpty()) {
        OverdueCard("sales-reports-breadcrumbs") {
            Heading(r.levelsHeading)
            Text(
                text = (listOf(r.levelRoot) + state.breadcrumbs).joinToString(" › "),
                style = KitTheme.type.bodyMedium,
                color = KitTheme.colors.textPrimary,
            )
        }
    }

    if (state.capped) {
        KitAlertBanner(
            severity = KitAlertSeverity.Warning,
            message = r.cappedNotice,
            modifier = Modifier
                .fillMaxWidth()
                .testTag("sales-reports-capped"),
        )
    }

    val currentLevel = definition.levels.getOrNull(state.path.size)
    val canDrillDown = state.path.size + 1 < definition.levels.size

    when {
        state.isRunning && state.rows.isEmpty() -> Loading("sales-reports-run-loading")
        state.runError != null && state.rows.isEmpty() -> KitErrorState(
            title = r.runFailed,
            message = state.runError,
            retryLabel = strings.retryButton,
            onRetry = actions::retryRun,
            modifier = Modifier.testTag("sales-reports-run-error"),
        )
        state.hasRunOnce && state.rows.isEmpty() -> KitEmptyState(
            title = r.emptyRowsTitle,
            description = r.emptyRowsMessage,
            modifier = Modifier.testTag("sales-reports-run-empty"),
        )
        state.rows.isNotEmpty() && currentLevel != null -> {
            state.runError?.let { err ->
                Caption(err, KitTheme.colors.error, "sales-reports-run-error")
            }
            state.rows.forEachIndexed { index, row ->
                ReportRowCard(
                    index = index,
                    row = row,
                    level = currentLevel,
                    canDrillDown = canDrillDown && row.key != null,
                    r = r,
                    onClick = { actions.openRow(index) },
                )
            }
            if (state.nextCursor != null) {
                ActionButton(
                    label = r.loadMore,
                    tag = "sales-reports-load-more",
                    loading = state.isLoadingMore,
                    enabled = !state.isLoadingMore,
                    onClick = actions::loadMore,
                )
            }
        }
    }
}

@Composable
private fun DateFilterSection(
    dateSpec: FieldReportsDetailResponseDate,
    state: OpenedReportState,
    r: SalesReportsStrings,
    actions: SalesReportsActions,
) {
    val label = if (dateSpec.required) "${dateSpec.label} (${r.requiredBadge})" else dateSpec.label
    Text(text = label, style = KitTheme.type.bodyMedium, color = KitTheme.colors.textPrimary)
    when (dateSpec.mode) {
        FieldReportsDetailResponseDateMode.RANGE -> {
            KitTextField(
                value = state.dateFrom,
                onValueChange = { actions.dateRange(it, state.dateTo) },
                label = r.fromDate,
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("sales-reports-date-from"),
            )
            KitTextField(
                value = state.dateTo,
                onValueChange = { actions.dateRange(state.dateFrom, it) },
                label = r.toDate,
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("sales-reports-date-to"),
            )
        }
        FieldReportsDetailResponseDateMode.MONTH -> {
            KitTextField(
                value = state.dateMonth,
                onValueChange = actions::dateMonth,
                label = r.monthLabel,
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("sales-reports-date-month"),
            )
        }
    }
    state.fieldErrors["date"]?.let { err ->
        Caption(err, KitTheme.colors.error, "sales-reports-date-err")
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun FilterFieldSection(
    filter: FieldReportsDetailResponseFiltersItem,
    state: OpenedReportState,
    r: SalesReportsStrings,
    actions: SalesReportsActions,
) {
    val input = state.filterInputs[filter.key] ?: ReportFilterInput()
    val label = if (filter.required) "${filter.label} (${r.requiredBadge})" else filter.label
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .testTag("sales-reports-filter-${filter.key}"),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Text(text = label, style = KitTheme.type.bodyMedium, color = KitTheme.colors.textPrimary)
        when (filter.kind) {
            FieldReportsDetailResponseFiltersItemKind.SELECT -> {
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    filter.options.forEachIndexed { idx, opt ->
                        val selected = input.selected.any { it.value == opt.value }
                        Chip(
                            label = opt.label,
                            selected = selected,
                            tag = "sales-reports-select-option-${filter.key}-$idx",
                        ) {
                            actions.toggleSelect(filter.key, ReportOption(opt.value, opt.label))
                        }
                    }
                }
            }
            FieldReportsDetailResponseFiltersItemKind.LOOKUP -> {
                val lookup = state.lookupStates[filter.key] ?: LookupFieldState()
                if (input.selected.isNotEmpty()) {
                    Caption(r.selectedCount(input.selected.size), tag = "sales-reports-lookup-count-${filter.key}")
                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        input.selected.forEachIndexed { idx, opt ->
                            Chip(
                                label = opt.label,
                                selected = true,
                                tag = "sales-reports-lookup-selected-${filter.key}-$idx",
                            ) {
                                actions.toggleSelect(filter.key, opt)
                            }
                        }
                    }
                }
                KitTextField(
                    value = lookup.search,
                    onValueChange = { actions.lookupSearch(filter.key, it) },
                    label = r.searchLookupHint,
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("sales-reports-lookup-search-${filter.key}"),
                )
                lookup.error?.let { err ->
                    Caption(err, KitTheme.colors.error, "sales-reports-lookup-err-${filter.key}")
                }
                if (!lookup.isLoading && lookup.search.isNotBlank() && lookup.items.isEmpty() && lookup.error == null) {
                    Caption(r.noOptions)
                }
                lookup.items.forEachIndexed { idx, item ->
                    val checked = input.selected.any { it.value == item.value }
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .defaultMinSize(minHeight = 48.dp)
                            .toggleable(value = checked, role = Role.Checkbox) {
                                actions.toggleSelect(filter.key, ReportOption(item.value, item.label))
                            }
                            .padding(vertical = 4.dp)
                            .testTag("sales-reports-lookup-option-${filter.key}-$idx"),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Checkbox(checked = checked, onCheckedChange = null)
                        Text(
                            text = item.label,
                            style = KitTheme.type.body,
                            color = KitTheme.colors.textPrimary,
                            modifier = Modifier.padding(start = 8.dp),
                        )
                    }
                }
            }
            FieldReportsDetailResponseFiltersItemKind.TEXT -> {
                KitTextField(
                    value = input.text,
                    onValueChange = { actions.textFilter(filter.key, it) },
                    label = filter.label,
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("sales-reports-filter-${filter.key}-input"),
                )
            }
            FieldReportsDetailResponseFiltersItemKind.NUMBER -> {
                val isMoney = filter.valueType == FieldReportsDetailResponseFiltersItemValueType.MONEY
                val keyboard = KeyboardOptions(
                    keyboardType = if (isMoney) KeyboardType.Decimal else KeyboardType.Number,
                )
                KitTextField(
                    value = input.min,
                    onValueChange = { actions.numberFilter(filter.key, it, input.max) },
                    label = if (isMoney) r.minRupeesLabel else r.minLabel,
                    keyboardOptions = keyboard,
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("sales-reports-filter-${filter.key}-min"),
                )
                KitTextField(
                    value = input.max,
                    onValueChange = { actions.numberFilter(filter.key, input.min, it) },
                    label = if (isMoney) r.maxRupeesLabel else r.maxLabel,
                    keyboardOptions = keyboard,
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("sales-reports-filter-${filter.key}-max"),
                )
            }
        }
        state.fieldErrors[filter.key]?.let { err ->
            Caption(err, KitTheme.colors.error, "sales-reports-filter-${filter.key}-err")
        }
    }
}

@Composable
private fun ReportRowCard(
    index: Int,
    row: FieldReportsRunResponseItemsItem,
    level: FieldReportsDetailResponseLevelsItem,
    canDrillDown: Boolean,
    r: SalesReportsStrings,
    onClick: () -> Unit,
) {
    val columns = level.columns
    val titleText = columns.firstOrNull()?.let { col ->
        SalesReportsHelper.formatCell(row.cells.firstOrNull(), col.type, r.dash)
    } ?: (row.cells.firstOrNull() ?: r.dash)

    val restRows = columns.drop(1).mapIndexed { i, col ->
        val raw = row.cells.getOrNull(i + 1)
        KitKeyValueRow(
            label = col.label,
            value = SalesReportsHelper.formatCell(raw, col.type, r.dash),
        )
    }

    OverdueCard(
        tag = "sales-reports-row-$index",
        onClick = if (canDrillDown) onClick else null,
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .defaultMinSize(minHeight = if (canDrillDown) 48.dp else 0.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = titleText,
                style = KitTheme.type.sectionTitle,
                color = KitTheme.colors.textPrimary,
                modifier = Modifier.weight(1f),
            )
            if (canDrillDown) {
                Icon(
                    imageVector = Icons.AutoMirrored.Filled.KeyboardArrowRight,
                    contentDescription = r.drillDownHint,
                    tint = KitTheme.colors.textSecondary,
                )
            }
        }
        if (restRows.isNotEmpty()) {
            KitKeyValueList(restRows)
        }
    }
}
