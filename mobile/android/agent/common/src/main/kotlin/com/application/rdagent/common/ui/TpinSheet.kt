package com.application.rdagent.common.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import dev.rd.kit.ui.components.KitBottomSheet
import dev.rd.kit.ui.components.KitButton
import dev.rd.kit.ui.components.KitButtonVariant
import dev.rd.kit.ui.components.KitCard
import dev.rd.kit.ui.components.KitDigitInput
import dev.rd.kit.ui.theme.KitTheme

/**
 * Bottom sheet prompting the agent for a fresh 6-digit transaction PIN (TPIN).
 *
 * Always starts empty, masks entered digits, clears the input whenever [error] changes,
 * and enables submission only when all 6 digits are entered and [busy] is false.

 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun TpinSheet(
    title: String,
    amountPaise: Long?,
    error: String?,
    attemptsLeft: Int?,
    busy: Boolean,
    onSubmit: (String) -> Unit,
    onDismiss: () -> Unit,
    modifier: Modifier = Modifier,
    label: String = rememberAgentStrings().tpinLabel,
    helperText: String = rememberAgentStrings().tpinHelper,
    submitLabel: String = rememberAgentStrings().tpinSubmit,
    busyLabel: String = rememberAgentStrings().tpinBusyLabel,
    cancelLabel: String = rememberAgentStrings().tpinCancel,
) {
    val strings = rememberAgentStrings()
    val words = amountPaise?.let { rememberAmountInWords(it) }.orEmpty()
    var digits by remember { mutableStateOf("") }

    LaunchedEffect(error) {
        digits = ""
    }

    val resolvedError = when {
        error.isNullOrBlank() -> null
        error == "TPIN_INVALID" -> strings.tpinInvalidError
        else -> error
    }
    val attempts = attemptsLeft?.let(strings::attemptsLeftText)
    val feedback = listOfNotNull(
        resolvedError,
        attempts,
    ).joinToString(" ").ifBlank { null }

    KitBottomSheet(
        onDismissRequest = onDismiss,
        dismissible = false,
        title = title,
        modifier = modifier.testTag("tpin-sheet"),
    ) {
        if (amountPaise != null) {
            KitCard(modifier = Modifier.fillMaxWidth()) {
                Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.xs)) {
                    Text(
                        text = formatRupees(amountPaise),
                        style = KitTheme.type.numeric,
                        color = KitTheme.colors.textPrimary,
                        modifier = Modifier.testTag("tpin-amount"),
                    )
                    if (words.isNotEmpty()) {
                        Text(
                            text = words,
                            style = KitTheme.type.caption,
                            color = KitTheme.colors.textSecondary,
                        )
                    }
                }
            }
        }

        KitDigitInput(
            value = digits,
            onValueChange = { next ->
                if (!busy) digits = next
            },
            label = label,
            length = 6,
            masked = true,
            resetKey = error,
            helperText = attempts ?: helperText,
            error = if (resolvedError != null) feedback else null,
            enabled = !busy,
        )

        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
        ) {
            KitButton(
                label = cancelLabel,
                onClick = {
                    if (!busy) {
                        digits = ""
                        onDismiss()
                    }
                },
                variant = KitButtonVariant.Outline,
                enabled = !busy,
                modifier = Modifier
                    .weight(1f)
                    .testTag("tpin-cancel"),
            )
            KitButton(
                label = submitLabel,
                busyLabel = busyLabel,
                onClick = {
                    if (!busy && digits.length == 6) {
                        val submitted = digits
                        digits = ""
                        onSubmit(submitted)
                    }
                },
                variant = KitButtonVariant.Primary,
                enabled = digits.length == 6 && !busy,
                loading = busy,
                modifier = Modifier
                    .weight(1f)
                    .testTag("tpin-submit"),
            )
        }
    }
}
