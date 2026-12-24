package dev.rd.kit.forms.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.intl.Locale
import androidx.compose.ui.text.intl.LocaleList
import dev.rd.kit.camera.CaptureMode
import dev.rd.kit.core.config.FieldType
import dev.rd.kit.core.config.FormField
import dev.rd.kit.core.config.SdkEvalContext
import dev.rd.kit.forms.FormsStrings
import dev.rd.kit.forms.OptionItem
import dev.rd.kit.forms.OptionsState
import dev.rd.kit.ui.components.KitAlertBanner
import dev.rd.kit.ui.components.KitAlertSeverity
import dev.rd.kit.ui.components.KitBandHeader
import dev.rd.kit.ui.components.KitCheckbox
import dev.rd.kit.ui.components.KitDatePickerField
import dev.rd.kit.ui.components.KitDivider
import dev.rd.kit.ui.components.KitErrorState
import dev.rd.kit.ui.components.KitMaskedTextField
import dev.rd.kit.ui.components.KitMultiSelectChips
import dev.rd.kit.ui.components.KitRadioGroup
import dev.rd.kit.ui.components.KitSearchSelect
import dev.rd.kit.ui.components.KitSelect
import dev.rd.kit.ui.components.KitSkeletonCard
import dev.rd.kit.ui.components.KitSwitch
import dev.rd.kit.ui.components.KitTextField
import dev.rd.kit.ui.components.KitTimePickerField
import dev.rd.kit.ui.components.kitFormField
import dev.rd.kit.ui.theme.KitTheme
import java.time.Instant
import java.time.LocalTime
import java.time.format.DateTimeFormatter

internal fun englishKeyboardOptions(
    keyboardType: KeyboardType = KeyboardType.Text,
    capitalization: KeyboardCapitalization = KeyboardCapitalization.None,
    imeAction: ImeAction = ImeAction.Next,
): KeyboardOptions = KeyboardOptions(
    keyboardType = keyboardType,
    capitalization = capitalization,
    imeAction = imeAction,
    hintLocales = LocaleList(Locale("en-IN")),
)

internal object BuiltInFieldRenderers {
    fun createRegistry(): FieldRegistry = FieldRegistry().apply {
        register(FieldType.TEXT) { ctx -> OutlinedTextFieldRenderer(ctx, KeyboardType.Text) }
        register(FieldType.MULTILINE) { ctx -> OutlinedTextFieldRenderer(ctx, KeyboardType.Text, singleLine = false) }
        register(FieldType.NUMBER) { ctx -> OutlinedTextFieldRenderer(ctx, KeyboardType.Number) }
        register(FieldType.AMOUNT) { ctx -> OutlinedTextFieldRenderer(ctx, KeyboardType.Decimal, prefix = "₹") }
        register(FieldType.MOBILE) { ctx -> OutlinedTextFieldRenderer(ctx, KeyboardType.Phone, prefix = "+91", maxLength = 10) }
        register(FieldType.EMAIL) { ctx -> OutlinedTextFieldRenderer(ctx, KeyboardType.Email) }
        register(FieldType.PAN) { ctx ->
            OutlinedTextFieldRenderer(
                ctx,
                KeyboardType.Text,
                capitalization = KeyboardCapitalization.Characters,
                maxLength = 10,
                transformInput = { it.uppercase() },
            )
        }
        register(FieldType.AADHAAR) { ctx -> AadhaarFieldRenderer(ctx) }
        register(FieldType.PINCODE) { ctx -> OutlinedTextFieldRenderer(ctx, KeyboardType.Number, maxLength = 6) }
        register(FieldType.IFSC) { ctx ->
            OutlinedTextFieldRenderer(
                ctx,
                KeyboardType.Text,
                capitalization = KeyboardCapitalization.Characters,
                maxLength = 11,
                transformInput = { it.uppercase() },
            )
        }
        register(FieldType.SELECT) { ctx -> SelectFieldRenderer(ctx, searchable = false) }
        register(FieldType.SEARCHABLE_SELECT) { ctx -> SelectFieldRenderer(ctx, searchable = true) }
        register(FieldType.MULTISELECT) { ctx -> MultiSelectFieldRenderer(ctx) }
        register(FieldType.RADIO) { ctx -> RadioFieldRenderer(ctx) }
        register(FieldType.CHECKBOX) { ctx -> CheckboxFieldRenderer(ctx) }
        register(FieldType.CONSENT) { ctx -> CheckboxFieldRenderer(ctx) }
        register(FieldType.TOGGLE) { ctx -> ToggleFieldRenderer(ctx) }
        register(FieldType.DATE) { ctx -> DateFieldRenderer(ctx) }
        register(FieldType.TIME) { ctx -> TimeFieldRenderer(ctx) }
        register(FieldType.ADDRESS_BLOCK) { ctx -> AddressBlockField(ctx) }
        register(FieldType.PHOTO) { ctx -> CaptureFileField(ctx, CaptureMode.PHOTO) }
        register(FieldType.DOCUMENT) { ctx -> CaptureFileField(ctx, CaptureMode.DOCUMENT) }
        register(FieldType.BARCODE) { ctx -> BarcodeField(ctx) }
        register(FieldType.OCR) { ctx -> OcrField(ctx) }
        register(FieldType.LOCATION_STAMP) { ctx -> LocationStampField(ctx) }
        register(FieldType.SECTION_HEADER) { ctx -> SectionHeaderRenderer(ctx) }
        register(FieldType.INFO_BANNER) { ctx -> InfoBannerRenderer(ctx) }
        register(FieldType.DIVIDER) { ctx ->
            KitDivider(modifier = ctx.modifier.testTag("forms-field-${ctx.field.key}"))
        }
    }
}

@Composable
private fun OutlinedTextFieldRenderer(
    ctx: FieldRenderContext,
    keyboardType: KeyboardType,
    capitalization: KeyboardCapitalization = KeyboardCapitalization.None,
    prefix: String? = null,
    maxLength: Int? = null,
    singleLine: Boolean = true,
    transformInput: (String) -> String = { it },
) {
    val field = ctx.field
    val label = field.label?.let { FormsStrings.text(it) } ?: field.key
    val placeholder = field.placeholder?.let { FormsStrings.text(it) }
    val help = field.help?.let { FormsStrings.text(it) }
    var hadFocus by remember { mutableStateOf(false) }

    KitTextField(
        value = ctx.value?.toString().orEmpty(),
        onValueChange = { ctx.onValueChange(transformInput(it)) },
        label = label,
        placeholder = placeholder,
        helperText = help,
        error = ctx.error,
        prefix = prefix,
        maxLength = maxLength,
        showCounter = maxLength != null && singleLine,
        enabled = ctx.enabled,
        singleLine = singleLine,
        minLines = if (singleLine) 1 else 3,
        maxLines = if (singleLine) 1 else 6,
        keyboardOptions = englishKeyboardOptions(
            keyboardType = keyboardType,
            capitalization = capitalization,
            imeAction = if (singleLine) ImeAction.Next else ImeAction.Default,
        ),
        keyboardActions = KeyboardActions(
            onNext = { ctx.onNextFocus?.invoke() },
        ),
        modifier = ctx.modifier
            .kitFormField(ctx.focusState, field.key)
            .onFocusChanged { focusState ->
                if (focusState.isFocused) {
                    hadFocus = true
                } else if (hadFocus) {
                    hadFocus = false
                    ctx.onBlur()
                }
            }
            .testTag("forms-field-${field.key}"),
    )
}

@Composable
private fun AadhaarFieldRenderer(ctx: FieldRenderContext) {
    val field = ctx.field
    val label = field.label?.let { FormsStrings.text(it) } ?: field.key
    var hadFocus by remember { mutableStateOf(false) }

    KitMaskedTextField(
        value = ctx.value?.toString().orEmpty(),
        onValueChange = { next ->
            val digits = next.filter(Char::isDigit).take(12)
            ctx.onValueChange(digits)
        },
        label = label,
        error = ctx.error,
        enabled = ctx.enabled,
        maxLength = 12,
        keyboardOptions = englishKeyboardOptions(KeyboardType.Number),
        modifier = ctx.modifier
            .kitFormField(ctx.focusState, field.key)
            .onFocusChanged { f ->
                if (f.isFocused) hadFocus = true
                else if (hadFocus) {
                    hadFocus = false
                    ctx.onBlur()
                }
            }
            .testTag("forms-field-${field.key}"),
    )
}

@Composable
private fun rememberFieldOptionsState(ctx: FieldRenderContext): Pair<OptionsState, () -> Unit> {
    val field = ctx.field
    val parentKey = (field.options as? dev.rd.kit.core.config.FieldOptions.Dynamic)?.config?.parentField
    val parentValue = parentKey?.let { ctx.allValues[it]?.toString() }
    var state by remember(field.key, parentValue) { mutableStateOf<OptionsState>(OptionsState.Loading) }
    var reloadTick by remember { mutableStateOf(0) }

    LaunchedEffect(field.key, parentValue, reloadTick) {
        state = OptionsState.Loading
        state = ctx.optionsRepository.load(field.options, parentValue = parentValue)
    }
    return state to { reloadTick++ }
}

@Composable
private fun SelectFieldRenderer(ctx: FieldRenderContext, searchable: Boolean) {
    val field = ctx.field
    val label = field.label?.let { FormsStrings.text(it) } ?: field.key
    val placeholder = field.placeholder?.let { FormsStrings.text(it) }
    val help = field.help?.let { FormsStrings.text(it) }
    val (optState, reload) = rememberFieldOptionsState(ctx)

    when (val s = optState) {
        OptionsState.Loading -> KitSkeletonCard(
            modifier = ctx.modifier.testTag("forms-field-${field.key}-loading"),
        )
        is OptionsState.Error -> KitErrorState(
            title = FormsStrings.chrome("sdk.forms.options.retry", "Retry loading options"),
            message = s.message,
            retryLabel = FormsStrings.chrome("sdk.chrome.retry", "Try again"),
            onRetry = reload,
            modifier = ctx.modifier.testTag("forms-field-${field.key}-retry"),
        )
        is OptionsState.Ready -> {
            val selectedVal = ctx.value?.toString()
            val selectedOpt = s.items.firstOrNull { it.value == selectedVal }
            if (searchable) {
                KitSearchSelect(
                    label = label,
                    options = s.items,
                    selected = selectedOpt,
                    onSelect = {
                        ctx.onValueChange(it.value)
                        ctx.onOptionFlags(it.flags)
                    },
                    optionLabel = { FormsStrings.text(it.label) },
                    placeholder = placeholder,
                    error = ctx.error,
                    helperText = help,
                    enabled = ctx.enabled,
                    modifier = ctx.modifier
                        .kitFormField(ctx.focusState, field.key)
                        .testTag("forms-field-${field.key}"),
                )
            } else {
                KitSelect(
                    label = label,
                    options = s.items,
                    selected = selectedOpt,
                    onSelect = {
                        ctx.onValueChange(it.value)
                        ctx.onOptionFlags(it.flags)
                    },
                    optionLabel = { FormsStrings.text(it.label) },
                    placeholder = placeholder,
                    error = ctx.error,
                    helperText = help,
                    enabled = ctx.enabled,
                    modifier = ctx.modifier
                        .kitFormField(ctx.focusState, field.key)
                        .testTag("forms-field-${field.key}"),
                )
            }
        }
    }
}

@Composable
private fun MultiSelectFieldRenderer(ctx: FieldRenderContext) {
    val field = ctx.field
    val label = field.label?.let { FormsStrings.text(it) } ?: field.key
    val (optState, reload) = rememberFieldOptionsState(ctx)
    val selectedKeys = (ctx.value as? List<*>)?.mapNotNull { it?.toString() }?.toSet().orEmpty()

    Column(
        modifier = ctx.modifier
            .fillMaxWidth()
            .kitFormField(ctx.focusState, field.key, focusable = false)
            .testTag("forms-field-${field.key}"),
        verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.xs),
    ) {
        Text(
            text = label,
            style = KitTheme.type.bodyMedium,
            color = KitTheme.colors.textPrimary,
        )
        when (val s = optState) {
            OptionsState.Loading -> KitSkeletonCard()
            is OptionsState.Error -> KitErrorState(
                title = FormsStrings.chrome("sdk.forms.options.retry", "Retry loading options"),
                message = s.message,
                retryLabel = FormsStrings.chrome("sdk.chrome.retry", "Try again"),
                onRetry = reload,
            )
            is OptionsState.Ready -> {
                val selectedItems = s.items.filter { it.value in selectedKeys }.toSet()
                KitMultiSelectChips(
                    options = s.items,
                    selected = selectedItems,
                    onToggle = { item ->
                        val next = selectedKeys.toMutableSet()
                        if (!next.add(item.value)) next.remove(item.value)
                        ctx.onValueChange(next.toList())
                        ctx.onOptionFlags(s.items.filter { it.value in next }.flatMap { it.flags }.distinct())
                    },
                    optionLabel = { FormsStrings.text(it.label) },
                    enabled = ctx.enabled,
                )
            }
        }
        ctx.error?.let { err ->
            Text(
                text = err,
                style = KitTheme.type.caption,
                color = KitTheme.colors.error,
            )
        }
    }
}

@Composable
private fun RadioFieldRenderer(ctx: FieldRenderContext) {
    val field = ctx.field
    val label = field.label?.let { FormsStrings.text(it) } ?: field.key
    val (optState, reload) = rememberFieldOptionsState(ctx)

    Column(
        modifier = ctx.modifier
            .fillMaxWidth()
            .kitFormField(ctx.focusState, field.key, focusable = false)
            .testTag("forms-field-${field.key}"),
        verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.xs),
    ) {
        Text(
            text = label,
            style = KitTheme.type.bodyMedium,
            color = KitTheme.colors.textPrimary,
        )
        when (val s = optState) {
            OptionsState.Loading -> KitSkeletonCard()
            is OptionsState.Error -> KitErrorState(
                title = FormsStrings.chrome("sdk.forms.options.retry", "Retry loading options"),
                message = s.message,
                retryLabel = FormsStrings.chrome("sdk.chrome.retry", "Try again"),
                onRetry = reload,
            )
            is OptionsState.Ready -> {
                val selectedOpt = s.items.firstOrNull { it.value == ctx.value?.toString() }
                KitRadioGroup(
                    options = s.items,
                    selected = selectedOpt,
                    onSelect = {
                        ctx.onValueChange(it.value)
                        ctx.onOptionFlags(it.flags)
                    },
                    optionLabel = { FormsStrings.text(it.label) },
                    enabled = ctx.enabled,
                    optionTestTag = { "forms-field-${field.key}-${it.value}" },
                )
            }
        }
        ctx.error?.let { err ->
            Text(
                text = err,
                style = KitTheme.type.caption,
                color = KitTheme.colors.error,
            )
        }
    }
}

@Composable
private fun CheckboxFieldRenderer(ctx: FieldRenderContext) {
    val field = ctx.field
    val label = field.label?.let { FormsStrings.text(it) } ?: field.key
    val checked = ctx.value == true

    Column(
        modifier = ctx.modifier
            .fillMaxWidth()
            .kitFormField(ctx.focusState, field.key, focusable = false),
        verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.xs),
    ) {
        KitCheckbox(
            checked = checked,
            onCheckedChange = { ctx.onValueChange(it) },
            label = label,
            enabled = ctx.enabled,
            modifier = Modifier.testTag("forms-field-${field.key}"),
        )
        ctx.error?.let { err ->
            Text(
                text = err,
                style = KitTheme.type.caption,
                color = KitTheme.colors.error,
            )
        }
    }
}

@Composable
private fun ToggleFieldRenderer(ctx: FieldRenderContext) {
    val field = ctx.field
    val label = field.label?.let { FormsStrings.text(it) } ?: field.key
    val desc = field.help?.let { FormsStrings.text(it) }
    val checked = ctx.value == true

    Column(
        modifier = ctx.modifier
            .fillMaxWidth()
            .kitFormField(ctx.focusState, field.key, focusable = false),
        verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.xs),
    ) {
        KitSwitch(
            checked = checked,
            onCheckedChange = { ctx.onValueChange(it) },
            label = label,
            description = desc,
            enabled = ctx.enabled,
            modifier = Modifier.testTag("forms-field-${field.key}"),
        )
        ctx.error?.let { err ->
            Text(
                text = err,
                style = KitTheme.type.caption,
                color = KitTheme.colors.error,
            )
        }
    }
}

@Composable
private fun DateFieldRenderer(ctx: FieldRenderContext) {
    val field = ctx.field
    val label = field.label?.let { FormsStrings.text(it) } ?: field.key
    val valueStr = ctx.value?.toString().orEmpty()

    KitDatePickerField(
        label = label,
        valueText = valueStr,
        onDateSelected = { millis ->
            val dateStr = Instant.ofEpochMilli(millis)
                .atZone(SdkEvalContext.DEFAULT_TIME_ZONE)
                .toLocalDate()
                .toString()
            ctx.onValueChange(dateStr)
        },
        placeholder = field.placeholder?.let { FormsStrings.text(it) },
        error = ctx.error,
        enabled = ctx.enabled,
        modifier = ctx.modifier
            .kitFormField(ctx.focusState, field.key)
            .testTag("forms-field-${field.key}"),
    )
}

@Composable
private fun TimeFieldRenderer(ctx: FieldRenderContext) {
    val field = ctx.field
    val label = field.label?.let { FormsStrings.text(it) } ?: field.key
    val valueStr = ctx.value?.toString().orEmpty()
    val parsed = runCatching { LocalTime.parse(valueStr, DateTimeFormatter.ofPattern("HH:mm")) }.getOrNull()

    KitTimePickerField(
        label = label,
        valueText = valueStr,
        onTimeSelected = { hour, minute ->
            ctx.onValueChange(String.format(java.util.Locale.ROOT, "%02d:%02d", hour, minute))
        },
        initialHour = parsed?.hour ?: 10,
        initialMinute = parsed?.minute ?: 0,
        is24Hour = true,
        placeholder = field.placeholder?.let { FormsStrings.text(it) },
        error = ctx.error,
        enabled = ctx.enabled,
        modifier = ctx.modifier
            .kitFormField(ctx.focusState, field.key)
            .testTag("forms-field-${field.key}"),
    )
}

@Composable
private fun SectionHeaderRenderer(ctx: FieldRenderContext) {
    val field = ctx.field
    val title = field.label?.let { FormsStrings.text(it) }.orEmpty()
    val subtitle = field.help?.let { FormsStrings.text(it) }
    KitBandHeader(
        title = title,
        subtitle = subtitle,
        modifier = ctx.modifier.testTag("forms-field-${field.key}"),
    )
}

@Composable
private fun InfoBannerRenderer(ctx: FieldRenderContext) {
    val field = ctx.field
    val title = field.label?.let { FormsStrings.text(it) }.orEmpty()
    val body = field.help?.let { FormsStrings.text(it) }
    KitAlertBanner(
        severity = KitAlertSeverity.Info,
        message = body ?: title,
        title = if (body != null) title else null,
        modifier = ctx.modifier.testTag("forms-field-${field.key}"),
    )
}
