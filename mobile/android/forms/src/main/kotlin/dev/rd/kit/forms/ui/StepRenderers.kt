package dev.rd.kit.forms.ui

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.dp
import dev.rd.kit.camera.CaptureContract
import dev.rd.kit.camera.CaptureMode
import dev.rd.kit.camera.CaptureResult
import dev.rd.kit.core.config.CaptureStep
import dev.rd.kit.core.config.ChoiceOption
import dev.rd.kit.core.config.ChoiceStep
import dev.rd.kit.core.config.FormField
import dev.rd.kit.core.config.FormStep
import dev.rd.kit.core.config.HostActionStep
import dev.rd.kit.core.config.ResultAction
import dev.rd.kit.core.config.ResultStep
import dev.rd.kit.core.config.ReviewStep
import dev.rd.kit.core.config.ScheduleStep
import dev.rd.kit.core.config.SdkEvalContext
import dev.rd.kit.core.config.SdkEvaluator
import dev.rd.kit.core.config.SubmitStep
import dev.rd.kit.forms.DraftStore
import dev.rd.kit.forms.FormsStrings
import dev.rd.kit.forms.attendance.AttendanceRecovery
import dev.rd.kit.forms.JourneyUiState
import dev.rd.kit.forms.OptionsRepository
import dev.rd.kit.ui.components.KitAlertBanner
import dev.rd.kit.ui.components.KitAlertSeverity
import dev.rd.kit.ui.components.KitButton
import dev.rd.kit.ui.components.KitButtonSize
import dev.rd.kit.ui.components.KitButtonVariant
import dev.rd.kit.ui.components.KitCard
import dev.rd.kit.ui.components.KitCardVariant
import dev.rd.kit.ui.components.KitDatePickerField
import dev.rd.kit.ui.components.KitEmptyState
import dev.rd.kit.ui.components.KitErrorState
import dev.rd.kit.ui.components.KitKeyValueList
import dev.rd.kit.ui.components.KitKeyValueRow
import dev.rd.kit.ui.components.KitScrollToFirstErrorEffect
import dev.rd.kit.ui.components.KitSelectableTile
import dev.rd.kit.ui.components.KitStatus
import dev.rd.kit.ui.components.KitStatusPill
import dev.rd.kit.ui.components.KitTextField
import dev.rd.kit.ui.components.KitTimePickerField
import dev.rd.kit.ui.components.kitFormField
import dev.rd.kit.ui.components.rememberKitFormFocusState
import dev.rd.kit.ui.theme.KitTheme
import java.time.Instant
import java.time.LocalTime
import java.time.format.DateTimeFormatter
import kotlinx.coroutines.launch

@Composable
internal fun FormStepContent(
    step: FormStep,
    state: JourneyUiState,
    fieldRegistry: FieldRegistry,
    optionsRepository: OptionsRepository,
    onValueChange: (String, Any?) -> Unit,
    onAddressPartChange: (String, String, String) -> Unit,
    onBlur: (FormField) -> Unit,
    modifier: Modifier = Modifier,
    onOptionFlags: (String, List<String>) -> Unit = { _, _ -> },
) {
    val page = step.pages.getOrNull(state.currentPageIndex)
    if (page == null) {
        KitEmptyState(title = "Empty page", modifier = modifier)
        return
    }

    val visibleFields = remember(page.fields, state.values) {
        page.fields.filter { f ->
            f.visibleIf == null || SdkEvaluator.evaluateCondition(f.visibleIf!!, state.values)
        }
    }

    val focusKeys = remember(visibleFields) {
        visibleFields.flatMap { f ->
            if (f.addressConfig?.parts != null) {
                listOf(
                    "${f.key}.line",
                    "${f.key}.pincode",
                    "${f.key}.city",
                    "${f.key}.subDistrict",
                    "${f.key}.district",
                    "${f.key}.state",
                )
            } else {
                listOf(f.key)
            }
        }
    }
    val focusState = rememberKitFormFocusState(*focusKeys.toTypedArray())

    val scope = rememberCoroutineScope()
    LaunchedEffect(state.validationAttemptTick) {
        if (state.validationAttemptTick > 0 && state.fieldErrors.isNotEmpty()) {
            focusState.scrollToAndFocusFirst(state.fieldErrors)
        }
    }
    KitScrollToFirstErrorEffect(
        errors = state.fieldErrors,
        formState = focusState,
    )

    val fontScale = LocalDensity.current.fontScale

    BoxWithConstraints(
        modifier = modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(KitTheme.spacing.lg)
            .testTag("forms-step-${step.id}"),
    ) {
        val allowTwoColumns = maxWidth >= 360.dp && fontScale < 1.5f
        val rows = remember(visibleFields) { groupFieldsIntoRows(visibleFields) }

        Column(
            modifier = Modifier.fillMaxWidth(),
            verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
        ) {
            page.title?.let { titleRef ->
                Text(
                    text = FormsStrings.text(titleRef),
                    style = KitTheme.type.sectionTitle,
                    color = KitTheme.colors.textPrimary,
                )
            }

            if (state.fieldErrors.isNotEmpty()) {
                KitAlertBanner(
                    severity = KitAlertSeverity.Error,
                    message = FormsStrings.chrome(
                        "sdk.forms.validation.fixErrors",
                        "Please fix the highlighted errors",
                    ),
                    modifier = Modifier.testTag("forms-validation-banner"),
                )
            }

            for (rowFields in rows) {
                if (allowTwoColumns && rowFields.size > 1 && rowFields.all { it.layout?.row != null }) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
                    ) {
                        for (field in rowFields) {
                            val w = (field.layout?.weight?.toFloat() ?: 1f).coerceAtLeast(0.1f)
                            RenderRegisteredField(
                                field = field,
                                state = state,
                                fieldRegistry = fieldRegistry,
                                optionsRepository = optionsRepository,
                                focusState = focusState,
                                onValueChange = onValueChange,
                                onAddressPartChange = onAddressPartChange,
                                onBlur = onBlur,
                                onOptionFlags = onOptionFlags,
                                onNextFocus = {
                                    val idx = focusKeys.indexOf(field.key)
                                    val nextKey = focusKeys.getOrNull(idx + 1)
                                    if (nextKey != null) {
                                        scope.launch {
                                            runCatching { focusState.focusRequester(nextKey).requestFocus() }
                                        }
                                    }
                                },
                                modifier = Modifier.weight(w),
                            )
                        }
                    }
                } else {
                    for (field in rowFields) {
                        RenderRegisteredField(
                            field = field,
                            state = state,
                            fieldRegistry = fieldRegistry,
                            optionsRepository = optionsRepository,
                            focusState = focusState,
                            onValueChange = onValueChange,
                            onAddressPartChange = onAddressPartChange,
                            onBlur = onBlur,
                            onOptionFlags = onOptionFlags,
                            onNextFocus = {
                                val idx = focusKeys.indexOf(field.key)
                                val nextKey = focusKeys.getOrNull(idx + 1)
                                if (nextKey != null) {
                                    scope.launch {
                                        runCatching { focusState.focusRequester(nextKey).requestFocus() }
                                    }
                                }
                            },
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                }
            }
        }
    }
}

private fun groupFieldsIntoRows(fields: List<FormField>): List<List<FormField>> {
    val result = mutableListOf<List<FormField>>()
    var currentRowNum: Int? = null
    var currentGroup = mutableListOf<FormField>()

    for (f in fields) {
        val r = f.layout?.row
        if (r != null && r == currentRowNum) {
            currentGroup.add(f)
        } else {
            if (currentGroup.isNotEmpty()) result.add(currentGroup)
            currentRowNum = r
            currentGroup = mutableListOf(f)
        }
    }
    if (currentGroup.isNotEmpty()) result.add(currentGroup)
    return result
}

@Composable
private fun RenderRegisteredField(
    field: FormField,
    state: JourneyUiState,
    fieldRegistry: FieldRegistry,
    optionsRepository: OptionsRepository,
    focusState: dev.rd.kit.ui.components.KitFormFocusState,
    onValueChange: (String, Any?) -> Unit,
    onAddressPartChange: (String, String, String) -> Unit,
    onBlur: (FormField) -> Unit,
    onOptionFlags: (String, List<String>) -> Unit,
    onNextFocus: () -> Unit,
    modifier: Modifier,
) {
    val renderer = fieldRegistry.resolve(field) ?: return
    val enabledByRule = field.disabled != true &&
        (field.enabledIf == null || SdkEvaluator.evaluateCondition(field.enabledIf!!, state.values))
    val ctx = FieldRenderContext(
        field = field,
        value = state.values[field.key],
        allValues = state.values,
        error = state.fieldErrors[field.key],
        fieldErrors = state.fieldErrors,
        enabled = enabledByRule,
        focusState = focusState,
        optionsRepository = optionsRepository,
        onValueChange = { onValueChange(field.key, it) },
        onAddressPartChange = { part, v -> onAddressPartChange(field.key, part, v) },
        onBlur = { onBlur(field) },
        onOptionFlags = { onOptionFlags(field.key, it) },
        onNextFocus = onNextFocus,
        modifier = modifier,
    )
    renderer.Render(ctx)
}

@Composable
internal fun ChoiceStepContent(
    step: ChoiceStep,
    state: JourneyUiState,
    onSelect: (ChoiceOption) -> Unit,
    modifier: Modifier = Modifier,
) {
    val key = step.outputKey ?: step.id
    val selectedVal = state.values[key]?.toString()

    Column(
        modifier = modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(KitTheme.spacing.lg)
            .testTag("forms-step-${step.id}"),
        verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
    ) {
        step.subtitle?.let { sub ->
            Text(
                text = FormsStrings.text(sub),
                style = KitTheme.type.body,
                color = KitTheme.colors.textSecondary,
            )
        }
        step.options.forEach { option ->
            KitSelectableTile(
                title = FormsStrings.text(option.label),
                subtitle = option.description?.let { FormsStrings.text(it) },
                selected = selectedVal == option.value,
                onClick = { onSelect(option) },
                modifier = Modifier.testTag("forms-choice-${option.value}"),
            )
        }
    }
}

@Composable
internal fun CaptureStepContent(
    step: CaptureStep,
    state: JourneyUiState,
    onValueChange: (String, Any?) -> Unit,
    modifier: Modifier = Modifier,
) {
    val outputKey = step.outputKey ?: step.id
    val files = (state.values[outputKey] as? List<*>)?.mapNotNull { it as? Map<*, *> }.orEmpty()
    val error = state.fieldErrors[outputKey]

    val launcher = rememberLauncherForActivityResult(CaptureContract()) { res ->
        if (res is CaptureResult.Success) {
            val mapped = res.files.map { f ->
                mapOf(
                    "path" to f.path,
                    "mimeType" to f.mimeType,
                    "sizeBytes" to f.sizeBytes,
                    "width" to f.width,
                    "height" to f.height,
                    "faceCount" to if (res.metadata.mode == CaptureMode.SELFIE || res.metadata.mode == CaptureMode.LIVENESS) 1 else null,
                    "livenessPassed" to res.metadata.livenessPassed,
                )
            }
            onValueChange(outputKey, mapped)
        }
    }

    Column(
        modifier = modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(KitTheme.spacing.lg)
            .testTag("forms-step-${step.id}"),
        verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
    ) {
        KitCard(variant = KitCardVariant.Outlined) {
            Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md)) {
                step.capture.instructions?.let { instr ->
                    Text(
                        text = FormsStrings.text(instr),
                        style = KitTheme.type.body,
                        color = KitTheme.colors.textSecondary,
                    )
                }
                if (files.isNotEmpty()) {
                    KitStatusPill(
                        label = FormsStrings.chrome(
                            "sdk.forms.camera.captured",
                            "Captured ({count})",
                            mapOf("count" to files.size),
                        ),
                        status = KitStatus.Success,
                    )
                }
                KitButton(
                    label = if (files.isEmpty()) {
                        FormsStrings.chrome("sdk.forms.camera.capture", "Capture")
                    } else {
                        FormsStrings.chrome("sdk.forms.camera.retake", "Retake")
                    },
                    variant = if (files.isEmpty()) KitButtonVariant.Primary else KitButtonVariant.Outline,
                    onClick = { launcher.launch(CameraRequestMapper.toCameraRequest(step.capture)) },
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("forms-capture-btn"),
                )
            }
        }
        error?.let {
            KitAlertBanner(
                severity = KitAlertSeverity.Error,
                message = it,
                modifier = Modifier.testTag("forms-capture-error"),
            )
        }
    }
}

@Composable
internal fun ScheduleStepContent(
    step: ScheduleStep,
    state: JourneyUiState,
    onValueChange: (String, Any?) -> Unit,
    modifier: Modifier = Modifier,
) {
    val dateKey = step.dateKey ?: "schedule"
    val startKey = step.startTimeKey ?: "startTime"
    val endKey = step.endTimeKey ?: "endTime"

    val dateVal = state.values[dateKey]?.toString().orEmpty()
    val startVal = state.values[startKey]?.toString().orEmpty()
    val endVal = state.values[endKey]?.toString().orEmpty()
    val detailsVal = state.values["details"]?.toString().orEmpty()
    val remarksVal = state.values["remarks"]?.toString().orEmpty()

    val focusState = rememberKitFormFocusState(dateKey, startKey, "details", "remarks")
    LaunchedEffect(state.validationAttemptTick) {
        if (state.validationAttemptTick > 0 && state.fieldErrors.isNotEmpty()) {
            focusState.scrollToAndFocusFirst(state.fieldErrors)
        }
    }
    KitScrollToFirstErrorEffect(errors = state.fieldErrors, formState = focusState)

    val parsedTime = runCatching { LocalTime.parse(startVal, DateTimeFormatter.ofPattern("HH:mm")) }.getOrNull()

    Column(
        modifier = modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(KitTheme.spacing.lg)
            .testTag("forms-step-${step.id}"),
        verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
    ) {
        KitDatePickerField(
            label = FormsStrings.chrome("sdk.forms.schedule.date", "Date"),
            valueText = dateVal,
            onDateSelected = { millis ->
                val d = Instant.ofEpochMilli(millis)
                    .atZone(SdkEvalContext.DEFAULT_TIME_ZONE)
                    .toLocalDate()
                    .toString()
                onValueChange(dateKey, d)
            },
            error = state.fieldErrors[dateKey],
            modifier = Modifier
                .kitFormField(focusState, dateKey)
                .testTag("forms-field-$dateKey"),
        )
        KitTimePickerField(
            label = FormsStrings.chrome("sdk.forms.schedule.startTime", "Start time"),
            valueText = startVal,
            onTimeSelected = { hour, minute ->
                val start = LocalTime.of(hour, minute)
                val end = start.plusMinutes(step.durationMinutes.toLong().coerceAtLeast(1L))
                val fmt = DateTimeFormatter.ofPattern("HH:mm")
                onValueChange(startKey, start.format(fmt))
                onValueChange(endKey, end.format(fmt))
            },
            initialHour = parsedTime?.hour ?: 10,
            initialMinute = parsedTime?.minute ?: 0,
            is24Hour = true,
            error = state.fieldErrors[startKey],
            modifier = Modifier
                .kitFormField(focusState, startKey)
                .testTag("forms-field-$startKey"),
        )
        if (endVal.isNotBlank()) {
            KitTextField(
                value = endVal,
                onValueChange = {},
                label = FormsStrings.chrome("sdk.forms.schedule.endTime", "End time"),
                readOnly = true,
                enabled = false,
                modifier = Modifier.testTag("forms-field-$endKey"),
            )
        }
        KitTextField(
            value = detailsVal,
            onValueChange = { onValueChange("details", it) },
            label = FormsStrings.chrome("sdk.forms.schedule.details", "Details"),
            error = state.fieldErrors["details"],
            keyboardOptions = englishKeyboardOptions(),
            modifier = Modifier
                .kitFormField(focusState, "details")
                .testTag("forms-field-details"),
        )
        KitTextField(
            value = remarksVal,
            onValueChange = { onValueChange("remarks", it) },
            label = FormsStrings.chrome("sdk.forms.schedule.remarks", "Remarks"),
            error = state.fieldErrors["remarks"],
            singleLine = false,
            minLines = 3,
            maxLines = 5,
            keyboardOptions = englishKeyboardOptions(),
            modifier = Modifier
                .kitFormField(focusState, "remarks")
                .testTag("forms-field-remarks"),
        )
    }
}

@Composable
internal fun ReviewStepContent(
    step: ReviewStep,
    state: JourneyUiState,
    onEditStep: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val sensitiveKeys = remember(state.journey) { DraftStore.collectSensitiveKeys(state.journey) }
    val rows = remember(state.journey, state.values, sensitiveKeys) {
        buildReviewRows(state.journey, state.values, sensitiveKeys)
            .map { KitKeyValueRow(label = it.label, value = it.value) }
    }

    Column(
        modifier = modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(KitTheme.spacing.lg)
            .testTag("forms-step-${step.id}"),
        verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
    ) {
        if (rows.isEmpty()) {
            KitEmptyState(title = FormsStrings.chrome("sdk.forms.review.empty", "No details entered yet."))
        } else {
            KitCard(variant = KitCardVariant.Outlined) {
                KitKeyValueList(rows = rows)
            }
        }

        step.editableSteps.orEmpty().forEach { stepId ->
            val target = state.journey.steps.firstOrNull { it.id == stepId }
            val stepLabel = when (target) {
                is FormStep -> FormsStrings.text(target.title)
                is CaptureStep -> FormsStrings.text(target.title)
                is ScheduleStep -> FormsStrings.text(target.title)
                else -> stepId
            }
            KitButton(
                label = "${FormsStrings.chrome("sdk.forms.edit", "Edit")}: $stepLabel",
                variant = KitButtonVariant.Outline,
                size = KitButtonSize.Sm,
                onClick = { onEditStep(stepId) },
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("forms-review-edit-$stepId"),
            )
        }
    }
}

@Composable
internal fun SubmitStepContent(
    step: SubmitStep,
    state: JourneyUiState,
    onRetry: () -> Unit,
    onBack: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Column(
        modifier = modifier
            .fillMaxSize()
            .padding(KitTheme.spacing.lg)
            .testTag("forms-step-${step.id}"),
        verticalArrangement = Arrangement.Center,
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        when {
            state.isSubmitting -> {
                CircularProgressIndicator(color = KitTheme.colors.primary)
                Text(
                    text = FormsStrings.chrome("sdk.forms.submitting", "Submitting..."),
                    style = KitTheme.type.bodyMedium,
                    color = KitTheme.colors.textSecondary,
                    modifier = Modifier.padding(top = KitTheme.spacing.md),
                )
            }
            state.submitError != null -> {
                KitErrorState(
                    title = FormsStrings.chrome("sdk.chrome.outcome.failedTitle", "Request failed"),
                    message = state.submitError,
                    retryLabel = when (state.submitRecovery) {
                        AttendanceRecovery.FRESH_LOCATION ->
                            FormsStrings.chrome("sdk.attendance.freshLocation", "Get fresh location")
                        AttendanceRecovery.RETAKE_SELFIE ->
                            FormsStrings.chrome("sdk.attendance.retakeSelfie", "Retake selfie")
                        null -> FormsStrings.chrome("sdk.chrome.retry", "Try again")
                    },
                    onRetry = onRetry,
                    modifier = Modifier.testTag("forms-submit-error"),
                )
                KitButton(
                    label = FormsStrings.chrome("sdk.chrome.back", "Back"),
                    variant = KitButtonVariant.Outline,
                    onClick = onBack,
                    modifier = Modifier
                        .padding(top = KitTheme.spacing.md)
                        .testTag("forms-back"),
                )
            }
        }
    }
}

@Composable
internal fun ResultStepContent(
    step: ResultStep,
    message: String,
    reference: String?,
    onAction: (ResultAction) -> Unit,
    modifier: Modifier = Modifier,
) {
    Column(
        modifier = modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(KitTheme.spacing.lg)
            .testTag("forms-step-${step.id}"),
        verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
    ) {
        KitAlertBanner(
            severity = KitAlertSeverity.Success,
            message = message,
            title = FormsStrings.text(step.title),
            modifier = Modifier.testTag("forms-result-banner"),
        )
        if (!reference.isNullOrBlank()) {
            KitCard(variant = KitCardVariant.Outlined) {
                KitKeyValueList(
                    rows = listOf(KitKeyValueRow(label = "Reference", value = reference)),
                )
            }
        }
        step.actions.forEachIndexed { index, action ->
            KitButton(
                label = FormsStrings.text(action.label),
                variant = if (index == 0) KitButtonVariant.Primary else KitButtonVariant.Outline,
                onClick = { onAction(action) },
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("forms-result-action-$index"),
            )
        }
    }
}

@Composable
internal fun HostActionPlaceholder(step: HostActionStep, modifier: Modifier = Modifier) {
    Box(modifier = modifier.fillMaxSize().testTag("forms-step-${step.id}")) {
        CircularProgressIndicator(
            color = KitTheme.colors.primary,
            modifier = Modifier.align(Alignment.Center),
        )
    }
}
