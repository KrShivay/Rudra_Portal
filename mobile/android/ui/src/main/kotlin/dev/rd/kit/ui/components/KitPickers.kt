package dev.rd.kit.ui.components

import android.content.res.Configuration
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.DateRange
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.material3.TimePicker
import androidx.compose.material3.TimePickerLayoutType
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.material3.rememberTimePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import dev.rd.kit.ui.theme.KitTheme

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun KitDatePickerField(
    label: String,
    valueText: String,
    onDateSelected: (Long) -> Unit,
    modifier: Modifier = Modifier,
    initialSelectedMillis: Long? = null,
    placeholder: String? = null,
    error: String? = null,
    confirmLabel: String = "OK",
    dismissLabel: String = "Cancel",
    enabled: Boolean = true,
) {
    var open by rememberSaveable { mutableStateOf(false) }
    val interactionSource = remember { MutableInteractionSource() }

    Box(modifier = modifier.fillMaxWidth()) {
        KitTextField(
            value = valueText,
            onValueChange = {},
            label = label,
            placeholder = placeholder,
            error = error,
            enabled = enabled,
            readOnly = true,
            trailingIcon = {
                Icon(
                    imageVector = Icons.Filled.DateRange,
                    contentDescription = null,
                    tint = KitTheme.colors.textSecondary,
                )
            },
        )
        Box(
            modifier = Modifier
                .matchParentSize()
                .clickable(
                    enabled = enabled,
                    interactionSource = interactionSource,
                    indication = null,
                    onClick = { open = true },
                ),
        )
    }

    if (open) {
        val state = rememberDatePickerState(initialSelectedDateMillis = initialSelectedMillis)
        DatePickerDialog(
            onDismissRequest = { open = false },
            confirmButton = {
                KitButton(
                    label = confirmLabel,
                    variant = KitButtonVariant.Text,
                    size = KitButtonSize.Sm,
                    onClick = {
                        state.selectedDateMillis?.let(onDateSelected)
                        open = false
                    },
                )
            },
            dismissButton = {
                KitButton(
                    label = dismissLabel,
                    variant = KitButtonVariant.Text,
                    size = KitButtonSize.Sm,
                    onClick = { open = false },
                )
            },
        ) {
            DatePicker(state = state)
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun KitTimePickerField(
    label: String,
    valueText: String,
    onTimeSelected: (hour: Int, minute: Int) -> Unit,
    modifier: Modifier = Modifier,
    initialHour: Int = 10,
    initialMinute: Int = 0,
    is24Hour: Boolean = false,
    placeholder: String? = null,
    error: String? = null,
    confirmLabel: String = "OK",
    dismissLabel: String = "Cancel",
    enabled: Boolean = true,
) {
    var open by rememberSaveable { mutableStateOf(false) }
    val interactionSource = remember { MutableInteractionSource() }

    Box(modifier = modifier.fillMaxWidth()) {
        KitTextField(
            value = valueText,
            onValueChange = {},
            label = label,
            placeholder = placeholder,
            error = error,
            enabled = enabled,
            readOnly = true,
        )
        Box(
            modifier = Modifier
                .matchParentSize()
                .clickable(
                    enabled = enabled,
                    interactionSource = interactionSource,
                    indication = null,
                    onClick = { open = true },
                ),
        )
    }

    if (open) {
        val state = rememberTimePickerState(
            initialHour = initialHour,
            initialMinute = initialMinute,
            is24Hour = is24Hour,
        )
        KitModalDialog(
            title = label,
            onDismissRequest = { open = false },
            confirmLabel = confirmLabel,
            onConfirm = {
                onTimeSelected(state.hour, state.minute)
                open = false
            },
            dismissLabel = dismissLabel,
            onDismiss = { open = false },
            dismissible = true,
            scrollableContent = true,
        ) {
            val landscape = LocalConfiguration.current.orientation == Configuration.ORIENTATION_LANDSCAPE
            TimePicker(
                state = state,
                layoutType = if (landscape) TimePickerLayoutType.Horizontal else TimePickerLayoutType.Vertical,
            )
        }
    }
}

@Preview(showBackground = true)
@Composable
private fun KitPickersPreview() {
    KitTheme {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            KitDatePickerField(
                label = "Appointment date",
                valueText = "12 Dec 2026",
                onDateSelected = {},
            )
            KitTimePickerField(
                label = "Appointment time",
                valueText = "10:30 AM",
                onTimeSelected = { _, _ -> },
            )
        }
    }
}
