package com.application.rdagent.pg

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.provider.OpenableColumns
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Arrangement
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
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.painter.BitmapPainter
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.application.rdagent.common.api.generated.AppGetPgCreditRequestResponseState
import com.application.rdagent.common.api.generated.AppGetPgTopUpResponseStatus
import com.application.rdagent.common.api.generated.AppListPgCreditAccountsResponseAccountsItemModesItem
import com.application.rdagent.common.ui.AgentOutcomeDialog
import com.application.rdagent.common.ui.MaskedBalance
import com.application.rdagent.common.ui.SupportDetails
import com.application.rdagent.common.ui.formatRupees
import dev.rd.kit.ui.components.KitAlertBanner
import dev.rd.kit.ui.components.KitAlertSeverity
import dev.rd.kit.ui.components.KitButton
import dev.rd.kit.ui.components.KitButtonSize
import dev.rd.kit.ui.components.KitButtonVariant
import dev.rd.kit.ui.components.KitCard
import dev.rd.kit.ui.components.KitKeyValueList
import dev.rd.kit.ui.components.KitKeyValueRow
import dev.rd.kit.ui.components.KitSearchSelect
import dev.rd.kit.ui.components.KitSegmentedTabs
import dev.rd.kit.ui.components.KitSkeletonCard
import dev.rd.kit.ui.components.KitStatus
import dev.rd.kit.ui.components.KitStatusPill
import dev.rd.kit.ui.components.KitTextField
import dev.rd.kit.ui.components.KitTopAppBar
import dev.rd.kit.ui.theme.KitTheme
import java.io.ByteArrayOutputStream

@Composable
fun PgAddFundsScreen(
    state: PgAddFundsUiState,
    agentCode: String?,
    onBack: () -> Unit,
    onAmountChange: (String) -> Unit,
    onStartTopUp: () -> Unit,
    onCheckStatus: () -> Unit,
    onAddMore: () -> Unit = {},
    onDismissOutcome: () -> Unit,
) {
    val colors = KitTheme.colors
    val strings = rememberPgStrings()
    val tStrings = rememberPgTransferStrings()
    val listState = rememberLazyListState()
    val amountFocus = remember { FocusRequester() }

    LaunchedEffect(state.validationErrorTick) {
        if (state.validationErrorTick == 0) return@LaunchedEffect
        if (state.fieldErrors.amount != null) {
            listState.animateScrollToItem(1)
            runCatching { amountFocus.requestFocus() }
        }
    }

    Scaffold(
        containerColor = colors.background,
        topBar = { PgPendingTopBar { KitTopAppBar(title = tStrings.addFundsTitle, onBack = onBack) } },
    ) { padding ->
        LazyColumn(
            state = listState,
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .testTag("pg-add-funds-list"),
            contentPadding = PaddingValues(KitTheme.spacing.md),
            verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
        ) {
            item {
                KitCard(modifier = Modifier.fillMaxWidth()) {
                    MaskedBalance(
                        amountPaise = state.walletBalancePaise,
                        onRefresh = {},
                        refreshing = state.walletLoading,
                        label = strings.pgWalletLabel,
                        modifier = Modifier.testTag("pg-add-funds-wallet"),
                    )
                }
            }

            if (state.loadingInitial && state.transferConfig == null) {
                item { KitSkeletonCard() }
                return@LazyColumn
            }

            val topUp = state.topUpStatus
            val isTerminalSuccess = topUp?.status == AppGetPgTopUpResponseStatus.SUCCESS

            if (!isTerminalSuccess) {
                item {
                    val cfg = state.transferConfig?.topUp
                    KitCard(
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("pg-add-funds-form-card"),
                    ) {
                        Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm)) {
                            Text(text = tStrings.addFundsStepHint, style = KitTheme.type.small, color = colors.textMuted)
                            if (cfg != null) {
                                Text(
                                    text = "${formatRupees(cfg.minAmount)} – ${formatRupees(cfg.maxAmount)} (${strings.stepHint(formatRupees(cfg.step))})",
                                    style = KitTheme.type.small,
                                    color = colors.textMuted,
                                )
                            }
                            KitTextField(
                                value = state.amountInput,
                                onValueChange = onAmountChange,
                                label = strings.amountLabel,
                                placeholder = strings.amountPlaceholder,
                                error = state.fieldErrors.amount,
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .focusRequester(amountFocus)
                                    .testTag("pg-add-funds-amount"),
                            )
                            KitButton(
                                label = tStrings.startTopUpAction,
                                onClick = onStartTopUp,
                                loading = state.submitting,
                                modifier = Modifier.fillMaxWidth().testTag("pg-add-funds-submit"),
                            )
                        }
                    }
                }
            }

            if (topUp != null) {
                item {
                    val (pillStatus, statusLabel) = when (topUp.status) {
                        AppGetPgTopUpResponseStatus.SUCCESS -> KitStatus.Success to tStrings.statusSuccess
                        AppGetPgTopUpResponseStatus.PENDING -> KitStatus.Pending to tStrings.statusPending
                        AppGetPgTopUpResponseStatus.FAILED -> KitStatus.Failed to tStrings.statusFailed
                        AppGetPgTopUpResponseStatus.EXPIRED -> KitStatus.Failed to tStrings.statusExpired
                    }
                    KitCard(modifier = Modifier.fillMaxWidth().testTag("pg-add-funds-status-card")) {
                        Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm)) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(text = tStrings.topUpStatusTitle, style = KitTheme.type.sectionTitle, color = colors.textPrimary)
                                KitStatusPill(label = statusLabel, status = pillStatus)
                            }
                            KitKeyValueList(
                                rows = listOf(
                                    KitKeyValueRow("Top-up ID", topUp.id),
                                    KitKeyValueRow(strings.summaryAmount, formatRupees(topUp.amount)),
                                ),
                            )
                            val bannerMessage = if (isTerminalSuccess) tStrings.topUpSuccessBanner else topUp.message
                            bannerMessage?.let { msg ->
                                val severity = when (topUp.status) {
                                    AppGetPgTopUpResponseStatus.SUCCESS -> KitAlertSeverity.Success
                                    AppGetPgTopUpResponseStatus.PENDING -> KitAlertSeverity.Info
                                    else -> KitAlertSeverity.Error
                                }
                                KitAlertBanner(severity = severity, title = statusLabel, message = msg)
                            }
                            if (isTerminalSuccess) {
                                Row(
                                    horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
                                    modifier = Modifier.fillMaxWidth(),
                                ) {
                                    KitButton(
                                        label = tStrings.addMoreAction,
                                        onClick = onAddMore,
                                        variant = KitButtonVariant.Secondary,
                                        modifier = Modifier
                                            .weight(1f)
                                            .testTag("pg-add-funds-add-more"),
                                    )
                                    KitButton(
                                        label = strings.done,
                                        onClick = onBack,
                                        variant = KitButtonVariant.Primary,
                                        modifier = Modifier
                                            .weight(1f)
                                            .testTag("pg-add-funds-done"),
                                    )
                                }
                            } else {
                                KitButton(
                                    label = strings.checkStatus,
                                    onClick = onCheckStatus,
                                    loading = state.pollingStatus,
                                    variant = KitButtonVariant.Secondary,
                                    modifier = Modifier.fillMaxWidth().testTag("pg-add-funds-refresh-status"),
                                )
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

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun PgCreditRequestScreen(
    state: PgCreditUiState,
    agentCode: String?,
    onBack: () -> Unit,
    onSelectAccount: (String) -> Unit,
    onSelectMode: (AppListPgCreditAccountsResponseAccountsItemModesItem) -> Unit,
    onAmountChange: (String) -> Unit,
    onDepositDateChange: (String) -> Unit,
    onUtrChange: (String) -> Unit,
    onBranchNameChange: (String) -> Unit,
    onBranchCodeChange: (String) -> Unit,
    onRemarksChange: (String) -> Unit,
    onSlipPicked: (ByteArray, String, String) -> Unit,
    onClearSlip: () -> Unit,
    onSubmit: () -> Unit,
    onRefreshStatus: () -> Unit,
    onNewRequest: () -> Unit,
    onDismissOutcome: () -> Unit,
) {
    val colors = KitTheme.colors
    val strings = rememberPgStrings()
    val tStrings = rememberPgTransferStrings()
    val context = LocalContext.current
    val listState = rememberLazyListState()

    val amountFocus = remember { FocusRequester() }
    val dateFocus = remember { FocusRequester() }
    val utrFocus = remember { FocusRequester() }
    val branchNameFocus = remember { FocusRequester() }
    val branchCodeFocus = remember { FocusRequester() }

    val cameraLauncher = rememberLauncherForActivityResult(ActivityResultContracts.TakePicturePreview()) { bitmap ->
        if (bitmap != null) {
            val out = ByteArrayOutputStream()
            bitmap.compress(Bitmap.CompressFormat.JPEG, 85, out)
            onSlipPicked(out.toByteArray(), "image/jpeg", "camera-slip.jpg")
        }
    }
    val galleryLauncher = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri ->
        uri?.let { readSlipUri(context, it, onSlipPicked) }
    }
    val fileLauncher = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        uri?.let { readSlipUri(context, it, onSlipPicked) }
    }

    LaunchedEffect(state.validationErrorTick) {
        if (state.validationErrorTick == 0) return@LaunchedEffect
        val err = state.fieldErrors
        when {
            err.accountId != null || err.mode != null -> listState.animateScrollToItem(0)
            err.amount != null -> {
                listState.animateScrollToItem(1)
                runCatching { amountFocus.requestFocus() }
            }
            err.depositDate != null -> {
                listState.animateScrollToItem(1)
                runCatching { dateFocus.requestFocus() }
            }
            err.utr != null -> {
                listState.animateScrollToItem(1)
                runCatching { utrFocus.requestFocus() }
            }
            err.branchName != null -> {
                listState.animateScrollToItem(1)
                runCatching { branchNameFocus.requestFocus() }
            }
            err.branchCode != null -> {
                listState.animateScrollToItem(1)
                runCatching { branchCodeFocus.requestFocus() }
            }
            err.slip != null -> listState.animateScrollToItem(2)
        }
    }

    Scaffold(
        containerColor = colors.background,
        topBar = { PgPendingTopBar { KitTopAppBar(title = tStrings.pgCreditTitle, onBack = onBack) } },
    ) { padding ->
        LazyColumn(
            state = listState,
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .testTag("pg-credit-list"),
            contentPadding = PaddingValues(KitTheme.spacing.md),
            verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
        ) {
            if (state.loadingAccounts && state.accounts.isEmpty()) {
                item { KitSkeletonCard() }
                return@LazyColumn
            }

            val active = state.activeRequest
            if (active != null) {
                item {
                    KitCard(modifier = Modifier.fillMaxWidth().testTag("pg-credit-status-card")) {
                        Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm)) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(text = tStrings.creditStatusTitle, style = KitTheme.type.sectionTitle, color = colors.textPrimary)
                                val pillStatus = when (active.state) {
                                    AppGetPgCreditRequestResponseState.SUCCESS -> KitStatus.Success
                                    AppGetPgCreditRequestResponseState.PENDING -> KitStatus.Pending
                                    AppGetPgCreditRequestResponseState.FAILED -> KitStatus.Failed
                                }
                                KitStatusPill(label = active.state.name, status = pillStatus)
                            }
                            KitKeyValueList(
                                rows = listOfNotNull(
                                    KitKeyValueRow(strings.requestIdLabel, active.id),
                                    KitKeyValueRow(strings.bankNameLabel, "${active.account.bankName} (•••• ${active.account.accountLast4})"),
                                    KitKeyValueRow(tStrings.paymentModeLabel, active.mode.name),
                                    KitKeyValueRow(strings.summaryAmount, formatRupees(active.amount)),
                                    active.utr?.let { KitKeyValueRow(tStrings.utrLabel, it) },
                                    KitKeyValueRow(tStrings.depositDateLabel, active.depositDate),
                                    active.branchName?.let { KitKeyValueRow(tStrings.branchNameLabel, it) },
                                    active.branchCode?.let { KitKeyValueRow(tStrings.branchCodeLabel, it) },
                                ),
                            )
                            active.message?.let { msg ->
                                val severity = when (active.state) {
                                    AppGetPgCreditRequestResponseState.SUCCESS -> KitAlertSeverity.Success
                                    AppGetPgCreditRequestResponseState.PENDING -> KitAlertSeverity.Info
                                    AppGetPgCreditRequestResponseState.FAILED -> KitAlertSeverity.Error
                                }
                                KitAlertBanner(severity = severity, title = active.state.name, message = msg)
                            }
                            Row(horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm), modifier = Modifier.fillMaxWidth()) {
                                KitButton(
                                    label = strings.checkStatus,
                                    onClick = onRefreshStatus,
                                    loading = state.loadingStatus,
                                    variant = KitButtonVariant.Secondary,
                                    modifier = Modifier.weight(1f).testTag("pg-credit-refresh-status"),
                                )
                                KitButton(
                                    label = tStrings.creditRequestAction,
                                    onClick = onNewRequest,
                                    modifier = Modifier.weight(1f),
                                )
                            }
                        }
                    }
                }
                return@LazyColumn
            }

            // 0: Account & mode
            item {
                KitCard(modifier = Modifier.fillMaxWidth()) {
                    Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm)) {
                        KitSearchSelect(
                            label = tStrings.selectDepositAccountLabel,
                            placeholder = tStrings.selectDepositAccountLabel,
                            options = state.accounts,
                            selected = state.selectedAccount(),
                            onSelect = { onSelectAccount(it.id) },
                            optionLabel = { "${it.bankName} (•••• ${it.accountLast4})" },
                            error = state.fieldErrors.accountId,
                            modifier = Modifier.fillMaxWidth().testTag("pg-credit-account"),
                        )
                        val modes = state.selectedAccount()?.modes.orEmpty()
                        if (modes.isNotEmpty()) {
                            Text(text = tStrings.paymentModeLabel, style = KitTheme.type.small, color = colors.textPrimary)
                            KitSegmentedTabs(
                                tabs = modes,
                                selected = state.selectedMode ?: modes.first(),
                                onSelect = onSelectMode,
                                tabLabel = { it.label() },
                            )
                        }
                        state.fieldErrors.mode?.let { err ->
                            Text(text = err, style = KitTheme.type.small, color = colors.error)
                        }
                    }
                }
            }

            // 1: Deposit details
            item {
                KitCard(modifier = Modifier.fillMaxWidth()) {
                    Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm)) {
                        val limits = state.limits
                        val amtHint = if (limits != null) {
                            "${formatRupees(limits.minAmount)} – ${formatRupees(limits.maxAmount)}"
                        } else {
                            strings.amountPlaceholder
                        }
                        KitTextField(
                            value = state.amountInput,
                            onValueChange = onAmountChange,
                            label = strings.amountLabel,
                            placeholder = amtHint,
                            error = state.fieldErrors.amount,
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                            modifier = Modifier.fillMaxWidth().focusRequester(amountFocus).testTag("pg-credit-amount"),
                        )
                        KitTextField(
                            value = state.depositDateInput,
                            onValueChange = onDepositDateChange,
                            label = tStrings.depositDateLabel,
                            error = state.fieldErrors.depositDate,
                            modifier = Modifier.fillMaxWidth().focusRequester(dateFocus).testTag("pg-credit-date"),
                        )
                        KitTextField(
                            value = state.utrInput,
                            onValueChange = onUtrChange,
                            label = tStrings.utrLabel,
                            error = state.fieldErrors.utr,
                            modifier = Modifier.fillMaxWidth().focusRequester(utrFocus).testTag("pg-credit-utr"),
                        )
                        KitTextField(
                            value = state.branchNameInput,
                            onValueChange = onBranchNameChange,
                            label = tStrings.branchNameLabel,
                            error = state.fieldErrors.branchName,
                            modifier = Modifier.fillMaxWidth().focusRequester(branchNameFocus).testTag("pg-credit-branch-name"),
                        )
                        KitTextField(
                            value = state.branchCodeInput,
                            onValueChange = onBranchCodeChange,
                            label = tStrings.branchCodeLabel,
                            error = state.fieldErrors.branchCode,
                            modifier = Modifier.fillMaxWidth().focusRequester(branchCodeFocus).testTag("pg-credit-branch-code"),
                        )
                        KitTextField(
                            value = state.remarksInput,
                            onValueChange = onRemarksChange,
                            label = tStrings.remarksLabel,
                            error = state.fieldErrors.remarks,
                            modifier = Modifier.fillMaxWidth().testTag("pg-credit-remarks"),
                        )
                    }
                }
            }

            // 2: Slip & submit
            item {
                KitCard(modifier = Modifier.fillMaxWidth()) {
                    Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm)) {
                        Text(text = tStrings.slipLabel, style = KitTheme.type.small, color = colors.textPrimary)
                        FlowRow(horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm)) {
                            KitButton(
                                label = tStrings.pickFromGallery,
                                onClick = { galleryLauncher.launch("image/*") },
                                variant = KitButtonVariant.Secondary,
                                size = KitButtonSize.Sm,
                            )
                            KitButton(
                                label = tStrings.takePhoto,
                                onClick = { cameraLauncher.launch(null) },
                                variant = KitButtonVariant.Secondary,
                                size = KitButtonSize.Sm,
                            )
                            KitButton(
                                label = tStrings.pickFile,
                                onClick = { fileLauncher.launch(arrayOf("image/png", "image/jpeg")) },
                                variant = KitButtonVariant.Secondary,
                                size = KitButtonSize.Sm,
                            )
                        }
                        state.fieldErrors.slip?.let { err ->
                            Text(text = err, style = KitTheme.type.small, color = colors.error, modifier = Modifier.testTag("pg-credit-slip-error"))
                        }
                        state.slip?.let { slip ->
                            val bitmap = remember(slip) {
                                BitmapFactory.decodeByteArray(slip.bytes, 0, slip.bytes.size)?.asImageBitmap()
                            }
                            Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.xs)) {
                                Text(
                                    text = "${slip.fileName} (${slip.bytes.size / 1024} KB)",
                                    style = KitTheme.type.small,
                                    color = colors.textMuted,
                                )
                                if (bitmap != null) {
                                    Image(
                                        painter = BitmapPainter(bitmap),
                                        contentDescription = slip.fileName,
                                        contentScale = ContentScale.Fit,
                                        modifier = Modifier.fillMaxWidth().height(160.dp),
                                    )
                                }
                                KitButton(
                                    label = tStrings.removeSlip,
                                    onClick = onClearSlip,
                                    variant = KitButtonVariant.Text,
                                    size = KitButtonSize.Sm,
                                )
                            }
                        }
                        KitButton(
                            label = tStrings.submitCreditRequestAction,
                            onClick = onSubmit,
                            loading = state.submitting,
                            modifier = Modifier.fillMaxWidth().testTag("pg-credit-submit"),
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

private fun readSlipUri(
    context: Context,
    uri: Uri,
    onSlipPicked: (ByteArray, String, String) -> Unit,
) {
    val resolver = context.contentResolver
    val contentType = resolver.getType(uri)?.lowercase() ?: "image/jpeg"
    val fileName = resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { cursor ->
        if (cursor.moveToFirst()) cursor.getString(0) else null
    } ?: "slip.jpg"
    val bytes = resolver.openInputStream(uri)?.use { it.readBytes() } ?: return
    onSlipPicked(bytes, contentType, fileName)
}
