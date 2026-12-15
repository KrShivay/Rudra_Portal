package dev.rd.onboarding.ui

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.PressInteraction
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExposedDropdownMenuBox
import androidx.compose.material3.ExposedDropdownMenuDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.MenuAnchorType
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.SelectableDates
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.MutableState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.semantics
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.dp
import dev.rd.onboarding.OnboardingLocale
import dev.rd.onboarding.R
import dev.rd.onboarding.config.OnboardingConfigDto
import dev.rd.onboarding.config.OnboardingFieldConfigDto
import dev.rd.onboarding.flow.Address
import dev.rd.onboarding.flow.AddressEntryMode
import dev.rd.onboarding.flow.BankAccount
import dev.rd.onboarding.flow.BusinessDetails
import dev.rd.onboarding.flow.Declarations
import dev.rd.onboarding.flow.DraftField
import dev.rd.onboarding.flow.DraftField.*
import dev.rd.onboarding.flow.Gender
import dev.rd.onboarding.flow.IfscLookup
import dev.rd.onboarding.flow.IndianStates
import dev.rd.onboarding.flow.LookupKind
import dev.rd.onboarding.flow.OnboardingViewModel
import dev.rd.onboarding.flow.PersonalDetails
import dev.rd.onboarding.flow.StepState
import dev.rd.onboarding.flow.Validators
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.GregorianCalendar
import java.util.Locale
import java.util.TimeZone
import kotlinx.coroutines.delay

internal class FormDraft(val state: StepState, private val viewModel: OnboardingViewModel) {
    @Composable
    fun value(draftField: DraftField, initial: String = ""): MutableState<String> {
        val current = remember(state.currentStep, draftField, initial) {
            mutableStateOf(viewModel.draft(state.currentStep, draftField, initial))
        }
        return remember(current, viewModel) {
            object : MutableState<String> {
                override var value: String
                    get() = current.value
                    set(value) {
                        current.value = value
                        viewModel.saveDraft(state.currentStep, draftField, value)
                    }

                override fun component1() = value
                override fun component2(): (String) -> Unit = { value = it }
            }
        }
    }

    @Composable
    fun locale(): OnboardingLocale = viewModel.state.collectAsStateWithLifecycle().value.locale

    @Composable
    fun bffFieldErrors(): Map<String, String> = viewModel.state.collectAsStateWithLifecycle().value.fieldErrors

    fun config(): OnboardingConfigDto? = state.config

    fun fieldConfig(key: String): OnboardingFieldConfigDto? = state.config?.field(key)

    fun isVisible(key: String): Boolean = fieldConfig(key)?.visible != false

    @Composable
    fun label(key: String, fallbackRes: Int): String =
        fieldConfig(key)?.label?.forLocale(locale())?.takeIf(String::isNotBlank) ?: stringResource(fallbackRes)

    @Composable
    fun placeholder(key: String, fallbackRes: Int? = null): String? =
        fieldConfig(key)?.placeholder?.forLocale(locale())?.takeIf(String::isNotBlank)
            ?: fallbackRes?.let { stringResource(it) }
}

@Composable
private fun fieldErrorText(error: Validators.FieldError?, bffMessage: String? = null): String? {
    if (!bffMessage.isNullOrBlank()) return bffMessage
    return when (error) {
        null -> null
        Validators.FieldError.Required -> stringResource(R.string.rd_field_required)
        is Validators.FieldError.MinLength -> stringResource(R.string.rd_field_min_length, error.min)
        is Validators.FieldError.MaxLength -> stringResource(R.string.rd_field_max_length, error.max)
        Validators.FieldError.Pattern -> stringResource(R.string.rd_field_pattern)
        Validators.FieldError.InvalidDate -> stringResource(R.string.rd_field_pattern)
        is Validators.FieldError.MinAge -> stringResource(R.string.rd_field_min_age, error.minYears)
        is Validators.FieldError.MaxAge -> stringResource(R.string.rd_field_max_age, error.maxYears)
        Validators.FieldError.InvalidOption -> stringResource(R.string.rd_field_pattern)
        Validators.FieldError.LatinOnly -> stringResource(R.string.rd_field_latin_only)
        Validators.FieldError.InvalidEmail -> stringResource(R.string.rd_field_pattern)
    }
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
internal fun Modifier.focusOnCorrection(focused: Boolean, focusTrigger: Int = 0): Modifier {
    val focusRequester = remember { FocusRequester() }
    val bringIntoView = remember { BringIntoViewRequester() }
    LaunchedEffect(focused, focusTrigger) {
        if (focused) {
            bringIntoView.bringIntoView()
            runCatching { focusRequester.requestFocus() }
        }
    }
    return this.bringIntoViewRequester(bringIntoView).focusRequester(focusRequester)
}

@Composable
internal fun rememberBffFocusTrigger(bffErrors: Map<String, String>): Int {
    var trigger by remember { mutableStateOf(0) }
    LaunchedEffect(bffErrors) {
        if (bffErrors.isNotEmpty()) trigger++
    }
    return trigger
}

@Composable
internal fun Field(
    label: Int,
    value: String,
    onValue: (String) -> Unit,
    busy: Boolean,
    max: Int,
    keyboard: KeyboardType = KeyboardType.Text,
    tag: String? = null,
    focused: Boolean = false,
    focusTrigger: Int = 0,
    trailingIcon: (@Composable () -> Unit)? = null,
    isError: Boolean = false,
    supportingText: (@Composable () -> Unit)? = null,
    placeholder: Int? = null,
) {
    Field(
        labelText = stringResource(label),
        value = value,
        onValue = onValue,
        busy = busy,
        max = max,
        keyboard = keyboard,
        tag = tag,
        focused = focused,
        focusTrigger = focusTrigger,
        trailingIcon = trailingIcon,
        isError = isError,
        supportingText = supportingText,
        placeholderText = placeholder?.let { stringResource(it) },
    )
}

@Composable
internal fun Field(
    labelText: String,
    value: String,
    onValue: (String) -> Unit,
    busy: Boolean,
    max: Int,
    keyboard: KeyboardType = KeyboardType.Text,
    tag: String? = null,
    focused: Boolean = false,
    focusTrigger: Int = 0,
    trailingIcon: (@Composable () -> Unit)? = null,
    isError: Boolean = false,
    supportingText: (@Composable () -> Unit)? = null,
    placeholderText: String? = null,
    maskedOverride: Boolean? = null,
    revealSeconds: Int? = null,
) {
    val nonLatin = value.isNotEmpty() && !Validators.isLatinOnly(value)
    val isMasked = maskedOverride ?: (keyboard == KeyboardType.NumberPassword)
    var revealed by remember { mutableStateOf(false) }
    var revealGeneration by remember { mutableStateOf(0) }
    val revealDurationMs = (revealSeconds ?: 5).coerceAtLeast(1) * 1_000L
    LaunchedEffect(isMasked, revealed, revealGeneration, revealDurationMs) {
        if (isMasked && revealed) {
            delay(revealDurationMs)
            revealed = false
        }
    }
    val toggleIcon: @Composable () -> Unit = {
        IconButton(
            onClick = {
                revealed = !revealed
                if (revealed) revealGeneration++
            },
            enabled = !busy,
            modifier = if (tag != null) Modifier.testTag("$tag-visibility") else Modifier,
        ) {
            Icon(
                painter = painterResource(if (revealed) R.drawable.rd_ic_visibility_off else R.drawable.rd_ic_visibility),
                contentDescription = stringResource(if (revealed) R.string.rd_hide else R.string.rd_show),
                modifier = Modifier.size(20.dp),
            )
        }
    }
    val resolvedTrailingIcon: (@Composable () -> Unit)? = when {
        isMasked && trailingIcon != null -> {
            {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    toggleIcon()
                    trailingIcon()
                }
            }
        }
        isMasked -> toggleIcon
        else -> trailingIcon
    }
    OutlinedTextField(
        value = value,
        onValueChange = { onValue(it.take(max)) },
        label = { Text(labelText) },
        placeholder = placeholderText?.let { text -> { Text(text) } },
        modifier = Modifier.fillMaxWidth()
            .defaultMinSize(minHeight = 56.dp)
            .focusOnCorrection(focused, focusTrigger)
            .then(if (tag != null) Modifier.testTag(tag) else Modifier),
        enabled = !busy,
        singleLine = true,
        shape = FieldShape,
        trailingIcon = resolvedTrailingIcon,
        isError = isError || nonLatin,
        supportingText = if (nonLatin) {
            { Text(stringResource(R.string.rd_type_in_english)) }
        } else {
            supportingText
        },
        visualTransformation = if (isMasked && !revealed) PasswordVisualTransformation()
        else VisualTransformation.None,
        keyboardOptions = KeyboardOptions(
            keyboardType = keyboard,
            autoCorrectEnabled = false,
            hintLocales = EnglishKeyboardLocales,
        ),
    )
}

@Composable
internal fun CheckRow(label: Int, checked: Boolean, busy: Boolean, tag: String? = null, onChange: (Boolean) -> Unit) {
    CheckRow(stringResource(label), checked, busy, tag, onChange)
}

@Composable
internal fun CheckRow(labelText: String, checked: Boolean, busy: Boolean, tag: String? = null, onChange: (Boolean) -> Unit) {
    Row(
        modifier = Modifier.fillMaxWidth()
            .then(if (tag != null) Modifier.testTag(tag) else Modifier)
            .toggleable(checked, enabled = !busy, role = Role.Checkbox, onValueChange = onChange)
            .padding(vertical = 8.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Checkbox(checked = checked, onCheckedChange = null, enabled = !busy)
        Text(labelText, style = MaterialTheme.typography.bodyMedium)
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun Picker(
    label: Int,
    tag: String,
    value: String,
    options: List<Pair<String, String>>,
    busy: Boolean,
    searchable: Boolean = false,
    onSelect: (String) -> Unit,
) {
    Picker(stringResource(label), tag, value, options, busy, searchable, onSelect = onSelect)
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun Picker(
    labelText: String,
    tag: String,
    value: String,
    options: List<Pair<String, String>>,
    busy: Boolean,
    searchable: Boolean = false,
    focused: Boolean = false,
    focusTrigger: Int = 0,
    isError: Boolean = false,
    supportingText: (@Composable () -> Unit)? = null,
    onSelect: (String) -> Unit,
) {
    var expanded by remember { mutableStateOf(false) }
    val canOpen = !busy && options.isNotEmpty()
    val fieldLabel = labelText
    val display = options.firstOrNull { it.first == value }?.second ?: value
    val useSheet = searchable || options.size > 8

    ExposedDropdownMenuBox(
        expanded = expanded && !useSheet,
        onExpandedChange = { next -> if (canOpen) expanded = next },
    ) {
        OutlinedTextField(
            value = display,
            onValueChange = {},
            readOnly = true,
            enabled = canOpen,
            singleLine = true,
            shape = FieldShape,
            label = { Text(fieldLabel) },
            placeholder = { Text(stringResource(R.string.rd_select_option, fieldLabel)) },
            isError = isError,
            supportingText = supportingText,
            trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(expanded = expanded) },
            colors = ExposedDropdownMenuDefaults.outlinedTextFieldColors(),
            modifier = Modifier
                .menuAnchor(MenuAnchorType.PrimaryNotEditable, enabled = canOpen)
                .fillMaxWidth()
                .defaultMinSize(minHeight = 56.dp)
                .focusOnCorrection(focused, focusTrigger)
                .testTag(tag),
        )
        if (!useSheet) {
            ExposedDropdownMenu(
                expanded = expanded,
                onDismissRequest = { expanded = false },
            ) {
                options.forEach { (key, text) ->
                    DropdownMenuItem(
                        text = { Text(text) },
                        onClick = {
                            expanded = false
                            onSelect(key)
                        },
                        contentPadding = ExposedDropdownMenuDefaults.ItemContentPadding,
                        modifier = Modifier.testTag("$tag-option-$key"),
                    )
                }
            }
        }
    }

    if (useSheet && expanded) {
        SearchablePickerSheet(
            title = fieldLabel,
            tag = tag,
            selectedKey = value,
            options = options,
            onSelect = { key ->
                expanded = false
                onSelect(key)
            },
            onDismiss = { expanded = false },
        )
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun SearchablePickerSheet(
    title: String,
    tag: String,
    selectedKey: String,
    options: List<Pair<String, String>>,
    onSelect: (String) -> Unit,
    onDismiss: () -> Unit,
) {
    var query by remember { mutableStateOf("") }
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    val filtered = remember(options, query) {
        val needle = query.trim()
        if (needle.isEmpty()) options else options.filter { it.second.contains(needle, ignoreCase = true) }
    }
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
    ) {
        Column(
            modifier = Modifier.fillMaxWidth().navigationBarsPadding().padding(horizontal = 20.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text(title, style = MaterialTheme.typography.titleLarge)
            OutlinedTextField(
                value = query,
                onValueChange = { query = it },
                singleLine = true,
                shape = FieldShape,
                placeholder = { Text(stringResource(R.string.rd_search)) },
                keyboardOptions = KeyboardOptions(
                    autoCorrectEnabled = false,
                    hintLocales = EnglishKeyboardLocales,
                ),
                leadingIcon = {
                    Icon(
                        painter = painterResource(R.drawable.rd_ic_search),
                        contentDescription = null,
                        modifier = Modifier.size(18.dp),
                    )
                },
                modifier = Modifier.fillMaxWidth().defaultMinSize(minHeight = 56.dp).testTag("$tag-search"),
            )
            if (filtered.isEmpty()) {
                Text(
                    stringResource(R.string.rd_no_matches),
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(vertical = 20.dp),
                )
            } else {
                LazyColumn(modifier = Modifier.fillMaxWidth().heightIn(max = 360.dp)) {
                    items(filtered, key = { it.first }) { (key, text) ->
                        val selected = key == selectedKey
                        Row(
                            modifier = Modifier.fillMaxWidth()
                                .defaultMinSize(minHeight = 48.dp)
                                .testTag("$tag-option-$key")
                                .clickable { onSelect(key) }
                                .padding(horizontal = 4.dp, vertical = 12.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                text = text,
                                style = MaterialTheme.typography.bodyLarge,
                                color = if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurface,
                                modifier = Modifier.weight(1f),
                            )
                            if (selected) {
                                Icon(
                                    painter = painterResource(R.drawable.rd_ic_check_circle),
                                    contentDescription = null,
                                    tint = MaterialTheme.colorScheme.primary,
                                    modifier = Modifier.size(18.dp),
                                )
                            }
                        }
                        HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.5f))
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun DobField(
    value: String,
    busy: Boolean,
    nowMillis: () -> Long = System::currentTimeMillis,
    focused: Boolean = false,
    focusTrigger: Int = 0,
    labelText: String? = null,
    minAgeYears: Int? = null,
    maxAgeYears: Int? = null,
    bffError: String? = null,
    requiredError: String? = null,
    onSelect: (String) -> Unit,
) {
    var open by remember { mutableStateOf(false) }
    val interactionSource = remember { MutableInteractionSource() }
    LaunchedEffect(interactionSource, busy) {
        interactionSource.interactions.collect { interaction ->
            if (!busy && interaction is PressInteraction.Release) open = true
        }
    }
    val openLabel = stringResource(R.string.rd_dob_select)
    val now = nowMillis()
    val effectiveMinAge = minAgeYears
    val effectiveMaxAge = maxAgeYears
    val dobTooYoung = value.isNotEmpty() && effectiveMinAge != null &&
        !Validators.isDob(value, minAgeYears = effectiveMinAge, nowMillis = now)
    val dobTooOld = value.isNotEmpty() && effectiveMaxAge != null &&
        !Validators.isDob(value, maxAgeYears = effectiveMaxAge, nowMillis = now)
    val dobMalformed = value.isNotEmpty() && !Validators.isDob(value, nowMillis = now)
    val errorText = when {
        !bffError.isNullOrBlank() -> bffError
        dobTooYoung -> stringResource(R.string.rd_field_min_age, effectiveMinAge!!)
        dobTooOld -> stringResource(R.string.rd_field_max_age, effectiveMaxAge!!)
        dobMalformed -> stringResource(R.string.rd_field_pattern)
        !requiredError.isNullOrBlank() -> requiredError
        else -> null
    }
    OutlinedTextField(
        value = value,
        onValueChange = {},
        readOnly = true,
        enabled = !busy,
        singleLine = true,
        shape = FieldShape,
        label = { Text(labelText ?: stringResource(R.string.rd_dob)) },
        placeholder = { Text("YYYY-MM-DD") },
        isError = errorText != null,
        supportingText = errorText?.let { msg -> { Text(msg) } },
        trailingIcon = {
            IconButton(onClick = { if (!busy) open = true }, enabled = !busy) {
                Icon(
                    painter = painterResource(R.drawable.rd_ic_calendar),
                    contentDescription = openLabel,
                    modifier = Modifier.size(20.dp),
                )
            }
        },
        interactionSource = interactionSource,
        modifier = Modifier.fillMaxWidth()
            .defaultMinSize(minHeight = 56.dp)
            .focusOnCorrection(focused, focusTrigger)
            .testTag("dob")
            .semantics {
                onClick(label = openLabel) {
                    if (!busy) open = true
                    !busy
                }
            },
    )
    if (open) {
        val minDobUtcStart = remember(now, effectiveMaxAge) { DobPicker.minSelectableUtcMillis(now, effectiveMaxAge) }
        val maxDobUtcStart = remember(now, effectiveMinAge) { DobPicker.maxSelectableUtcMillis(now, effectiveMinAge) }
        val minYear = remember(minDobUtcStart) { DobPicker.utcYearOf(minDobUtcStart).coerceAtLeast(1900) }
        val maxYear = remember(maxDobUtcStart) { DobPicker.utcYearOf(maxDobUtcStart) }
        val initialMillis = remember(value, minDobUtcStart, maxDobUtcStart) {
            DobPicker.parseIsoMillis(value)?.takeIf {
                DobPicker.utcYearOf(it) in minYear..maxYear &&
                    DobPicker.isSelectableUtcMillis(it, maxDobUtcStart, minDobUtcStart)
            }
        }
        val initialDisplayed = remember(value, minDobUtcStart, maxDobUtcStart) {
            DobPicker.parseIsoMillis(value)?.takeIf { DobPicker.utcYearOf(it) in minYear..maxYear } ?: maxDobUtcStart
        }
        val pickerState = rememberDatePickerState(
            initialSelectedDateMillis = initialMillis,
            initialDisplayedMonthMillis = initialDisplayed,
            yearRange = minYear..maxYear,
            selectableDates = object : SelectableDates {
                override fun isSelectableDate(utcTimeMillis: Long): Boolean =
                    DobPicker.isSelectableUtcMillis(utcTimeMillis, maxDobUtcStart, minDobUtcStart)

                override fun isSelectableYear(year: Int): Boolean = year in minYear..maxYear
            },
        )
        DatePickerDialog(
            onDismissRequest = { open = false },
            confirmButton = {
                TextButton(
                    onClick = {
                        pickerState.selectedDateMillis?.let { onSelect(DobPicker.formatIso(it)) }
                        open = false
                    },
                    enabled = pickerState.selectedDateMillis != null,
                    modifier = Modifier.testTag("dob-confirm"),
                ) {
                    Text(stringResource(R.string.rd_ok))
                }
            },
            dismissButton = {
                TextButton(
                    onClick = { open = false },
                    modifier = Modifier.testTag("dob-cancel"),
                ) {
                    Text(stringResource(R.string.rd_cancel))
                }
            },
        ) {
            DatePicker(state = pickerState, modifier = Modifier.testTag("dob-picker"))
        }
    }
}

internal object DobPicker {
    private val utc = TimeZone.getTimeZone("UTC")
    private val ist = TimeZone.getTimeZone("Asia/Kolkata")

    fun formatIso(utcMillis: Long): String = SimpleDateFormat("yyyy-MM-dd", Locale.ROOT).apply {
        timeZone = utc
    }.format(Date(utcMillis))

    fun parseIsoMillis(iso: String): Long? {
        if (!Regex("[0-9]{4}-[0-9]{2}-[0-9]{2}").matches(iso)) return null
        val (year, month, day) = iso.split('-').map(String::toInt)
        if (year <= 0) return null
        val cal = GregorianCalendar(utc).apply {
            clear()
            isLenient = false
            set(year, month - 1, day, 0, 0, 0)
        }
        return runCatching { cal.timeInMillis }.getOrNull()
    }

    fun utcStartOfDayMillis(wallMillis: Long): Long {
        val local = GregorianCalendar(ist).apply { timeInMillis = wallMillis }
        return GregorianCalendar(utc).apply {
            clear()
            set(local.get(Calendar.YEAR), local.get(Calendar.MONTH), local.get(Calendar.DAY_OF_MONTH), 0, 0, 0)
        }.timeInMillis
    }

    fun maxSelectableUtcMillis(wallMillis: Long, minAgeYears: Int? = null): Long {
        val local = GregorianCalendar(ist).apply {
            timeInMillis = wallMillis
            if (minAgeYears != null) add(Calendar.YEAR, -minAgeYears)
        }
        return GregorianCalendar(utc).apply {
            clear()
            set(local.get(Calendar.YEAR), local.get(Calendar.MONTH), local.get(Calendar.DAY_OF_MONTH), 0, 0, 0)
        }.timeInMillis
    }

    fun minSelectableUtcMillis(wallMillis: Long, maxAgeYears: Int? = null): Long {
        if (maxAgeYears == null) {
            return GregorianCalendar(utc).apply {
                clear()
                set(1900, Calendar.JANUARY, 1, 0, 0, 0)
            }.timeInMillis
        }
        val local = GregorianCalendar(ist).apply {
            timeInMillis = wallMillis
            add(Calendar.YEAR, -(maxAgeYears + 1))
            add(Calendar.DAY_OF_MONTH, 1)
        }
        return GregorianCalendar(utc).apply {
            clear()
            set(local.get(Calendar.YEAR), local.get(Calendar.MONTH), local.get(Calendar.DAY_OF_MONTH), 0, 0, 0)
        }.timeInMillis
    }

    fun utcYearOf(utcMillis: Long): Int = GregorianCalendar(utc).apply { timeInMillis = utcMillis }.get(Calendar.YEAR)

    fun isSelectableUtcMillis(
        utcMillis: Long,
        maxSelectableUtcMillis: Long,
        minSelectableUtcMillis: Long = Long.MIN_VALUE,
    ): Boolean = utcMillis in minSelectableUtcMillis..maxSelectableUtcMillis
}

private const val SELECT_OTHER_CODE = "Other"

private fun resolveSelectChoice(saved: String, knownCodes: Set<String>, allowOther: Boolean): Pair<String, String> =
    when {
        saved.isBlank() -> "" to ""
        saved in knownCodes -> saved to ""
        allowOther -> SELECT_OTHER_CODE to saved
        else -> saved to ""
    }

@Composable
private fun buildSelectOptions(
    fieldConfig: OnboardingFieldConfigDto?,
    locale: OnboardingLocale,
    fallbackOptions: List<Pair<String, Int>>,
    includeOther: Boolean,
): List<Pair<String, String>> {
    val base = fieldConfig?.options?.map { it.code to it.label.forLocale(locale) }
        ?: fallbackOptions.map { (code, res) -> code to stringResource(res) }
    return if (includeOther && base.none { it.first == SELECT_OTHER_CODE }) {
        base + (SELECT_OTHER_CODE to stringResource(R.string.rd_other))
    } else {
        base
    }
}

@Composable
internal fun PersonalForm(form: FormDraft, busy: Boolean, onBack: () -> Unit, submit: (PersonalDetails) -> Unit) {
    val saved = form.state.details.personal
    val locale = form.locale()
    val bffErrors = form.bffFieldErrors()
    val config = form.config()

    var name by form.value(NAME, saved.name)
    var dob by form.value(DOB, saved.dob)
    var email by form.value(EMAIL, saved.email)
    var gender by form.value(GENDER, saved.gender?.name?.lowercase(Locale.ROOT).orEmpty())
    var education by form.value(EDUCATION, saved.education.orEmpty())
    var marital by form.value(MARITAL_STATUS, saved.maritalStatus.orEmpty())
    var religion by form.value(RELIGION, saved.religion.orEmpty())
    var referral by form.value(REFERRAL, saved.referralCode.orEmpty())
    var employee by form.value(EMPLOYEE, saved.employeeCode.orEmpty())

    val eduCfg = form.fieldConfig("personal.education")
    val eduAllowOther = eduCfg?.allowOther == true
    val eduOptions = buildSelectOptions(
        eduCfg, locale,
        listOf(
            "Below 10th" to R.string.rd_edu_below_10th,
            "10th pass" to R.string.rd_edu_10th,
            "12th pass" to R.string.rd_edu_12th,
            "Diploma" to R.string.rd_edu_diploma,
            "Graduate" to R.string.rd_edu_graduate,
            "Postgraduate" to R.string.rd_edu_postgraduate,
        ),
        includeOther = eduAllowOther || eduCfg == null,
    )
    val eduKnown = remember(eduOptions) { eduOptions.map { it.first }.filter { it != SELECT_OTHER_CODE }.toSet() }

    val maritalCfg = form.fieldConfig("personal.maritalStatus")
    val maritalAllowOther = maritalCfg?.allowOther == true
    val maritalOptions = buildSelectOptions(
        maritalCfg, locale,
        listOf(
            "Single" to R.string.rd_marital_single,
            "Married" to R.string.rd_marital_married,
            "Divorced" to R.string.rd_marital_divorced,
            "Widowed" to R.string.rd_marital_widowed,
        ),
        includeOther = maritalAllowOther || maritalCfg == null,
    )
    val maritalKnown = remember(maritalOptions) { maritalOptions.map { it.first }.filter { it != SELECT_OTHER_CODE }.toSet() }

    var educationChoice by remember(saved.education, eduKnown) {
        mutableStateOf(resolveSelectChoice(education, eduKnown, eduAllowOther || eduCfg == null).first)
    }
    var educationOther by remember(saved.education, eduKnown) {
        mutableStateOf(resolveSelectChoice(education, eduKnown, eduAllowOther || eduCfg == null).second)
    }
    var maritalChoice by remember(saved.maritalStatus, maritalKnown) {
        mutableStateOf(resolveSelectChoice(marital, maritalKnown, maritalAllowOther || maritalCfg == null).first)
    }
    var maritalOther by remember(saved.maritalStatus, maritalKnown) {
        mutableStateOf(resolveSelectChoice(marital, maritalKnown, maritalAllowOther || maritalCfg == null).second)
    }

    val resolvedEducation = if (form.isVisible("personal.education")) {
        if (educationChoice == SELECT_OTHER_CODE) educationOther.optional() else educationChoice.optional()
    } else null
    val resolvedMarital = if (form.isVisible("personal.maritalStatus")) {
        if (maritalChoice == SELECT_OTHER_CODE) maritalOther.optional() else maritalChoice.optional()
    } else null
    val resolvedGender = if (form.isVisible("personal.gender")) {
        Gender.entries.firstOrNull { it.name.equals(gender, ignoreCase = true) }
    } else null

    val details = PersonalDetails(
        name = if (form.isVisible("personal.name")) name.trim() else "",
        dob = if (form.isVisible("personal.dob")) dob.trim() else "",
        email = if (form.isVisible("personal.email")) email.trim() else "",
        gender = resolvedGender,
        education = resolvedEducation,
        maritalStatus = resolvedMarital,
        religion = if (form.isVisible("personal.religion")) religion.optional() else null,
        referralCode = if (form.isVisible("personal.referralCode")) referral.optional() else null,
        employeeCode = if (form.isVisible("personal.employeeCode")) employee.optional() else null,
    )
    val focus = form.state.focusedField
    var attempted by remember { mutableStateOf(false) }
    var attemptTrigger by remember { mutableStateOf(0) }
    val focusTrigger = attemptTrigger + rememberBffFocusTrigger(bffErrors)

    @Composable
    fun errFor(key: String, value: String?, defaultRequired: Boolean = false, requiredRes: Int = R.string.rd_field_required): String? {
        val fieldName = key.substringAfter('.')
        val bffMsg = bffErrors["data.$fieldName"] ?: bffErrors[key] ?: bffErrors[fieldName]
        if (!bffMsg.isNullOrBlank()) return bffMsg
        if (value.isNullOrBlank()) {
            val isRequired = form.fieldConfig(key)?.required ?: defaultRequired
            return if (attempted && isRequired) stringResource(requiredRes) else null
        }
        return fieldErrorText(Validators.validateField(key, value, form.fieldConfig(key)), null)
    }

    val nameErr = if (form.isVisible("personal.name")) errFor("personal.name", name, defaultRequired = true, R.string.rd_err_enter_name) else null
    val dobCfg = form.fieldConfig("personal.dob")
    val dobBffErr = bffErrors["data.dob"] ?: bffErrors["personal.dob"] ?: bffErrors["dob"]
    val dobRequired = dobCfg?.required ?: true
    val dobEmptyErr = if (attempted && dobRequired && dob.isBlank()) stringResource(R.string.rd_err_enter_dob) else null
    val dobErr = dobBffErr ?: dobEmptyErr ?: if (dob.isNotEmpty() && !Validators.isDob(dob, dobCfg?.minAgeYears ?: if (dobCfg == null) 18 else null, dobCfg?.maxAgeYears)) stringResource(R.string.rd_field_pattern) else null
    val emailErr = if (form.isVisible("personal.email")) errFor("personal.email", email, defaultRequired = true, R.string.rd_err_enter_email) else null
    val genderErr = if (form.isVisible("personal.gender")) errFor("personal.gender", gender.ifBlank { null }, defaultRequired = false, R.string.rd_err_select_gender) else null
    val eduErr = if (form.isVisible("personal.education")) errFor("personal.education", resolvedEducation, defaultRequired = true, R.string.rd_err_select_education) else null
    val maritalErr = if (form.isVisible("personal.maritalStatus")) errFor("personal.maritalStatus", resolvedMarital, defaultRequired = false, R.string.rd_err_select_marital) else null
    val religionErr = if (form.isVisible("personal.religion")) errFor("personal.religion", religion, defaultRequired = false) else null
    val referralErr = if (form.isVisible("personal.referralCode")) errFor("personal.referralCode", referral, defaultRequired = false) else null
    val employeeErr = if (form.isVisible("personal.employeeCode")) errFor("personal.employeeCode", employee, defaultRequired = false) else null

    val firstErrorKey = listOf(
        "personal.name" to nameErr,
        "personal.dob" to dobErr,
        "personal.email" to emailErr,
        "personal.gender" to genderErr,
        "personal.education" to eduErr,
        "personal.maritalStatus" to maritalErr,
        "personal.religion" to religionErr,
        "personal.referralCode" to referralErr,
        "personal.employeeCode" to employeeErr,
    ).firstOrNull { it.second != null }?.first ?: focus

    RdSectionCard(title = R.string.rd_section_identity) {
        if (form.isVisible("personal.name")) {
            Field(
                labelText = form.label("personal.name", R.string.rd_name),
                value = name,
                onValue = { name = it },
                busy = busy,
                max = form.fieldConfig("personal.name")?.maxLength ?: 100,
                tag = "personal-name",
                focused = firstErrorKey == "personal.name",
                focusTrigger = focusTrigger,
                isError = nameErr != null,
                supportingText = nameErr?.let { msg -> { Text(msg) } },
                placeholderText = form.placeholder("personal.name", R.string.rd_sample_name),
            )
        }
        if (form.isVisible("personal.dob")) {
            DobField(
                value = dob,
                busy = busy,
                focused = firstErrorKey == "personal.dob",
                focusTrigger = focusTrigger,
                labelText = form.label("personal.dob", R.string.rd_dob),
                minAgeYears = dobCfg?.minAgeYears ?: if (dobCfg == null) 18 else null,
                maxAgeYears = dobCfg?.maxAgeYears,
                bffError = dobBffErr,
                requiredError = dobEmptyErr,
            ) { dob = it }
        }
        if (form.isVisible("personal.email")) {
            Field(
                labelText = form.label("personal.email", R.string.rd_email),
                value = email,
                onValue = { email = it },
                busy = busy,
                max = form.fieldConfig("personal.email")?.maxLength ?: 50,
                keyboard = KeyboardType.Email,
                tag = "personal-email",
                focused = firstErrorKey == "personal.email",
                focusTrigger = focusTrigger,
                isError = emailErr != null,
                supportingText = emailErr?.let { msg -> { Text(msg) } },
                placeholderText = form.placeholder("personal.email"),
            )
        }
        if (form.isVisible("personal.gender")) {
            val genderCfg = form.fieldConfig("personal.gender")
            val genderOptions = buildList {
                if (genderCfg?.required != true) add("" to stringResource(R.string.rd_unspecified))
                val fromCfg = genderCfg?.options?.map { it.code to it.label.forLocale(locale) }
                if (fromCfg != null) {
                    addAll(fromCfg)
                } else {
                    add("male" to stringResource(R.string.rd_male))
                    add("female" to stringResource(R.string.rd_female))
                    add("other" to stringResource(R.string.rd_other))
                }
            }
            Picker(
                labelText = form.label("personal.gender", R.string.rd_gender),
                tag = "gender",
                value = gender,
                options = genderOptions,
                busy = busy,
                focused = firstErrorKey == "personal.gender",
                focusTrigger = focusTrigger,
                isError = genderErr != null,
                supportingText = genderErr?.let { msg -> { Text(msg) } },
            ) { gender = it }
        }
    }
    val showContactProfile = form.isVisible("personal.education") ||
        form.isVisible("personal.maritalStatus") ||
        form.isVisible("personal.religion")
    if (showContactProfile) {
        RdSectionCard(title = R.string.rd_section_contact_profile) {
            if (form.isVisible("personal.education")) {
                Picker(
                    labelText = form.label("personal.education", R.string.rd_education),
                    tag = "education",
                    value = educationChoice,
                    options = eduOptions,
                    busy = busy,
                    focused = educationChoice != SELECT_OTHER_CODE && firstErrorKey == "personal.education",
                    focusTrigger = focusTrigger,
                    isError = educationChoice != SELECT_OTHER_CODE && eduErr != null,
                    supportingText = if (educationChoice != SELECT_OTHER_CODE) eduErr?.let { msg -> { Text(msg) } } else null,
                ) { chosen ->
                    educationChoice = chosen
                    education = if (chosen == SELECT_OTHER_CODE) educationOther else chosen
                }
                if (educationChoice == SELECT_OTHER_CODE) {
                    val otherMax = eduCfg?.otherMaxLength ?: eduCfg?.maxLength ?: 80
                    Field(
                        labelText = stringResource(R.string.rd_edu_other_label),
                        value = educationOther,
                        onValue = {
                            educationOther = it
                            education = it
                        },
                        busy = busy,
                        max = otherMax,
                        tag = "education-other",
                        focused = firstErrorKey == "personal.education",
                        focusTrigger = focusTrigger,
                        isError = eduErr != null,
                        supportingText = eduErr?.let { msg -> { Text(msg) } },
                    )
                }
            }
            if (form.isVisible("personal.maritalStatus")) {
                Picker(
                    labelText = form.label("personal.maritalStatus", R.string.rd_marital),
                    tag = "marital-status",
                    value = maritalChoice,
                    options = maritalOptions,
                    busy = busy,
                    focused = maritalChoice != SELECT_OTHER_CODE && firstErrorKey == "personal.maritalStatus",
                    focusTrigger = focusTrigger,
                    isError = maritalChoice != SELECT_OTHER_CODE && maritalErr != null,
                    supportingText = if (maritalChoice != SELECT_OTHER_CODE) maritalErr?.let { msg -> { Text(msg) } } else null,
                ) { chosen ->
                    maritalChoice = chosen
                    marital = if (chosen == SELECT_OTHER_CODE) maritalOther else chosen
                }
                if (maritalChoice == SELECT_OTHER_CODE) {
                    val otherMax = maritalCfg?.otherMaxLength ?: maritalCfg?.maxLength ?: 80
                    Field(
                        labelText = stringResource(R.string.rd_marital_other_label),
                        value = maritalOther,
                        onValue = {
                            maritalOther = it
                            marital = it
                        },
                        busy = busy,
                        max = otherMax,
                        tag = "marital-other",
                        focused = firstErrorKey == "personal.maritalStatus",
                        focusTrigger = focusTrigger,
                        isError = maritalErr != null,
                        supportingText = maritalErr?.let { msg -> { Text(msg) } },
                    )
                }
            }
            if (form.isVisible("personal.religion")) {
                Field(
                    labelText = form.label("personal.religion", R.string.rd_religion),
                    value = religion,
                    onValue = { religion = it },
                    busy = busy,
                    max = form.fieldConfig("personal.religion")?.maxLength ?: 80,
                    focused = firstErrorKey == "personal.religion",
                    focusTrigger = focusTrigger,
                    isError = religionErr != null,
                    supportingText = religionErr?.let { msg -> { Text(msg) } },
                    placeholderText = form.placeholder("personal.religion"),
                )
            }
        }
    }
    val showOptionalCodes = form.isVisible("personal.referralCode") || form.isVisible("personal.employeeCode")
    if (showOptionalCodes) {
        RdSectionCard(title = R.string.rd_section_optional_codes) {
            if (form.isVisible("personal.referralCode")) {
                Field(
                    labelText = form.label("personal.referralCode", R.string.rd_referral),
                    value = referral,
                    onValue = { referral = it },
                    busy = busy,
                    max = form.fieldConfig("personal.referralCode")?.maxLength ?: 6,
                    focused = firstErrorKey == "personal.referralCode",
                    focusTrigger = focusTrigger,
                    isError = referralErr != null,
                    supportingText = referralErr?.let { msg -> { Text(msg) } },
                    placeholderText = form.placeholder("personal.referralCode"),
                )
            }
            if (form.isVisible("personal.employeeCode")) {
                Field(
                    labelText = form.label("personal.employeeCode", R.string.rd_employee),
                    value = employee,
                    onValue = { employee = it },
                    busy = busy,
                    max = form.fieldConfig("personal.employeeCode")?.maxLength ?: 100,
                    focused = firstErrorKey == "personal.employeeCode",
                    focusTrigger = focusTrigger,
                    isError = employeeErr != null,
                    supportingText = employeeErr?.let { msg -> { Text(msg) } },
                    placeholderText = form.placeholder("personal.employeeCode"),
                )
            }
        }
    }
    ValidatedContinue(
        valid = Validators.isPersonal(details, config),
        busy = busy,
        onBack = onBack,
        onAttemptInvalid = {
            attempted = true
            attemptTrigger++
        },
    ) { submit(details) }
}

@Composable
internal fun AddressForm(form: FormDraft, busy: Boolean, model: OnboardingViewModel, submit: (Address) -> Unit) {
    val uiState by model.state.collectAsStateWithLifecycle()
    val step = form.state
    val address = step.details.address
    var line1 by form.value(LINE1, address.line1)
    var line2 by form.value(LINE2, address.line2.orEmpty())
    var pincode by form.value(PINCODE, address.pincode)
    var state by form.value(STATE, address.state)
    var district by form.value(DISTRICT, address.district)
    var tehsil by form.value(TEHSIL, address.tehsil)
    var city by form.value(CITY, address.city.orEmpty())
    var entryModeRaw by form.value(ENTRY_MODE, address.entryMode?.name ?: "")
    val isManual = entryModeRaw == AddressEntryMode.MANUAL.name
    val lookup = step.postal?.takeIf { it.pincode == pincode }
    val entryMode = if (isManual) AddressEntryMode.MANUAL else AddressEntryMode.LOOKUP
    val result = Address(
        line1 = line1.trim(),
        line2 = line2.optional(),
        pincode = pincode,
        state = state.trim(),
        district = district.trim(),
        tehsil = tehsil.trim(),
        city = if (form.isVisible("address.city")) city.optional() else null,
        entryMode = entryMode,
    )
    val samePostal = address.pincode == pincode && address.state == state &&
        address.district == district && address.tehsil == tehsil
    var lastAutoLookedUp by remember(step.currentStep) {
        mutableStateOf(lookup?.pincode)
    }

    LaunchedEffect(pincode, isManual, busy) {
        if (!isManual && !busy && Validators.isPincode(pincode) && pincode != lastAutoLookedUp && lookup == null) {
            lastAutoLookedUp = pincode
            model.lookupPostal(pincode)
        }
    }

    LaunchedEffect(lookup, isManual) {
        if (!isManual && lookup != null) {
            if (state != lookup.state) state = lookup.state
            if (district != lookup.district) district = lookup.district
            tehsil = when {
                lookup.tehsils.size == 1 -> lookup.tehsils.first()
                tehsil in lookup.tehsils -> tehsil
                else -> ""
            }
        }
    }

    val focus = step.focusedField
    val locale = form.locale()
    val bffErrors = form.bffFieldErrors()
    val config = form.config()
    var attempted by remember { mutableStateOf(false) }
    var attemptTrigger by remember { mutableStateOf(0) }
    val focusTrigger = attemptTrigger + rememberBffFocusTrigger(bffErrors)
    val lookupRunningLabel = stringResource(R.string.rd_lookup_pincode_running)
    val lookupActionLabel = stringResource(R.string.rd_lookup_pincode)
    val entryModeCfg = form.fieldConfig("address.entryMode")
    val manualOptionLabel = entryModeCfg?.options?.firstOrNull { it.code == "manual" }?.label?.forLocale(locale)
        ?: stringResource(R.string.rd_enter_manually)
    val lookupOptionLabel = entryModeCfg?.options?.firstOrNull { it.code == "lookup" }?.label?.forLocale(locale)
        ?: stringResource(R.string.rd_use_pincode_lookup)

    @Composable
    fun addrErr(key: String, value: String?, defaultRequired: Boolean = false, requiredRes: Int = R.string.rd_field_required): String? {
        val fieldName = key.substringAfter('.')
        val bffMsg = bffErrors["data.$fieldName"] ?: bffErrors[key] ?: bffErrors[fieldName]
        if (!bffMsg.isNullOrBlank()) return bffMsg
        if (value.isNullOrBlank()) {
            val isRequired = form.fieldConfig(key)?.required ?: defaultRequired
            return if (attempted && isRequired) stringResource(requiredRes) else null
        }
        return fieldErrorText(Validators.validateField(key, value, form.fieldConfig(key)), null)
    }

    val line1Err = if (form.isVisible("address.line1")) addrErr("address.line1", line1, defaultRequired = true, R.string.rd_err_enter_address) else null
    val line2Err = if (form.isVisible("address.line2")) addrErr("address.line2", line2, defaultRequired = false) else null
    val basePinErr = if (form.isVisible("address.pincode")) addrErr("address.pincode", pincode, defaultRequired = true, R.string.rd_err_enter_pincode) else null
    val needsPostalLookup = !isManual && !samePostal && lookup == null && Validators.isPincode(pincode)
    val pinErr = basePinErr ?: if (attempted && needsPostalLookup) stringResource(R.string.rd_err_lookup_pincode) else null
    val stateErr = if (form.isVisible("address.state")) addrErr("address.state", state, defaultRequired = true, R.string.rd_err_select_state) else null
    val districtBff = bffErrors["data.district"] ?: bffErrors["address.district"] ?: bffErrors["district"]
    val districtInvalid = isManual && district.isNotEmpty() && !Validators.isManualRegion(district)
    val districtEmptyErr = if (attempted && (form.fieldConfig("address.district")?.required ?: true) && district.isBlank()) {
        stringResource(R.string.rd_err_enter_district)
    } else null
    val districtErr = districtBff ?: if (districtInvalid) stringResource(R.string.rd_manual_region_hint) else districtEmptyErr
    val tehsilBff = bffErrors["data.tehsil"] ?: bffErrors["address.tehsil"] ?: bffErrors["tehsil"]
    val tehsilInvalid = isManual && tehsil.isNotEmpty() && !Validators.isManualRegion(tehsil)
    val tehsilEmptyErr = if (attempted && (form.fieldConfig("address.tehsil")?.required ?: true) && tehsil.isBlank()) {
        stringResource(R.string.rd_err_enter_tehsil)
    } else null
    val tehsilErr = tehsilBff ?: if (tehsilInvalid) stringResource(R.string.rd_manual_region_hint) else tehsilEmptyErr
    val cityErr = if (form.isVisible("address.city")) addrErr("address.city", city, defaultRequired = false) else null

    val firstErrorKey = listOf(
        "address.line1" to line1Err,
        "address.line2" to line2Err,
        "address.pincode" to pinErr,
        "address.state" to stateErr,
        "address.district" to districtErr,
        "address.tehsil" to tehsilErr,
        "address.city" to cityErr,
    ).firstOrNull { it.second != null }?.first ?: focus

    RdSectionCard(title = R.string.rd_section_address) {
        if (form.isVisible("address.line1")) {
            Field(
                labelText = form.label("address.line1", R.string.rd_line1),
                value = line1,
                onValue = { line1 = it },
                busy = busy,
                max = form.fieldConfig("address.line1")?.maxLength ?: 160,
                tag = "address-line1",
                focused = firstErrorKey == "address.line1",
                focusTrigger = focusTrigger,
                isError = line1Err != null,
                supportingText = line1Err?.let { msg -> { Text(msg) } },
                placeholderText = form.placeholder("address.line1", R.string.rd_sample_address_line1),
            )
        }
        if (form.isVisible("address.line2")) {
            Field(
                labelText = form.label("address.line2", R.string.rd_line2),
                value = line2,
                onValue = { line2 = it },
                busy = busy,
                max = form.fieldConfig("address.line2")?.maxLength ?: 160,
                focused = firstErrorKey == "address.line2",
                focusTrigger = focusTrigger,
                isError = line2Err != null,
                supportingText = line2Err?.let { msg -> { Text(msg) } },
                placeholderText = form.placeholder("address.line2"),
            )
        }
    }
    RdSectionCard(title = R.string.rd_section_region) {
        if (form.isVisible("address.pincode")) {
            Field(
                labelText = form.label("address.pincode", R.string.rd_pincode),
                value = pincode,
                onValue = {
                    val maxLen = form.fieldConfig("address.pincode")?.maxLength ?: 6
                    val digits = Validators.digits(it, maxLen)
                    if (digits != pincode) {
                        pincode = digits
                        if (!isManual) {
                            state = ""
                            district = ""
                            tehsil = ""
                        }
                        if (digits.length < maxLen) {
                            lastAutoLookedUp = null
                            model.cancelPostalLookup()
                        }
                    }
                },
                busy = busy,
                max = form.fieldConfig("address.pincode")?.maxLength ?: 6,
                keyboard = KeyboardType.Number,
                tag = "pincode",
                focused = firstErrorKey == "address.pincode",
                focusTrigger = focusTrigger,
                isError = pinErr != null,
                supportingText = pinErr?.let { msg -> { Text(msg) } },
                placeholderText = form.placeholder("address.pincode"),
                trailingIcon = if (!isManual) {
                    {
                        if (uiState.postalLookupBusy) {
                            Box(
                                modifier = Modifier.size(48.dp),
                                contentAlignment = Alignment.Center,
                            ) {
                                CircularProgressIndicator(
                                    modifier = Modifier
                                        .size(18.dp)
                                        .semantics { contentDescription = lookupRunningLabel }
                                        .testTag("lookup-pincode-progress"),
                                    strokeWidth = 2.dp,
                                )
                            }
                        } else {
                            IconButton(
                                onClick = { model.lookupPostal(pincode) },
                                enabled = !busy && Validators.isPincode(pincode),
                                modifier = Modifier.size(48.dp).testTag("lookup-pincode-icon"),
                            ) {
                                Icon(
                                    painter = painterResource(R.drawable.rd_ic_my_location),
                                    contentDescription = lookupActionLabel,
                                    modifier = Modifier.size(20.dp),
                                )
                            }
                        }
                    }
                } else {
                    null
                },
            )
        }
        if (!isManual) {
            if (form.isVisible("address.state")) {
                Picker(
                    form.label("address.state", R.string.rd_state), "postal-state", state,
                    lookup?.let { listOf(it.state to it.state) }.orEmpty(),
                    busy, searchable = true,
                    focused = firstErrorKey == "address.state",
                    focusTrigger = focusTrigger,
                    isError = stateErr != null,
                    supportingText = stateErr?.let { msg -> { Text(msg) } },
                ) {
                    state = it
                    district = ""
                    tehsil = ""
                }
            }
            if (form.isVisible("address.district")) {
                Picker(
                    form.label("address.district", R.string.rd_district), "postal-district", district,
                    lookup?.takeIf { it.state == state }?.let { listOf(it.district to it.district) }.orEmpty(),
                    busy, searchable = true,
                    focused = firstErrorKey == "address.district",
                    focusTrigger = focusTrigger,
                    isError = districtErr != null,
                    supportingText = districtErr?.let { msg -> { Text(msg) } },
                ) {
                    district = it
                    tehsil = ""
                }
            }
            if (form.isVisible("address.tehsil")) {
                Picker(
                    form.label("address.tehsil", R.string.rd_tehsil), "postal-tehsil", tehsil,
                    lookup?.takeIf { it.state == state && it.district == district }?.tehsils.orEmpty().map { it to it },
                    busy,
                    focused = firstErrorKey == "address.tehsil",
                    focusTrigger = focusTrigger,
                    isError = tehsilErr != null,
                    supportingText = tehsilErr?.let { msg -> { Text(msg) } },
                ) { tehsil = it }
            }
            if (form.isVisible("address.entryMode")) {
                TextButton(
                    onClick = {
                        entryModeRaw = AddressEntryMode.MANUAL.name
                        model.cancelPostalLookup()
                        if (state !in IndianStates.allSet) state = ""
                    },
                    enabled = !busy,
                    modifier = Modifier.defaultMinSize(minHeight = 48.dp).testTag("enter-address-manually"),
                ) {
                    Text(manualOptionLabel)
                }
            }
        } else {
            if (form.isVisible("address.state")) {
                Picker(
                    form.label("address.state", R.string.rd_state), "postal-state", state,
                    IndianStates.all.map { it to it },
                    busy, searchable = true,
                    focused = firstErrorKey == "address.state",
                    focusTrigger = focusTrigger,
                    isError = stateErr != null,
                    supportingText = stateErr?.let { msg -> { Text(msg) } },
                ) { state = it }
            }
            if (form.isVisible("address.district")) {
                Field(
                    labelText = form.label("address.district", R.string.rd_district),
                    value = district,
                    onValue = { district = it },
                    busy = busy,
                    max = form.fieldConfig("address.district")?.maxLength ?: 80,
                    tag = "manual-district",
                    focused = firstErrorKey == "address.district",
                    focusTrigger = focusTrigger,
                    isError = districtErr != null,
                    supportingText = districtErr?.let { msg -> { Text(msg) } },
                )
            }
            if (form.isVisible("address.tehsil")) {
                Field(
                    labelText = form.label("address.tehsil", R.string.rd_tehsil),
                    value = tehsil,
                    onValue = { tehsil = it },
                    busy = busy,
                    max = form.fieldConfig("address.tehsil")?.maxLength ?: 80,
                    tag = "manual-tehsil",
                    focused = firstErrorKey == "address.tehsil",
                    focusTrigger = focusTrigger,
                    isError = tehsilErr != null,
                    supportingText = tehsilErr?.let { msg -> { Text(msg) } },
                )
            }
            if (form.isVisible("address.entryMode")) {
                TextButton(
                    onClick = {
                        entryModeRaw = AddressEntryMode.LOOKUP.name
                        state = ""
                        district = ""
                        tehsil = ""
                        lastAutoLookedUp = null
                        if (Validators.isPincode(pincode)) {
                            lastAutoLookedUp = pincode
                            model.lookupPostal(pincode)
                        }
                    },
                    enabled = !busy,
                    modifier = Modifier.defaultMinSize(minHeight = 48.dp).testTag("use-pincode-lookup"),
                ) {
                    Text(lookupOptionLabel)
                }
            }
        }
        if (form.isVisible("address.city")) {
            Field(
                labelText = form.label("address.city", R.string.rd_city),
                value = city,
                onValue = { city = it },
                busy = busy,
                max = form.fieldConfig("address.city")?.maxLength ?: 80,
                tag = "address-city",
                focused = firstErrorKey == "address.city",
                focusTrigger = focusTrigger,
                isError = cityErr != null,
                supportingText = cityErr?.let { msg -> { Text(msg) } },
                placeholderText = form.placeholder("address.city"),
            )
        }
    }
    ValidatedContinue(
        valid = Validators.isAddress(result, config) && (isManual || samePostal || lookup != null),
        busy = busy,
        onBack = model::back,
        onAttemptInvalid = {
            attempted = true
            attemptTrigger++
        },
    ) {
        submit(result)
    }
}

@Composable
internal fun DeclarationsForm(
    form: FormDraft,
    busy: Boolean,
    onBack: () -> Unit,
    submit: (Declarations) -> Unit,
) {
    val initial = form.state.details.declarations
    var pep by form.value(PEP, initial?.politicallyExposed?.toString().orEmpty())
    var accepted by form.value(SELF_DECLARED, initial?.selfDeclared?.toString().orEmpty())
    val pepLabel = form.label("declarations.politicallyExposed", R.string.rd_pep)
    val selfDeclareLabel = form.label("declarations.selfDeclared", R.string.rd_self_declare)
    RdSectionCard {
        if (form.isVisible("declarations.politicallyExposed")) {
            Text(pepLabel, style = MaterialTheme.typography.titleMedium)
            Choices(listOf("true" to stringResource(R.string.rd_yes), "false" to stringResource(R.string.rd_no)), pep, busy) {
                pep = it
            }
        }
        if (form.isVisible("declarations.politicallyExposed") && form.isVisible("declarations.selfDeclared")) {
            HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
        }
        if (form.isVisible("declarations.selfDeclared")) {
            CheckRow(selfDeclareLabel, accepted == "true", busy, tag = "self-declaration") { accepted = it.toString() }
        }
    }
    val pepReady = !form.isVisible("declarations.politicallyExposed") ||
        form.fieldConfig("declarations.politicallyExposed")?.required == false ||
        pep.isNotEmpty()
    val selfReady = !form.isVisible("declarations.selfDeclared") ||
        form.fieldConfig("declarations.selfDeclared")?.required == false ||
        accepted == "true"
    StepButtons(
        busy, ready = pepReady && selfReady, onBack = onBack,
        onContinue = { submit(Declarations(pep == "true", accepted == "true")) },
    )
}

@Composable
internal fun BusinessForm(form: FormDraft, busy: Boolean, onBack: () -> Unit, submit: (BusinessDetails) -> Unit) {
    val initial = form.state.details.business
    val locale = form.locale()
    val bffErrors = form.bffFieldErrors()
    val config = form.config()

    var name by form.value(BUSINESS_NAME, initial.name)
    var category by form.value(CATEGORY, initial.category)
    var areaType by form.value(AREA_TYPE, initial.areaType.orEmpty())
    var gstin by remember(initial.gstin) { mutableStateOf(initial.gstin.orEmpty()) }

    val catCfg = form.fieldConfig("business.category")
    val catAllowOther = catCfg?.allowOther == true
    val catOptions = buildSelectOptions(
        catCfg, locale,
        form.state.businessCategories.map { code ->
            code to when (code) {
                "retail" -> R.string.rd_retail
                "services" -> R.string.rd_services
                "wholesale" -> R.string.rd_wholesale
                "distribution" -> R.string.rd_distribution
                else -> 0
            }
        }.filter { it.second != 0 },
        includeOther = catAllowOther,
    ).ifEmpty {
        form.state.businessCategories.map { it to categoryName(it) }
    }
    val catKnown = remember(catOptions) { catOptions.map { it.first }.filter { it != SELECT_OTHER_CODE }.toSet() }
    var categoryChoice by remember(initial.category, catKnown) {
        mutableStateOf(resolveSelectChoice(category, catKnown, catAllowOther).first)
    }
    var categoryOther by remember(initial.category, catKnown) {
        mutableStateOf(resolveSelectChoice(category, catKnown, catAllowOther).second)
    }
    val resolvedCategory = if (categoryChoice == SELECT_OTHER_CODE) categoryOther.trim() else categoryChoice

    val areaCfg = form.fieldConfig("business.areaType")
    val areaOptions = buildSelectOptions(
        areaCfg,
        locale,
        listOf("urban" to R.string.rd_area_urban, "rural" to R.string.rd_area_rural),
        includeOther = false,
    )

    val details = BusinessDetails(
        name = if (form.isVisible("business.name")) name.trim() else "",
        category = if (form.isVisible("business.category")) resolvedCategory else "",
        areaType = if (form.isVisible("business.areaType")) areaType.optional() else null,
        gstin = if (form.isVisible("business.gstin")) gstin.optional() else null,
    )
    val focus = form.state.focusedField
    var attempted by remember { mutableStateOf(false) }
    var attemptTrigger by remember { mutableStateOf(0) }
    val focusTrigger = attemptTrigger + rememberBffFocusTrigger(bffErrors)

    @Composable
    fun bizErr(key: String, value: String?, defaultRequired: Boolean = false, requiredRes: Int = R.string.rd_field_required): String? {
        val fieldName = key.substringAfter('.')
        val bffMsg = bffErrors["data.$fieldName"] ?: bffErrors[key] ?: bffErrors[fieldName]
        if (!bffMsg.isNullOrBlank()) return bffMsg
        if (value.isNullOrBlank()) {
            val isRequired = form.fieldConfig(key)?.required ?: defaultRequired
            return if (attempted && isRequired) stringResource(requiredRes) else null
        }
        return fieldErrorText(Validators.validateField(key, value, form.fieldConfig(key)), null)
    }

    val nameErr = if (form.isVisible("business.name")) bizErr("business.name", name, defaultRequired = true, R.string.rd_err_enter_business_name) else null
    val catErr = if (form.isVisible("business.category")) bizErr("business.category", resolvedCategory, defaultRequired = true, R.string.rd_err_select_category) else null
    val areaErr = if (form.isVisible("business.areaType")) bizErr("business.areaType", areaType, defaultRequired = false, R.string.rd_err_select_area_type) else null
    val gstinCfg = form.fieldConfig("business.gstin")
    val gstinErr = if (form.isVisible("business.gstin")) bizErr("business.gstin", gstin, defaultRequired = false) else null

    val firstErrorKey = listOf(
        "business.name" to nameErr,
        "business.category" to catErr,
        "business.areaType" to areaErr,
        "business.gstin" to gstinErr,
    ).firstOrNull { it.second != null }?.first ?: focus

    RdSectionCard(title = R.string.rd_section_business) {
        if (form.isVisible("business.name")) {
            Field(
                labelText = form.label("business.name", R.string.rd_business_name),
                value = name,
                onValue = { name = it },
                busy = busy,
                max = form.fieldConfig("business.name")?.maxLength ?: 100,
                tag = "business-name",
                focused = firstErrorKey == "business.name",
                focusTrigger = focusTrigger,
                isError = nameErr != null,
                supportingText = nameErr?.let { msg -> { Text(msg) } },
                placeholderText = form.placeholder("business.name"),
            )
        }
        if (form.isVisible("business.category")) {
            Picker(
                labelText = form.label("business.category", R.string.rd_category),
                tag = "business-category",
                value = categoryChoice,
                options = catOptions,
                busy = busy,
                focused = categoryChoice != SELECT_OTHER_CODE && firstErrorKey == "business.category",
                focusTrigger = focusTrigger,
                isError = categoryChoice != SELECT_OTHER_CODE && catErr != null,
                supportingText = if (categoryChoice != SELECT_OTHER_CODE) catErr?.let { msg -> { Text(msg) } } else null,
            ) { chosen ->
                categoryChoice = chosen
                category = if (chosen == SELECT_OTHER_CODE) categoryOther else chosen
            }
            if (categoryChoice == SELECT_OTHER_CODE) {
                val otherMax = catCfg?.otherMaxLength ?: catCfg?.maxLength ?: 80
                Field(
                    labelText = stringResource(R.string.rd_other),
                    value = categoryOther,
                    onValue = {
                        categoryOther = it
                        category = it
                    },
                    busy = busy,
                    max = otherMax,
                    tag = "business-category-other",
                    focused = firstErrorKey == "business.category",
                    focusTrigger = focusTrigger,
                    isError = catErr != null,
                    supportingText = catErr?.let { msg -> { Text(msg) } },
                )
            }
        }
        if (form.isVisible("business.areaType")) {
            Picker(
                labelText = form.label("business.areaType", R.string.rd_area_type),
                tag = "business-area-type",
                value = areaType,
                options = areaOptions,
                busy = busy,
                focused = firstErrorKey == "business.areaType",
                focusTrigger = focusTrigger,
                isError = areaErr != null,
                supportingText = areaErr?.let { msg -> { Text(msg) } },
            ) { areaType = it }
        }
        if (form.isVisible("business.gstin")) {
            val gstinMax = gstinCfg?.maxLength ?: 15
            Field(
                labelText = form.label("business.gstin", R.string.rd_gstin),
                value = gstin,
                onValue = { gstin = Validators.upperCode(it, gstinMax) },
                busy = busy,
                max = gstinMax,
                tag = "gstin",
                focused = firstErrorKey == "business.gstin",
                focusTrigger = focusTrigger,
                isError = gstinErr != null,
                supportingText = gstinErr?.let { msg -> { Text(msg) } },
                placeholderText = form.placeholder("business.gstin"),
            )
        }
    }
    ValidatedContinue(
        valid = Validators.isBusiness(details, config),
        busy = busy,
        onBack = onBack,
        onAttemptInvalid = {
            attempted = true
            attemptTrigger++
        },
    ) { submit(details) }
}

@Composable
internal fun categoryName(code: String): String = when (code) {
    "retail" -> stringResource(R.string.rd_retail)
    "services" -> stringResource(R.string.rd_services)
    "wholesale" -> stringResource(R.string.rd_wholesale)
    "distribution" -> stringResource(R.string.rd_distribution)
    else -> code
}

@Composable
internal fun BankForm(
    initial: BankAccount,
    branch: IfscLookup?,
    busy: Boolean,
    onLookup: (String) -> Unit,
    onBack: () -> Unit,
    submit: (BankAccount) -> Unit,
    draft: FormDraft? = null,
) {
    var account by remember(initial.accountNumber) { mutableStateOf(initial.accountNumber) }
    val localIfsc = remember(initial.ifsc) { mutableStateOf(initial.ifsc) }
    val localHolder = remember(initial.holderName) { mutableStateOf(initial.holderName) }
    val localAccountType = remember(initial.accountType) { mutableStateOf(initial.accountType.orEmpty()) }
    var ifsc by (draft?.value(IFSC, initial.ifsc) ?: localIfsc)
    var holder by (draft?.value(HOLDER_NAME, initial.holderName) ?: localHolder)
    var accountType by (draft?.value(ACCOUNT_TYPE, initial.accountType.orEmpty()) ?: localAccountType)
    val locale = draft?.locale() ?: OnboardingLocale.EN
    val acctTypeCfg = draft?.fieldConfig("bank.accountType")
    val acctTypeOptions = buildSelectOptions(
        acctTypeCfg,
        locale,
        listOf("savings" to R.string.rd_account_savings, "current" to R.string.rd_account_current),
        includeOther = false,
    )
    val result = BankAccount(account, ifsc, holder.trim(), accountType.optional())
    val confirmedBranch = branch?.takeIf { it.ifsc == ifsc }
    val focus = draft?.state?.focusedField
    val config = draft?.config()
    val bffErrors = draft?.bffFieldErrors().orEmpty()
    val acctCfg = draft?.fieldConfig("bank.accountNumber")
    val holderCfg = draft?.fieldConfig("bank.holderName")
    val ifscCfg = draft?.fieldConfig("bank.ifsc")
    val acctMax = acctCfg?.maxLength ?: 18
    val holderMax = holderCfg?.maxLength ?: 35
    val ifscMax = ifscCfg?.maxLength ?: 11
    var attempted by remember { mutableStateOf(false) }
    var attemptTrigger by remember { mutableStateOf(0) }
    val focusTrigger = attemptTrigger + rememberBffFocusTrigger(bffErrors)

    @Composable
    fun bankErr(key: String, value: String, cfg: OnboardingFieldConfigDto?, requiredRes: Int): String? {
        val fieldName = key.substringAfter('.')
        val bffMsg = bffErrors[fieldName] ?: bffErrors["data.$fieldName"] ?: bffErrors[key]
        if (!bffMsg.isNullOrBlank()) return bffMsg
        if (value.isBlank()) {
            val isRequired = cfg?.required ?: true
            return if (attempted && isRequired) stringResource(requiredRes) else null
        }
        return fieldErrorText(Validators.validateField(key, value, cfg), null)
    }

    val acctTypeErr = if (acctTypeCfg?.visible != false) bankErr("bank.accountType", accountType, acctTypeCfg, R.string.rd_err_select_account_type) else null
    val acctErr = if (acctCfg?.visible != false) bankErr("bank.accountNumber", account, acctCfg, R.string.rd_err_enter_account_number) else null
    val holderErr = if (holderCfg?.visible != false) bankErr("bank.holderName", holder, holderCfg, R.string.rd_err_enter_account_holder) else null
    val baseIfscErr = if (ifscCfg?.visible != false) bankErr("bank.ifsc", ifsc, ifscCfg, R.string.rd_err_enter_ifsc) else null
    val ifscErr = baseIfscErr ?: if (attempted && Validators.isIfsc(ifsc) && confirmedBranch == null) {
        stringResource(R.string.rd_err_lookup_ifsc)
    } else null

    val firstErrorKey = listOf(
        "bank.accountType" to acctTypeErr,
        "bank.accountNumber" to acctErr,
        "bank.holderName" to holderErr,
        "bank.ifsc" to ifscErr,
    ).firstOrNull { it.second != null }?.first ?: focus

    RdSectionCard(title = R.string.rd_section_bank) {
        if (acctTypeCfg?.visible != false) {
            Picker(
                labelText = draft?.label("bank.accountType", R.string.rd_account_type)
                    ?: stringResource(R.string.rd_account_type),
                tag = "bank-account-type",
                value = accountType,
                options = acctTypeOptions,
                busy = busy,
                focused = firstErrorKey == "bank.accountType",
                focusTrigger = focusTrigger,
                isError = acctTypeErr != null,
                supportingText = acctTypeErr?.let { msg -> { Text(msg) } },
            ) { accountType = it }
        }
        if (acctCfg?.visible != false) {
            Field(
                labelText = draft?.label("bank.accountNumber", R.string.rd_account_number)
                    ?: stringResource(R.string.rd_account_number),
                value = account,
                onValue = { account = Validators.digits(it, acctMax) },
                busy = busy,
                max = acctMax,
                keyboard = KeyboardType.NumberPassword,
                tag = "account",
                focused = firstErrorKey == "bank.accountNumber",
                focusTrigger = focusTrigger,
                isError = acctErr != null,
                supportingText = acctErr?.let { msg -> { Text(msg) } },
                placeholderText = draft?.placeholder("bank.accountNumber"),
                maskedOverride = acctCfg?.masked,
                revealSeconds = acctCfg?.revealSeconds,
            )
        }
        if (holderCfg?.visible != false) {
            Field(
                labelText = draft?.label("bank.holderName", R.string.rd_account_holder)
                    ?: stringResource(R.string.rd_account_holder),
                value = holder,
                onValue = { holder = it },
                busy = busy,
                max = holderMax,
                tag = "holder",
                focused = firstErrorKey == "bank.holderName",
                focusTrigger = focusTrigger,
                isError = holderErr != null,
                supportingText = holderErr?.let { msg -> { Text(msg) } },
                placeholderText = draft?.placeholder("bank.holderName", R.string.rd_sample_name),
            )
        }
        if (ifscCfg?.visible != false) {
            Field(
                labelText = draft?.label("bank.ifsc", R.string.rd_ifsc) ?: stringResource(R.string.rd_ifsc),
                value = ifsc,
                onValue = { ifsc = Validators.upperCode(it, ifscMax) },
                busy = busy,
                max = ifscMax,
                tag = "ifsc",
                focused = firstErrorKey == "bank.ifsc",
                focusTrigger = focusTrigger,
                isError = ifscErr != null,
                supportingText = ifscErr?.let { msg -> { Text(msg) } },
                placeholderText = draft?.placeholder("bank.ifsc"),
            )
        }
        OutlinedButton(
            onClick = { onLookup(ifsc) },
            enabled = !busy && Validators.isIfsc(ifsc),
            shape = FieldShape,
            modifier = Modifier.fillMaxWidth().height(48.dp).testTag("lookup-ifsc"),
        ) {
            if (busy && Validators.isIfsc(ifsc) && confirmedBranch == null) {
                CircularProgressIndicator(modifier = Modifier.size(16.dp).padding(end = 4.dp), strokeWidth = 2.dp)
                Text(stringResource(R.string.rd_wait_looking_up_ifsc))
            } else {
                Text(stringResource(R.string.rd_lookup_ifsc))
            }
        }
        confirmedBranch?.let {
            StatusPill(
                text = stringResource(R.string.rd_label_value, it.bankName, it.branch),
                kind = StatusPillKind.SUCCESS,
            )
        }
    }
    ValidatedContinue(
        valid = Validators.isBank(result, config) && confirmedBranch != null,
        busy = busy,
        onBack = onBack,
        onAttemptInvalid = {
            attempted = true
            attemptTrigger++
        },
    ) { submit(result) }
}

@Composable
internal fun ValidatedContinue(
    valid: Boolean,
    busy: Boolean,
    onBack: () -> Unit,
    unownedError: Boolean = false,
    onAttemptInvalid: (() -> Unit)? = null,
    submit: () -> Unit,
) {
    var attempted by remember { mutableStateOf(false) }
    if (unownedError || (attempted && !valid && onAttemptInvalid == null)) {
        StepErrorText(stringResource(R.string.rd_invalid_input))
    }
    StepButtons(
        busy, onBack = onBack,
        onContinue = {
            attempted = true
            if (valid) {
                submit()
            } else {
                onAttemptInvalid?.invoke()
            }
        },
    )
}

private fun String.optional() = trim().takeUnless(String::isEmpty)
