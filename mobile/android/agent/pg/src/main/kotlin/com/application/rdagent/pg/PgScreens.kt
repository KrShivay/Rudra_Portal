package com.application.rdagent.pg

import android.annotation.SuppressLint
import android.content.pm.ApplicationInfo
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.List
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.filled.AccountBox
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.DateRange
import androidx.compose.material.icons.filled.KeyboardArrowDown
import androidx.compose.material.icons.filled.Menu
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.Share
import androidx.compose.material.icons.filled.ShoppingCart
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import com.application.rdagent.common.api.generated.AppGetPgConfigResponseCategoriesItemId
import com.application.rdagent.common.api.generated.AppGetPgPaymentResponseStatus
import com.application.rdagent.common.api.generated.AppGetPgReportResponseActionsItemActionsItem
import com.application.rdagent.common.api.generated.AppListPgAccountsResponseItemsItem
import com.application.rdagent.common.api.generated.AppListPgAccountsResponseItemsItemStatus
import com.application.rdagent.common.api.generated.AppListPgCustomerAccountsResponseItemsItemStatus
import com.application.rdagent.common.api.generated.AppLookupPgCustomerResponseStatus
import com.application.rdagent.common.ui.AgentAmountFieldWithPresets
import com.application.rdagent.common.ui.AgentOutcomeDialog
import com.application.rdagent.common.ui.MaskedBalance
import com.application.rdagent.common.ui.WalletBalanceRow
import com.application.rdagent.common.ui.ReceiptScreen
import com.application.rdagent.common.ui.ReceiptStatus
import com.application.rdagent.common.ui.SupportDetails
import com.application.rdagent.common.ui.createReceiptImageUri
import com.application.rdagent.common.ui.formatRupees
import com.application.rdagent.common.ui.formatIstDateTime
import com.application.rdagent.common.ui.shareReceipt
import dev.rd.kit.ui.components.KitAlertBanner
import dev.rd.kit.ui.components.KitAlertSeverity
import dev.rd.kit.ui.components.KitBottomSheet
import dev.rd.kit.ui.components.KitButton
import dev.rd.kit.ui.components.KitButtonSize
import dev.rd.kit.ui.components.KitButtonVariant
import dev.rd.kit.ui.components.KitCard
import dev.rd.kit.ui.components.KitDivider
import dev.rd.kit.ui.components.KitDatePickerField
import dev.rd.kit.ui.components.KitEmptyState
import dev.rd.kit.ui.components.KitErrorState
import dev.rd.kit.ui.components.KitIconButton
import dev.rd.kit.ui.components.KitKeyValueList
import dev.rd.kit.ui.components.KitKeyValueRow
import dev.rd.kit.ui.components.KitModalDialog
import dev.rd.kit.ui.components.KitSearchSelect
import dev.rd.kit.ui.components.KitSegmentedTabs
import dev.rd.kit.ui.components.KitSelect
import dev.rd.kit.ui.components.KitSelectableTile
import dev.rd.kit.ui.components.KitSkeletonCard
import dev.rd.kit.ui.components.KitStatus
import dev.rd.kit.ui.components.KitStatusPill
import dev.rd.kit.ui.components.KitStickyBottomBar
import dev.rd.kit.ui.components.KitTextField
import dev.rd.kit.ui.components.KitTopAppBar
import dev.rd.kit.ui.theme.KitTheme
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

@OptIn(ExperimentalLayoutApi::class, ExperimentalMaterial3Api::class)
@Composable
fun PgHomeScreen(
    state: PgUiState,
    agentCode: String?,
    onBack: () -> Unit,
    onRetryInitial: () -> Unit,
    onRefreshWallet: () -> Unit,
    onOpenSettle: () -> Unit,
    onOpenAccounts: () -> Unit,
    onOpenReports: () -> Unit,
    onOpenDmp: () -> Unit = {},
    onOpenVendorTransfer: () -> Unit = {},
    onOpenIntraFt: () -> Unit = {},
    onOpenInterFt: () -> Unit = {},
    onOpenAddFunds: () -> Unit = {},
    onOpenCreditRequest: () -> Unit = {},
    onSelectStatsPeriod: (PgStatsPeriod) -> Unit,
    onSelectMode: (PgMode) -> Unit,
    onCustomerMobileChange: (String) -> Unit,
    onLookupCustomer: () -> Unit,
    onChangeCustomer: () -> Unit,
    onSendOnboardingOtp: () -> Unit,
    onOnboardingOtpChange: (String) -> Unit,
    onVerifyOnboardingOtp: () -> Unit,
    onStartKyc: () -> Unit,
    onCheckKycStatus: () -> Unit,
    onCustomerEmailChange: (String) -> Unit,
    onSaveCustomerEmail: () -> Unit,
    onSelectCustomerAccount: (String) -> Unit,
    onAddCustomerAccount: () -> Unit,
    onPayerMobileChange: (String) -> Unit,
    onSelectMethod: (PgMethod) -> Unit,
    onSelectCategory: (AppGetPgConfigResponseCategoriesItemId) -> Unit,
    onBinChange: (String) -> Unit,
    onLast4Change: (String) -> Unit,
    onAmountChange: (String) -> Unit,
    onSelectSuggestedAmount: (Long) -> Unit,
    onContinue: () -> Unit,
    onDismissOutcome: () -> Unit,
    onRefreshToday: () -> Unit = {},
    onLoadMoreToday: () -> Unit = {},
    onOpenTodayReceipt: (String) -> Unit = {},
) {
    val colors = KitTheme.colors
    val strings = rememberPgStrings()
    val tStrings = rememberPgTransferStrings()
    val listState = rememberLazyListState()
    val customerMobileFocus = remember { FocusRequester() }
    val customerEmailFocus = remember { FocusRequester() }
    val payerMobileFocus = remember { FocusRequester() }
    val binFocus = remember { FocusRequester() }
    val last4Focus = remember { FocusRequester() }
    val amountFocus = remember { FocusRequester() }

    LaunchedEffect(state.validationErrorTick) {
        if (state.validationErrorTick == 0) return@LaunchedEffect
        val err = state.fieldErrors
        when {
            err.customerMobile != null -> {
                listState.animateScrollToItem(2)
                runCatching { customerMobileFocus.requestFocus() }
            }
            err.customerEmail != null -> {
                listState.animateScrollToItem(2)
                runCatching { customerEmailFocus.requestFocus() }
            }
            err.customerAccount != null -> {
                listState.animateScrollToItem(2)
            }
            err.payerMobile != null -> {
                listState.animateScrollToItem(2)
                runCatching { payerMobileFocus.requestFocus() }
            }
            err.category != null -> {
                listState.animateScrollToItem(3)
            }
            err.bin != null -> {
                listState.animateScrollToItem(3)
                runCatching { binFocus.requestFocus() }
            }
            err.last4 != null -> {
                listState.animateScrollToItem(3)
                runCatching { last4Focus.requestFocus() }
            }
            err.amount != null -> {
                listState.animateScrollToItem(3)
                runCatching { amountFocus.requestFocus() }
            }
        }
    }

    val effectiveMethod = if (state.mode == PgMode.SETTLE_NOW) PgMethod.CARD else state.method
    val showCollectionForm = state.mode == PgMode.SETTLE_LATER || (state.customer?.isVerified() == true)
    var showMoreSheet by rememberSaveable { mutableStateOf(false) }
    var showZeroStats by rememberSaveable { mutableStateOf(false) }

    Scaffold(
        containerColor = colors.background,
        topBar = {
            KitTopAppBar(
                title = strings.title,
                onBack = onBack,
                actions = {
                    KitIconButton(
                        icon = Icons.Filled.AccountBox,
                        contentDescription = strings.accountsAction,
                        onClick = onOpenAccounts,
                        modifier = Modifier.testTag("pg-topbar-accounts-button"),
                    )
                    KitIconButton(
                        icon = Icons.AutoMirrored.Filled.List,
                        contentDescription = strings.reportsAction,
                        onClick = onOpenReports,
                        modifier = Modifier.testTag("pg-topbar-reports-button"),
                    )
                },
            )
        },
        bottomBar = {
            if (showCollectionForm && state.config != null && !state.loadingInitial) {
                KitStickyBottomBar {
                    KitButton(
                        label = strings.getQuote,
                        onClick = onContinue,
                        loading = state.quoting,
                        busyLabel = strings.checking,
                        enabled = !state.quoting,
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("pg-continue"),
                    )
                }
            }
        },
    ) { padding ->
        LazyColumn(
            state = listState,
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .testTag("pg-home-list"),
            contentPadding = PaddingValues(KitTheme.spacing.md),
            verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
        ) {
            // 0: PG Wallet Balance + Settle button
            item {
                LocalPgPendingBanner.current()
                KitCard(modifier = Modifier.fillMaxWidth()) {
                    Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm)) {
                        MaskedBalance(
                            amountPaise = state.pgWalletBalancePaise,
                            onRefresh = onRefreshWallet,
                            refreshing = state.pgWalletLoading,
                            label = strings.pgWalletLabel,
                            modifier = Modifier.testTag("pg-wallet-balance"),
                        )
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .testTag("pg-hub-grid"),
                        ) {
                            KitDivider()
                            Row(
                                horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.xs),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(vertical = KitTheme.spacing.xs),
                            ) {
                                PgHubActionTile(
                                    title = strings.settleWalletAction,
                                    icon = Icons.AutoMirrored.Filled.Send,
                                    onClick = onOpenSettle,
                                    modifier = Modifier
                                        .weight(1f)
                                        .testTag("pg-settle-button"),
                                )
                                PgHubActionTile(
                                    title = strings.accountsAction,
                                    icon = Icons.Filled.AccountBox,
                                    onClick = onOpenAccounts,
                                    modifier = Modifier
                                        .weight(1f)
                                        .testTag("pg-accounts-button"),
                                )
                            }
                            KitDivider()
                            Row(
                                horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.xs),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(vertical = KitTheme.spacing.xs),
                            ) {
                                PgHubActionTile(
                                    title = strings.reportsAction,
                                    icon = Icons.AutoMirrored.Filled.List,
                                    onClick = onOpenReports,
                                    modifier = Modifier
                                        .weight(1f)
                                        .testTag("pg-reports-button"),
                                )
                                PgHubActionTile(
                                    title = tStrings.intraFtAction,
                                    icon = Icons.Filled.Person,
                                    onClick = onOpenIntraFt,
                                    modifier = Modifier
                                        .weight(1f)
                                        .testTag("pg-intra-ft-button"),
                                )
                            }
                            KitDivider()
                            Row(
                                horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.xs),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(vertical = KitTheme.spacing.xs),
                            ) {
                                PgHubActionTile(
                                    title = tStrings.interFtAction,
                                    icon = Icons.Filled.Share,
                                    onClick = onOpenInterFt,
                                    modifier = Modifier
                                        .weight(1f)
                                        .testTag("pg-inter-ft-button"),
                                )
                                PgHubActionTile(
                                    title = tStrings.addFundsAction,
                                    icon = Icons.Filled.Add,
                                    onClick = onOpenAddFunds,
                                    modifier = Modifier
                                        .weight(1f)
                                        .testTag("pg-add-funds-button"),
                                )
                            }
                            KitDivider()
                            KitButton(
                                label = strings.moreActions,
                                onClick = { showMoreSheet = true },
                                variant = KitButtonVariant.Text,
                                size = KitButtonSize.Sm,
                                leadingIcon = Icons.Filled.KeyboardArrowDown,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .testTag("pg-more-button"),
                            )
                        }
                    }
                }
            }

            if (state.loadingInitial) {
                item {
                    KitSkeletonCard()
                }
                return@LazyColumn
            }

            state.initialError?.let { err ->
                item {
                    KitErrorState(
                        title = strings.configLoadFailed,
                        message = err,
                        retryLabel = strings.retry,
                        onRetry = onRetryInitial,
                    )
                }
                return@LazyColumn
            }

            // 1: Quick stats (Daily / Monthly)
            item {
                KitCard(modifier = Modifier.fillMaxWidth()) {
                    Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm)) {
                        Text(
                            text = strings.quickStatsTitle,
                            style = KitTheme.type.sectionTitle,
                            color = colors.textPrimary,
                        )
                        KitSegmentedTabs(
                            tabs = PgStatsPeriod.entries,
                            selected = state.statsPeriod,
                            onSelect = onSelectStatsPeriod,
                            tabLabel = { if (it == PgStatsPeriod.DAILY) strings.statsDaily else strings.statsMonthly },
                            tabTestTag = { "pg-stats-tab-${it.name.lowercase()}" },
                            modifier = Modifier
                                .fillMaxWidth()
                                .testTag("pg-stats-tabs"),
                        )
                        val totals = state.stats?.totals.orEmpty()
                        val hasNonZero = totals.any { it.count > 0L || it.amount > 0L }
                        if (totals.isEmpty()) {
                            Text(
                                text = strings.statsEmpty,
                                style = KitTheme.type.small,
                                color = colors.textMuted,
                            )
                        } else if (!hasNonZero && !showZeroStats) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(
                                    text = strings.statsZeroSummary,
                                    style = KitTheme.type.small,
                                    color = colors.textMuted,
                                    modifier = Modifier.weight(1f),
                                )
                                KitButton(
                                    label = strings.statsShowDetails,
                                    onClick = { showZeroStats = true },
                                    variant = KitButtonVariant.Text,
                                    size = KitButtonSize.Sm,
                                    modifier = Modifier.testTag("pg-stats-toggle"),
                                )
                            }
                        } else {
                            KitKeyValueList(
                                rows = totals.map { item ->
                                    KitKeyValueRow(
                                        label = "${strings.categoryLabel(item.category)} (${item.count})",
                                        value = formatRupees(item.amount),
                                    )
                                },
                            )
                            if (!hasNonZero) {
                                KitButton(
                                    label = strings.statsHideDetails,
                                    onClick = { showZeroStats = false },
                                    variant = KitButtonVariant.Text,
                                    size = KitButtonSize.Sm,
                                    modifier = Modifier.testTag("pg-stats-toggle"),
                                )
                            }
                        }
                        Text(
                            text = strings.statsDisclaimer,
                            style = KitTheme.type.caption,
                            color = colors.textMuted,
                        )
                    }
                }
            }

            // 2: Mode selector + Customer onboarding (Settle Now) or Payer mobile (Settle Later)
            item {
                Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md)) {
                    KitSegmentedTabs(
                        tabs = PgMode.entries,
                        selected = state.mode,
                        onSelect = onSelectMode,
                        tabLabel = { if (it == PgMode.SETTLE_NOW) strings.modeSettleNow else strings.modeSettleLater },
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("pg-mode-tabs"),
                    )

                    if (state.mode == PgMode.SETTLE_NOW) {
                        CustomerOnboardingCard(
                            state = state,
                            strings = strings,
                            mobileFocus = customerMobileFocus,
                            emailFocus = customerEmailFocus,
                            onCustomerMobileChange = onCustomerMobileChange,
                            onLookupCustomer = onLookupCustomer,
                            onChangeCustomer = onChangeCustomer,
                            onSendOnboardingOtp = onSendOnboardingOtp,
                            onOnboardingOtpChange = onOnboardingOtpChange,
                            onVerifyOnboardingOtp = onVerifyOnboardingOtp,
                            onStartKyc = onStartKyc,
                            onCheckKycStatus = onCheckKycStatus,
                            onCustomerEmailChange = onCustomerEmailChange,
                            onSaveCustomerEmail = onSaveCustomerEmail,
                            onSelectCustomerAccount = onSelectCustomerAccount,
                            onAddCustomerAccount = onAddCustomerAccount,
                        )
                    } else {
                        KitCard(modifier = Modifier.fillMaxWidth()) {
                            Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm)) {
                                KitTextField(
                                    value = state.payerMobileInput,
                                    onValueChange = onPayerMobileChange,
                                    label = strings.payerMobileLabel,
                                    placeholder = strings.payerMobilePlaceholder,
                                    error = state.fieldErrors.payerMobile,
                                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .focusRequester(payerMobileFocus)
                                        .testTag("pg-payer-mobile"),
                                )
                                KitSegmentedTabs(
                                    tabs = PgMethod.entries,
                                    selected = state.method,
                                    onSelect = onSelectMethod,
                                    tabLabel = { if (it == PgMethod.CARD) strings.methodCard else strings.methodNetBanking },
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .testTag("pg-method-tabs"),
                                )
                            }
                        }
                    }
                }
            }

            // 3: Category, Card BIN + Last 4, Amount + Suggestions, Fee Slabs
            if (showCollectionForm) {
                item {
                    KitCard(modifier = Modifier.fillMaxWidth()) {
                        Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md)) {
                            val categories = state.config?.categories.orEmpty()
                            if (categories.isNotEmpty()) {
                                val selectedCategoryConfig = state.currentCategoryConfig()
                                KitSelect(
                                    label = strings.categoryLabel,
                                    options = categories,
                                    selected = selectedCategoryConfig,
                                    onSelect = { onSelectCategory(it.id) },
                                    optionLabel = { strings.categoryLabel(it.id) },
                                    helperText = selectedCategoryConfig?.let { cat ->
                                        "${formatRupees(cat.minAmount)} – ${formatRupees(cat.maxAmount)}"
                                    },
                                    error = state.fieldErrors.category,
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .testTag("pg-category-select"),
                                )
                            }

                            if (effectiveMethod == PgMethod.CARD) {
                                KitTextField(
                                    value = state.binInput,
                                    onValueChange = onBinChange,
                                    label = strings.binLabel,
                                    placeholder = strings.binPlaceholder,
                                    error = state.fieldErrors.bin,
                                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .focusRequester(binFocus)
                                        .testTag("pg-bin-input"),
                                )
                                KitTextField(
                                    value = state.last4Input,
                                    onValueChange = onLast4Change,
                                    label = strings.last4Label,
                                    placeholder = strings.last4Placeholder,
                                    error = state.fieldErrors.last4,
                                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .focusRequester(last4Focus)
                                        .testTag("pg-last4-input"),
                                )
                            }

                            val catConfig = state.currentCategoryConfig()
                            val suggestionsRupees = catConfig?.suggestedAmounts
                                .orEmpty()
                                .mapNotNull { paise -> (paise / 100L).takeIf { it > 0L } }
                            AgentAmountFieldWithPresets(
                                value = state.amountInput,
                                onValueChange = onAmountChange,
                                label = strings.amountLabel,
                                placeholder = strings.amountPlaceholder,
                                error = state.fieldErrors.amount,
                                presetsRupees = suggestionsRupees,
                                maxPaise = catConfig?.maxAmount ?: state.config?.maxAmount,
                                onPresetSelected = { rupees -> onSelectSuggestedAmount(rupees * 100L) },
                                fieldModifier = Modifier
                                    .fillMaxWidth()
                                    .focusRequester(amountFocus)
                                    .testTag("pg-amount-input"),
                            )
                        }
                    }
                }

                // Fee slabs
                val slabs = state.config?.feeSlabs.orEmpty()
                if (slabs.isNotEmpty()) {
                    item {
                        KitCard(modifier = Modifier.fillMaxWidth()) {
                            Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm)) {
                                Text(
                                    text = strings.feeSlabsTitle,
                                    style = KitTheme.type.sectionTitle,
                                    color = colors.textPrimary,
                                )
                                KitKeyValueList(
                                    rows = slabs.map { slab ->
                                        val label = buildString {
                                            append(slab.scheme ?: slab.method.name.lowercase().replace('_', ' '))
                                            slab.cardType?.let { append(" ${it.name.lowercase()}") }
                                            slab.category?.let { append(" (${it.name})") }
                                        }
                                        val pct = String.format("%.2f%%", slab.basisPoints / 100.0)
                                        KitKeyValueRow(label = label, value = pct)
                                    },
                                )
                            }
                        }
                    }
                }
            }

            item(key = "pg-today") {
                PgTodaySection(state, strings, onRefreshToday, onLoadMoreToday, onOpenTodayReceipt, onOpenReports)
            }
        }
    }

    state.outcomeDialog?.let { dlg ->
        AgentOutcomeDialog(
            status = dlg.status,
            title = dlg.title,
            message = dlg.message,
            onClose = onDismissOutcome,
            support = SupportDetails(agentCode = agentCode, requestId = dlg.requestId),
        )
    }

    if (showMoreSheet) {
        KitBottomSheet(
            onDismissRequest = { showMoreSheet = false },
            title = strings.moreActionsTitle,
            modifier = Modifier.testTag("pg-more-sheet"),
        ) {
            KitSelectableTile(
                title = tStrings.dmpAction,
                icon = Icons.AutoMirrored.Filled.Send,
                selected = false,
                onClick = {
                    showMoreSheet = false
                    onOpenDmp()
                },
                modifier = Modifier.testTag("pg-dmp-button"),
            )
            KitSelectableTile(
                title = tStrings.vendorTransferAction,
                icon = Icons.Filled.ShoppingCart,
                selected = false,
                onClick = {
                    showMoreSheet = false
                    onOpenVendorTransfer()
                },
                modifier = Modifier.testTag("pg-vendor-button"),
            )
            KitSelectableTile(
                title = tStrings.creditRequestAction,
                icon = Icons.Filled.DateRange,
                selected = false,
                onClick = {
                    showMoreSheet = false
                    onOpenCreditRequest()
                },
                modifier = Modifier.testTag("pg-credit-request-button"),
            )
        }
    }
}

@Composable
private fun CustomerOnboardingCard(
    state: PgUiState,
    strings: PgMessageSet,
    mobileFocus: FocusRequester,
    emailFocus: FocusRequester,
    onCustomerMobileChange: (String) -> Unit,
    onLookupCustomer: () -> Unit,
    onChangeCustomer: () -> Unit,
    onSendOnboardingOtp: () -> Unit,
    onOnboardingOtpChange: (String) -> Unit,
    onVerifyOnboardingOtp: () -> Unit,
    onStartKyc: () -> Unit,
    onCheckKycStatus: () -> Unit,
    onCustomerEmailChange: (String) -> Unit,
    onSaveCustomerEmail: () -> Unit,
    onSelectCustomerAccount: (String) -> Unit,
    onAddCustomerAccount: () -> Unit,
) {
    val colors = KitTheme.colors
    val customer = state.customer
    KitCard(modifier = Modifier.fillMaxWidth()) {
        Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm)) {
            Text(
                text = strings.customerSectionTitle,
                style = KitTheme.type.sectionTitle,
                color = colors.textPrimary,
            )
            if (customer == null) {
                KitTextField(
                    value = state.customerMobileInput,
                    onValueChange = onCustomerMobileChange,
                    label = strings.customerMobileLabel,
                    placeholder = strings.customerMobilePlaceholder,
                    error = state.fieldErrors.customerMobile,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                    modifier = Modifier
                        .fillMaxWidth()
                        .focusRequester(mobileFocus)
                        .testTag("pg-customer-mobile"),
                )
                KitButton(
                    label = strings.lookupCustomer,
                    onClick = onLookupCustomer,
                    loading = state.lookingUpCustomer,
                    busyLabel = strings.checking,
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("pg-lookup-customer"),
                )
            } else {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.xxs)) {
                        Text(
                            text = customer.name ?: customer.mobile,
                            style = KitTheme.type.sectionTitle,
                            color = colors.textPrimary,
                        )
                        Text(
                            text = customer.mobile,
                            style = KitTheme.type.small,
                            color = colors.textMuted,
                        )
                    }
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.xs),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        val (pillLabel, pillStatus) = when (customer.status) {
                            AppLookupPgCustomerResponseStatus.VERIFIED -> strings.kycVerifiedBadge to KitStatus.Success
                            AppLookupPgCustomerResponseStatus.KYC_REQUIRED -> strings.kycRequiredBadge to KitStatus.Pending
                            AppLookupPgCustomerResponseStatus.OTP_REQUIRED -> strings.otpRequiredBadge to KitStatus.Pending
                        }
                        KitStatusPill(label = pillLabel, status = pillStatus)
                        KitButton(
                            label = strings.changeCustomer,
                            onClick = onChangeCustomer,
                            variant = KitButtonVariant.Secondary,
                            size = KitButtonSize.Sm,
                        )
                    }
                }

                when (customer.status) {
                    AppLookupPgCustomerResponseStatus.OTP_REQUIRED -> {
                        if (state.onboardingOtpRef == null) {
                            KitButton(
                                label = strings.sendOtp,
                                onClick = onSendOnboardingOtp,
                                loading = state.sendingOnboardingOtp,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .testTag("pg-send-onboarding-otp"),
                            )
                        } else {
                            KitTextField(
                                value = state.onboardingOtpInput,
                                onValueChange = onOnboardingOtpChange,
                                label = strings.otpLabel,
                                placeholder = strings.otpPlaceholder,
                                error = state.fieldErrors.customerOtp,
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .testTag("pg-onboarding-otp"),
                            )
                            KitButton(
                                label = strings.verifyOtp,
                                onClick = onVerifyOnboardingOtp,
                                loading = state.verifyingOnboardingOtp,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .testTag("pg-verify-onboarding-otp"),
                            )
                        }
                    }
                    AppLookupPgCustomerResponseStatus.KYC_REQUIRED -> {
                        Row(
                            horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            KitButton(
                                label = strings.startDigiLocker,
                                onClick = onStartKyc,
                                loading = state.startingKyc,
                                modifier = Modifier
                                    .weight(1f)
                                    .testTag("pg-start-kyc"),
                            )
                            KitButton(
                                label = strings.checkKycStatus,
                                onClick = onCheckKycStatus,
                                loading = state.checkingKyc,
                                variant = KitButtonVariant.Secondary,
                                modifier = Modifier.testTag("pg-check-kyc"),
                            )
                        }
                    }
                    AppLookupPgCustomerResponseStatus.VERIFIED -> {
                        KitTextField(
                            value = state.customerEmailInput,
                            onValueChange = onCustomerEmailChange,
                            label = strings.customerEmailLabel,
                            placeholder = strings.customerEmailPlaceholder,
                            error = state.fieldErrors.customerEmail,
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email),
                            modifier = Modifier
                                .fillMaxWidth()
                                .focusRequester(emailFocus)
                                .testTag("pg-customer-email"),
                        )
                        KitButton(
                            label = strings.saveEmail,
                            onClick = onSaveCustomerEmail,
                            loading = state.savingEmail,
                            variant = KitButtonVariant.Secondary,
                            size = KitButtonSize.Sm,
                            modifier = Modifier.testTag("pg-save-email"),
                        )

                        Text(
                            text = strings.customerAccountsTitle,
                            style = KitTheme.type.bodyMedium,
                            color = colors.textPrimary,
                        )
                        val activeAccounts = state.customerAccounts.filter {
                            it.status == AppListPgCustomerAccountsResponseItemsItemStatus.ACTIVE
                        }
                        if (activeAccounts.isEmpty()) {
                            Text(
                                text = strings.selectAccountPrompt,
                                style = KitTheme.type.small,
                                color = colors.textMuted,
                            )
                        } else {
                            activeAccounts.forEach { acct ->
                                val selected = acct.id == state.selectedCustomerAccountId
                                KitButton(
                                    label = acct.displayLabel(),
                                    onClick = { onSelectCustomerAccount(acct.id) },
                                    variant = if (selected) KitButtonVariant.Primary else KitButtonVariant.Secondary,
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .testTag("pg-customer-account-${acct.id}"),
                                )
                            }
                        }
                        state.fieldErrors.customerAccount?.let { err ->
                            Text(text = err, style = KitTheme.type.small, color = colors.error)
                        }
                        KitButton(
                            label = strings.addCustomerAccount,
                            onClick = onAddCustomerAccount,
                            variant = KitButtonVariant.Secondary,
                            size = KitButtonSize.Sm,
                            modifier = Modifier.testTag("pg-add-customer-account"),
                        )
                    }
                }
            }
        }
    }
}

@Composable
fun PgConfirmScreen(
    state: PgUiState,
    agentCode: String?,
    onBack: () -> Unit,
    onSendPaymentOtp: () -> Unit,
    onPaymentOtpChange: (String) -> Unit,
    onVerifyAndPay: () -> Unit,
    onConfirmPay: () -> Unit,
    onDismissOutcome: () -> Unit,
) {
    val colors = KitTheme.colors
    val strings = rememberPgStrings()
    val tStrings = rememberPgTransferStrings()
    val quote = state.quote

    Scaffold(
        containerColor = colors.background,
        topBar = { PgPendingTopBar { KitTopAppBar(title = strings.confirmTitle, onBack = onBack) } },
        bottomBar = {
            if (quote != null) {
                KitStickyBottomBar {
                    if (state.mode == PgMode.SETTLE_NOW && state.paymentOtpVerifiedRef == null) {
                        if (state.paymentOtpRef == null) {
                            KitButton(
                                label = strings.sendPaymentOtp,
                                onClick = onSendPaymentOtp,
                                loading = state.sendingPaymentOtp,
                                busyLabel = strings.processing,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .testTag("pg-send-payment-otp"),
                            )
                        } else {
                            KitButton(
                                label = strings.verifyAndPay,
                                onClick = onVerifyAndPay,
                                loading = state.verifyingPaymentOtp || state.submitting,
                                busyLabel = strings.processing,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .testTag("pg-verify-and-pay"),
                            )
                        }
                    } else {
                        KitButton(
                            label = strings.confirmAndPay,
                            onClick = onConfirmPay,
                            loading = state.submitting,
                            busyLabel = strings.processing,
                            modifier = Modifier
                                .fillMaxWidth()
                                .testTag("pg-confirm-pay"),
                        )
                    }
                }
            }
        },
    ) { padding ->
        if (quote == null) {
            KitEmptyState(
                title = strings.quoteFailedTitle,
                description = strings.quoteMissingDescription,
                actionLabel = strings.back,
                onAction = onBack,
                modifier = Modifier
                    .fillMaxSize()
                    .padding(padding),
            )
        } else {
            val destLabel = if (state.mode == PgMode.SETTLE_NOW) {
                state.customerAccounts.firstOrNull { it.id == state.selectedCustomerAccountId }?.displayLabel()
                    ?: strings.customerAccountsTitle
            } else {
                strings.pgWalletLabel
            }
            val cardLabel = quote.card?.let {
                val base = "${it.network} ${it.type.name.lowercase()}"
                if (state.last4Input.isNotBlank()) "$base (•••• ${state.last4Input})" else base
            } ?: strings.methodNetBanking

            LazyColumn(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(padding),
                contentPadding = PaddingValues(KitTheme.spacing.md),
                verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
            ) {
                item {
                    KitCard(modifier = Modifier.fillMaxWidth()) {
                        KitKeyValueList(
                            rows = listOfNotNull(
                                KitKeyValueRow(
                                    strings.summaryMode,
                                    if (state.mode == PgMode.SETTLE_NOW) strings.modeSettleNow else strings.modeSettleLater,
                                ),
                                state.selectedCategory?.let { KitKeyValueRow(strings.summaryCategory, it.name) },
                                KitKeyValueRow(strings.summaryMethod, cardLabel),
                                KitKeyValueRow(strings.summaryDestination, destLabel),
                                KitKeyValueRow(strings.summaryAmount, formatRupees(quote.amount)),
                                KitKeyValueRow(strings.summaryFee, formatRupees(quote.fee)),
                                KitKeyValueRow(strings.summaryNetSettlement, formatRupees(quote.settlementAmount)),
                            ),
                        )
                    }
                }

                if (state.mode == PgMode.SETTLE_NOW) {
                    item {
                        KitCard(modifier = Modifier.fillMaxWidth()) {
                            Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm)) {
                                Text(
                                    text = strings.paymentOtpTitle,
                                    style = KitTheme.type.sectionTitle,
                                    color = colors.textPrimary,
                                )
                                Text(
                                    text = strings.paymentOtpHint,
                                    style = KitTheme.type.small,
                                    color = colors.textMuted,
                                )
                                if (state.paymentOtpRef != null) {
                                    KitTextField(
                                        value = state.paymentOtpInput,
                                        onValueChange = onPaymentOtpChange,
                                        label = strings.otpLabel,
                                        placeholder = strings.otpPlaceholder,
                                        error = state.fieldErrors.paymentOtp,
                                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .testTag("pg-payment-otp-input"),
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    state.outcomeDialog?.let { dlg ->
        AgentOutcomeDialog(
            status = dlg.status,
            title = dlg.title,
            message = dlg.message,
            onClose = onDismissOutcome,
            support = SupportDetails(agentCode = agentCode, requestId = dlg.requestId),
        )
    }
}

@SuppressLint("SetJavaScriptEnabled")
@Composable
fun PgHostedWebViewScreen(
    hostedKind: PgHostedKind,
    url: String?,
    paymentId: String?,
    customerId: String?,
    onReturnDetected: (String?, String?) -> Unit,
    onRejectedUrl: (String) -> Unit,
    onCancel: () -> Unit,
) {
    val context = LocalContext.current
    val strings = rememberPgStrings()
    val tStrings = rememberPgTransferStrings()
    val allowDebugDataUrl = remember(context) {
        (context.applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE) != 0
    }
    var returned by remember { mutableStateOf(false) }

    Scaffold(
        containerColor = KitTheme.colors.background,
        topBar = {
            KitTopAppBar(
                title = when (hostedKind) {
                    PgHostedKind.DIGILOCKER -> strings.hostedKycTitle
                    PgHostedKind.TOPUP -> tStrings.addFundsTitle
                    PgHostedKind.PAYMENT -> strings.hostedTitle
                },
                onBack = onCancel,
            )
        },
    ) { padding ->
        if (returned) return@Scaffold
        if (url == null || !PgUrlPolicy.isAllowedHostedUrl(url, allowDebugDataUrl)) {
            LaunchedEffect(url) {
                onRejectedUrl(strings.blockedUrlHttpsOnly)
            }
            return@Scaffold
        }
        AndroidView(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding),
            factory = { ctx ->
                WebView(ctx).apply {
                    settings.javaScriptEnabled = true
                    settings.domStorageEnabled = false
                    webViewClient = object : WebViewClient() {
                        override fun shouldOverrideUrlLoading(
                            view: WebView?,
                            request: WebResourceRequest?,
                        ): Boolean {
                            val target = request?.url?.toString().orEmpty()
                            val returnPaymentId = PgUrlPolicy.extractReturnPaymentId(target)
                            val returnCustomerId = PgUrlPolicy.extractReturnCustomerId(target)
                            val returnTopUpId = PgUrlPolicy.extractReturnTopUpId(target)
                            if (returnPaymentId != null || returnCustomerId != null || returnTopUpId != null || PgUrlPolicy.isReturnUrl(target)) {
                                if (!returned) {
                                    returned = true
                                    onReturnDetected(returnPaymentId ?: returnTopUpId ?: paymentId, returnCustomerId ?: customerId)
                                }
                                return true
                            }
                            if (!PgUrlPolicy.isAllowedHostedUrl(target, allowDebugDataUrl)) {
                                onRejectedUrl(strings.blockedUrlInsecureRedirect)
                                return true
                            }
                            return false
                        }
                    }
                    loadUrl(url)
                }
            },
        )
    }
}

@Composable
fun PgStatusScreen(
    state: PgUiState,
    agentCode: String?,
    onBack: () -> Unit,
    onCheckStatus: () -> Unit,
    onViewReceipt: () -> Unit,
    onDismissOutcome: () -> Unit,
) {
    val colors = KitTheme.colors
    val strings = rememberPgStrings()
    val tStrings = rememberPgTransferStrings()
    val payment = state.paymentStatus

    Scaffold(
        containerColor = colors.background,
        topBar = { KitTopAppBar(title = strings.statusTitle, onBack = onBack) },
        bottomBar = {
            KitStickyBottomBar {
                if (payment?.status == AppGetPgPaymentResponseStatus.SUCCESS) {
                    KitButton(
                        label = strings.viewReceipt,
                        onClick = onViewReceipt,
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("pg-view-receipt"),
                    )
                } else {
                    KitButton(
                        label = strings.checkStatus,
                        onClick = onCheckStatus,
                        loading = state.pollingStatus,
                        busyLabel = strings.checking,
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("pg-check-status"),
                    )
                }
            }
        },
    ) { padding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .padding(KitTheme.spacing.md),
            verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
        ) {
            when {
                payment == null && state.pollingStatus -> {
                    KitSkeletonCard()
                }
                state.statusError != null && payment == null -> {
                    KitErrorState(
                        title = strings.statusTitle,
                        message = state.statusError,
                        retryLabel = strings.retry,
                        onRetry = onCheckStatus,
                    )
                }
                payment != null -> {
                    val kitStatus = when (payment.status) {
                        AppGetPgPaymentResponseStatus.SUCCESS -> KitStatus.Success
                        AppGetPgPaymentResponseStatus.PENDING -> KitStatus.Pending
                        AppGetPgPaymentResponseStatus.FAILED,
                        AppGetPgPaymentResponseStatus.EXPIRED,
                        -> KitStatus.Failed
                    }
                    KitCard(modifier = Modifier.fillMaxWidth()) {
                        Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm)) {
                            KitStatusPill(
                                label = when (payment.status) {
                                    AppGetPgPaymentResponseStatus.SUCCESS -> tStrings.statusSuccess
                                    AppGetPgPaymentResponseStatus.PENDING -> tStrings.statusPending
                                    AppGetPgPaymentResponseStatus.FAILED -> tStrings.statusFailed
                                    AppGetPgPaymentResponseStatus.EXPIRED -> tStrings.statusExpired
                                },
                                status = kitStatus,
                            )
                            Text(
                                text = formatRupees(payment.amount),
                                style = KitTheme.type.pageTitle,
                                color = colors.textPrimary,
                            )
                            payment.message?.let {
                                Text(text = it, style = KitTheme.type.body, color = colors.textMuted)
                            }
                            KitKeyValueList(
                                rows = listOfNotNull(
                                    KitKeyValueRow(strings.receiptPaymentId, payment.id),
                                    KitKeyValueRow(strings.summaryMethod, payment.methodLabel(strings)),
                                    KitKeyValueRow(strings.summaryFee, formatRupees(payment.fee)),
                                    KitKeyValueRow(strings.summaryNetSettlement, formatRupees(payment.settlementAmount)),
                                    KitKeyValueRow(strings.summaryDestination, payment.destinationLabel(strings)),
                                    payment.providerRef?.let { KitKeyValueRow(strings.referenceLabel, it) },
                                ),
                            )
                        }
                    }
                }
            }
        }
    }

    state.outcomeDialog?.let { dlg ->
        AgentOutcomeDialog(
            status = dlg.status,
            title = dlg.title,
            message = dlg.message,
            onClose = onDismissOutcome,
            support = SupportDetails(agentCode = agentCode, requestId = dlg.requestId),
        )
    }
}

@Composable
fun PgReceiptScreen(
    state: PgUiState,
    onDone: () -> Unit,
    onRaiseComplaint: ((String?) -> Unit)? = null,
) {
    val context = LocalContext.current
    val strings = rememberPgStrings()
    val receipt = state.receipt
    if (receipt == null) {
        KitEmptyState(
            title = strings.noReceiptTitle,
            description = strings.noReceiptDescription,
            actionLabel = strings.back,
            onAction = onDone,
            modifier = Modifier.fillMaxSize(),
        )
        return
    }
    ReceiptScreen(
        receipt = receipt,
        onShare = {
            val uri = createReceiptImageUri(context, receipt)
            shareReceipt(context, uri)
        },
        onDone = onDone,
        onRaiseComplaint = onRaiseComplaint?.let { cb -> { cb(receipt.reference) } },
    )
}

@Composable
fun PgAccountsScreen(
    state: PgUiState,
    agentCode: String?,
    onBack: () -> Unit,
    onRetry: () -> Unit,
    onIfscChange: (String) -> Unit,
    onLookupIfsc: () -> Unit,
    onAccountNumberChange: (String) -> Unit,
    onSelectAccountType: (PgAccountType) -> Unit,
    onVerifyPennyDrop: () -> Unit,
    onConfirmAddAccount: () -> Unit,
    onOpenOtp: (AppListPgAccountsResponseItemsItem) -> Unit,
    onOtpChange: (String) -> Unit,
    onVerifyOtp: () -> Unit,
    onDismissOtp: () -> Unit,
    onToggleStatus: (AppListPgAccountsResponseItemsItem) -> Unit,
    onDismissOutcome: () -> Unit,
) {
    val colors = KitTheme.colors
    val strings = rememberPgStrings()
    val tStrings = rememberPgTransferStrings()
    val listState = rememberLazyListState()
    val ifscFocus = remember { FocusRequester() }
    val accountFocus = remember { FocusRequester() }

    LaunchedEffect(state.validationErrorTick) {
        if (state.validationErrorTick == 0) return@LaunchedEffect
        val err = state.fieldErrors
        when {
            err.ifsc != null -> {
                listState.animateScrollToItem(0)
                runCatching { ifscFocus.requestFocus() }
            }
            err.accountNumber != null -> {
                listState.animateScrollToItem(0)
                runCatching { accountFocus.requestFocus() }
            }
        }
    }

    Scaffold(
        containerColor = colors.background,
        topBar = { PgPendingTopBar {
            KitTopAppBar(
                title = if (state.accountScope == PgAccountOwnerScope.CUSTOMER) strings.customerAccountsTitle else strings.accountsTitle,
                onBack = onBack,
            )
        } },
    ) { padding ->
        LazyColumn(
            state = listState,
            modifier = Modifier
                .fillMaxSize()
                .padding(padding),
            contentPadding = PaddingValues(KitTheme.spacing.md),
            verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
        ) {
            item {
                KitCard(modifier = Modifier.fillMaxWidth()) {
                    Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm)) {
                        Text(
                            text = strings.addAccountTitle,
                            style = KitTheme.type.sectionTitle,
                            color = colors.textPrimary,
                        )
                        state.accountNotice?.let {
                            KitAlertBanner(message = it, severity = KitAlertSeverity.Success)
                        }
                        KitTextField(
                            value = state.ifscInput,
                            onValueChange = onIfscChange,
                            label = strings.ifscLabel,
                            placeholder = strings.ifscPlaceholder,
                            error = state.fieldErrors.ifsc,
                            modifier = Modifier
                                .fillMaxWidth()
                                .focusRequester(ifscFocus)
                                .testTag("pg-ifsc-input"),
                        )
                        Row(
                            horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            KitButton(
                                label = strings.lookupIfsc,
                                onClick = onLookupIfsc,
                                loading = state.lookingUpIfsc,
                                variant = KitButtonVariant.Secondary,
                                size = KitButtonSize.Sm,
                                modifier = Modifier.testTag("pg-lookup-ifsc"),
                            )
                            state.ifscBankName?.let { bank ->
                                Text(
                                    text = bank,
                                    style = KitTheme.type.small,
                                    color = colors.textPrimary,
                                )
                            }
                        }
                        KitTextField(
                            value = state.accountNumberInput,
                            onValueChange = onAccountNumberChange,
                            label = strings.accountNumberLabel,
                            placeholder = strings.accountNumberPlaceholder,
                            error = state.fieldErrors.accountNumber,
                            modifier = Modifier
                                .fillMaxWidth()
                                .focusRequester(accountFocus)
                                .testTag("pg-account-number-input"),
                        )
                        Text(
                            text = strings.accountTypeLabel,
                            style = KitTheme.type.small,
                            color = colors.textPrimary,
                        )
                        KitSegmentedTabs(
                            tabs = PgAccountType.entries,
                            selected = state.accountType,
                            onSelect = onSelectAccountType,
                            tabLabel = { if (it == PgAccountType.SAVINGS) strings.accountTypeSavings else strings.accountTypeCurrent },
                            modifier = Modifier
                                .fillMaxWidth()
                                .testTag("pg-account-type-tabs"),
                        )
                        KitButton(
                            label = strings.verifyPennyDrop,
                            onClick = onVerifyPennyDrop,
                            loading = state.verifyingPennyDrop,
                            busyLabel = strings.checking,
                            variant = KitButtonVariant.Secondary,
                            modifier = Modifier
                                .fillMaxWidth()
                                .testTag("pg-verify-penny-drop"),
                        )

                        state.pennyDropPreview?.let { preview ->
                            KitCard(modifier = Modifier.fillMaxWidth()) {
                                Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm)) {
                                    Text(
                                        text = strings.pennyDropPreviewTitle,
                                        style = KitTheme.type.bodyMedium,
                                        color = colors.textPrimary,
                                    )
                                    KitKeyValueList(
                                        rows = listOf(
                                            KitKeyValueRow(strings.holderNameLabel, preview.holderName),
                                            KitKeyValueRow(strings.bankNameLabel, preview.bankName),
                                            KitKeyValueRow(strings.ifscLabel, preview.ifsc),
                                            KitKeyValueRow(strings.accountNumberLabel, preview.accountNumber),
                                        ),
                                    )
                                    KitButton(
                                        label = strings.confirmAddAccount,
                                        onClick = onConfirmAddAccount,
                                        loading = state.addingAccount,
                                        busyLabel = strings.processing,
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .testTag("pg-confirm-add-account"),
                                    )
                                }
                            }
                        }
                    }
                }
            }

            if (state.accountsLoading) {
                item { KitSkeletonCard() }
            } else if (state.accountsError != null) {
                item {
                    KitErrorState(
                        title = strings.accountsTitle,
                        message = state.accountsError,
                        retryLabel = strings.retry,
                        onRetry = onRetry,
                    )
                }
            } else if (state.accountScope == PgAccountOwnerScope.CUSTOMER) {
                items(state.customerAccounts, key = { it.id }) { acct ->
                    KitCard(modifier = Modifier.fillMaxWidth()) {
                        Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.xs)) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(text = acct.holderName, style = KitTheme.type.sectionTitle)
                                KitStatusPill(
                                    label = acct.status.name.lowercase().replaceFirstChar { it.uppercase() },
                                    status = if (acct.status == AppListPgCustomerAccountsResponseItemsItemStatus.ACTIVE) KitStatus.Success else KitStatus.Pending,
                                )
                            }
                            Text(
                                text = "${acct.accountNumber ?: "•••• ${acct.last4}"} · ${acct.ifsc}",
                                style = KitTheme.type.small,
                                color = colors.textMuted,
                            )
                        }
                    }
                }
            } else {
                items(state.accounts, key = { it.id }) { acct ->
                    KitCard(modifier = Modifier.fillMaxWidth()) {
                        Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.xs)) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(text = acct.holderName, style = KitTheme.type.sectionTitle)
                                KitStatusPill(
                                    label = acct.status.name.lowercase().replaceFirstChar { it.uppercase() },
                                    status = when (acct.status) {
                                        AppListPgAccountsResponseItemsItemStatus.ACTIVE -> KitStatus.Success
                                        AppListPgAccountsResponseItemsItemStatus.PENDING -> KitStatus.Pending
                                        AppListPgAccountsResponseItemsItemStatus.INACTIVE -> KitStatus.Failed
                                    },
                                )
                            }
                            Text(
                                text = "${acct.accountNumber ?: "•••• ${acct.last4}"} · ${acct.ifsc}",
                                style = KitTheme.type.small,
                                color = colors.textMuted,
                            )
                            acct.bankName?.let {
                                Text(text = it, style = KitTheme.type.small, color = colors.textMuted)
                            }
                            Row(horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.xs)) {
                                if (acct.status == AppListPgAccountsResponseItemsItemStatus.PENDING) {
                                    KitButton(
                                        label = strings.verifyPendingAction,
                                        onClick = { onOpenOtp(acct) },
                                        size = KitButtonSize.Sm,
                                    )
                                } else {
                                    KitButton(
                                        label = if (acct.status == AppListPgAccountsResponseItemsItemStatus.ACTIVE) strings.deactivateAction else strings.activateAction,
                                        onClick = { onToggleStatus(acct) },
                                        variant = KitButtonVariant.Secondary,
                                        size = KitButtonSize.Sm,
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    state.otpAccount?.let {
        KitModalDialog(
            title = strings.verifyPendingAction,
            onDismissRequest = onDismissOtp,
            confirmLabel = strings.verifyOtp,
            onConfirm = onVerifyOtp,
            dismissLabel = strings.cancel,
            onDismiss = onDismissOtp,
        ) {
            KitTextField(
                value = state.otpInput,
                onValueChange = onOtpChange,
                label = strings.otpLabel,
                placeholder = strings.otpPlaceholder,
                error = state.otpError,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                modifier = Modifier.fillMaxWidth(),
            )
        }
    }

    state.outcomeDialog?.let { dlg ->
        AgentOutcomeDialog(
            status = dlg.status,
            title = dlg.title,
            message = dlg.message,
            onClose = onDismissOutcome,
            support = SupportDetails(agentCode = agentCode, requestId = dlg.requestId),
        )
    }
}

@Composable
fun PgSettleScreen(
    state: PgUiState,
    agentCode: String?,
    onBack: () -> Unit,
    onRefreshWallet: () -> Unit,
    onSelectAccount: (String) -> Unit,
    onOpenAccounts: () -> Unit,
    onAmountChange: (String) -> Unit,
    onCalculateCharges: () -> Unit,
    onConfirmSettle: () -> Unit,
    onDismissOutcome: () -> Unit,
) {
    val colors = KitTheme.colors
    val strings = rememberPgStrings()
    val tStrings = rememberPgTransferStrings()
    val listState = rememberLazyListState()
    val amountFocus = remember { FocusRequester() }

    LaunchedEffect(state.validationErrorTick) {
        if (state.validationErrorTick == 0) return@LaunchedEffect
        val err = state.fieldErrors
        when {
            err.settleAccount != null -> listState.animateScrollToItem(1)
            err.settleAmount != null -> {
                listState.animateScrollToItem(1)
                runCatching { amountFocus.requestFocus() }
            }
        }
    }

    val activeAccounts = state.accounts.filter { it.status == AppListPgAccountsResponseItemsItemStatus.ACTIVE }

    Scaffold(
        containerColor = colors.background,
        topBar = { PgPendingTopBar { KitTopAppBar(title = strings.settleTitle, onBack = onBack) } },
        bottomBar = {
            KitStickyBottomBar {
                if (state.settlementQuote == null) {
                    KitButton(
                        label = strings.settleGetCharges,
                        onClick = onCalculateCharges,
                        loading = state.quotingSettlement,
                        busyLabel = strings.checking,
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("pg-settle-quote"),
                    )
                } else {
                    KitButton(
                        label = strings.settleConfirmButton,
                        onClick = onConfirmSettle,
                        loading = state.settlingWallet,
                        busyLabel = strings.processing,
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("pg-settle-confirm"),
                    )
                }
            }
        },
    ) { padding ->
        LazyColumn(
            state = listState,
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .testTag("pg-settle-list"),
            contentPadding = PaddingValues(KitTheme.spacing.md),
            verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
        ) {
            item {
                KitCard(modifier = Modifier.fillMaxWidth()) {
                    MaskedBalance(
                        amountPaise = state.pgWalletBalancePaise,
                        onRefresh = onRefreshWallet,
                        refreshing = state.pgWalletLoading,
                        label = strings.availableBalanceLabel,
                    )
                }
            }

            item {
                KitCard(modifier = Modifier.fillMaxWidth()) {
                    Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm)) {
                        Text(
                            text = strings.settleSelectAccount,
                            style = KitTheme.type.bodyMedium,
                            color = colors.textPrimary,
                        )
                        if (activeAccounts.isEmpty()) {
                            Text(
                                text = strings.selectAccountPrompt,
                                style = KitTheme.type.small,
                                color = colors.textMuted,
                            )
                            KitButton(
                                label = strings.addAccountTitle,
                                onClick = onOpenAccounts,
                                variant = KitButtonVariant.Secondary,
                                size = KitButtonSize.Sm,
                            )
                        } else {
                            activeAccounts.forEach { acct ->
                                KitButton(
                                    label = acct.displayLabel(),
                                    onClick = { onSelectAccount(acct.id) },
                                    variant = if (acct.id == state.settleAccountId) KitButtonVariant.Primary else KitButtonVariant.Secondary,
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .testTag("pg-settle-account-${acct.id}"),
                                )
                            }
                        }
                        state.fieldErrors.settleAccount?.let { err ->
                            Text(text = err, style = KitTheme.type.small, color = colors.error)
                        }
                        KitTextField(
                            value = state.settleAmountInput,
                            onValueChange = onAmountChange,
                            label = strings.settleAmountLabel,
                            placeholder = strings.amountPlaceholder,
                            error = state.fieldErrors.settleAmount,
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                            modifier = Modifier
                                .fillMaxWidth()
                                .focusRequester(amountFocus)
                                .testTag("pg-settle-amount"),
                        )
                    }
                }
            }

            state.settlementQuote?.let { quote ->
                item {
                    KitCard(modifier = Modifier.fillMaxWidth()) {
                        KitKeyValueList(
                            rows = listOf(
                                KitKeyValueRow(strings.settleAmountLabel, formatRupees(quote.amount)),
                                KitKeyValueRow(strings.serviceFeeLabel, formatRupees(quote.serviceFee)),
                                KitKeyValueRow(strings.gstLabel, formatRupees(quote.gst)),
                                KitKeyValueRow(strings.totalChargesLabel, formatRupees(quote.totalCharges)),
                                KitKeyValueRow(strings.walletDebitLabel, formatRupees(quote.debitAmount)),
                            ),
                        )
                        WalletBalanceRow(
                            label = strings.availableBalanceLabel,
                            amountPaise = quote.availableBalance,
                            modifier = Modifier.testTag("pg-settle-quote-balance"),
                        )
                    }
                }
            }
        }
    }

    state.outcomeDialog?.let { dlg ->
        AgentOutcomeDialog(
            status = dlg.status,
            title = dlg.title,
            message = dlg.message,
            onClose = onDismissOutcome,
            support = SupportDetails(agentCode = agentCode, requestId = dlg.requestId),
        )
    }
}

@Composable
fun PgReportsScreen(
    state: PgUiState,
    onBack: () -> Unit,
    onSelectReport: (String) -> Unit,
    onFromDateChange: (String) -> Unit,
    onToDateChange: (String) -> Unit,
    onSearchFieldChange: (String) -> Unit,
    onSearchValueChange: (String) -> Unit,
    onApplyFilters: () -> Unit,
    onExportCsv: () -> Unit,
    onLoadMore: () -> Unit,
    onRowAction: (AppGetPgReportResponseActionsItemActionsItem) -> Unit,
    onDismissOutcome: () -> Unit,
) {
    val colors = KitTheme.colors
    val strings = rememberPgStrings()
    val tStrings = rememberPgTransferStrings()
    val activeReport = state.reportCatalogue.firstOrNull { it.id == state.selectedReportId }
    val searchFieldFilter = activeReport?.filters?.firstOrNull { it.name == "searchField" }

    Scaffold(
        containerColor = colors.background,
        topBar = { KitTopAppBar(title = strings.reportsTitle, onBack = onBack) },
    ) { padding ->
        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .testTag("pg-reports-list"),
            contentPadding = PaddingValues(KitTheme.spacing.md),
            verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
        ) {
            if (state.reportCatalogue.isNotEmpty()) {
                item {
                    KitSearchSelect(
                        label = strings.reportsTitle,
                        placeholder = strings.reportsTitle,
                        options = state.reportCatalogue,
                        selected = activeReport,
                        onSelect = { onSelectReport(it.id) },
                        optionLabel = { strings.reportLabel(it.id, it.label) },
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("pg-report-selector"),
                    )
                }

                item {
                    KitCard(modifier = Modifier.fillMaxWidth()) {
                        Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm)) {
                            Row(
                                horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                KitDatePickerField(
                                    label = strings.fromDateLabel,
                                    valueText = formatIstReportDate(state.reportFromDate),
                                    initialSelectedMillis = parseIsoDateToIstMillis(state.reportFromDate),
                                    onDateSelected = { millis -> onFromDateChange(formatMillisToIstIsoDate(millis)) },
                                    confirmLabel = strings.done,
                                    dismissLabel = strings.cancel,
                                    error = state.fieldErrors.reportFrom,
                                    modifier = Modifier
                                        .weight(1f)
                                        .testTag("pg-report-from-date"),
                                )
                                KitDatePickerField(
                                    label = strings.toDateLabel,
                                    valueText = formatIstReportDate(state.reportToDate),
                                    initialSelectedMillis = parseIsoDateToIstMillis(state.reportToDate),
                                    onDateSelected = { millis -> onToDateChange(formatMillisToIstIsoDate(millis)) },
                                    confirmLabel = strings.done,
                                    dismissLabel = strings.cancel,
                                    error = state.fieldErrors.reportTo,
                                    modifier = Modifier
                                        .weight(1f)
                                        .testTag("pg-report-to-date"),
                                )
                            }
                            if (searchFieldFilter != null) {
                                val options = searchFieldFilter.options.orEmpty()
                                val selectedOption = options.firstOrNull { it.value == state.reportSearchField }
                                if (options.isNotEmpty()) {
                                    KitSearchSelect(
                                        label = strings.searchFieldLabel,
                                        placeholder = strings.searchFieldLabel,
                                        options = options,
                                        selected = selectedOption,
                                        onSelect = { onSearchFieldChange(it.value) },
                                        optionLabel = { strings.searchOptionLabel(it.value, it.label) },
                                        modifier = Modifier.fillMaxWidth(),
                                    )
                                }
                                KitTextField(
                                    value = state.reportSearchValue,
                                    onValueChange = onSearchValueChange,
                                    label = strings.searchValueLabel,
                                    placeholder = strings.searchValuePlaceholder,
                                    error = state.fieldErrors.reportSearch,
                                    modifier = Modifier.fillMaxWidth(),
                                )
                            }
                            Row(
                                horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                KitButton(
                                    label = strings.applyFilters,
                                    onClick = onApplyFilters,
                                    loading = state.reportsLoading,
                                    modifier = Modifier
                                        .weight(1f)
                                        .testTag("pg-report-apply"),
                                )
                                KitButton(
                                    label = strings.exportCsv,
                                    onClick = onExportCsv,
                                    loading = state.exportingCsv,
                                    busyLabel = strings.exportingCsv,
                                    variant = KitButtonVariant.Secondary,
                                    modifier = Modifier.testTag("pg-report-export"),
                                )
                            }
                        }
                    }
                }
            }

            if (state.reportsLoading && state.reportData == null) {
                item { KitSkeletonCard() }
            } else if (state.reportsError != null && state.reportData == null) {
                item {
                    KitErrorState(
                        title = strings.reportsTitle,
                        message = state.reportsError,
                        retryLabel = strings.retry,
                        onRetry = onApplyFilters,
                    )
                }
            } else if (state.reportCatalogue.isEmpty()) {
                item {
                    KitEmptyState(
                        title = strings.reportsTitle,
                        description = strings.noReportsAvailable,
                        actionLabel = strings.back,
                        onAction = onBack,
                    )
                }
            } else {
                val rows = state.reportData?.rows.orEmpty()
                val headers = rows.firstOrNull().orEmpty()
                val dataRows = if (rows.size > 1) rows.drop(1) else emptyList()
                val actionsByRow = state.reportData?.actions.orEmpty().associate { it.rowIndex.toInt() to it.actions }

                if (dataRows.isEmpty()) {
                    item {
                        KitEmptyState(
                            title = activeReport?.let { strings.reportLabel(it.id, it.label) } ?: strings.reportsTitle,
                            description = strings.noReportRows,
                            actionLabel = strings.retry,
                            onAction = onApplyFilters,
                        )
                    }
                } else {
                    item {
                        val hScroll = rememberScrollState()
                        KitCard(modifier = Modifier.fillMaxWidth()) {
                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .horizontalScroll(hScroll)
                                    .testTag("pg-report-table"),
                                verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.xs),
                            ) {
                                // Header row
                                Row(
                                    horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
                                    modifier = Modifier.padding(vertical = KitTheme.spacing.xs),
                                ) {
                                    headers.forEach { header ->
                                        Text(
                                            text = header,
                                            style = KitTheme.type.small.copy(fontWeight = FontWeight.SemiBold),
                                            color = colors.textPrimary,
                                            modifier = Modifier.width(120.dp),
                                        )
                                    }
                                    if (actionsByRow.isNotEmpty()) {
                                        Text(
                                            text = "",
                                            modifier = Modifier.width(100.dp),
                                        )
                                    }
                                }
                                HorizontalDivider(color = colors.border)

                                // Data rows
                                dataRows.forEachIndexed { idx, row ->
                                    val rowIndex = idx + 1
                                    Row(
                                        horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
                                        verticalAlignment = Alignment.CenterVertically,
                                        modifier = Modifier.padding(vertical = KitTheme.spacing.xs),
                                    ) {
                                        headers.indices.forEach { colIdx ->
                                            Text(
                                                text = row.getOrNull(colIdx).orEmpty(),
                                                style = KitTheme.type.small,
                                                color = colors.textPrimary,
                                                modifier = Modifier.width(120.dp),
                                            )
                                        }
                                        val rowActions = actionsByRow[rowIndex].orEmpty()
                                        if (actionsByRow.isNotEmpty()) {
                                            Row(
                                                horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.xs),
                                                modifier = Modifier.width(100.dp),
                                            ) {
                                                rowActions.forEachIndexed { actionIndex, action ->
                                                    KitButton(
                                                        label = action.label,
                                                        onClick = { onRowAction(action) },
                                                        variant = KitButtonVariant.Secondary,
                                                        size = KitButtonSize.Sm,
                                                        modifier = Modifier.testTag("pg-report-action-${action.reference}-$actionIndex"),
                                                    )
                                                }
                                            }
                                        }
                                    }
                                    if (idx < dataRows.lastIndex) {
                                        HorizontalDivider(color = colors.border)
                                    }
                                }
                            }
                        }
                    }

                    if (state.reportData?.nextCursor != null) {
                        item {
                            KitButton(
                                label = strings.loadMore,
                                onClick = onLoadMore,
                                loading = state.reportsLoading,
                                variant = KitButtonVariant.Secondary,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .testTag("pg-report-load-more"),
                            )
                        }
                    }
                }
            }
        }
    }

    state.outcomeDialog?.let { dlg ->
        AgentOutcomeDialog(
            status = dlg.status,
            title = dlg.title,
            message = dlg.message,
            onClose = onDismissOutcome,
            support = SupportDetails(agentCode = null, requestId = dlg.requestId),
        )
    }
}

private val pgIstZone: ZoneId = ZoneId.of("Asia/Kolkata")
private val pgReportDisplayDateFormat: DateTimeFormatter =
    DateTimeFormatter.ofPattern("dd MMM yyyy", Locale.ENGLISH)

internal fun formatIstReportDate(isoDate: String): String =
    runCatching { LocalDate.parse(isoDate).format(pgReportDisplayDateFormat) }
        .getOrDefault(isoDate)

internal fun parseIsoDateToIstMillis(isoDate: String): Long? =
    runCatching {
        LocalDate.parse(isoDate)
            .atStartOfDay(pgIstZone)
            .toInstant()
            .toEpochMilli()
    }.getOrNull()

internal fun formatMillisToIstIsoDate(millis: Long): String =
    Instant.ofEpochMilli(millis)
        .atZone(pgIstZone)
        .toLocalDate()
        .toString()

@Composable
private fun PgTodaySection(
    state: PgUiState,
    strings: PgMessageSet,
    onRefresh: () -> Unit,
    onLoadMore: () -> Unit,
    onOpenReceipt: (String) -> Unit,
    onOpenReports: () -> Unit,
) {
    val colors = KitTheme.colors
    KitCard(modifier = Modifier.fillMaxWidth().testTag("pg-today")) {
        Text(strings.todayTitle, style = KitTheme.type.sectionTitle, color = colors.textPrimary)
        KitButton(
            label = strings.reportsAction,
            onClick = onOpenReports,
            variant = KitButtonVariant.Text,
            size = KitButtonSize.Sm,
            modifier = Modifier.testTag("pg-today-reports"),
        )
        when {
            state.todayError != null -> KitErrorState(
                title = strings.todayErrorTitle,
                message = state.todayError,
                retryLabel = strings.retry,
                onRetry = onRefresh,
            )
            state.todayLoading && state.todayItems.isEmpty() -> KitSkeletonCard()
            state.todayItems.isEmpty() -> KitEmptyState(
                title = strings.todayEmpty,
                actionLabel = strings.retry,
                onAction = onRefresh,
                modifier = Modifier.testTag("pg-today-empty"),
            )
        }
        state.todayItems.forEach { payment ->
            Column(modifier = Modifier.fillMaxWidth().testTag("pg-today-row-${payment.id}")) {
                val method = payment.card?.let { "${it.network} ${it.type.name.lowercase()}" } ?: strings.methodNetBanking
                val destination = when {
                    !payment.accountNumber.isNullOrBlank() ->
                        listOfNotNull(payment.holderName, payment.accountNumber, payment.bankName, payment.ifsc).joinToString(" · ")
                    !payment.accountLast4.isNullOrBlank() -> strings.accountEndingIn(payment.accountLast4!!)
                    else -> strings.pgWalletDestination
                }
                KitKeyValueList(
                    rows = listOf(
                        KitKeyValueRow(strings.receiptPaymentId, payment.id),
                        KitKeyValueRow(strings.receiptMethod, method),
                        KitKeyValueRow(strings.receiptDestination, destination),
                        KitKeyValueRow(strings.amountLabel, formatRupees(payment.amount)),
                        KitKeyValueRow(
                            strings.dateTimeLabel,
                            formatIstDateTime(parseIsoMillis(payment.completedAt ?: payment.createdAt)),
                        ),
                    ),
                )
                if (payment.completedAt != null) {
                    KitButton(
                        label = strings.todayReceipt,
                        onClick = { onOpenReceipt(payment.id) },
                        variant = KitButtonVariant.Outline,
                        size = KitButtonSize.Sm,
                        modifier = Modifier.testTag("pg-today-receipt-${payment.id}"),
                    )
                }
                HorizontalDivider(color = colors.border)
            }
        }
        if (state.todayNextCursor != null) {
            KitButton(
                label = strings.loadMore,
                onClick = onLoadMore,
                loading = state.todayLoading,
                variant = KitButtonVariant.Outline,
                modifier = Modifier.fillMaxWidth().testTag("pg-today-next"),
            )
        }
    }
}

@Composable
private fun PgHubActionTile(
    title: String,
    icon: ImageVector,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = KitTheme.colors
    Row(
        modifier = modifier
            .defaultMinSize(minHeight = 48.dp)
            .clip(KitTheme.shapes.small)
            .clickable(onClick = onClick)
            .padding(horizontal = KitTheme.spacing.sm, vertical = KitTheme.spacing.sm),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
    ) {
        Icon(
            imageVector = icon,
            contentDescription = null,
            tint = colors.primary,
            modifier = Modifier.size(20.dp),
        )
        Text(
            text = title,
            style = KitTheme.type.small.copy(fontWeight = FontWeight.Medium),
            color = colors.textPrimary,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
            textAlign = TextAlign.Start,
            modifier = Modifier.weight(1f),
        )
    }
}
