package com.application.rdagent.common.ui

import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardType
import dev.rd.kit.ui.components.KitTextField

/** The caller owns validation and conversion to paise. */
@Composable
fun AgentAmountField(
    value: String,
    onValueChange: (String) -> Unit,
    label: String,
    modifier: Modifier = Modifier,
    placeholder: String? = null,
    helperText: String? = null,
    error: String? = null,
    maxLength: Int? = null,
    enabled: Boolean = true,
    readOnly: Boolean = false,
) {
    KitTextField(
        value = value,
        onValueChange = onValueChange,
        label = label,
        modifier = modifier,
        placeholder = placeholder,
        helperText = helperText,
        error = error,
        maxLength = maxLength,
        enabled = enabled,
        readOnly = readOnly,
        prefix = AgentStrings.rupeePrefix,
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
    )
}
