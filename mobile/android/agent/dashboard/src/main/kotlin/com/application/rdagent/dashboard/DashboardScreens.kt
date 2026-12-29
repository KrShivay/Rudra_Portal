package com.application.rdagent.dashboard

import com.application.rdagent.common.ui.SaveResult
import com.application.rdagent.common.ui.SaveFileEffect
import com.application.rdagent.common.ui.rememberAgentStrings
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.List
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.filled.AccountBox
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.AddCircle
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.Call
import androidx.compose.material.icons.filled.Check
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
import androidx.compose.runtime.LaunchedEffect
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
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.path
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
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
import com.application.rdagent.common.ui.AgentStrings
import com.application.rdagent.common.ui.MaskedBalance
import com.application.rdagent.common.ui.ReceiptStatus
import com.application.rdagent.common.ui.ReportList
import com.application.rdagent.common.ui.SupportDetails
import com.application.rdagent.common.ui.createReceiptImageUri
import com.application.rdagent.common.ui.formatIstDate
import com.application.rdagent.common.ui.formatRupees
import com.application.rdagent.common.ui.rememberBalanceRevealState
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
    "bc", "dmt" -> Icons.AutoMirrored.Filled.Send
    "settlement" -> Icons.Filled.AccountBox
    "aeps" -> Icons.Filled.Person
    "upi" -> QrCodeIcon
    "pg" -> Icons.Filled.ShoppingCart
    "insurance" -> ShieldIcon
    "cms" -> CashCollectionIcon
    "network" -> Icons.Filled.Share
    "credit" -> Icons.Filled.AddCircle
    else -> Icons.Filled.Menu
}

private val QrCodeIcon: ImageVector by lazy {
    ImageVector.Builder(
        name = "QrCode",
        defaultWidth = 24.dp,
        defaultHeight = 24.dp,
        viewportWidth = 24f,
        viewportHeight = 24f,
    ).apply {
        path(fill = SolidColor(Color.Black)) {
            // Top-left finder
            moveTo(3f, 3f); horizontalLineTo(11f); verticalLineTo(11f); horizontalLineTo(3f); close()
            moveTo(5f, 5f); verticalLineTo(9f); horizontalLineTo(9f); verticalLineTo(5f); close()
            // Top-right finder
            moveTo(13f, 3f); horizontalLineTo(21f); verticalLineTo(11f); horizontalLineTo(13f); close()
            moveTo(15f, 5f); verticalLineTo(9f); horizontalLineTo(19f); verticalLineTo(5f); close()
            // Bottom-left finder
            moveTo(3f, 13f); horizontalLineTo(11f); verticalLineTo(21f); horizontalLineTo(3f); close()
            moveTo(5f, 15f); verticalLineTo(19f); horizontalLineTo(9f); verticalLineTo(15f); close()
            // Data modules
            moveTo(13f, 13f); horizontalLineTo(16f); verticalLineTo(16f); horizontalLineTo(13f); close()
            moveTo(18f, 13f); horizontalLineTo(21f); verticalLineTo(16f); horizontalLineTo(18f); close()
            moveTo(15f, 18f); horizontalLineTo(21f); verticalLineTo(21f); horizontalLineTo(15f); close()
        }
    }.build()
}

private val ShieldIcon: ImageVector by lazy {
    ImageVector.Builder(
        name = "Shield",
        defaultWidth = 24.dp,
        defaultHeight = 24.dp,
        viewportWidth = 24f,
        viewportHeight = 24f,
    ).apply {
        path(fill = SolidColor(Color.Black)) {
            moveTo(12f, 2f)
            lineTo(4f, 5f)
            verticalLineTo(11f)
            curveTo(4f, 16.5f, 7.4f, 21.6f, 12f, 23f)
            curveTo(16.6f, 21.6f, 20f, 16.5f, 20f, 11f)
            verticalLineTo(5f)
            close()
        }
    }.build()
}

private val CashCollectionIcon: ImageVector by lazy {
    ImageVector.Builder(
        name = "CashCollection",
        defaultWidth = 24.dp,
        defaultHeight = 24.dp,
        viewportWidth = 24f,
        viewportHeight = 24f,
    ).apply {
        path(fill = SolidColor(Color.Black)) {
            moveTo(2f, 6f)
            horizontalLineTo(22f)
            verticalLineTo(18f)
            horizontalLineTo(2f)
            close()
            moveTo(12f, 9f)
            curveTo(10.3f, 9f, 9f, 10.3f, 9f, 12f)
            reflectiveCurveTo(10.3f, 15f, 12f, 15f)
            reflectiveCurveTo(15f, 13.7f, 15f, 12f)
            reflectiveCurveTo(13.7f, 9f, 12f, 9f)
            close()
        }
    }.build()
}

private fun ReceiptStatus.toKitStatus(): KitStatus = when (this) {
    ReceiptStatus.SUCCESS -> KitStatus.Success
    ReceiptStatus.PENDING -> KitStatus.Pending
    ReceiptStatus.FAILED -> KitStatus.Failed
}

private fun ReceiptStatus.displayLabel(strings: DashboardMessageSet): String = when (this) {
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
    val strings = rememberDashboardStrings()
    val lang = LocalConfiguration.current.locales[0]?.language ?: "en"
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
                                contentDescription = strings.refreshLabel,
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
            backContentDescription = strings.backLabel,
            actions = {
                if (extraAction != null) extraAction()
                if (onRefresh != null) {
                    IconButton(
                        onClick = onRefresh,
                        modifier = Modifier.testTag("dashboard-refresh"),
                    ) {
                        Icon(
                            imageVector = Icons.Filled.Refresh,
                            contentDescription = strings.refreshLabel,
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
    val strings = rememberDashboardStrings()
    val lang = LocalConfiguration.current.locales[0]?.language ?: "en"
    if (error == null) return
    val context = LocalContext.current
    AgentOutcomeDialog(
        status = ReceiptStatus.FAILED,
        title = strings.errorTitle,
        message = error.message,
        closeLabel = strings.closeLabel,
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
    registerServiceCodes: Set<String> = emptySet(),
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
    kycBanner: com.application.rdagent.common.api.generated.AppGetAgentKycResponse? = null,
    onOpenKyc: () -> Unit = {},
) {
    val strings = rememberDashboardStrings()
    val lang = LocalConfiguration.current.locales[0]?.language ?: "en"
    val colors = KitTheme.colors
    val spacing = KitTheme.spacing

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.background)
            .testTag("home-screen"),
    ) {
        DashboardTopBar(
            title = strings.homeTitle,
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
                                    contentDescription = strings.openMenuContentDescription,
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
                if (kycBanner != null && kycBanner.status != com.application.rdagent.common.api.generated.AppGetAgentKycResponseStatus.VERIFIED) {
                    item(key = "kyc-banner") {
                        KycBanner(kyc = kycBanner, onOpenKyc = onOpenKyc)
                    }
                }
                // Hero wallet + Today summary card (distinct themed surface, fewer internal borders)
                item(key = "hero") {
                    Surface(
                        modifier = Modifier.fillMaxWidth().testTag("home-hero-card"),
                        shape = KitTheme.shapes.card,
                        color = colors.primarySubtle,
                        border = BorderStroke(1.dp, colors.border),
                    ) {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(spacing.md),
                            verticalArrangement = Arrangement.spacedBy(spacing.sm),
                        ) {
                            Text(
                                text = istGreeting(lang = lang),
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
                                        text = strings.walletBalance,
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
                                        label = strings.addMoney,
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
                                horizontalArrangement = Arrangement.spacedBy(spacing.md),
                            ) {
                                Column(modifier = Modifier.weight(1f).testTag("home-today-volume")) {
                                    Text(
                                        text = strings.todayVolume,
                                        style = KitTheme.type.caption,
                                        color = colors.textSecondary,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                    Text(
                                        text = if (today != null) formatRupees(today.volume) else "—",
                                        style = KitTheme.type.bodyMedium.copy(fontWeight = FontWeight.SemiBold),
                                        color = colors.textPrimary,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                }
                                Column(modifier = Modifier.weight(1f).testTag("home-today-count")) {
                                    Text(
                                        text = strings.transactionsToday,
                                        style = KitTheme.type.caption,
                                        color = colors.textSecondary,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                    Text(
                                        text = today?.count?.toString() ?: "—",
                                        style = KitTheme.type.bodyMedium.copy(fontWeight = FontWeight.SemiBold),
                                        color = colors.textPrimary,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                }
                            }

                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(spacing.sm),
                            ) {
                                KitButton(
                                    label = strings.todaysStatement,
                                    onClick = onOpenStatement,
                                    variant = KitButtonVariant.Text,
                                    size = KitButtonSize.Sm,
                                    modifier = Modifier.weight(1f).testTag("home-open-statement"),
                                )
                                KitButton(
                                    label = strings.reportsTitle,
                                    onClick = onOpenReports,
                                    variant = KitButtonVariant.Text,
                                    size = KitButtonSize.Sm,
                                    modifier = Modifier.weight(1f).testTag("home-open-reports"),
                                )
                            }
                        }
                    }
                }

                // Error banner (when data missing)
                if (state.error != null && state.wallet == null && state.summary == null) {
                    item(key = "home-error") {
                        KitErrorState(
                            title = strings.errorTitle,
                            message = state.error.message,
                            retryLabel = strings.retryLabel,
                            onRetry = onRefresh,
                            modifier = Modifier.testTag("home-error-state"),
                        )
                    }
                }

                // Urgent notices stay visible above shortcuts
                val notices = state.home?.notices.orEmpty()
                val urgentNotices = notices.filter {
                    it.severity == AppGetHomeResponseNoticesItemSeverity.CRITICAL ||
                        it.severity == AppGetHomeResponseNoticesItemSeverity.WARNING
                }
                if (urgentNotices.isNotEmpty()) {
                    item(key = "urgent-notices") {
                        Column(verticalArrangement = Arrangement.spacedBy(spacing.xs)) {
                            urgentNotices.forEach { notice ->
                                val severity = if (notice.severity == AppGetHomeResponseNoticesItemSeverity.CRITICAL) {
                                    KitAlertSeverity.Error
                                } else {
                                    KitAlertSeverity.Warning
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

                // Service shortcuts grid (adaptive columns for narrow phones and large text)
                val shortcuts = enabledServiceCodes.filter { it != "dashboard" }
                if (shortcuts.isNotEmpty()) {
                    item(key = "shortcuts") {
                        val fontScale = LocalDensity.current.fontScale
                        Column(verticalArrangement = Arrangement.spacedBy(spacing.sm)) {
                            Text(
                                text = strings.servicesTitle,
                                style = KitTheme.type.sectionTitle,
                                color = colors.textPrimary,
                                modifier = Modifier.semantics { heading() },
                            )
                            KitCard(modifier = Modifier.fillMaxWidth().testTag("home-shortcuts")) {
                                BoxWithConstraints(modifier = Modifier.fillMaxWidth()) {
                                    val columns = when {
                                        fontScale > 1.6f || maxWidth < 260.dp -> 2
                                        fontScale >= 1.3f || maxWidth < 340.dp -> 3
                                        else -> 4
                                    }
                                    val rows = shortcuts.chunked(columns)
                                    Column(verticalArrangement = Arrangement.spacedBy(spacing.xs)) {
                                        rows.forEach { chunk ->
                                            Row(
                                                modifier = Modifier.fillMaxWidth(),
                                                horizontalArrangement = Arrangement.spacedBy(spacing.xs),
                                                verticalAlignment = Alignment.Top,
                                            ) {
                                                chunk.forEach { code ->
                                                    ShortcutCell(
                                                        code = code,
                                                        label = DashboardServiceLabels.label(code, lang),
                                                        hint = rememberAgentStrings().serviceRegisterHint
                                                            .takeIf { code in registerServiceCodes },
                                                        onClick = { onOpenService(code) },
                                                        modifier = Modifier.weight(1f),
                                                    )
                                                }
                                                repeat(columns - chunk.size) {
                                                    Box(modifier = Modifier.weight(1f))
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }

                // Poster carousel moved below service shortcuts (UX-5.1)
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
                        items = serverBanners + bundledStarterPosters(lang),
                    )
                }

                // Informational notices
                val infoNotices = notices.filter {
                    it.severity == AppGetHomeResponseNoticesItemSeverity.INFO
                }
                if (infoNotices.isNotEmpty()) {
                    item(key = "notices") {
                        Column(verticalArrangement = Arrangement.spacedBy(spacing.sm)) {
                            Text(
                                text = strings.noticesTitle,
                                style = KitTheme.type.sectionTitle,
                                color = colors.textPrimary,
                                modifier = Modifier.semantics { heading() },
                            )
                            infoNotices.forEach { notice ->
                                KitAlertBanner(
                                    message = notice.body,
                                    severity = KitAlertSeverity.Info,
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
                                text = strings.recentTransactionsTitle,
                                style = KitTheme.type.sectionTitle,
                                color = colors.textPrimary,
                                modifier = Modifier.semantics { heading() },
                            )
                            KitButton(
                                label = strings.viewAllReports,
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
                                    strings.noRecentTitle
                                } else {
                                    strings.noRecentFilteredTitle
                                },
                                description = strings.noRecentDescription,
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
    hint: String? = null,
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
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
            textAlign = TextAlign.Center,
        )
        if (hint != null) {
            Text(
                text = hint,
                style = KitTheme.type.caption,
                color = colors.textSecondary,
                textAlign = TextAlign.Center,
                modifier = Modifier.testTag("shortcut-$code-register-hint"),
            )
        }
    }
}

@Composable
private fun RecentTransactionCard(
    item: AppListTransactionsResponseItemsItem,
    onClick: () -> Unit,
) {
    val strings = rememberDashboardStrings()
    val lang = LocalConfiguration.current.locales[0]?.language ?: "en"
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
                        text = DashboardServiceLabels.label(item.service.serviceCode(), lang),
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
                    label = status.displayLabel(strings),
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
    onExport: () -> Unit = {},
    onExportSaved: (SaveResult) -> Unit = {},
) {
    val strings = rememberDashboardStrings()
    val lang = LocalConfiguration.current.locales[0]?.language ?: "en"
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
            title = strings.reportsTitle,
            onBack = onBack,
            frameActions = frameActions,
            onRefresh = onRefresh,
        )

        // Service chips/groups up top (All + each enabled service), plus Ledger entry + scope strip
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .background(colors.surface)
                .padding(horizontal = spacing.lg, vertical = spacing.sm),
            verticalArrangement = Arrangement.spacedBy(spacing.xs),
        ) {
            val serviceChoices: List<String?> = listOf(null) + availableServices
            val chipsListState = rememberLazyListState()
            LaunchedEffect(state.selectedService, availableServices) {
                val idx = serviceChoices.indexOf(state.selectedService).coerceAtLeast(0)
                chipsListState.animateScrollToItem(idx)
            }
            Box(
                modifier = Modifier.fillMaxWidth(),
            ) {
                LazyRow(
                    state = chipsListState,
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("reports-service-chips"),
                    horizontalArrangement = Arrangement.spacedBy(spacing.xs),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    items(items = serviceChoices, key = { it ?: "__all__" }) { svc ->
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
                            leadingIcon = if (selected) {
                                {
                                    Icon(
                                        imageVector = Icons.Filled.Check,
                                        contentDescription = null,
                                        modifier = Modifier.size(16.dp),
                                    )
                                }
                            } else {
                                null
                            },
                            label = {
                                Text(
                                    text = if (svc == null) strings.allServicesLabel else DashboardServiceLabels.label(svc, lang),
                                    style = KitTheme.type.caption.copy(
                                        fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal,
                                    ),
                                )
                            },
                            colors = FilterChipDefaults.filterChipColors(
                                selectedContainerColor = colors.primarySubtle,
                                selectedLabelColor = colors.primary,
                                selectedLeadingIconColor = colors.primary,
                                containerColor = colors.surface,
                                labelColor = colors.textSecondary,
                            ),
                            border = FilterChipDefaults.filterChipBorder(
                                enabled = true,
                                selected = selected,
                                borderColor = colors.border,
                                selectedBorderColor = colors.primary,
                                selectedBorderWidth = 1.5.dp,
                            ),
                            modifier = Modifier.testTag("reports-service-chip-${svc ?: "all"}"),
                        )
                    }
                }
                if (chipsListState.canScrollForward) {
                    Box(
                        modifier = Modifier
                            .align(Alignment.CenterEnd)
                            .width(28.dp)
                            .height(40.dp)
                            .background(
                                Brush.horizontalGradient(
                                    colors = listOf(Color.Transparent, colors.surface),
                                ),
                            )
                            .testTag("reports-service-chips-overflow"),
                    )
                }
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(spacing.xs),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                val scopeLabel = state.selectedService?.let { DashboardServiceLabels.label(it, lang) } ?: strings.allServicesLabel
                val fromDisplay = formatIstDate(state.range.from)
                val toDisplay = formatIstDate(state.range.to)
                Text(
                    text = "$scopeLabel · " +
                        if (state.range.from == state.range.to) fromDisplay else "$fromDisplay – $toDisplay",
                    style = KitTheme.type.small,
                    color = colors.textSecondary,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f).testTag("reports-scope-label"),
                )
                if (onOpenStatement != null) {
                    KitButton(
                        label = strings.ledgerButtonLabel,
                        onClick = onOpenStatement,
                        variant = KitButtonVariant.Outline,
                        size = KitButtonSize.Sm,
                        modifier = Modifier.testTag("reports-open-ledger"),
                    )
                }
                KitButton(
                    label = strings.filtersLabel,
                    onClick = { filterSheetOpen = true },
                    variant = KitButtonVariant.Outline,
                    size = KitButtonSize.Sm,
                    modifier = Modifier.testTag("reports-filter-chip"),
                )
            }
        }
        KitDivider()
        ReportExportBar(state = state, onExport = onExport)
        SaveFileEffect(file = state.exportFile, onResult = onExportSaved)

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
                strings.reportsEmptyFilteredDesc
            } else {
                strings.reportsEmptyDesc
            },
            emptyAction = if (state.hasActiveFilters) {
                {
                    KitButton(
                        label = strings.clearFilters,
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

/** CSV export of the chosen service for the current filters. */
@Composable
private fun ReportExportBar(state: ReportsUiState, onExport: () -> Unit) {
    val strings = rememberDashboardFormStrings()
    val spacing = KitTheme.spacing
    Column(
        modifier = Modifier.fillMaxWidth().padding(horizontal = spacing.lg, vertical = spacing.xs),
        verticalArrangement = Arrangement.spacedBy(spacing.xs),
    ) {
        if (state.selectedService == null) {
            Text(
                text = strings.exportChooseService,
                style = KitTheme.type.small,
                color = KitTheme.colors.textSecondary,
                modifier = Modifier.testTag("report-export-hint"),
            )
        } else {
            KitButton(
                label = strings.exportCsv,
                onClick = onExport,
                variant = KitButtonVariant.Outline,
                size = KitButtonSize.Sm,
                loading = state.exporting,
                modifier = Modifier.testTag("report-export"),
            )
        }
        state.exportError?.let {
            KitAlertBanner(
                severity = KitAlertSeverity.Warning,
                message = it,
                modifier = Modifier.testTag("report-export-error"),
            )
        }
        if (state.exportSaved) {
            KitAlertBanner(
                severity = KitAlertSeverity.Success,
                message = strings.exportSaved,
                modifier = Modifier.testTag("report-export-saved"),
            )
        }
    }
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
    val strings = rememberDashboardStrings()
    val lang = LocalConfiguration.current.locales[0]?.language ?: "en"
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
        title = strings.filtersLabel,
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
                label = strings.serviceLabel,
                options = serviceOptions,
                selected = service,
                onSelect = { next ->
                    if (next != service) {
                        serviceFilters = emptyMap()
                    }
                    service = next
                },
                optionLabel = { it?.let { code -> DashboardServiceLabels.label(code, lang) } ?: strings.allServicesLabel },
            )
            KitSelect(
                label = strings.dateRangeLabel,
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
                    label = strings.fromDateLabel,
                    placeholder = "2026-12-01",
                    error = dateError,
                )
                KitTextField(
                    value = toText,
                    onValueChange = { toText = it; dateError = null },
                    label = strings.toDateLabel,
                    placeholder = "2026-12-12",
                )
            }
            if (service != null) {
                KitTextField(
                    value = searchText,
                    onValueChange = { searchText = it },
                    label = strings.searchLabel,
                    placeholder = strings.searchPlaceholder,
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
                        optionLabel = { v -> if (v.isBlank()) strings.allServicesLabel else (labelByValue[v] ?: v) },
                    )
                }
            }
            Text(
                text = strings.invoicePdfNote,
                style = KitTheme.type.caption,
                color = KitTheme.colors.textSecondary,
            )
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(spacing.sm),
            ) {
                KitButton(
                    label = strings.clearFilters,
                    onClick = onClear,
                    variant = KitButtonVariant.Outline,
                    modifier = Modifier.weight(1f),
                )
                KitButton(
                    label = strings.applyFilters,
                    onClick = {
                        if (preset == DatePreset.CUSTOM) {
                            val validationError = validateDateRange(fromText, toText, maxInclusiveDays = 31, lang = lang)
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
    val strings = rememberDashboardStrings()
    val lang = LocalConfiguration.current.locales[0]?.language ?: "en"
    val colors = KitTheme.colors
    val spacing = KitTheme.spacing
    var rangeSheetOpen by rememberSaveable { mutableStateOf(false) }
    val balanceRevealState = rememberBalanceRevealState(sessionLocked = sessionLocked)
    val balanceRevealed = balanceRevealState.value

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.background)
            .testTag("statement-screen"),
    ) {
        DashboardTopBar(
            title = strings.statementTitle,
            onBack = onBack,
            onRefresh = onRefresh,
            extraAction = {
                IconButton(
                    onClick = { rangeSheetOpen = true },
                    modifier = Modifier.testTag("statement-range-button"),
                ) {
                    Icon(
                        imageVector = Icons.Filled.DateRange,
                        contentDescription = strings.dateRangeLabel,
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
                    label = strings.fullReportsButtonLabel,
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
                label = strings.walletBalance,
                textStyle = KitTheme.type.bodyMedium,
                modifier = Modifier.testTag("statement-wallet-balance"),
                revealState = balanceRevealState,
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
                    title = strings.statementErrorTitle,
                    message = state.error.message,
                    retryLabel = strings.retryLabel,
                    onRetry = onRefresh,
                    modifier = Modifier.padding(spacing.lg),
                )
            }
            state.items.isEmpty() -> {
                KitEmptyState(
                    title = strings.statementEmptyTitle,
                    description = strings.statementEmptyDescription,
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
                                            text = strings.openingBalanceLabel,
                                            style = KitTheme.type.caption,
                                            color = colors.textSecondary,
                                        )
                                        Text(
                                            text = if (balanceRevealed) formatRupees(opening) else AgentStrings.balanceMask,
                                            style = KitTheme.type.bodyMedium.copy(fontWeight = FontWeight.SemiBold),
                                            color = colors.textPrimary,
                                            modifier = Modifier.testTag("statement-opening-balance"),
                                        )
                                    }
                                    Column(
                                        modifier = Modifier.weight(1f),
                                        horizontalAlignment = Alignment.End,
                                    ) {
                                        Text(
                                            text = strings.closingBalanceLabel,
                                            style = KitTheme.type.caption,
                                            color = colors.textSecondary,
                                        )
                                        Text(
                                            text = if (balanceRevealed) formatRupees(closing) else AgentStrings.balanceMask,
                                            style = KitTheme.type.bodyMedium.copy(fontWeight = FontWeight.SemiBold),
                                            color = colors.textPrimary,
                                            modifier = Modifier.testTag("statement-closing-balance"),
                                        )
                                    }
                                }
                            }
                        }
                    }
                    items(items = state.items, key = { it.id }) { entry ->
                        StatementEntryCard(
                            entry = entry,
                            balanceRevealed = balanceRevealed,
                            onOpenReceipt = onOpenReceipt,
                        )
                    }
                    item(key = "statement-footer") {
                        when {
                            state.loading -> KitSkeletonCard()
                            !state.endReached -> KitButton(
                                label = strings.loadMore,
                                onClick = onLoadMore,
                                variant = KitButtonVariant.Outline,
                                modifier = Modifier.fillMaxWidth(),
                            )
                            else -> Text(
                                text = strings.endOfStatement,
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
    balanceRevealed: Boolean,
    onOpenReceipt: (String) -> Unit,
) {
    val strings = rememberDashboardStrings()
    val lang = LocalConfiguration.current.locales[0]?.language ?: "en"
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
            val balanceDisplay = if (balanceRevealed) formatRupees(entry.balanceAfter) else AgentStrings.balanceMask
            Text(
                text = "${strings.balanceAfterLabel}: $balanceDisplay",
                style = KitTheme.type.caption,
                color = colors.textSecondary,
                modifier = Modifier.testTag("statement-entry-balance-${entry.id}"),
            )
            entry.transactionReference?.takeIf { it.isNotBlank() }?.let { ref ->
                KitButton(
                    label = strings.openTransaction,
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
    val strings = rememberDashboardStrings()
    val lang = LocalConfiguration.current.locales[0]?.language ?: "en"
    val spacing = KitTheme.spacing
    val presets = listOf(DatePreset.TODAY, DatePreset.LAST_7_DAYS, DatePreset.THIS_MONTH, DatePreset.CUSTOM)
    var preset by remember { mutableStateOf(currentPreset) }
    var fromText by remember { mutableStateOf(currentRange.from) }
    var toText by remember { mutableStateOf(currentRange.to) }
    var dateError by remember { mutableStateOf<String?>(null) }

    KitBottomSheet(
        onDismissRequest = onDismiss,
        title = strings.dateRangeLabel,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(bottom = spacing.lg),
            verticalArrangement = Arrangement.spacedBy(spacing.md),
        ) {
            KitSelect(
                label = strings.dateRangeLabel,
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
                    label = strings.fromDateLabel,
                    placeholder = "2026-12-01",
                    error = dateError,
                )
                KitTextField(
                    value = toText,
                    onValueChange = { toText = it; dateError = null },
                    label = strings.toDateLabel,
                    placeholder = "2026-12-12",
                )
            }
            KitButton(
                label = strings.applyFilters,
                onClick = {
                    if (preset == DatePreset.CUSTOM) {
                        val validationError = validateDateRange(fromText, toText, maxInclusiveDays = 31, lang = lang)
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
    onOpenCommission: () -> Unit = {},
    onOpenTerms: () -> Unit = {},
    onOpenIibf: () -> Unit = {},
    onOpenSupport: () -> Unit = {},
    onOpenReferrals: () -> Unit = {},
    onOpenNetworkConsent: () -> Unit = {},
    onOpenDownloads: () -> Unit = {},
    onOpenRefunds: () -> Unit = {},
    onOpenKyc: () -> Unit = {},
) {
    val strings = rememberDashboardStrings()
    val lang = LocalConfiguration.current.locales[0]?.language ?: "en"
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
            title = strings.profileTitle,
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
                    title = strings.errorTitle,
                    message = state.error.message,
                    retryLabel = strings.retryLabel,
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
                                        text = profile?.name ?: strings.accountSection,
                                        style = KitTheme.type.sectionTitle,
                                        color = colors.textPrimary,
                                        modifier = Modifier.semantics { heading() },
                                    )
                                    val code = state.sessionAgentCode ?: profile?.id
                                    if (!code.isNullOrBlank()) {
                                        Text(
                                            text = "${strings.agentCodeLabel}: $code",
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
                                    rows = listOf(KitKeyValueRow(strings.mobileLabel, masked)),
                                )
                            }
                        }
                    }

                    // Profile hub navigation items (DR6, AU8, AU9)
                    item(key = "hub-links") {
                        KitCard(modifier = Modifier.fillMaxWidth().testTag("profile-hub-card")) {
                            ProfileHubItem(
                                title = strings.myDetailsTitle,
                                subtitle = strings.myDetailsSubtitle,
                                icon = Icons.Filled.Person,
                                onClick = onOpenDetails,
                                testTag = "profile-nav-details",
                            )
                            KitDivider()
                            ProfileHubItem(
                                title = strings.securityTitle,
                                subtitle = strings.securitySubtitle,
                                icon = Icons.Filled.Lock,
                                onClick = onOpenSecurity,
                                testTag = "profile-nav-security",
                            )
                            KitDivider()
                            ProfileHubItem(
                                title = strings.devicesTitle,
                                subtitle = strings.devicesSubtitle,
                                icon = Icons.Filled.Phone,
                                onClick = onOpenDevices,
                                testTag = "profile-nav-devices",
                            )
                            KitDivider()
                            ProfileHubItem(
                                title = strings.commissionTitle,
                                subtitle = strings.commissionSubtitle,
                                icon = Icons.Filled.Info,
                                onClick = onOpenCommission,
                                testTag = "profile-nav-commission",
                            )
                            KitDivider()
                            ProfileHubItem(
                                title = strings.termsTitle,
                                subtitle = strings.termsSubtitle,
                                icon = Icons.AutoMirrored.Filled.List,
                                onClick = onOpenTerms,
                                testTag = "profile-nav-terms",
                            )
                            KitDivider()
                            ProfileHubItem(
                                title = strings.networkConsentTitle,
                                subtitle = strings.networkConsentSubtitle,
                                icon = Icons.Filled.Share,
                                onClick = onOpenNetworkConsent,
                                testTag = "profile-nav-network-consent",
                            )
                            KitDivider()
                            ProfileHubItem(
                                title = strings.iibfTitle,
                                subtitle = strings.iibfSubtitle,
                                icon = Icons.Filled.Info,
                                onClick = onOpenIibf,
                                testTag = "profile-nav-iibf",
                            )
                            KitDivider()
                            ProfileHubItem(
                                title = strings.referralsTitle,
                                subtitle = strings.referralsSubtitle,
                                icon = Icons.Filled.Share,
                                onClick = onOpenReferrals,
                                testTag = "profile-nav-referrals",
                            )
                            KitDivider()
                            ProfileHubItem(
                                title = strings.supportTitle,
                                subtitle = strings.supportSubtitle,
                                icon = Icons.Filled.Info,
                                onClick = onOpenSupport,
                                testTag = "profile-nav-support",
                            )
                            KitDivider()
                            ProfileHubItem(
                                title = rememberKycStrings().title,
                                subtitle = rememberKycStrings().statusDescription,
                                icon = Icons.Filled.Info,
                                onClick = onOpenKyc,
                                testTag = "profile-nav-kyc",
                            )
                            KitDivider()
                            ProfileHubItem(
                                title = rememberDownloadsStrings().title,
                                subtitle = rememberDownloadsStrings().subtitle,
                                icon = Icons.AutoMirrored.Filled.List,
                                onClick = onOpenDownloads,
                                testTag = "profile-nav-downloads",
                            )
                            KitDivider()
                            ProfileHubItem(
                                title = rememberRefundsStrings().title,
                                subtitle = rememberRefundsStrings().subtitle,
                                icon = Icons.AutoMirrored.Filled.List,
                                onClick = onOpenRefunds,
                                testTag = "profile-nav-refunds",
                            )
                        }
                    }

                    // Sign out at the bottom with confirmation (DR6)
                    item(key = "sign-out") {
                        KitButton(
                            label = strings.signOutLabel,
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
            title = strings.signOutConfirmTitle,
            onDismissRequest = { showSignOutConfirm = false },
            confirmLabel = strings.signOutLabel,
            onConfirm = {
                showSignOutConfirm = false
                onSignOut()
            },
            dismissLabel = strings.cancelLabel,
            onDismiss = { showSignOutConfirm = false },
        ) {
            Text(
                text = strings.signOutConfirmBody,
                style = KitTheme.type.body,
                color = colors.textPrimary,
            )
        }
    }

    state.outcomeSuccessMessage?.let { msg ->
        AgentOutcomeDialog(
            status = ReceiptStatus.SUCCESS,
            title = strings.termsSection,
            message = msg,
            closeLabel = strings.closeLabel,
            onClose = onDismissOutcome,
        )
    }

    val biometricError = state.biometricError
    val errorMessage = biometricError?.message ?: state.outcomeError?.message
    if (errorMessage != null) {
        AgentOutcomeDialog(
            status = ReceiptStatus.FAILED,
            title = if (biometricError != null) strings.biometricErrorTitle else strings.errorTitle,
            message = errorMessage,
            closeLabel = strings.closeLabel,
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
    val strings = rememberDashboardStrings()
    val lang = LocalConfiguration.current.locales[0]?.language ?: "en"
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
                label = if (isAccepted) strings.accepted else strings.pendingAcceptance,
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
            label = strings.readTerms,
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
    onRaiseComplaint: ((service: String?, reference: String?) -> Unit)? = null,
) {
    val strings = rememberDashboardStrings()
    val lang = LocalConfiguration.current.locales[0]?.language ?: "en"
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
            title = strings.receiptTitle,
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
                    title = strings.errorTitle,
                    message = state.error.message,
                    retryLabel = strings.retryLabel,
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
                    onRaiseComplaint = onRaiseComplaint?.let { cb ->
                        { cb(state.serviceCode, state.transactionId ?: receipt.reference) }
                    },
                    modifier = Modifier.weight(1f),
                )
            }
        }
    }
}
