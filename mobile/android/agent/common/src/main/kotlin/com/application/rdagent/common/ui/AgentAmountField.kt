package com.application.rdagent.common.ui

import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import dev.rd.kit.ui.components.KitTextField
import dev.rd.kit.ui.theme.KitTheme
import java.math.BigDecimal

val DEFAULT_AMOUNT_PRESETS_RUPEES: List<Long> = listOf(100L, 500L, 1000L, 2000L, 5000L)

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
        showCounter = false,
        enabled = enabled,
        readOnly = readOnly,
        prefix = AgentStrings.rupeePrefix,
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
    )
}

/**
 * Amount input paired with a single horizontally scrollable row of whole-rupee preset [FilterChip]s.
 * Chips exceeding [maxPaise] (when provided) are disabled.
 */
@Composable
fun AgentAmountFieldWithPresets(
    value: String,
    onValueChange: (String) -> Unit,
    label: String,
    modifier: Modifier = Modifier,
    fieldModifier: Modifier = Modifier,
    placeholder: String? = null,
    helperText: String? = null,
    error: String? = null,
    maxLength: Int? = null,
    enabled: Boolean = true,
    readOnly: Boolean = false,
    presetsRupees: List<Long> = DEFAULT_AMOUNT_PRESETS_RUPEES,
    maxPaise: Long? = null,
    formatPresetValue: (Long) -> String = Long::toString,
    onPresetSelected: ((Long) -> Unit)? = null,
) {
    val colors = KitTheme.colors
    val parsedValue = value.trim().replace(",", "").toBigDecimalOrNull()

    Column(
        modifier = modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.xs),
    ) {
        AgentAmountField(
            value = value,
            onValueChange = onValueChange,
            label = label,
            modifier = fieldModifier,
            placeholder = placeholder,
            helperText = helperText,
            error = error,
            maxLength = maxLength,
            enabled = enabled,
            readOnly = readOnly,
        )
        if (presetsRupees.isNotEmpty()) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState())
                    .testTag("amount-presets-row"),
                horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.xs),
            ) {
                presetsRupees.forEach { rupees ->
                    val chipEnabled = enabled && !readOnly && (maxPaise == null || rupees * 100L <= maxPaise)
                    val isSelected = parsedValue != null && parsedValue.compareTo(BigDecimal.valueOf(rupees)) == 0
                    FilterChip(
                        selected = isSelected,
                        onClick = {
                            onValueChange(formatPresetValue(rupees))
                            onPresetSelected?.invoke(rupees)
                        },
                        enabled = chipEnabled,
                        shape = KitTheme.shapes.pill,
                        modifier = Modifier.testTag("amount-preset-$rupees"),
                        label = {
                            Text(
                                text = formatWholeRupees(rupees),
                                style = KitTheme.type.small,
                            )
                        },
                        colors = FilterChipDefaults.filterChipColors(
                            containerColor = colors.surface,
                            labelColor = colors.textPrimary,
                            selectedContainerColor = colors.primarySubtle,
                            selectedLabelColor = colors.primary,
                            disabledContainerColor = colors.disabledBg,
                            disabledLabelColor = colors.disabledText,
                        ),
                        border = FilterChipDefaults.filterChipBorder(
                            enabled = chipEnabled,
                            selected = isSelected,
                            borderColor = colors.border,
                            selectedBorderColor = colors.primary,
                            disabledBorderColor = colors.border,
                            borderWidth = 1.dp,
                            selectedBorderWidth = 1.dp,
                        ),
                    )
                }
            }
        }
    }
}
