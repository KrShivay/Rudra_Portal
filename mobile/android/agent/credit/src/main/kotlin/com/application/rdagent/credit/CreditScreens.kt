package com.application.rdagent.credit

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.provider.OpenableColumns
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.List
import androidx.compose.material.icons.filled.AddCircle
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Clear
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Info
import androidx.compose.material.icons.filled.LocationOn
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Share
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.painter.BitmapPainter
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.application.rdagent.common.WalletBalance
import com.application.rdagent.common.api.generated.AppGetCreditAccountsResponseAccountsItem
import com.application.rdagent.common.api.generated.AppGetCreditAccountsResponseAccountsItemModesItem
import com.application.rdagent.common.api.generated.AppGetCreditAccountsResponseLimits
import com.application.rdagent.common.api.generated.AppListCreditDepositBanksResponseBanksItem
import com.application.rdagent.common.api.generated.AppListCreditDepositBanksResponseBanksItemDepositDetailsChallanTemplate
import com.application.rdagent.common.api.generated.AppListCreditDepositBanksResponseBanksItemModesItem
import com.application.rdagent.common.api.generated.AppListCreditRequestsResponseItemsItem
import com.application.rdagent.common.api.generated.AppListCreditRequestsResponseItemsItemState
import com.application.rdagent.common.ui.AgentAmountField
import com.application.rdagent.common.ui.AgentOutcomeDialog
import com.application.rdagent.common.ui.MaskedBalance
import com.application.rdagent.common.ui.ReceiptModel
import com.application.rdagent.common.ui.ReceiptRow
import com.application.rdagent.common.ui.ReceiptScreen
import com.application.rdagent.common.ui.ReceiptStatus
import com.application.rdagent.common.ui.SupportDetails
import com.application.rdagent.common.ui.rememberAmountInWords
import com.application.rdagent.common.ui.createReceiptImageUri
import com.application.rdagent.common.ui.formatIstDate
import com.application.rdagent.common.ui.formatMillisToIstIsoDate
import com.application.rdagent.common.ui.formatRupees
import com.application.rdagent.common.ui.parseIsoDateToIstMillis
import com.application.rdagent.common.ui.rememberAgentStrings
import com.application.rdagent.common.ui.shareReceipt
import dev.rd.kit.ui.components.KitAlertBanner
import dev.rd.kit.ui.components.KitAlertSeverity
import dev.rd.kit.ui.components.KitButton
import dev.rd.kit.ui.components.KitButtonSize
import dev.rd.kit.ui.components.KitButtonVariant
import dev.rd.kit.ui.components.KitCard
import dev.rd.kit.ui.components.KitDatePickerField
import dev.rd.kit.ui.components.KitDivider
import dev.rd.kit.ui.components.KitEmptyState
import dev.rd.kit.ui.components.KitErrorState
import dev.rd.kit.ui.components.KitIconButton
import dev.rd.kit.ui.components.KitImagePreview
import dev.rd.kit.ui.components.KitKeyValueList
import dev.rd.kit.ui.components.KitKeyValueRow
import dev.rd.kit.ui.components.KitModalDialog
import dev.rd.kit.ui.components.KitScrollToFirstErrorEffect
import dev.rd.kit.ui.components.KitSegmentedTabs
import dev.rd.kit.ui.components.KitSelect
import dev.rd.kit.ui.components.KitSelectableTile
import dev.rd.kit.ui.components.KitSkeletonCard
import dev.rd.kit.ui.components.KitSnackbarHost
import dev.rd.kit.ui.components.KitStatus
import dev.rd.kit.ui.components.KitStatusPill
import dev.rd.kit.ui.components.kitFormField
import dev.rd.kit.ui.components.rememberKitFormFocusState
import dev.rd.kit.ui.components.KitStickyBottomBar
import dev.rd.kit.ui.components.KitTextField
import dev.rd.kit.ui.components.KitTopAppBar
import dev.rd.kit.ui.components.formatIstDateTime
import dev.rd.kit.ui.theme.KitTheme
import java.io.ByteArrayOutputStream
import java.time.Instant
import java.time.ZoneId
import kotlinx.coroutines.launch

@Composable
fun CreditHomeScreen(
    state: CreditUiState,
    wallet: WalletBalance?,
    agentCode: String?,
    onBack: () -> Unit,
    onOpenDepositBanks: () -> Unit,
    onSelectTab: (CreditTab) -> Unit,
    onRetryAccounts: () -> Unit,
    onSelectAccount: (String) -> Unit,
    onSelectMode: (AppGetCreditAccountsResponseAccountsItemModesItem) -> Unit,
    onAmountChange: (String) -> Unit,
    onDepositDateChange: (String) -> Unit,
    onUtrChange: (String) -> Unit,
    onBranchNameChange: (String) -> Unit,
    onBranchCodeChange: (String) -> Unit,
    onRemarksChange: (String) -> Unit,
    onSlipPicked: (ByteArray, String, String) -> Unit,
    onClearSlip: () -> Unit,
    onCancelEdit: () -> Unit,
    onContinueToConfirm: () -> Unit,
    onResumePending: () -> Unit,
    onDismissPendingBanner: () -> Unit,
    onRetryRequests: () -> Unit,
    onFilterRequests: (AppListCreditRequestsResponseItemsItemState?) -> Unit,
    onOpenDetail: (String) -> Unit,
    onEditRequest: (String) -> Unit,
    onPromptCancelRequest: (String?) -> Unit,
    onCancelRemarksChange: (String) -> Unit,
    onConfirmCancelRequest: () -> Unit,
    onDismissOutcome: () -> Unit,
    onLoadMoreRequests: () -> Unit = {},
) {
    val strings = rememberCreditStrings()
    val lang = LocalConfiguration.current.locales[0]?.language ?: "en"
    val context = LocalContext.current
    val snackbarHostState = remember { SnackbarHostState() }
    val scope = rememberCoroutineScope()

    val cameraLauncher = rememberLauncherForActivityResult(ActivityResultContracts.TakePicturePreview()) { bitmap ->
        if (bitmap != null) {
            val out = ByteArrayOutputStream()
            bitmap.compress(Bitmap.CompressFormat.JPEG, 85, out)
            onSlipPicked(out.toByteArray(), "image/jpeg", "camera-slip.jpg")
        }
    }
    val galleryLauncher = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri ->
        if (uri != null) {
            readUriSlip(context, uri)?.let { (bytes, type, name) ->
                onSlipPicked(bytes, type, name)
            }
        }
    }
    val fileLauncher = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) {
            readUriSlip(context, uri)?.let { (bytes, type, name) ->
                onSlipPicked(bytes, type, name)
            }
        }
    }

    Scaffold(
        topBar = {
            KitTopAppBar(
                title = strings.screenTitle,
                onBack = onBack,
                actions = {
                    KitButton(
                        label = strings.whereToDeposit,
                        variant = KitButtonVariant.Text,
                        size = KitButtonSize.Sm,
                        onClick = onOpenDepositBanks,
                        modifier = Modifier.testTag("credit-deposit-banks-button"),
                    )
                },
            )
        },
        snackbarHost = { KitSnackbarHost(snackbarHostState) },
        bottomBar = {
            if (state.tab == CreditTab.NEW_REQUEST && (state.accounts.isNotEmpty() || state.isEditing)) {
                KitStickyBottomBar {
                    KitButton(
                        label = if (state.isEditing) strings.updateRequestButton else strings.reviewAndSubmit,
                        onClick = onContinueToConfirm,
                        enabled = !state.submitting,
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("credit-continue"),
                    )
                }
            }
        },
    ) { padding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding),
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = KitTheme.spacing.lg, vertical = KitTheme.spacing.sm),
                verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
            ) {
                wallet?.let {
                    MaskedBalance(
                        amountPaise = it.availablePaise,
                        onRefresh = {},
                        label = strings.availableBalanceLabel,
                        textStyle = KitTheme.type.small,
                    )
                }
                KitSegmentedTabs(
                    tabs = listOf(CreditTab.NEW_REQUEST, CreditTab.TODAY),
                    selected = state.tab,
                    onSelect = onSelectTab,
                    tabLabel = { tab ->
                        when (tab) {
                            CreditTab.NEW_REQUEST -> strings.tabNewRequest
                            CreditTab.TODAY -> strings.tabToday
                        }
                    },
                    tabTestTag = { tab -> "credit-tab-${tab.name.lowercase().replace('_', '-')}" },
                )
            }

            if (state.tab == CreditTab.NEW_REQUEST) {
                CreditNewRequestContent(
                    state = state,
                    onRetryAccounts = onRetryAccounts,
                    onSelectAccount = onSelectAccount,
                    onSelectMode = onSelectMode,
                    onAmountChange = onAmountChange,
                    onDepositDateChange = onDepositDateChange,
                    onUtrChange = onUtrChange,
                    onBranchNameChange = onBranchNameChange,
                    onBranchCodeChange = onBranchCodeChange,
                    onRemarksChange = onRemarksChange,
                    onPickCamera = { cameraLauncher.launch(null) },
                    onPickGallery = { galleryLauncher.launch("image/*") },
                    onPickFile = {
                        fileLauncher.launch(arrayOf("image/png", "image/jpeg", "application/pdf"))
                    },
                    onClearSlip = onClearSlip,
                    onCancelEdit = onCancelEdit,
                    onResumePending = onResumePending,
                    onDismissPendingBanner = onDismissPendingBanner,
                    onCopy = { label, value ->
                        copyToClipboard(context, label, value)
                        scope.launch { snackbarHostState.showSnackbar(strings.copiedMessage(label)) }
                    },
                )
            } else {
                CreditTodayContent(
                    state = state,
                    onRetryRequests = onRetryRequests,
                    onLoadMoreRequests = onLoadMoreRequests,
                    onFilterRequests = onFilterRequests,
                    onOpenDetail = onOpenDetail,
                    onEditClick = onEditRequest,
                    onCancelClick = { id -> onPromptCancelRequest(id) },
                )
            }
        }
    }

    if (state.cancelConfirmId != null) {
        CancelCreditRequestDialog(
            remarks = state.cancelRemarksInput,
            remarksError = state.cancelRemarksError,
            onRemarksChange = onCancelRemarksChange,
            onConfirm = onConfirmCancelRequest,
            onDismiss = { onPromptCancelRequest(null) },
        )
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
        )
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun CreditNewRequestContent(
    state: CreditUiState,
    onRetryAccounts: () -> Unit,
    onSelectAccount: (String) -> Unit,
    onSelectMode: (AppGetCreditAccountsResponseAccountsItemModesItem) -> Unit,
    onAmountChange: (String) -> Unit,
    onDepositDateChange: (String) -> Unit,
    onUtrChange: (String) -> Unit,
    onBranchNameChange: (String) -> Unit,
    onBranchCodeChange: (String) -> Unit,
    onRemarksChange: (String) -> Unit,
    onPickCamera: () -> Unit,
    onPickGallery: () -> Unit,
    onPickFile: () -> Unit,
    onClearSlip: () -> Unit,
    onCancelEdit: () -> Unit,
    onResumePending: () -> Unit,
    onDismissPendingBanner: () -> Unit,
    onCopy: (String, String) -> Unit,
) {
    val listState = rememberLazyListState()
    val creditStrings = rememberCreditStrings()
    val strings = creditStrings
    val visibleAccounts = state.whitelistedAccounts
    val formFocus = rememberKitFormFocusState(
        "accountId",
        "mode",
        "amount",
        "depositDate",
        "utr",
        "branchName",
        "branchCode",
        "slip",
        "remarks",
    )
    val errorMap = remember(state.fieldErrors) {
        mapOf(
            "accountId" to state.fieldErrors.accountId,
            "mode" to state.fieldErrors.mode,
            "amount" to state.fieldErrors.amount,
            "depositDate" to state.fieldErrors.depositDate,
            "utr" to state.fieldErrors.utr,
            "branchName" to state.fieldErrors.branchName,
            "branchCode" to state.fieldErrors.branchCode,
            "slip" to state.fieldErrors.slip,
            "remarks" to state.fieldErrors.remarks,
        )
    }
    val prefixItems = (if (state.isEditing) 1 else 0) + (if (state.availablePendingRecord != null) 1 else 0)
    val accountsCount = if (state.isEditing) 1 else visibleAccounts.size
    KitScrollToFirstErrorEffect(
        errors = errorMap,
        formState = formFocus,
        lazyListState = listState,
        lazyItemIndex = { field ->
            when (field) {
                "accountId" -> prefixItems
                "mode" -> prefixItems + 1 + accountsCount
                else -> prefixItems + 1 + accountsCount + 2
            }
        },
    )

    LazyColumn(
        state = listState,
        modifier = Modifier
            .fillMaxSize()
            .testTag("credit-home-list"),
        contentPadding = PaddingValues(KitTheme.spacing.lg),
        verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
    ) {
        if (state.isEditing) {
            item {
                KitAlertBanner(
                    severity = KitAlertSeverity.Info,
                    title = strings.editingBannerTitle,
                    message = strings.editingBannerDesc,
                    actionLabel = strings.cancelEditButton,
                    onAction = onCancelEdit,
                )
            }
        }
        if (state.availablePendingRecord != null) {
            item {
                KitAlertBanner(
                    severity = KitAlertSeverity.Warning,
                    title = strings.unfinishedTitle,
                    message = strings.unfinishedMessage2,
                    actionLabel = strings.resumeButton,
                    onAction = onResumePending,
                )
            }
        }

        when {
            (state.loadingAccounts || (!state.depositBanksLoaded && state.loadingDepositBanks)) && !state.isEditing -> {
                item { KitSkeletonCard() }
                item { KitSkeletonCard() }
            }
            (state.accountsError ?: state.depositBanksError) != null && !state.isEditing && visibleAccounts.isEmpty() -> {
                item {
                    KitErrorState(
                        title = strings.accountsUnavailableTitle,
                        message = state.accountsError ?: state.depositBanksError.orEmpty(),
                        retryLabel = strings.retryButton,
                        onRetry = onRetryAccounts,
                    )
                }
            }
            visibleAccounts.isEmpty() && !state.isEditing -> {
                item {
                    KitEmptyState(
                        title = strings.noAccountsTitle,
                        description = strings.noAccountsDesc,
                        actionLabel = strings.refreshButton,
                        onAction = onRetryAccounts,
                    )
                }
            }
            else -> {
                item {
                    Text(
                        text = strings.stepCompanyAccountHeading,
                        style = KitTheme.type.sectionTitle,
                        color = KitTheme.colors.textPrimary,
                    )
                }
                if (state.isEditing) {
                    val lockedAcc = state.selectedAccount
                    if (lockedAcc != null) {
                        item {
                            KitCard(modifier = Modifier.fillMaxWidth()) {
                                Text(
                                    text = "${lockedAcc.bankName} (•••• ${lockedAcc.accountLast4})",
                                    style = KitTheme.type.bodyMedium,
                                    color = KitTheme.colors.textPrimary,
                                )
                                if (lockedAcc.ifsc.isNotBlank()) {
                                    Text(
                                        text = "IFSC ${lockedAcc.ifsc}",
                                        style = KitTheme.type.caption,
                                        color = KitTheme.colors.textSecondary,
                                    )
                                }
                            }
                        }
                    }
                } else {
                    items(visibleAccounts, key = { it.id }) { account ->
                        AccountSelectionCard(
                            account = account,
                            selected = account.id == state.selectedAccountId,
                            onSelect = { onSelectAccount(account.id) },
                            onCopy = onCopy,
                        )
                    }
                }
                state.fieldErrors.accountId?.let { err ->
                    item {
                        Text(
                            text = err,
                            style = KitTheme.type.caption,
                            color = KitTheme.colors.error,
                        )
                    }
                }

                val selectedAccount = state.selectedAccount
                if (selectedAccount != null) {
                    item {
                        Text(
                            text = creditStrings.paymentModeSection,
                            style = KitTheme.type.sectionTitle,
                            color = KitTheme.colors.textPrimary,
                        )
                    }
                    item {
                        if (state.isEditing) {
                            state.selectedMode?.let { lockedMode ->
                                FilterChip(
                                    selected = true,
                                    onClick = {},
                                    enabled = false,
                                    label = { Text(CreditValidation.modeLabel(lockedMode.apiValue)) },
                                )
                            }
                        } else if (selectedAccount.modes.size > 3) {
                            KitSelect(
                                label = creditStrings.paymentModeLabel,
                                options = selectedAccount.modes,
                                selected = state.selectedMode,
                                onSelect = onSelectMode,
                                optionLabel = { CreditValidation.modeLabel(it.apiValue) },
                                placeholder = creditStrings.paymentModePlaceholder,
                                error = state.fieldErrors.mode,
                                modifier = Modifier.testTag("credit-mode-select"),
                            )
                        } else {
                            val colors = KitTheme.colors
                            FlowRow(
                                horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
                                verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.xs),
                            ) {
                                selectedAccount.modes.forEach { mode ->
                                    val isSelected = state.selectedMode == mode
                                    FilterChip(
                                        selected = isSelected,
                                        onClick = { onSelectMode(mode) },
                                        label = { Text(CreditValidation.modeLabel(mode.apiValue)) },
                                        colors = FilterChipDefaults.filterChipColors(
                                            containerColor = colors.surface,
                                            labelColor = colors.textPrimary,
                                            selectedContainerColor = colors.primarySubtle,
                                            selectedLabelColor = colors.primary,
                                        ),
                                        border = FilterChipDefaults.filterChipBorder(
                                            enabled = true,
                                            selected = isSelected,
                                            borderColor = colors.border,
                                            selectedBorderColor = colors.primary,
                                            borderWidth = 1.dp,
                                            selectedBorderWidth = 1.dp,
                                        ),
                                        modifier = Modifier.testTag("credit-mode-${mode.apiValue}"),
                                    )
                                }
                            }
                        }
                        if (selectedAccount.modes.size <= 3 || state.isEditing) {
                            state.fieldErrors.mode?.let { err ->
                                Text(
                                    text = err,
                                    style = KitTheme.type.caption,
                                    color = KitTheme.colors.error,
                                )
                            }
                        }
                    }

                    item {
                        Text(
                            text = creditStrings.depositDetailsSection,
                            style = KitTheme.type.sectionTitle,
                            color = KitTheme.colors.textPrimary,
                        )
                    }
                    item {
                        DepositFieldsCard(
                            state = state,
                            limits = state.limits,
                            formFocus = formFocus,
                            onAmountChange = onAmountChange,
                            onDepositDateChange = onDepositDateChange,
                            onUtrChange = onUtrChange,
                            onBranchNameChange = onBranchNameChange,
                            onBranchCodeChange = onBranchCodeChange,
                            onRemarksChange = onRemarksChange,
                            onPickCamera = onPickCamera,
                            onPickGallery = onPickGallery,
                            onPickFile = onPickFile,
                            onClearSlip = onClearSlip,
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun AccountSelectionCard(
    account: AppGetCreditAccountsResponseAccountsItem,
    selected: Boolean,
    onSelect: () -> Unit,
    onCopy: (String, String) -> Unit,
) {
    val strings = rememberCreditStrings()
    val lang = LocalConfiguration.current.locales[0]?.language ?: "en"
    Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.xxs)) {
        KitSelectableTile(
            selected = selected,
            onClick = onSelect,
            title = account.bankName,
            subtitle = "${strings.accountEndingPrefix} ${account.accountLast4} · IFSC ${account.ifsc}",
            modifier = Modifier
                .fillMaxWidth()
                .testTag("credit-account-${account.id}"),
        )
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.End,
        ) {
            KitButton(
                label = strings.copyIfsc,
                variant = KitButtonVariant.Text,
                size = KitButtonSize.Sm,
                onClick = { onCopy("IFSC", account.ifsc) },
            )
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun DepositFieldsCard(
    state: CreditUiState,
    limits: AppGetCreditAccountsResponseLimits?,
    formFocus: dev.rd.kit.ui.components.KitFormFocusState,
    onAmountChange: (String) -> Unit,
    onDepositDateChange: (String) -> Unit,
    onUtrChange: (String) -> Unit,
    onBranchNameChange: (String) -> Unit,
    onBranchCodeChange: (String) -> Unit,
    onRemarksChange: (String) -> Unit,
    onPickCamera: () -> Unit,
    onPickGallery: () -> Unit,
    onPickFile: () -> Unit,
    onClearSlip: () -> Unit,
) {
    val creditStrings = rememberCreditStrings()
    val strings = creditStrings
    val limitHint = limits?.let { strings.amountRange(formatRupees(it.minAmount), formatRupees(it.maxAmount)) }
    val dateWindowDays = limits?.depositDateWindowDays ?: 30L
    val initialMillis = remember(state.depositDate) {
        parseIsoDateToIstMillis(state.depositDate)
    }

    KitCard(modifier = Modifier.fillMaxWidth()) {
        AgentAmountField(
            value = state.amountInput,
            onValueChange = onAmountChange,
            label = creditStrings.amountLabel,
            placeholder = creditStrings.amountPlaceholder,
            helperText = if (state.isEditing) creditStrings.lockedWhileEditing else limitHint,
            error = state.fieldErrors.amount,
            enabled = !state.isEditing,
            readOnly = state.isEditing,
            modifier = Modifier.kitFormField(formFocus, "amount").testTag("credit-amount-field"),
        )

        KitDatePickerField(
            label = creditStrings.depositDateLabel,
            valueText = formatIstDate(state.depositDate),
            placeholder = creditStrings.depositDatePlaceholder,
            error = state.fieldErrors.depositDate,
            initialSelectedMillis = initialMillis,
            onDateSelected = { millis ->
                onDepositDateChange(formatMillisToIstIsoDate(millis))
            },
            confirmLabel = creditStrings.done,
            dismissLabel = creditStrings.cancel,
            modifier = Modifier.kitFormField(formFocus, "depositDate", focusable = false).testTag("credit-date-field"),
        )
        Text(
            text = creditStrings.dateWindowHint(dateWindowDays),
            style = KitTheme.type.caption,
            color = KitTheme.colors.textSecondary,
        )

        if (state.selectedMode != null && state.selectedMode != AppGetCreditAccountsResponseAccountsItemModesItem.CASH) {
            KitTextField(
                value = state.utr,
                onValueChange = onUtrChange,
                label = strings.utrLabel,
                placeholder = strings.utrPlaceholder,
                helperText = strings.utrHelper,
                error = state.fieldErrors.utr,
                keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Characters),
                modifier = Modifier.kitFormField(formFocus, "utr").testTag("credit-utr-field"),
            )
        }

        KitTextField(
            value = state.branchName,
            onValueChange = onBranchNameChange,
            label = strings.branchNameLabel,
            placeholder = strings.branchNamePlaceholder,
            error = state.fieldErrors.branchName,
            maxLength = 55,
            modifier = Modifier.kitFormField(formFocus, "branchName").testTag("credit-branch-name-field"),
        )

        KitTextField(
            value = state.branchCode,
            onValueChange = onBranchCodeChange,
            label = strings.branchCodeLabel,
            placeholder = strings.branchCodePlaceholder,
            error = state.fieldErrors.branchCode,
            maxLength = 15,
            modifier = Modifier.kitFormField(formFocus, "branchCode").testTag("credit-branch-code-field"),
        )

        KitDivider()

        Text(
            text = strings.slipSectionTitle,
            style = KitTheme.type.bodyMedium,
            color = KitTheme.colors.textPrimary,
        )
        Text(
            text = if (state.isEditing && state.existingSlipId != null && state.slip == null) {
                strings.slipExistingKept
            } else {
                strings.slipHint
            },
            style = KitTheme.type.caption,
            color = KitTheme.colors.textSecondary,
        )
        FlowRow(
            horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
            verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.xs),
        ) {
            KitButton(
                label = strings.camera,
                variant = KitButtonVariant.Secondary,
                size = KitButtonSize.Sm,
                onClick = onPickCamera,
            )
            KitButton(
                label = strings.gallery,
                variant = KitButtonVariant.Secondary,
                size = KitButtonSize.Sm,
                onClick = onPickGallery,
            )
            KitButton(
                label = strings.pdfFile,
                variant = KitButtonVariant.Secondary,
                size = KitButtonSize.Sm,
                onClick = onPickFile,
            )
            if (state.slip != null || state.fieldErrors.slip != null) {
                KitButton(
                    label = strings.remove,
                    variant = KitButtonVariant.Text,
                    size = KitButtonSize.Sm,
                    onClick = onClearSlip,
                )
            }
        }
        state.fieldErrors.slip?.let { err ->
            Text(
                text = err,
                style = KitTheme.type.caption,
                color = KitTheme.colors.error,
                modifier = Modifier.testTag("credit-slip-error"),
            )
        }
        state.slip?.let { slip ->
            SlipPreviewBox(slip = slip)
        }

        KitTextField(
            value = state.remarks,
            onValueChange = onRemarksChange,
            label = strings.remarksLabel,
            placeholder = strings.remarksPlaceholder,
            error = state.fieldErrors.remarks,
            maxLength = 140,
            modifier = Modifier.testTag("credit-remarks-field"),
        )
    }
}

@Composable
private fun SlipPreviewBox(slip: CreditSlipDraft) {
    val strings = rememberCreditStrings()
    val bitmap = remember(slip) {
        if (slip.contentType == "application/pdf") {
            null
        } else {
            runCatching {
                BitmapFactory.decodeByteArray(slip.bytes, 0, slip.bytes.size)?.asImageBitmap()
            }.getOrNull()
        }
    }
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .testTag("credit-slip-preview"),
        verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.xs),
    ) {
        Text(
            text = "${slip.fileName} (${slip.bytes.size / 1024} KB)",
            style = KitTheme.type.small,
            color = KitTheme.colors.textPrimary,
        )
        if (bitmap != null) {
            KitImagePreview(
                painter = BitmapPainter(bitmap),
                contentDescription = slip.fileName,
                modifier = Modifier
                    .fillMaxWidth()
                    .height(160.dp),
            )
        } else {
            KitCard(modifier = Modifier.fillMaxWidth()) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
                ) {
                    Icon(
                        imageVector = Icons.Filled.Info,
                        contentDescription = null,
                        tint = KitTheme.colors.primary,
                    )
                    Text(
                        text = if (slip.contentType == "application/pdf") strings.pdfSlipAttached else strings.slipAttachedNote,
                        style = KitTheme.type.bodyMedium,
                        color = KitTheme.colors.textPrimary,
                    )
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun CreditTodayContent(
    state: CreditUiState,
    onRetryRequests: () -> Unit,
    onFilterRequests: (AppListCreditRequestsResponseItemsItemState?) -> Unit,
    onOpenDetail: (String) -> Unit,
    onEditClick: (String) -> Unit,
    onCancelClick: (String) -> Unit,
    onLoadMoreRequests: () -> Unit,
) {
    val strings = rememberCreditStrings()
    val lang = LocalConfiguration.current.locales[0]?.language ?: "en"
    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .testTag("credit-today-list"),
        contentPadding = PaddingValues(KitTheme.spacing.lg),
        verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
    ) {
        item {
            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.xs),
                verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.xs),
            ) {
                val filters: List<Pair<AppListCreditRequestsResponseItemsItemState?, String>> = listOf(
                    null to strings.filterAll,
                    AppListCreditRequestsResponseItemsItemState.PENDING to strings.pendingLabel,
                    AppListCreditRequestsResponseItemsItemState.SUCCESS to strings.statusApproved,
                    AppListCreditRequestsResponseItemsItemState.FAILED to strings.statusFailed,
                )
                filters.forEach { (filterState, label) ->
                    FilterChip(
                        selected = state.requestStateFilter == filterState,
                        onClick = { onFilterRequests(filterState) },
                        label = { Text(label) },
                    )
                }
            }
        }

        when {
            state.loadingRequests && state.requests.isEmpty() -> {
                item { KitSkeletonCard() }
                item { KitSkeletonCard() }
            }
            state.requestsError != null -> {
                item {
                    KitErrorState(
                        title = strings.couldNotLoadRequests,
                        message = state.requestsError,
                        retryLabel = strings.retryButton,
                        onRetry = onRetryRequests,
                    )
                }
            }
            state.requests.isEmpty() -> {
                item {
                    KitEmptyState(
                        title = strings.noRequestsTitle,
                        description = strings.noRequestsDesc,
                        actionLabel = strings.refreshButton,
                        onAction = onRetryRequests,
                    )
                }
            }
            else -> {
                items(state.requests, key = { it.id }) { item ->
                    CreditRequestRowCard(
                        item = item,
                        cancelling = state.cancellingId == item.id,
                        loadingEdit = state.loadingEdit,
                        onOpenDetail = { onOpenDetail(item.id) },
                        onEdit = { onEditClick(item.id) },
                        onCancel = { onCancelClick(item.id) },
                    )
                }
                if (state.nextCursor != null) {
                    item {
                        KitButton(
                            label = strings.loadMoreButton,
                            onClick = onLoadMoreRequests,
                            loading = state.loadingRequests,
                            variant = KitButtonVariant.Outline,
                            modifier = Modifier.fillMaxWidth().testTag("credit-today-more"),
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun CreditRequestRowCard(
    item: AppListCreditRequestsResponseItemsItem,
    cancelling: Boolean,
    loadingEdit: Boolean,
    onOpenDetail: () -> Unit,
    onEdit: () -> Unit,
    onCancel: () -> Unit,
) {
    val strings = rememberCreditStrings()
    val lang = LocalConfiguration.current.locales[0]?.language ?: "en"
    val stateStr = item.state.name.lowercase()
    val reasonCode = item.reason?.code?.name
    val pillStatus = when (item.state) {
        AppListCreditRequestsResponseItemsItemState.SUCCESS -> KitStatus.Success
        AppListCreditRequestsResponseItemsItemState.PENDING -> KitStatus.Pending
        AppListCreditRequestsResponseItemsItemState.FAILED -> KitStatus.Failed
    }
    KitCard(
        modifier = Modifier
            .fillMaxWidth()
            .testTag("credit-request-row-${item.id}"),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = formatRupees(item.amount),
                style = KitTheme.type.sectionTitle,
                color = KitTheme.colors.textPrimary,
            )
            KitStatusPill(
                status = pillStatus,
                label = CreditValidation.statusLabel(stateStr, reasonCode),
            )
        }
        Text(
            text = "${item.account.bankName} (•••• ${item.account.accountLast4}) · ${CreditValidation.modeLabel(item.mode.name)}",
            style = KitTheme.type.body,
            color = KitTheme.colors.textPrimary,
        )
        Text(
            text = buildString {
                append(strings.depositOn(item.depositDate))
                if (!item.utrLast4.isNullOrBlank()) {
                    append(" · UTR •••• ${item.utrLast4}")
                }
            },
            style = KitTheme.type.caption,
            color = KitTheme.colors.textSecondary,
        )
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
        ) {
            KitButton(
                label = strings.detailsButton,
                variant = KitButtonVariant.Secondary,
                size = KitButtonSize.Sm,
                onClick = onOpenDetail,
            )
            if (item.state == AppListCreditRequestsResponseItemsItemState.PENDING) {
                KitButton(
                    label = strings.editButton,
                    variant = KitButtonVariant.Secondary,
                    size = KitButtonSize.Sm,
                    enabled = !loadingEdit && !cancelling,
                    onClick = onEdit,
                    modifier = Modifier.testTag("credit-edit-${item.id}"),
                )
                KitButton(
                    label = if (cancelling) strings.cancellingLabel else strings.rowCancelButton,
                    variant = KitButtonVariant.Text,
                    size = KitButtonSize.Sm,
                    enabled = !cancelling,
                    onClick = onCancel,
                )
            }
        }
    }
}

@Composable
fun CreditConfirmScreen(
    state: CreditUiState,
    agentCode: String?,
    onBack: () -> Unit,
    onSubmit: () -> Unit,
    onDismissOutcome: () -> Unit,
) {
    val strings = rememberCreditStrings()
    val lang = LocalConfiguration.current.locales[0]?.language ?: "en"
    val prepared = state.prepared
    Scaffold(
        topBar = {
            KitTopAppBar(
                title = if (prepared?.isEditing == true) strings.confirmEditTitle else strings.confirmCreateTitle,
                onBack = onBack,
            )
        },
        bottomBar = {
            if (prepared != null) {
                KitStickyBottomBar {
                    KitButton(
                        label = if (prepared.isEditing) strings.submitUpdateButton else strings.submitCreateButton,
                        loading = state.submitting,
                        busyLabel = strings.submittingLabel,
                        onClick = onSubmit,
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("credit-submit"),
                    )
                }
            }
        },
    ) { padding ->
        if (prepared == null) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(padding)
                    .padding(KitTheme.spacing.lg),
            ) {
                KitEmptyState(
                    title = strings.noDepositDetailsTitle,
                    description = strings.noDepositDetailsDesc,
                    actionLabel = strings.backButton,
                    onAction = onBack,
                )
            }
        } else {
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(padding)
                    .verticalScroll(rememberScrollState())
                    .padding(KitTheme.spacing.lg),
                verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
            ) {
                KitCard(modifier = Modifier.fillMaxWidth()) {
                    Text(
                        text = formatRupees(prepared.amountPaise),
                        style = KitTheme.type.numeric,
                        color = KitTheme.colors.textPrimary,
                    )
                    val words = rememberAmountInWords(prepared.amountPaise)
                    if (words.isNotEmpty()) {
                        Text(
                            text = words,
                            style = KitTheme.type.caption,
                            color = KitTheme.colors.textSecondary,
                        )
                    }
                    KitDivider()
                    KitKeyValueList(
                        rows = buildList {
                            add(KitKeyValueRow(strings.companyAccountLabel, "${prepared.account.bankName} (•••• ${prepared.account.accountLast4})"))
                            add(KitKeyValueRow("IFSC", prepared.account.ifsc))
                            add(KitKeyValueRow(strings.confirmPaymentModeLabel, CreditValidation.modeLabel(prepared.mode.apiValue)))
                            add(KitKeyValueRow(strings.depositDateIstLabel, prepared.depositDate))
                            if (prepared.utr.isNotBlank()) {
                                add(KitKeyValueRow(strings.utrReferenceLabel, prepared.utr))
                            }
                            add(KitKeyValueRow(strings.branchNameRowLabel, prepared.branchName))
                            add(KitKeyValueRow(strings.branchCodeRowLabel, prepared.branchCode))
                            val slipLabel = state.slip?.fileName
                                ?: if (prepared.existingSlipId != null) strings.existingSlipAttached else strings.notAttached
                            add(KitKeyValueRow(strings.depositSlipLabel, slipLabel))
                            add(KitKeyValueRow(strings.remarksRowLabel, prepared.remarks))
                        },
                    )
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
        )
    }
}

@Composable
fun CreditPendingScreen(
    state: CreditUiState,
    agentCode: String?,
    onBack: () -> Unit,
    onCheckStatus: () -> Unit,
    onDone: () -> Unit,
    onDismissOutcome: () -> Unit,
) {
    val strings = rememberCreditStrings()
    val lang = LocalConfiguration.current.locales[0]?.language ?: "en"
    val pending = state.pending
    Scaffold(
        topBar = { KitTopAppBar(title = strings.requestSubmittedTitle, onBack = onBack) },
    ) { padding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .padding(KitTheme.spacing.lg),
            verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
        ) {
            KitCard(modifier = Modifier.fillMaxWidth()) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = strings.topUpRequestTitle,
                        style = KitTheme.type.sectionTitle,
                        color = KitTheme.colors.textPrimary,
                    )
                    KitStatusPill(status = KitStatus.Pending, label = strings.pendingLabel)
                }
                Text(
                    text = pending?.message ?: strings.walletAfterApproval,
                    style = KitTheme.type.body,
                    color = KitTheme.colors.textPrimary,
                )
                pending?.creditRequestId?.let { id ->
                    KitKeyValueList(rows = listOf(KitKeyValueRow(strings.requestIdLabel, id)))
                }
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
                ) {
                    KitButton(
                        label = strings.checkStatus,
                        loading = pending?.checking == true,
                        busyLabel = strings.checkingLabel,
                        onClick = onCheckStatus,
                        modifier = Modifier
                            .weight(1f)
                            .testTag("credit-check-status"),
                    )
                    KitButton(
                        label = strings.done,
                        variant = KitButtonVariant.Secondary,
                        onClick = onDone,
                        modifier = Modifier.weight(1f),
                    )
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
        )
    }
}

@Composable
fun CreditReceiptScreen(
    receiptData: CreditReceiptData?,
    onBack: () -> Unit,
    onDone: () -> Unit,
    onRaiseComplaint: ((String) -> Unit)? = null,
) {
    val strings = rememberCreditStrings()
    val lang = LocalConfiguration.current.locales[0]?.language ?: "en"
    val context = LocalContext.current
    Scaffold(
        topBar = { KitTopAppBar(title = strings.depositReceiptTitle, onBack = onBack) },
    ) { padding ->
        if (receiptData == null) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(padding)
                    .padding(KitTheme.spacing.lg),
            ) {
                KitEmptyState(title = strings.noReceiptAvailable, actionLabel = strings.backButton, onAction = onBack)
            }
        } else {
            val occurredMillis = remember(receiptData.timestampIso) {
                runCatching { Instant.parse(receiptData.timestampIso).toEpochMilli() }
                    .getOrElse { System.currentTimeMillis() }
            }
            val agentStrings = rememberAgentStrings()
            val model = ReceiptModel(
                title = agentStrings.receiptNeutralTitle,
                status = CreditValidation.toReceiptStatus(receiptData.state),
                amountPaise = receiptData.amountPaise,
                rows = buildList {
                    add(ReceiptRow("service", agentStrings.receiptServiceLabel, strings.receiptServiceValue))
                    add(ReceiptRow("account", strings.receiptCompanyAccount, "${receiptData.bankName} (•••• ${receiptData.accountLast4})"))
                    add(ReceiptRow("mode", strings.receiptPaymentMode, CreditValidation.modeLabel(receiptData.mode, lang)))
                    add(ReceiptRow("depositDate", strings.receiptDepositDate, receiptData.depositDate))
                    if (!receiptData.utrLast4.isNullOrBlank()) {
                        add(ReceiptRow("utr", strings.receiptUtrRef, "•••• ${receiptData.utrLast4}"))
                    }
                    if (!receiptData.branch.isNullOrBlank()) {
                        add(ReceiptRow("branch", strings.receiptBranch, receiptData.branch))
                    }
                    add(ReceiptRow("slip", strings.receiptDepositSlip, if (receiptData.hasSlip) strings.slipAttached else strings.slipNotAttached))
                },
                reference = receiptData.id,
                occurredAtMillis = occurredMillis,
                message = receiptData.message
                    ?: CreditValidation.reasonMessage(receiptData.reasonCode, LocalConfiguration.current.locales[0]?.language ?: "en"),
            )
            ReceiptScreen(
                receipt = model,
                strings = agentStrings,
                statusLabel = CreditValidation.statusLabel(receiptData.state, receiptData.reasonCode, lang),
                onShare = {
                    shareReceipt(
                        context,
                        createReceiptImageUri(context, model, strings = agentStrings),
                        chooserTitle = agentStrings.shareReceiptChooser,
                    )
                },
                onDone = onDone,
                onRaiseComplaint = onRaiseComplaint?.let { cb -> { cb(receiptData.id) } },
                modifier = Modifier.padding(padding),
            )
        }
    }
}

@Composable
fun CreditDetailScreen(
    state: CreditUiState,
    agentCode: String?,
    onBack: () -> Unit,
    onRetry: () -> Unit,
    onEdit: (String) -> Unit,
    onPromptCancel: (String?) -> Unit,
    onCancelRemarksChange: (String) -> Unit,
    onConfirmCancel: () -> Unit,
    onDismissOutcome: () -> Unit,
) {
    val strings = rememberCreditStrings()
    val lang = LocalConfiguration.current.locales[0]?.language ?: "en"
    Scaffold(
        topBar = { KitTopAppBar(title = strings.requestDetailsTitle, onBack = onBack) },
    ) { padding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .verticalScroll(rememberScrollState())
                .padding(KitTheme.spacing.lg),
            verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
        ) {
            when {
                state.loadingDetail -> {
                    KitSkeletonCard()
                }
                state.detailError != null -> {
                    KitErrorState(
                        title = strings.couldNotLoadRequest,
                        message = state.detailError,
                        retryLabel = strings.retryButton,
                        onRetry = onRetry,
                    )
                }
                state.detail != null -> {
                    val detail = state.detail
                    val stateStr = detail.state.name.lowercase()
                    val reasonCode = detail.reason?.code?.name
                    val pillStatus = when (detail.state) {
                        com.application.rdagent.common.api.generated.AppGetCreditRequestResponseState.SUCCESS -> KitStatus.Success
                        com.application.rdagent.common.api.generated.AppGetCreditRequestResponseState.PENDING -> KitStatus.Pending
                        com.application.rdagent.common.api.generated.AppGetCreditRequestResponseState.FAILED -> KitStatus.Failed
                    }
                    KitCard(modifier = Modifier.fillMaxWidth()) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                text = formatRupees(detail.amount),
                                style = KitTheme.type.numeric,
                                color = KitTheme.colors.textPrimary,
                            )
                            KitStatusPill(
                                status = pillStatus,
                                label = CreditValidation.statusLabel(stateStr, reasonCode),
                            )
                        }
                        KitDivider()
                        KitKeyValueList(
                            rows = buildList {
                                add(KitKeyValueRow(strings.requestIdLabel, detail.id))
                                add(KitKeyValueRow(strings.companyAccountLabel, "${detail.account.bankName} (•••• ${detail.account.accountLast4})"))
                                add(KitKeyValueRow(strings.confirmPaymentModeLabel, CreditValidation.modeLabel(detail.mode.name)))
                                add(KitKeyValueRow(strings.depositDateRowLabel, detail.depositDate))
                                add(KitKeyValueRow(strings.utrReferenceLabel, detail.utrLast4?.let { "•••• $it" } ?: strings.notProvided))
                                (detail.branchName ?: detail.branch)?.let { add(KitKeyValueRow(strings.branchNameRowLabel, it)) }
                                detail.branchCode?.let { add(KitKeyValueRow(strings.branchCodeRowLabel, it)) }
                                detail.remarks?.let { add(KitKeyValueRow(strings.remarksRowLabel, it)) }
                                add(KitKeyValueRow(strings.depositSlipLabel, if (detail.hasSlip) strings.attached else strings.notAttached))
                                val updatedMillis = runCatching { Instant.parse(detail.updatedAt).toEpochMilli() }.getOrNull()
                                if (updatedMillis != null) {
                                    add(KitKeyValueRow(strings.lastUpdateLabel, formatIstDateTime(updatedMillis)))
                                }
                            },
                        )
                        val msg = detail.message ?: CreditValidation.reasonMessage(reasonCode, LocalConfiguration.current.locales[0]?.language ?: "en")
                        if (!msg.isNullOrBlank()) {
                            KitDivider()
                            Text(
                                text = msg,
                                style = KitTheme.type.body,
                                color = KitTheme.colors.textPrimary,
                            )
                        }
                        if (detail.state == com.application.rdagent.common.api.generated.AppGetCreditRequestResponseState.PENDING) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
                            ) {
                                KitButton(
                                    label = strings.editRequestButton,
                                    loading = state.loadingEdit,
                                    enabled = state.cancellingId != detail.id,
                                    onClick = { onEdit(detail.id) },
                                    modifier = Modifier.weight(1f),
                                )
                                KitButton(
                                    label = strings.cancelRequestButton,
                                    variant = KitButtonVariant.Secondary,
                                    loading = state.cancellingId == detail.id,
                                    busyLabel = strings.cancellingLabel,
                                    onClick = { onPromptCancel(detail.id) },
                                    modifier = Modifier.weight(1f),
                                )
                            }
                        }
                    }
                }
            }
        }
    }

    if (state.cancelConfirmId != null) {
        CancelCreditRequestDialog(
            remarks = state.cancelRemarksInput,
            remarksError = state.cancelRemarksError,
            onRemarksChange = onCancelRemarksChange,
            onConfirm = onConfirmCancel,
            onDismiss = { onPromptCancel(null) },
        )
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
        )
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun CreditDepositBanksScreen(
    state: CreditUiState,
    agentCode: String?,
    onBack: () -> Unit,
    onRetry: () -> Unit,
    onSelectModeFilter: (AppListCreditDepositBanksResponseBanksItemModesItem?) -> Unit,
    onOpenBranches: (AppListCreditDepositBanksResponseBanksItem) -> Unit,
    onBranchesQueryChange: (String) -> Unit,
    onSearchBranches: () -> Unit,
    onPageBranches: (Long) -> Unit,
    onCloseBranches: () -> Unit,
    onOpenChallan: (AppListCreditDepositBanksResponseBanksItem) -> Unit,
    onRetryProfile: () -> Unit,
    onCloseChallan: () -> Unit,
) {
    val strings = rememberCreditStrings()
    val lang = LocalConfiguration.current.locales[0]?.language ?: "en"
    val context = LocalContext.current
    val snackbarHostState = remember { SnackbarHostState() }
    val scope = rememberCoroutineScope()

    Scaffold(
        topBar = { KitTopAppBar(title = strings.whereToDeposit, onBack = onBack) },
        snackbarHost = { KitSnackbarHost(snackbarHostState) },
    ) { padding ->
        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding),
            contentPadding = PaddingValues(KitTheme.spacing.lg),
            verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
        ) {
            when {
                state.loadingDepositBanks -> {
                    item { KitSkeletonCard() }
                    item { KitSkeletonCard() }
                }
                state.depositBanksError != null -> {
                    item {
                        KitErrorState(
                            title = strings.couldNotLoadBanks,
                            message = state.depositBanksError,
                            retryLabel = strings.retryButton,
                            onRetry = onRetry,
                        )
                    }
                }
                state.depositBanks.isEmpty() -> {
                    item { KitEmptyState(title = strings.noBanksAvailable, actionLabel = strings.retryButton, onAction = onRetry) }
                }
                else -> {
                    item {
                        FlowRow(
                            horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.xs),
                            verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.xs),
                        ) {
                            FilterChip(
                                selected = state.depositModeFilter == null,
                                onClick = { onSelectModeFilter(null) },
                                label = { Text(strings.allModes) },
                            )
                            AppListCreditDepositBanksResponseBanksItemModesItem.entries.forEach { mode ->
                                FilterChip(
                                    selected = state.depositModeFilter == mode,
                                    onClick = { onSelectModeFilter(mode) },
                                    label = { Text(CreditValidation.depositModeLabel(mode, lang)) },
                                )
                            }
                        }
                    }

                    val banks = state.filteredDepositBanks
                    if (banks.isEmpty()) {
                        item { KitEmptyState(
                                title = strings.noBanksForMode,
                                actionLabel = strings.showAllModes,
                                onAction = { onSelectModeFilter(null) },
                            ) }
                    } else {
                        items(banks, key = { it.id }) { bank ->
                            DepositBankCard(
                                bank = bank,
                                onCopy = { label, value ->
                                    copyToClipboard(context, label, value)
                                    scope.launch { snackbarHostState.showSnackbar(strings.copiedMessage(label)) }
                                },
                                onOpenBranches = { onOpenBranches(bank) },
                                onOpenChallan = { onOpenChallan(bank) },
                            )
                        }
                    }
                }
            }
        }
    }

    state.branchesBank?.let { bank ->
        CashBranchesDialog(
            bank = bank,
            state = state,
            onQueryChange = onBranchesQueryChange,
            onSearch = onSearchBranches,
            onPage = onPageBranches,
            onClose = onCloseBranches,
        )
    }

    state.challanBank?.let { bank ->
        val template = bank.depositDetails?.challanTemplate
        if (template != null) {
            DepositChallanDialog(
                bank = bank,
                template = template,
                agentCode = agentCode,
                profileName = state.profileName,
                profileMobileLast4 = state.profileMobileLast4,
                loadingProfile = state.loadingProfile,
                profileError = state.profileError,
                onRetryProfile = onRetryProfile,
                onShare = { text ->
                    val intent = Intent(Intent.ACTION_SEND).apply {
                        type = "text/plain"
                        putExtra(Intent.EXTRA_TEXT, text)
                    }
                    context.startActivity(Intent.createChooser(intent, strings.shareCashChallanTitle))
                },
                onClose = onCloseChallan,
            )
        }
    }
}

@Composable
private fun DepositBankCard(
    bank: AppListCreditDepositBanksResponseBanksItem,
    onCopy: (String, String) -> Unit,
    onOpenBranches: () -> Unit,
    onOpenChallan: () -> Unit,
) {
    val strings = rememberCreditStrings()
    val lang = LocalConfiguration.current.locales[0]?.language ?: "en"
    val details = bank.depositDetails
    KitCard(modifier = Modifier.fillMaxWidth()) {
        Text(
            text = bank.bankName,
            style = KitTheme.type.sectionTitle,
            color = KitTheme.colors.textPrimary,
        )
        Text(
            text = strings.accountEndingIn(bank.accountLast4),
            style = KitTheme.type.caption,
            color = KitTheme.colors.textSecondary,
        )
        KitDivider()
        KitKeyValueList(
            rows = buildList {
                if (details != null) {
                    add(KitKeyValueRow(strings.accountHolderLabel, details.accountHolder))
                    add(KitKeyValueRow(strings.accountBranchLabel, details.accountBranch))
                    add(KitKeyValueRow(strings.accountNumberLabel, details.accountNumber))
                }
                add(KitKeyValueRow("IFSC", bank.ifsc))
                add(
                    KitKeyValueRow(
                        strings.depositModesLabel,
                        bank.modes.joinToString(", ") { CreditValidation.depositModeLabel(it) },
                    ),
                )
            },
        )
        if (details == null) {
            Text(
                text = strings.accountDetailsUnavailable,
                style = KitTheme.type.small,
                color = KitTheme.colors.textSecondary,
            )
        } else if (details.instructions.isNotBlank()) {
            Text(
                text = details.instructions,
                style = KitTheme.type.small,
                color = KitTheme.colors.textPrimary,
            )
        }
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
        ) {
            if (details != null) {
                KitButton(
                    label = strings.copyAccount,
                    variant = KitButtonVariant.Text,
                    size = KitButtonSize.Sm,
                    onClick = { onCopy(strings.accountNumberLabel, details.accountNumber) },
                )
            }
            KitButton(
                label = strings.copyIfsc,
                variant = KitButtonVariant.Text,
                size = KitButtonSize.Sm,
                onClick = { onCopy("IFSC", bank.ifsc) },
            )
        }
        if (bank.hasCashBranches || details?.challanTemplate != null) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
            ) {
                if (bank.hasCashBranches) {
                    KitButton(
                        label = strings.findCashBranches,
                        variant = KitButtonVariant.Secondary,
                        size = KitButtonSize.Sm,
                        onClick = onOpenBranches,
                    )
                }
                if (details?.challanTemplate != null) {
                    KitButton(
                        label = strings.viewCashChallan,
                        variant = KitButtonVariant.Secondary,
                        size = KitButtonSize.Sm,
                        onClick = onOpenChallan,
                    )
                }
            }
        }
    }
}

@Composable
private fun CashBranchesDialog(
    bank: AppListCreditDepositBanksResponseBanksItem,
    state: CreditUiState,
    onQueryChange: (String) -> Unit,
    onSearch: () -> Unit,
    onPage: (Long) -> Unit,
    onClose: () -> Unit,
) {
    val strings = rememberCreditStrings()
    val lang = LocalConfiguration.current.locales[0]?.language ?: "en"
    KitModalDialog(
        title = "${bank.bankName} ${strings.cashBranchesTitleSuffix}",
        onDismissRequest = onClose,
        confirmLabel = strings.closeButton,
        onConfirm = onClose,
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm)) {
            Row(
                horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.xs),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                KitTextField(
                    value = state.branchesQuery,
                    onValueChange = onQueryChange,
                    label = strings.searchBranchesLabel,
                    placeholder = strings.searchBranchesPlaceholder,
                    modifier = Modifier.weight(1f),
                )
                KitIconButton(
                    icon = Icons.Filled.Search,
                    contentDescription = strings.searchButtonContentDescription,
                    onClick = onSearch,
                )
            }
            when {
                state.loadingBranches -> KitSkeletonCard()
                state.branchesError != null -> Text(
                    text = state.branchesError,
                    style = KitTheme.type.small,
                    color = KitTheme.colors.error,
                )
                state.branches.isEmpty() -> Text(
                    text = strings.noCashBranchesFound,
                    style = KitTheme.type.small,
                    color = KitTheme.colors.textSecondary,
                )
                else -> {
                    state.branches.forEach { branch ->
                        Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                            Text(
                                text = branch.name,
                                style = KitTheme.type.bodyMedium,
                                color = KitTheme.colors.textPrimary,
                            )
                            Text(
                                text = branch.address,
                                style = KitTheme.type.caption,
                                color = KitTheme.colors.textSecondary,
                            )
                            Text(
                                text = "${branch.city}, ${branch.state} ${branch.pinCode}",
                                style = KitTheme.type.caption,
                                color = KitTheme.colors.textSecondary,
                            )
                        }
                        KitDivider()
                    }
                    if (state.branchesOffset > 0 || state.branchesNextOffset != null) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            KitButton(
                                label = strings.previous,
                                variant = KitButtonVariant.Text,
                                size = KitButtonSize.Sm,
                                enabled = state.branchesOffset > 0,
                                onClick = { onPage((state.branchesOffset - 25L).coerceAtLeast(0L)) },
                            )
                            KitButton(
                                label = strings.next,
                                variant = KitButtonVariant.Text,
                                size = KitButtonSize.Sm,
                                enabled = state.branchesNextOffset != null,
                                onClick = { state.branchesNextOffset?.let(onPage) },
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun DepositChallanDialog(
    bank: AppListCreditDepositBanksResponseBanksItem,
    template: AppListCreditDepositBanksResponseBanksItemDepositDetailsChallanTemplate,
    agentCode: String?,
    profileName: String?,
    profileMobileLast4: String?,
    loadingProfile: Boolean,
    profileError: String?,
    onRetryProfile: () -> Unit,
    onShare: (String) -> Unit,
    onClose: () -> Unit,
) {
    val strings = rememberCreditStrings()
    val lang = LocalConfiguration.current.locales[0]?.language ?: "en"
    val details = bank.depositDetails ?: return
    val bankTitle = when (template) {
        AppListCreditDepositBanksResponseBanksItemDepositDetailsChallanTemplate.PNB -> "Punjab National Bank"
        AppListCreditDepositBanksResponseBanksItemDepositDetailsChallanTemplate.INDIAN_BANK -> "Indian Bank"
    }
    val heading = when (template) {
        AppListCreditDepositBanksResponseBanksItemDepositDetailsChallanTemplate.PNB -> strings.cashPayInSlip
        AppListCreditDepositBanksResponseBanksItemDepositDetailsChallanTemplate.INDIAN_BANK -> strings.cashRemittanceChallan
    }
    val challanText = buildString {
        appendLine(bankTitle)
        appendLine(heading)
        appendLine("${strings.beneficiaryLabel}: ${details.accountHolder}")
        appendLine("${strings.accountNumberLabel}: ${details.accountNumber}")
        appendLine("${strings.branchLabel}: ${details.accountBranch}")
        appendLine("IFSC: ${bank.ifsc}")
        if (profileName != null) appendLine("${strings.depositorLabel}: $profileName")
        if (profileMobileLast4 != null) appendLine("${strings.mobileLabel}: ••••••$profileMobileLast4")
        if (agentCode != null) appendLine("${strings.agentIdLabel}: $agentCode")
    }

    KitModalDialog(
        title = "$bankTitle ${strings.depositChallanSuffix}",
        onDismissRequest = onClose,
        confirmLabel = strings.shareChallanButton,
        onConfirm = { onShare(challanText) },
        dismissLabel = strings.closeButton,
        onDismiss = onClose,
    ) {
        when {
            loadingProfile -> KitSkeletonCard()
            profileError != null -> KitErrorState(
                title = strings.couldNotLoadAgentDetails,
                message = profileError,
                retryLabel = strings.retryButton,
                onRetry = onRetryProfile,
            )
            else -> {
                Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.xs)) {
                    Text(
                        text = heading,
                        style = KitTheme.type.bodyMedium,
                        color = KitTheme.colors.textPrimary,
                    )
                    KitKeyValueList(
                        rows = buildList {
                            add(KitKeyValueRow(strings.beneficiaryLabel, details.accountHolder))
                            add(KitKeyValueRow(strings.accountNumberLabel, details.accountNumber))
                            add(KitKeyValueRow(strings.branchLabel, details.accountBranch))
                            add(KitKeyValueRow("IFSC", bank.ifsc))
                            profileName?.let { add(KitKeyValueRow(strings.depositorLabel, it)) }
                            profileMobileLast4?.let { add(KitKeyValueRow(strings.mobileLabel, "••••••$it")) }
                            agentCode?.let { add(KitKeyValueRow(strings.agentIdLabel, it)) }
                        },
                    )
                }
            }
        }
    }
}

private fun readUriSlip(context: Context, uri: Uri): Triple<ByteArray, String, String>? {
    val resolver = context.contentResolver
    val mimeType = resolver.getType(uri) ?: "application/octet-stream"
    val fileName = resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { cursor ->
        if (cursor.moveToFirst()) cursor.getString(0) else null
    } ?: "slip"
    val bytes = resolver.openInputStream(uri)?.use { it.readBytes() } ?: return null
    return Triple(bytes, mimeType, fileName)
}

private fun copyToClipboard(context: Context, label: String, value: String) {
    val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager ?: return
    clipboard.setPrimaryClip(ClipData.newPlainText(label, value))
}


@Composable
private fun CancelCreditRequestDialog(
    remarks: String,
    remarksError: String?,
    onRemarksChange: (String) -> Unit,
    onConfirm: () -> Unit,
    onDismiss: () -> Unit,
) {
    val strings = rememberCreditStrings()
    val lang = LocalConfiguration.current.locales[0]?.language ?: "en"
    val formFocus = rememberKitFormFocusState("cancelRemarks")
    val errorMap = remember(remarksError) { mapOf("cancelRemarks" to remarksError) }
    KitScrollToFirstErrorEffect(errors = errorMap, formState = formFocus)
    KitModalDialog(
        title = strings.cancelDialogTitle,
        onDismissRequest = onDismiss,
        confirmLabel = strings.confirmCancellation,
        onConfirm = onConfirm,
        dismissLabel = strings.keepRequest,
        onDismiss = onDismiss,
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm)) {
            Text(
                text = strings.cancelDialogMessage,
                style = KitTheme.type.body,
                color = KitTheme.colors.textPrimary,
            )
            KitTextField(
                value = remarks,
                onValueChange = onRemarksChange,
                label = strings.cancelRemarksLabel,
                placeholder = strings.cancelRemarksPlaceholder,
                error = remarksError,
                maxLength = 140,
                modifier = Modifier.kitFormField(formFocus, "cancelRemarks").testTag("credit-cancel-remarks"),
            )
        }
    }
}
