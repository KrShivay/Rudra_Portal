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
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.rememberScrollState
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
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import com.application.rdsales.api.generated.FieldVisitsListResponseItemsItem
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
import dev.rd.kit.ui.components.KitStatus
import dev.rd.kit.ui.components.KitStatusPill
import dev.rd.kit.ui.components.KitTextField
import dev.rd.kit.ui.components.KitTopAppBar
import dev.rd.kit.ui.theme.KitTheme

@Composable
fun SalesJoinersRoute(
    vm: SalesJoinersViewModel,
    strings: SalesMessageSet,
    onBack: () -> Unit,
) {
    val state by vm.state.collectAsState()
    val context = LocalContext.current

    val cameraLauncher = rememberLauncherForActivityResult(CaptureContract()) { result ->
        if (result is CaptureResult.Success) {
            val file = result.files.firstOrNull() ?: return@rememberLauncherForActivityResult
            vm.onVisitPhotoCaptured(file.path, file.mimeType)
        }
    }

    LaunchedEffect(vm) {
        vm.start()
    }

    when (state.mode) {
        SalesJoinersScreenMode.LIST -> SalesJoinersListScreen(
            state = state,
            canReadTeam = vm.canReadTeam,
            strings = strings,
            onBack = onBack,
            onRefresh = { vm.loadList(reset = true) },
            onUpdateSearch = { vm.updateSearchInput(it) },
            onRunSearch = { vm.runSearch() },
            onClearSearch = { vm.clearSearch() },
            onUpdateFilters = { owner, from, to -> vm.updateFilters(owner, from, to) },
            onApplyFilters = { vm.applyFilters() },
            onClearFilters = { vm.clearFilters() },
            onLoadMore = { vm.loadList(reset = false) },
            onOpenJoiner = { vm.openDetail(it) },
            onRetryQueuedVisit = { vm.retryQueuedVisit(it) },
            onRemoveQueuedVisit = { vm.removeQueuedVisit(it) },
            onDismissBanner = { vm.dismissBanner() },
        )

        SalesJoinersScreenMode.DETAIL -> SalesJoinerDetailScreen(
            state = state,
            canReadVisits = vm.canReadVisits,
            canRecordVisit = vm.canRecordVisit,
            strings = strings,
            onBack = { vm.backFromDetail() },
            onCall = { rmn ->
                runCatching { context.startActivity(Intent(Intent.ACTION_DIAL, Uri.parse("tel:$rmn"))) }
            },
            onWhatsApp = { rmn ->
                val digits = rmn.filter { it.isDigit() }
                val phone = if (digits.length == 10) "91$digits" else digits
                runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("https://wa.me/$phone"))) }
            },
            onOpenMap = { lat, lon ->
                val uri = Uri.parse("https://www.google.com/maps/search/?api=1&query=${Uri.encode("$lat,$lon")}")
                runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, uri)) }
            },
            onRecordVisit = { vm.openRecordVisit() },
            onRetryDetail = { state.activeAgentId?.let { vm.openDetail(it) } },
            onLoadMoreVisits = { vm.loadVisits(reset = false) },
            onRetryVisits = { vm.loadVisits(reset = true) },
            onLoadVisitPhoto = { vm.loadVisitPhoto(it) },
            onRetryQueuedVisit = { vm.retryQueuedVisit(it) },
            onRemoveQueuedVisit = { vm.removeQueuedVisit(it) },
            onDismissBanner = { vm.dismissBanner() },
        )

        SalesJoinersScreenMode.RECORD_VISIT -> {
            val form = state.visitForm
            if (form != null) {
                SalesRecordVisitScreen(
                    form = form,
                    strings = strings,
                    onBack = { vm.requestBackFromVisitForm() },
                    onTakePhoto = {
                        cameraLauncher.launch(
                            CaptureRequest(
                                mode = CaptureMode.PHOTO,
                                lens = CameraLens.BACK,
                                allowGallery = false,
                            ),
                        )
                    },
                    onRetryLocation = { vm.retryVisitLocation() },
                    onRetryOutcomes = { vm.loadVisitOptions() },
                    onUpdateDraft = { vm.updateVisitDraft(it) },
                    onSubmit = { vm.submitVisit() },
                    onConfirmDiscard = { vm.confirmDiscardVisitForm() },
                    onDismissDiscard = { vm.dismissDiscardVisitDialog() },
                )
            }
        }
    }
}

@Composable
fun SalesJoinersListScreen(
    state: SalesJoinersUiState,
    canReadTeam: Boolean,
    strings: SalesMessageSet,
    onBack: () -> Unit,
    onRefresh: () -> Unit,
    onUpdateSearch: (String) -> Unit,
    onRunSearch: () -> Unit,
    onClearSearch: () -> Unit,
    onUpdateFilters: (String, String, String) -> Unit,
    onApplyFilters: () -> Unit,
    onClearFilters: () -> Unit,
    onLoadMore: () -> Unit,
    onOpenJoiner: (String) -> Unit,
    onRetryQueuedVisit: (String) -> Unit,
    onRemoveQueuedVisit: (String) -> Unit,
    onDismissBanner: () -> Unit,
) {
    val j = strings.joiners
    val colors = KitTheme.colors
    BackHandler(onBack = onBack)

    Scaffold(
        modifier = Modifier
            .fillMaxSize()
            .safeDrawingPadding()
            .testTag("sales-joiners-screen"),
        containerColor = colors.background,
        topBar = {
            KitTopAppBar(
                title = j.menuTitle,
                onBack = onBack,
                backContentDescription = strings.attendance.back,
                actions = {
                    IconButton(
                        onClick = onRefresh,
                        modifier = Modifier
                            .defaultMinSize(minWidth = 48.dp, minHeight = 48.dp)
                            .testTag("sales-joiners-refresh"),
                    ) {
                        Icon(Icons.Filled.Refresh, contentDescription = strings.attendance.refresh)
                    }
                },
            )
        },
    ) { innerPadding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            if (state.bannerMessage != null) {
                KitAlertBanner(
                    severity = if (state.bannerIsError) KitAlertSeverity.Error else KitAlertSeverity.Success,
                    message = state.bannerMessage,
                    actionLabel = strings.okButton,
                    onAction = onDismissBanner,
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("sales-joiners-banner"),
                )
            }

            if (state.queuedVisits.isNotEmpty()) {
                QueuedVisitsSection(
                    visits = state.queuedVisits,
                    strings = strings.visits,
                    onRetry = onRetryQueuedVisit,
                    onRemove = onRemoveQueuedVisit,
                )
            }

            // Search card (POST /field/joiners/v1/search keeps mobile numbers out of URLs)
            KitCard(
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("sales-joiners-search-form"),
            ) {
                Column(
                    modifier = Modifier.padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Text(
                        text = j.searchHeading,
                        style = KitTheme.type.sectionTitle,
                        color = colors.textPrimary,
                        modifier = Modifier.semantics { heading() },
                    )
                    KitTextField(
                        value = state.searchInput,
                        onValueChange = onUpdateSearch,
                        label = j.searchLabel,
                        placeholder = j.searchHint,
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("sales-joiners-search-input"),
                    )
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        KitButton(
                            label = j.searchButton,
                            onClick = onRunSearch,
                            enabled = state.searchInput.isNotBlank() && !state.isListLoading,
                            variant = KitButtonVariant.Primary,
                            modifier = Modifier
                                .weight(1f)
                                .defaultMinSize(minHeight = 48.dp)
                                .testTag("sales-joiners-search-submit"),
                        )
                        if (state.appliedSearchQuery.isNotBlank()) {
                            KitButton(
                                label = j.clearSearch,
                                onClick = onClearSearch,
                                variant = KitButtonVariant.Outline,
                                modifier = Modifier
                                    .weight(1f)
                                    .defaultMinSize(minHeight = 48.dp)
                                    .testTag("sales-joiners-search-clear"),
                            )
                        }
                    }
                    if (state.appliedSearchQuery.isNotBlank()) {
                        Text(
                            text = j.searchActive,
                            style = KitTheme.type.caption,
                            color = colors.textSecondary,
                            modifier = Modifier.testTag("sales-joiners-search-active"),
                        )
                    }
                }
            }

            // Filters card (owner if sales.team.read, approved from/to IST dates)
            KitCard(
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("sales-joiners-filters"),
            ) {
                Column(
                    modifier = Modifier.padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Text(
                        text = j.filtersHeading,
                        style = KitTheme.type.sectionTitle,
                        color = colors.textPrimary,
                        modifier = Modifier.semantics { heading() },
                    )
                    if (canReadTeam && state.teamMembers.isNotEmpty()) {
                        Text(
                            text = j.ownerLabel,
                            style = KitTheme.type.caption,
                            color = colors.textSecondary,
                        )
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .horizontalScroll(rememberScrollState()),
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            FilterChip(
                                selected = state.filterOwnerId.isBlank(),
                                onClick = { onUpdateFilters("", state.filterFromDate, state.filterToDate) },
                                label = { Text(j.allOwners) },
                                modifier = Modifier
                                    .defaultMinSize(minHeight = 48.dp)
                                    .testTag("sales-joiners-owner-all"),
                            )
                            state.teamMembers.forEach { member ->
                                FilterChip(
                                    selected = state.filterOwnerId == member.employeeId,
                                    onClick = { onUpdateFilters(member.employeeId, state.filterFromDate, state.filterToDate) },
                                    label = { Text("${member.name} (${member.employeeCode})") },
                                    modifier = Modifier
                                        .defaultMinSize(minHeight = 48.dp)
                                        .testTag("sales-joiners-owner-${member.employeeId}"),
                                )
                            }
                        }
                    }
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        KitTextField(
                            value = state.filterFromDate,
                            onValueChange = { onUpdateFilters(state.filterOwnerId, it, state.filterToDate) },
                            label = j.fromDate,
                            modifier = Modifier
                                .weight(1f)
                                .testTag("sales-joiners-from-date"),
                        )
                        KitTextField(
                            value = state.filterToDate,
                            onValueChange = { onUpdateFilters(state.filterOwnerId, state.filterFromDate, it) },
                            label = j.toDate,
                            modifier = Modifier
                                .weight(1f)
                                .testTag("sales-joiners-to-date"),
                        )
                    }
                    if (state.filterDateError != null) {
                        Text(
                            text = state.filterDateError,
                            style = KitTheme.type.caption,
                            color = colors.error,
                            modifier = Modifier.testTag("sales-joiners-filter-error"),
                        )
                    }
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        KitButton(
                            label = j.applyFilters,
                            onClick = onApplyFilters,
                            variant = KitButtonVariant.Secondary,
                            modifier = Modifier
                                .weight(1f)
                                .defaultMinSize(minHeight = 48.dp)
                                .testTag("sales-joiners-apply-filters"),
                        )
                        KitButton(
                            label = j.clearFilters,
                            onClick = onClearFilters,
                            variant = KitButtonVariant.Outline,
                            modifier = Modifier
                                .weight(1f)
                                .defaultMinSize(minHeight = 48.dp)
                                .testTag("sales-joiners-clear-filters"),
                        )
                    }
                }
            }

            when {
                state.isListLoading -> {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(vertical = 32.dp)
                            .testTag("sales-joiners-loading"),
                        contentAlignment = Alignment.Center,
                    ) {
                        CircularProgressIndicator()
                    }
                }
                state.listError != null && state.items.isEmpty() -> {
                    KitErrorState(
                        title = j.loadFailed,
                        message = state.listError,
                        retryLabel = strings.retryButton,
                        onRetry = onRefresh,
                        modifier = Modifier.testTag("sales-joiners-error"),
                    )
                }
                state.items.isEmpty() -> {
                    KitEmptyState(
                        title = j.emptyTitle,
                        description = j.emptyMessage,
                        modifier = Modifier.testTag("sales-joiners-empty"),
                    )
                }
                else -> {
                    state.items.forEach { row ->
                        JoinerSummaryCard(
                            row = row,
                            strings = j,
                            onClick = { onOpenJoiner(row.agentId) },
                        )
                    }
                    if (state.canLoadMore) {
                        KitButton(
                            label = j.loadMore,
                            onClick = onLoadMore,
                            loading = state.isListLoadingMore,
                            enabled = !state.isListLoadingMore,
                            variant = KitButtonVariant.Secondary,
                            modifier = Modifier
                                .fillMaxWidth()
                                .defaultMinSize(minHeight = 48.dp)
                                .testTag("sales-joiners-load-more"),
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun JoinerSummaryCard(
    row: JoinerRowModel,
    strings: SalesJoinersStrings,
    onClick: () -> Unit,
) {
    val colors = KitTheme.colors
    KitCard(
        modifier = Modifier
            .fillMaxWidth()
            .testTag("sales-joiner-row-${row.agentId}"),
        onClick = onClick,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = row.shopName,
                    style = KitTheme.type.sectionTitle,
                    color = colors.textPrimary,
                    modifier = Modifier.weight(1f),
                )
                KitStatusPill(
                    status = if (row.isBlocked) KitStatus.Failed else KitStatus.Success,
                    label = if (row.isBlocked) strings.statusBlocked else strings.statusActive,
                    modifier = Modifier.testTag("sales-joiner-status-${row.agentId}"),
                )
            }
            Text(
                text = "${row.customerName} · ${row.rmnMasked}",
                style = KitTheme.type.body,
                color = colors.textSecondary,
            )
            Text(
                text = "${strings.codeLabel}: ${row.agentCode ?: "—"} · ${strings.ownerLabel}: ${row.ownerName}",
                style = KitTheme.type.caption,
                color = colors.textSecondary,
            )
            val lastVisitText = SalesDateTime.formatIstDateTime(row.lastVisitAt) ?: strings.neverVisited
            Text(
                text = "${strings.lastVisitLabel}: $lastVisitText",
                style = KitTheme.type.caption,
                color = colors.textSecondary,
            )
        }
    }
}

@Composable
fun SalesJoinerDetailScreen(
    state: SalesJoinersUiState,
    canReadVisits: Boolean,
    canRecordVisit: Boolean,
    strings: SalesMessageSet,
    onBack: () -> Unit,
    onCall: (String) -> Unit,
    onWhatsApp: (String) -> Unit,
    onOpenMap: (Double, Double) -> Unit,
    onRecordVisit: () -> Unit,
    onRetryDetail: () -> Unit,
    onLoadMoreVisits: () -> Unit,
    onRetryVisits: () -> Unit,
    onLoadVisitPhoto: (String) -> Unit,
    onRetryQueuedVisit: (String) -> Unit,
    onRemoveQueuedVisit: (String) -> Unit,
    onDismissBanner: () -> Unit,
) {
    val j = strings.joiners
    val v = strings.visits
    val colors = KitTheme.colors
    val detail = state.detail
    val bitmap = remember(state.detailPhotoBytes) {
        state.detailPhotoBytes?.let { bytes ->
            runCatching { BitmapFactory.decodeByteArray(bytes, 0, bytes.size)?.asImageBitmap() }.getOrNull()
        }
    }
    BackHandler(onBack = onBack)

    Scaffold(
        modifier = Modifier
            .fillMaxSize()
            .safeDrawingPadding()
            .testTag("sales-joiner-detail-screen"),
        containerColor = colors.background,
        topBar = {
            KitTopAppBar(
                title = detail?.shopName ?: j.detailTitle,
                onBack = onBack,
                backContentDescription = j.backToJoiners,
            )
        },
    ) { innerPadding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            if (state.bannerMessage != null) {
                KitAlertBanner(
                    severity = if (state.bannerIsError) KitAlertSeverity.Error else KitAlertSeverity.Success,
                    message = state.bannerMessage,
                    actionLabel = strings.okButton,
                    onAction = onDismissBanner,
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("sales-joiner-banner"),
                )
            }

            when {
                state.isDetailLoading -> {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(vertical = 32.dp)
                            .testTag("sales-joiner-loading"),
                        contentAlignment = Alignment.Center,
                    ) {
                        CircularProgressIndicator()
                    }
                }
                state.detailError != null || detail == null -> {
                    val offlineRow = state.selectedRow
                    KitErrorState(
                        title = j.loadFailed,
                        message = state.detailError ?: j.loadFailed,
                        retryLabel = strings.retryButton,
                        onRetry = onRetryDetail,
                        modifier = Modifier.testTag("sales-joiner-error"),
                    )
                    if (offlineRow != null && canRecordVisit && !state.isTailReadOnly) {
                        KitCard(modifier = Modifier.fillMaxWidth()) {
                            Column(
                                modifier = Modifier.padding(16.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                Text(
                                    text = offlineRow.shopName,
                                    style = KitTheme.type.sectionTitle,
                                    color = colors.textPrimary,
                                    modifier = Modifier.semantics { heading() },
                                )
                                KitButton(
                                    label = v.recordVisitButton,
                                    onClick = onRecordVisit,
                                    variant = KitButtonVariant.Primary,
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .defaultMinSize(minHeight = 48.dp)
                                        .testTag("sales-joiner-record-visit"),
                                )
                            }
                        }
                    }
                    if (offlineRow != null) {
                        val pendingOffline = state.queuedVisits.filter {
                            it.draft.subjectType == "joiner" && it.draft.subjectId == offlineRow.agentId
                        }
                        if (pendingOffline.isNotEmpty()) {
                            QueuedVisitsSection(
                                visits = pendingOffline,
                                strings = v,
                                onRetry = onRetryQueuedVisit,
                                onRemove = onRemoveQueuedVisit,
                            )
                        }
                    }
                }
                else -> {
                    val isBlocked = detail.agentStatus.name.equals("BLOCKED", ignoreCase = true)
                    if (isBlocked) {
                        KitAlertBanner(
                            severity = KitAlertSeverity.Error,
                            message = j.blockedBanner,
                            modifier = Modifier
                                .fillMaxWidth()
                                .testTag("sales-joiner-blocked-banner"),
                        )
                    }
                    if (state.isTailReadOnly) {
                        KitAlertBanner(
                            severity = KitAlertSeverity.Warning,
                            message = v.refusedTailReadOnly,
                            modifier = Modifier
                                .fillMaxWidth()
                                .testTag("sales-joiner-tail-banner"),
                        )
                    }

                    KitCard(modifier = Modifier.fillMaxWidth()) {
                        Column(
                            modifier = Modifier.padding(16.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(
                                    text = detail.shopName,
                                    style = KitTheme.type.pageTitle,
                                    color = colors.textPrimary,
                                    modifier = Modifier
                                        .weight(1f)
                                        .semantics { heading() },
                                )
                                KitStatusPill(
                                    status = if (isBlocked) KitStatus.Failed else KitStatus.Success,
                                    label = if (isBlocked) j.statusBlocked else j.statusActive,
                                    modifier = Modifier.testTag("sales-joiner-detail-status"),
                                )
                            }
                            Text(
                                text = detail.customerName,
                                style = KitTheme.type.body,
                                color = colors.textSecondary,
                            )
                            Text(
                                text = "${j.lastVisitLabel}: ${SalesDateTime.formatIstDateTime(detail.lastVisitAt) ?: j.neverVisited}",
                                style = KitTheme.type.caption,
                                color = colors.textSecondary,
                                modifier = Modifier.testTag("sales-joiner-last-visit"),
                            )
                            // Contact and map actions
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                KitButton(
                                    label = strings.leads.actionCall,
                                    onClick = { onCall(detail.rmn) },
                                    variant = KitButtonVariant.Primary,
                                    leadingIcon = Icons.Filled.Call,
                                    modifier = Modifier
                                        .weight(1f)
                                        .defaultMinSize(minHeight = 48.dp)
                                        .testTag("sales-joiner-action-call"),
                                )
                                KitButton(
                                    label = j.actionWhatsApp,
                                    onClick = { onWhatsApp(detail.rmn) },
                                    variant = KitButtonVariant.Secondary,
                                    modifier = Modifier
                                        .weight(1f)
                                        .defaultMinSize(minHeight = 48.dp)
                                        .testTag("sales-joiner-action-whatsapp"),
                                )
                            }
                            KitButton(
                                label = j.actionOpenMap,
                                onClick = { onOpenMap(detail.latitude, detail.longitude) },
                                variant = KitButtonVariant.Outline,
                                leadingIcon = Icons.Filled.Place,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .defaultMinSize(minHeight = 48.dp)
                                    .testTag("sales-joiner-action-map"),
                            )
                            if (canRecordVisit && detail.canRecordVisit && !state.isTailReadOnly) {
                                KitButton(
                                    label = v.recordVisitButton,
                                    onClick = onRecordVisit,
                                    variant = KitButtonVariant.Primary,
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .defaultMinSize(minHeight = 48.dp)
                                        .testTag("sales-joiner-record-visit"),
                                )
                            }
                        }
                    }

                    if (bitmap != null) {
                        KitCard(modifier = Modifier.fillMaxWidth()) {
                            Column(
                                modifier = Modifier.padding(16.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                Text(
                                    text = strings.leads.detailPhotoHeading,
                                    style = KitTheme.type.sectionTitle,
                                    color = colors.textPrimary,
                                    modifier = Modifier.semantics { heading() },
                                )
                                Image(
                                    bitmap = bitmap,
                                    contentDescription = strings.leads.detailPhotoHeading,
                                    contentScale = ContentScale.Crop,
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .height(180.dp)
                                        .testTag("sales-joiner-detail-photo"),
                                )
                            }
                        }
                    }

                    // Key-value details: no PAN, Aadhaar, bank or balance data.
                    val rows = buildList {
                        add(KitKeyValueRow(j.codeLabel, detail.agentCode ?: "—"))
                        add(KitKeyValueRow(j.approvedLabel, SalesDateTime.formatIstDateTime(detail.approvedAt) ?: detail.approvedAt))
                        add(KitKeyValueRow(strings.leads.detailOwnerLabel, "${detail.ownerName} (${detail.ownerEmployeeCode})"))
                        add(KitKeyValueRow(strings.leads.detailMobileLabel, detail.rmn))
                        detail.alternateMobile?.takeIf { it.isNotBlank() }?.let {
                            add(KitKeyValueRow(strings.leads.detailAltMobileLabel, it))
                        }
                        detail.email?.takeIf { it.isNotBlank() }?.let {
                            add(KitKeyValueRow(strings.leads.detailEmailLabel, it))
                        }
                        add(KitKeyValueRow(strings.leads.detailAddressLabel, "${detail.shopAddress}, ${detail.city}, ${detail.district}, ${detail.state} - ${detail.pincode}"))
                        add(KitKeyValueRow(strings.leads.detailBusinessTypeLabel, detail.businessTypeLabel.ifBlank { detail.businessType }))
                        add(KitKeyValueRow(strings.leads.detailPotentialLabel, detail.businessPotentialLabel.ifBlank { detail.businessPotential }))
                        if (detail.productsInterestedLabels.isNotEmpty()) {
                            add(KitKeyValueRow(strings.leads.detailProductsLabel, detail.productsInterestedLabels.joinToString(", ")))
                        }
                        detail.competitor?.takeIf { it.isNotBlank() }?.let {
                            add(KitKeyValueRow(strings.leads.detailCompetitorLabel, it))
                        }
                        detail.remarks?.takeIf { it.isNotBlank() }?.let {
                            add(KitKeyValueRow(strings.leads.detailRemarksLabel, it))
                        }
                    }
                    KitCard(modifier = Modifier.fillMaxWidth()) {
                        KitKeyValueList(
                            rows = rows,
                            modifier = Modifier
                                .padding(16.dp)
                                .testTag("sales-joiner-details-kv"),
                        )
                    }

                    val pendingForJoiner = state.queuedVisits.filter {
                        it.draft.subjectType == "joiner" && it.draft.subjectId == detail.agentId
                    }
                    if (pendingForJoiner.isNotEmpty()) {
                        QueuedVisitsSection(
                            visits = pendingForJoiner,
                            strings = v,
                            onRetry = onRetryQueuedVisit,
                            onRemove = onRemoveQueuedVisit,
                        )
                    }

                    if (canReadVisits) {
                        VisitHistorySection(
                            state = state.visitHistory,
                            strings = v,
                            retryLabel = strings.retryButton,
                            openMapLabel = j.actionOpenMap,
                            onRetry = onRetryVisits,
                            onLoadMore = onLoadMoreVisits,
                            onLoadPhoto = onLoadVisitPhoto,
                            onOpenMap = onOpenMap,
                        )
                    }
                }
            }
        }
    }
}

@Composable
fun QueuedVisitsSection(
    visits: List<QueuedVisit>,
    strings: SalesVisitsStrings,
    onRetry: (String) -> Unit,
    onRemove: (String) -> Unit,
) {
    if (visits.isEmpty()) return
    val colors = KitTheme.colors
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .testTag("sales-visits-queued-section"),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Text(
            text = strings.queuedHeading,
            style = KitTheme.type.sectionTitle,
            color = colors.textPrimary,
            modifier = Modifier.semantics { heading() },
        )
        visits.forEach { visit ->
            val (label, statusKind) = when (visit.state) {
                QueuedVisitState.WAITING -> strings.stateWaiting to KitStatus.Pending
                QueuedVisitState.SENDING -> strings.stateSending to KitStatus.Info
                QueuedVisitState.SENT -> strings.stateSent to KitStatus.Success
                QueuedVisitState.EXPIRED -> strings.stateExpired to KitStatus.Failed
                QueuedVisitState.REFUSED -> strings.stateRefused to KitStatus.Failed
            }
            KitCard(
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("sales-visit-queue-${visit.localId}"),
            ) {
                Column(
                    modifier = Modifier.padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            text = visit.draft.subjectLabel.ifBlank { strings.recordVisitTitle },
                            style = KitTheme.type.bodyMedium,
                            color = colors.textPrimary,
                            modifier = Modifier.weight(1f),
                        )
                        KitStatusPill(status = statusKind, label = label)
                    }
                    val capturedAt = SalesDateTime.formatIstDateTime(
                        java.time.Instant.ofEpochMilli(visit.capturedAtMs).toString(),
                    )
                    if (capturedAt != null) {
                        Text(
                            text = "${strings.capturedAtLabel}: $capturedAt",
                            style = KitTheme.type.caption,
                            color = colors.textSecondary,
                        )
                    }
                    if (!visit.errorMessage.isNullOrBlank()) {
                        Text(
                            text = visit.errorMessage,
                            style = KitTheme.type.caption,
                            color = colors.error,
                            modifier = Modifier.testTag("sales-visit-queue-reason-${visit.localId}"),
                        )
                    }
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        if (visit.state == QueuedVisitState.WAITING) {
                            KitButton(
                                label = strings.retryButton,
                                onClick = { onRetry(visit.localId) },
                                variant = KitButtonVariant.Secondary,
                                modifier = Modifier
                                    .weight(1f)
                                    .defaultMinSize(minHeight = 48.dp)
                                    .testTag("sales-visit-queue-retry-${visit.localId}"),
                            )
                        }
                        KitButton(
                            label = strings.removeButton,
                            onClick = { onRemove(visit.localId) },
                            variant = KitButtonVariant.Outline,
                            modifier = Modifier
                                .weight(1f)
                                .defaultMinSize(minHeight = 48.dp)
                                .testTag("sales-visit-queue-remove-${visit.localId}"),
                        )
                    }
                }
            }
        }
    }
}

@Composable
fun VisitHistorySection(
    state: SalesVisitHistoryState,
    strings: SalesVisitsStrings,
    retryLabel: String,
    openMapLabel: String,
    onRetry: () -> Unit,
    onLoadMore: () -> Unit,
    onLoadPhoto: (String) -> Unit,
    onOpenMap: (Double, Double) -> Unit,
) {
    val colors = KitTheme.colors
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .testTag("sales-visits"),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Text(
            text = strings.historyHeading,
            style = KitTheme.type.sectionTitle,
            color = colors.textPrimary,
            modifier = Modifier.semantics { heading() },
        )
        when {
            state.isLoading -> {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(vertical = 16.dp)
                        .testTag("sales-visits-loading"),
                    contentAlignment = Alignment.Center,
                ) {
                    CircularProgressIndicator()
                }
            }
            state.error != null && state.items.isEmpty() -> {
                KitErrorState(
                    title = strings.historyLoadFailed,
                    message = state.error,
                    retryLabel = retryLabel,
                    onRetry = onRetry,
                    modifier = Modifier.testTag("sales-visits-error"),
                )
            }
            state.items.isEmpty() -> {
                KitEmptyState(
                    title = strings.noVisits,
                    description = strings.noVisitsHint,
                    modifier = Modifier.testTag("sales-visits-empty"),
                )
            }
            else -> {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("sales-visits-list"),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    state.items.forEach { visit ->
                        VisitHistoryRowCard(
                            visit = visit,
                            photoBytes = state.loadedPhotos[visit.id],
                            isLoadingPhoto = visit.id in state.loadingPhotoIds,
                            photoFailed = visit.id in state.failedPhotoIds,
                            strings = strings,
                            openMapLabel = openMapLabel,
                            onLoadPhoto = { onLoadPhoto(visit.id) },
                            onOpenMap = { onOpenMap(visit.latitude, visit.longitude) },
                        )
                    }
                    if (state.canLoadMore) {
                        KitButton(
                            label = strings.loadMore,
                            onClick = onLoadMore,
                            loading = state.isLoadingMore,
                            enabled = !state.isLoadingMore,
                            variant = KitButtonVariant.Secondary,
                            modifier = Modifier
                                .fillMaxWidth()
                                .defaultMinSize(minHeight = 48.dp)
                                .testTag("sales-visits-load-more"),
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun VisitHistoryRowCard(
    visit: FieldVisitsListResponseItemsItem,
    photoBytes: ByteArray?,
    isLoadingPhoto: Boolean,
    photoFailed: Boolean,
    strings: SalesVisitsStrings,
    openMapLabel: String,
    onLoadPhoto: () -> Unit,
    onOpenMap: () -> Unit,
) {
    val colors = KitTheme.colors
    val bitmap = remember(photoBytes) {
        photoBytes?.let { bytes ->
            runCatching { BitmapFactory.decodeByteArray(bytes, 0, bytes.size)?.asImageBitmap() }.getOrNull()
        }
    }
    KitCard(
        modifier = Modifier
            .fillMaxWidth()
            .testTag("sales-visit-row-${visit.id}"),
    ) {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            val formattedDate = SalesDateTime.formatIstDateTime(visit.createdAt) ?: visit.createdAt
            Text(
                text = "${visit.outcomeLabel} · $formattedDate",
                style = KitTheme.type.sectionTitle,
                color = colors.textPrimary,
                modifier = Modifier.semantics { heading() },
            )
            Text(
                text = "${strings.employeeLabel}: ${visit.employeeName} (${visit.employeeCode})",
                style = KitTheme.type.body,
                color = colors.textSecondary,
            )
            visit.remarks?.takeIf { it.isNotBlank() }?.let { rem ->
                Text(
                    text = "${strings.remarksLabel}: $rem",
                    style = KitTheme.type.body,
                    color = colors.textPrimary,
                )
            }
            SalesDateTime.formatIstDateTime(visit.nextVisitAt)?.let { next ->
                Text(
                    text = "${strings.nextVisitLabel}: $next",
                    style = KitTheme.type.caption,
                    color = colors.textSecondary,
                )
            }
            val distanceText = visit.distanceM?.let { strings.distanceFromShop(Math.round(it)) }
                ?: strings.unknownDistance
            Text(
                text = distanceText,
                style = KitTheme.type.caption,
                color = colors.textSecondary,
            )
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                KitButton(
                    label = openMapLabel,
                    onClick = onOpenMap,
                    variant = KitButtonVariant.Outline,
                    modifier = Modifier
                        .weight(1f)
                        .defaultMinSize(minHeight = 48.dp)
                        .testTag("sales-visit-map-${visit.id}"),
                )
                if (bitmap == null) {
                    KitButton(
                        label = strings.showPhotoButton,
                        onClick = onLoadPhoto,
                        loading = isLoadingPhoto,
                        enabled = !isLoadingPhoto,
                        variant = KitButtonVariant.Secondary,
                        modifier = Modifier
                            .weight(1f)
                            .defaultMinSize(minHeight = 48.dp)
                            .testTag("sales-visit-photo-${visit.id}"),
                    )
                }
            }
            if (photoFailed) {
                Text(
                    text = strings.photoUnavailable,
                    style = KitTheme.type.caption,
                    color = colors.error,
                )
            }
            if (bitmap != null) {
                Image(
                    bitmap = bitmap,
                    contentDescription = strings.visitPhotoDesc,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(160.dp)
                        .testTag("sales-visit-photo-img-${visit.id}"),
                )
            }
        }
    }
}

@Composable
fun SalesRecordVisitScreen(
    form: SalesVisitFormState,
    strings: SalesMessageSet,
    onBack: () -> Unit,
    onTakePhoto: () -> Unit,
    onRetryLocation: () -> Unit,
    onRetryOutcomes: () -> Unit,
    onUpdateDraft: ((VisitFormDraft) -> VisitFormDraft) -> Unit,
    onSubmit: () -> Unit,
    onConfirmDiscard: () -> Unit,
    onDismissDiscard: () -> Unit,
) {
    val v = strings.visits
    val colors = KitTheme.colors
    val draft = form.draft
    val errors = form.fieldErrors
    BackHandler(enabled = !form.isSaving, onBack = onBack)

    Scaffold(
        modifier = Modifier
            .fillMaxSize()
            .safeDrawingPadding()
            .testTag("sales-visit-form-screen"),
        containerColor = colors.background,
        topBar = {
            KitTopAppBar(
                title = v.recordVisitTitle,
                onBack = if (!form.isSaving) onBack else null,
                backContentDescription = strings.attendance.back,
            )
        },
    ) { innerPadding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            if (draft.subjectLabel.isNotBlank()) {
                Text(
                    text = draft.subjectLabel,
                    style = KitTheme.type.sectionTitle,
                    color = colors.textPrimary,
                    modifier = Modifier.semantics { heading() },
                )
            }

            if (form.bannerMessage != null) {
                KitAlertBanner(
                    severity = if (form.bannerIsError) KitAlertSeverity.Error else KitAlertSeverity.Info,
                    message = form.bannerMessage,
                    modifier = Modifier.fillMaxWidth(),
                )
            }

            // Step 1: Shop photo first (live camera only)
            KitCard(
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("sales-visit-photo-card"),
            ) {
                Column(
                    modifier = Modifier.padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Text(
                        text = v.stepPhotoTitle,
                        style = KitTheme.type.sectionTitle,
                        color = colors.textPrimary,
                        modifier = Modifier.semantics { heading() },
                    )
                    Text(
                        text = v.stepPhotoSubtitle,
                        style = KitTheme.type.body,
                        color = colors.textSecondary,
                    )
                    if (draft.photoMediaKey != null) {
                        Text(
                            text = v.photoCapturedLabel,
                            style = KitTheme.type.bodyMedium,
                            color = colors.success,
                            modifier = Modifier.testTag("sales-visit-photo-captured"),
                        )
                    }
                    if (draft.latitude != null && draft.longitude != null && !draft.mock) {
                        Text(
                            text = v.locationCapturedLabel,
                            style = KitTheme.type.caption,
                            color = colors.success,
                            modifier = Modifier.testTag("sales-visit-location-captured"),
                        )
                    }
                    if (form.locationNotice != null) {
                        Text(
                            text = form.locationNotice,
                            style = KitTheme.type.caption,
                            color = colors.error,
                            modifier = Modifier.testTag("sales-visit-location-error"),
                        )
                    }
                    errors["shopPhotoFileId"]?.let {
                        Text(it, style = KitTheme.type.caption, color = colors.error, modifier = Modifier.testTag("sales-visit-err-photo"))
                    }
                    errors["location"]?.let {
                        Text(it, style = KitTheme.type.caption, color = colors.error, modifier = Modifier.testTag("sales-visit-err-location"))
                    }
                    KitButton(
                        label = if (draft.photoMediaKey != null) v.retakePhotoButton else v.takePhotoButton,
                        onClick = onTakePhoto,
                        enabled = !form.isSaving,
                        variant = KitButtonVariant.Secondary,
                        modifier = Modifier
                            .fillMaxWidth()
                            .defaultMinSize(minHeight = 48.dp)
                            .testTag("sales-visit-photo-capture"),
                    )
                    if (draft.photoMediaKey != null && (draft.latitude == null || draft.mock)) {
                        KitButton(
                            label = v.retryLocationButton,
                            onClick = onRetryLocation,
                            enabled = !form.isSaving,
                            variant = KitButtonVariant.Outline,
                            modifier = Modifier
                                .fillMaxWidth()
                                .defaultMinSize(minHeight = 48.dp)
                                .testTag("sales-visit-location-retry"),
                        )
                    }
                }
            }

            // Step 2: Outcome from server list
            Text(
                text = v.outcomeLabel,
                style = KitTheme.type.sectionTitle,
                color = colors.textPrimary,
                modifier = Modifier.semantics { heading() },
            )
            when {
                form.isOutcomesLoading -> {
                    CircularProgressIndicator(modifier = Modifier.testTag("sales-visit-outcomes-loading"))
                }
                form.outcomesError != null && form.outcomes.isEmpty() -> {
                    KitAlertBanner(
                        severity = KitAlertSeverity.Warning,
                        message = form.outcomesError,
                        actionLabel = strings.retryButton,
                        onAction = onRetryOutcomes,
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("sales-visit-outcomes-error"),
                    )
                }
                else -> {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        form.outcomes.forEach { opt ->
                            FilterChip(
                                selected = draft.outcome == opt.value,
                                onClick = {
                                    onUpdateDraft { it.copy(outcome = opt.value, outcomeLabel = opt.label) }
                                },
                                label = { Text(opt.label) },
                                modifier = Modifier
                                    .defaultMinSize(minHeight = 48.dp)
                                    .testTag("sales-visit-outcome-${opt.value}"),
                            )
                        }
                    }
                }
            }
            errors["outcome"]?.let {
                Text(it, style = KitTheme.type.caption, color = colors.error, modifier = Modifier.testTag("sales-visit-err-outcome"))
            }

            KitTextField(
                value = draft.remarks,
                onValueChange = { val next = it.take(500); onUpdateDraft { d -> d.copy(remarks = next) } },
                label = v.remarksInputLabel,
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("sales-visit-remarks"),
            )
            errors["remarks"]?.let {
                Text(it, style = KitTheme.type.caption, color = colors.error, modifier = Modifier.testTag("sales-visit-err-remarks"))
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                KitTextField(
                    value = draft.nextVisitDate,
                    onValueChange = { onUpdateDraft { d -> d.copy(nextVisitDate = it) } },
                    label = v.nextVisitDateLabel,
                    modifier = Modifier
                        .weight(1f)
                        .testTag("sales-visit-next-date"),
                )
                KitTextField(
                    value = draft.nextVisitTime,
                    onValueChange = { onUpdateDraft { d -> d.copy(nextVisitTime = it) } },
                    label = v.nextVisitTimeLabel,
                    modifier = Modifier
                        .weight(1f)
                        .testTag("sales-visit-next-time"),
                )
            }
            errors["nextVisitAt"]?.let {
                Text(it, style = KitTheme.type.caption, color = colors.error, modifier = Modifier.testTag("sales-visit-err-next-visit"))
            }

            KitButton(
                label = if (form.isSaving) v.savingVisit else v.submitVisitButton,
                onClick = onSubmit,
                loading = form.isSaving,
                enabled = !form.isSaving,
                variant = KitButtonVariant.Primary,
                modifier = Modifier
                    .fillMaxWidth()
                    .defaultMinSize(minHeight = 48.dp)
                    .testTag("sales-visit-submit"),
            )
        }
    }

    if (form.showDiscardDialog) {
        KitModalDialog(
            title = v.discardTitle,
            onDismissRequest = onDismissDiscard,
            confirmLabel = v.discardConfirm,
            onConfirm = onConfirmDiscard,
            dismissLabel = v.discardCancel,
            onDismiss = onDismissDiscard,
            dismissible = true,
            modifier = Modifier.testTag("sales-visit-discard-dialog"),
        ) {
            Text(v.discardMessage, style = KitTheme.type.body, color = colors.textPrimary)
        }
    }
}
