package dev.rd.kit.forms

import android.content.Context
import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dev.rd.kit.core.FieldKit
import dev.rd.kit.core.config.CaptureStep
import dev.rd.kit.core.config.FieldType
import dev.rd.kit.core.config.ChoiceOption
import dev.rd.kit.core.config.ChoiceStep
import dev.rd.kit.core.config.FormField
import dev.rd.kit.core.config.FormStep
import dev.rd.kit.core.config.HostActionStep
import dev.rd.kit.core.config.JourneyConfig
import dev.rd.kit.core.config.JourneyStep
import dev.rd.kit.core.config.ResultAction
import dev.rd.kit.core.config.ResultActionKind
import dev.rd.kit.core.config.ResultMessageSource
import dev.rd.kit.core.config.ResultStep
import dev.rd.kit.core.config.ReviewStep
import dev.rd.kit.core.config.ScheduleStep
import dev.rd.kit.core.config.OPTION_FLAGS_SUFFIX
import dev.rd.kit.core.config.SdkConfigJson
import dev.rd.kit.core.config.SdkEvalContext
import dev.rd.kit.core.config.SdkEvaluator
import dev.rd.kit.core.config.SubmitStep
import dev.rd.kit.forms.attendance.AttendanceRecovery
import dev.rd.kit.forms.attendance.AttendanceRules
import dev.rd.kit.forms.submit.ComputedFields
import dev.rd.kit.forms.submit.FormSubmitter
import dev.rd.kit.forms.submit.SubmissionQueue
import dev.rd.kit.forms.submit.SubmitOutcome
import java.time.Instant
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import java.util.UUID
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonObject

data class JourneyUiState(
    val journey: JourneyConfig,
    val currentStep: JourneyStep,
    val currentPageIndex: Int = 0,
    val stepHistory: List<String> = emptyList(),
    val values: Map<String, Any?> = emptyMap(),
    val fieldErrors: Map<String, String> = emptyMap(),
    val validationAttemptTick: Int = 0,
    val isSubmitting: Boolean = false,
    val submitError: String? = null,
    val submissionRef: String? = null,
    val serverMessage: String? = null,
    val pendingDraft: JourneyDraft? = null,
    val terminalResult: FormResult? = null,
    /** Attendance: the server answered an already-recorded event; with [submissionRecordedAt] for the result. */
    val submissionDuplicate: Boolean = false,
    val submissionRecordedAt: String? = null,
    /** Attendance: how the user recovers from the last rejection (fresh location or retake selfie). */
    val submitRecovery: AttendanceRecovery? = null,
) {
    override fun toString(): String =
        "JourneyUiState(step=${currentStep.id}, page=$currentPageIndex, values=<redacted ${values.size}>)"

    val currentStepIndex: Int
        get() = journey.steps.indexOfFirst { it.id == currentStep.id }.coerceAtLeast(0)

    val totalSteps: Int
        get() = journey.steps.size.coerceAtLeast(1)

    /** 1-based position along the path actually taken (steps visited so far + current). Branches make a total unknowable. */
    val pathStepNumber: Int
        get() = stepHistory.size + 1
}

class JourneyViewModel(
    private val journey: JourneyConfig,
    private val prefill: Map<String, Any?> = emptyMap(),
    private val allowDraftResume: Boolean = true,
    private val draftStore: DraftStore? = null,
    private val submitter: FormSubmitter = FormSubmitter.fromFieldKit(),
    private val submissionQueue: SubmissionQueue? = null,
    private val savedStateHandle: SavedStateHandle = SavedStateHandle(),
    private val clock: () -> Instant = Instant::now,
) : ViewModel() {

    private val sensitiveKeys: Set<String> = DraftStore.collectSensitiveKeys(journey)
    private var autosaveJob: Job? = null

    private val mutableState: MutableStateFlow<JourneyUiState>
    val state: StateFlow<JourneyUiState>

    init {
        val initialValues = buildInitialValues()
        val restoredStepId = savedStateHandle.get<String>(KEY_STEP_ID)
        val restoredPageIdx = savedStateHandle.get<Int>(KEY_PAGE_INDEX) ?: 0
        val restoredHistory = savedStateHandle.get<List<String>>(KEY_HISTORY) ?: emptyList()
        val restoredValues = savedStateHandle.get<String>(KEY_VALUES_JSON)?.let { raw ->
            runCatching {
                JsonHelpers.jsonObjectToMap(SdkConfigJson.parseToJsonElement(raw) as JsonObject)
            }.getOrNull()
        }

        val mergedValues = if (restoredValues != null) initialValues + restoredValues else initialValues
        val startStepObj = journey.steps.firstOrNull { it.id == (restoredStepId ?: journey.startStep) }
            ?: journey.steps.first()

        val draft = if (allowDraftResume && restoredStepId == null) {
            draftStore?.loadDraft(journey)
        } else {
            null
        }

        val initialTerminal = if (startStepObj is HostActionStep) {
            buildHostActionResult(startStepObj, mergedValues)
        } else {
            null
        }

        mutableState = MutableStateFlow(
            JourneyUiState(
                journey = journey,
                currentStep = startStepObj,
                currentPageIndex = restoredPageIdx,
                stepHistory = restoredHistory,
                values = mergedValues,
                pendingDraft = draft,
                terminalResult = initialTerminal,
            ),
        )
        state = mutableState.asStateFlow()

        if (startStepObj is SubmitStep && initialTerminal == null && draft == null) {
            executeSubmit(startStepObj)
        }
    }

    private fun buildInitialValues(): Map<String, Any?> {
        val map = linkedMapOf<String, Any?>()
        // Field defaults
        for (step in journey.steps) {
            if (step is FormStep) {
                for (page in step.pages) {
                    for (field in page.fields) {
                        if (field.default != null) {
                            map[field.key] = JsonHelpers.jsonElementToAny(field.default)
                        }
                    }
                }
            }
        }
        // Journey prefill mappings (e.g. "isAppointment": "host.isAppointment")
        journey.prefill?.forEach { (targetKey, sourceExpr) ->
            val hostKey = sourceExpr.removePrefix("host.")
            val v = prefill[sourceExpr] ?: prefill[hostKey] ?: prefill[targetKey]
            if (v != null) {
                map[targetKey] = v
            }
        }
        // Direct host prefill overrides
        prefill.forEach { (k, v) ->
            if (v != null) map[k] = v
        }
        return map
    }

    fun resumeDraft() {
        val draft = mutableState.value.pendingDraft ?: return
        val step = journey.steps.firstOrNull { it.id == draft.currentStepId } ?: journey.steps.first()
        val restoredValues = buildInitialValues() + draft.values.mapValues { (_, v) -> JsonHelpers.jsonElementToAny(v) }
        mutableState.update {
            it.copy(
                currentStep = step,
                currentPageIndex = draft.currentPageIndex,
                values = restoredValues,
                fieldErrors = emptyMap(),
                pendingDraft = null,
            )
        }
        checkpointToSavedState()
    }

    fun discardDraft() {
        draftStore?.clearDraft(journey.id)
        mutableState.update { it.copy(pendingDraft = null) }
    }

    fun updateValue(key: String, value: Any?) {
        mutableState.update { current ->
            val nextValues = current.values.toMutableMap().apply {
                if (value == null) remove(key) else put(key, value)
            }
            val nextErrors = current.fieldErrors.toMutableMap().apply {
                remove(key)
                // Clear address part sub-errors if parent addressBlock updated
                keys.filter { it.startsWith("$key.") }.forEach { remove(it) }
            }
            current.copy(values = nextValues, fieldErrors = nextErrors)
        }
        clearSubmitKeys()
        checkpointToSavedState()
        scheduleDraftAutosave()
    }

    /** Stores the flags of the selected option(s) of [key] under `<key>#flags` (removed when empty). */
    fun updateOptionFlags(key: String, flags: List<String>) {
        val flagsKey = key + OPTION_FLAGS_SUFFIX
        mutableState.update { current ->
            val next = current.values.toMutableMap().apply {
                if (flags.isEmpty()) remove(flagsKey) else put(flagsKey, flags)
            }
            current.copy(values = next)
        }
        checkpointToSavedState()
    }

    fun updateAddressPart(fieldKey: String, partName: String, value: String) {
        val currentMap = (mutableState.value.values[fieldKey] as? Map<*, *>)
            ?.entries
            ?.associate { it.key.toString() to it.value }
            ?.toMutableMap()
            ?: mutableMapOf()
        currentMap[partName] = value
        if (!currentMap.containsKey("source")) {
            currentMap["source"] = "manual"
        }
        mutableState.update { current ->
            val nextValues = current.values.toMutableMap().apply { put(fieldKey, currentMap) }
            val nextErrors = current.fieldErrors.toMutableMap().apply {
                remove("$fieldKey.$partName")
                remove(fieldKey)
            }
            current.copy(values = nextValues, fieldErrors = nextErrors)
        }
        checkpointToSavedState()
        scheduleDraftAutosave()
    }

    fun validateFieldOnBlur(field: FormField) {
        val s = mutableState.value
        val ctx = SdkEvalContext(now = clock(), values = s.values)
        val codes = SdkEvaluator.validateField(field, s.values[field.key], ctx)
        val resolvedMsg = codes.firstOrNull()?.let { code ->
            val ruleMsg = field.rules?.firstOrNull { it.message.key == code }?.message
            if (ruleMsg != null) FormsStrings.text(ruleMsg) else FormsStrings.validationMessage(code)
        }
        mutableState.update { current ->
            val nextErrors = current.fieldErrors.toMutableMap()
            if (resolvedMsg != null) nextErrors[field.key] = resolvedMsg else nextErrors.remove(field.key)
            current.copy(fieldErrors = nextErrors)
        }
    }

    fun onChoiceSelected(option: ChoiceOption) {
        val step = mutableState.value.currentStep as? ChoiceStep ?: return
        val key = step.outputKey ?: step.id
        updateValue(key, option.value)

        if (option.hostAction != null) {
            val valuesMap = mapOf(key to JsonHelpers.anyToJsonElement(option.value))
            mutableState.update {
                it.copy(terminalResult = FormResult.HostAction(option.hostAction!!, valuesMap))
            }
            return
        }
        val goto = option.goto
        if (goto != null) {
            navigateTo(goto)
        }
    }

    fun onNext() {
        val s = mutableState.value
        val step = s.currentStep
        when (step) {
            is FormStep -> {
                val pages = step.pages
                val page = pages.getOrNull(s.currentPageIndex)
                if (page != null) {
                    val errors = validateFormFields(page.fields, s.values)
                    if (errors.isNotEmpty()) {
                        mutableState.update {
                            it.copy(
                                fieldErrors = errors,
                                validationAttemptTick = it.validationAttemptTick + 1,
                            )
                        }
                        return
                    }
                }
                if (s.currentPageIndex + 1 < pages.size) {
                    mutableState.update {
                        it.copy(
                            currentPageIndex = it.currentPageIndex + 1,
                            fieldErrors = emptyMap(),
                        )
                    }
                    checkpointToSavedState()
                    scheduleDraftAutosave()
                } else {
                    val nextId = SdkEvaluator.resolveNext(step, s.values)
                    if (nextId != null) navigateTo(nextId)
                }
            }
            is CaptureStep, is ScheduleStep -> {
                val errors = validateStepErrors(step, s.values)
                if (errors.isNotEmpty()) {
                    mutableState.update {
                        it.copy(
                            fieldErrors = errors,
                            validationAttemptTick = it.validationAttemptTick + 1,
                        )
                    }
                    return
                }
                val nextId = SdkEvaluator.resolveNext(step, s.values)
                if (nextId != null) navigateTo(nextId)
            }
            is ReviewStep -> {
                val nextId = SdkEvaluator.resolveNext(step, s.values)
                if (nextId != null) navigateTo(nextId)
            }
            is SubmitStep -> executeSubmit(step)
            is ChoiceStep, is ResultStep, is HostActionStep, is dev.rd.kit.core.config.UnsupportedStep -> Unit
        }
    }

    fun onBack(): Boolean {
        val s = mutableState.value
        if (s.currentStep is FormStep && s.currentPageIndex > 0) {
            mutableState.update {
                it.copy(
                    currentPageIndex = it.currentPageIndex - 1,
                    fieldErrors = emptyMap(),
                    submitError = null,
                )
            }
            checkpointToSavedState()
            return true
        }
        val prevId = s.stepHistory.lastOrNull() ?: return false
        val prevStep = journey.steps.firstOrNull { it.id == prevId } ?: return false
        val prevPageIdx = if (prevStep is FormStep) (prevStep.pages.size - 1).coerceAtLeast(0) else 0
        mutableState.update {
            it.copy(
                currentStep = prevStep,
                currentPageIndex = prevPageIdx,
                stepHistory = it.stepHistory.dropLast(1),
                fieldErrors = emptyMap(),
                submitError = null,
            )
        }
        checkpointToSavedState()
        return true
    }

    fun editStepFromReview(stepId: String) {
        val target = journey.steps.firstOrNull { it.id == stepId } ?: return
        mutableState.update { current ->
            current.copy(
                stepHistory = current.stepHistory + current.currentStep.id,
                currentStep = target,
                currentPageIndex = 0,
                fieldErrors = emptyMap(),
                submitError = null,
            )
        }
        checkpointToSavedState()
    }

    fun retrySubmit() {
        val s = mutableState.value
        val step = s.currentStep as? SubmitStep ?: return
        when (s.submitRecovery) {
            AttendanceRecovery.FRESH_LOCATION -> {
                val gate = journey.steps.filterIsInstance<FormStep>().firstOrNull { st ->
                    st.pages.any { p -> p.fields.any { it.type == FieldType.LOCATION_STAMP } }
                }
                val key = gate?.pages?.flatMap { it.fields }?.firstOrNull { it.type == FieldType.LOCATION_STAMP }?.key
                if (gate != null && key != null) return jumpBackTo(gate.id, key)
            }
            AttendanceRecovery.RETAKE_SELFIE -> {
                val capture = journey.steps.filterIsInstance<CaptureStep>().firstOrNull()
                if (capture != null) return jumpBackTo(capture.id, capture.outputKey ?: capture.id)
            }
            null -> Unit
        }
        executeSubmit(step)
    }

    /** Goes back to [stepId] and drops [clearKey], so the step asks for a new value. */
    private fun jumpBackTo(stepId: String, clearKey: String) {
        val target = journey.steps.firstOrNull { it.id == stepId } ?: return
        mutableState.update { cur ->
            val idx = cur.stepHistory.lastIndexOf(stepId)
            cur.copy(
                currentStep = target,
                currentPageIndex = 0,
                stepHistory = if (idx >= 0) cur.stepHistory.take(idx) else cur.stepHistory,
                values = cur.values - clearKey,
                fieldErrors = emptyMap(),
                submitError = null,
                submitRecovery = null,
            )
        }
        checkpointToSavedState()
    }

    private fun isAttendance(step: SubmitStep): Boolean {
        val endpoint = journey.submitTargets[step.targetId]?.endpoint ?: return false
        return AttendanceRules.isAttendanceEndpoint(endpoint.removePrefix("bff:"))
    }

    /** The server message (already in the request language) wins; local text covers a blank one. */
    private fun attendanceErrorMessage(code: String, serverMessage: String): String {
        if (serverMessage.isNotBlank() && !serverMessage.startsWith("Request failed (")) return serverMessage
        val (key, en) = AttendanceRules.defaultMessage(code) ?: return serverMessage
        return FormsStrings.chrome(key, en)
    }

    private fun attendanceMessage(outcome: SubmitOutcome.Success): String {
        if (!outcome.duplicate) {
            return outcome.message.ifBlank {
                FormsStrings.chrome("sdk.attendance.recorded", "Your attendance has been recorded.")
            }
        }
        val base = outcome.message.ifBlank {
            FormsStrings.chrome("sdk.attendance.alreadyRecorded", "Attendance is already recorded.")
        }
        val time = AttendanceRules.formatTime(outcome.recordedAt) ?: return base
        return "$base (${FormsStrings.chrome("sdk.attendance.atTime", "at {time}", mapOf("time" to time))})"
    }

    fun onResultAction(action: ResultAction) {
        val s = mutableState.value
        when (action.kind) {
            ResultActionKind.DONE -> {
                val msg = resolveResultMessage(s.currentStep as? ResultStep, s)
                mutableState.update {
                    it.copy(
                        terminalResult = FormResult.Completed(
                            journeyId = journey.id,
                            submissionRef = s.submissionRef,
                            message = msg,
                            duplicate = s.submissionDuplicate,
                            recordedAt = s.submissionRecordedAt,
                        ),
                    )
                }
            }
            ResultActionKind.HOST_ACTION -> {
                val actionId = action.hostAction ?: "done"
                val safeValues = s.values
                    .filterKeys { it !in sensitiveKeys }
                    .mapValues { (_, v) -> JsonHelpers.anyToJsonElement(v) }
                mutableState.update {
                    it.copy(terminalResult = FormResult.HostAction(actionId, safeValues))
                }
            }
            ResultActionKind.GOTO -> {
                val goto = action.goto ?: return
                navigateTo(goto)
            }
        }
    }

    fun resolveResultMessage(step: ResultStep?, s: JourneyUiState = mutableState.value): String {
        if (step == null) return s.serverMessage ?: ""
        val defaultMsg = FormsStrings.text(step.defaultMessage)
        val raw = when (step.messageSource) {
            ResultMessageSource.SERVER_ONLY -> s.serverMessage ?: defaultMsg
            ResultMessageSource.DEFAULT_ONLY -> defaultMsg
            ResultMessageSource.SERVER_OR_DEFAULT -> s.serverMessage?.takeIf { it.isNotBlank() } ?: defaultMsg
        }
        // Field keys can be namespaced per branch ("prospect.customerName"), so look at both forms.
        val customerName = (
            s.values["customerName"]
                ?: s.values.entries.firstOrNull { it.key.endsWith(".customerName") && it.value != null }?.value
            )?.toString().orEmpty()
        val date = s.values["schedule"]?.toString()
            ?: java.time.LocalDate.now(SdkEvalContext.DEFAULT_TIME_ZONE).toString()
        return raw
            .replace("<customerName>", customerName)
            .replace("<date>", date)
            .replace("{customerName}", customerName)
            .replace("{date}", date)
    }

    fun cancelJourney() {
        mutableState.update {
            it.copy(terminalResult = FormResult.Cancelled(it.currentStep.id))
        }
    }

    private fun navigateTo(stepId: String) {
        val nextStep = journey.steps.firstOrNull { it.id == stepId } ?: run {
            mutableState.update {
                it.copy(terminalResult = FormResult.Failed("INVALID_STEP", "Step '$stepId' not found"))
            }
            return
        }
        mutableState.update { current ->
            val nextTerminal = if (nextStep is HostActionStep) {
                buildHostActionResult(nextStep, current.values)
            } else {
                null
            }
            current.copy(
                stepHistory = current.stepHistory + current.currentStep.id,
                currentStep = nextStep,
                currentPageIndex = 0,
                fieldErrors = emptyMap(),
                submitError = null,
                terminalResult = nextTerminal,
            )
        }
        checkpointToSavedState()
        scheduleDraftAutosave()
        if (nextStep is SubmitStep) {
            executeSubmit(nextStep)
        }
    }

    private fun executeSubmit(step: SubmitStep) {
        val s = mutableState.value
        if (s.isSubmitting) return
        mutableState.update { it.copy(isSubmitting = true, submitError = null) }
        // One key per submit attempt, kept in saved state so a restore after process death
        // re-sends with the same key and the server can de-duplicate.
        val idempotencyKey = savedStateHandle.get<String>(submitKeyFor(step.id))
            ?: UUID.randomUUID().toString().also { savedStateHandle[submitKeyFor(step.id)] = it }
        viewModelScope.launch {
            val outcome = submitter.submit(
                journey = journey,
                targetId = step.targetId,
                values = s.values,
                idempotencyKey = idempotencyKey,
                queue = submissionQueue,
                visitedStepIds = s.stepHistory + step.id,
            )
            if (outcome !is SubmitOutcome.Rejected) savedStateHandle.remove<String>(submitKeyFor(step.id))
            when (outcome) {
                is SubmitOutcome.Success -> {
                    draftStore?.clearDraft(journey.id)
                    val message = if (isAttendance(step)) attendanceMessage(outcome) else outcome.message
                    val nextId = outcome.nextStep ?: SdkEvaluator.resolveNext(step, s.values)
                    val nextStep = nextId?.let { id -> journey.steps.firstOrNull { it.id == id } }
                    if (nextStep != null) {
                        mutableState.update {
                            it.copy(
                                isSubmitting = false,
                                submissionRef = outcome.reference,
                                serverMessage = message,
                                submissionDuplicate = outcome.duplicate,
                                submissionRecordedAt = outcome.recordedAt,
                                stepHistory = it.stepHistory + step.id,
                                currentStep = nextStep,
                                currentPageIndex = 0,
                            )
                        }
                    } else {
                        mutableState.update {
                            it.copy(
                                isSubmitting = false,
                                submissionRef = outcome.reference,
                                serverMessage = message,
                                terminalResult = FormResult.Completed(
                                    journeyId = journey.id,
                                    submissionRef = outcome.reference,
                                    message = message,
                                    duplicate = outcome.duplicate,
                                    recordedAt = outcome.recordedAt,
                                ),
                            )
                        }
                    }
                }
                is SubmitOutcome.Queued -> {
                    draftStore?.clearDraft(journey.id)
                    mutableState.update {
                        it.copy(
                            isSubmitting = false,
                            terminalResult = FormResult.Queued(
                                localId = outcome.localId,
                                journeyId = journey.id,
                                message = outcome.message,
                            ),
                        )
                    }
                }
                is SubmitOutcome.Rejected -> {
                    val code = outcome.serverCode ?: outcome.code
                    val recovery = if (isAttendance(step)) AttendanceRules.recoveryFor(code) else null
                    if (recovery != null) {
                        // The attempt is over; the retry starts a new one with a new key and a new fix or selfie.
                        savedStateHandle.remove<String>(submitKeyFor(step.id))
                    }
                    mutableState.update {
                        it.copy(
                            isSubmitting = false,
                            submitError = if (recovery != null) attendanceErrorMessage(code, outcome.message) else outcome.message,
                            fieldErrors = serverFieldErrors(outcome.fieldErrors),
                            submitRecovery = recovery,
                        )
                    }
                }
                is SubmitOutcome.SessionExpired -> {
                    mutableState.update {
                        it.copy(
                            isSubmitting = false,
                            terminalResult = FormResult.Failed("SESSION_EXPIRED", outcome.message),
                        )
                    }
                }
                is SubmitOutcome.OriginNotAllowed -> {
                    mutableState.update {
                        it.copy(
                            isSubmitting = false,
                            terminalResult = FormResult.Failed("ORIGIN_NOT_ALLOWED", outcome.message),
                        )
                    }
                }
            }
        }
    }

    /** Problem `fields` (field key -> message codes) as display text (kept in state for the host UI). */
    private fun serverFieldErrors(fields: Map<String, List<String>>): Map<String, String> {
        if (fields.isEmpty()) return emptyMap()
        val ruleMessages = journey.steps.filter { it is FormStep || it is ScheduleStep }
            .map { collectRuleMessages(it) }
        return fields.mapNotNull { (key, codes) ->
            val code = codes.firstOrNull() ?: return@mapNotNull null
            val ref = ruleMessages.firstNotNullOfOrNull { it[key]?.get(code) }
            key to if (ref != null) FormsStrings.text(ref) else FormsStrings.validationMessage(code)
        }.toMap()
    }

    private fun validateFormFields(fields: List<FormField>, values: Map<String, Any?>): Map<String, String> {
        val syntheticStep = FormStep(
            id = "_page",
            title = journey.title,
            pages = listOf(dev.rd.kit.core.config.FormPage(id = "_p", fields = fields)),
            next = dev.rd.kit.core.config.NextTarget.Direct("_"),
        )
        return validateStepErrors(syntheticStep, values)
    }

    private fun validateStepErrors(step: JourneyStep, values: Map<String, Any?>): Map<String, String> {
        val ctx = SdkEvalContext(now = clock(), values = values)
        val rawErrors = SdkEvaluator.validateStep(step, values, ctx)
        val ruleMessages = collectRuleMessages(step)
        return rawErrors.mapValues { (fieldKey, codes) ->
            val code = codes.firstOrNull() ?: "sdk.validation.required"
            val textRef = ruleMessages[fieldKey]?.get(code)
            if (textRef != null) FormsStrings.text(textRef) else FormsStrings.validationMessage(code)
        }
    }

    private fun collectRuleMessages(step: JourneyStep): Map<String, Map<String, dev.rd.kit.core.config.TextRef>> {
        val out = mutableMapOf<String, Map<String, dev.rd.kit.core.config.TextRef>>()
        if (step is FormStep) {
            for (page in step.pages) {
                for (field in page.fields) {
                    val map = field.rules?.associate { it.message.key to it.message }.orEmpty()
                    out[field.key] = map
                    field.addressConfig?.parts?.let { parts ->
                        listOf(
                            "line" to parts.line,
                            "pincode" to parts.pincode,
                            "city" to parts.city,
                            "subDistrict" to parts.subDistrict,
                            "district" to parts.district,
                            "state" to parts.state,
                        ).forEach { (partName, partSpec) ->
                            if (partSpec != null) {
                                out["${field.key}.$partName"] =
                                    partSpec.rules?.associate { it.message.key to it.message }.orEmpty()
                            }
                        }
                    }
                }
            }
        } else if (step is ScheduleStep) {
            out["remarks"] = step.remarksRules?.associate { it.message.key to it.message }.orEmpty()
        }
        return out
    }

    private fun buildHostActionResult(step: HostActionStep, values: Map<String, Any?>): FormResult.HostAction {
        val returned = buildMap {
            for (k in step.returnKeys) {
                if (k !in sensitiveKeys && values.containsKey(k)) {
                    put(k, JsonHelpers.anyToJsonElement(values[k]))
                }
            }
        }
        return FormResult.HostAction(actionId = step.actionId, values = returned)
    }

    private fun submitKeyFor(stepId: String) = "$KEY_SUBMIT_PREFIX$stepId"

    private fun clearSubmitKeys() {
        journey.steps.filterIsInstance<SubmitStep>().forEach { savedStateHandle.remove<String>(submitKeyFor(it.id)) }
    }

    private fun checkpointToSavedState() {
        val s = mutableState.value
        savedStateHandle[KEY_STEP_ID] = s.currentStep.id
        savedStateHandle[KEY_PAGE_INDEX] = s.currentPageIndex
        savedStateHandle[KEY_HISTORY] = s.stepHistory
        val nonSensitive = s.values.filterKeys { it !in sensitiveKeys }
        savedStateHandle[KEY_VALUES_JSON] = SdkConfigJson.encodeToString(
            kotlinx.serialization.json.JsonElement.serializer(),
            JsonHelpers.mapToJsonObject(nonSensitive),
        )
    }

    private fun scheduleDraftAutosave() {
        if (!journey.offline.drafts || draftStore == null) return
        autosaveJob?.cancel()
        autosaveJob = viewModelScope.launch {
            delay(400L)
            val s = mutableState.value
            draftStore.saveDraft(
                journey = journey,
                currentStepId = s.currentStep.id,
                currentPageIndex = s.currentPageIndex,
                values = s.values,
            )
        }
    }

    companion object {
        private const val KEY_STEP_ID = "forms_step_id"
        private const val KEY_PAGE_INDEX = "forms_page_index"
        private const val KEY_HISTORY = "forms_history"
        private const val KEY_VALUES_JSON = "forms_values_json"
        private const val KEY_SUBMIT_PREFIX = "forms_submit_key_"

        /** New fix for an attendance submit whose gate fix is too old; null when none can be had. */
        private fun freshFixProvider(context: Context): suspend () -> dev.rd.kit.core.http.GeoFix? = {
            (dev.rd.kit.location.LocationKit.current(context) as? dev.rd.kit.location.LocationResult.Fix)
                ?.takeIf { !it.isStale && !it.isMock }
                ?.toGeoFix()
        }

        fun create(
            context: Context,
            journey: JourneyConfig,
            prefill: Map<String, Any?> = emptyMap(),
            allowDraftResume: Boolean = true,
            savedStateHandle: SavedStateHandle = SavedStateHandle(),
        ): JourneyViewModel {
            val appContext = context.applicationContext
            val store = if (FieldKit.isInitialized) {
                FieldKit.secureStore
            } else {
                dev.rd.kit.core.store.SecureStore(java.io.File(appContext.filesDir, "rd-kit/secure"))
            }
            return JourneyViewModel(
                journey = journey,
                prefill = prefill,
                allowDraftResume = allowDraftResume,
                draftStore = DraftStore(store),
                submitter = FormSubmitter.fromFieldKit(
                    freshFix = freshFixProvider(appContext),
                    addressLookup = ComputedFields.deviceAddressLookup(appContext),
                ),
                submissionQueue = SubmissionQueue.shared(appContext),
                savedStateHandle = savedStateHandle,
            )
        }
    }
}
