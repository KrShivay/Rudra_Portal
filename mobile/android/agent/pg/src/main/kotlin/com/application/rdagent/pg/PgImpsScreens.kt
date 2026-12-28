package com.application.rdagent.pg

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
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
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import com.application.rdagent.common.api.generated.AppListPgImpsBanksResponseItemsItem
import com.application.rdagent.common.ui.AgentOutcomeDialog
import com.application.rdagent.common.ui.MaskedBalance
import com.application.rdagent.common.ui.ReceiptScreen
import com.application.rdagent.common.ui.SupportDetails
import com.application.rdagent.common.ui.createReceiptImageUri
import com.application.rdagent.common.ui.formatRupees
import com.application.rdagent.common.ui.shareReceipt
import dev.rd.kit.ui.components.KitAlertBanner
import dev.rd.kit.ui.components.KitAlertSeverity
import dev.rd.kit.ui.components.KitButton
import dev.rd.kit.ui.components.KitButtonSize
import dev.rd.kit.ui.components.KitButtonVariant
import dev.rd.kit.ui.components.KitCard
import dev.rd.kit.ui.components.KitEmptyState
import dev.rd.kit.ui.components.KitKeyValueList
import dev.rd.kit.ui.components.KitKeyValueRow
import dev.rd.kit.ui.components.KitMaskedTextField
import dev.rd.kit.ui.components.KitSearchSelect
import dev.rd.kit.ui.components.KitSegmentedTabs
import dev.rd.kit.ui.components.KitSkeletonCard
import dev.rd.kit.ui.components.KitStatus
import dev.rd.kit.ui.components.KitStatusPill
import dev.rd.kit.ui.components.KitTextField
import dev.rd.kit.ui.components.KitTopAppBar
import dev.rd.kit.ui.theme.KitTheme

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun PgImpsScreen(
    state: PgImpsUiState,
    agentCode: String?,
    onBack: () -> Unit,
    onRefreshWallet: () -> Unit,
    onSenderMobileChange: (String) -> Unit,
    onLookupSender: () -> Unit,
    onChangeSender: () -> Unit,
    onSendViewOtp: () -> Unit,
    onViewOtpChange: (String) -> Unit,
    onVerifyViewOtp: () -> Unit,
    onRegFirstNameChange: (String) -> Unit,
    onRegLastNameChange: (String) -> Unit,
    onRegDobChange: (String) -> Unit,
    onRegGenderSelect: (PgImpsGender) -> Unit,
    onRegPincodeChange: (String) -> Unit,
    onLookupPincode: () -> Unit,
    onRegStateChange: (String) -> Unit,
    onRegDistrictChange: (String) -> Unit,
    onRegCityChange: (String) -> Unit,
    onRegAddress1Change: (String) -> Unit,
    onRegAddress2Change: (String) -> Unit,
    onRegDocTypeSelect: (PgImpsDocType) -> Unit,
    onRegDocNumberChange: (String) -> Unit,
    onRegisterSender: () -> Unit,
    onToggleAddBeneficiary: (Boolean) -> Unit,
    onSelectBank: (AppListPgImpsBanksResponseItemsItem) -> Unit,
    onBeneAccountChange: (String) -> Unit,
    onBeneIfscChange: (String) -> Unit,
    onBeneNicknameChange: (String) -> Unit,
    onQuotePennyDrop: () -> Unit,
    onVerifyPennyDrop: () -> Unit,
    onConfirmBeneficiary: () -> Unit,
    onDeactivateBeneficiary: (String) -> Unit,
    onSelectBeneficiary: (PgImpsBeneficiaryDto) -> Unit,
    onClearSelectedBeneficiary: () -> Unit,
    onTransferNicknameChange: (String) -> Unit,
    onTransferAmountChange: (String) -> Unit,
    onSetMerchantOtp: (Boolean) -> Unit,
    onQuoteTransfer: () -> Unit,
    onSendTransferOtp: () -> Unit,
    onTransferOtpChange: (String) -> Unit,
    onVerifyTransferOtp: () -> Unit,
    onSubmitTransfer: () -> Unit,
    onOpenRecentReceipt: (String) -> Unit,
    onDismissOutcome: () -> Unit,
) {
    val colors = KitTheme.colors
    val strings = rememberPgStrings()
    val tStrings = rememberPgTransferStrings()
    val listState = rememberLazyListState()

    val mobileFocus = remember { FocusRequester() }
    val firstNameFocus = remember { FocusRequester() }
    val beneAccountFocus = remember { FocusRequester() }
    val transferAmountFocus = remember { FocusRequester() }

    LaunchedEffect(state.validationErrorTick) {
        if (state.validationErrorTick == 0) return@LaunchedEffect
        val err = state.fieldErrors
        when {
            err.senderMobile != null -> {
                listState.animateScrollToItem(1)
                runCatching { mobileFocus.requestFocus() }
            }
            err.firstName != null || err.lastName != null || err.dob != null || err.pincode != null || err.address1 != null || err.documentNumber != null -> {
                listState.animateScrollToItem(2)
                runCatching { firstNameFocus.requestFocus() }
            }
            err.bank != null || err.accountNumber != null || err.ifsc != null || err.nickname != null -> {
                listState.animateScrollToItem(3)
                runCatching { beneAccountFocus.requestFocus() }
            }
            err.transferNickname != null || err.transferAmount != null -> {
                listState.animateScrollToItem(3)
                runCatching { transferAmountFocus.requestFocus() }
            }
        }
    }

    val title = if (state.service == PgImpsService.VENDOR_TRANSFER) tStrings.vendorTransferTitle else tStrings.dmpTitle

    Scaffold(
        containerColor = colors.background,
        topBar = { PgPendingTopBar {
            KitTopAppBar(title = title, onBack = onBack)
        } },
    ) { padding ->
        LazyColumn(
            state = listState,
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .testTag("pg-imps-list"),
            contentPadding = PaddingValues(KitTheme.spacing.md),
            verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
        ) {
            // 0: Wallet balance
            item {
                KitCard(modifier = Modifier.fillMaxWidth()) {
                    MaskedBalance(
                        amountPaise = state.walletBalancePaise,
                        onRefresh = onRefreshWallet,
                        refreshing = state.walletLoading,
                        label = strings.pgWalletLabel,
                        modifier = Modifier.testTag("pg-imps-wallet"),
                    )
                }
            }

            if (state.loadingConfig && state.transferConfig == null) {
                item { KitSkeletonCard() }
                return@LazyColumn
            }

            // 1: Sender lookup
            item {
                KitCard(modifier = Modifier.fillMaxWidth()) {
                    Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm)) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                text = tStrings.senderMobileLabel,
                                style = KitTheme.type.sectionTitle,
                                color = colors.textPrimary,
                            )
                            if (state.lookupState !is PgImpsLookupState.Idle) {
                                KitButton(
                                    label = tStrings.changeSender,
                                    onClick = onChangeSender,
                                    variant = KitButtonVariant.Text,
                                    size = KitButtonSize.Sm,
                                )
                            }
                        }
                        KitTextField(
                            value = state.senderMobileInput,
                            onValueChange = onSenderMobileChange,
                            label = tStrings.senderMobileLabel,
                            placeholder = strings.customerMobilePlaceholder,
                            error = state.fieldErrors.senderMobile,
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                            enabled = state.lookupState is PgImpsLookupState.Idle,
                            modifier = Modifier
                                .fillMaxWidth()
                                .focusRequester(mobileFocus)
                                .testTag("pg-imps-sender-mobile"),
                        )
                        if (state.lookupState is PgImpsLookupState.Idle) {
                            KitButton(
                                label = tStrings.senderLookupAction,
                                onClick = onLookupSender,
                                loading = state.lookingUpSender,
                                busyLabel = strings.checking,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .testTag("pg-imps-lookup-button"),
                            )
                        }
                    }
                }
            }

            // 2: Lookup outcome branch
            when (val lookup = state.lookupState) {
                PgImpsLookupState.Idle -> Unit
                PgImpsLookupState.OtpRequired -> {
                    item {
                        KitCard(modifier = Modifier.fillMaxWidth().testTag("pg-imps-view-otp-card")) {
                            Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm)) {
                                KitAlertBanner(
                                    severity = KitAlertSeverity.Info,
                                    title = strings.otpRequiredBadge,
                                    message = tStrings.viewOtpHint,
                                )
                                KitButton(
                                    label = strings.sendOtp,
                                    onClick = onSendViewOtp,
                                    loading = state.sendingViewOtp,
                                    variant = KitButtonVariant.Secondary,
                                    modifier = Modifier.fillMaxWidth().testTag("pg-imps-send-view-otp"),
                                )
                                if (state.viewOtpRef != null) {
                                    KitTextField(
                                        value = state.viewOtpInput,
                                        onValueChange = onViewOtpChange,
                                        label = strings.otpLabel,
                                        placeholder = strings.otpPlaceholder,
                                        error = state.fieldErrors.viewOtp,
                                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                        modifier = Modifier.fillMaxWidth().testTag("pg-imps-view-otp-input"),
                                    )
                                    KitButton(
                                        label = strings.verifyOtp,
                                        onClick = onVerifyViewOtp,
                                        loading = state.verifyingViewOtp,
                                        modifier = Modifier.fillMaxWidth().testTag("pg-imps-verify-view-otp"),
                                    )
                                }
                            }
                        }
                    }
                }

                PgImpsLookupState.RegistrationRequired -> {
                    item {
                        KitCard(modifier = Modifier.fillMaxWidth().testTag("pg-imps-register-card")) {
                            Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm)) {
                                Text(
                                    text = tStrings.registerSenderTitle,
                                    style = KitTheme.type.sectionTitle,
                                    color = colors.textPrimary,
                                )
                                KitTextField(
                                    value = state.regFirstName,
                                    onValueChange = onRegFirstNameChange,
                                    label = tStrings.firstNameLabel,
                                    error = state.fieldErrors.firstName,
                                    modifier = Modifier.fillMaxWidth().focusRequester(firstNameFocus).testTag("pg-imps-reg-first-name"),
                                )
                                KitTextField(
                                    value = state.regLastName,
                                    onValueChange = onRegLastNameChange,
                                    label = tStrings.lastNameLabel,
                                    error = state.fieldErrors.lastName,
                                    modifier = Modifier.fillMaxWidth().testTag("pg-imps-reg-last-name"),
                                )
                                KitTextField(
                                    value = state.regDob,
                                    onValueChange = onRegDobChange,
                                    label = tStrings.dobLabel,
                                    placeholder = tStrings.dobPlaceholder,
                                    error = state.fieldErrors.dob,
                                    modifier = Modifier.fillMaxWidth().testTag("pg-imps-reg-dob"),
                                )
                                Text(text = tStrings.genderLabel, style = KitTheme.type.small, color = colors.textPrimary)
                                val genders = PgImpsGender.entries
                                KitSegmentedTabs(
                                    tabs = genders,
                                    selected = state.regGender,
                                    onSelect = onRegGenderSelect,
                                    tabLabel = {
                                        when (it) {
                                            PgImpsGender.MALE -> tStrings.genderMale
                                            PgImpsGender.FEMALE -> tStrings.genderFemale
                                            PgImpsGender.OTHER -> tStrings.genderOther
                                        }
                                    },
                                )
                                Row(
                                    horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
                                    verticalAlignment = Alignment.Bottom,
                                    modifier = Modifier.fillMaxWidth(),
                                ) {
                                    KitTextField(
                                        value = state.regPincode,
                                        onValueChange = onRegPincodeChange,
                                        label = tStrings.pincodeLabel,
                                        error = state.fieldErrors.pincode,
                                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                        modifier = Modifier.weight(1f).testTag("pg-imps-reg-pincode"),
                                    )
                                    KitButton(
                                        label = tStrings.lookupPincode,
                                        onClick = onLookupPincode,
                                        loading = state.lookingUpPincode,
                                        variant = KitButtonVariant.Secondary,
                                        size = KitButtonSize.Sm,
                                        modifier = Modifier.testTag("pg-imps-reg-pincode-lookup"),
                                    )
                                }
                                KitTextField(
                                    value = state.regStateName,
                                    onValueChange = onRegStateChange,
                                    label = tStrings.stateLabel,
                                    error = state.fieldErrors.stateName,
                                    modifier = Modifier.fillMaxWidth().testTag("pg-imps-reg-state"),
                                )
                                KitTextField(
                                    value = state.regDistrict,
                                    onValueChange = onRegDistrictChange,
                                    label = tStrings.districtLabel,
                                    error = state.fieldErrors.district,
                                    modifier = Modifier.fillMaxWidth().testTag("pg-imps-reg-district"),
                                )
                                if (state.regTehsils.isNotEmpty()) {
                                    KitSearchSelect(
                                        label = tStrings.cityLabel,
                                        placeholder = tStrings.cityLabel,
                                        options = state.regTehsils,
                                        selected = state.regCity.takeIf { it in state.regTehsils },
                                        onSelect = onRegCityChange,
                                        optionLabel = { it },
                                        error = state.fieldErrors.city,
                                        modifier = Modifier.fillMaxWidth(),
                                    )
                                } else {
                                    KitTextField(
                                        value = state.regCity,
                                        onValueChange = onRegCityChange,
                                        label = tStrings.cityLabel,
                                        error = state.fieldErrors.city,
                                        modifier = Modifier.fillMaxWidth().testTag("pg-imps-reg-city"),
                                    )
                                }
                                KitTextField(
                                    value = state.regAddress1,
                                    onValueChange = onRegAddress1Change,
                                    label = tStrings.address1Label,
                                    error = state.fieldErrors.address1,
                                    modifier = Modifier.fillMaxWidth().testTag("pg-imps-reg-addr1"),
                                )
                                KitTextField(
                                    value = state.regAddress2,
                                    onValueChange = onRegAddress2Change,
                                    label = tStrings.address2Label,
                                    modifier = Modifier.fillMaxWidth(),
                                )
                                Text(text = tStrings.documentTypeLabel, style = KitTheme.type.small, color = colors.textPrimary)
                                val docs = PgImpsDocType.entries
                                KitSegmentedTabs(
                                    tabs = docs,
                                    selected = state.regDocType,
                                    onSelect = onRegDocTypeSelect,
                                    tabLabel = { if (it == PgImpsDocType.AADHAAR) tStrings.docAadhaar else tStrings.docVoterId },
                                )
                                if (state.regDocType == PgImpsDocType.AADHAAR) {
                                    KitMaskedTextField(
                                        value = state.regDocNumber,
                                        onValueChange = onRegDocNumberChange,
                                        label = tStrings.documentNumberLabel,
                                        error = state.fieldErrors.documentNumber,
                                        maxLength = 12,
                                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
                                        resetKey = state.regDocType,
                                        modifier = Modifier.fillMaxWidth().testTag("pg-imps-reg-doc-number"),
                                    )
                                } else {
                                    KitTextField(
                                        value = state.regDocNumber,
                                        onValueChange = onRegDocNumberChange,
                                        label = tStrings.documentNumberLabel,
                                        error = state.fieldErrors.documentNumber,
                                        modifier = Modifier.fillMaxWidth().testTag("pg-imps-reg-doc-number"),
                                    )
                                }
                                KitButton(
                                    label = tStrings.registerSenderAction,
                                    onClick = onRegisterSender,
                                    loading = state.registeringSender,
                                    modifier = Modifier.fillMaxWidth().testTag("pg-imps-reg-submit"),
                                )
                            }
                        }
                    }
                }

                is PgImpsLookupState.Found -> {
                    // Sender summary
                    item {
                        KitCard(modifier = Modifier.fillMaxWidth().testTag("pg-imps-sender-summary")) {
                            Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.xs)) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Text(text = lookup.name, style = KitTheme.type.sectionTitle, color = colors.textPrimary)
                                    KitStatusPill(
                                        label = "${lookup.profile.documentType.uppercase()} ••••${lookup.profile.idLast4}",
                                        status = KitStatus.Success,
                                    )
                                }
                                KitKeyValueList(
                                    rows = listOf(
                                        KitKeyValueRow(tStrings.dailyLimitLabel, formatRupees(lookup.dailyLimit)),
                                        KitKeyValueRow(tStrings.remainingDailyLimitLabel, formatRupees(lookup.remainingDailyLimit)),
                                    ),
                                )
                            }
                        }
                    }

                    // 3: Beneficiaries + Add Beneficiary + Transfer
                    item {
                        KitCard(modifier = Modifier.fillMaxWidth()) {
                            Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm)) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Text(text = tStrings.beneficiariesTitle, style = KitTheme.type.sectionTitle, color = colors.textPrimary)
                                    KitButton(
                                        label = if (state.showAddBeneficiary) strings.cancel else tStrings.addBeneficiaryTitle,
                                        onClick = { onToggleAddBeneficiary(!state.showAddBeneficiary) },
                                        variant = KitButtonVariant.Secondary,
                                        size = KitButtonSize.Sm,
                                        modifier = Modifier.testTag("pg-imps-toggle-add-bene"),
                                    )
                                }

                                if (state.showAddBeneficiary) {
                                    Column(
                                        verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
                                        modifier = Modifier.testTag("pg-imps-add-bene-form"),
                                    ) {
                                        KitSearchSelect(
                                            label = tStrings.selectBankLabel,
                                            placeholder = tStrings.selectBankLabel,
                                            options = state.banks,
                                            selected = state.selectedBank,
                                            onSelect = onSelectBank,
                                            optionLabel = { it.bankName },
                                            error = state.fieldErrors.bank,
                                            modifier = Modifier.fillMaxWidth().testTag("pg-imps-bene-bank"),
                                        )
                                        KitTextField(
                                            value = state.beneAccountNumber,
                                            onValueChange = onBeneAccountChange,
                                            label = strings.accountNumberLabel,
                                            placeholder = strings.accountNumberPlaceholder,
                                            error = state.fieldErrors.accountNumber,
                                            modifier = Modifier.fillMaxWidth().focusRequester(beneAccountFocus).testTag("pg-imps-bene-account"),
                                        )
                                        KitTextField(
                                            value = state.beneIfsc,
                                            onValueChange = onBeneIfscChange,
                                            label = strings.ifscLabel,
                                            placeholder = strings.ifscPlaceholder,
                                            error = state.fieldErrors.ifsc,
                                            modifier = Modifier.fillMaxWidth().testTag("pg-imps-bene-ifsc"),
                                        )
                                        KitTextField(
                                            value = state.beneNickname,
                                            onValueChange = onBeneNicknameChange,
                                            label = tStrings.nicknameLabel,
                                            placeholder = tStrings.nicknamePlaceholder,
                                            error = state.fieldErrors.nickname,
                                            modifier = Modifier.fillMaxWidth().testTag("pg-imps-bene-nickname"),
                                        )

                                        if (state.pennyDropResult != null) {
                                            KitAlertBanner(
                                                severity = KitAlertSeverity.Success,
                                                title = strings.pennyDropPreviewTitle,
                                                message = "${tStrings.verifiedHolderLabel}: ${state.pennyDropResult.holderName}",
                                                modifier = Modifier.testTag("pg-imps-penny-verified"),
                                            )
                                            KitButton(
                                                label = tStrings.confirmSaveBeneficiary,
                                                onClick = onConfirmBeneficiary,
                                                loading = state.confirmingBeneficiary,
                                                modifier = Modifier.fillMaxWidth().testTag("pg-imps-confirm-bene"),
                                            )
                                        } else if (state.pennyDropQuote != null) {
                                            KitKeyValueList(
                                                rows = listOf(
                                                    KitKeyValueRow(strings.serviceFeeLabel, formatRupees(state.pennyDropQuote.fee)),
                                                    KitKeyValueRow(strings.gstLabel, formatRupees(state.pennyDropQuote.gst)),
                                                    KitKeyValueRow(strings.totalChargesLabel, formatRupees(state.pennyDropQuote.totalCharges)),
                                                ),
                                            )
                                            KitButton(
                                                label = tStrings.pennyDropFeeConfirmTitle,
                                                onClick = onVerifyPennyDrop,
                                                loading = state.verifyingPennyDrop,
                                                modifier = Modifier.fillMaxWidth().testTag("pg-imps-verify-penny-drop"),
                                            )
                                        } else {
                                            KitButton(
                                                label = tStrings.verifyPennyDropFee,
                                                onClick = onQuotePennyDrop,
                                                loading = state.quotingPennyDrop,
                                                modifier = Modifier.fillMaxWidth().testTag("pg-imps-quote-penny-drop"),
                                            )
                                        }
                                    }
                                }

                                val activeBenes = lookup.beneficiaries.filter { it.status == "active" }
                                if (activeBenes.isEmpty()) {
                                    Text(
                                        text = tStrings.noBeneficiaries,
                                        style = KitTheme.type.small,
                                        color = colors.textMuted,
                                    )
                                } else {
                                    KitSearchSelect(
                                        label = tStrings.beneficiariesTitle,
                                        options = activeBenes,
                                        selected = state.selectedBeneficiary,
                                        onSelect = onSelectBeneficiary,
                                        optionLabel = { "${it.nickname} (${it.holderName})" },
                                        optionSubtitle = { "${it.bankName} · ${it.accountNumber} · ${it.ifsc}" },
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .testTag("pg-imps-bene-select"),
                                    )
                                }
                            }
                        }
                    }

                    // Transfer panel for selected beneficiary
                    val selectedBene = state.selectedBeneficiary
                    if (selectedBene != null) {
                        item {
                            KitCard(modifier = Modifier.fillMaxWidth().testTag("pg-imps-transfer-card")) {
                                Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm)) {
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        Column(modifier = Modifier.weight(1f)) {
                                            Text(
                                                text = "${tStrings.impsTransferTitle}: ${selectedBene.holderName}",
                                                style = KitTheme.type.sectionTitle,
                                                color = colors.textPrimary,
                                            )
                                            Text(
                                                text = "${selectedBene.bankName} · ${selectedBene.accountNumber} · ${selectedBene.ifsc}",
                                                style = KitTheme.type.small,
                                                color = colors.textMuted,
                                            )
                                        }
                                        KitButton(
                                            label = strings.cancel,
                                            onClick = onClearSelectedBeneficiary,
                                            variant = KitButtonVariant.Text,
                                            size = KitButtonSize.Sm,
                                        )
                                    }
                                    KitButton(
                                        label = strings.deactivateAction,
                                        onClick = { onDeactivateBeneficiary(selectedBene.id) },
                                        loading = state.deactivatingBeneficiaryId == selectedBene.id,
                                        variant = KitButtonVariant.Secondary,
                                        size = KitButtonSize.Sm,
                                        modifier = Modifier.testTag("pg-imps-deactivate-bene"),
                                    )
                                    KitTextField(
                                        value = state.transferNickname,
                                        onValueChange = onTransferNicknameChange,
                                        label = tStrings.nicknameLabel,
                                        error = state.fieldErrors.transferNickname,
                                        modifier = Modifier.fillMaxWidth(),
                                    )
                                    val minAmt = state.transferConfig?.imps?.minAmount ?: 0L
                                    val maxAmt = minOf(state.transferConfig?.imps?.maxAmount ?: Long.MAX_VALUE, lookup.remainingDailyLimit)
                                    KitTextField(
                                        value = state.transferAmountInput,
                                        onValueChange = onTransferAmountChange,
                                        label = strings.amountLabel,
                                        placeholder = "${formatRupees(minAmt)} – ${formatRupees(maxAmt)}",
                                        error = state.fieldErrors.transferAmount,
                                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .focusRequester(transferAmountFocus)
                                            .testTag("pg-imps-transfer-amount"),
                                    )
                                    Text(text = tStrings.otpAudienceLabel, style = KitTheme.type.small, color = colors.textPrimary)
                                    KitSegmentedTabs(
                                        tabs = listOf(false, true),
                                        selected = state.isMerchantOtp,
                                        onSelect = onSetMerchantOtp,
                                        tabLabel = { if (it) tStrings.merchantOtpLabel else tStrings.customerOtpLabel },
                                    )
                                    KitButton(
                                        label = tStrings.quoteImpsAction,
                                        onClick = onQuoteTransfer,
                                        loading = state.quotingTransfer,
                                        variant = KitButtonVariant.Secondary,
                                        modifier = Modifier.fillMaxWidth().testTag("pg-imps-quote-transfer"),
                                    )

                                    val quote = state.transferQuote
                                    if (quote != null) {
                                        KitKeyValueList(
                                            rows = listOf(
                                                KitKeyValueRow(strings.summaryAmount, formatRupees(quote.amount)),
                                                KitKeyValueRow(strings.serviceFeeLabel, formatRupees(quote.fee)),
                                                KitKeyValueRow(strings.gstLabel, formatRupees(quote.gst)),
                                                KitKeyValueRow(strings.totalChargesLabel, formatRupees(quote.totalCharges)),
                                                KitKeyValueRow(strings.walletDebitLabel, formatRupees(quote.debitAmount)),
                                            ),
                                        )
                                        if (state.transferOtpVerifiedRef == null) {
                                            KitButton(
                                                label = tStrings.sendTransferOtp,
                                                onClick = onSendTransferOtp,
                                                loading = state.sendingTransferOtp,
                                                variant = KitButtonVariant.Secondary,
                                                modifier = Modifier.fillMaxWidth().testTag("pg-imps-send-transfer-otp"),
                                            )
                                            if (state.transferOtpRef != null) {
                                                KitTextField(
                                                    value = state.transferOtpInput,
                                                    onValueChange = onTransferOtpChange,
                                                    label = strings.otpLabel,
                                                    placeholder = strings.otpPlaceholder,
                                                    error = state.fieldErrors.transferOtp,
                                                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                                    modifier = Modifier.fillMaxWidth().testTag("pg-imps-transfer-otp-input"),
                                                )
                                                KitButton(
                                                    label = tStrings.verifyTransferOtp,
                                                    onClick = onVerifyTransferOtp,
                                                    loading = state.verifyingTransferOtp,
                                                    modifier = Modifier.fillMaxWidth().testTag("pg-imps-verify-transfer-otp"),
                                                )
                                            }
                                        } else {
                                            KitButton(
                                                label = tStrings.confirmTransferAction,
                                                onClick = onSubmitTransfer,
                                                loading = state.submittingTransfer,
                                                modifier = Modifier.fillMaxWidth().testTag("pg-imps-submit-transfer"),
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }

            // 4: Last 5 successes
            item {
                KitCard(modifier = Modifier.fillMaxWidth()) {
                    Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm)) {
                        Text(text = tStrings.recentTransfersTitle, style = KitTheme.type.sectionTitle, color = colors.textPrimary)
                        if (state.recentTransfers.isEmpty()) {
                            Text(text = tStrings.noRecentTransfers, style = KitTheme.type.small, color = colors.textMuted)
                        } else {
                            state.recentTransfers.forEach { tx ->
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(
                                            text = "${tx.nickname} · ${formatRupees(tx.amount)}",
                                            style = KitTheme.type.body.copy(fontWeight = FontWeight.Medium),
                                            color = colors.textPrimary,
                                        )
                                        Text(
                                            text = "${tx.beneficiary.bankName} · ${tx.mobile}",
                                            style = KitTheme.type.small,
                                            color = colors.textMuted,
                                        )
                                    }
                                    KitButton(
                                        label = strings.viewReceipt,
                                        onClick = { onOpenRecentReceipt(tx.id) },
                                        variant = KitButtonVariant.Text,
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
fun PgTransferReceiptScreen(
    receipt: com.application.rdagent.common.ui.ReceiptModel?,
    title: String,
    onDone: () -> Unit,
    onRaiseComplaint: ((String?) -> Unit)? = null,
) {
    val context = LocalContext.current
    val strings = rememberPgStrings()
    val tStrings = rememberPgTransferStrings()

    Scaffold(
        containerColor = KitTheme.colors.background,
        topBar = { KitTopAppBar(title = title, onBack = onDone) },
    ) { padding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .padding(KitTheme.spacing.md),
            verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
        ) {
            if (receipt == null) {
                KitEmptyState(title = title, description = strings.noReportRows, actionLabel = strings.back, onAction = onDone)
            } else {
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
        }
    }
}
