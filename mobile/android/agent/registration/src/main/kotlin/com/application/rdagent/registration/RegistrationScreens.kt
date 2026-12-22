package com.application.rdagent.registration

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.application.rdagent.common.api.generated.AppListRegistrationsResponseItemsItem
import com.application.rdagent.common.api.generated.AppListRegistrationsResponseItemsItemStatus as ListStatus
import dev.rd.kit.ui.components.KitAlertBanner
import dev.rd.kit.ui.components.KitAlertSeverity
import dev.rd.kit.ui.components.KitButton
import dev.rd.kit.ui.components.KitButtonVariant
import dev.rd.kit.ui.components.KitCard
import dev.rd.kit.ui.components.KitCheckbox
import dev.rd.kit.ui.components.KitDigitInput
import dev.rd.kit.ui.components.KitEmptyState
import dev.rd.kit.ui.components.KitErrorState
import dev.rd.kit.ui.components.KitFormFocusState
import dev.rd.kit.ui.components.KitMaskedTextField
import dev.rd.kit.ui.components.KitMultiSelectChips
import dev.rd.kit.ui.components.KitRadioGroup
import dev.rd.kit.ui.components.KitScrollToFirstErrorEffect
import dev.rd.kit.ui.components.KitSelect
import dev.rd.kit.ui.components.KitStatus
import dev.rd.kit.ui.components.KitStatusPill
import dev.rd.kit.ui.components.KitSwitch
import dev.rd.kit.ui.components.KitTextField
import dev.rd.kit.ui.components.KitTopAppBar
import dev.rd.kit.ui.components.kitFormField
import dev.rd.kit.ui.components.rememberKitFormFocusState
import dev.rd.kit.ui.theme.KitTheme
import kotlinx.coroutines.delay

internal fun optionTitle(item: AppListRegistrationsResponseItemsItem, lang: String): String =
    item.title?.let { if (lang.equals("hi", true)) it.hi else it.en }?.takeIf { it.isNotBlank() }
        ?: RegistrationStrings.codeText(item.titleCode, lang)
        ?: RegistrationStrings.optionFallbackTitle(item.option)

private fun ListStatus.pill(): KitStatus = when (this) {
    ListStatus.ACTIVE -> KitStatus.Success
    ListStatus.PENDING_REVIEW -> KitStatus.Pending
    ListStatus.REJECTED -> KitStatus.Failed
    ListStatus.IN_PROGRESS -> KitStatus.Info
    ListStatus.NOT_STARTED -> KitStatus.Neutral
}

@Composable
internal fun RegistrationListScreen(
    state: RegistrationListUiState,
    lang: String,
    onBack: () -> Unit,
    onOpen: (String) -> Unit,
    onReload: () -> Unit,
) {
    val colors = KitTheme.colors
    Column(modifier = Modifier.fillMaxSize().testTag("registration-list")) {
        KitTopAppBar(title = RegistrationStrings.title(lang), onBack = onBack)
        Box(modifier = Modifier.fillMaxSize()) {
            when {
                state.loading -> LoadingBox(lang)
                state.error != null && state.items.isEmpty() -> KitErrorState(
                    title = RegistrationStrings.loadErrorTitle(lang),
                    message = state.error,
                    retryLabel = RegistrationStrings.tryAgain(lang),
                    onRetry = onReload,
                    modifier = Modifier.padding(16.dp).testTag("registration-list-error"),
                )
                state.items.isEmpty() -> KitEmptyState(
                    title = RegistrationStrings.emptyTitle(lang),
                    description = RegistrationStrings.emptyBody(lang),
                    modifier = Modifier.padding(16.dp).testTag("registration-list-empty"),
                )
                else -> Column(
                    modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    state.error?.let { KitAlertBanner(KitAlertSeverity.Error, it) }
                    state.items.forEach { item ->
                        RegistrationOptionCard(item, lang, onOpen)
                    }
                }
            }
        }
    }
}

@Composable
private fun RegistrationOptionCard(
    item: AppListRegistrationsResponseItemsItem,
    lang: String,
    onOpen: (String) -> Unit,
) {
    val colors = KitTheme.colors
    val actionLabel = when (item.status) {
        ListStatus.NOT_STARTED -> RegistrationStrings.open(lang)
        ListStatus.IN_PROGRESS -> RegistrationStrings.continueRegistration(lang)
        else -> RegistrationStrings.view(lang)
    }
    KitCard(modifier = Modifier.testTag("registration-option-${item.option}-card")) {
        // Only the header row is one tap target, so the buttons below keep their own tags.
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clickable { onOpen(item.option) }
                .testTag("registration-option-${item.option}"),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = optionTitle(item, lang),
                style = KitTheme.type.sectionTitle,
                color = colors.textPrimary,
                modifier = Modifier.weight(1f),
            )
            KitStatusPill(
                status = item.status.pill(),
                label = RegistrationStrings.statusLabel(item.status, lang),
            )
        }
        RegistrationStrings.codeText(item.reasonCode, lang)?.let { reason ->
            Text(
                text = reason,
                style = KitTheme.type.body,
                color = colors.textSecondary,
                modifier = Modifier.testTag("registration-option-${item.option}-reason"),
            )
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            KitButton(
                label = actionLabel,
                onClick = { onOpen(item.option) },
                variant = if (item.retryAllowed) KitButtonVariant.Secondary else KitButtonVariant.Primary,
                modifier = Modifier.testTag("registration-option-${item.option}-open"),
            )
            if (item.retryAllowed) {
                KitButton(
                    label = RegistrationStrings.retry(lang),
                    onClick = { onOpen(item.option) },
                    modifier = Modifier.testTag("registration-option-${item.option}-retry"),
                )
            }
        }
    }
}

@Composable
private fun LoadingBox(lang: String) {
    Box(
        modifier = Modifier.fillMaxSize().testTag("registration-loading"),
        contentAlignment = Alignment.Center,
    ) {
        Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(8.dp)) {
            CircularProgressIndicator(color = KitTheme.colors.primary)
            Text(RegistrationStrings.loading(lang), style = KitTheme.type.body, color = KitTheme.colors.textSecondary)
        }
    }
}

internal class RegistrationFlowActions(
    val onBack: () -> Unit,
    val onReload: () -> Unit,
    val onValueChange: (String, Any) -> Unit,
    val onSubmitForm: () -> Unit,
    val onOtpChange: (String) -> Unit,
    val onVerifyOtp: () -> Unit,
    val onResendOtp: () -> Unit,
    val onCapture: () -> Unit,
    val onInfoAction: () -> Unit,
    val onBackToList: () -> Unit,
)

@Composable
internal fun RegistrationFlowScreen(
    option: String,
    title: String,
    state: RegistrationFlowUiState,
    lang: String,
    actions: RegistrationFlowActions,
    nowMs: () -> Long = System::currentTimeMillis,
) {
    val step = state.step
    Column(modifier = Modifier.fillMaxSize().testTag("registration-$option-screen")) {
        KitTopAppBar(title = title, onBack = actions.onBack)
        Box(modifier = Modifier.fillMaxSize()) {
            when {
                step == null && state.loading -> LoadingBox(lang)
                step == null -> KitErrorState(
                    title = RegistrationStrings.loadErrorTitle(lang),
                    message = state.error ?: RegistrationStrings.tryAgain(lang),
                    retryLabel = RegistrationStrings.tryAgain(lang),
                    onRetry = actions.onReload,
                    modifier = Modifier.padding(16.dp).testTag("registration-$option-load-error"),
                )
                else -> StepContent(option, step, state, lang, actions, nowMs)
            }
        }
    }
}

@Composable
private fun StepContent(
    option: String,
    step: RegistrationStep,
    state: RegistrationFlowUiState,
    lang: String,
    actions: RegistrationFlowActions,
    nowMs: () -> Long,
) {
    val formKeys = (step as? RegistrationStep.Form)?.fields?.map { it.key }.orEmpty()
    val focus = rememberKitFormFocusState(*formKeys.toTypedArray())
    KitScrollToFirstErrorEffect(errors = state.fieldErrors, formState = focus)
    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        state.notice?.let {
            KitAlertBanner(KitAlertSeverity.Info, it, modifier = Modifier.testTag("registration-$option-notice"))
        }
        state.error?.let {
            KitAlertBanner(KitAlertSeverity.Error, it, modifier = Modifier.testTag("registration-$option-error"))
        }
        when (step) {
            is RegistrationStep.Form -> FormStep(option, step, state, lang, focus, actions)
            is RegistrationStep.Otp -> OtpStep(option, step, state, lang, actions, nowMs)
            is RegistrationStep.Biometric -> BiometricStep(option, step, state, lang, actions)
            is RegistrationStep.Info -> InfoStep(option, step, state, lang, actions)
            is RegistrationStep.Done -> DoneStep(option, step, lang, actions)
            is RegistrationStep.Unsupported -> KitAlertBanner(
                KitAlertSeverity.Warning,
                RegistrationStrings.unsupportedStep(lang),
                modifier = Modifier.testTag("registration-$option-unsupported"),
            )
        }
    }
}

// --- form ---

@Composable
private fun FormStep(
    option: String,
    step: RegistrationStep.Form,
    state: RegistrationFlowUiState,
    lang: String,
    focus: KitFormFocusState,
    actions: RegistrationFlowActions,
) {
    val busy = state.submitting
    step.fields.forEach { field ->
        if (!RegistrationForm.isVisible(field, state.values)) return@forEach
        FieldInput(
            option = option,
            field = field,
            step = step,
            values = state.values,
            error = state.fieldErrors[field.key],
            lang = lang,
            focus = focus,
            enabled = !busy && RegistrationForm.isEnabled(field, state.values),
            onChange = { actions.onValueChange(field.key, it) },
        )
    }
    KitButton(
        label = RegistrationStrings.formContinue(lang),
        onClick = actions.onSubmitForm,
        loading = busy,
        modifier = Modifier.fillMaxWidth().testTag("registration-$option-submit"),
    )
}

@Composable
private fun FieldInput(
    option: String,
    field: RegField,
    step: RegistrationStep.Form,
    values: FormValues,
    error: String?,
    lang: String,
    focus: KitFormFocusState,
    enabled: Boolean,
    onChange: (Any) -> Unit,
) {
    val hi = step.hi
    val label = RegistrationForm.text(field.label, hi, lang) ?: field.key
    val placeholder = RegistrationForm.text(field.placeholder, hi, lang)
    val help = RegistrationForm.text(field.help, hi, lang)
    val tag = "registration-$option-${field.key}"
    val colors = KitTheme.colors
    val text = values[field.key] as? String ?: ""
    fun textField(
        keyboard: KeyboardOptions = KeyboardOptions.Default,
        maxLength: Int? = null,
        singleLine: Boolean = true,
        transform: (String) -> String = { it },
        hint: String? = placeholder,
    ) = @Composable {
        KitTextField(
            value = text,
            onValueChange = { onChange(transform(it)) },
            label = label,
            placeholder = hint,
            helperText = help,
            error = error,
            maxLength = maxLength,
            showCounter = false,
            enabled = enabled,
            singleLine = singleLine,
            keyboardOptions = keyboard,
            modifier = Modifier.kitFormField(focus, field.key).testTag(tag),
        )
    }
    when (field.type) {
        "sectionHeader" -> Text(
            label,
            style = KitTheme.type.sectionTitle,
            color = colors.textPrimary,
            modifier = Modifier.testTag(tag),
        )
        "infoBanner" -> KitAlertBanner(KitAlertSeverity.Info, label, modifier = Modifier.testTag(tag))
        "divider" -> dev.rd.kit.ui.components.KitDivider(modifier = Modifier.testTag(tag))
        "aadhaar" -> KitMaskedTextField(
            value = text,
            onValueChange = { onChange(it.filter(Char::isDigit).take(12)) },
            label = label,
            placeholder = placeholder,
            helperText = help ?: RegistrationStrings.maskedAadhaarHint(lang),
            error = error,
            maxLength = 12,
            enabled = enabled,
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
            resetKey = step.stepId,
            modifier = Modifier.kitFormField(focus, field.key).testTag(tag),
        )
        "mobile" -> textField(KeyboardOptions(keyboardType = KeyboardType.Phone), 10, transform = { it.filter(Char::isDigit).take(10) })()
        "pincode" -> textField(KeyboardOptions(keyboardType = KeyboardType.Number), 6, transform = { it.filter(Char::isDigit).take(6) })()
        "number", "amount" -> textField(
            KeyboardOptions(keyboardType = KeyboardType.Decimal),
            transform = { raw -> sanitizeDecimal(raw) },
        )()
        "email" -> textField(KeyboardOptions(keyboardType = KeyboardType.Email))()
        "pan" -> textField(
            KeyboardOptions(capitalization = KeyboardCapitalization.Characters),
            10,
            transform = { it.uppercase().take(10) },
        )()
        "ifsc" -> textField(
            KeyboardOptions(capitalization = KeyboardCapitalization.Characters),
            11,
            transform = { it.uppercase().take(11) },
        )()
        "date" -> textField(
            KeyboardOptions(keyboardType = KeyboardType.Number),
            10,
            transform = { it.filter { c -> c.isDigit() || c == '-' }.take(10) },
            hint = placeholder ?: RegistrationStrings.dateHint(lang),
        )()
        "multiline" -> textField(singleLine = false)()
        "text" -> textField()()
        "select" -> KitSelect(
            label = label,
            options = field.options,
            selected = field.options.firstOrNull { it.value == text },
            onSelect = { onChange(it.value) },
            optionLabel = { RegistrationForm.text(it.label, hi, lang) ?: it.value },
            placeholder = placeholder ?: RegistrationStrings.selectPlaceholder(lang),
            error = error,
            helperText = help,
            enabled = enabled,
            modifier = Modifier.kitFormField(focus, field.key, focusable = false).testTag(tag),
        )
        "radio" -> LabeledGroup(label, help, error, tag, focus, field.key) {
            KitRadioGroup(
                options = field.options,
                selected = field.options.firstOrNull { it.value == text },
                onSelect = { onChange(it.value) },
                optionLabel = { RegistrationForm.text(it.label, hi, lang) ?: it.value },
                enabled = enabled,
                optionTestTag = { "$tag-${it.value}" },
            )
        }
        "multiselect" -> {
            val chosen = (values[field.key] as? List<*>)?.filterIsInstance<String>().orEmpty()
            LabeledGroup(label, help, error, tag, focus, field.key) {
                KitMultiSelectChips(
                    options = field.options,
                    selected = field.options.filter { it.value in chosen }.toSet(),
                    onToggle = { opt ->
                        onChange(if (opt.value in chosen) chosen - opt.value else chosen + opt.value)
                    },
                    optionLabel = { RegistrationForm.text(it.label, hi, lang) ?: it.value },
                    enabled = enabled,
                )
            }
        }
        "toggle" -> LabeledGroup(null, help, error, tag, focus, field.key) {
            KitSwitch(
                checked = values[field.key] == true,
                onCheckedChange = { onChange(it) },
                label = label,
                enabled = enabled,
            )
        }
        "checkbox", "consent" -> LabeledGroup(null, help, error, tag, focus, field.key) {
            KitCheckbox(
                checked = values[field.key] == true,
                onCheckedChange = { onChange(it) },
                label = label,
                enabled = enabled,
            )
        }
        else -> LabeledGroup(label, RegistrationStrings.fieldUnsupported(lang), error, tag, focus, field.key) {}
    }
}

@Composable
private fun LabeledGroup(
    label: String?,
    help: String?,
    error: String?,
    tag: String,
    focus: KitFormFocusState,
    key: String,
    content: @Composable () -> Unit,
) {
    val colors = KitTheme.colors
    Column(
        modifier = Modifier.fillMaxWidth().kitFormField(focus, key, focusable = false).testTag(tag),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        label?.let { Text(it, style = KitTheme.type.bodyMedium, color = colors.textPrimary) }
        content()
        val support = error ?: help
        if (!support.isNullOrBlank()) {
            Text(
                support,
                style = KitTheme.type.caption,
                color = if (error != null) colors.error else colors.textSecondary,
            )
        }
    }
}

private fun sanitizeDecimal(raw: String): String {
    val out = StringBuilder()
    var dot = false
    for (c in raw) {
        if (c.isDigit()) out.append(c) else if (c == '.' && !dot) { dot = true; out.append(c) }
    }
    return out.toString().take(18)
}

// --- otp ---

@Composable
private fun OtpStep(
    option: String,
    step: RegistrationStep.Otp,
    state: RegistrationFlowUiState,
    lang: String,
    actions: RegistrationFlowActions,
    nowMs: () -> Long,
) {
    val colors = KitTheme.colors
    var expired by remember(step.stepId) { mutableStateOf(step.expiresAtMs in 1..nowMs()) }
    LaunchedEffect(step.stepId) {
        val wait = step.expiresAtMs - nowMs()
        if (step.expiresAtMs > 0 && wait > 0) {
            delay(wait)
            expired = true
        }
    }
    var resendIn by remember(step.stepId) {
        mutableIntStateOf(((step.resendAfterMs - nowMs()) / 1000).toInt().coerceAtLeast(0))
    }
    LaunchedEffect(step.stepId) {
        while (resendIn > 0) {
            delay(1000L)
            resendIn -= 1
        }
    }
    Text(RegistrationStrings.otpTitle(lang), style = KitTheme.type.sectionTitle, color = colors.textPrimary)
    KitDigitInput(
        value = state.otp,
        onValueChange = actions.onOtpChange,
        label = RegistrationStrings.otpLabel(lang),
        helperText = RegistrationStrings.otpBody(lang),
        length = 6,
        masked = true,
        enabled = !state.submitting && !expired,
        resetKey = step.stepId,
        modifier = Modifier.testTag("registration-$option-otp"),
    )
    if (expired) {
        Text(
            RegistrationStrings.otpExpired(lang),
            style = KitTheme.type.small,
            color = colors.error,
            modifier = Modifier.testTag("registration-$option-otp-expired"),
        )
    }
    KitButton(
        label = RegistrationStrings.otpVerify(lang),
        onClick = actions.onVerifyOtp,
        enabled = !expired,
        loading = state.submitting,
        modifier = Modifier.fillMaxWidth().testTag("registration-$option-submit"),
    )
    if (resendIn > 0) {
        Text(
            RegistrationStrings.otpResendIn(resendIn, lang),
            style = KitTheme.type.small,
            color = colors.textSecondary,
            modifier = Modifier.testTag("registration-$option-resend-countdown"),
        )
    } else {
        KitButton(
            label = RegistrationStrings.otpResend(lang),
            onClick = actions.onResendOtp,
            variant = KitButtonVariant.Secondary,
            enabled = !state.submitting,
            modifier = Modifier.fillMaxWidth().testTag("registration-$option-resend"),
        )
    }
}

// --- biometric ---

@Composable
private fun BiometricStep(
    option: String,
    step: RegistrationStep.Biometric,
    state: RegistrationFlowUiState,
    lang: String,
    actions: RegistrationFlowActions,
) {
    val colors = KitTheme.colors
    Text(RegistrationStrings.biometricTitle(lang), style = KitTheme.type.sectionTitle, color = colors.textPrimary)
    Text(RegistrationStrings.biometricBody(step.modality, lang), style = KitTheme.type.body, color = colors.textSecondary)
    KitButton(
        label = RegistrationStrings.capture(lang),
        busyLabel = RegistrationStrings.capturing(lang),
        onClick = actions.onCapture,
        loading = state.capturing || state.submitting,
        modifier = Modifier.fillMaxWidth().testTag("registration-$option-capture"),
    )
}

// --- info and done ---

@Composable
private fun InfoStep(
    option: String,
    step: RegistrationStep.Info,
    state: RegistrationFlowUiState,
    lang: String,
    actions: RegistrationFlowActions,
) {
    val message = step.message?.pick(lang)
        ?: RegistrationStrings.codeText(step.messageCode, lang)
        ?: RegistrationStrings.genericMessage(lang)
    Text(
        message,
        style = KitTheme.type.body,
        color = KitTheme.colors.textPrimary,
        modifier = Modifier.testTag("registration-$option-message"),
    )
    val action = step.action
    if (action != null) {
        val retry = action == InfoAction.Retry
        KitButton(
            label = if (retry) RegistrationStrings.retry(lang) else RegistrationStrings.infoContinue(lang),
            onClick = actions.onInfoAction,
            loading = state.submitting,
            modifier = Modifier.fillMaxWidth().testTag("registration-$option-${if (retry) "retry" else "continue"}"),
        )
    }
}

@Composable
private fun DoneStep(
    option: String,
    step: RegistrationStep.Done,
    lang: String,
    actions: RegistrationFlowActions,
) {
    val colors = KitTheme.colors
    val detail = step.message?.pick(lang)
        ?: RegistrationStrings.codeText(step.reasonCode, lang)
        ?: RegistrationStrings.doneBody(step.status, lang)
    Text(
        RegistrationStrings.doneTitle(step.status, lang),
        style = KitTheme.type.sectionTitle,
        color = colors.textPrimary,
        modifier = Modifier.testTag("registration-$option-done-title"),
    )
    Text(detail, style = KitTheme.type.body, color = colors.textSecondary, modifier = Modifier.testTag("registration-$option-message"))
    KitButton(
        label = RegistrationStrings.backToList(lang),
        onClick = actions.onBackToList,
        variant = KitButtonVariant.Secondary,
        modifier = Modifier.fillMaxWidth().testTag("registration-$option-done"),
    )
}
