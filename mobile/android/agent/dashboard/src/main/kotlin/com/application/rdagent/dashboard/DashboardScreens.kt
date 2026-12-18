package com.application.rdagent.dashboard

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.List
import androidx.compose.material.icons.filled.AccountBox
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.AddCircle
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.Call
import androidx.compose.material.icons.filled.DateRange
import androidx.compose.material.icons.filled.ExitToApp
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.Info
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.Menu
import androidx.compose.material.icons.filled.Notifications
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.Phone
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Send
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.Share
import androidx.compose.material.icons.filled.ShoppingCart
import androidx.compose.material.icons.filled.Star
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.application.rdagent.common.BiometricState
import com.application.rdagent.common.api.generated.AppGetHomeResponseNoticesItemSeverity
import com.application.rdagent.common.api.generated.AppGetProfileTermsResponseDocumentsItem
import com.application.rdagent.common.api.generated.AppGetProfileTermsResponseDocumentsItemDocument
import com.application.rdagent.common.api.generated.AppGetWalletStatementResponseItemsItem
import com.application.rdagent.common.api.generated.AppGetWalletStatementResponseItemsItemDirection
import com.application.rdagent.common.api.generated.AppListTransactionsResponseItemsItem
import com.application.rdagent.common.ui.AgentOutcomeDialog
import com.application.rdagent.common.ui.MaskedBalance
import com.application.rdagent.common.ui.ReceiptStatus
import com.application.rdagent.common.ui.ReportList
import com.application.rdagent.common.ui.SupportDetails
import com.application.rdagent.common.ui.createReceiptImageUri
import com.application.rdagent.common.ui.formatRupees
import com.application.rdagent.common.ui.shareReceipt
import com.application.rdagent.common.ui.ReceiptScreen as CommonReceiptScreen
import dev.rd.kit.ui.components.KitAlertBanner
import dev.rd.kit.ui.components.KitAlertSeverity
import dev.rd.kit.ui.components.KitBottomSheet
import dev.rd.kit.ui.components.KitButton
import dev.rd.kit.ui.components.KitButtonSize
import dev.rd.kit.ui.components.KitButtonVariant
import dev.rd.kit.ui.components.KitCard
import dev.rd.kit.ui.components.KitDivider
import dev.rd.kit.ui.components.KitEmptyState
import dev.rd.kit.ui.components.KitErrorState
import dev.rd.kit.ui.components.KitKeyValueList
import dev.rd.kit.ui.components.KitKeyValueRow
import dev.rd.kit.ui.components.KitModalDialog
import dev.rd.kit.ui.components.KitSegmentedTabs
import dev.rd.kit.ui.components.KitSelect
import dev.rd.kit.ui.components.KitSkeletonCard
import dev.rd.kit.ui.components.KitStatus
import dev.rd.kit.ui.components.KitStatusPill
import dev.rd.kit.ui.components.KitSwitch
import dev.rd.kit.ui.components.KitTextField
import dev.rd.kit.ui.components.KitTopAppBar
import dev.rd.kit.ui.theme.KitTheme
import kotlinx.coroutines.launch

private fun serviceIcon(code: String): ImageVector = when (code) {
    "recharge" -> Icons.Filled.Phone
    "bbps" -> Icons.AutoMirrored.Filled.List
    "bc", "dmt" -> Icons.Filled.Send
    "settlement" -> Icons.Filled.AccountBox
    "aeps" -> Icons.Filled.Person
    "upi" -> Icons.Filled.Star
    "pg" -> Icons.Filled.ShoppingCart
    "insurance" -> Icons.Filled.Info
    "cms" -> Icons.Filled.Call
    "network" -> Icons.Filled.Share
    "credit" -> Icons.Filled.AddCircle
    else -> Icons.Filled.Menu
}

private fun ReceiptStatus.toKitStatus(): KitStatus = when (this) {
    ReceiptStatus.SUCCESS -> KitStatus.Success
    ReceiptStatus.PENDING -> KitStatus.Pending
    ReceiptStatus.FAILED -> KitStatus.Failed
}

private fun ReceiptStatus.displayLabel(): String = when (this) {
    ReceiptStatus.SUCCESS -> "Successful"
    ReceiptStatus.PENDING -> "Pending"
    ReceiptStatus.FAILED -> "Failed"
}

private fun copyToClipboard(context: Context, text: String) {
    val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager ?: return
    cm.setPrimaryClip(ClipData.newPlainText("support", text))
}

@Composable
private fun DashboardTopBar(
    title: String,
    onBack: (() -> Unit)?,
    onRefresh: (() -> Unit)? = null,
    extraAction: (@Composable () -> Unit)? = null,
    frameActions: (@Composable () -> Unit)? = null,
    leadingAction: (@Composable () -> Unit)? = null,
) {
    val colors = KitTheme.colors
    if (onBack == null && leadingAction != null) {
        Surface(color = colors.surface, modifier = Modifier.fillMaxWidth()) {
            Column {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .statusBarsPadding()
                        .padding(horizontal = KitTheme.spacing.sm, vertical = KitTheme.spacing.xs),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    leadingAction()
                    Spacer(modifier = Modifier.width(KitTheme.spacing.xs))
                    Text(
                        text = title,
                        style = KitTheme.type.sectionTitle,
                        color = colors.textPrimary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f).semantics { heading() },
                    )
                    if (extraAction != null) extraAction()
                    if (onRefresh != null) {
                        IconButton(
                            onClick = onRefresh,
                            modifier = Modifier.testTag("dashboard-refresh"),
                        ) {
                            Icon(
                                imageVector = Icons.Filled.Refresh,
                                contentDescription = DashboardStrings.refreshLabel,
                                tint = colors.textSecondary,
                            )
                        }
                    }
                    if (frameActions != null) frameActions()
                }
                KitDivider()
            }
        }
    } else {
        KitTopAppBar(
            title = title,
            onBack = onBack,
            backContentDescription = DashboardStrings.backLabel,
            actions = {
                if (extraAction != null) extraAction()
                if (onRefresh != null) {
                    IconButton(
                        onClick = onRefresh,
                        modifier = Modifier.testTag("dashboard-refresh"),
                    ) {
                        Icon(
                            imageVector = Icons.Filled.Refresh,
                            contentDescription = DashboardStrings.refreshLabel,
                            tint = colors.textSecondary,
                        )
                    }
                }
                if (frameActions != null) frameActions()
            },
        )
    }
}

@Composable
private fun ErrorOutcomeHost(
    error: UiError?,
    agentCode: String?,
    onDismiss: () -> Unit,
) {
    if (error == null) return
    val context = LocalContext.current
    AgentOutcomeDialog(
        status = ReceiptStatus.FAILED,
        title = DashboardStrings.errorTitle,
        message = error.message,
        closeLabel = DashboardStrings.closeLabel,
        onClose = onDismiss,
        support = SupportDetails(
            agentCode = agentCode,
            requestId = error.requestId,
        ),
        onCopySupport = { text -> copyToClipboard(context, text) },
    )
}

// ---------------------------------------------------------------------------
// Home
// ---------------------------------------------------------------------------

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun HomeScreen(
    state: HomeUiState,
    enabledServiceCodes: List<String>,
    agentCode: String?,
    onBack: (() -> Unit)?,
    onRefresh: () -> Unit,
    onSelectRecentFilter: (RecentFilter) -> Unit,
    onOpenService: (String) -> Unit,
    onOpenStatement: () -> Unit,
    onOpenReports: () -> Unit,
    onOpenReceipt: (String) -> Unit,
    onDismissOutcome: () -> Unit,
    sessionLocked: Boolean = false,
    frameActions: (@Composable () -> Unit)? = null,
    onOpenDrawer: (() -> Unit)? = null,
    brandLogo: (@Composable () -> Unit)? = null,
) {
    val colors = KitTheme.colors
    val spacing = KitTheme.spacing

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.background)
            .testTag("home-screen"),
    ) {
        DashboardTopBar(
            title = DashboardStrings.homeTitle,
            onBack = onBack,
            frameActions = frameActions,
            onRefresh = onRefresh,
            leadingAction = if (onOpenDrawer != null || brandLogo != null) {
                {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        if (onOpenDrawer != null) {
                            IconButton(
                                onClick = onOpenDrawer,
                                modifier = Modifier.testTag("home-drawer-button"),
                            ) {
                                Icon(
                                    imageVector = Icons.Filled.Menu,
                                    contentDescription = "Open menu",
                                    tint = colors.textPrimary,
                                )
                            }
                        }
                        if (brandLogo != null) {
                            brandLogo()
                            Spacer(modifier = Modifier.width(spacing.xs))
                        }
                    }
                }
            } else {
                null
            },
        )

        PullToRefreshBox(
            isRefreshing = state.refreshing,
            onRefresh = onRefresh,
            modifier = Modifier.weight(1f),
        ) {
            LazyColumn(
                modifier = Modifier
                    .fillMaxSize()
                    .testTag("home-list"),
                contentPadding = PaddingValues(spacing.lg),
                verticalArrangement = Arrangement.spacedBy(spacing.lg),
            ) {
                // Hero wallet + Today summary card
                item(key = "hero") {
                    KitCard(modifier = Modifier.fillMaxWidth().testTag("home-hero-card")) {
                        Text(
                            text = istGreeting(),
                            style = KitTheme.type.caption,
                            color = colors.textSecondary,
                        )
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Column(
                                modifier = Modifier.weight(1f),
                                verticalArrangement = Arrangement.spacedBy(spacing.xxs),
                            ) {
                                Text(
                                    text = DashboardStrings.walletBalance,
                                    style = KitTheme.type.small,
                                    color = colors.textSecondary,
                                )
                                val walletAmount = state.wallet?.available ?: state.wallet?.balance
                                MaskedBalance(
                                    amountPaise = walletAmount,
                                    onRefresh = onRefresh,
                                    refreshing = state.refreshing,
                                    loading = state.loading,
                                    sessionLocked = sessionLocked,
                                    heldPaise = state.wallet?.held,
                                    textStyle = KitTheme.type.numeric,
                                    modifier = Modifier.testTag("home-wallet-balance"),
                                )
                            }
                            if ("credit" in enabledServiceCodes) {
                                KitButton(
                                    label = DashboardStrings.addMoney,
                                    onClick = { onOpenService("credit") },
                                    size = KitButtonSize.Sm,
                                    leadingIcon = Icons.Filled.Add,
                                    modifier = Modifier.testTag("home-add-money"),
                                )
                            }
                        }

                        KitDivider()

                        val today = state.summary?.today
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(spacing.sm),
                        ) {
                            SummaryStatBox(
                                label = DashboardStrings.todayVolume,
                                value = if (today != null) formatRupees(today.volume) else "—",
                                modifier = Modifier.weight(1f).testTag("home-today-volume"),
                            )
                            SummaryStatBox(
                                label = DashboardStrings.transactionsToday,
                                value = today?.count?.toString() ?: "—",
                                modifier = Modifier.weight(1f).testTag("home-today-count"),
                            )
                        }

                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(spacing.sm),
                        ) {
                            KitButton(
                                label = DashboardStrings.todaysStatement,
                                onClick = onOpenStatement,
                                variant = KitButtonVariant.Outline,
                                size = KitButtonSize.Sm,
                                modifier = Modifier.weight(1f).testTag("home-open-statement"),
                            )
                            KitButton(
                                label = DashboardStrings.reportsTitle,
                                onClick = onOpenReports,
                                variant = KitButtonVariant.Outline,
                                size = KitButtonSize.Sm,
                                modifier = Modifier.weight(1f).testTag("home-open-reports"),
                            )
                        }
                    }
                }

                // Poster carousel: BFF home banners + bundled starter posters (DR3, AU3)
                item(key = "posters") {
                    val serverBanners = state.home?.banners.orEmpty().map { b ->
                        PosterItem(
                            id = "banner-${b.id}",
                            title = b.title,
                            body = b.body,
                            link = b.linkRoute,
                        )
                    }
                    PosterCarousel(
                        items = serverBanners + bundledStarterPosters(),
                    )
                }

                // Error banner (when data missing)
                if (state.error != null && state.wallet == null && state.summary == null) {
                    item(key = "home-error") {
                        KitErrorState(
                            title = DashboardStrings.errorTitle,
                            message = state.error.message,
                            retryLabel = DashboardStrings.retryLabel,
                            onRetry = onRefresh,
                            modifier = Modifier.testTag("home-error-state"),
                        )
                    }
                }

                // Service shortcuts grid (4 columns)
                val shortcuts = enabledServiceCodes.filter { it != "dashboard" }
                if (shortcuts.isNotEmpty()) {
                    item(key = "shortcuts") {
                        Column(verticalArrangement = Arrangement.spacedBy(spacing.sm)) {
                            Text(
                                text = DashboardStrings.servicesTitle,
                                style = KitTheme.type.sectionTitle,
                                color = colors.textPrimary,
                                modifier = Modifier.semantics { heading() },
                            )
                            KitCard(modifier = Modifier.fillMaxWidth().testTag("home-shortcuts")) {
                                val rows = shortcuts.chunked(4)
                                rows.forEach { chunk ->
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.spacedBy(spacing.xs),
                                    ) {
                                        chunk.forEach { code ->
                                            ShortcutCell(
                                                code = code,
                                                label = DashboardServiceLabels.label(code),
                                                onClick = { onOpenService(code) },
                                                modifier = Modifier.weight(1f),
                                            )
                                        }
                                        repeat(4 - chunk.size) {
                                            Box(modifier = Modifier.weight(1f))
                                        }
                                    }
                                }
                            }
                        }
                    }
                }

                // Notices
                val notices = state.home?.notices.orEmpty()
                if (notices.isNotEmpty()) {
                    item(key = "notices") {
                        Column(verticalArrangement = Arrangement.spacedBy(spacing.sm)) {
                            Text(
                                text = DashboardStrings.noticesTitle,
                                style = KitTheme.type.sectionTitle,
                                color = colors.textPrimary,
                                modifier = Modifier.semantics { heading() },
                            )
                            notices.forEach { notice ->
                                val severity = when (notice.severity) {
                                    AppGetHomeResponseNoticesItemSeverity.CRITICAL -> KitAlertSeverity.Error
                                    AppGetHomeResponseNoticesItemSeverity.WARNING -> KitAlertSeverity.Warning
                                    AppGetHomeResponseNoticesItemSeverity.INFO -> KitAlertSeverity.Info
                                }
                                KitAlertBanner(
                                    message = notice.body,
                                    severity = severity,
                                    title = notice.title,
                                )
                            }
                        }
                    }
                }

                // Recent transactions header + filter tabs
                item(key = "recent-header") {
                    Column(verticalArrangement = Arrangement.spacedBy(spacing.sm)) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                text = DashboardStrings.recentTransactionsTitle,
                                style = KitTheme.type.sectionTitle,
                                color = colors.textPrimary,
                                modifier = Modifier.semantics { heading() },
                            )
                            KitButton(
                                label = DashboardStrings.viewAllReports,
                                onClick = onOpenReports,
                                variant = KitButtonVariant.Text,
                                size = KitButtonSize.Sm,
                            )
                        }
                    }
                }

                when {
                    state.loading && state.transactions.isEmpty() -> {
                        items(2) { KitSkeletonCard() }
                    }
                    state.filteredTransactions.isEmpty() -> {
                        item(key = "recent-empty") {
                            KitEmptyState(
                                title = if (state.transactions.isEmpty()) {
                                    DashboardStrings.noRecentTitle
                                } else {
                                    DashboardStrings.noRecentFilteredTitle
                                },
                                description = DashboardStrings.noRecentDescription,
                                icon = Icons.AutoMirrored.Filled.List,
                                modifier = Modifier.testTag("home-recent-empty"),
                            )
                        }
                    }
                    else -> {
                        items(items = state.filteredTransactions, key = { it.id }) { item ->
                            RecentTransactionCard(
                                item = item,
                                onClick = { onOpenReceipt(item.id) },
                            )
                        }
                    }
                }
            }
        }
    }

    ErrorOutcomeHost(
        error = state.outcomeError,
        agentCode = agentCode,
        onDismiss = onDismissOutcome,
    )
}

@Composable
private fun SummaryStatBox(
    label: String,
    value: String,
    modifier: Modifier = Modifier,
) {
    val colors = KitTheme.colors
    Column(
        modifier = modifier
            .clip(RoundedCornerShape(10.dp))
            .background(colors.surfaceSubtle)
            .padding(KitTheme.spacing.sm),
        verticalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        Text(
            text = label,
            style = KitTheme.type.caption,
            color = colors.textSecondary,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
        Text(
            text = value,
            style = KitTheme.type.bodyMedium.copy(fontWeight = FontWeight.SemiBold),
            color = colors.textPrimary,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

@Composable
private fun ShortcutCell(
    code: String,
    label: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = KitTheme.colors
    Column(
        modifier = modifier
            .clip(RoundedCornerShape(12.dp))
            .clickable(onClick = onClick)
            .padding(vertical = 8.dp, horizontal = 4.dp)
            .testTag("shortcut-$code"),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Box(
            modifier = Modifier
                .size(44.dp)
                .clip(RoundedCornerShape(12.dp))
                .background(colors.primarySubtle),
            contentAlignment = Alignment.Center,
        ) {
            Icon(
                imageVector = serviceIcon(code),
                contentDescription = null,
                tint = colors.primary,
                modifier = Modifier.size(22.dp),
            )
        }
        Text(
            text = label,
            style = KitTheme.type.caption,
            color = colors.textPrimary,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            textAlign = TextAlign.Center,
        )
    }
}

@Composable
private fun RecentTransactionCard(
    item: AppListTransactionsResponseItemsItem,
    onClick: () -> Unit,
) {
    val colors = KitTheme.colors
    val status = item.state.toReceiptStatus()
    val millis = parseIsoMillis(item.createdAt)
    KitCard(
        onClick = onClick,
        modifier = Modifier.fillMaxWidth().testTag("home-txn-${item.id}"),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Row(
                modifier = Modifier.weight(1f),
                horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Box(
                    modifier = Modifier
                        .size(36.dp)
                        .clip(RoundedCornerShape(8.dp))
                        .background(colors.primarySubtle),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        imageVector = serviceIcon(item.service.serviceCode()),
                        contentDescription = null,
                        tint = colors.primary,
                        modifier = Modifier.size(18.dp),
                    )
                }
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = DashboardServiceLabels.label(item.service.serviceCode()),
                        style = KitTheme.type.bodyMedium,
                        color = colors.textPrimary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Text(
                        text = formatIstTimeOnly(millis) + " IST" +
                            (item.partnerRef?.let { " · $it" } ?: ""),
                        style = KitTheme.type.caption,
                        color = colors.textSecondary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
            Column(
                horizontalAlignment = Alignment.End,
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Text(
                    text = formatRupees(item.amount),
                    style = KitTheme.type.bodyMedium,
                    color = colors.textPrimary,
                )
                KitStatusPill(
                    status = status.toKitStatus(),
                    label = status.displayLabel(),
                )
            }
        }
    }
}

// ---------------------------------------------------------------------------
// Reports
// ---------------------------------------------------------------------------

@Composable
fun ReportsScreen(
    state: ReportsUiState,
    availableServices: List<String>,
    agentCode: String?,
    onBack: (() -> Unit)?,
    onRefresh: () -> Unit,
    onLoadMore: () -> Unit,
    onApplyFilters: (service: String?, status: ReportStateFilter, preset: DatePreset, custom: IstDateRange?) -> Unit,
    onClearFilters: () -> Unit,
    onRowClick: (String) -> Unit,
    onInvoiceClick: (String) -> Unit,
    onDismissOutcome: () -> Unit,
    initialFilterSheetOpen: Boolean = false,
    frameActions: (@Composable () -> Unit)? = null,
    onOpenStatement: (() -> Unit)? = null,
    onSelectService: ((String?) -> Unit)? = null,
    onApplyFiltersFull: ((
        service: String?,
        status: ReportStateFilter,
        preset: DatePreset,
        custom: IstDateRange?,
        searchQuery: String,
        serviceFilters: Map<String, String>,
    ) -> Unit)? = null,
    supportsDetailForRow: (String) -> Boolean = { true },
) {
    val colors = KitTheme.colors
    val spacing = KitTheme.spacing
    var filterSheetOpen by rememberSaveable { mutableStateOf(initialFilterSheetOpen) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.background)
            .testTag("reports-screen"),
    ) {
        DashboardTopBar(
            title = DashboardStrings.reportsTitle,
            onBack = onBack,
            frameActions = frameActions,
            onRefresh = onRefresh,
            extraAction = {
                IconButton(
                    onClick = { filterSheetOpen = true },
                    modifier = Modifier.testTag("reports-filter-button"),
                ) {
                    Icon(
                        imageVector = Icons.Filled.Settings,
                        contentDescription = DashboardStrings.filtersLabel,
                        tint = colors.textPrimary,
                    )
                }
            },
        )

        // Service chips/groups up top (All + each enabled service), plus Ledger entry + scope strip
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .background(colors.surface)
                .padding(horizontal = spacing.lg, vertical = spacing.sm),
            verticalArrangement = Arrangement.spacedBy(spacing.xs),
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState())
                    .testTag("reports-service-chips"),
                horizontalArrangement = Arrangement.spacedBy(spacing.xs),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                val serviceChoices: List<String?> = listOf(null) + availableServices
                serviceChoices.forEach { svc ->
                    val selected = state.selectedService == svc
                    FilterChip(
                        selected = selected,
                        onClick = {
                            if (onSelectService != null) {
                                onSelectService(svc)
                            } else {
                                onApplyFilters(
                                    svc,
                                    state.selectedStatus,
                                    state.selectedPreset,
                                    if (state.selectedPreset == DatePreset.CUSTOM) state.range else null,
                                )
                            }
                        },
                        label = {
                            Text(
                                text = if (svc == null) DashboardStrings.allServicesLabel else DashboardServiceLabels.label(svc),
                                style = KitTheme.type.caption,
                            )
                        },
                        colors = FilterChipDefaults.filterChipColors(
                            selectedContainerColor = colors.primarySubtle,
                            selectedLabelColor = colors.primary,
                            containerColor = colors.surface,
                            labelColor = colors.textSecondary,
                        ),
                        modifier = Modifier.testTag("reports-service-chip-${svc ?: "all"}"),
                    )
                }
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(spacing.xs),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                val scopeLabel = state.selectedService?.let { DashboardServiceLabels.label(it) } ?: DashboardStrings.allServicesLabel
                Text(
                    text = "$scopeLabel · " +
                        if (state.range.from == state.range.to) state.range.from else "${state.range.from} to ${state.range.to}",
                    style = KitTheme.type.small,
                    color = colors.textSecondary,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f).testTag("reports-scope-label"),
                )
                if (onOpenStatement != null) {
                    KitButton(
                        label = DashboardStrings.ledgerButtonLabel,
                        onClick = onOpenStatement,
                        variant = KitButtonVariant.Outline,
                        size = KitButtonSize.Sm,
                        modifier = Modifier.testTag("reports-open-ledger"),
                    )
                }
                KitButton(
                    label = DashboardStrings.filtersLabel,
                    onClick = { filterSheetOpen = true },
                    variant = KitButtonVariant.Outline,
                    size = KitButtonSize.Sm,
                    modifier = Modifier.testTag("reports-filter-chip"),
                )
            }
        }
        KitDivider()

        ReportList(
            rows = state.rows,
            loading = state.loading,
            refreshing = state.refreshing,
            filterKey = state.filterKey,
            error = state.error?.message,
            endReached = state.endReached,
            onRetry = onRefresh,
            onLoadMore = onLoadMore,
            onRowClick = { row ->
                if (supportsDetailForRow(row.id)) {
                    onRowClick(row.id)
                }
            },
            onInvoice = { row -> onInvoiceClick(row.id) },
            emptyDescription = if (state.hasActiveFilters) {
                "No successful transactions match the selected filters."
            } else {
                "Successful transactions for this period will appear here."
            },
            emptyAction = if (state.hasActiveFilters) {
                {
                    KitButton(
                        label = DashboardStrings.clearFilters,
                        onClick = onClearFilters,
                        variant = KitButtonVariant.Outline,
                        size = KitButtonSize.Sm,
                    )
                }
            } else {
                null
            },
            modifier = Modifier.weight(1f),
        )
    }

    if (filterSheetOpen) {
        ReportsFilterSheet(
            currentService = state.selectedService,
            currentStatus = state.selectedStatus,
            currentPreset = state.selectedPreset,
            currentRange = state.range,
            currentSearch = state.searchQuery,
            currentServiceFilters = state.serviceFilters,
            availableServices = availableServices,
            availableServiceFilters = state.availableServiceFilters,
            onApply = { service, status, preset, custom, search, svcFilters ->
                filterSheetOpen = false
                if (onApplyFiltersFull != null) {
                    onApplyFiltersFull(service, status, preset, custom, search, svcFilters)
                } else {
                    onApplyFilters(service, status, preset, custom)
                }
            },
            onClear = {
                filterSheetOpen = false
                onClearFilters()
            },
            onDismiss = { filterSheetOpen = false },
        )
    }

    ErrorOutcomeHost(
        error = state.outcomeError,
        agentCode = agentCode,
        onDismiss = onDismissOutcome,
    )
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun ReportsFilterSheet(
    currentService: String?,
    currentStatus: ReportStateFilter,
    currentPreset: DatePreset,
    currentRange: IstDateRange,
    currentSearch: String,
    currentServiceFilters: Map<String, String>,
    availableServices: List<String>,
    availableServiceFilters: List<com.application.rdagent.common.api.generated.AppListReportResponseFiltersItem>,
    onApply: (
        service: String?,
        status: ReportStateFilter,
        preset: DatePreset,
        custom: IstDateRange?,
        searchQuery: String,
        serviceFilters: Map<String, String>,
    ) -> Unit,
    onClear: () -> Unit,
    onDismiss: () -> Unit,
) {
    val spacing = KitTheme.spacing
    var service by remember { mutableStateOf(currentService) }
    val status = ReportStateFilter.SUCCESS
    var preset by remember { mutableStateOf(currentPreset) }
    var fromText by remember { mutableStateOf(currentRange.from) }
    var toText by remember { mutableStateOf(currentRange.to) }
    var searchText by remember { mutableStateOf(currentSearch) }
    var serviceFilters by remember { mutableStateOf(currentServiceFilters) }
    var dateError by remember { mutableStateOf<String?>(null) }

    KitBottomSheet(
        onDismissRequest = onDismiss,
        title = DashboardStrings.filtersLabel,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(bottom = spacing.lg)
                .testTag("reports-filter-sheet"),
            verticalArrangement = Arrangement.spacedBy(spacing.md),
        ) {
            val serviceOptions: List<String?> = listOf(null) + availableServices
            KitSelect(
                label = DashboardStrings.serviceLabel,
                options = serviceOptions,
                selected = service,
                onSelect = { next ->
                    if (next != service) {
                        serviceFilters = emptyMap()
                    }
                    service = next
                },
                optionLabel = { it?.let(DashboardServiceLabels::label) ?: DashboardStrings.allServicesLabel },
            )
            KitSelect(
                label = DashboardStrings.dateRangeLabel,
                options = DatePreset.entries,
                selected = preset,
                onSelect = { next ->
                    preset = next
                    dateError = null
                    if (next != DatePreset.CUSTOM) {
                        val r = istRange(next)
                        fromText = r.from
                        toText = r.to
                    }
                },
                optionLabel = { it.label },
            )
            if (preset == DatePreset.CUSTOM) {
                KitTextField(
                    value = fromText,
                    onValueChange = { fromText = it; dateError = null },
                    label = DashboardStrings.fromDateLabel,
                    placeholder = "2026-12-01",
                    error = dateError,
                )
                KitTextField(
                    value = toText,
                    onValueChange = { toText = it; dateError = null },
                    label = DashboardStrings.toDateLabel,
                    placeholder = "2026-12-12",
                )
            }
            if (service != null) {
                KitTextField(
                    value = searchText,
                    onValueChange = { searchText = it },
                    label = DashboardStrings.searchLabel,
                    placeholder = DashboardStrings.searchPlaceholder,
                )
                availableServiceFilters.forEach { filterDef ->
                    val key = when (filterDef.key) {
                        com.application.rdagent.common.api.generated.AppListReportResponseFiltersItemKey.KIND -> "kind"
                        com.application.rdagent.common.api.generated.AppListReportResponseFiltersItemKey.CATEGORY -> "category"
                        com.application.rdagent.common.api.generated.AppListReportResponseFiltersItemKey.MODE -> "mode"
                        com.application.rdagent.common.api.generated.AppListReportResponseFiltersItemKey.TRANSFER_DIRECTION -> "transferDirection"
                        com.application.rdagent.common.api.generated.AppListReportResponseFiltersItemKey.CARD_TYPE -> "cardType"
                        com.application.rdagent.common.api.generated.AppListReportResponseFiltersItemKey.CARD_NETWORK -> "cardNetwork"
                    }
                    val allOption = ""
                    val options = listOf(allOption) + filterDef.options.map { it.value }
                    val labelByValue = filterDef.options.associate { it.value to it.label }
                    KitSelect(
                        label = filterDef.label,
                        options = options,
                        selected = serviceFilters[key].orEmpty(),
                        onSelect = { chosen ->
                            serviceFilters = if (chosen.isBlank()) {
                                serviceFilters - key
                            } else {
                                serviceFilters + (key to chosen)
                            }
                        },
                        optionLabel = { v -> if (v.isBlank()) DashboardStrings.allServicesLabel else (labelByValue[v] ?: v) },
                    )
                }
            }
            Text(
                text = DashboardStrings.invoicePdfNote,
                style = KitTheme.type.caption,
                color = KitTheme.colors.textSecondary,
            )
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(spacing.sm),
            ) {
                KitButton(
                    label = DashboardStrings.clearFilters,
                    onClick = onClear,
                    variant = KitButtonVariant.Outline,
                    modifier = Modifier.weight(1f),
                )
                KitButton(
                    label = DashboardStrings.applyFilters,
                    onClick = {
                        if (preset == DatePreset.CUSTOM) {
                            val validationError = validateDateRange(fromText, toText, maxInclusiveDays = 31)
                            if (validationError != null) {
                                dateError = validationError
                                return@KitButton
                            }
                            onApply(
                                service,
                                status,
                                preset,
                                IstDateRange(fromText.trim(), toText.trim()),
                                searchText.trim(),
                                serviceFilters,
                            )
                        } else {
                            onApply(service, status, preset, null, searchText.trim(), serviceFilters)
                        }
                    },
                    modifier = Modifier.weight(1f).testTag("reports-apply-filters"),
                )
            }
        }
    }
}

// ---------------------------------------------------------------------------
// Statement
// ---------------------------------------------------------------------------

@Composable
fun StatementScreen(
    state: StatementUiState,
    agentCode: String?,
    onBack: () -> Unit,
    onRefresh: () -> Unit,
    onLoadMore: () -> Unit,
    onApplyRange: (DatePreset, IstDateRange?) -> Unit,
    onOpenReceipt: (String) -> Unit,
    onDismissOutcome: () -> Unit,
    sessionLocked: Boolean = false,
    onRefreshWallet: () -> Unit = onRefresh,
    onOpenReports: (() -> Unit)? = null,
) {
    val colors = KitTheme.colors
    val spacing = KitTheme.spacing
    var rangeSheetOpen by rememberSaveable { mutableStateOf(false) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.background)
            .testTag("statement-screen"),
    ) {
        DashboardTopBar(
            title = DashboardStrings.statementTitle,
            onBack = onBack,
            onRefresh = onRefresh,
            extraAction = {
                IconButton(
                    onClick = { rangeSheetOpen = true },
                    modifier = Modifier.testTag("statement-range-button"),
                ) {
                    Icon(
                        imageVector = Icons.Filled.DateRange,
                        contentDescription = DashboardStrings.dateRangeLabel,
                        tint = colors.textPrimary,
                    )
                }
            },
        )

        Row(
            modifier = Modifier
                .fillMaxWidth()
                .background(colors.surface)
                .padding(horizontal = spacing.lg, vertical = spacing.sm),
            horizontalArrangement = Arrangement.spacedBy(spacing.xs),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = if (state.range.from == state.range.to) {
                    "${state.range.from} (IST)"
                } else {
                    "${state.range.from} to ${state.range.to} (IST)"
                },
                style = KitTheme.type.small,
                color = colors.textSecondary,
                modifier = Modifier.weight(1f),
            )
            if (onOpenReports != null) {
                KitButton(
                    label = DashboardStrings.fullReportsButtonLabel,
                    onClick = onOpenReports,
                    variant = KitButtonVariant.Outline,
                    size = KitButtonSize.Sm,
                    modifier = Modifier.testTag("statement-open-reports"),
                )
            }
            KitButton(
                label = state.selectedPreset.label,
                onClick = { rangeSheetOpen = true },
                variant = KitButtonVariant.Outline,
                size = KitButtonSize.Sm,
            )
        }
        KitDivider()
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .background(colors.surface)
                .padding(horizontal = spacing.lg, vertical = spacing.xs),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            MaskedBalance(
                amountPaise = state.wallet?.available ?: state.wallet?.balance,
                onRefresh = onRefreshWallet,
                refreshing = state.refreshingWallet,
                loading = state.loading,
                sessionLocked = sessionLocked,
                label = DashboardStrings.walletBalance,
                textStyle = KitTheme.type.bodyMedium,
                modifier = Modifier.testTag("statement-wallet-balance"),
            )
        }
        KitDivider()
        if (state.refreshing) {
            LinearProgressIndicator(
                modifier = Modifier.fillMaxWidth().testTag("statement-refresh"),
                color = colors.primary,
                trackColor = colors.surfaceSubtle,
            )
        }

        when {
            state.loading && state.items.isEmpty() -> {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(spacing.lg),
                    verticalArrangement = Arrangement.spacedBy(spacing.md),
                ) {
                    repeat(3) { KitSkeletonCard() }
                }
            }
            state.error != null && state.items.isEmpty() -> {
                KitErrorState(
                    title = DashboardStrings.statementErrorTitle,
                    message = state.error.message,
                    retryLabel = DashboardStrings.retryLabel,
                    onRetry = onRefresh,
                    modifier = Modifier.padding(spacing.lg),
                )
            }
            state.items.isEmpty() -> {
                KitEmptyState(
                    title = DashboardStrings.statementEmptyTitle,
                    description = DashboardStrings.statementEmptyDescription,
                    icon = Icons.Filled.DateRange,
                )
            }
            else -> {
                LazyColumn(
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxWidth()
                        .testTag("statement-list"),
                    contentPadding = PaddingValues(spacing.lg),
                    verticalArrangement = Arrangement.spacedBy(spacing.md),
                ) {
                    val opening = state.openingBalancePaise
                    val closing = state.closingBalancePaise
                    if (opening != null && closing != null) {
                        item(key = "statement-balance-summary") {
                            KitCard(modifier = Modifier.fillMaxWidth().testTag("statement-balance-summary")) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                ) {
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(
                                            text = DashboardStrings.openingBalanceLabel,
                                            style = KitTheme.type.caption,
                                            color = colors.textSecondary,
                                        )
                                        Text(
                                            text = formatRupees(opening),
                                            style = KitTheme.type.bodyMedium.copy(fontWeight = FontWeight.SemiBold),
                                            color = colors.textPrimary,
                                        )
                                    }
                                    Column(
                                        modifier = Modifier.weight(1f),
                                        horizontalAlignment = Alignment.End,
                                    ) {
                                        Text(
                                            text = DashboardStrings.closingBalanceLabel,
                                            style = KitTheme.type.caption,
                                            color = colors.textSecondary,
                                        )
                                        Text(
                                            text = formatRupees(closing),
                                            style = KitTheme.type.bodyMedium.copy(fontWeight = FontWeight.SemiBold),
                                            color = colors.textPrimary,
                                        )
                                    }
                                }
                            }
                        }
                    }
                    items(items = state.items, key = { it.id }) { entry ->
                        StatementEntryCard(
                            entry = entry,
                            onOpenReceipt = onOpenReceipt,
                        )
                    }
                    item(key = "statement-footer") {
                        when {
                            state.loading -> KitSkeletonCard()
                            !state.endReached -> KitButton(
                                label = DashboardStrings.loadMore,
                                onClick = onLoadMore,
                                variant = KitButtonVariant.Outline,
                                modifier = Modifier.fillMaxWidth(),
                            )
                            else -> Text(
                                text = DashboardStrings.endOfStatement,
                                style = KitTheme.type.caption,
                                color = colors.textSecondary,
                                textAlign = TextAlign.Center,
                                modifier = Modifier.fillMaxWidth().padding(vertical = spacing.sm),
                            )
                        }
                    }
                }
            }
        }
    }

    if (rangeSheetOpen) {
        StatementRangeSheet(
            currentPreset = state.selectedPreset,
            currentRange = state.range,
            onApply = { preset, custom ->
                rangeSheetOpen = false
                onApplyRange(preset, custom)
            },
            onDismiss = { rangeSheetOpen = false },
        )
    }

    ErrorOutcomeHost(
        error = state.outcomeError,
        agentCode = agentCode,
        onDismiss = onDismissOutcome,
    )
}

@Composable
private fun StatementEntryCard(
    entry: AppGetWalletStatementResponseItemsItem,
    onOpenReceipt: (String) -> Unit,
) {
    val colors = KitTheme.colors
    val isCredit = entry.direction == AppGetWalletStatementResponseItemsItemDirection.CREDIT
    val amountColor = if (isCredit) colors.success else colors.error
    val sign = if (isCredit) "+" else "-"
    val directionDesc = if (isCredit) "Credit" else "Debit"
    val formattedAmount = "$sign${formatRupees(entry.amount)}"
    KitCard(modifier = Modifier.fillMaxWidth().testTag("statement-entry-${entry.id}")) {
        // Date+time first (IST via :agent:common formatter), then narration, then single signed amount (AU37)
        Text(
            text = formatIstDateTimeSafe(entry.at),
            style = KitTheme.type.caption,
            color = colors.textSecondary,
            modifier = Modifier.testTag("statement-entry-time-${entry.id}"),
        )
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.Top,
        ) {
            Text(
                text = entry.narration,
                style = KitTheme.type.bodyMedium,
                color = colors.textPrimary,
                modifier = Modifier.weight(1f).testTag("statement-entry-narration-${entry.id}"),
            )
            Text(
                text = formattedAmount,
                style = KitTheme.type.bodyMedium.copy(fontWeight = FontWeight.SemiBold),
                color = amountColor,
                modifier = Modifier
                    .padding(start = KitTheme.spacing.sm)
                    .semantics { contentDescription = "$directionDesc $formattedAmount" },
            )
        }
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = "${DashboardStrings.balanceAfterLabel}: ${formatRupees(entry.balanceAfter)}",
                style = KitTheme.type.caption,
                color = colors.textSecondary,
            )
            entry.transactionReference?.takeIf { it.isNotBlank() }?.let { ref ->
                KitButton(
                    label = DashboardStrings.openTransaction,
                    onClick = { onOpenReceipt(ref) },
                    variant = KitButtonVariant.Text,
                    size = KitButtonSize.Sm,
                )
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun StatementRangeSheet(
    currentPreset: DatePreset,
    currentRange: IstDateRange,
    onApply: (DatePreset, IstDateRange?) -> Unit,
    onDismiss: () -> Unit,
) {
    val spacing = KitTheme.spacing
    val presets = listOf(DatePreset.TODAY, DatePreset.LAST_7_DAYS, DatePreset.THIS_MONTH, DatePreset.CUSTOM)
    var preset by remember { mutableStateOf(currentPreset) }
    var fromText by remember { mutableStateOf(currentRange.from) }
    var toText by remember { mutableStateOf(currentRange.to) }
    var dateError by remember { mutableStateOf<String?>(null) }

    KitBottomSheet(
        onDismissRequest = onDismiss,
        title = DashboardStrings.dateRangeLabel,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(bottom = spacing.lg),
            verticalArrangement = Arrangement.spacedBy(spacing.md),
        ) {
            KitSelect(
                label = DashboardStrings.dateRangeLabel,
                options = presets,
                selected = preset,
                onSelect = { next ->
                    preset = next
                    dateError = null
                    if (next != DatePreset.CUSTOM) {
                        val r = istRange(next)
                        fromText = r.from
                        toText = r.to
                    }
                },
                optionLabel = { it.label },
            )
            if (preset == DatePreset.CUSTOM) {
                KitTextField(
                    value = fromText,
                    onValueChange = { fromText = it; dateError = null },
                    label = DashboardStrings.fromDateLabel,
                    placeholder = "2026-12-01",
                    error = dateError,
                )
                KitTextField(
                    value = toText,
                    onValueChange = { toText = it; dateError = null },
                    label = DashboardStrings.toDateLabel,
                    placeholder = "2026-12-12",
                )
            }
            KitButton(
                label = DashboardStrings.applyFilters,
                onClick = {
                    if (preset == DatePreset.CUSTOM) {
                        val validationError = validateDateRange(fromText, toText, maxInclusiveDays = 31)
                        if (validationError != null) {
                            dateError = validationError
                            return@KitButton
                        }
                        onApply(preset, IstDateRange(fromText.trim(), toText.trim()))
                    } else {
                        onApply(preset, null)
                    }
                },
                modifier = Modifier.fillMaxWidth(),
            )
        }
    }
}

// ---------------------------------------------------------------------------
// Profile
// ---------------------------------------------------------------------------

private fun agentInitials(name: String?): String {
    val parts = name?.trim()?.split(Regex("\\s+"))?.filter { it.isNotBlank() }.orEmpty()
    if (parts.isEmpty()) return "A"
    return parts.take(2).joinToString("") { it.first().uppercaseChar().toString() }
}

@Composable
fun ProfileScreen(
    state: ProfileUiState,
    biometricState: BiometricState?,
    onSetBiometricEnabled: (Boolean) -> Unit,
    onBack: (() -> Unit)?,
    onRefresh: () -> Unit,
    onAcceptTerms: (AppGetProfileTermsResponseDocumentsItemDocument, String) -> Unit,
    onSignOut: () -> Unit,
    onDismissOutcome: () -> Unit,
    frameActions: (@Composable () -> Unit)? = null,
    onOpenDetails: () -> Unit = {},
    onOpenSecurity: () -> Unit = {},
    onOpenDevices: () -> Unit = {},
    onOpenTerms: () -> Unit = {},
    onOpenIibf: () -> Unit = {},
    onOpenSupport: () -> Unit = {},
    onOpenReferrals: () -> Unit = {},
) {
    val colors = KitTheme.colors
    val spacing = KitTheme.spacing
    val context = LocalContext.current
    var showSignOutConfirm by remember { mutableStateOf(false) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.background)
            .testTag("profile-screen"),
    ) {
        DashboardTopBar(
            title = DashboardStrings.profileTitle,
            onBack = onBack,
            frameActions = frameActions,
            onRefresh = onRefresh,
        )

        when {
            state.loading && state.profile == null -> {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(spacing.lg),
                    verticalArrangement = Arrangement.spacedBy(spacing.md),
                ) {
                    repeat(3) { KitSkeletonCard() }
                }
            }
            state.error != null && state.profile == null -> {
                KitErrorState(
                    title = DashboardStrings.errorTitle,
                    message = state.error.message,
                    retryLabel = DashboardStrings.retryLabel,
                    onRetry = onRefresh,
                    modifier = Modifier.padding(spacing.lg),
                )
            }
            else -> {
                LazyColumn(
                    modifier = Modifier.weight(1f).fillMaxWidth(),
                    contentPadding = PaddingValues(spacing.lg),
                    verticalArrangement = Arrangement.spacedBy(spacing.lg),
                ) {
                    // Profile hub header: initials avatar, name, agent code, status (DR6)
                    item(key = "account") {
                        val profile = state.profile
                        KitCard(modifier = Modifier.fillMaxWidth().testTag("profile-account-card")) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(spacing.md),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Surface(
                                    modifier = Modifier.size(48.dp),
                                    shape = CircleShape,
                                    color = colors.primarySubtle,
                                ) {
                                    Box(contentAlignment = Alignment.Center) {
                                        Text(
                                            text = agentInitials(profile?.name),
                                            style = KitTheme.type.sectionTitle,
                                            color = colors.primary,
                                        )
                                    }
                                }
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(
                                        text = profile?.name ?: DashboardStrings.accountSection,
                                        style = KitTheme.type.sectionTitle,
                                        color = colors.textPrimary,
                                        modifier = Modifier.semantics { heading() },
                                    )
                                    val code = state.sessionAgentCode ?: profile?.id
                                    if (!code.isNullOrBlank()) {
                                        Text(
                                            text = "${DashboardStrings.agentCodeLabel}: $code",
                                            style = KitTheme.type.caption,
                                            color = colors.textSecondary,
                                        )
                                    }
                                }
                                profile?.let {
                                    KitStatusPill(
                                        status = if (it.status.equals("active", ignoreCase = true)) KitStatus.Success else KitStatus.Neutral,
                                        label = it.status.replaceFirstChar { c -> c.uppercaseChar() },
                                    )
                                }
                            }
                            val masked = profile?.mobile?.let { m ->
                                if (m.length >= 4) "XXXXXX${m.takeLast(4)}" else m
                            } ?: state.details?.mobileLast4?.let { "XXXXXX$it" }
                            if (masked != null) {
                                KitDivider()
                                KitKeyValueList(
                                    rows = listOf(KitKeyValueRow(DashboardStrings.mobileLabel, masked)),
                                )
                            }
                        }
                    }

                    // Profile hub navigation items (DR6, AU8, AU9)
                    item(key = "hub-links") {
                        KitCard(modifier = Modifier.fillMaxWidth().testTag("profile-hub-card")) {
                            ProfileHubItem(
                                title = DashboardStrings.myDetailsTitle,
                                subtitle = DashboardStrings.myDetailsSubtitle,
                                icon = Icons.Filled.Person,
                                onClick = onOpenDetails,
                                testTag = "profile-nav-details",
                            )
                            KitDivider()
                            ProfileHubItem(
                                title = DashboardStrings.securityTitle,
                                subtitle = DashboardStrings.securitySubtitle,
                                icon = Icons.Filled.Lock,
                                onClick = onOpenSecurity,
                                testTag = "profile-nav-security",
                            )
                            KitDivider()
                            ProfileHubItem(
                                title = DashboardStrings.devicesTitle,
                                subtitle = DashboardStrings.devicesSubtitle,
                                icon = Icons.Filled.Phone,
                                onClick = onOpenDevices,
                                testTag = "profile-nav-devices",
                            )
                            KitDivider()
                            ProfileHubItem(
                                title = DashboardStrings.termsTitle,
                                subtitle = DashboardStrings.termsSubtitle,
                                icon = Icons.AutoMirrored.Filled.List,
                                onClick = onOpenTerms,
                                testTag = "profile-nav-terms",
                            )
                            KitDivider()
                            ProfileHubItem(
                                title = DashboardStrings.iibfTitle,
                                subtitle = DashboardStrings.iibfSubtitle,
                                icon = Icons.Filled.Info,
                                onClick = onOpenIibf,
                                testTag = "profile-nav-iibf",
                            )
                            KitDivider()
                            ProfileHubItem(
                                title = DashboardStrings.referralsTitle,
                                subtitle = DashboardStrings.referralsSubtitle,
                                icon = Icons.Filled.Share,
                                onClick = onOpenReferrals,
                                testTag = "profile-nav-referrals",
                            )
                            KitDivider()
                            ProfileHubItem(
                                title = DashboardStrings.supportTitle,
                                subtitle = DashboardStrings.supportSubtitle,
                                icon = Icons.Filled.Info,
                                onClick = onOpenSupport,
                                testTag = "profile-nav-support",
                            )
                        }
                    }

                    // Sign out at the bottom with confirmation (DR6)
                    item(key = "sign-out") {
                        KitButton(
                            label = DashboardStrings.signOutLabel,
                            onClick = { showSignOutConfirm = true },
                            variant = KitButtonVariant.Danger,
                            loading = state.signingOut,
                            leadingIcon = Icons.Filled.ExitToApp,
                            modifier = Modifier.fillMaxWidth().testTag("profile-sign-out"),
                        )
                    }
                }
            }
        }
    }

    if (showSignOutConfirm) {
        KitModalDialog(
            title = DashboardStrings.signOutConfirmTitle,
            onDismissRequest = { showSignOutConfirm = false },
            confirmLabel = DashboardStrings.signOutLabel,
            onConfirm = {
                showSignOutConfirm = false
                onSignOut()
            },
            dismissLabel = DashboardStrings.cancelLabel,
            onDismiss = { showSignOutConfirm = false },
        ) {
            Text(
                text = DashboardStrings.signOutConfirmBody,
                style = KitTheme.type.body,
                color = colors.textPrimary,
            )
        }
    }

    state.outcomeSuccessMessage?.let { msg ->
        AgentOutcomeDialog(
            status = ReceiptStatus.SUCCESS,
            title = DashboardStrings.termsSection,
            message = msg,
            closeLabel = DashboardStrings.closeLabel,
            onClose = onDismissOutcome,
        )
    }

    val biometricError = state.biometricError
    val errorMessage = biometricError?.message ?: state.outcomeError?.message
    if (errorMessage != null) {
        AgentOutcomeDialog(
            status = ReceiptStatus.FAILED,
            title = if (biometricError != null) DashboardStrings.biometricErrorTitle else DashboardStrings.errorTitle,
            message = errorMessage,
            closeLabel = DashboardStrings.closeLabel,
            onClose = onDismissOutcome,
            support = SupportDetails(
                agentCode = state.sessionAgentCode,
                requestId = if (biometricError != null) biometricError.requestId else state.outcomeError?.requestId,
            ),
            onCopySupport = { text -> copyToClipboard(context, text) },
        )
    }
}

@Composable
private fun ProfileHubItem(
    title: String,
    subtitle: String,
    icon: ImageVector,
    onClick: () -> Unit,
    testTag: String,
) {
    val colors = KitTheme.colors
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .padding(vertical = KitTheme.spacing.sm)
            .testTag(testTag),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
    ) {
        Icon(
            imageVector = icon,
            contentDescription = null,
            tint = colors.primary,
            modifier = Modifier.size(20.dp),
        )
        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = title,
                style = KitTheme.type.bodyMedium,
                color = colors.textPrimary,
            )
            Text(
                text = subtitle,
                style = KitTheme.type.caption,
                color = colors.textSecondary,
            )
        }
    }
}

@Composable
internal fun TermsRow(
    doc: AppGetProfileTermsResponseDocumentsItem,
    onRead: () -> Unit,
) {
    val colors = KitTheme.colors
    val isAccepted = doc.acceptedVersion == doc.currentVersion
    val title = when (doc.document) {
        AppGetProfileTermsResponseDocumentsItemDocument.TERMS -> "Terms of use"
        AppGetProfileTermsResponseDocumentsItemDocument.REFERRAL_TERMS -> "Referral terms"
    }
    Column(
        modifier = Modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.xs),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = title,
                    style = KitTheme.type.bodyMedium,
                    color = colors.textPrimary,
                )
                Text(
                    text = "Version ${doc.currentVersion}",
                    style = KitTheme.type.caption,
                    color = colors.textSecondary,
                )
            }
            KitStatusPill(
                status = if (isAccepted) KitStatus.Success else KitStatus.Pending,
                label = if (isAccepted) DashboardStrings.accepted else DashboardStrings.pendingAcceptance,
            )
        }
        doc.acceptedAt?.let {
            Text(
                text = if (isAccepted) {
                    "Accepted on ${formatIstDateTimeSafe(it)}"
                } else {
                    "Previous version accepted on ${formatIstDateTimeSafe(it)}"
                },
                style = KitTheme.type.caption,
                color = colors.textSecondary,
            )
        }
        KitButton(
            label = DashboardStrings.readTerms,
            onClick = onRead,
            variant = if (isAccepted) KitButtonVariant.Outline else KitButtonVariant.Primary,
            size = KitButtonSize.Sm,
            modifier = Modifier.testTag("read-terms-${doc.document.name.lowercase()}"),
        )
    }
}

// ---------------------------------------------------------------------------
// Receipt
// ---------------------------------------------------------------------------

@Composable
fun ReceiptRouteScreen(
    state: ReceiptUiState,
    agentCode: String?,
    onBack: () -> Unit,
    onRetry: () -> Unit,
) {
    val colors = KitTheme.colors
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.background)
            .testTag("receipt-route-screen"),
    ) {
        DashboardTopBar(
            title = DashboardStrings.receiptTitle,
            onBack = onBack,
        )

        when {
            state.loading -> {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(KitTheme.spacing.lg),
                    verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
                ) {
                    KitSkeletonCard()
                    KitSkeletonCard()
                }
            }
            state.error != null -> {
                KitErrorState(
                    title = DashboardStrings.errorTitle,
                    message = state.error.message,
                    retryLabel = DashboardStrings.retryLabel,
                    onRetry = onRetry,
                    modifier = Modifier.padding(KitTheme.spacing.lg),
                )
            }
            state.receipt != null -> {
                val receipt = state.receipt
                val shareAction = {
                    scope.launch {
                        val uri = createReceiptImageUri(context, receipt)
                        shareReceipt(context, uri)
                    }
                    Unit
                }
                CommonReceiptScreen(
                    receipt = receipt,
                    onShare = shareAction,
                    onInvoice = shareAction,
                    onDone = onBack,
                    modifier = Modifier.weight(1f),
                )
            }
        }
    }
}
