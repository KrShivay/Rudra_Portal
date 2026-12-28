package com.application.rdagent.recharge

import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.application.rdagent.common.WalletBalance
import com.application.rdagent.common.api.generated.AppListRechargePlansResponseItemsItem
import com.application.rdagent.common.ui.AgentOutcomeDialog
import com.application.rdagent.common.ui.MaskedBalance
import com.application.rdagent.common.ui.ReceiptStatus
import com.application.rdagent.common.ui.SupportDetails
import com.application.rdagent.common.ui.rememberAgentStrings
import com.application.rdagent.common.ui.rememberAmountInWords
import com.application.rdagent.common.ui.formatRupees
import dev.rd.kit.ui.components.KitAlertBanner
import dev.rd.kit.ui.components.KitAlertSeverity
import dev.rd.kit.ui.components.KitButton
import dev.rd.kit.ui.components.KitButtonSize
import dev.rd.kit.ui.components.KitButtonVariant
import dev.rd.kit.ui.components.KitCard
import dev.rd.kit.ui.components.KitEmptyState
import dev.rd.kit.ui.components.KitErrorState
import dev.rd.kit.ui.components.KitKeyValueRow
import dev.rd.kit.ui.components.KitKeyValueList
import dev.rd.kit.ui.components.KitSearchSelect
import dev.rd.kit.ui.components.KitSegmentedTabs
import dev.rd.kit.ui.components.KitSkeletonCard
import dev.rd.kit.ui.components.KitStatus
import dev.rd.kit.ui.components.KitStatusPill
import dev.rd.kit.ui.components.KitStickyBottomBar
import dev.rd.kit.ui.components.KitTextField
import dev.rd.kit.ui.components.KitTopAppBar
import dev.rd.kit.ui.components.KitScrollToFirstErrorEffect
import dev.rd.kit.ui.components.kitFormField
import dev.rd.kit.ui.components.rememberKitFormFocusState
import dev.rd.kit.ui.theme.KitTheme

@Composable
fun RechargeHomeScreen(
    state: RechargeUiState,
    wallet: WalletBalance?,
    agentCode: String?,
    onBack: () -> Unit,
    onRetryCatalogue: () -> Unit,
    onSelectKind: (RechargeKind) -> Unit,
    onNumberChange: (String) -> Unit,
    onSelectOperator: (String) -> Unit,
    onSelectCircle: (String) -> Unit,
    onEmailChange: (String) -> Unit = {},
    onAmountChange: (String) -> Unit,
    onApplySuggestion: (Long) -> Unit,
    onCheckDthInfo: () -> Unit = {},
    onBrowsePlans: () -> Unit,
    onContinueToConfirm: () -> Unit,
    onResumePending: () -> Unit,
    onDismissPendingBanner: () -> Unit,
    onDismissOutcome: () -> Unit,
    onRaiseComplaint: ((String?) -> Unit)? = null,
    onSelectTab: (RechargeHomeTab) -> Unit = {},
    onRefreshToday: () -> Unit = {},
    onLoadMoreToday: () -> Unit = {},
    onOpenTodayReceipt: (String) -> Unit = {},
) {
    val colors = KitTheme.colors
    val strings = rememberRechargeStrings()
    val today = state.homeTab == RechargeHomeTab.TODAY
    val isPrepaid = state.kind == RechargeKind.PREPAID
    val isDth = state.kind == RechargeKind.DTH
    val isOtt = state.kind == RechargeKind.OTT
    val planOnly = isPrepaid || isOtt
    val listState = rememberLazyListState()
    val formFocus = rememberKitFormFocusState("number", "operatorCode", "circleCode", "email", "amount")
    val errorMap = remember(state.fieldErrors) {
        mapOf(
            "number" to state.fieldErrors.number,
            "operatorCode" to state.fieldErrors.operatorCode,
            "circleCode" to state.fieldErrors.circleCode,
            "email" to state.fieldErrors.email,
            "amount" to state.fieldErrors.amount,
        )
    }
    KitScrollToFirstErrorEffect(
        errors = errorMap,
        formState = formFocus,
        lazyListState = listState,
        lazyItemIndex = { field -> if (field == "amount") 2 else 1 },
    )

    Scaffold(
        containerColor = colors.background,
        topBar = {
            KitTopAppBar(
                title = strings.title,
                onBack = onBack,
            )
        },
        bottomBar = {
            if (state.catalogueError == null && !state.loadingCatalogue && !today) {
                KitStickyBottomBar {
                    KitButton(
                        label = strings.continueLabel,
                        onClick = onContinueToConfirm,
                        size = KitButtonSize.Lg,
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("recharge-continue"),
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
                .testTag("recharge-home-list"),
            contentPadding = PaddingValues(KitTheme.spacing.lg),
            verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
        ) {
            if (state.availablePendingRecord != null) {
                item {
                    KitAlertBanner(
                        severity = KitAlertSeverity.Warning,
                        title = strings.pendingBannerTitle,
                        message = strings.pendingBannerMessage,
                        actionLabel = strings.checkStatus,
                        onAction = onResumePending,
                        modifier = Modifier.testTag("recharge-pending-banner"),
                    )
                }
            }

            if (wallet != null) {
                item {
                    MaskedBalance(
                        amountPaise = wallet.availablePaise,
                        onRefresh = {},
                        label = strings.availableBalance,
                        textStyle = KitTheme.type.small,
                    )
                }
            }

            item {
                KitSegmentedTabs(
                    tabs = RechargeHomeTab.entries,
                    selected = state.homeTab,
                    onSelect = onSelectTab,
                    tabLabel = {
                        when (it) {
                            RechargeHomeTab.RECHARGE -> strings.tabRecharge
                            RechargeHomeTab.TODAY -> strings.tabToday
                        }
                    },
                    tabTestTag = { if (it == RechargeHomeTab.TODAY) "recharge-tab-today" else "recharge-tab-flow" },
                    modifier = Modifier.testTag("recharge-tabs"),
                )
            }

            if (today) {
                todayRecharges(state, strings, onRefreshToday, onLoadMoreToday, onOpenTodayReceipt)
                return@LazyColumn
            }

            item {
                KitSegmentedTabs(
                    tabs = RechargeKind.entries,
                    selected = state.kind,
                    onSelect = onSelectKind,
                    tabLabel = { RechargeStrings.kindLabel(it, strings) },
                    tabTestTag = { "recharge-kind-${it.name.lowercase()}" },
                    modifier = Modifier.testTag("recharge-kind-tabs"),
                )
            }

            if (state.loadingCatalogue) {
                item { KitSkeletonCard() }
                item { KitSkeletonCard() }
            } else if (state.catalogueError != null) {
                item {
                    KitErrorState(
                        title = strings.optionsUnavailable,
                        message = state.catalogueError,
                        retryLabel = strings.retry,
                        onRetry = onRetryCatalogue,
                        modifier = Modifier.testTag("recharge-catalogue-error"),
                    )
                }
            } else {
                item {
                    KitCard {
                        KitTextField(
                            value = state.number,
                            onValueChange = onNumberChange,
                            label = if (isDth) strings.subscriberIdLabel else strings.mobileNumberLabel,
                            placeholder = if (isDth) strings.subscriberIdPlaceholder else strings.mobileNumberPlaceholder,
                            helperText = if (state.lookingUp) strings.detectingOperator else null,
                            error = state.fieldErrors.number,
                            maxLength = if (isDth) 16 else 10,
                            keyboardOptions = KeyboardOptions(
                                keyboardType = if (isDth) KeyboardType.Ascii else KeyboardType.Number,
                            ),
                            modifier = Modifier
                                .kitFormField(formFocus, "number")
                                .testTag("recharge-number-input"),
                        )

                        KitSearchSelect(
                            label = strings.operatorLabel,
                            options = state.operators,
                            selected = state.selectedOperator,
                            onSelect = { onSelectOperator(it.code) },
                            optionLabel = { it.name },
                            placeholder = strings.selectOperator,
                            searchPlaceholder = strings.searchOperator,
                            error = state.fieldErrors.operatorCode,
                            enabled = state.operators.isNotEmpty(),
                            modifier = Modifier.kitFormField(formFocus, "operatorCode", focusable = false).testTag("recharge-operator-select"),
                        )

                        if (isPrepaid) {
                            KitSearchSelect(
                                label = strings.circleLabel,
                                options = state.circles,
                                selected = state.selectedCircle,
                                onSelect = { onSelectCircle(it.code) },
                                optionLabel = { it.name },
                                placeholder = strings.selectCircle,
                                searchPlaceholder = strings.searchCircle,
                                error = state.fieldErrors.circleCode,
                                enabled = state.circles.isNotEmpty(),
                                modifier = Modifier.kitFormField(formFocus, "circleCode", focusable = false).testTag("recharge-circle-select"),
                            )
                        }

                        if (isOtt) {
                            KitTextField(
                                value = state.email,
                                onValueChange = onEmailChange,
                                label = strings.emailLabel,
                                placeholder = strings.emailPlaceholder,
                                error = state.fieldErrors.email,
                                maxLength = 100,
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email),
                                modifier = Modifier
                                    .kitFormField(formFocus, "email")
                                    .testTag("recharge-email-input"),
                            )
                        }

                        if (isDth) {
                            KitButton(
                                label = strings.checkSubscriberInfo,
                                onClick = onCheckDthInfo,
                                loading = state.dthInfoLoading,
                                busyLabel = strings.checkingSubscriberInfo,
                                variant = KitButtonVariant.Outline,
                                size = KitButtonSize.Sm,
                                modifier = Modifier.testTag("recharge-dth-check-info"),
                            )
                        }
                    }
                }

                if (isDth && state.dthInfoError != null) {
                    item {
                        KitAlertBanner(
                            severity = KitAlertSeverity.Error,
                            message = state.dthInfoError,
                        )
                    }
                }

                if (isDth && state.dthCustomerInfo != null) {
                    item {
                        val info = state.dthCustomerInfo
                        KitCard(modifier = Modifier.testTag("recharge-dth-info-card")) {
                            Text(
                                text = strings.subscriberInfoTitle,
                                style = KitTheme.type.sectionTitle,
                                color = colors.textPrimary,
                            )
                            val rows = buildList {
                                add(KitKeyValueRow(strings.customerNameLabel, info.customerName))
                                info.balance?.let { add(KitKeyValueRow(strings.dthBalanceLabel, formatRupees(it))) }
                                info.planName?.let { add(KitKeyValueRow(strings.dthPlanLabel, it)) }
                                info.nextDueDate?.let { add(KitKeyValueRow(strings.dthDueDateLabel, formatIstDate(it))) }
                                info.status?.let { add(KitKeyValueRow(strings.dthStatusLabel, it)) }
                            }
                            KitKeyValueList(rows = rows)
                        }
                    }
                }

                item {
                    val amountPaise = state.selectedPlan?.amount
                        ?: RechargeValidation.parseRupeesToPaise(state.amountInput)
                    val op = state.selectedOperator
                    val rangeHint = if (!planOnly && op != null && (op.minAmountPaise != null || op.maxAmountPaise != null)) {
                        val min = op.minAmountPaise ?: 1L
                        val max = op.maxAmountPaise ?: RechargeValidation.MAX_TRANSACTION_PAISE
                        "${formatRupees(min)} – ${formatRupees(max)}"
                    } else {
                        null
                    }
                    KitCard {
                        if (planOnly) {
                            Text(
                                text = strings.selectedPlanLabel,
                                style = KitTheme.type.small,
                                color = colors.textSecondary,
                            )
                            if (state.selectedPlan != null) {
                                val plan = state.selectedPlan
                                KitCard(variant = dev.rd.kit.ui.components.KitCardVariant.Plain) {
                                    Text(
                                        text = "${formatRupees(plan.amount)} · ${plan.validity}",
                                        style = KitTheme.type.bodyMedium,
                                        color = colors.textPrimary,
                                    )
                                    Text(
                                        text = plan.description,
                                        style = KitTheme.type.small,
                                        color = colors.textSecondary,
                                    )
                                }
                            } else {
                                Text(
                                    text = strings.selectPlanPrompt,
                                    style = KitTheme.type.small,
                                    color = colors.textSecondary,
                                )
                            }

                            val canBrowse = state.operatorCode.isNotBlank() && (!isPrepaid || state.circleCode.isNotBlank())
                            if (canBrowse) {
                                KitButton(
                                    label = if (state.selectedPlan != null) strings.changePlan else strings.browsePlans,
                                    onClick = onBrowsePlans,
                                    variant = KitButtonVariant.Outline,
                                    size = KitButtonSize.Sm,
                                    modifier = Modifier.testTag("recharge-browse-plans"),
                                )
                            }

                            state.fieldErrors.amount?.let { err ->
                                Text(
                                    text = err,
                                    style = KitTheme.type.caption,
                                    color = colors.error,
                                    modifier = Modifier.testTag("recharge-plan-error"),
                                )
                            }
                        } else {
                            KitTextField(
                                value = state.amountInput,
                                onValueChange = onAmountChange,
                                label = strings.amountLabel,
                                placeholder = "0.00",
                                prefix = "₹",
                                error = state.fieldErrors.amount,
                                helperText = amountPaise?.let { rememberAmountInWords(it) } ?: rangeHint,
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                                modifier = Modifier
                                    .kitFormField(formFocus, "amount")
                                    .testTag("recharge-amount-input"),
                            )
                        }

                        val suggestions = state.suggestions
                        if (!isOtt && suggestions != null && (suggestions.last != null || suggestions.popular.isNotEmpty())) {
                            suggestions.last?.let { last ->
                                Text(
                                    text = strings.lastRecharge(formatRupees(last.amount), formatIstDate(last.at)),
                                    style = KitTheme.type.caption,
                                    color = colors.textSecondary,
                                )
                            }
                            if (suggestions.popular.isNotEmpty()) {
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .horizontalScroll(rememberScrollState()),
                                    horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
                                ) {
                                    suggestions.popular.forEach { item ->
                                        val isSelected = amountPaise == item.amount
                                        FilterChip(
                                            selected = isSelected,
                                            onClick = { onApplySuggestion(item.amount) },
                                            label = { Text(formatRupees(item.amount)) },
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

    state.outcomeDialog?.let { dialog ->
        AgentOutcomeDialog(
            status = dialog.status,
            title = dialog.title,
            message = dialog.message,
            onClose = onDismissOutcome,
            support = SupportDetails(
                agentCode = agentCode,
                requestId = dialog.requestId,
            ),
            onRaiseComplaint = onRaiseComplaint?.let { cb -> { cb(dialog.transactionId) } },
        )
    }
}

private fun LazyListScope.todayRecharges(
    state: RechargeUiState,
    strings: RechargeMessageSet,
    onRefresh: () -> Unit,
    onLoadMore: () -> Unit,
    onOpenReceipt: (String) -> Unit,
) {
    item {
        KitButton(
            label = strings.refreshLabel,
            onClick = onRefresh,
            enabled = !state.todayLoading,
            variant = KitButtonVariant.Outline,
            size = KitButtonSize.Sm,
            leadingIcon = Icons.Filled.Refresh,
            modifier = Modifier.testTag("recharge-today-refresh"),
        )
    }
    items(state.todayItems, key = { it.id }) { item ->
        KitCard(modifier = Modifier.fillMaxWidth().testTag("recharge-today-row-${item.id}")) {
            Text(
                text = formatRupees(item.amount),
                style = KitTheme.type.sectionTitle,
                color = KitTheme.colors.textPrimary,
            )
            KitStatusPill(status = KitStatus.Success, label = strings.successBadge)
            Text(
                text = listOfNotNull(formatIstDate(item.createdAt), item.partnerRef?.takeIf { it.isNotBlank() })
                    .joinToString(" · "),
                style = KitTheme.type.caption,
                color = KitTheme.colors.textSecondary,
            )
            KitButton(
                label = strings.invoiceLabel,
                onClick = { onOpenReceipt(item.id) },
                variant = KitButtonVariant.Text,
                size = KitButtonSize.Sm,
                modifier = Modifier.testTag("recharge-today-invoice-${item.id}"),
            )
        }
    }
    when {
        state.todayLoading -> item { KitSkeletonCard(modifier = Modifier.testTag("recharge-today-loading")) }
        state.todayError != null -> item {
            KitErrorState(
                title = strings.todayUnavailableTitle,
                message = state.todayError,
                retryLabel = strings.retry,
                onRetry = onRefresh,
                modifier = Modifier.testTag("recharge-today-error"),
            )
        }
        state.todayItems.isEmpty() -> item {
            KitEmptyState(
                title = strings.todayEmptyTitle,
                description = strings.todayEmptyDesc,
                actionLabel = strings.refreshLabel,
                onAction = onRefresh,
                modifier = Modifier.testTag("recharge-today-empty"),
            )
        }
        state.todayNextCursor != null -> item {
            KitButton(
                label = strings.loadMoreLabel,
                onClick = onLoadMore,
                variant = KitButtonVariant.Outline,
                modifier = Modifier.fillMaxWidth().testTag("recharge-today-more"),
            )
        }
    }
}

@Composable
fun RechargePlansScreen(
    state: RechargeUiState,
    onBack: () -> Unit,
    onRetry: () -> Unit,
    onSearchChange: (String) -> Unit,
    onSelectCategory: (String) -> Unit,
    onSelectPlan: (AppListRechargePlansResponseItemsItem) -> Unit,
) {
    val colors = KitTheme.colors
    val strings = rememberRechargeStrings()
    Scaffold(
        containerColor = colors.background,
        topBar = {
            KitTopAppBar(
                title = strings.browsePlansTitle,
                onBack = onBack,
            )
        },
    ) { padding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding),
        ) {
            Column(
                modifier = Modifier.padding(horizontal = KitTheme.spacing.lg, vertical = KitTheme.spacing.sm),
                verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
            ) {
                KitTextField(
                    value = state.planSearchQuery,
                    onValueChange = onSearchChange,
                    label = strings.searchPlansLabel,
                    placeholder = strings.searchPlansPlaceholder,
                    leadingIcon = {
                        androidx.compose.material3.Icon(
                            imageVector = Icons.Filled.Search,
                            contentDescription = null,
                            tint = colors.textSecondary,
                        )
                    },
                    modifier = Modifier.testTag("recharge-plan-search"),
                )
                if (state.planCategories.isNotEmpty()) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
                    ) {
                        FilterChip(
                            selected = state.selectedPlanCategory.isEmpty(),
                            onClick = { onSelectCategory("") },
                            label = { Text(strings.allCategories) },
                        )
                        state.planCategories.forEach { cat ->
                            FilterChip(
                                selected = state.selectedPlanCategory == cat,
                                onClick = { onSelectCategory(cat) },
                                label = { Text(RechargeValidation.planCategoryLabel(cat, strings)) },
                            )
                        }
                    }
                }
            }

            when {
                state.plansLoading -> {
                    Column(
                        modifier = Modifier.padding(KitTheme.spacing.lg),
                        verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
                    ) {
                        KitSkeletonCard()
                        KitSkeletonCard()
                        KitSkeletonCard()
                    }
                }
                state.plansError != null -> {
                    KitErrorState(
                        title = strings.plansUnavailable,
                        message = state.plansError,
                        retryLabel = strings.retry,
                        onRetry = onRetry,
                        modifier = Modifier
                            .padding(KitTheme.spacing.lg)
                            .testTag("recharge-plans-error"),
                    )
                }
                state.filteredPlans.isEmpty() -> {
                    KitEmptyState(
                        title = strings.noMatchingPlans,
                        description = strings.noMatchingPlansHint,
                        modifier = Modifier.testTag("recharge-plans-empty"),
                    )
                }
                else -> {
                    LazyColumn(
                        modifier = Modifier
                            .fillMaxSize()
                            .testTag("recharge-plans-list"),
                        contentPadding = PaddingValues(KitTheme.spacing.lg),
                        verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
                    ) {
                        items(state.filteredPlans, key = { it.id }) { plan ->
                            KitCard(
                                onClick = { onSelectPlan(plan) },
                                modifier = Modifier.testTag("recharge-plan-${plan.id}"),
                            ) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Text(
                                        text = formatRupees(plan.amount),
                                        style = KitTheme.type.sectionTitle,
                                        color = colors.textPrimary,
                                    )
                                    Text(
                                        text = plan.validity,
                                        style = KitTheme.type.small,
                                        color = colors.textSecondary,
                                    )
                                }
                                Text(
                                    text = plan.description,
                                    style = KitTheme.type.body,
                                    color = colors.textPrimary,
                                )
                                Text(
                                    text = RechargeValidation.planCategoryLabel(plan.category, strings),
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

@Composable
fun RechargeConfirmScreen(
    state: RechargeUiState,
    agentCode: String?,
    onBack: () -> Unit,
    onPay: () -> Unit,
    onDismissOutcome: () -> Unit,
    onRaiseComplaint: ((String?) -> Unit)? = null,
) {
    val strings = rememberRechargeStrings()
    val colors = KitTheme.colors
    val prepared = state.prepared
    val amountPaise = prepared?.amountPaise ?: 0L

    Scaffold(
        containerColor = colors.background,
        topBar = {
            KitTopAppBar(
                title = strings.confirmTitle,
                onBack = onBack,
            )
        },
        bottomBar = {
            KitStickyBottomBar {
                KitButton(
                    label = strings.payAmountLabel(formatRupees(amountPaise)),
                    onClick = onPay,
                    loading = state.submitting,
                    busyLabel = strings.sendingLabel,
                    size = KitButtonSize.Lg,
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("recharge-confirm-pay"),
                )
            }
        },
    ) { padding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .verticalScroll(rememberScrollState())
                .padding(KitTheme.spacing.lg),
            verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
        ) {
            KitCard {
                Text(
                    text = formatRupees(amountPaise),
                    style = KitTheme.type.pageTitle,
                    color = colors.textPrimary,
                )
                Text(
                    text = rememberAmountInWords(amountPaise),
                    style = KitTheme.type.small,
                    color = colors.textSecondary,
                )
            }

            KitCard {
                val strings = rememberRechargeStrings()
                val items = buildList {
                    add(KitKeyValueRow(strings.summaryType, RechargeStrings.kindLabel(state.kind, strings)))
                    add(
                        KitKeyValueRow(
                            if (state.kind == RechargeKind.DTH) strings.subscriberIdLabel else strings.mobileNumberLabel,
                            state.number,
                        ),
                    )
                    add(KitKeyValueRow(strings.operatorLabel, state.selectedOperator?.name ?: state.operatorCode))
                    if (state.kind == RechargeKind.PREPAID) {
                        add(KitKeyValueRow(strings.circleLabel, state.selectedCircle?.name ?: state.circleCode))
                    }
                    if (state.kind == RechargeKind.OTT) {
                        add(KitKeyValueRow(strings.emailLabel, state.email))
                    }
                    state.selectedPlan?.let { plan ->
                        add(KitKeyValueRow(strings.summaryPlan, "${plan.validity} · ${plan.description}"))
                    }
                    add(KitKeyValueRow(strings.collectLabel, formatRupees(amountPaise)))
                }
                KitKeyValueList(rows = items)
            }

            Text(
                text = strings.tpinHint,
                style = KitTheme.type.caption,
                color = colors.textSecondary,
            )
        }
    }

    state.outcomeDialog?.let { dialog ->
        AgentOutcomeDialog(
            status = dialog.status,
            title = dialog.title,
            message = dialog.message,
            onClose = onDismissOutcome,
            support = SupportDetails(
                agentCode = agentCode,
                requestId = dialog.requestId,
            ),
            onRaiseComplaint = onRaiseComplaint?.let { cb -> { cb(dialog.transactionId) } },
        )
    }
}

@Composable
fun RechargePendingScreen(
    state: RechargeUiState,
    agentCode: String?,
    onBack: () -> Unit,
    onCheckStatus: () -> Unit,
    onDismissOutcome: () -> Unit,
    onRaiseComplaint: ((String?) -> Unit)? = null,
) {
    val strings = rememberRechargeStrings()
    val colors = KitTheme.colors
    val pending = state.pending

    Scaffold(
        containerColor = colors.background,
        topBar = {
            KitTopAppBar(
                title = strings.pendingTitle,
                onBack = onBack,
            )
        },
        bottomBar = {
            KitStickyBottomBar {
                KitButton(
                    label = strings.checkStatus,
                    onClick = onCheckStatus,
                    loading = pending?.checking == true,
                    busyLabel = strings.checkingLabel,
                    leadingIcon = Icons.Filled.Refresh,
                    size = KitButtonSize.Lg,
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("recharge-check-status"),
                )
            }
        },
    ) { padding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .verticalScroll(rememberScrollState())
                .padding(KitTheme.spacing.lg),
            verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
        ) {
            KitCard {
                KitStatusPill(status = KitStatus.Pending, label = strings.pendingBadge)
                Spacer(modifier = Modifier.height(KitTheme.spacing.xs))
                Text(
                    text = pending?.message ?: strings.pendingFallback,
                    style = KitTheme.type.body,
                    color = colors.textPrimary,
                )
                pending?.transactionId?.let { txnId ->
                    KitKeyValueList(rows = listOf(KitKeyValueRow(strings.transactionIdLabel, txnId)))
                }
            }
            KitAlertBanner(
                severity = KitAlertSeverity.Warning,
                message = strings.doNotPayAgain,
            )
            val txnId = pending?.transactionId
            if (txnId != null && onRaiseComplaint != null) {
                KitButton(
                    label = rememberAgentStrings().raiseComplaint,
                    onClick = { onRaiseComplaint(txnId) },
                    variant = KitButtonVariant.Outline,
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("recharge-pending-raise-complaint"),
                )
            }
        }
    }

    state.outcomeDialog?.let { dialog ->
        AgentOutcomeDialog(
            status = dialog.status,
            title = dialog.title,
            message = dialog.message,
            onClose = onDismissOutcome,
            support = SupportDetails(
                agentCode = agentCode,
                requestId = dialog.requestId,
            ),
            onRaiseComplaint = onRaiseComplaint?.let { cb -> { cb(dialog.transactionId) } },
        )
    }
}
