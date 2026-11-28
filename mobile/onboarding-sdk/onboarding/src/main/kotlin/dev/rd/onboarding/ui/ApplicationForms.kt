package dev.rd.onboarding.ui

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.PressInteraction
import androidx.compose.foundation.layout.Arrangement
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
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.dp
import dev.rd.onboarding.R
import dev.rd.onboarding.flow.Address
import dev.rd.onboarding.flow.BankAccount
import dev.rd.onboarding.flow.BusinessDetails
import dev.rd.onboarding.flow.Declarations
import dev.rd.onboarding.flow.DraftField
import dev.rd.onboarding.flow.DraftField.*
import dev.rd.onboarding.flow.Gender
import dev.rd.onboarding.flow.IfscLookup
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
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun Modifier.focusOnCorrection(focused: Boolean): Modifier {
    if (!focused) return this
    val focusRequester = remember { FocusRequester() }
    val bringIntoView = remember { BringIntoViewRequester() }
    LaunchedEffect(focused) {
        bringIntoView.bringIntoView()
        focusRequester.requestFocus()
    }
    return this.bringIntoViewRequester(bringIntoView).focusRequester(focusRequester)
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
) {
    OutlinedTextField(
        value = value,
        onValueChange = { onValue(it.take(max)) },
        label = { Text(stringResource(label)) },
        modifier = Modifier.fillMaxWidth()
            .defaultMinSize(minHeight = 56.dp)
            .focusOnCorrection(focused)
            .then(if (tag != null) Modifier.testTag(tag) else Modifier),
        enabled = !busy,
        singleLine = true,
        shape = FieldShape,
        visualTransformation = if (keyboard == KeyboardType.NumberPassword) PasswordVisualTransformation()
        else VisualTransformation.None,
        keyboardOptions = KeyboardOptions(keyboardType = keyboard, autoCorrectEnabled = false),
    )
}

@Composable
internal fun CheckRow(label: Int, checked: Boolean, busy: Boolean, tag: String? = null, onChange: (Boolean) -> Unit) {
    Row(
        modifier = Modifier.fillMaxWidth()
            .then(if (tag != null) Modifier.testTag(tag) else Modifier)
            .toggleable(checked, enabled = !busy, role = Role.Checkbox, onValueChange = onChange)
            .padding(vertical = 8.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Checkbox(checked = checked, onCheckedChange = null, enabled = !busy)
        Text(stringResource(label), style = MaterialTheme.typography.bodyMedium)
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun Picker(
    label: Int,
    tag: String,
    value: String,
    options: List<Pair<String, String>>,
    busy: Boolean,
    searchable: Boolean = false,
    onSelect: (String) -> Unit,
) {
    var expanded by remember { mutableStateOf(false) }
    val canOpen = !busy && options.isNotEmpty()
    val fieldLabel = stringResource(label)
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
            trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(expanded = expanded) },
            colors = ExposedDropdownMenuDefaults.outlinedTextFieldColors(),
            modifier = Modifier
                .menuAnchor(MenuAnchorType.PrimaryNotEditable, enabled = canOpen)
                .fillMaxWidth()
                .defaultMinSize(minHeight = 56.dp)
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
    OutlinedTextField(
        value = value,
        onValueChange = {},
        readOnly = true,
        enabled = !busy,
        singleLine = true,
        shape = FieldShape,
        label = { Text(stringResource(R.string.rd_dob)) },
        placeholder = { Text("YYYY-MM-DD") },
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
            .focusOnCorrection(focused)
            .testTag("dob")
            .semantics {
                onClick(label = openLabel) {
                    if (!busy) open = true
                    !busy
                }
            },
    )
    if (open) {
        val todayUtcStart = remember(nowMillis()) { DobPicker.utcStartOfDayMillis(nowMillis()) }
        val maxYear = remember(todayUtcStart) { DobPicker.utcYearOf(todayUtcStart) }
        val initialMillis = remember(value) { DobPicker.parseIsoMillis(value) }
        val pickerState = rememberDatePickerState(
            initialSelectedDateMillis = initialMillis,
            initialDisplayedMonthMillis = initialMillis ?: todayUtcStart,
            yearRange = 1900..maxYear,
            selectableDates = object : SelectableDates {
                override fun isSelectableDate(utcTimeMillis: Long): Boolean =
                    DobPicker.isSelectableUtcMillis(utcTimeMillis, todayUtcStart)

                override fun isSelectableYear(year: Int): Boolean = year in 1900..maxYear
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
        val local = GregorianCalendar().apply { timeInMillis = wallMillis }
        return GregorianCalendar(utc).apply {
            clear()
            set(local.get(Calendar.YEAR), local.get(Calendar.MONTH), local.get(Calendar.DAY_OF_MONTH), 0, 0, 0)
        }.timeInMillis
    }

    fun utcYearOf(utcMillis: Long): Int = GregorianCalendar(utc).apply { timeInMillis = utcMillis }.get(Calendar.YEAR)

    fun isSelectableUtcMillis(utcMillis: Long, todayUtcStartMillis: Long): Boolean =
        utcMillis < todayUtcStartMillis
}

@Composable
internal fun PersonalForm(form: FormDraft, busy: Boolean, onBack: () -> Unit, submit: (PersonalDetails) -> Unit) {
    val saved = form.state.details.personal
    var name by form.value(NAME, saved.name)
    var dob by form.value(DOB, saved.dob)
    var email by form.value(EMAIL, saved.email)
    var gender by form.value(GENDER, saved.gender?.name.orEmpty())
    var education by form.value(EDUCATION, saved.education.orEmpty())
    var marital by form.value(MARITAL_STATUS, saved.maritalStatus.orEmpty())
    var religion by form.value(RELIGION, saved.religion.orEmpty())
    var referral by form.value(REFERRAL, saved.referralCode.orEmpty())
    var employee by form.value(EMPLOYEE, saved.employeeCode.orEmpty())
    val details = PersonalDetails(
        name.trim(), dob.trim(), email.trim(), Gender.entries.firstOrNull { it.name == gender },
        education.optional(), marital.optional(), religion.optional(), referral.optional(), employee.optional(),
    )
    val focus = form.state.focusedField
    RdSectionCard(title = R.string.rd_section_identity) {
        Field(R.string.rd_name, name, { name = it }, busy, 100, tag = "personal-name", focused = focus == "personal.name")
        DobField(dob, busy, focused = focus == "personal.dob") { dob = it }
        Field(R.string.rd_email, email, { email = it }, busy, 50, KeyboardType.Email, focused = focus == "personal.email")
        Picker(
            R.string.rd_gender, "gender", gender,
            listOf(
                "" to stringResource(R.string.rd_unspecified),
                Gender.MALE.name to stringResource(R.string.rd_male),
                Gender.FEMALE.name to stringResource(R.string.rd_female),
                Gender.OTHER.name to stringResource(R.string.rd_other),
            ),
            busy,
        ) { gender = it }
    }
    RdSectionCard(title = R.string.rd_section_contact_profile) {
        Field(R.string.rd_education, education, { education = it }, busy, 80, focused = focus == "personal.education")
        Field(R.string.rd_marital, marital, { marital = it }, busy, 80, focused = focus == "personal.maritalStatus")
        Field(R.string.rd_religion, religion, { religion = it }, busy, 80, focused = focus == "personal.religion")
    }
    RdSectionCard(title = R.string.rd_section_optional_codes) {
        Field(R.string.rd_referral, referral, { referral = it }, busy, 6, focused = focus == "personal.referralCode")
        Field(R.string.rd_employee, employee, { employee = it }, busy, 100, focused = focus == "personal.employeeCode")
    }
    ValidatedContinue(Validators.isPersonal(details), busy, onBack) { submit(details) }
}

@Composable
internal fun AddressForm(form: FormDraft, busy: Boolean, model: OnboardingViewModel, submit: (Address) -> Unit) {
    val step = form.state
    val address = step.details.address
    var line1 by form.value(LINE1, address.line1)
    var line2 by form.value(LINE2, address.line2.orEmpty())
    var pincode by form.value(PINCODE, address.pincode)
    var state by form.value(STATE, address.state)
    var district by form.value(DISTRICT, address.district)
    var tehsil by form.value(TEHSIL, address.tehsil)
    val lookup = step.postal?.takeIf { it.pincode == pincode }
    val result = Address(line1.trim(), line2.optional(), pincode, state, district, tehsil)
    val samePostal = address.pincode == pincode && address.state == state &&
        address.district == district && address.tehsil == tehsil

    val focus = step.focusedField
    RdSectionCard(title = R.string.rd_section_address) {
        Field(R.string.rd_line1, line1, { line1 = it }, busy, 160, tag = "address-line1", focused = focus == "address.line1")
        Field(R.string.rd_line2, line2, { line2 = it }, busy, 160, focused = focus == "address.line2")
    }
    RdSectionCard(title = R.string.rd_section_region) {
        Field(
            R.string.rd_pincode, pincode,
            {
                val digits = Validators.digits(it, 6)
                if (digits != pincode) {
                    pincode = digits
                    state = ""
                    district = ""
                    tehsil = ""
                }
            },
            busy, 6, KeyboardType.Number, "pincode",
            focused = focus == "address.pincode",
        )
        OutlinedButton(
            onClick = { model.lookup(step.currentStep, LookupKind.POSTAL, pincode) },
            enabled = !busy && Validators.isPincode(pincode),
            shape = FieldShape,
            modifier = Modifier.fillMaxWidth().height(48.dp).testTag("lookup-pincode"),
        ) { Text(stringResource(R.string.rd_lookup_pincode)) }
        Picker(
            R.string.rd_state, "postal-state", state,
            lookup?.let { listOf(it.state to it.state) }.orEmpty(),
            busy, searchable = true,
        ) {
            state = it
            district = ""
            tehsil = ""
        }
        Picker(
            R.string.rd_district, "postal-district", district,
            lookup?.takeIf { it.state == state }?.let { listOf(it.district to it.district) }.orEmpty(),
            busy, searchable = true,
        ) {
            district = it
            tehsil = ""
        }
        Picker(
            R.string.rd_tehsil, "postal-tehsil", tehsil,
            lookup?.takeIf { it.state == state && it.district == district }?.tehsils.orEmpty().map { it to it },
            busy,
        ) { tehsil = it }
    }
    ValidatedContinue(Validators.isAddress(result) && (samePostal || lookup != null), busy, model::back) { submit(result) }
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
    RdSectionCard {
        Text(stringResource(R.string.rd_pep), style = MaterialTheme.typography.titleMedium)
        Choices(listOf("true" to stringResource(R.string.rd_yes), "false" to stringResource(R.string.rd_no)), pep, busy) {
            pep = it
        }
        HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
        CheckRow(R.string.rd_self_declare, accepted == "true", busy, tag = "self-declaration") { accepted = it.toString() }
    }
    StepButtons(
        busy, ready = pep.isNotEmpty() && accepted == "true", onBack = onBack,
        onContinue = { submit(Declarations(pep == "true", true)) },
    )
}

@Composable
internal fun BusinessForm(form: FormDraft, busy: Boolean, onBack: () -> Unit, submit: (BusinessDetails) -> Unit) {
    val initial = form.state.details.business
    var name by form.value(BUSINESS_NAME, initial.name)
    var category by form.value(CATEGORY, initial.category)
    var gstin by remember(initial.gstin) { mutableStateOf(initial.gstin.orEmpty()) }
    val details = BusinessDetails(name.trim(), category, gstin.optional())
    val focus = form.state.focusedField
    RdSectionCard(title = R.string.rd_section_business) {
        Field(R.string.rd_business_name, name, { name = it }, busy, 100, tag = "business-name", focused = focus == "business.name")
        Picker(R.string.rd_category, "business-category", category, form.state.businessCategories.map { it to categoryName(it) }, busy) {
            category = it
        }
        Field(R.string.rd_gstin, gstin, { gstin = Validators.upperCode(it, 15) }, busy, 15, tag = "gstin", focused = focus == "business.gstin")
        if (gstin.isNotEmpty() && !Validators.isGstin(gstin)) StepErrorText(stringResource(R.string.rd_invalid_gstin))
    }
    ValidatedContinue(Validators.isBusiness(details), busy, onBack) { submit(details) }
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
    var ifsc by (draft?.value(IFSC, initial.ifsc) ?: localIfsc)
    var holder by (draft?.value(HOLDER_NAME, initial.holderName) ?: localHolder)
    val result = BankAccount(account, ifsc, holder.trim())
    val confirmedBranch = branch?.takeIf { it.ifsc == ifsc }
    val focus = draft?.state?.focusedField
    RdSectionCard(title = R.string.rd_section_bank) {
        Field(
            R.string.rd_account_number, account, { account = Validators.digits(it, 18) }, busy,
            18, KeyboardType.NumberPassword, "account", focused = focus == "bank.accountNumber",
        )
        Field(R.string.rd_account_holder, holder, { holder = it }, busy, 35, tag = "holder", focused = focus == "bank.holderName")
        Field(R.string.rd_ifsc, ifsc, { ifsc = Validators.upperCode(it, 11) }, busy, 11, tag = "ifsc", focused = focus == "bank.ifsc")
        OutlinedButton(
            onClick = { onLookup(ifsc) },
            enabled = !busy && Validators.isIfsc(ifsc),
            shape = FieldShape,
            modifier = Modifier.fillMaxWidth().height(48.dp).testTag("lookup-ifsc"),
        ) {
            Text(stringResource(R.string.rd_lookup_ifsc))
        }
        confirmedBranch?.let {
            StatusPill(
                text = stringResource(R.string.rd_label_value, it.bankName, it.branch),
                kind = StatusPillKind.SUCCESS,
            )
        }
    }
    ValidatedContinue(Validators.isBank(result) && confirmedBranch != null, busy, onBack) { submit(result) }
}

@Composable
internal fun ValidatedContinue(valid: Boolean, busy: Boolean, onBack: () -> Unit, submit: () -> Unit) {
    var attempted by remember { mutableStateOf(false) }
    if (attempted && !valid) StepErrorText(stringResource(R.string.rd_invalid_input))
    StepButtons(
        busy, onBack = onBack,
        onContinue = {
            attempted = true
            if (valid) submit()
        },
    )
}

private fun String.optional() = trim().takeUnless(String::isEmpty)
