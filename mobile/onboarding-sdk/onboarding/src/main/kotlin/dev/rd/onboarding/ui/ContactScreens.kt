package dev.rd.onboarding.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import dev.rd.onboarding.R
import dev.rd.onboarding.flow.SmsDelivery
import dev.rd.onboarding.flow.SmsDeliveryReason
import dev.rd.onboarding.flow.SmsDeliveryStatus
import dev.rd.onboarding.flow.Validators

@Composable
internal fun MobilePanScreen(
    initialMobile: String,
    initialPan: String,
    busy: Boolean,
    onContinue: (String, String) -> Unit,
    onBack: () -> Unit,
) {
    var mobile by remember { mutableStateOf(initialMobile) }
    var pan by remember { mutableStateOf(initialPan) }
    var submitted by remember { mutableStateOf(false) }
    var attemptTrigger by remember { mutableStateOf(0) }
    val focus = LocalFocusManager.current
    val mobileInvalid = submitted && !Validators.isMobile(mobile)
    val panInvalid = submitted && !Validators.isPan(pan)
    val submit: () -> Unit = {
        if (!busy) {
            submitted = true
            if (Validators.isMobile(mobile) && Validators.isPan(pan)) {
                focus.clearFocus()
                onContinue(mobile, pan)
            } else {
                attemptTrigger++
            }
        }
    }

    RdSectionCard {
        ContactField(
            value = mobile,
            onValueChange = { mobile = Validators.mobileInput(it) },
            label = R.string.rd_mobile,
            error = R.string.rd_invalid_mobile.takeIf { mobileInvalid },
            keyboard = KeyboardOptions(keyboardType = KeyboardType.Phone, imeAction = ImeAction.Next),
            enabled = !busy,
            tag = "mobile",
            focused = mobileInvalid,
            focusTrigger = attemptTrigger,
        )
        ContactField(
            value = pan,
            onValueChange = { pan = Validators.panInput(it) },
            label = R.string.rd_pan,
            error = R.string.rd_invalid_pan.takeIf { panInvalid },
            keyboard = KeyboardOptions(
                capitalization = KeyboardCapitalization.Characters,
                autoCorrectEnabled = false,
                imeAction = ImeAction.Done,
            ),
            actions = KeyboardActions(onDone = { submit() }),
            enabled = !busy,
            tag = "pan",
            focused = !mobileInvalid && panInvalid,
            focusTrigger = attemptTrigger,
        )
    }
    StepButtons(busy, onContinue = submit, onBack = onBack)
}

@Composable
internal fun ResumeIdentifierScreen(
    initialIdentifier: String,
    busy: Boolean,
    onContinue: (String) -> Unit,
    onBack: () -> Unit,
) {
    var identifier by remember { mutableStateOf(initialIdentifier) }
    var submitted by remember { mutableStateOf(false) }
    val focus = LocalFocusManager.current
    val submit: () -> Unit = {
        if (!busy) {
            submitted = true
            Validators.normalizeIdentifier(identifier)?.let { normalized ->
                focus.clearFocus()
                onContinue(normalized)
            }
        }
    }
    val detected = Validators.detectIdentifier(identifier)
    val error = if (submitted && detected == null) {
        when (Validators.detectIdentifierHint(identifier)) {
            Validators.IdentifierKind.MOBILE -> R.string.rd_invalid_mobile
            Validators.IdentifierKind.PAN -> R.string.rd_invalid_pan
            null -> R.string.rd_invalid_identifier
        }
    } else null

    RdSectionCard {
        Text(
            stringResource(R.string.rd_continue_application_hint),
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        ContactField(
            value = identifier,
            onValueChange = { identifier = Validators.identifierInput(it) },
            label = R.string.rd_mobile_or_pan,
            error = error,
            keyboard = KeyboardOptions(
                capitalization = KeyboardCapitalization.Characters,
                autoCorrectEnabled = false,
                imeAction = ImeAction.Done,
            ),
            actions = KeyboardActions(onDone = { submit() }),
            enabled = !busy,
            tag = "resume-identifier",
        )
        if (detected != null) {
            StatusPill(
                text = stringResource(
                    if (detected == Validators.IdentifierKind.MOBILE) R.string.rd_detected_mobile
                    else R.string.rd_detected_pan,
                ),
                kind = StatusPillKind.SUCCESS,
                tag = "detected-identifier",
            )
        }
    }
    StepButtons(busy, continueLabel = R.string.rd_send_code, onContinue = submit, onBack = onBack)
}

@Composable
internal fun EmailScreen(
    initialEmail: String,
    busy: Boolean,
    onContinue: (String) -> Unit,
    onBack: () -> Unit,
    onEdit: (String) -> Unit = {},
) {
    var email by remember { mutableStateOf(initialEmail) }
    var submitted by remember { mutableStateOf(false) }
    val focus = LocalFocusManager.current
    val submit: () -> Unit = {
        if (!busy) {
            submitted = true
            if (Validators.isEmail(email.trim())) {
                focus.clearFocus()
                onContinue(email.trim())
            }
        }
    }

    RdSectionCard {
        ContactField(
            value = email,
            onValueChange = { email = it.take(50); onEdit(email) },
            label = R.string.rd_email,
            error = R.string.rd_invalid_email.takeIf { submitted && !Validators.isEmail(email.trim()) },
            keyboard = KeyboardOptions(
                keyboardType = KeyboardType.Email,
                autoCorrectEnabled = false,
                imeAction = ImeAction.Done,
            ),
            actions = KeyboardActions(onDone = { submit() }),
            enabled = !busy,
            tag = "email",
        )
    }
    StepButtons(busy, continueLabel = R.string.rd_send_code, onContinue = submit, onBack = onBack)
}

@Composable
private fun ContactField(
    value: String,
    onValueChange: (String) -> Unit,
    label: Int,
    error: Int?,
    keyboard: KeyboardOptions,
    enabled: Boolean,
    tag: String,
    actions: KeyboardActions = KeyboardActions.Default,
    focused: Boolean = false,
    focusTrigger: Int = 0,
) {
    OutlinedTextField(
        value = value,
        onValueChange = onValueChange,
        label = { Text(stringResource(label)) },
        enabled = enabled,
        isError = error != null,
        supportingText = error?.let { text -> { Text(stringResource(text)) } },
        singleLine = true,
        shape = FieldShape,
        keyboardOptions = keyboard.copy(hintLocales = EnglishKeyboardLocales),
        keyboardActions = actions,
        modifier = Modifier.fillMaxWidth()
            .defaultMinSize(minHeight = 56.dp)
            .focusOnCorrection(focused, focusTrigger)
            .testTag(tag),
    )
}

@Composable
internal fun otpDeliveryError(delivery: SmsDelivery?): String? {
    if (delivery?.status != SmsDeliveryStatus.FAILED) return null
    return when (delivery.reason) {
        SmsDeliveryReason.TEST_MODE_NUMBER -> delivery.message ?: stringResource(R.string.rd_sms_delivery_failed)
        SmsDeliveryReason.PROVIDER_UNAVAILABLE -> stringResource(R.string.rd_sms_provider_unavailable)
        SmsDeliveryReason.DELIVERY_FAILED, null -> stringResource(R.string.rd_sms_delivery_failed)
    }
}

@Composable
internal fun OtpScreen(
    remainingSeconds: Int,
    busy: Boolean,
    onVerify: (String) -> Unit,
    onResend: () -> Unit,
    onBack: () -> Unit,
    canResend: Boolean = true,
    resumeNotice: Boolean = false,
    deliveryError: String? = null,
    onChangeNumber: (() -> Unit)? = null,
) {
    var code by remember { mutableStateOf("") }
    var submitted by remember { mutableStateOf(false) }
    val focus = LocalFocusManager.current
    val interactionSource = remember { MutableInteractionSource() }
    val focused by interactionSource.collectIsFocusedAsState()
    val submit: () -> Unit = {
        if (!busy) {
            submitted = true
            if (Validators.isOtp(code)) {
                focus.clearFocus()
                onVerify(code)
            }
        }
    }
    val label = stringResource(R.string.rd_otp_label)
    val formatError = submitted && !Validators.isOtp(code)

    RdSectionCard {
        if (resumeNotice) {
            Text(
                stringResource(R.string.rd_resume_otp_notice),
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.primary,
                modifier = Modifier.testTag("resume-otp-notice"),
            )
        }
        Text(stringResource(R.string.rd_otp_hint), style = MaterialTheme.typography.bodyMedium)
        BasicTextField(
            value = code,
            onValueChange = { code = Validators.otpInput(it) },
            enabled = !busy,
            singleLine = true,
            modifier = Modifier.fillMaxWidth().testTag("otp").semantics { contentDescription = label },
            keyboardOptions = KeyboardOptions(
                keyboardType = KeyboardType.NumberPassword,
                imeAction = ImeAction.Done,
                hintLocales = EnglishKeyboardLocales,
            ),
            keyboardActions = KeyboardActions(onDone = { submit() }),
            visualTransformation = PasswordVisualTransformation(),
            interactionSource = interactionSource,
            decorationBox = { innerField ->
                Box(modifier = Modifier.fillMaxWidth().height(56.dp), contentAlignment = Alignment.CenterStart) {
                    Row(
                        Modifier.fillMaxWidth().clearAndSetSemantics {},
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        repeat(6) { index ->
                            val isActive = focused && index == code.length.coerceAtMost(5)
                            val isFilled = index < code.length
                            val borderColor = when {
                                formatError -> MaterialTheme.colorScheme.error
                                isActive -> MaterialTheme.colorScheme.primary
                                isFilled -> MaterialTheme.colorScheme.primary.copy(alpha = 0.6f)
                                else -> MaterialTheme.colorScheme.outline
                            }
                            val containerColor = if (isActive) {
                                MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.25f)
                            } else {
                                MaterialTheme.colorScheme.surface
                            }
                            Surface(
                                modifier = Modifier.weight(1f).height(56.dp),
                                shape = FieldShape,
                                color = containerColor,
                                border = BorderStroke(if (isActive) 1.5.dp else 1.dp, borderColor),
                            ) {
                                Box(contentAlignment = Alignment.Center) {
                                    Text(
                                        text = when {
                                            isFilled -> "•"
                                            isActive -> "|"
                                            else -> ""
                                        },
                                        style = MaterialTheme.typography.titleLarge,
                                        color = if (isFilled) MaterialTheme.colorScheme.onSurface
                                        else MaterialTheme.colorScheme.primary,
                                    )
                                }
                            }
                        }
                    }
                    Box(modifier = Modifier.fillMaxWidth().alpha(0f)) { innerField() }
                }
            },
        )
        if (formatError) {
            StepErrorText(stringResource(R.string.rd_invalid_otp_format))
        }
        if (deliveryError != null) {
            StepErrorText(deliveryError)
            if (onChangeNumber != null) {
                TextButton(
                    onClick = onChangeNumber,
                    enabled = !busy,
                    modifier = Modifier.testTag("otp-change-number"),
                ) {
                    Text(stringResource(R.string.rd_otp_change_number))
                }
            }
        }
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                stringResource(R.string.rd_otp_no_code),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            TextButton(
                onClick = onResend,
                enabled = remainingSeconds == 0 && !busy && canResend,
                modifier = Modifier.testTag("otp-resend"),
            ) {
                Text(
                    if (remainingSeconds == 0) stringResource(R.string.rd_resend)
                    else stringResource(R.string.rd_resend_in, remainingSeconds),
                )
            }
        }
    }
    StepButtons(busy, continueLabel = R.string.rd_verify, onContinue = submit, onBack = onBack)
}
