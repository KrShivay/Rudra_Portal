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
import com.application.rdagent.common.ui.AgentOutcomeDialog
import com.application.rdagent.common.ui.MaskedBalance
import com.application.rdagent.common.ui.ReceiptModel
import com.application.rdagent.common.ui.ReceiptRow
import com.application.rdagent.common.ui.ReceiptScreen
import com.application.rdagent.common.ui.ReceiptStatus
import com.application.rdagent.common.ui.SupportDetails
import com.application.rdagent.common.ui.amountInWords
import com.application.rdagent.common.ui.createReceiptImageUri
import com.application.rdagent.common.ui.formatRupees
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
import dev.rd.kit.ui.components.KitSegmentedTabs
import dev.rd.kit.ui.components.KitSelectableTile
import dev.rd.kit.ui.components.KitSkeletonCard
import dev.rd.kit.ui.components.KitSnackbarHost
import dev.rd.kit.ui.components.KitStatus
import dev.rd.kit.ui.components.KitStatusPill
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
) {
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
                title = "Load wallet",
                onBack = onBack,
                actions = {
                    KitButton(
                        label = "Where to deposit",
                        variant = KitButtonVariant.Text,
                        size = KitButtonSize.Sm,
                        onClick = onOpenDepositBanks,
                    )
                },
            )
        },
        snackbarHost = { KitSnackbarHost(snackbarHostState) },
        bottomBar = {
            if (state.tab == CreditTab.NEW_REQUEST && (state.accounts.isNotEmpty() || state.isEditing)) {
                KitStickyBottomBar {
                    KitButton(
                        label = if (state.isEditing) CreditStrings.updateRequestButton else "Review & submit",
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
                        label = "Available balance:",
                        textStyle = KitTheme.type.small,
                    )
                }
                KitSegmentedTabs(
                    tabs = listOf(CreditTab.NEW_REQUEST, CreditTab.TODAY),
                    selected = state.tab,
                    onSelect = onSelectTab,
                    tabLabel = { tab ->
                        when (tab) {
                            CreditTab.NEW_REQUEST -> "New request"
                            CreditTab.TODAY -> "Today"
                        }
                    },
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
                        scope.launch { snackbarHostState.showSnackbar("$label copied") }
                    },
                )
            } else {
                CreditTodayContent(
                    state = state,
                    onRetryRequests = onRetryRequests,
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
    LaunchedEffect(state.fieldErrors) {
        val errors = state.fieldErrors
        if (!errors.hasAny) return@LaunchedEffect
        val prefixItems = (if (state.isEditing) 1 else 0) + (if (state.availablePendingRecord != null) 1 else 0)
        val accountsCount = if (state.isEditing) 1 else state.accounts.size
        val targetIndex = when {
            errors.accountId != null -> prefixItems
            errors.mode != null -> prefixItems + 1 + accountsCount
            errors.amount != null || errors.depositDate != null || errors.utr != null ||
                errors.branchName != null || errors.branchCode != null ||
                errors.slip != null || errors.remarks != null ->
                prefixItems + 1 + accountsCount + 2
            else -> 0
        }
        listState.animateScrollToItem(targetIndex.coerceAtLeast(0))
    }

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
                    title = CreditStrings.editingBannerTitle,
                    message = CreditStrings.editingBannerDesc,
                    actionLabel = CreditStrings.cancelEditButton,
                    onAction = onCancelEdit,
                )
            }
        }
        if (state.availablePendingRecord != null) {
            item {
                KitAlertBanner(
                    severity = KitAlertSeverity.Warning,
                    title = "Unfinished deposit request",
                    message = "You have a previous deposit request whose status was not confirmed.",
                    actionLabel = "Resume",
                    onAction = onResumePending,
                )
            }
        }

        when {
            state.loadingAccounts && !state.isEditing -> {
                item { KitSkeletonCard() }
                item { KitSkeletonCard() }
            }
            state.accountsError != null && !state.isEditing -> {
                item {
                    KitErrorState(
                        title = "Company accounts unavailable",
                        message = state.accountsError,
                        retryLabel = "Retry",
                        onRetry = onRetryAccounts,
                    )
                }
            }
            state.accounts.isEmpty() && !state.isEditing -> {
                item {
                    KitEmptyState(
                        title = "No company accounts available",
                        description = "Check back later to load your wallet.",
                    )
                }
            }
            else -> {
                item {
                    Text(
                        text = "1. Company account",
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
                    items(state.accounts, key = { it.id }) { account ->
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
                            text = "2. Payment mode",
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
                        } else {
                            FlowRow(
                                horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
                                verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.xs),
                            ) {
                                selectedAccount.modes.forEach { mode ->
                                    FilterChip(
                                        selected = state.selectedMode == mode,
                                        onClick = { onSelectMode(mode) },
                                        label = { Text(CreditValidation.modeLabel(mode.apiValue)) },
                                    )
                                }
                            }
                        }
                        state.fieldErrors.mode?.let { err ->
                            Text(
                                text = err,
                                style = KitTheme.type.caption,
                                color = KitTheme.colors.error,
                            )
                        }
                    }

                    item {
                        Text(
                            text = "3. Deposit details",
                            style = KitTheme.type.sectionTitle,
                            color = KitTheme.colors.textPrimary,
                        )
                    }
                    item {
                        DepositFieldsCard(
                            state = state,
                            limits = state.limits,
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
    Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.xxs)) {
        KitSelectableTile(
            selected = selected,
            onClick = onSelect,
            title = account.bankName,
            subtitle = "Account ending ${account.accountLast4} · IFSC ${account.ifsc}",
            modifier = Modifier
                .fillMaxWidth()
                .testTag("credit-account-${account.id}"),
        )
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.End,
        ) {
            KitButton(
                label = "Copy IFSC",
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
    val limitHint = limits?.let { "${formatRupees(it.minAmount)} to ${formatRupees(it.maxAmount)}" }
    val dateWindowDays = limits?.depositDateWindowDays ?: 30L
    val initialMillis = remember(state.depositDate) {
        runCatching {
            java.time.LocalDate.parse(state.depositDate)
                .atStartOfDay(ZoneId.of("UTC"))
                .toInstant()
                .toEpochMilli()
        }.getOrNull()
    }

    KitCard(modifier = Modifier.fillMaxWidth()) {
        KitTextField(
            value = state.amountInput,
            onValueChange = onAmountChange,
            label = "Amount (₹)",
            placeholder = "e.g. 5000.00",
            helperText = if (state.isEditing) "Locked while editing" else limitHint,
            error = state.fieldErrors.amount,
            enabled = !state.isEditing,
            readOnly = state.isEditing,
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
            modifier = Modifier.testTag("credit-amount-field"),
        )

        KitDatePickerField(
            label = "Deposit date (IST)",
            valueText = state.depositDate,
            placeholder = "YYYY-MM-DD",
            error = state.fieldErrors.depositDate,
            initialSelectedMillis = initialMillis,
            onDateSelected = { millis ->
                val dateStr = Instant.ofEpochMilli(millis)
                    .atZone(CreditValidation.IST_ZONE)
                    .toLocalDate()
                    .toString()
                onDepositDateChange(dateStr)
            },
            modifier = Modifier.testTag("credit-date-field"),
        )
        Text(
            text = "Last $dateWindowDays days through today (IST)",
            style = KitTheme.type.caption,
            color = KitTheme.colors.textSecondary,
        )

        if (state.selectedMode != null && state.selectedMode != AppGetCreditAccountsResponseAccountsItemModesItem.CASH) {
            KitTextField(
                value = state.utr,
                onValueChange = onUtrChange,
                label = CreditStrings.utrLabel,
                placeholder = CreditStrings.utrPlaceholder,
                helperText = "Entered in English letters and digits",
                error = state.fieldErrors.utr,
                keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Characters),
                modifier = Modifier.testTag("credit-utr-field"),
            )
        }

        KitTextField(
            value = state.branchName,
            onValueChange = onBranchNameChange,
            label = CreditStrings.branchNameLabel,
            placeholder = CreditStrings.branchNamePlaceholder,
            error = state.fieldErrors.branchName,
            maxLength = 55,
            modifier = Modifier.testTag("credit-branch-name-field"),
        )

        KitTextField(
            value = state.branchCode,
            onValueChange = onBranchCodeChange,
            label = CreditStrings.branchCodeLabel,
            placeholder = CreditStrings.branchCodePlaceholder,
            error = state.fieldErrors.branchCode,
            maxLength = 15,
            modifier = Modifier.testTag("credit-branch-code-field"),
        )

        KitDivider()

        Text(
            text = CreditStrings.slipSectionTitle,
            style = KitTheme.type.bodyMedium,
            color = KitTheme.colors.textPrimary,
        )
        Text(
            text = if (state.isEditing && state.existingSlipId != null && state.slip == null) {
                CreditStrings.slipExistingKept
            } else {
                "PNG, JPEG or PDF, up to 1 MB"
            },
            style = KitTheme.type.caption,
            color = KitTheme.colors.textSecondary,
        )
        FlowRow(
            horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
            verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.xs),
        ) {
            KitButton(
                label = "Camera",
                variant = KitButtonVariant.Secondary,
                size = KitButtonSize.Sm,
                onClick = onPickCamera,
            )
            KitButton(
                label = "Gallery",
                variant = KitButtonVariant.Secondary,
                size = KitButtonSize.Sm,
                onClick = onPickGallery,
            )
            KitButton(
                label = "PDF / File",
                variant = KitButtonVariant.Secondary,
                size = KitButtonSize.Sm,
                onClick = onPickFile,
            )
            if (state.slip != null || state.fieldErrors.slip != null) {
                KitButton(
                    label = "Remove",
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
            label = CreditStrings.remarksLabel,
            placeholder = CreditStrings.remarksPlaceholder,
            error = state.fieldErrors.remarks,
            maxLength = 140,
            modifier = Modifier.testTag("credit-remarks-field"),
        )
    }
}

@Composable
private fun SlipPreviewBox(slip: CreditSlipDraft) {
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
                        text = if (slip.contentType == "application/pdf") "PDF slip attached" else "Slip attached",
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
) {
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
                    null to "All",
                    AppListCreditRequestsResponseItemsItemState.PENDING to "Pending",
                    AppListCreditRequestsResponseItemsItemState.SUCCESS to "Approved",
                    AppListCreditRequestsResponseItemsItemState.FAILED to "Failed",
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
            state.loadingRequests -> {
                item { KitSkeletonCard() }
                item { KitSkeletonCard() }
            }
            state.requestsError != null -> {
                item {
                    KitErrorState(
                        title = "Could not load requests",
                        message = state.requestsError,
                        retryLabel = "Retry",
                        onRetry = onRetryRequests,
                    )
                }
            }
            state.requests.isEmpty() -> {
                item {
                    KitEmptyState(
                        title = "No deposit requests",
                        description = "Submitted wallet load requests will appear here.",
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
                append("Deposit ${item.depositDate}")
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
                label = "Details",
                variant = KitButtonVariant.Secondary,
                size = KitButtonSize.Sm,
                onClick = onOpenDetail,
            )
            if (item.state == AppListCreditRequestsResponseItemsItemState.PENDING) {
                KitButton(
                    label = "Edit",
                    variant = KitButtonVariant.Secondary,
                    size = KitButtonSize.Sm,
                    enabled = !loadingEdit && !cancelling,
                    onClick = onEdit,
                    modifier = Modifier.testTag("credit-edit-${item.id}"),
                )
                KitButton(
                    label = if (cancelling) "Cancelling…" else "Cancel",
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
    val prepared = state.prepared
    Scaffold(
        topBar = {
            KitTopAppBar(
                title = if (prepared?.isEditing == true) CreditStrings.confirmEditTitle else "Confirm deposit request",
                onBack = onBack,
            )
        },
        bottomBar = {
            if (prepared != null) {
                KitStickyBottomBar {
                    KitButton(
                        label = if (prepared.isEditing) CreditStrings.submitUpdateButton else "Submit request",
                        loading = state.submitting,
                        busyLabel = "Submitting…",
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
                    title = "No deposit details",
                    description = "Go back and enter your deposit details.",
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
                    val words = amountInWords(prepared.amountPaise)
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
                            add(KitKeyValueRow("Company account", "${prepared.account.bankName} (•••• ${prepared.account.accountLast4})"))
                            add(KitKeyValueRow("IFSC", prepared.account.ifsc))
                            add(KitKeyValueRow("Payment mode", CreditValidation.modeLabel(prepared.mode.apiValue)))
                            add(KitKeyValueRow("Deposit date (IST)", prepared.depositDate))
                            if (prepared.utr.isNotBlank()) {
                                add(KitKeyValueRow("UTR / reference", prepared.utr))
                            }
                            add(KitKeyValueRow("Branch name", prepared.branchName))
                            add(KitKeyValueRow("Branch code", prepared.branchCode))
                            val slipLabel = state.slip?.fileName
                                ?: if (prepared.existingSlipId != null) "Existing slip attached" else "Not attached"
                            add(KitKeyValueRow("Deposit slip", slipLabel))
                            add(KitKeyValueRow("Remarks", prepared.remarks))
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
    val pending = state.pending
    Scaffold(
        topBar = { KitTopAppBar(title = "Request submitted", onBack = onBack) },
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
                        text = "Wallet top-up request",
                        style = KitTheme.type.sectionTitle,
                        color = KitTheme.colors.textPrimary,
                    )
                    KitStatusPill(status = KitStatus.Pending, label = "Pending")
                }
                Text(
                    text = pending?.message ?: "We’ll update your wallet after it is approved.",
                    style = KitTheme.type.body,
                    color = KitTheme.colors.textPrimary,
                )
                pending?.creditRequestId?.let { id ->
                    KitKeyValueList(rows = listOf(KitKeyValueRow("Request ID", id)))
                }
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
                ) {
                    KitButton(
                        label = "Check status",
                        loading = pending?.checking == true,
                        busyLabel = "Checking…",
                        onClick = onCheckStatus,
                        modifier = Modifier
                            .weight(1f)
                            .testTag("credit-check-status"),
                    )
                    KitButton(
                        label = "Done",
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
) {
    val context = LocalContext.current
    Scaffold(
        topBar = { KitTopAppBar(title = "Deposit receipt", onBack = onBack) },
    ) { padding ->
        if (receiptData == null) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(padding)
                    .padding(KitTheme.spacing.lg),
            ) {
                KitEmptyState(title = "No receipt available")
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
                    add(ReceiptRow("service", "Service", "Wallet load request"))
                    add(ReceiptRow("account", "Company account", "${receiptData.bankName} (•••• ${receiptData.accountLast4})"))
                    add(ReceiptRow("mode", "Payment mode", CreditValidation.modeLabel(receiptData.mode)))
                    add(ReceiptRow("depositDate", "Deposit date", receiptData.depositDate))
                    if (!receiptData.utrLast4.isNullOrBlank()) {
                        add(ReceiptRow("utr", "UTR / reference", "•••• ${receiptData.utrLast4}"))
                    }
                    if (!receiptData.branch.isNullOrBlank()) {
                        add(ReceiptRow("branch", "Branch", receiptData.branch))
                    }
                    add(ReceiptRow("slip", "Deposit slip", if (receiptData.hasSlip) "Attached" else "Not attached"))
                },
                reference = receiptData.id,
                occurredAtMillis = occurredMillis,
                message = receiptData.message
                    ?: CreditValidation.reasonMessage(receiptData.reasonCode),
            )
            ReceiptScreen(
                receipt = model,
                strings = agentStrings,
                statusLabel = CreditValidation.statusLabel(receiptData.state, receiptData.reasonCode),
                onShare = {
                    shareReceipt(
                        context,
                        createReceiptImageUri(context, model, strings = agentStrings),
                        chooserTitle = agentStrings.shareReceiptChooser,
                    )
                },
                onDone = onDone,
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
    Scaffold(
        topBar = { KitTopAppBar(title = "Request details", onBack = onBack) },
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
                        title = "Could not load request",
                        message = state.detailError,
                        retryLabel = "Retry",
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
                                add(KitKeyValueRow("Request ID", detail.id))
                                add(KitKeyValueRow("Company account", "${detail.account.bankName} (•••• ${detail.account.accountLast4})"))
                                add(KitKeyValueRow("Payment mode", CreditValidation.modeLabel(detail.mode.name)))
                                add(KitKeyValueRow("Deposit date", detail.depositDate))
                                add(KitKeyValueRow("UTR / reference", detail.utrLast4?.let { "•••• $it" } ?: "Not provided"))
                                (detail.branchName ?: detail.branch)?.let { add(KitKeyValueRow("Branch name", it)) }
                                detail.branchCode?.let { add(KitKeyValueRow("Branch code", it)) }
                                detail.remarks?.let { add(KitKeyValueRow("Remarks", it)) }
                                add(KitKeyValueRow("Deposit slip", if (detail.hasSlip) "Attached" else "Not attached"))
                                val updatedMillis = runCatching { Instant.parse(detail.updatedAt).toEpochMilli() }.getOrNull()
                                if (updatedMillis != null) {
                                    add(KitKeyValueRow("Last update", formatIstDateTime(updatedMillis)))
                                }
                            },
                        )
                        val msg = detail.message ?: CreditValidation.reasonMessage(reasonCode)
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
                                    label = "Edit request",
                                    loading = state.loadingEdit,
                                    enabled = state.cancellingId != detail.id,
                                    onClick = { onEdit(detail.id) },
                                    modifier = Modifier.weight(1f),
                                )
                                KitButton(
                                    label = "Cancel request",
                                    variant = KitButtonVariant.Secondary,
                                    loading = state.cancellingId == detail.id,
                                    busyLabel = "Cancelling…",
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
    val context = LocalContext.current
    val snackbarHostState = remember { SnackbarHostState() }
    val scope = rememberCoroutineScope()

    Scaffold(
        topBar = { KitTopAppBar(title = "Where to deposit", onBack = onBack) },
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
                            title = "Could not load deposit banks",
                            message = state.depositBanksError,
                            retryLabel = "Retry",
                            onRetry = onRetry,
                        )
                    }
                }
                state.depositBanks.isEmpty() -> {
                    item { KitEmptyState(title = "No deposit banks available") }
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
                                label = { Text("All modes") },
                            )
                            AppListCreditDepositBanksResponseBanksItemModesItem.entries.forEach { mode ->
                                FilterChip(
                                    selected = state.depositModeFilter == mode,
                                    onClick = { onSelectModeFilter(mode) },
                                    label = { Text(CreditValidation.depositModeLabel(mode)) },
                                )
                            }
                        }
                    }

                    val banks = state.filteredDepositBanks
                    if (banks.isEmpty()) {
                        item { KitEmptyState(title = "No banks for this deposit mode") }
                    } else {
                        items(banks, key = { it.id }) { bank ->
                            DepositBankCard(
                                bank = bank,
                                onCopy = { label, value ->
                                    copyToClipboard(context, label, value)
                                    scope.launch { snackbarHostState.showSnackbar("$label copied") }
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
                    context.startActivity(Intent.createChooser(intent, "Share cash challan"))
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
    val details = bank.depositDetails
    KitCard(modifier = Modifier.fillMaxWidth()) {
        Text(
            text = bank.bankName,
            style = KitTheme.type.sectionTitle,
            color = KitTheme.colors.textPrimary,
        )
        Text(
            text = "Account ending in ${bank.accountLast4}",
            style = KitTheme.type.caption,
            color = KitTheme.colors.textSecondary,
        )
        KitDivider()
        KitKeyValueList(
            rows = buildList {
                if (details != null) {
                    add(KitKeyValueRow("Account holder", details.accountHolder))
                    add(KitKeyValueRow("Account branch", details.accountBranch))
                    add(KitKeyValueRow("Account number", details.accountNumber))
                }
                add(KitKeyValueRow("IFSC", bank.ifsc))
                add(
                    KitKeyValueRow(
                        "Deposit modes",
                        bank.modes.joinToString(", ") { CreditValidation.depositModeLabel(it) },
                    ),
                )
            },
        )
        if (details == null) {
            Text(
                text = "The full account details are unavailable. Confirm them with support before depositing.",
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
                    label = "Copy A/C",
                    variant = KitButtonVariant.Text,
                    size = KitButtonSize.Sm,
                    onClick = { onCopy("Account number", details.accountNumber) },
                )
            }
            KitButton(
                label = "Copy IFSC",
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
                        label = "Find cash branches",
                        variant = KitButtonVariant.Secondary,
                        size = KitButtonSize.Sm,
                        onClick = onOpenBranches,
                    )
                }
                if (details?.challanTemplate != null) {
                    KitButton(
                        label = "View cash challan",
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
    KitModalDialog(
        title = "${bank.bankName} cash branches",
        onDismissRequest = onClose,
        confirmLabel = "Close",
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
                    label = "Search branches",
                    placeholder = "Branch, city, state or PIN",
                    modifier = Modifier.weight(1f),
                )
                KitIconButton(
                    icon = Icons.Filled.Search,
                    contentDescription = "Search",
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
                    text = "No cash branches found.",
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
                                label = "Previous",
                                variant = KitButtonVariant.Text,
                                size = KitButtonSize.Sm,
                                enabled = state.branchesOffset > 0,
                                onClick = { onPage((state.branchesOffset - 25L).coerceAtLeast(0L)) },
                            )
                            KitButton(
                                label = "Next",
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
    val details = bank.depositDetails ?: return
    val bankTitle = when (template) {
        AppListCreditDepositBanksResponseBanksItemDepositDetailsChallanTemplate.PNB -> "Punjab National Bank"
        AppListCreditDepositBanksResponseBanksItemDepositDetailsChallanTemplate.INDIAN_BANK -> "Indian Bank"
    }
    val heading = when (template) {
        AppListCreditDepositBanksResponseBanksItemDepositDetailsChallanTemplate.PNB -> "Cash pay-in slip"
        AppListCreditDepositBanksResponseBanksItemDepositDetailsChallanTemplate.INDIAN_BANK -> "Cash remittance challan"
    }
    val challanText = buildString {
        appendLine(bankTitle)
        appendLine(heading)
        appendLine("Beneficiary: ${details.accountHolder}")
        appendLine("Account number: ${details.accountNumber}")
        appendLine("Branch: ${details.accountBranch}")
        appendLine("IFSC: ${bank.ifsc}")
        if (profileName != null) appendLine("Depositor: $profileName")
        if (profileMobileLast4 != null) appendLine("Mobile: ••••••$profileMobileLast4")
        if (agentCode != null) appendLine("Agent ID: $agentCode")
    }

    KitModalDialog(
        title = "$bankTitle deposit challan",
        onDismissRequest = onClose,
        confirmLabel = "Share challan",
        onConfirm = { onShare(challanText) },
        dismissLabel = "Close",
        onDismiss = onClose,
    ) {
        when {
            loadingProfile -> KitSkeletonCard()
            profileError != null -> KitErrorState(
                title = "Could not load your agent details",
                message = profileError,
                retryLabel = "Retry",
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
                            add(KitKeyValueRow("Beneficiary", details.accountHolder))
                            add(KitKeyValueRow("Account number", details.accountNumber))
                            add(KitKeyValueRow("Branch", details.accountBranch))
                            add(KitKeyValueRow("IFSC", bank.ifsc))
                            profileName?.let { add(KitKeyValueRow("Depositor", it)) }
                            profileMobileLast4?.let { add(KitKeyValueRow("Mobile", "••••••$it")) }
                            agentCode?.let { add(KitKeyValueRow("Agent ID", it)) }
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
    KitModalDialog(
        title = CreditStrings.cancelDialogTitle,
        onDismissRequest = onDismiss,
        confirmLabel = "Confirm cancellation",
        onConfirm = onConfirm,
        dismissLabel = "Keep request",
        onDismiss = onDismiss,
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm)) {
            Text(
                text = CreditStrings.cancelDialogMessage,
                style = KitTheme.type.body,
                color = KitTheme.colors.textPrimary,
            )
            KitTextField(
                value = remarks,
                onValueChange = onRemarksChange,
                label = CreditStrings.cancelRemarksLabel,
                placeholder = CreditStrings.cancelRemarksPlaceholder,
                error = remarksError,
                maxLength = 140,
                modifier = Modifier.testTag("credit-cancel-remarks"),
            )
        }
    }
}
