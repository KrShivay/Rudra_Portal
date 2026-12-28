package com.application.rdagent.bbps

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
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Build
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.List
import androidx.compose.material.icons.filled.Phone
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.ShoppingCart
import androidx.compose.material.icons.filled.Star
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.input.KeyboardType
import com.application.rdagent.common.WalletBalance
import com.application.rdagent.common.api.generated.AppGetTransactionResponseState
import com.application.rdagent.common.api.generated.AppListBbpsBillersResponseItemsItemAmountRule
import com.application.rdagent.common.api.generated.AppListBbpsComplaintsResponseItemsItemStatus
import com.application.rdagent.common.ui.AgentOutcomeDialog
import com.application.rdagent.common.ui.MaskedBalance
import com.application.rdagent.common.ui.ReceiptModel
import com.application.rdagent.common.ui.ReceiptRow
import com.application.rdagent.common.ui.ReceiptScreen
import com.application.rdagent.common.ui.ReceiptStatus
import com.application.rdagent.common.ui.SupportDetails
import com.application.rdagent.common.ui.rememberAmountInWords
import com.application.rdagent.common.ui.createReceiptImageUri
import com.application.rdagent.common.ui.formatRupees
import com.application.rdagent.common.ui.rememberAgentStrings
import com.application.rdagent.common.ui.shareReceipt
import dev.rd.kit.ui.components.KitAlertBanner
import dev.rd.kit.ui.components.KitAlertSeverity
import dev.rd.kit.ui.components.KitBottomSheet
import dev.rd.kit.ui.components.KitButton
import dev.rd.kit.ui.components.KitButtonSize
import dev.rd.kit.ui.components.KitButtonVariant
import dev.rd.kit.ui.components.KitCard
import dev.rd.kit.ui.components.KitCheckbox
import dev.rd.kit.ui.components.KitEmptyState
import dev.rd.kit.ui.components.KitErrorState
import dev.rd.kit.ui.components.KitKeyValueRow
import dev.rd.kit.ui.components.KitKeyValueList
import dev.rd.kit.ui.components.KitModalDialog
import dev.rd.kit.ui.components.KitSearchSelect
import dev.rd.kit.ui.components.KitSegmentedTabs
import dev.rd.kit.ui.components.KitSelectableTile
import dev.rd.kit.ui.components.KitSkeletonCard
import dev.rd.kit.ui.components.KitStatus
import dev.rd.kit.ui.components.KitStatusPill
import dev.rd.kit.ui.components.KitStickyBottomBar
import dev.rd.kit.ui.components.KitTextField
import dev.rd.kit.ui.components.KitTopAppBar
import dev.rd.kit.ui.components.KitFormFocusState
import dev.rd.kit.ui.components.KitScrollToFirstErrorEffect
import dev.rd.kit.ui.components.kitFormField
import dev.rd.kit.ui.components.rememberKitFormFocusState
import dev.rd.kit.ui.theme.KitTheme
import java.time.Instant
import kotlinx.coroutines.launch

private fun categoryIcon(code: String): ImageVector = when {
    code.contains("elec", ignoreCase = true) -> Icons.Filled.Star
    code.contains("gas", ignoreCase = true) || code.contains("water", ignoreCase = true) -> Icons.Filled.Home
    code.contains("broad", ignoreCase = true) || code.contains("tele", ignoreCase = true) -> Icons.Filled.Phone
    code.contains("card", ignoreCase = true) || code.contains("loan", ignoreCase = true) -> Icons.Filled.ShoppingCart
    else -> Icons.Filled.Build
}

@Composable
fun BbpsCategoriesScreen(
    state: BbpsUiState,
    agentCode: String?,
    onBack: () -> Unit,
    onRetry: () -> Unit,
    onRetryConsent: () -> Unit = {},
    onConsentCheckedChange: (Boolean) -> Unit = {},
    onSubmitConsent: () -> Unit = {},
    onSelectTab: (BbpsHomeTab) -> Unit = {},
    onSelectCategory: (String) -> Unit,
    onRefreshToday: () -> Unit = {},
    onLoadMoreToday: () -> Unit = {},
    onOpenReceipt: (String) -> Unit = {},
    onRaiseComplaint: (String) -> Unit = {},
    onDismissRaiseComplaint: () -> Unit = {},
    onRetryComplaintReasons: () -> Unit = {},
    onComplaintDispositionChange: (String) -> Unit = {},
    onComplaintDescriptionChange: (String) -> Unit = {},
    onSubmitComplaint: () -> Unit = {},
    onComplaintSearchChange: (String) -> Unit = {},
    onApplyComplaintSearch: () -> Unit = {},
    onSelectComplaintStatus: (AppListBbpsComplaintsResponseItemsItemStatus?) -> Unit = {},
    onClearComplaintFilters: () -> Unit = {},
    onRefreshComplaints: () -> Unit = {},
    onLoadMoreComplaints: () -> Unit = {},
    onResumePending: () -> Unit,
    onDismissOutcome: () -> Unit,
) {
    val colors = KitTheme.colors
    val strings = rememberBbpsStrings()
    Scaffold(
        containerColor = colors.background,
        topBar = {
            KitTopAppBar(title = strings.title, onBack = onBack)
        },
    ) { padding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding),
        ) {
            when {
                state.consentLoading && state.consentStatus == BbpsConsentStatus.UNKNOWN -> {
                    Column(
                        modifier = Modifier
                            .padding(KitTheme.spacing.lg)
                            .testTag("bbps-consent-loading"),
                        verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
                    ) {
                        KitSkeletonCard()
                        KitSkeletonCard()
                    }
                }
                state.consentError != null && state.consentStatus != BbpsConsentStatus.ACCEPTED -> {
                    KitErrorState(
                        title = strings.consentUnavailableTitle,
                        message = state.consentError,
                        retryLabel = strings.retry,
                        onRetry = onRetryConsent,
                        modifier = Modifier
                            .padding(KitTheme.spacing.lg)
                            .testTag("bbps-consent-error"),
                    )
                }
                state.consentStatus != BbpsConsentStatus.ACCEPTED -> {
                    KitAlertBanner(
                        severity = KitAlertSeverity.Info,
                        message = strings.consentInfoBanner,
                        modifier = Modifier
                            .padding(KitTheme.spacing.lg)
                            .testTag("bbps-consent-info"),
                    )
                }
                else -> {
                    if (state.availablePendingRecord != null) {
                        KitAlertBanner(
                            severity = KitAlertSeverity.Warning,
                            title = strings.pendingFoundTitle,
                            message = strings.pendingFoundMessage,
                            actionLabel = strings.checkStatus,
                            onAction = onResumePending,
                            modifier = Modifier.padding(horizontal = KitTheme.spacing.lg, vertical = KitTheme.spacing.sm),
                        )
                    }

                    KitSegmentedTabs(
                        tabs = BbpsHomeTab.entries,
                        selected = state.homeTab,
                        onSelect = onSelectTab,
                        tabLabel = { tab ->
                            when (tab) {
                                BbpsHomeTab.PAY -> strings.tabPay
                                BbpsHomeTab.TODAY -> strings.tabToday
                                BbpsHomeTab.COMPLAINTS -> strings.tabComplaints
                            }
                        },
                        tabTestTag = { tab -> "bbps-tab-${tab.name.lowercase()}" },
                        modifier = Modifier
                            .padding(horizontal = KitTheme.spacing.lg, vertical = KitTheme.spacing.sm)
                            .testTag("bbps-home-tabs"),
                    )

                    when (state.homeTab) {
                        BbpsHomeTab.PAY -> when {
                            state.categoriesLoading -> {
                                Column(
                                    modifier = Modifier.padding(KitTheme.spacing.lg),
                                    verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
                                ) {
                                    KitSkeletonCard()
                                    KitSkeletonCard()
                                }
                            }
                            state.categoriesError != null -> {
                                KitErrorState(
                                    title = strings.categoriesUnavailableTitle,
                                    message = state.categoriesError,
                                    retryLabel = strings.retry,
                                    onRetry = onRetry,
                                    modifier = Modifier.padding(KitTheme.spacing.lg),
                                )
                            }
                            state.categories.isEmpty() -> {
                                KitEmptyState(
                                        title = strings.noCategoriesTitle,
                                        actionLabel = strings.retry,
                                        onAction = onRetry,
                                        modifier = Modifier.testTag("bbps-categories-empty"),
                                    )
                            }
                            else -> {
                                LazyVerticalGrid(
                                    columns = GridCells.Fixed(2),
                                    modifier = Modifier
                                        .fillMaxSize()
                                        .testTag("bbps-categories-grid"),
                                    contentPadding = PaddingValues(KitTheme.spacing.lg),
                                    horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
                                    verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
                                ) {
                                    items(state.categories, key = { it.code }) { category ->
                                        KitSelectableTile(
                                            title = category.name,
                                            selected = state.selectedCategory?.code == category.code,
                                            icon = categoryIcon(category.code),
                                            onClick = { onSelectCategory(category.code) },
                                            modifier = Modifier.testTag("bbps-cat-${category.code}"),
                                        )
                                    }
                                }
                            }
                        }
                        BbpsHomeTab.TODAY -> BbpsTodayList(
                            state = state,
                            strings = strings,
                            onRefresh = onRefreshToday,
                            onLoadMore = onLoadMoreToday,
                            onOpenReceipt = onOpenReceipt,
                            onRaiseComplaint = onRaiseComplaint,
                        )
                        BbpsHomeTab.COMPLAINTS -> BbpsComplaintsList(
                            state = state,
                            strings = strings,
                            onSearchChange = onComplaintSearchChange,
                            onApplySearch = onApplyComplaintSearch,
                            onSelectStatus = onSelectComplaintStatus,
                            onClearFilters = onClearComplaintFilters,
                            onRefresh = onRefreshComplaints,
                            onLoadMore = onLoadMoreComplaints,
                        )
                    }
                }
            }
        }
    }

    if (state.consentStatus == BbpsConsentStatus.PENDING) {
        BbpsConsentDialog(
            state = state,
            strings = strings,
            onCheckedChange = onConsentCheckedChange,
            onAccept = onSubmitConsent,
            onGoHome = onBack,
        )
    }

    if (state.complaintDialogTxnId != null) {
        BbpsRaiseComplaintDialog(
            state = state,
            strings = strings,
            onDismiss = onDismissRaiseComplaint,
            onRetryReasons = onRetryComplaintReasons,
            onDispositionChange = onComplaintDispositionChange,
            onDescriptionChange = onComplaintDescriptionChange,
            onSubmit = onSubmitComplaint,
        )
    }

    state.outcomeDialog?.let { dialog ->
        AgentOutcomeDialog(
            status = dialog.status,
            title = dialog.title,
            message = dialog.message,
            onClose = onDismissOutcome,
            support = SupportDetails(agentCode = agentCode, requestId = dialog.requestId),
        )
    }
}

@Composable
fun BbpsBillersScreen(
    state: BbpsUiState,
    onBack: () -> Unit,
    onRetry: () -> Unit,
    onSearchChange: (String) -> Unit,
    onSelectBiller: (String) -> Unit,
    onLoadMore: () -> Unit,
) {
    val strings = rememberBbpsStrings()
    val colors = KitTheme.colors
    Scaffold(
        containerColor = colors.background,
        topBar = {
            KitTopAppBar(
                title = state.selectedCategory?.name ?: strings.selectBillerTitle,
                onBack = onBack,
            )
        },
    ) { padding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding),
        ) {
            KitTextField(
                value = state.billerSearchQuery,
                onValueChange = onSearchChange,
                label = strings.searchBillersLabel,
                placeholder = strings.billerSearchHint,
                leadingIcon = {
                    Icon(Icons.Filled.Search, contentDescription = null, tint = colors.textSecondary)
                },
                maxLength = 80,
                modifier = Modifier
                    .padding(horizontal = KitTheme.spacing.lg, vertical = KitTheme.spacing.sm)
                    .testTag("bbps-biller-search"),
            )

            when {
                state.billersLoading -> {
                    Column(
                        modifier = Modifier.padding(KitTheme.spacing.lg),
                        verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
                    ) {
                        KitSkeletonCard()
                        KitSkeletonCard()
                    }
                }
                state.billersError != null -> {
                    KitErrorState(
                        title = strings.billersUnavailableTitle,
                        message = state.billersError,
                        retryLabel = strings.retry,
                        onRetry = onRetry,
                        modifier = Modifier.padding(KitTheme.spacing.lg),
                    )
                }
                state.billers.isEmpty() -> {
                    val searching = state.billerSearchQuery.isNotBlank()
                    KitEmptyState(
                        title = strings.noBillersTitle,
                        actionLabel = if (searching) strings.clearSearch else strings.retry,
                        onAction = { if (searching) onSearchChange("") else onRetry() },
                        modifier = Modifier.testTag("bbps-billers-empty"),
                    )
                }
                else -> {
                    LazyColumn(
                        modifier = Modifier.fillMaxSize(),
                        contentPadding = PaddingValues(KitTheme.spacing.lg),
                        verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
                    ) {
                        items(state.billers, key = { it.id }) { biller ->
                            KitCard(
                                onClick = { onSelectBiller(biller.id) },
                                modifier = Modifier.testTag("bbps-biller-${biller.id}"),
                            ) {
                                Text(
                                    text = biller.name,
                                    style = KitTheme.type.bodyMedium,
                                    color = colors.textPrimary,
                                )
                                Text(
                                    text = "${if (biller.fetchRequired) strings.fetchBillLabel else strings.quickPayLabel} · ${BbpsValidation.amountRuleLabel(biller.amountRule, strings)}",
                                    style = KitTheme.type.caption,
                                    color = colors.textSecondary,
                                )
                            }
                        }
                        if (state.billersNextCursor != null) {
                            item {
                                KitButton(
                                    label = strings.loadMore,
                                    onClick = onLoadMore,
                                    loading = state.billersLoadingMore,
                                    variant = KitButtonVariant.Outline,
                                    modifier = Modifier.fillMaxWidth(),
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
fun BbpsPayScreen(
    state: BbpsUiState,
    wallet: WalletBalance?,
    agentCode: String?,
    onBack: () -> Unit,
    onParamChange: (String, String) -> Unit,
    onAmountChange: (String) -> Unit,
    onUseBillAmount: () -> Unit,
    onFetchBill: () -> Unit,
    onReviewPayment: () -> Unit,
    onDismissOutcome: () -> Unit,
) {
    val strings = rememberBbpsStrings()
    val colors = KitTheme.colors
    val biller = state.selectedBiller
    val bill = state.fetchedBill
    val isExact = bill != null && biller?.amountRule == AppListBbpsBillersResponseItemsItemAmountRule.EXACT
    val needsFetch = biller?.fetchRequired == true && bill == null

    Scaffold(
        containerColor = colors.background,
        topBar = {
            KitTopAppBar(
                title = biller?.name ?: strings.payBillTitle,
                onBack = onBack,
            )
        },
        bottomBar = {
            if (biller != null) {
                KitStickyBottomBar {
                    KitButton(
                        label = if (needsFetch) strings.fetchBillLabel else strings.reviewPayment,
                        onClick = { if (needsFetch) onFetchBill() else onReviewPayment() },
                        loading = state.fetchingBill || state.quoting,
                        busyLabel = if (state.fetchingBill) strings.fetchingBill else strings.gettingQuote,
                        size = KitButtonSize.Lg,
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag(if (needsFetch) "bbps-fetch-bill" else "bbps-review-payment"),
                    )
                }
            }
        },
    ) { padding ->
        if (biller == null) {
            KitEmptyState(
                title = strings.billerNotSelectedTitle,
                description = strings.billerNotSelectedDesc,
                modifier = Modifier.padding(padding),
            )
            return@Scaffold
        }
        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .testTag("bbps-pay-list"),
            contentPadding = PaddingValues(KitTheme.spacing.lg),
            verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
        ) {
            if (wallet != null) {
                item {
                    MaskedBalance(
                        amountPaise = wallet.availablePaise,
                        onRefresh = {},
                        label = strings.availableBalanceLabel,
                        textStyle = KitTheme.type.small,
                    )
                }
            }

            item {
                val fieldKeys = biller.params.map { it.name }
                val formFocus = remember(fieldKeys) { KitFormFocusState(fieldKeys) }
                KitScrollToFirstErrorEffect(errors = state.paramErrors, formState = formFocus)
                KitCard {
                    Text(
                        text = biller.name,
                        style = KitTheme.type.sectionTitle,
                        color = colors.textPrimary,
                    )
                    Text(
                        text = BbpsValidation.amountRuleLabel(biller.amountRule, strings),
                        style = KitTheme.type.caption,
                        color = colors.textSecondary,
                    )
                    val strings = rememberBbpsStrings()
                    biller.params.forEach { param ->
                        val options = param.options.orEmpty()
                        if (options.isNotEmpty()) {
                            KitSearchSelect(
                                label = param.label,
                                options = options,
                                selected = options.firstOrNull { it.key == state.paramValues[param.name] },
                                onSelect = { onParamChange(param.name, it.key) },
                                optionLabel = { it.value },
                                placeholder = "${strings.selectPrefix}${param.label.lowercase()}",
                                searchPlaceholder = strings.searchPlaceholder,
                                error = state.paramErrors[param.name],
                                modifier = Modifier.kitFormField(formFocus, param.name, focusable = false).testTag("bbps-param-${param.name}"),
                            )
                        } else {
                            KitTextField(
                                value = state.paramValues[param.name].orEmpty(),
                                onValueChange = { onParamChange(param.name, it) },
                                label = param.label,
                                error = state.paramErrors[param.name],
                                maxLength = param.maxLength.toInt(),
                                modifier = Modifier.kitFormField(formFocus, param.name).testTag("bbps-param-${param.name}"),
                            )
                        }
                    }
                }
            }

            state.quoteNotice?.let { notice ->
                item {
                    KitAlertBanner(severity = KitAlertSeverity.Error, message = notice)
                }
            }

            if (bill != null) {
                item {
                    KitCard {
                        Text(
                            text = strings.billDetailsTitle,
                            style = KitTheme.type.sectionTitle,
                            color = colors.textPrimary,
                        )
                        val rows = buildList {
                            bill.customerName?.let { add(KitKeyValueRow(strings.customerNameLabel, it)) }
                            bill.billNumber?.let { add(KitKeyValueRow(strings.billNumberLabel, it)) }
                            bill.billDate?.let { add(KitKeyValueRow(strings.billDateLabel, formatIstDate(it))) }
                            bill.dueDate?.let { add(KitKeyValueRow(strings.dueDateLabel, formatIstDate(it))) }
                            bill.card?.let {
                                add(KitKeyValueRow(strings.receiptCard, "${it.network.name} · ••••${it.last4}"))
                            }
                            add(KitKeyValueRow(strings.amountDueLabel, formatRupees(bill.amount)))
                        }
                        KitKeyValueList(rows = rows)
                        Row(horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm)) {
                            if (!isExact) {
                                FilterChip(
                                    selected = BbpsValidation.parseRupeesToPaise(state.amountInput) == bill.amount,
                                    onClick = onUseBillAmount,
                                    label = { Text("${strings.billAmountPrefix} · ${formatRupees(bill.amount)}") },
                                )
                            }
                            KitButton(
                                label = strings.fetchAgain,
                                onClick = onFetchBill,
                                variant = KitButtonVariant.Outline,
                                size = KitButtonSize.Sm,
                            )
                        }
                    }
                }
            }

            if (!biller.fetchRequired || bill != null) {
                item {
                    KitCard {
                        val effectivePaise = if (isExact) {
                            bill!!.amount
                        } else {
                            BbpsValidation.parseRupeesToPaise(state.amountInput)
                        }
                        if (isExact) {
                            Text(
                                text = strings.billAmountLabel,
                                style = KitTheme.type.small,
                                color = colors.textSecondary,
                            )
                            Text(
                                text = formatRupees(bill!!.amount),
                                style = KitTheme.type.pageTitle,
                                color = colors.textPrimary,
                            )
                            Text(
                                text = rememberAmountInWords(bill.amount),
                                style = KitTheme.type.caption,
                                color = colors.textSecondary,
                            )
                        } else {
                            KitTextField(
                                value = state.amountInput,
                                onValueChange = onAmountChange,
                                label = strings.amountLabel,
                                placeholder = "0.00",
                                prefix = "₹",
                                error = state.amountError,
                                helperText = effectivePaise?.let { rememberAmountInWords(it) }
                                    ?: BbpsValidation.amountHint(biller.amountRule, bill, strings),
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                                modifier = Modifier.testTag("bbps-amount-input"),
                            )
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
            support = SupportDetails(agentCode = agentCode, requestId = dialog.requestId),
        )
    }
}

@Composable
fun BbpsPayerScreen(
    state: BbpsUiState,
    onBack: () -> Unit,
    onUpdate: ((PayerFormValues) -> PayerFormValues) -> Unit,
    onContinue: () -> Unit,
) {
    val strings = rememberBbpsStrings()
    val colors = KitTheme.colors
    val v = state.payerValues
    val e = state.payerErrors
    val formFocus = rememberKitFormFocusState(
        "mobile", "name", "dob", "gender", "line1", "pinCode", "postOffice", "documentType", "documentNumber",
    )
    val errorMap = remember(e) {
        mapOf(
            "mobile" to e.mobile, "name" to e.name, "dob" to e.dob, "gender" to e.gender,
            "line1" to e.line1, "pinCode" to e.pinCode, "postOffice" to e.postOffice,
            "documentType" to e.documentType, "documentNumber" to e.documentNumber,
        )
    }
    KitScrollToFirstErrorEffect(errors = errorMap, formState = formFocus)

    Scaffold(
        containerColor = colors.background,
        topBar = { KitTopAppBar(title = strings.payerDetailsTitle, onBack = onBack) },
        bottomBar = {
            KitStickyBottomBar {
                KitButton(
                    label = strings.continueToConfirm,
                    onClick = onContinue,
                    size = KitButtonSize.Lg,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        },
    ) { padding ->
        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding),
            contentPadding = PaddingValues(KitTheme.spacing.lg),
            verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
        ) {
            item {
                KitCard {
                    KitTextField(
                        value = v.mobile,
                        onValueChange = { next -> onUpdate { it.copy(mobile = next.filter(Char::isDigit).take(10)) } },
                        label = strings.payerMobileLabel,
                        error = e.mobile,
                        maxLength = 10,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                        modifier = Modifier.kitFormField(formFocus, "mobile").testTag("bbps-payer-mobile"),
                    )
                    KitTextField(
                        value = v.name,
                        onValueChange = { next -> onUpdate { it.copy(name = next) } },
                        label = strings.payerNameLabel,
                        error = e.name,
                        maxLength = 80,
                        modifier = Modifier.kitFormField(formFocus, "name").testTag("bbps-payer-name"),
                    )
                    KitTextField(
                        value = v.dob,
                        onValueChange = { next -> onUpdate { it.copy(dob = next) } },
                        label = strings.dobLabel,
                        placeholder = "YYYY-MM-DD",
                        error = e.dob,
                        modifier = Modifier.kitFormField(formFocus, "dob").testTag("bbps-payer-dob"),
                    )
                    KitSearchSelect(
                        label = strings.genderLabel,
                        options = BbpsValidation.genderOptions(strings),
                        selected = BbpsValidation.genderOptions(strings).firstOrNull { it.first == v.gender },
                        onSelect = { pair -> onUpdate { it.copy(gender = pair.first) } },
                        optionLabel = { it.second },
                        error = e.gender,
                        searchable = false,
                        modifier = Modifier.kitFormField(formFocus, "gender", focusable = false).testTag("bbps-payer-gender"),
                    )
                    KitTextField(
                        value = v.line1,
                        onValueChange = { next -> onUpdate { it.copy(line1 = next) } },
                        label = strings.addressLabel,
                        error = e.line1,
                        maxLength = 100,
                        modifier = Modifier.kitFormField(formFocus, "line1").testTag("bbps-payer-line1"),
                    )
                    KitTextField(
                        value = v.pinCode,
                        onValueChange = { next ->
                            onUpdate { it.copy(pinCode = next.filter(Char::isDigit).take(6), postOffice = "") }
                        },
                        label = strings.pincodeLabel,
                        error = e.pinCode,
                        helperText = if (state.lookingUpPin) strings.lookingUpOffices else null,
                        maxLength = 6,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                        modifier = Modifier.kitFormField(formFocus, "pinCode").testTag("bbps-payer-pinCode"),
                    )
                    KitSearchSelect(
                        label = strings.postOfficeLabel,
                        options = state.postOffices,
                        selected = v.postOffice.ifBlank { null },
                        onSelect = { po -> onUpdate { it.copy(postOffice = po) } },
                        optionLabel = { it },
                        error = e.postOffice,
                        enabled = state.postOffices.isNotEmpty(),
                        modifier = Modifier.kitFormField(formFocus, "postOffice", focusable = false).testTag("bbps-payer-postOffice"),
                    )
                    KitSearchSelect(
                        label = strings.idDocumentTypeLabel,
                        options = BbpsValidation.documentTypeOptions(strings),
                        selected = BbpsValidation.documentTypeOptions(strings).firstOrNull { it.first == v.documentType },
                        onSelect = { pair -> onUpdate { it.copy(documentType = pair.first, documentNumber = "") } },
                        optionLabel = { it.second },
                        error = e.documentType,
                        searchable = false,
                        modifier = Modifier.kitFormField(formFocus, "documentType", focusable = false).testTag("bbps-payer-documentType"),
                    )
                    KitTextField(
                        value = v.documentNumber,
                        onValueChange = { next -> onUpdate { it.copy(documentNumber = next.uppercase()) } },
                        label = strings.idDocumentNumberLabel,
                        error = e.documentNumber,
                        maxLength = 20,
                        modifier = Modifier.kitFormField(formFocus, "documentNumber").testTag("bbps-payer-documentNumber"),
                    )
                }
            }
        }
    }
}

@Composable
fun BbpsConfirmScreen(
    state: BbpsUiState,
    agentCode: String?,
    onBack: () -> Unit,
    onPay: () -> Unit,
    onDismissOutcome: () -> Unit,
) {
    val strings = rememberBbpsStrings()
    val colors = KitTheme.colors
    val prepared = state.prepared
    val biller = state.selectedBiller
    val totalPaise = prepared?.totalAmountPaise ?: 0L

    Scaffold(
        containerColor = colors.background,
        topBar = { KitTopAppBar(title = strings.confirmPaymentTitle, onBack = onBack) },
        bottomBar = {
            KitStickyBottomBar {
                KitButton(
                    label = strings.payAmountLabel(formatRupees(totalPaise)),
                    onClick = onPay,
                    loading = state.submitting,
                    busyLabel = strings.sendingLabel,
                    size = KitButtonSize.Lg,
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("bbps-confirm-pay"),
                )
            }
        },
    ) { padding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .padding(KitTheme.spacing.lg),
            verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
        ) {
            KitCard {
                Text(
                    text = formatRupees(totalPaise),
                    style = KitTheme.type.pageTitle,
                    color = colors.textPrimary,
                )
                Text(
                    text = rememberAmountInWords(totalPaise),
                    style = KitTheme.type.small,
                    color = colors.textSecondary,
                )
            }

            KitCard {
                val rows = buildList {
                    biller?.let { add(KitKeyValueRow(strings.receiptBiller, it.name)) }
                    state.fetchedBill?.customerName?.let { add(KitKeyValueRow(strings.customerNameLabel, it)) }
                    biller?.params?.forEach { param ->
                        val value = state.paramValues[param.name]?.trim()
                        if (!value.isNullOrEmpty()) add(KitKeyValueRow(param.label, value))
                    }
                    prepared?.let {
                        add(KitKeyValueRow(strings.billAmountLabel, formatRupees(it.billAmountPaise)))
                        add(KitKeyValueRow(strings.feeLabel, formatRupees(it.feePaise)))
                        add(KitKeyValueRow(strings.totalPayableLabel, formatRupees(it.totalAmountPaise)))
                    }
                }
                KitKeyValueList(rows = rows)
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
            support = SupportDetails(agentCode = agentCode, requestId = dialog.requestId),
        )
    }
}

@Composable
fun BbpsPendingScreen(
    state: BbpsUiState,
    agentCode: String?,
    onBack: () -> Unit,
    onCheckStatus: () -> Unit,
    onDismissOutcome: () -> Unit,
) {
    val strings = rememberBbpsStrings()
    val colors = KitTheme.colors
    val pending = state.pending

    Scaffold(
        containerColor = colors.background,
        topBar = { KitTopAppBar(title = strings.pendingScreenTitle, onBack = onBack) },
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
                        .testTag("bbps-check-status"),
                )
            }
        },
    ) { padding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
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
        }
    }

    state.outcomeDialog?.let { dialog ->
        AgentOutcomeDialog(
            status = dialog.status,
            title = dialog.title,
            message = dialog.message,
            onClose = onDismissOutcome,
            support = SupportDetails(agentCode = agentCode, requestId = dialog.requestId),
        )
    }
}


@Composable
fun BbpsConsentDialog(
    state: BbpsUiState,
    strings: BbpsMessageSet = rememberBbpsStrings(),
    onCheckedChange: (Boolean) -> Unit,
    onAccept: () -> Unit,
    onGoHome: () -> Unit,
) {
    val colors = KitTheme.colors
    KitModalDialog(
        title = strings.consentTitle,
        onDismissRequest = {},
        confirmLabel = if (state.consentSubmitting) strings.consentSubmitting else strings.consentAcceptContinue,
        onConfirm = onAccept,
        dismissLabel = strings.consentGoHome,
        onDismiss = onGoHome,
        dismissible = false,
        modifier = Modifier.testTag("bbps-consent-dialog"),
    ) {
        Text(
            text = state.consentMessage,
            style = KitTheme.type.body,
            color = colors.textPrimary,
        )
        KitCheckbox(
            checked = state.consentChecked,
            onCheckedChange = onCheckedChange,
            label = strings.consentCheckboxLabel,
            enabled = !state.consentSubmitting,
            modifier = Modifier.testTag("bbps-consent-checkbox"),
        )
        state.consentCheckboxError?.let { err ->
            Text(
                text = err,
                style = KitTheme.type.caption,
                color = colors.error,
                modifier = Modifier.testTag("bbps-consent-checkbox-error"),
            )
        }
        state.consentSubmitError?.let { err ->
            KitAlertBanner(
                severity = KitAlertSeverity.Error,
                message = err,
            )
        }
    }
}

@Composable
private fun BbpsTodayList(
    state: BbpsUiState,
    strings: BbpsMessageSet,
    onRefresh: () -> Unit,
    onLoadMore: () -> Unit,
    onOpenReceipt: (String) -> Unit,
    onRaiseComplaint: (String) -> Unit,
) {
    val colors = KitTheme.colors
    when {
        state.todayLoading && state.todayItems.isEmpty() -> {
            Column(
                modifier = Modifier.padding(KitTheme.spacing.lg),
                verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
            ) {
                KitSkeletonCard()
                KitSkeletonCard()
            }
        }
        state.todayError != null && state.todayItems.isEmpty() -> {
            KitErrorState(
                title = strings.todayUnavailableTitle,
                message = state.todayError,
                retryLabel = strings.retry,
                onRetry = onRefresh,
                modifier = Modifier.padding(KitTheme.spacing.lg),
            )
        }
        state.todayItems.isEmpty() -> {
            KitEmptyState(
                title = strings.todayEmptyTitle,
                description = strings.todayEmptyDesc,
                modifier = Modifier.padding(KitTheme.spacing.lg),
            )
        }
        else -> {
            LazyColumn(
                modifier = Modifier
                    .fillMaxSize()
                    .testTag("bbps-today-list"),
                contentPadding = PaddingValues(KitTheme.spacing.lg),
                verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
            ) {
                items(state.todayItems, key = { it.id }) { item ->
                    KitCard(
                        onClick = { onOpenReceipt(item.id) },
                        modifier = Modifier.testTag("bbps-today-row-${item.id}"),
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                text = formatRupees(item.amount),
                                style = KitTheme.type.sectionTitle,
                                color = colors.textPrimary,
                            )
                            KitStatusPill(status = KitStatus.Success, label = strings.successBadge)
                        }
                        item.partnerRef?.takeIf { it.isNotBlank() }?.let { ref ->
                            Text(
                                text = "${strings.accountConsumerLabel} $ref",
                                style = KitTheme.type.small,
                                color = colors.textSecondary,
                            )
                        }
                        Text(
                            text = formatIstDate(item.createdAt),
                            style = KitTheme.type.caption,
                            color = colors.textSecondary,
                        )
                        KitButton(
                            label = strings.raiseComplaint,
                            onClick = { onRaiseComplaint(item.id) },
                            variant = KitButtonVariant.Outline,
                            size = KitButtonSize.Sm,
                            modifier = Modifier.testTag("bbps-raise-complaint-${item.id}"),
                        )
                    }
                }
                state.todayError?.let { error ->
                    item { KitAlertBanner(severity = KitAlertSeverity.Error, message = error) }
                }
                if (state.todayNextCursor != null) {
                    item {
                        KitButton(
                            label = strings.loadMore,
                            onClick = onLoadMore,
                            enabled = !state.todayLoading,
                            variant = KitButtonVariant.Outline,
                            modifier = Modifier.fillMaxWidth().testTag("bbps-today-more"),
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun BbpsComplaintsList(
    state: BbpsUiState,
    strings: BbpsMessageSet,
    onSearchChange: (String) -> Unit,
    onApplySearch: () -> Unit,
    onSelectStatus: (AppListBbpsComplaintsResponseItemsItemStatus?) -> Unit,
    onClearFilters: () -> Unit,
    onRefresh: () -> Unit,
    onLoadMore: () -> Unit,
) {
    val colors = KitTheme.colors
    Column(
        modifier = Modifier
            .fillMaxSize()
            .testTag("bbps-complaints-panel"),
    ) {
        state.complaintSuccessMessage?.let { msg ->
            KitAlertBanner(
                severity = KitAlertSeverity.Success,
                message = msg,
                modifier = Modifier.padding(horizontal = KitTheme.spacing.lg, vertical = KitTheme.spacing.xs),
            )
        }

        Column(
            modifier = Modifier.padding(horizontal = KitTheme.spacing.lg, vertical = KitTheme.spacing.sm),
            verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                KitTextField(
                    value = state.complaintSearchDraft,
                    onValueChange = onSearchChange,
                    label = strings.searchComplaintsLabel,
                    placeholder = strings.searchPlaceholder,
                    maxLength = 100,
                    modifier = Modifier
                        .weight(1f)
                        .testTag("bbps-complaint-search"),
                )
                KitButton(
                    label = strings.refresh,
                    onClick = onApplySearch,
                    variant = KitButtonVariant.Outline,
                    size = KitButtonSize.Sm,
                    modifier = Modifier.testTag("bbps-complaint-search-btn"),
                )
            }
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
            ) {
                FilterChip(
                    selected = state.complaintStatusFilter == null,
                    onClick = { onSelectStatus(null) },
                    label = { Text(strings.allStatuses) },
                )
                AppListBbpsComplaintsResponseItemsItemStatus.entries.forEach { st ->
                    val label = when (st) {
                        AppListBbpsComplaintsResponseItemsItemStatus.OPEN -> strings.statusOpen
                        AppListBbpsComplaintsResponseItemsItemStatus.IN_PROGRESS -> strings.statusInProgress
                        AppListBbpsComplaintsResponseItemsItemStatus.RESOLVED -> strings.statusResolved
                        AppListBbpsComplaintsResponseItemsItemStatus.REJECTED -> strings.statusRejected
                    }
                    FilterChip(
                        selected = state.complaintStatusFilter == st,
                        onClick = { onSelectStatus(st) },
                        label = { Text(label) },
                    )
                }
            }
        }

        when {
            state.complaintsLoading -> {
                Column(
                    modifier = Modifier.padding(KitTheme.spacing.lg),
                    verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
                ) {
                    KitSkeletonCard()
                    KitSkeletonCard()
                }
            }
            state.complaintsError != null -> {
                KitErrorState(
                    title = strings.complaintsUnavailableTitle,
                    message = state.complaintsError,
                    retryLabel = strings.retry,
                    onRetry = onRefresh,
                    modifier = Modifier.padding(KitTheme.spacing.lg),
                )
            }
            state.complaints.isEmpty() -> {
                val hasFilter = state.complaintSearch.isNotBlank() || state.complaintStatusFilter != null
                KitEmptyState(
                    title = strings.noComplaintsTitle,
                    description = strings.noComplaintsDesc,
                    actionLabel = if (hasFilter) strings.clearFilters else null,
                    onAction = if (hasFilter) onClearFilters else null,
                    modifier = Modifier.padding(KitTheme.spacing.lg),
                )
            }
            else -> {
                LazyColumn(
                    modifier = Modifier
                        .fillMaxSize()
                        .testTag("bbps-complaints-list"),
                    contentPadding = PaddingValues(KitTheme.spacing.lg),
                    verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
                ) {
                    items(state.complaints, key = { it.id }) { item ->
                        val (pillStatus, pillLabel) = when (item.status) {
                            AppListBbpsComplaintsResponseItemsItemStatus.OPEN -> KitStatus.Pending to strings.statusOpen
                            AppListBbpsComplaintsResponseItemsItemStatus.IN_PROGRESS -> KitStatus.Pending to strings.statusInProgress
                            AppListBbpsComplaintsResponseItemsItemStatus.RESOLVED -> KitStatus.Success to strings.statusResolved
                            AppListBbpsComplaintsResponseItemsItemStatus.REJECTED -> KitStatus.Failed to strings.statusRejected
                        }
                        KitCard(modifier = Modifier.testTag("bbps-complaint-${item.id}")) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(
                                    text = item.complaintRef,
                                    style = KitTheme.type.sectionTitle,
                                    color = colors.textPrimary,
                                )
                                KitStatusPill(status = pillStatus, label = pillLabel)
                            }
                            Text(
                                text = item.dispositionLabel,
                                style = KitTheme.type.bodyMedium,
                                color = colors.textPrimary,
                            )
                            Text(
                                text = item.description,
                                style = KitTheme.type.body,
                                color = colors.textSecondary,
                            )
                            item.resolution?.takeIf { it.isNotBlank() }?.let { res ->
                                Text(
                                    text = "${strings.resolutionLabel}: $res",
                                    style = KitTheme.type.small,
                                    color = colors.textSecondary,
                                )
                            }
                            Text(
                                text = formatIstDate(item.createdAt),
                                style = KitTheme.type.caption,
                                color = colors.textSecondary,
                            )
                        }
                    }
                    if (state.complaintsNextCursor != null) {
                        item {
                            KitButton(
                                label = strings.loadMore,
                                onClick = onLoadMore,
                                loading = state.complaintsLoadingMore,
                                variant = KitButtonVariant.Outline,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .testTag("bbps-complaints-load-more"),
                            )
                        }
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun BbpsRaiseComplaintDialog(
    state: BbpsUiState,
    strings: BbpsMessageSet = rememberBbpsStrings(),
    onDismiss: () -> Unit,
    onRetryReasons: () -> Unit,
    onDispositionChange: (String) -> Unit,
    onDescriptionChange: (String) -> Unit,
    onSubmit: () -> Unit,
) {
    KitBottomSheet(
        onDismissRequest = onDismiss,
        title = strings.raiseComplaintTitle,
        dismissible = !state.complaintSubmitting,
        modifier = Modifier.testTag("bbps-raise-complaint-dialog"),
    ) {
        when {
            state.complaintReasonsLoading -> {
                KitSkeletonCard()
            }
            state.complaintReasonsError != null -> {
                KitErrorState(
                    title = strings.complaintReasonsUnavailable,
                    message = state.complaintReasonsError,
                    retryLabel = strings.retry,
                    onRetry = onRetryReasons,
                )
            }
            else -> {
                KitSearchSelect(
                    label = strings.complaintTypeLabel,
                    options = state.complaintReasons,
                    selected = state.complaintReasons.firstOrNull { it.code == state.complaintDisposition },
                    onSelect = { onDispositionChange(it.code) },
                    optionLabel = { it.label },
                    placeholder = strings.complaintTypePlaceholder,
                    searchPlaceholder = strings.searchPlaceholder,
                    error = state.complaintErrors.disposition,
                    enabled = !state.complaintSubmitting,
                    modifier = Modifier.testTag("bbps-complaint-disposition"),
                )
                KitTextField(
                    value = state.complaintDescription,
                    onValueChange = onDescriptionChange,
                    label = strings.complaintDescriptionLabel,
                    helperText = strings.complaintDescriptionHelper,
                    error = state.complaintErrors.description,
                    maxLength = 500,
                    enabled = !state.complaintSubmitting,
                    modifier = Modifier.testTag("bbps-complaint-description"),
                )
            }
        }
        state.complaintSubmitError?.let { err ->
            KitAlertBanner(
                severity = KitAlertSeverity.Error,
                message = err,
            )
        }
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm, Alignment.End),
        ) {
            KitButton(
                label = strings.cancel,
                onClick = onDismiss,
                enabled = !state.complaintSubmitting,
                variant = KitButtonVariant.Text,
                size = KitButtonSize.Sm,
            )
            KitButton(
                label = if (state.complaintSubmitting) strings.submittingComplaint else strings.submitComplaint,
                onClick = onSubmit,
                loading = state.complaintSubmitting,
                variant = KitButtonVariant.Primary,
                size = KitButtonSize.Sm,
            )
        }
    }
}

@Composable
fun BbpsReceiptScreen(
    state: BbpsUiState,
    onBack: () -> Unit,
    onRetry: () -> Unit,
    onRaiseComplaint: () -> Unit,
    onDismissRaiseComplaint: () -> Unit,
    onRetryComplaintReasons: () -> Unit,
    onComplaintDispositionChange: (String) -> Unit,
    onComplaintDescriptionChange: (String) -> Unit,
    onSubmitComplaint: () -> Unit,
) {
    val colors = KitTheme.colors
    val strings = rememberBbpsStrings()
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    Scaffold(
        containerColor = colors.background,
        topBar = {
            KitTopAppBar(
                title = strings.receiptTitle,
                onBack = onBack,
            )
        },
    ) { padding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding),
        ) {
            when {
                state.receiptLoading -> {
                    Column(
                        modifier = Modifier.padding(KitTheme.spacing.lg),
                        verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
                    ) {
                        KitSkeletonCard()
                        KitSkeletonCard()
                    }
                }
                state.receiptError != null -> {
                    KitErrorState(
                        title = strings.receiptUnavailable,
                        message = state.receiptError,
                        retryLabel = strings.retry,
                        onRetry = onRetry,
                        modifier = Modifier.padding(KitTheme.spacing.lg),
                    )
                }
                state.receiptTxn != null -> {
                    val txn = state.receiptTxn
                    val r = txn.bbpsReceipt
                    val status = when (txn.state) {
                        AppGetTransactionResponseState.SUCCESS -> ReceiptStatus.SUCCESS
                        AppGetTransactionResponseState.PENDING -> ReceiptStatus.PENDING
                        AppGetTransactionResponseState.FAILED,
                        AppGetTransactionResponseState.REVERSED,
                        -> ReceiptStatus.FAILED
                    }
                    val occurredMillis = runCatching { Instant.parse(txn.createdAt).toEpochMilli() }
                        .getOrElse { System.currentTimeMillis() }
                    val agentStrings = rememberAgentStrings()
                    val rows = buildList {
                        add(ReceiptRow("service", agentStrings.receiptServiceLabel, strings.receiptServiceValue))
                        r?.billerName?.let { add(ReceiptRow("billerName", strings.receiptBiller, it)) }
                        r?.customerName?.let { add(ReceiptRow("customerName", strings.receiptCustomer, it)) }
                        r?.billNumber?.let { add(ReceiptRow("billNumber", strings.receiptBillNumber, it)) }
                        r?.card?.let { add(ReceiptRow("card", strings.receiptCard, "${it.network.name} · ••••${it.last4}")) }
                    }
                    val receiptModel = ReceiptModel(
                        title = agentStrings.receiptNeutralTitle,
                        status = status,
                        amountPaise = txn.amount,
                        reference = r?.bbpsRef ?: txn.partnerRef ?: txn.id,
                        occurredAtMillis = occurredMillis,
                        rows = rows,
                        message = txn.message,
                    )
                    Column(modifier = Modifier.fillMaxSize()) {
                        ReceiptScreen(
                            receipt = receiptModel,
                            strings = agentStrings,
                            onShare = {
                                scope.launch {
                                    val uri = createReceiptImageUri(context, receiptModel, strings = agentStrings)
                                    shareReceipt(context, uri, chooserTitle = agentStrings.shareReceiptChooser)
                                }
                            },
                            onDone = onBack,
                            modifier = Modifier.weight(1f),
                        )
                        if (txn.state == AppGetTransactionResponseState.SUCCESS) {
                            KitStickyBottomBar {
                                KitButton(
                                    label = strings.raiseComplaint,
                                    onClick = onRaiseComplaint,
                                    variant = KitButtonVariant.Outline,
                                    size = KitButtonSize.Lg,
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .testTag("bbps-receipt-raise-complaint"),
                                )
                            }
                        }
                    }
                }
            }
        }
    }

    if (state.complaintDialogTxnId != null) {
        BbpsRaiseComplaintDialog(
            state = state,
            strings = strings,
            onDismiss = onDismissRaiseComplaint,
            onRetryReasons = onRetryComplaintReasons,
            onDispositionChange = onComplaintDispositionChange,
            onDescriptionChange = onComplaintDescriptionChange,
            onSubmit = onSubmitComplaint,
        )
    }
}
