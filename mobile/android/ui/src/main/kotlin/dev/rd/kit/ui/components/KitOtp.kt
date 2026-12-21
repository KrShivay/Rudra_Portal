package dev.rd.kit.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Surface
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
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.error
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import dev.rd.kit.ui.theme.KitTheme
import kotlinx.coroutines.delay

@Composable
fun KitDigitInput(
    value: String,
    onValueChange: (String) -> Unit,
    label: String,
    modifier: Modifier = Modifier,
    length: Int = 6,
    masked: Boolean = false,
    helperText: String? = null,
    error: String? = null,
    enabled: Boolean = true,
    resetKey: Any? = null,
) {
    val colors = KitTheme.colors
    val hasError = !error.isNullOrBlank()
    val focusRequester = remember { FocusRequester() }
    val digits = value.filter(Char::isDigit).take(length)
    var revealed by remember(resetKey, digits.isEmpty(), masked, enabled) { mutableStateOf(false) }
    val hideDigits = masked && !revealed

    Column(
        modifier = modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.xs),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(
                text = label,
                style = KitTheme.type.bodyMedium,
                color = colors.textPrimary,
                modifier = Modifier.weight(1f),
            )
            if (masked) {
                KitRevealButton(revealed, enabled && digits.isNotEmpty()) { revealed = !revealed }
            }
        }
        Box(modifier = Modifier.fillMaxWidth()) {
            KitWithoutAutofill {
                BasicTextField(
                    value = digits,
                    onValueChange = { next ->
                        onValueChange(next.filter(Char::isDigit).take(length))
                    },
                    enabled = enabled,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
                    visualTransformation = if (hideDigits) PasswordVisualTransformation() else VisualTransformation.None,
                    modifier = Modifier
                        .matchParentSize()
                        .alpha(0.01f)
                        .focusRequester(focusRequester)
                        .semantics {
                            if (error != null && error.isNotBlank()) error(error)
                        }
                        .testTag("kit-digit-input"),
                )
            }
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
            ) {
                for (index in 0 until length) {
                    val ch = digits.getOrNull(index)
                    val isFocused = index == digits.length.coerceAtMost(length - 1)
                    val borderColor = when {
                        hasError -> colors.error
                        !enabled -> colors.border
                        isFocused -> colors.focusRing
                        else -> colors.borderStrong
                    }
                    Surface(
                        onClick = { if (enabled) focusRequester.requestFocus() },
                        enabled = enabled,
                        modifier = Modifier
                            .weight(1f)
                            .height(48.dp)
                            .testTag("kit-digit-box-$index"),
                        shape = KitTheme.shapes.input,
                        color = if (enabled) colors.surface else colors.disabledBg,
                        border = BorderStroke(if (isFocused && enabled) 1.5.dp else 1.dp, borderColor),
                    ) {
                        Box(contentAlignment = Alignment.Center) {
                            Text(
                                text = when {
                                    ch == null -> ""
                                    hideDigits -> "•"
                                    else -> ch.toString()
                                },
                                style = KitTheme.type.sectionTitle,
                                color = colors.textPrimary,
                                textAlign = TextAlign.Center,
                            )
                        }
                    }
                }
            }
        }
        val support = if (hasError) error!! else helperText
        if (!support.isNullOrBlank()) {
            Text(
                text = support,
                style = KitTheme.type.caption,
                color = if (hasError) colors.error else colors.textSecondary,
            )
        }
    }
}

@Composable
fun KitResendTimer(
    resendInSeconds: Int?,
    sendsLeft: Int?,
    onResend: () -> Unit,
    modifier: Modifier = Modifier,
    resendLabel: String = "Resend OTP",
    noMoreSendsLabel: String = "No more codes can be sent",
    countdownFormatter: (Int) -> String = { sec ->
        val m = sec / 60
        val s = sec % 60
        "Resend in $m:${s.toString().padStart(2, '0')}"
    },
    enabled: Boolean = true,
) {
    val colors = KitTheme.colors
    var remaining by remember(resendInSeconds) { mutableIntStateOf((resendInSeconds ?: 0).coerceAtLeast(0)) }

    LaunchedEffect(resendInSeconds) {
        remaining = (resendInSeconds ?: 0).coerceAtLeast(0)
        while (remaining > 0) {
            delay(1000L)
            remaining -= 1
        }
    }

    Box(modifier = modifier) {
        when {
            sendsLeft == null || sendsLeft <= 0 || resendInSeconds == null -> {
                Text(
                    text = noMoreSendsLabel,
                    style = KitTheme.type.small,
                    color = colors.textSecondary,
                    modifier = Modifier.testTag("kit-resend-exhausted"),
                )
            }
            remaining > 0 -> {
                Text(
                    text = countdownFormatter(remaining),
                    style = KitTheme.type.small.copy(fontFeatureSettings = "\"tnum\", \"cv11\""),
                    color = colors.textSecondary,
                    modifier = Modifier.testTag("kit-resend-countdown"),
                )
            }
            else -> {
                KitButton(
                    label = resendLabel,
                    onClick = onResend,
                    variant = KitButtonVariant.Text,
                    size = KitButtonSize.Sm,
                    enabled = enabled,
                    modifier = Modifier.testTag("kit-resend-button"),
                )
            }
        }
    }
}

@Preview(showBackground = true)
@Composable
private fun KitOtpPreview() {
    KitTheme {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            KitDigitInput(
                value = "4821",
                onValueChange = {},
                label = "Enter 6-digit OTP",
                helperText = "Sent to your mobile number",
            )
            KitResendTimer(resendInSeconds = 25, sendsLeft = 2, onResend = {})
        }
    }
}
