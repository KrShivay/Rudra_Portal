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
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Call
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FloatingActionButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Tab
import androidx.compose.material3.TabRow
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.application.rdsales.api.generated.FieldLeadsDetailResponse
import com.application.rdsales.api.generated.FieldLeadsListResponseItemsItem
import com.application.rdsales.api.generated.FieldLeadsOptionsResponse
import dev.rd.kit.camera.CameraLens
import dev.rd.kit.camera.CaptureContract
import dev.rd.kit.camera.CaptureMode
import dev.rd.kit.camera.CaptureRequest
import dev.rd.kit.camera.CaptureResult
import dev.rd.onboarding.OnboardingContract
import dev.rd.kit.ui.components.KitAlertBanner
import dev.rd.kit.ui.components.KitAlertSeverity
import dev.rd.kit.ui.components.KitButton
import dev.rd.kit.ui.components.KitButtonSize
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
fun SalesLeadsRoute(
    vm: SalesLeadsViewModel,
    strings: SalesMessageSet,
    onBack: () -> Unit,
) {
    val state by vm.state.collectAsState()
    val context = LocalContext.current

    val cameraLauncher = rememberLauncherForActivityResult(CaptureContract()) { result ->
        if (result is CaptureResult.Success) {
            val file = result.files.firstOrNull() ?: return@rememberLauncherForActivityResult
            if (state.mode == SalesLeadScreenMode.RECORD_VISIT) {
                vm.onVisitPhotoCaptured(file.path, file.mimeType)
            } else {
                vm.onShopPhotoCaptured(file.path, file.mimeType)
            }
        }
    }

    var activeOnboardingLeadId by remember { mutableStateOf<String?>(null) }
    val onboardingLauncher = rememberLauncherForActivityResult(OnboardingContract()) { result ->
        val leadId = activeOnboardingLeadId ?: state.detail?.id
        activeOnboardingLeadId = null
        if (leadId != null) {
            vm.onAssistedOnboardingResult(leadId, result)
        }
    }

    LaunchedEffect(state.pendingOnboardingLaunch) {
        val pending = vm.consumePendingOnboardingLaunch() ?: return@LaunchedEffect
        activeOnboardingLeadId = pending.leadId
        onboardingLauncher.launch(pending.request)
    }

    LaunchedEffect(vm) {
        vm.start()
        vm.markSentSeen()
    }

    when (state.mode) {
        SalesLeadScreenMode.LIST -> SalesLeadsListScreen(
            state = state,
            canCreate = vm.canCreate,
            strings = strings,
            onBack = onBack,
            onRefresh = { vm.loadList(reset = true) },
            onSelectTab = { vm.setTab(it) },
            onSetFilters = { status, from, to -> vm.setFilters(status, from, to) },
            onApplyFilters = { vm.applyFilters() },
            onClearFilters = { vm.clearFilters() },
            onLoadMore = { vm.loadList(reset = false) },
            onUpdateSearchRmn = { vm.updateSearchRmn(it) },
            onUpdateSearchDate = { vm.updateSearchDate(it) },
            onRunSearch = { vm.runSearch() },
            onNewLead = { vm.openCreate() },
            onOpenLead = { vm.openDetail(it) },
            onRetryQueued = { vm.retryQueuedLead(it) },
            onEditQueued = { vm.openQueuedLeadForEdit(it) },
            onDiscardQueued = { vm.discardQueuedLead(it) },
            onRetryQueuedVisit = { vm.retryQueuedVisit(it) },
            onRemoveQueuedVisit = { vm.removeQueuedVisit(it) },
            onDismissBanner = { vm.dismissBanner() },
        )

        SalesLeadScreenMode.CREATE, SalesLeadScreenMode.EDIT -> SalesLeadFormScreen(
            state = state,
            isEdit = state.mode == SalesLeadScreenMode.EDIT,
            rmnLocked = state.mode == SalesLeadScreenMode.EDIT && state.detail?.status?.name != "NEW",
            strings = strings,
            onBack = { vm.requestBackFromForm(onBack) },
            onTakePhoto = {
                cameraLauncher.launch(
                    CaptureRequest(
                        mode = CaptureMode.PHOTO,
                        lens = CameraLens.BACK,
                        allowGallery = false,
                    ),
                )
            },
            onUpdateDraft = { vm.updateDraft(it) },
            onLookupPincode = { vm.lookupPincode() },
            onRetryOptions = { vm.loadOptions() },
            onSubmit = { vm.submitForm() },
            onConfirmDiscard = { vm.confirmDiscardForm(onBack) },
            onDismissDiscard = { vm.dismissDiscardDialog() },
            onDismissBanner = { vm.dismissBanner() },
            onDismissError = { vm.dismissErrorDialog() },
        )

        SalesLeadScreenMode.DETAIL -> SalesLeadDetailScreen(
            state = state,
            currentEmployeeId = vm.currentEmployeeId,
            canCreate = vm.canCreate,
            canRemap = vm.canRemap,
            strings = strings,
            onBack = { vm.backFromDetail() },
            onCall = { rmn ->
                val intent = Intent(Intent.ACTION_DIAL, Uri.parse("tel:$rmn"))
                runCatching { context.startActivity(intent) }
            },
            onStartOnboarding = { vm.startAssistedOnboarding() },
            onConfirmCorrection = { vm.confirmCorrectionPreview() },
            onDismissCorrection = { vm.dismissCorrectionPreview() },
            onEdit = { vm.openEditCurrentDetail() },
            onOpenNotInterested = { vm.openNotInterestedDialog() },
            onDismissNotInterested = { vm.dismissNotInterestedDialog() },
            onConfirmNotInterested = { vm.confirmNotInterested(it) },
            onOpenReopen = { vm.openReopenDialog() },
            onDismissReopen = { vm.dismissReopenDialog() },
            onConfirmReopen = { o, d, t, r -> vm.confirmReopen(o, d, t, r) },
            onOpenRemap = { vm.openRemapDialog() },
            onDismissRemap = { vm.dismissRemapDialog() },
            onConfirmRemap = { empId, r -> vm.confirmRemap(empId, r) },
            onDismissBanner = { vm.dismissBanner() },
            onDismissError = { vm.dismissErrorDialog() },
            canReadVisits = vm.canReadVisits,
            canRecordVisit = vm.canRecordVisit,
            onRecordVisit = { vm.openRecordVisit() },
            onRetryVisits = { vm.loadLeadVisits(reset = true) },
            onLoadMoreVisits = { vm.loadLeadVisits(reset = false) },
            onLoadVisitPhoto = { vm.loadLeadVisitPhoto(it) },
            onOpenMap = { lat, lon ->
                val uri = Uri.parse("https://www.google.com/maps/search/?api=1&query=${Uri.encode("$lat,$lon")}")
                runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, uri)) }
            },
            onRetryQueuedVisit = { vm.retryQueuedVisit(it) },
            onRemoveQueuedVisit = { vm.removeQueuedVisit(it) },
        )

        SalesLeadScreenMode.RECORD_VISIT -> {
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

private fun leadStatusLabel(status: String, s: SalesLeadsStrings): String = when (status.lowercase()) {
    "new" -> s.statusNew
    "onboarding_in_progress" -> s.statusOnboardingInProgress
    "kyc_submitted" -> s.statusKycSubmitted
    "approved" -> s.statusApproved
    "rejected" -> s.statusRejected
    "not_interested" -> s.statusNotInterested
    else -> status
}

private fun leadStatusKind(status: String): KitStatus = when (status.lowercase()) {
    "approved" -> KitStatus.Success
    "rejected", "not_interested" -> KitStatus.Failed
    "kyc_submitted", "onboarding_in_progress" -> KitStatus.Info
    else -> KitStatus.Pending
}

private fun leadOutcomeLabel(outcome: String, s: SalesLeadsStrings): String = when (outcome.lowercase()) {
    "onboarding" -> s.outcomeOnboarding
    "not_interested" -> s.outcomeNotInterested
    else -> s.outcomeProspect
}

private fun leadTypeLabel(type: String, s: SalesLeadsStrings): String =
    if (type.lowercase() == "merchant") s.typeMerchant else s.typeAgent

@Composable
fun SalesLeadsListScreen(
    state: SalesLeadsUiState,
    canCreate: Boolean,
    strings: SalesMessageSet,
    onBack: () -> Unit,
    onRefresh: () -> Unit,
    onSelectTab: (SalesLeadsTab) -> Unit,
    onSetFilters: (String?, String, String) -> Unit,
    onApplyFilters: () -> Unit,
    onClearFilters: () -> Unit,
    onLoadMore: () -> Unit,
    onUpdateSearchRmn: (String) -> Unit,
    onUpdateSearchDate: (String) -> Unit,
    onRunSearch: () -> Unit,
    onNewLead: () -> Unit,
    onOpenLead: (String) -> Unit,
    onRetryQueued: (String) -> Unit,
    onEditQueued: (String) -> Unit,
    onDiscardQueued: (String) -> Unit,
    onRetryQueuedVisit: (String) -> Unit = {},
    onRemoveQueuedVisit: (String) -> Unit = {},
    onDismissBanner: () -> Unit,
) {
    val s = strings.leads
    val colors = KitTheme.colors
    BackHandler(onBack = onBack)

    Scaffold(
        modifier = Modifier
            .fillMaxSize()
            .safeDrawingPadding()
            .testTag("sales-leads-screen"),
        containerColor = colors.background,
        topBar = {
            KitTopAppBar(
                title = s.listTitle,
                onBack = onBack,
                backContentDescription = strings.attendance.back,
                actions = {
                    IconButton(
                        onClick = onRefresh,
                        modifier = Modifier
                            .defaultMinSize(minWidth = 48.dp, minHeight = 48.dp)
                            .testTag("sales-leads-refresh"),
                    ) {
                        Icon(Icons.Filled.Refresh, contentDescription = strings.attendance.refresh)
                    }
                },
            )
        },
        floatingActionButton = {
            if (canCreate) {
                FloatingActionButton(
                    onClick = onNewLead,
                    containerColor = colors.primary,
                    contentColor = colors.onPrimary,
                    modifier = Modifier.testTag("sales-leads-fab-new"),
                ) {
                    Icon(Icons.Filled.Add, contentDescription = s.newLeadButton)
                }
            }
        },
    ) { innerPadding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding),
        ) {
            TabRow(selectedTabIndex = state.tab.ordinal) {
                Tab(
                    selected = state.tab == SalesLeadsTab.ALL,
                    onClick = { onSelectTab(SalesLeadsTab.ALL) },
                    text = { Text(s.listTabLabel) },
                    modifier = Modifier
                        .defaultMinSize(minHeight = 48.dp)
                        .testTag("sales-leads-tab-all"),
                )
                Tab(
                    selected = state.tab == SalesLeadsTab.SEARCH,
                    onClick = { onSelectTab(SalesLeadsTab.SEARCH) },
                    text = { Text(s.searchTabLabel) },
                    modifier = Modifier
                        .defaultMinSize(minHeight = 48.dp)
                        .testTag("sales-leads-tab-search"),
                )
            }

            Column(
                modifier = Modifier
                    .fillMaxSize()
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
                            .testTag("sales-leads-banner"),
                    )
                }

                when (state.tab) {
                    SalesLeadsTab.ALL -> {
                        // Offline queued leads for this employee only
                        if (state.queuedLeads.isNotEmpty()) {
                            Text(s.queueHeading, style = KitTheme.type.sectionTitle, color = colors.textPrimary)
                            state.queuedLeads.forEach { q ->
                                QueuedLeadCard(
                                    lead = q,
                                    strings = s,
                                    onRetry = { onRetryQueued(q.localId) },
                                    onEdit = { onEditQueued(q.localId) },
                                    onDiscard = { onDiscardQueued(q.localId) },
                                )
                            }
                        }

                        // Offline queued/expired/refused visits for this employee
                        if (state.queuedVisits.isNotEmpty()) {
                            QueuedVisitsSection(
                                visits = state.queuedVisits,
                                strings = strings.visits,
                                onRetry = onRetryQueuedVisit,
                                onRemove = onRemoveQueuedVisit,
                            )
                        }

                        // Status filter chips
                        val statuses = listOf(
                            null to s.filterAllStatuses,
                            "new" to s.statusNew,
                            "onboarding_in_progress" to s.statusOnboardingInProgress,
                            "kyc_submitted" to s.statusKycSubmitted,
                            "approved" to s.statusApproved,
                            "rejected" to s.statusRejected,
                            "not_interested" to s.statusNotInterested,
                        )
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .horizontalScroll(rememberScrollState()),
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            statuses.forEach { (value, label) ->
                                FilterChip(
                                    selected = state.filterStatus == value,
                                    onClick = { onSetFilters(value, state.filterFromDate, state.filterToDate) },
                                    label = { Text(label) },
                                    modifier = Modifier.testTag("sales-leads-filter-status-${value ?: "all"}"),
                                )
                            }
                        }

                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            KitTextField(
                                value = state.filterFromDate,
                                onValueChange = { onSetFilters(state.filterStatus, it, state.filterToDate) },
                                label = s.filterFromDate,
                                modifier = Modifier
                                    .weight(1f)
                                    .testTag("sales-leads-filter-from"),
                            )
                            KitTextField(
                                value = state.filterToDate,
                                onValueChange = { onSetFilters(state.filterStatus, state.filterFromDate, it) },
                                label = s.filterToDate,
                                modifier = Modifier
                                    .weight(1f)
                                    .testTag("sales-leads-filter-to"),
                            )
                        }

                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            KitButton(
                                label = s.filterApply,
                                onClick = onApplyFilters,
                                variant = KitButtonVariant.Secondary,
                                modifier = Modifier
                                    .weight(1f)
                                    .defaultMinSize(minHeight = 48.dp)
                                    .testTag("sales-leads-filter-apply"),
                            )
                            KitButton(
                                label = s.filterClear,
                                onClick = onClearFilters,
                                variant = KitButtonVariant.Outline,
                                modifier = Modifier
                                    .weight(1f)
                                    .defaultMinSize(minHeight = 48.dp)
                                    .testTag("sales-leads-filter-clear"),
                            )
                        }

                        when {
                            state.isListLoading -> {
                                Box(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(vertical = 32.dp)
                                        .testTag("sales-leads-loading"),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    CircularProgressIndicator()
                                }
                            }
                            state.listError != null && state.items.isEmpty() -> {
                                KitErrorState(
                                    title = s.loadFailed,
                                    message = state.listError,
                                    retryLabel = strings.retryButton,
                                    onRetry = onRefresh,
                                    modifier = Modifier.testTag("sales-leads-error"),
                                )
                            }
                            state.items.isEmpty() -> {
                                KitEmptyState(
                                    title = s.emptyTitle,
                                    description = s.emptyMessage,
                                    modifier = Modifier.testTag("sales-leads-empty"),
                                )
                            }
                            else -> {
                                state.items.forEach { item ->
                                    LeadSummaryCard(
                                        id = item.id,
                                        shopName = item.shopName,
                                        customerName = item.customerName,
                                        rmnMasked = item.rmnMasked,
                                        city = item.city,
                                        status = item.status.name.lowercase(),
                                        ownerName = item.ownerName,
                                        strings = s,
                                        onClick = { onOpenLead(item.id) },
                                    )
                                }
                                if (state.canLoadMore) {
                                    KitButton(
                                        label = s.loadMore,
                                        onClick = onLoadMore,
                                        loading = state.isListLoadingMore,
                                        enabled = !state.isListLoadingMore,
                                        variant = KitButtonVariant.Secondary,
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .defaultMinSize(minHeight = 48.dp)
                                            .testTag("sales-leads-load-more"),
                                    )
                                }
                            }
                        }
                    }

                    SalesLeadsTab.SEARCH -> {
                        KitAlertBanner(
                            severity = KitAlertSeverity.Info,
                            message = s.searchHintBanner,
                            modifier = Modifier
                                .fillMaxWidth()
                                .testTag("sales-leads-search-note"),
                        )
                        KitTextField(
                            value = state.searchRmn,
                            onValueChange = onUpdateSearchRmn,
                            label = s.searchRmnLabel,
                            placeholder = s.searchRmnHint,
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                            modifier = Modifier
                                .fillMaxWidth()
                                .testTag("sales-leads-search-rmn"),
                        )
                        KitTextField(
                            value = state.searchDate,
                            onValueChange = onUpdateSearchDate,
                            label = s.searchDateLabel,
                            placeholder = s.searchDateHint,
                            modifier = Modifier
                                .fillMaxWidth()
                                .testTag("sales-leads-search-date"),
                        )
                        if (state.searchError != null) {
                            Text(
                                text = state.searchError,
                                style = KitTheme.type.caption,
                                color = colors.error,
                                modifier = Modifier.testTag("sales-leads-search-error"),
                            )
                        }
                        KitButton(
                            label = s.searchButton,
                            onClick = onRunSearch,
                            loading = state.isSearching,
                            enabled = !state.isSearching,
                            variant = KitButtonVariant.Primary,
                            modifier = Modifier
                                .fillMaxWidth()
                                .defaultMinSize(minHeight = 48.dp)
                                .testTag("sales-leads-search-submit"),
                        )
                        if (state.searchHasRun && !state.isSearching && state.searchResults.isEmpty() && state.searchError == null) {
                            KitEmptyState(
                                title = s.emptyTitle,
                                description = s.searchEmptyMessage,
                                modifier = Modifier.testTag("sales-leads-search-empty"),
                            )
                        }
                        state.searchResults.forEach { item ->
                            LeadSummaryCard(
                                id = item.id,
                                shopName = item.shopName,
                                customerName = item.customerName,
                                rmnMasked = item.rmnMasked,
                                city = item.city,
                                status = item.status.name.lowercase(),
                                ownerName = item.ownerName,
                                strings = s,
                                onClick = { onOpenLead(item.id) },
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun QueuedLeadCard(
    lead: QueuedLead,
    strings: SalesLeadsStrings,
    onRetry: () -> Unit,
    onEdit: () -> Unit,
    onDiscard: () -> Unit,
) {
    val stateLabel = when (lead.state) {
        QueuedLeadState.WAITING -> strings.queueStateWaiting
        QueuedLeadState.SENDING -> strings.queueStateSending
        QueuedLeadState.SENT -> strings.queueStateSent
        QueuedLeadState.NEEDS_ATTENTION -> strings.queueStateNeedsAttention
    }
    val statusKind = when (lead.state) {
        QueuedLeadState.SENT -> KitStatus.Success
        QueuedLeadState.NEEDS_ATTENTION -> KitStatus.Failed
        QueuedLeadState.SENDING -> KitStatus.Info
        QueuedLeadState.WAITING -> KitStatus.Pending
    }
    KitCard(
        modifier = Modifier
            .fillMaxWidth()
            .testTag("sales-lead-queue-${lead.localId}"),
    ) {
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
                    text = lead.draft.shopName.ifBlank { strings.formCreateTitle },
                    style = KitTheme.type.sectionTitle,
                    color = KitTheme.colors.textPrimary,
                )
                KitStatusPill(status = statusKind, label = stateLabel)
            }
            if (!lead.errorMessage.isNullOrBlank()) {
                Text(
                    text = lead.errorMessage,
                    style = KitTheme.type.caption,
                    color = KitTheme.colors.error,
                )
            }
            if (lead.state != QueuedLeadState.SENT) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    if (lead.state == QueuedLeadState.NEEDS_ATTENTION) {
                        KitButton(
                            label = strings.queueOpenEditButton,
                            onClick = onEdit,
                            variant = KitButtonVariant.Primary,
                            modifier = Modifier
                                .weight(1f)
                                .defaultMinSize(minHeight = 48.dp)
                                .testTag("sales-lead-queue-edit-${lead.localId}"),
                        )
                    } else {
                        KitButton(
                            label = strings.queueRetryButton,
                            onClick = onRetry,
                            variant = KitButtonVariant.Secondary,
                            modifier = Modifier
                                .weight(1f)
                                .defaultMinSize(minHeight = 48.dp)
                                .testTag("sales-lead-queue-retry-${lead.localId}"),
                        )
                    }
                    KitButton(
                        label = strings.queueDiscardButton,
                        onClick = onDiscard,
                        variant = KitButtonVariant.Outline,
                        modifier = Modifier
                            .weight(1f)
                            .defaultMinSize(minHeight = 48.dp)
                            .testTag("sales-lead-queue-discard-${lead.localId}"),
                    )
                }
            }
        }
    }
}

@Composable
private fun LeadSummaryCard(
    id: String,
    shopName: String,
    customerName: String,
    rmnMasked: String,
    city: String,
    status: String,
    ownerName: String,
    strings: SalesLeadsStrings,
    onClick: () -> Unit,
) {
    KitCard(
        modifier = Modifier
            .fillMaxWidth()
            .testTag("sales-lead-row-$id"),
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
                    text = shopName,
                    style = KitTheme.type.sectionTitle,
                    color = KitTheme.colors.textPrimary,
                    modifier = Modifier.weight(1f),
                )
                KitStatusPill(
                    status = leadStatusKind(status),
                    label = leadStatusLabel(status, strings),
                )
            }
            Text(
                text = "$customerName · $rmnMasked",
                style = KitTheme.type.body,
                color = KitTheme.colors.textSecondary,
            )
            Text(
                text = "$city · $ownerName",
                style = KitTheme.type.caption,
                color = KitTheme.colors.textSecondary,
            )
        }
    }
}

@Composable
fun SalesLeadFormScreen(
    state: SalesLeadsUiState,
    isEdit: Boolean,
    rmnLocked: Boolean,
    strings: SalesMessageSet,
    onBack: () -> Unit,
    onTakePhoto: () -> Unit,
    onUpdateDraft: ((LeadFormDraft) -> LeadFormDraft) -> Unit,
    onLookupPincode: () -> Unit,
    onRetryOptions: () -> Unit,
    onSubmit: () -> Unit,
    onConfirmDiscard: () -> Unit,
    onDismissDiscard: () -> Unit,
    onDismissBanner: () -> Unit,
    onDismissError: () -> Unit,
    canReadVisits: Boolean = false,
    canRecordVisit: Boolean = false,
    onRecordVisit: () -> Unit = {},
    onRetryVisits: () -> Unit = {},
    onLoadMoreVisits: () -> Unit = {},
    onLoadVisitPhoto: (String) -> Unit = {},
    onOpenMap: (Double, Double) -> Unit = { _, _ -> },
    onRetryQueuedVisit: (String) -> Unit = {},
    onRemoveQueuedVisit: (String) -> Unit = {},
) {
    val s = strings.leads
    val colors = KitTheme.colors
    val draft = state.draft
    val errors = state.fieldErrors
    BackHandler(enabled = !state.isSavingForm, onBack = onBack)

    Scaffold(
        modifier = Modifier
            .fillMaxSize()
            .safeDrawingPadding()
            .testTag("sales-lead-form-screen"),
        containerColor = colors.background,
        topBar = {
            KitTopAppBar(
                title = if (isEdit) s.formEditTitle else s.formCreateTitle,
                onBack = if (!state.isSavingForm) onBack else null,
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
            if (state.bannerMessage != null) {
                KitAlertBanner(
                    severity = if (state.bannerIsError) KitAlertSeverity.Error else KitAlertSeverity.Info,
                    message = state.bannerMessage,
                    actionLabel = strings.okButton,
                    onAction = onDismissBanner,
                    modifier = Modifier.fillMaxWidth(),
                )
            }

            if (!isEdit) {
                KitCard(
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("sales-lead-photo-card"),
                ) {
                    Column(
                        modifier = Modifier.padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Text(s.stepPhotoTitle, style = KitTheme.type.sectionTitle, color = colors.textPrimary)
                        Text(s.stepPhotoSubtitle, style = KitTheme.type.body, color = colors.textSecondary)
                        if (draft.photoMediaKey != null || draft.uploadedPhotoFileId != null) {
                            Text(
                                text = s.shopPhotoCapturedLabel,
                                style = KitTheme.type.bodyMedium,
                                color = colors.success,
                                modifier = Modifier.testTag("sales-lead-photo-captured"),
                            )
                        }
                        if (draft.latitude != null && draft.longitude != null) {
                            Text(
                                text = s.locationCapturedLabel(draft.latitude, draft.longitude),
                                style = KitTheme.type.caption,
                                color = colors.textSecondary,
                            )
                        }
                        errors["shopPhotoFileId"]?.let {
                            Text(it, style = KitTheme.type.caption, color = colors.error, modifier = Modifier.testTag("sales-lead-err-photo"))
                        }
                        errors["location"]?.let {
                            Text(it, style = KitTheme.type.caption, color = colors.error, modifier = Modifier.testTag("sales-lead-err-location"))
                        }
                        KitButton(
                            label = if (draft.photoMediaKey != null) s.retakeShopPhotoButton else s.takeShopPhotoButton,
                            onClick = onTakePhoto,
                            enabled = !state.isSavingForm,
                            variant = KitButtonVariant.Secondary,
                            modifier = Modifier
                                .fillMaxWidth()
                                .defaultMinSize(minHeight = 48.dp)
                                .testTag("sales-lead-photo-capture"),
                        )
                    }
                }
            }

            // Type
            Text(s.fieldCustomerType, style = KitTheme.type.sectionTitle, color = colors.textPrimary)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf("agent" to s.typeAgent, "merchant" to s.typeMerchant).forEach { (value, label) ->
                    FilterChip(
                        selected = draft.customerType == value,
                        onClick = { onUpdateDraft { it.copy(customerType = value) } },
                        label = { Text(label) },
                        modifier = Modifier.testTag("sales-lead-type-$value"),
                    )
                }
            }

            // Outcome
            Text(s.fieldOutcome, style = KitTheme.type.sectionTitle, color = colors.textPrimary)
            Row(
                modifier = Modifier.horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                listOf(
                    "prospect" to s.outcomeProspect,
                    "onboarding" to s.outcomeOnboarding,
                    "not_interested" to s.outcomeNotInterested,
                ).forEach { (value, label) ->
                    FilterChip(
                        selected = draft.outcome == value,
                        onClick = { onUpdateDraft { it.copy(outcome = value) } },
                        label = { Text(label) },
                        modifier = Modifier.testTag("sales-lead-outcome-$value"),
                    )
                }
            }

            KitTextField(
                value = draft.customerName,
                onValueChange = { v -> onUpdateDraft { it.copy(customerName = v) } },
                label = s.fieldCustomerName,
                error = errors["customerName"],
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("sales-lead-customer-name"),
            )
            KitTextField(
                value = draft.shopName,
                onValueChange = { v -> onUpdateDraft { it.copy(shopName = v) } },
                label = s.fieldShopName,
                error = errors["shopName"],
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("sales-lead-shop-name"),
            )
            KitTextField(
                value = draft.rmn,
                onValueChange = { v -> onUpdateDraft { it.copy(rmn = v.filter { c -> c.isDigit() }.take(10)) } },
                label = s.fieldRmn,
                error = errors["rmn"],
                enabled = !rmnLocked,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("sales-lead-rmn"),
            )
            KitTextField(
                value = draft.shopAddress,
                onValueChange = { v -> onUpdateDraft { it.copy(shopAddress = v) } },
                label = s.fieldShopAddress,
                error = errors["shopAddress"],
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("sales-lead-address"),
            )
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.Top,
            ) {
                KitTextField(
                    value = draft.pincode,
                    onValueChange = { v -> onUpdateDraft { it.copy(pincode = v.filter { c -> c.isDigit() }.take(6)) } },
                    label = s.fieldPincode,
                    error = errors["pincode"],
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                    modifier = Modifier
                        .weight(1f)
                        .testTag("sales-lead-pincode"),
                )
                KitButton(
                    label = if (state.isLookingUpAddress) s.lookupAddressLoading else s.lookupAddressButton,
                    onClick = onLookupPincode,
                    enabled = !state.isLookingUpAddress,
                    variant = KitButtonVariant.Outline,
                    modifier = Modifier
                        .padding(top = 6.dp)
                        .defaultMinSize(minHeight = 48.dp)
                        .testTag("sales-lead-pincode-lookup"),
                )
            }
            state.addressLookupMessage?.let {
                Text(it, style = KitTheme.type.caption, color = colors.textSecondary)
            }
            KitTextField(
                value = draft.city,
                onValueChange = { v -> onUpdateDraft { it.copy(city = v) } },
                label = s.fieldCity,
                error = errors["city"],
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("sales-lead-city"),
            )
            KitTextField(
                value = draft.district,
                onValueChange = { v -> onUpdateDraft { it.copy(district = v) } },
                label = s.fieldDistrict,
                error = errors["district"],
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("sales-lead-district"),
            )
            KitTextField(
                value = draft.state,
                onValueChange = { v -> onUpdateDraft { it.copy(state = v) } },
                label = s.fieldState,
                error = errors["state"],
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("sales-lead-state"),
            )

            // Options from server
            LeadOptionsSection(
                options = state.options,
                optionsError = state.optionsError,
                draft = draft,
                errors = errors,
                strings = s,
                retryLabel = strings.retryButton,
                onRetryOptions = onRetryOptions,
                onUpdateDraft = onUpdateDraft,
            )

            if (draft.outcome == "prospect" || draft.nextVisitDate.isNotBlank() || draft.nextVisitTime.isNotBlank()) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    KitTextField(
                        value = draft.nextVisitDate,
                        onValueChange = { v -> onUpdateDraft { it.copy(nextVisitDate = v) } },
                        label = s.fieldNextVisitDate,
                        error = errors["nextVisitAt"],
                        modifier = Modifier
                            .weight(1f)
                            .testTag("sales-lead-next-visit-date"),
                    )
                    KitTextField(
                        value = draft.nextVisitTime,
                        onValueChange = { v -> onUpdateDraft { it.copy(nextVisitTime = v) } },
                        label = s.fieldNextVisitTime,
                        modifier = Modifier
                            .weight(1f)
                            .testTag("sales-lead-next-visit-time"),
                    )
                }
            }

            KitTextField(
                value = draft.remarks,
                onValueChange = { v -> onUpdateDraft { it.copy(remarks = v) } },
                label = s.fieldRemarks,
                error = errors["remarks"],
                singleLine = false,
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("sales-lead-remarks"),
            )
            KitTextField(
                value = draft.email,
                onValueChange = { v -> onUpdateDraft { it.copy(email = v) } },
                label = s.fieldEmail,
                error = errors["email"],
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email),
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("sales-lead-email"),
            )
            KitTextField(
                value = draft.alternateMobile,
                onValueChange = { v -> onUpdateDraft { it.copy(alternateMobile = v.filter { c -> c.isDigit() }.take(10)) } },
                label = s.fieldAlternateMobile,
                error = errors["alternateMobile"],
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("sales-lead-alt-mobile"),
            )
            KitTextField(
                value = draft.competitor,
                onValueChange = { v -> onUpdateDraft { it.copy(competitor = v) } },
                label = s.fieldCompetitor,
                error = errors["competitor"],
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("sales-lead-competitor"),
            )

            KitButton(
                label = if (state.isSavingForm) s.savingLead else if (isEdit) s.saveChangesButton else s.submitLeadButton,
                onClick = onSubmit,
                enabled = !state.isSavingForm,
                loading = state.isSavingForm,
                variant = KitButtonVariant.Primary,
                size = KitButtonSize.Lg,
                modifier = Modifier
                    .fillMaxWidth()
                    .defaultMinSize(minHeight = 48.dp)
                    .testTag("sales-lead-submit"),
            )
        }
    }

    if (state.showDiscardDialog) {
        KitModalDialog(
            title = s.discardDialogTitle,
            onDismissRequest = onDismissDiscard,
            confirmLabel = s.discardDialogConfirm,
            onConfirm = onConfirmDiscard,
            dismissLabel = s.discardDialogCancel,
            onDismiss = onDismissDiscard,
            dismissible = true,
            modifier = Modifier.testTag("sales-lead-discard-dialog"),
        ) {
            Text(s.discardDialogMessage, style = KitTheme.type.body, color = colors.textPrimary)
        }
    }

    if (state.dialogErrorMessage != null) {
        KitModalDialog(
            title = state.dialogErrorTitle ?: s.formCreateTitle,
            onDismissRequest = onDismissError,
            confirmLabel = strings.okButton,
            onConfirm = onDismissError,
            dismissible = true,
        ) {
            Text(state.dialogErrorMessage, style = KitTheme.type.body, color = colors.textPrimary)
        }
    }
}

@Composable
private fun LeadOptionsSection(
    options: FieldLeadsOptionsResponse?,
    optionsError: String?,
    draft: LeadFormDraft,
    errors: Map<String, String>,
    strings: SalesLeadsStrings,
    retryLabel: String,
    onRetryOptions: () -> Unit,
    onUpdateDraft: ((LeadFormDraft) -> LeadFormDraft) -> Unit,
) {
    val colors = KitTheme.colors
    if (optionsError != null && options == null) {
        KitAlertBanner(
            severity = KitAlertSeverity.Warning,
            message = optionsError,
            actionLabel = retryLabel,
            onAction = onRetryOptions,
            modifier = Modifier.fillMaxWidth(),
        )
        return
    }
    if (options == null) return

    Text(strings.fieldBusinessType, style = KitTheme.type.sectionTitle, color = colors.textPrimary)
    Row(
        modifier = Modifier.horizontalScroll(rememberScrollState()),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        options.businessTypes.forEach { opt ->
            FilterChip(
                selected = draft.businessType == opt.value,
                onClick = { onUpdateDraft { it.copy(businessType = opt.value) } },
                label = { Text(opt.label) },
                modifier = Modifier.testTag("sales-lead-business-type-${opt.value}"),
            )
        }
    }
    errors["businessType"]?.let {
        Text(it, style = KitTheme.type.caption, color = colors.error)
    }

    Text(strings.fieldBusinessPotential, style = KitTheme.type.sectionTitle, color = colors.textPrimary)
    Row(
        modifier = Modifier.horizontalScroll(rememberScrollState()),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        options.businessPotentials.forEach { opt ->
            FilterChip(
                selected = draft.businessPotential == opt.value,
                onClick = { onUpdateDraft { it.copy(businessPotential = opt.value) } },
                label = { Text(opt.label) },
                modifier = Modifier.testTag("sales-lead-potential-${opt.value}"),
            )
        }
    }
    errors["businessPotential"]?.let {
        Text(it, style = KitTheme.type.caption, color = colors.error)
    }

    if (options.productsInterested.isNotEmpty()) {
        Text(strings.fieldProductsInterested, style = KitTheme.type.sectionTitle, color = colors.textPrimary)
        Row(
            modifier = Modifier.horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            options.productsInterested.forEach { opt ->
                val selected = opt.value in draft.productsInterested
                FilterChip(
                    selected = selected,
                    onClick = {
                        onUpdateDraft { d ->
                            val next = if (selected) d.productsInterested - opt.value else d.productsInterested + opt.value
                            d.copy(productsInterested = next)
                        }
                    },
                    label = { Text(opt.label) },
                    modifier = Modifier.testTag("sales-lead-product-${opt.value}"),
                )
            }
        }
    }
}

@Composable
fun SalesLeadDetailScreen(
    state: SalesLeadsUiState,
    currentEmployeeId: String = "",
    canCreate: Boolean,
    canRemap: Boolean,
    strings: SalesMessageSet,
    onBack: () -> Unit,
    onCall: (String) -> Unit,
    onStartOnboarding: () -> Unit = {},
    onConfirmCorrection: () -> Unit = {},
    onDismissCorrection: () -> Unit = {},
    onEdit: () -> Unit,
    onOpenNotInterested: () -> Unit,
    onDismissNotInterested: () -> Unit,
    onConfirmNotInterested: (String) -> Unit,
    onOpenReopen: () -> Unit,
    onDismissReopen: () -> Unit,
    onConfirmReopen: (String, String, String, String) -> Unit,
    onOpenRemap: () -> Unit,
    onDismissRemap: () -> Unit,
    onConfirmRemap: (String, String) -> Unit,
    onDismissBanner: () -> Unit,
    onDismissError: () -> Unit,
    canReadVisits: Boolean = false,
    canRecordVisit: Boolean = false,
    onRecordVisit: () -> Unit = {},
    onRetryVisits: () -> Unit = {},
    onLoadMoreVisits: () -> Unit = {},
    onLoadVisitPhoto: (String) -> Unit = {},
    onOpenMap: (Double, Double) -> Unit = { _, _ -> },
    onRetryQueuedVisit: (String) -> Unit = {},
    onRemoveQueuedVisit: (String) -> Unit = {},
) {
    val s = strings.leads
    val colors = KitTheme.colors
    BackHandler(onBack = onBack)

    Scaffold(
        modifier = Modifier
            .fillMaxSize()
            .safeDrawingPadding()
            .testTag("sales-lead-detail-screen"),
        containerColor = colors.background,
        topBar = {
            KitTopAppBar(
                title = s.detailTitle,
                onBack = onBack,
                backContentDescription = strings.attendance.back,
            )
        },
    ) { innerPadding ->
        Box(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
                .padding(horizontal = 16.dp, vertical = 12.dp),
        ) {
            when {
                state.isDetailLoading -> {
                    Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                        CircularProgressIndicator()
                    }
                }
                state.detailError != null && state.detail == null -> {
                    val offlineRow = state.selectedLeadRow
                    Column(
                        modifier = Modifier
                            .fillMaxSize()
                            .verticalScroll(rememberScrollState()),
                        verticalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        KitErrorState(
                            title = s.loadFailed,
                            message = state.detailError,
                            retryLabel = strings.retryButton,
                            onRetry = onBack,
                        )
                        if (offlineRow != null && canRecordVisit && !state.isTailReadOnly &&
                            offlineRow.status in SalesLeadsViewModel.OPEN_LEAD_STATUSES
                        ) {
                            KitCard(modifier = Modifier.fillMaxWidth()) {
                                Column(
                                    modifier = Modifier.padding(16.dp),
                                    verticalArrangement = Arrangement.spacedBy(8.dp),
                                ) {
                                    Text(
                                        text = offlineRow.shopName,
                                        style = KitTheme.type.sectionTitle,
                                        color = colors.textPrimary,
                                    )
                                    KitButton(
                                        label = strings.visits.recordVisitButton,
                                        onClick = onRecordVisit,
                                        variant = KitButtonVariant.Primary,
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .defaultMinSize(minHeight = 48.dp)
                                            .testTag("sales-lead-record-visit"),
                                    )
                                }
                            }
                        }
                        if (offlineRow != null) {
                            val pendingOffline = state.queuedVisits.filter {
                                it.draft.subjectType == "lead" && it.draft.subjectId == offlineRow.id
                            }
                            if (pendingOffline.isNotEmpty()) {
                                QueuedVisitsSection(
                                    visits = pendingOffline,
                                    strings = strings.visits,
                                    onRetry = onRetryQueuedVisit,
                                    onRemove = onRemoveQueuedVisit,
                                )
                            }
                        }
                    }
                }
                state.detail != null -> {
                    val d = state.detail
                    val bitmap = remember(state.detailPhotoBytes) {
                        state.detailPhotoBytes?.let { bytes ->
                            runCatching { BitmapFactory.decodeByteArray(bytes, 0, bytes.size)?.asImageBitmap() }.getOrNull()
                        }
                    }
                    val statusName = d.status.name.lowercase()
                    val isEditableStatus = statusName in setOf("new", "onboarding_in_progress", "rejected")

                    Column(
                        modifier = Modifier
                            .fillMaxSize()
                            .verticalScroll(rememberScrollState()),
                        verticalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        if (state.isTailReadOnly) {
                            KitAlertBanner(
                                severity = KitAlertSeverity.Warning,
                                message = s.detailTailReadOnlyBanner,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .testTag("sales-lead-detail-tail-banner"),
                            )
                        }
                        if (state.bannerMessage != null) {
                            KitAlertBanner(
                                severity = if (state.bannerIsError) KitAlertSeverity.Error else KitAlertSeverity.Success,
                                message = state.bannerMessage,
                                actionLabel = strings.okButton,
                                onAction = onDismissBanner,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .testTag("sales-lead-detail-banner"),
                            )
                        }
                        if (statusName == "rejected") {
                            val rejectionEvent = d.events.lastOrNull {
                                it.eventType.contains("reject", ignoreCase = true) ||
                                    it.toStatus?.equals("rejected", ignoreCase = true) == true
                            }
                            val decisionText = rejectionEvent?.remark?.takeIf { it.isNotBlank() }
                                ?: s.rejectedDecisionDefaultBody
                            KitAlertBanner(
                                severity = KitAlertSeverity.Warning,
                                title = s.rejectedDecisionTitle,
                                message = decisionText,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .testTag("sales-lead-rejected-notice"),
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
                                    Text(d.shopName, style = KitTheme.type.pageTitle, color = colors.textPrimary)
                                    KitStatusPill(leadStatusKind(statusName), leadStatusLabel(statusName, s))
                                }
                                Text(d.customerName, style = KitTheme.type.body, color = colors.textSecondary)
                                KitButton(
                                    label = s.actionCall,
                                    onClick = { onCall(d.rmn) },
                                    variant = KitButtonVariant.Primary,
                                    leadingIcon = Icons.Filled.Call,
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .defaultMinSize(minHeight = 48.dp)
                                        .testTag("sales-lead-action-call"),
                                )
                            }
                        }

                        KitCard(modifier = Modifier.fillMaxWidth()) {
                            Column(
                                modifier = Modifier.padding(16.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                Text(s.detailPhotoHeading, style = KitTheme.type.sectionTitle, color = colors.textPrimary)
                                if (bitmap != null) {
                                    Image(
                                        bitmap = bitmap,
                                        contentDescription = s.detailPhotoHeading,
                                        contentScale = ContentScale.Crop,
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .height(180.dp)
                                            .testTag("sales-lead-detail-photo"),
                                    )
                                } else {
                                    Text(s.detailPhotoUnavailable, style = KitTheme.type.body, color = colors.textSecondary)
                                }
                            }
                        }

                        val rows = buildList {
                            add(KitKeyValueRow(s.detailOwnerLabel, "${d.ownerName} (${d.ownerEmployeeCode})"))
                            add(KitKeyValueRow(s.detailTypeLabel, leadTypeLabel(d.customerType.name, s)))
                            add(KitKeyValueRow(s.detailOutcomeLabel, leadOutcomeLabel(d.outcome.name, s)))
                            add(KitKeyValueRow(s.detailMobileLabel, d.rmn))
                            d.alternateMobile?.takeIf { it.isNotBlank() }?.let { add(KitKeyValueRow(s.detailAltMobileLabel, it)) }
                            d.email?.takeIf { it.isNotBlank() }?.let { add(KitKeyValueRow(s.detailEmailLabel, it)) }
                            add(KitKeyValueRow(s.detailAddressLabel, "${d.shopAddress}, ${d.city}, ${d.district}, ${d.state} - ${d.pincode}"))
                            add(KitKeyValueRow(s.detailBusinessTypeLabel, d.businessTypeLabel.ifBlank { d.businessType }))
                            add(KitKeyValueRow(s.detailPotentialLabel, d.businessPotentialLabel.ifBlank { d.businessPotential }))
                            if (d.productsInterestedLabels.isNotEmpty()) {
                                add(KitKeyValueRow(s.detailProductsLabel, d.productsInterestedLabels.joinToString(", ")))
                            }
                            d.competitor?.takeIf { it.isNotBlank() }?.let { add(KitKeyValueRow(s.detailCompetitorLabel, it)) }
                            SalesDateTime.formatIstDateTime(d.nextVisitAt)?.let { add(KitKeyValueRow(s.detailNextVisitLabel, it)) }
                            d.remarks?.takeIf { it.isNotBlank() }?.let { add(KitKeyValueRow(s.detailRemarksLabel, it)) }
                        }
                        KitCard(modifier = Modifier.fillMaxWidth()) {
                            KitKeyValueList(rows = rows, modifier = Modifier.padding(16.dp))
                        }

                        if (!state.isTailReadOnly) {
                            val isOwner = currentEmployeeId.isNotBlank() && d.ownerEmployeeId == currentEmployeeId
                            val showStartOnboarding = canCreate && isOwner && statusName == "new"
                            val showContinueOnboarding = canCreate && isOwner && statusName == "onboarding_in_progress"
                            val showCorrectApplication = canCreate && isOwner && statusName == "rejected"
                            val isKnownCorrection = d.id in state.correctionLeadIds
                            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                if (showStartOnboarding || showContinueOnboarding || showCorrectApplication) {
                                    val buttonLabel = when {
                                        showCorrectApplication -> s.actionCorrectApplication
                                        showContinueOnboarding && isKnownCorrection -> s.actionContinueCorrection
                                        showContinueOnboarding -> s.actionContinueOnboarding
                                        else -> s.actionStartOnboarding
                                    }
                                    val buttonTag = when {
                                        showCorrectApplication -> "sales-lead-correct-application"
                                        showContinueOnboarding -> "sales-lead-continue-onboarding"
                                        else -> "sales-lead-start-onboarding"
                                    }
                                    KitButton(
                                        label = buttonLabel,
                                        onClick = onStartOnboarding,
                                        loading = state.isStartingOnboarding,
                                        enabled = !state.isStartingOnboarding && !state.isActionBusy,
                                        variant = KitButtonVariant.Primary,
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .defaultMinSize(minHeight = 48.dp)
                                            .testTag(buttonTag),
                                    )
                                }
                                if (canCreate && isEditableStatus) {
                                    KitButton(
                                        label = s.actionEdit,
                                        onClick = onEdit,
                                        enabled = !state.isActionBusy,
                                        variant = KitButtonVariant.Secondary,
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .defaultMinSize(minHeight = 48.dp)
                                            .testTag("sales-lead-action-edit"),
                                    )
                                    KitButton(
                                        label = s.actionNotInterested,
                                        onClick = onOpenNotInterested,
                                        enabled = !state.isActionBusy,
                                        variant = KitButtonVariant.Outline,
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .defaultMinSize(minHeight = 48.dp)
                                            .testTag("sales-lead-action-not-interested"),
                                    )
                                }
                                if (canCreate && statusName == "not_interested") {
                                    KitButton(
                                        label = s.actionReopen,
                                        onClick = onOpenReopen,
                                        enabled = !state.isActionBusy,
                                        variant = KitButtonVariant.Secondary,
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .defaultMinSize(minHeight = 48.dp)
                                            .testTag("sales-lead-action-reopen"),
                                    )
                                }
                                if (canRemap) {
                                    KitButton(
                                        label = s.actionRemap,
                                        onClick = onOpenRemap,
                                        enabled = !state.isActionBusy,
                                        variant = KitButtonVariant.Outline,
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .defaultMinSize(minHeight = 48.dp)
                                            .testTag("sales-lead-action-remap"),
                                    )
                                }
                                if (canRecordVisit && d.canRecordVisit && statusName in SalesLeadsViewModel.OPEN_LEAD_STATUSES) {
                                    KitButton(
                                        label = strings.visits.recordVisitButton,
                                        onClick = onRecordVisit,
                                        enabled = !state.isActionBusy,
                                        variant = KitButtonVariant.Secondary,
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .defaultMinSize(minHeight = 48.dp)
                                            .testTag("sales-lead-record-visit"),
                                    )
                                }
                            }
                        }

                        val pendingForLead = state.queuedVisits.filter {
                            it.draft.subjectType == "lead" && it.draft.subjectId == d.id
                        }
                        if (pendingForLead.isNotEmpty()) {
                            QueuedVisitsSection(
                                visits = pendingForLead,
                                strings = strings.visits,
                                onRetry = onRetryQueuedVisit,
                                onRemove = onRemoveQueuedVisit,
                            )
                        }

                        if (canReadVisits) {
                            VisitHistorySection(
                                state = state.visitHistory,
                                strings = strings.visits,
                                retryLabel = strings.retryButton,
                                openMapLabel = strings.joiners.actionOpenMap,
                                onRetry = onRetryVisits,
                                onLoadMore = onLoadMoreVisits,
                                onLoadPhoto = onLoadVisitPhoto,
                                onOpenMap = onOpenMap,
                            )
                        }

                        // History
                        KitCard(modifier = Modifier.fillMaxWidth()) {
                            Column(
                                modifier = Modifier.padding(16.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                Text(s.detailHistoryHeading, style = KitTheme.type.sectionTitle, color = colors.textPrimary)
                                if (d.events.isEmpty()) {
                                    Text(s.detailNoHistory, style = KitTheme.type.body, color = colors.textSecondary)
                                } else {
                                    d.events.forEachIndexed { idx, ev ->
                                        Column(
                                            modifier = Modifier.testTag("sales-lead-history-$idx"),
                                            verticalArrangement = Arrangement.spacedBy(2.dp),
                                        ) {
                                            Text(
                                                text = ev.eventType.replace('_', ' '),
                                                style = KitTheme.type.bodyMedium,
                                                color = colors.textPrimary,
                                            )
                                            ev.remark?.takeIf { it.isNotBlank() }?.let {
                                                Text(it, style = KitTheme.type.body, color = colors.textSecondary)
                                            }
                                            Text(
                                                text = SalesDateTime.formatIstDateTime(ev.createdAt) ?: ev.createdAt,
                                                style = KitTheme.type.caption,
                                                color = colors.textSecondary,
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    if (state.showNotInterestedDialog) {
        var remark by remember { mutableStateOf("") }
        KitModalDialog(
            title = s.notInterestedDialogTitle,
            onDismissRequest = onDismissNotInterested,
            confirmLabel = s.notInterestedConfirm,
            onConfirm = { if (remark.isNotBlank()) onConfirmNotInterested(remark) },
            dismissLabel = s.cancelButton,
            onDismiss = onDismissNotInterested,
            dismissible = true,
            modifier = Modifier.testTag("sales-lead-not-interested-dialog"),
        ) {
            KitTextField(
                value = remark,
                onValueChange = { remark = it },
                label = s.notInterestedRemarkLabel,
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("sales-lead-not-interested-remark"),
            )
        }
    }

    if (state.showReopenDialog) {
        var outcome by remember { mutableStateOf("prospect") }
        var date by remember { mutableStateOf("") }
        var time by remember { mutableStateOf("10:00") }
        var remark by remember { mutableStateOf("") }
        KitModalDialog(
            title = s.reopenDialogTitle,
            onDismissRequest = onDismissReopen,
            confirmLabel = s.reopenConfirm,
            onConfirm = { onConfirmReopen(outcome, date, time, remark) },
            dismissLabel = s.cancelButton,
            onDismiss = onDismissReopen,
            dismissible = true,
            modifier = Modifier.testTag("sales-lead-reopen-dialog"),
        ) {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    FilterChip(
                        selected = outcome == "prospect",
                        onClick = { outcome = "prospect" },
                        label = { Text(s.outcomeProspect) },
                    )
                    FilterChip(
                        selected = outcome == "onboarding",
                        onClick = { outcome = "onboarding" },
                        label = { Text(s.outcomeOnboarding) },
                    )
                }
                if (outcome == "prospect") {
                    KitTextField(value = date, onValueChange = { date = it }, label = s.fieldNextVisitDate)
                    KitTextField(value = time, onValueChange = { time = it }, label = s.fieldNextVisitTime)
                }
                KitTextField(value = remark, onValueChange = { remark = it }, label = s.fieldRemarks)
            }
        }
    }

    if (state.showRemapDialog) {
        var selectedId by remember { mutableStateOf("") }
        var remark by remember { mutableStateOf("") }
        KitModalDialog(
            title = s.remapDialogTitle,
            onDismissRequest = onDismissRemap,
            confirmLabel = s.remapConfirm,
            onConfirm = { if (selectedId.isNotBlank() && remark.isNotBlank()) onConfirmRemap(selectedId, remark) },
            dismissLabel = s.cancelButton,
            onDismiss = onDismissRemap,
            dismissible = true,
            modifier = Modifier.testTag("sales-lead-remap-dialog"),
        ) {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                if (state.isTeamLoading) {
                    Text(s.remapLoadingTeam, style = KitTheme.type.body)
                } else if (state.teamError != null) {
                    Text(state.teamError, style = KitTheme.type.body, color = colors.error)
                } else {
                    Text(s.remapSelectEmployee, style = KitTheme.type.sectionTitle)
                    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        state.teamMembers.forEach { member ->
                            FilterChip(
                                selected = selectedId == member.employeeId,
                                onClick = { selectedId = member.employeeId },
                                label = { Text("${member.name} (${member.employeeCode})") },
                                modifier = Modifier.testTag("sales-lead-remap-emp-${member.employeeId}"),
                            )
                        }
                    }
                }
                KitTextField(
                    value = remark,
                    onValueChange = { remark = it },
                    label = s.remapRemarkLabel,
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("sales-lead-remap-remark"),
                )
            }
        }
    }

    state.pendingCorrectionPreview?.let { preview ->
        KitModalDialog(
            title = s.correctionsDialogTitle,
            onDismissRequest = onDismissCorrection,
            confirmLabel = s.correctionsDialogContinue,
            onConfirm = onConfirmCorrection,
            dismissLabel = s.cancelButton,
            onDismiss = onDismissCorrection,
            dismissible = true,
            modifier = Modifier.testTag("sales-lead-corrections-dialog"),
        ) {
            Column(
                modifier = Modifier.verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Text(
                    text = s.correctionsDialogSubtitle,
                    style = KitTheme.type.body,
                    color = colors.textSecondary,
                )
                preview.items.forEachIndexed { idx, item ->
                    KitCard(
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("sales-lead-correction-item-$idx"),
                    ) {
                        Column(
                            modifier = Modifier.padding(12.dp),
                            verticalArrangement = Arrangement.spacedBy(4.dp),
                        ) {
                            Text(
                                text = item.itemLabel,
                                style = KitTheme.type.sectionTitle,
                                color = colors.textPrimary,
                            )
                            item.fieldLabel?.let { field ->
                                Text(
                                    text = field,
                                    style = KitTheme.type.caption,
                                    color = colors.textSecondary,
                                )
                            }
                            if (item.reasonText.isNotBlank()) {
                                Text(
                                    text = item.reasonText,
                                    style = KitTheme.type.body,
                                    color = colors.textPrimary,
                                )
                            }
                            item.remark?.let { remark ->
                                Text(
                                    text = s.correctionRemarkLabel(remark),
                                    style = KitTheme.type.body,
                                    color = colors.textSecondary,
                                )
                            }
                        }
                    }
                }
            }
        }
    }

    if (state.dialogErrorMessage != null) {
        KitModalDialog(
            title = state.dialogErrorTitle ?: s.detailTitle,
            onDismissRequest = onDismissError,
            confirmLabel = strings.okButton,
            onConfirm = onDismissError,
            dismissible = true,
        ) {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(state.dialogErrorMessage, style = KitTheme.type.body, color = colors.textPrimary)
                state.dialogErrorRequestId?.let { ref ->
                    Text("${strings.requestIdPrefix} $ref", style = KitTheme.type.caption, color = colors.textSecondary)
                }
            }
        }
    }
}
