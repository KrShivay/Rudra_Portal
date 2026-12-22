package dev.rd.kit.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CheckboxDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.RadioButton
import androidx.compose.material3.RadioButtonDefaults
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import dev.rd.kit.ui.theme.KitTheme

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun <T> KitMultiSelectChips(
    options: List<T>,
    selected: Set<T>,
    onToggle: (T) -> Unit,
    optionLabel: (T) -> String,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
) {
    val colors = KitTheme.colors
    FlowRow(
        modifier = modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
        verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.xs),
    ) {
        options.forEach { option ->
            val isSelected = option in selected
            FilterChip(
                selected = isSelected,
                onClick = { onToggle(option) },
                enabled = enabled,
                shape = KitTheme.shapes.pill,
                label = {
                    Text(
                        text = optionLabel(option),
                        style = KitTheme.type.small,
                    )
                },
                leadingIcon = if (isSelected) {
                    {
                        Icon(
                            imageVector = Icons.Filled.Check,
                            contentDescription = null,
                            modifier = Modifier.size(16.dp),
                        )
                    }
                } else null,
                colors = FilterChipDefaults.filterChipColors(
                    containerColor = colors.surface,
                    labelColor = colors.textPrimary,
                    selectedContainerColor = colors.primarySubtle,
                    selectedLabelColor = colors.primary,
                    selectedLeadingIconColor = colors.primary,
                    disabledContainerColor = colors.disabledBg,
                    disabledLabelColor = colors.disabledText,
                ),
                border = FilterChipDefaults.filterChipBorder(
                    enabled = enabled,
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

@Composable
fun KitCheckbox(
    checked: Boolean,
    onCheckedChange: (Boolean) -> Unit,
    label: String,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
) {
    val colors = KitTheme.colors
    Row(
        modifier = modifier
            .fillMaxWidth()
            .defaultMinSize(minHeight = 48.dp)
            .clickable(enabled = enabled, role = Role.Checkbox) { onCheckedChange(!checked) }
            .padding(vertical = 4.dp),
        horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Checkbox(
            checked = checked,
            onCheckedChange = null,
            enabled = enabled,
            colors = CheckboxDefaults.colors(
                checkedColor = colors.primary,
                uncheckedColor = colors.borderStrong,
                checkmarkColor = colors.onPrimary,
                disabledCheckedColor = colors.disabledText,
                disabledUncheckedColor = colors.disabledText,
            ),
        )
        Text(
            text = label,
            style = KitTheme.type.body,
            color = if (enabled) colors.textPrimary else colors.disabledText,
        )
    }
}

@Composable
fun <T> KitRadioGroup(
    options: List<T>,
    selected: T?,
    onSelect: (T) -> Unit,
    optionLabel: (T) -> String,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    optionTestTag: ((T) -> String)? = null,
) {
    val colors = KitTheme.colors
    Column(
        modifier = modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        options.forEach { option ->
            val isSelected = option == selected
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .defaultMinSize(minHeight = 48.dp)
                    .clickable(enabled = enabled, role = Role.RadioButton) { onSelect(option) }
                    .then(if (optionTestTag != null) Modifier.testTag(optionTestTag(option)) else Modifier)
                    .padding(vertical = 4.dp),
                horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                RadioButton(
                    selected = isSelected,
                    onClick = null,
                    enabled = enabled,
                    colors = RadioButtonDefaults.colors(
                        selectedColor = colors.primary,
                        unselectedColor = colors.borderStrong,
                        disabledSelectedColor = colors.disabledText,
                        disabledUnselectedColor = colors.disabledText,
                    ),
                )
                Text(
                    text = optionLabel(option),
                    style = KitTheme.type.body,
                    color = if (enabled) colors.textPrimary else colors.disabledText,
                )
            }
        }
    }
}

@Composable
fun KitSwitch(
    checked: Boolean,
    onCheckedChange: (Boolean) -> Unit,
    label: String,
    modifier: Modifier = Modifier,
    description: String? = null,
    enabled: Boolean = true,
) {
    val colors = KitTheme.colors
    Row(
        modifier = modifier
            .fillMaxWidth()
            .defaultMinSize(minHeight = 48.dp)
            .clickable(enabled = enabled, role = Role.Switch) { onCheckedChange(!checked) }
            .padding(vertical = 6.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(
            modifier = Modifier
                .weight(1f)
                .padding(end = KitTheme.spacing.md),
            verticalArrangement = Arrangement.spacedBy(2.dp),
        ) {
            Text(
                text = label,
                style = KitTheme.type.bodyMedium,
                color = if (enabled) colors.textPrimary else colors.disabledText,
            )
            if (!description.isNullOrBlank()) {
                Text(
                    text = description,
                    style = KitTheme.type.small,
                    color = if (enabled) colors.textSecondary else colors.disabledText,
                )
            }
        }
        Switch(
            checked = checked,
            onCheckedChange = null,
            enabled = enabled,
            colors = SwitchDefaults.colors(
                checkedThumbColor = colors.onPrimary,
                checkedTrackColor = colors.primary,
                uncheckedThumbColor = colors.surface,
                uncheckedTrackColor = colors.borderStrong,
                uncheckedBorderColor = colors.borderStrong,
                disabledCheckedThumbColor = colors.surface,
                disabledCheckedTrackColor = colors.disabledText,
            ),
        )
    }
}

@Preview(showBackground = true)
@Composable
private fun KitSelectionPreview() {
    KitTheme {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            KitMultiSelectChips(
                options = listOf("AEPS", "DMT", "BBPS", "CMS"),
                selected = setOf("AEPS", "BBPS"),
                onToggle = {},
                optionLabel = { it },
            )
            KitCheckbox(checked = true, onCheckedChange = {}, label = "I agree to the terms")
            KitRadioGroup(
                options = listOf("Yes", "No"),
                selected = "Yes",
                onSelect = {},
                optionLabel = { it },
            )
            KitSwitch(
                checked = true,
                onCheckedChange = {},
                label = "Use current GPS location",
                description = "Attach coordinates to this visit",
            )
        }
    }
}
