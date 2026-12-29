package dev.rd.onboarding.flow

import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dev.rd.onboarding.OnboardingAssistSession
import dev.rd.onboarding.OnboardingLocale
import dev.rd.onboarding.OnboardingMode
import dev.rd.onboarding.OnboardingRequest
import dev.rd.onboarding.OnboardingResult
import dev.rd.onboarding.R
import dev.rd.onboarding.config.ConfigRepository
import dev.rd.onboarding.context.DeviceContextProvider
import dev.rd.onboarding.hasSecureBaseUrl
import java.io.File
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.delay
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull

internal data class OutcomeDialogState(
    val severity: OutcomeSeverity,
    val error: StepError? = null,
    val message: String? = null,
    val supportRef: String? = null,
    val requestId: String? = null,
    val occurredAtMillis: Long = 0L,
)

internal data class OnboardingUiState(
    val step: StepState? = null,
    val locale: OnboardingLocale = OnboardingLocale.EN,
    val busy: Boolean = false,
    val busyLabelRes: Int? = null,
    val postalLookupBusy: Boolean = false,
    val postalLookupFailed: Boolean = false,
    val error: StepError? = null,
    val errorRequestId: String? = null,
    val outcome: OutcomeDialogState? = null,
    val fieldErrors: Map<String, String> = emptyMap(),
    val smsDelivery: SmsDelivery? = null,
    val mockLocationBlocked: Boolean = false,
    val sdkUpdateRequired: Boolean = false,
    val isAssisted: Boolean = false,
    val result: OnboardingResult? = null,
)

internal class OnboardingViewModel(
    request: OnboardingRequest?,
    private val repository: OnboardingRepository,
    private val nowMillis: () -> Long,
    private val savedState: SavedStateHandle = SavedStateHandle(),
    private val captureDirectory: File? = null,
    restoring: Boolean = false,
    private val deviceContextProvider: DeviceContextProvider? = null,
    private val configRepository: ConfigRepository? = null,
    private val wallClockMillis: () -> Long = System::currentTimeMillis,
) : ViewModel() {
    private val launchedHostedAttempts = mutableSetOf<String>()
    val isAssisted: Boolean = request?.assist != null

    /** Kept here, not in the activity: a theme or font change recreates the activity, not the session. */
    val assistSessionGeneration: Long = OnboardingAssistSession.currentGeneration()
    private val assistMobileLocked: String? = request?.assist?.mobile
    private val assistedDrafts = HashMap<String, String>()
    private val legacyPrefill = ((request?.mode as? OnboardingMode.Resume)?.identifier
        ?: request?.prefillIdentifier)?.let(Validators::normalizeIdentifier)
    var mobile = (assistMobileLocked ?: request?.prefillMobile ?: legacyPrefill)?.takeIf(Validators::isMobile).orEmpty()
        private set
    var pan = (request?.prefillPan ?: legacyPrefill)?.takeIf(Validators::isPan).orEmpty()
        private set
    var email = request?.assist?.prefill?.email.orEmpty()
        private set
    private val mutableState = MutableStateFlow(
        OnboardingUiState(
            locale = request?.locale ?: savedState.get<String>(LOCALE)?.let(OnboardingLocale::valueOf)
                ?: OnboardingLocale.EN,
            isAssisted = isAssisted || savedState.get<Boolean>(ASSISTED) == true,
        ),
    )
    val state = mutableState.asStateFlow()
    private var operation: Job? = null
    private var postalJob: Job? = null
    private var activePostalPincode: String? = null
    private val documentBytes = HashMap<String, ByteArray>()

    init {
        configRepository?.let { repo ->
            viewModelScope.launch {
                repo.state.collect { cfgState ->
                    val current = state.value
                    if (current.result == null) {
                        val updatedStep = current.step?.copy(config = cfgState.config)
                        mutableState.value = current.copy(
                            step = updatedStep,
                            sdkUpdateRequired = cfgState.updateRequired,
                        )
                    }
                }
            }
        }
        val checkpoint = savedState.get<String>(CHECKPOINT)
        val wasAssisted = savedState.get<Boolean>(ASSISTED) == true
        if (request != null) {
            savedState[ASSISTED] = isAssisted
        }
        when {
            restoring && wasAssisted -> finish(OnboardingResult.Failed("SESSION_EXPIRED"))
            request != null && !request.hasSecureBaseUrl() -> finish(OnboardingResult.Failed("INSECURE_BASE_URL"))
            request != null -> perform(R.string.rd_wait_preparing) { repository.start(request) }
            restoring && checkpoint != null -> {
                repository.setLocale(state.value.locale)
                perform(R.string.rd_wait_preparing) { repository.restore(checkpoint) }
            }
            else -> finish(OnboardingResult.Failed(if (restoring) "SESSION_EXPIRED" else "INVALID_REQUEST"))
        }
    }

    fun selectLocale(locale: OnboardingLocale) {
        savedState[LOCALE] = locale.name
        repository.setLocale(locale)
        mutableState.value = state.value.copy(locale = locale)
    }

    fun dismissOutcome() {
        mutableState.value = state.value.copy(outcome = null, error = null, errorRequestId = null)
    }

    fun continueStep(step: OnboardingStep, input: StepInput = StepInput.None, next: OnboardingStep? = null) {
        val current = state.value.step ?: return
        if (step != current.currentStep) return
        val allowed = current.allowedNextSteps
        val target = next ?: if (step == OnboardingStep.GET_STARTED) {
            OnboardingStep.MOBILE_PAN.takeIf { it in allowed }
        } else {
            allowed.singleOrNull()
        }
        if (target == null && step !in setOf(OnboardingStep.APPLICATION_RECEIVED, OnboardingStep.REKYC_RECEIVED)) return
        if (target != null && target !in allowed) return

        val busyLabel = when (step) {
            OnboardingStep.MOBILE_PAN, OnboardingStep.REKYC_REQUIREMENTS -> R.string.rd_wait_starting
            OnboardingStep.MOBILE_OTP, OnboardingStep.EMAIL_OTP, OnboardingStep.AADHAAR_OTP -> R.string.rd_wait_verifying
            OnboardingStep.EMAIL -> R.string.rd_wait_sending_code
            OnboardingStep.ESIGN, OnboardingStep.REKYC_SUBMIT -> R.string.rd_wait_submitting
            else -> R.string.rd_wait_continuing
        }
        perform(busyLabel) {
            repository.saveStep(step, input, target).also { update ->
                if (update is StepUpdate.Active) rememberSavedInput(input)
            }
        }
    }

    fun startCheck(step: OnboardingStep, input: StepInput) {
        val valid = when (step) {
            OnboardingStep.PAN_CHECK -> input is StepInput.PanRequest
            OnboardingStep.AADHAAR_OTP -> input is StepInput.AadhaarStart && state.value.step?.otp == null
            OnboardingStep.AADHAAR_WALLET, OnboardingStep.ESIGN -> input is StepInput.Consent
            else -> false
        }
        val busyLabel = when (step) {
            OnboardingStep.PAN_CHECK -> R.string.rd_wait_checking_pan
            OnboardingStep.AADHAAR_OTP -> R.string.rd_wait_sending_code
            else -> R.string.rd_wait_starting
        }
        if (valid) onCurrent(step, busyLabel) { repository.saveStep(step, input, null) }
    }

    fun back() {
        val current = state.value.step
        when {
            state.value.busy -> Unit
            current?.currentStep == OnboardingStep.UNDER_REVIEW ->
                current.applicationRef?.let { finish(OnboardingResult.Pending(it)) } ?: finish(OnboardingResult.Cancelled)
            current?.currentStep in setOf(OnboardingStep.APPLICATION_RECEIVED, OnboardingStep.REKYC_RECEIVED) -> {
                current?.let { continueStep(it.currentStep) }
            }
            current?.currentStep == OnboardingStep.ESIGN && current.hosted?.status == CheckStatus.PENDING ->
                abandonHosted(current.currentStep)
            current?.canGoBack == true -> perform { repository.goBack(current.currentStep) }
            else -> finish(OnboardingResult.Cancelled)
        }
    }

    fun edit(step: OnboardingStep, target: OnboardingStep, field: String? = null) {
        val current = state.value.step ?: return
        if (current.currentStep == step && target in current.editableSteps) {
            perform {
                when (val update = repository.edit(step, target)) {
                    is StepUpdate.Active -> update.copy(state = update.state.copy(focusedField = field))
                    else -> update
                }
            }
        }
    }

    fun resend(step: OnboardingStep) {
        if (state.value.step?.otp != null) onCurrent(step, R.string.rd_wait_sending_code) { repository.resendOtp(step) }
    }

    fun changeOtpMobile() = onCurrent(OnboardingStep.MOBILE_OTP) {
        repository.goBack(OnboardingStep.MOBILE_OTP)
    }

    suspend fun pollOtpDelivery(challenge: OtpChallenge) {
        val timeLeft = challenge.deliveryPollUntilMillis - nowMillis()
        if (challenge.challengeId == null || timeLeft <= 0) return
        withTimeoutOrNull(timeLeft) {
            while (isPollingOtpDelivery(challenge)) {
                val delivery = repository.otpDelivery(challenge) ?: return@withTimeoutOrNull
                currentCoroutineContext().ensureActive()
                if (!isPollingOtpDelivery(challenge)) return@withTimeoutOrNull
                mutableState.value = state.value.copy(smsDelivery = delivery)
                if (delivery.status != SmsDeliveryStatus.QUEUED) return@withTimeoutOrNull
                delay(2_000)
            }
        }
    }

    private fun isPollingOtpDelivery(challenge: OtpChallenge): Boolean {
        val current = state.value
        return !current.busy && current.step?.currentStep == OnboardingStep.MOBILE_OTP &&
            current.step.otp == challenge &&
            (current.smsDelivery == null || current.smsDelivery.status == SmsDeliveryStatus.QUEUED)
    }

    fun lookup(step: OnboardingStep, kind: LookupKind, query: String) {
        val label = if (kind == LookupKind.IFSC) R.string.rd_wait_looking_up_ifsc else R.string.rd_lookup_pincode_running
        onCurrent(step, label) { repository.lookup(step, kind, query) }
    }

    fun lookupPostal(pincode: String) {
        val current = state.value
        if (current.busy || current.result != null) return
        if (current.step?.currentStep != OnboardingStep.ADDRESS || !Validators.isPincode(pincode)) return
        postalJob?.cancel()
        activePostalPincode = pincode
        mutableState.value = current.copy(
            postalLookupBusy = true,
            postalLookupFailed = false,
            error = null,
            errorRequestId = null,
            outcome = null,
        )
        postalJob = viewModelScope.launch {
            try {
                val update = repository.lookup(OnboardingStep.ADDRESS, LookupKind.POSTAL, pincode)
                if (activePostalPincode != pincode || state.value.step?.currentStep != OnboardingStep.ADDRESS) return@launch
                when (update) {
                    is StepUpdate.Active -> {
                        savedState[CHECKPOINT] = repository.checkpoint()
                        mutableState.value = state.value.copy(
                            step = update.state,
                            postalLookupBusy = false,
                            postalLookupFailed = false,
                            error = update.notice,
                            errorRequestId = update.noticeRequestId,
                            outcome = update.notice?.let { errorOutcome(it, update.noticeMessage, update.noticeRequestId, update.state) },
                        )
                    }
                    is StepUpdate.Invalid -> {
                        mutableState.value = state.value.copy(
                            postalLookupBusy = false,
                            postalLookupFailed = update.error != StepError.MOCK_LOCATION_BLOCKED,
                            error = update.error,
                            errorRequestId = update.requestId,
                            outcome = if (update.error == StepError.MOCK_LOCATION_BLOCKED) null
                            else errorOutcome(update.error, update.message, update.requestId, state.value.step),
                            mockLocationBlocked = state.value.mockLocationBlocked || update.error == StepError.MOCK_LOCATION_BLOCKED,
                        )
                    }
                    is StepUpdate.Finished -> finish(update.result)
                }
            } catch (error: CancellationException) {
                throw error
            } catch (_: Exception) {
                if (activePostalPincode != pincode || state.value.step?.currentStep != OnboardingStep.ADDRESS) return@launch
                mutableState.value = state.value.copy(
                    postalLookupBusy = false,
                    postalLookupFailed = true,
                    error = StepError.REQUEST_FAILED,
                    errorRequestId = null,
                    outcome = errorOutcome(StepError.REQUEST_FAILED, null, null, state.value.step),
                )
            }
        }
    }

    fun cancelPostalLookup() {
        postalJob?.cancel()
        postalJob = null
        activePostalPincode = null
        if (state.value.postalLookupBusy || state.value.postalLookupFailed) {
            mutableState.value = state.value.copy(postalLookupBusy = false, postalLookupFailed = false)
        }
    }

    fun poll(step: OnboardingStep) = onCurrent(step, R.string.rd_wait_checking_status) { repository.poll(step) }

    fun abandonHosted(step: OnboardingStep) = onCurrent(step) { repository.abandonHosted(step) }

    internal fun consumeHostedAutoLaunch(attemptKey: String): Boolean =
        launchedHostedAttempts.add(attemptKey)

    fun captureFile(): File? = runCatching {
        captureDirectory?.let { directory ->
            check(directory.isDirectory || directory.mkdirs())
            File.createTempFile("capture-", ".jpg", directory)
        }
    }.getOrNull()

    private var selectedBusinessProofSubtype: String?
        get() = savedState.get<String>(KEY_BUSINESS_PROOF_SUBTYPE)
        set(value) { savedState[KEY_BUSINESS_PROOF_SUBTYPE] = value }

    fun selectedDocumentSubtype(type: DocumentKind): String? {
        if (type != DocumentKind.BUSINESS_PROOF) return null
        val subtypes = state.value.step?.config?.businessProofSubtypes().orEmpty()
        return selectedBusinessProofSubtype?.takeIf { code -> subtypes.any { it.code == code } }
            ?: subtypes.firstOrNull()?.code
    }

    fun selectDocumentSubtype(type: DocumentKind, subtype: String) {
        if (type == DocumentKind.BUSINESS_PROOF) {
            selectedBusinessProofSubtype = subtype
        }
    }

    fun upload(
        step: OnboardingStep,
        type: DocumentKind,
        file: File,
        onUploaded: () -> Unit,
    ) = upload(step, type, file, null, onUploaded)

    fun upload(
        step: OnboardingStep,
        type: DocumentKind,
        file: File,
        subtype: String? = null,
        onUploaded: () -> Unit,
    ) {
        if (file.parentFile != captureDirectory || type !in state.value.step?.requiredDocuments.orEmpty()) return
        val resolvedSubtype = subtype ?: selectedDocumentSubtype(type)
        onCurrent(step, R.string.rd_uploading) {
            val bytes = withContext(Dispatchers.IO) {
                if (file.length() in 1L..DOCUMENT_MAX_BYTES.toLong()) file.readBytes() else null
            } ?: return@onCurrent StepUpdate.Invalid(StepError.UPLOAD_FAILED)
            try {
                repository.upload(step, type, bytes, resolvedSubtype).also { update ->
                    if (update is StepUpdate.Active) {
                        val documentId = update.state.details.documents[type]
                        if (documentId != null) {
                            documentBytes[documentId] = bytes.copyOf()
                            file.delete()
                            onUploaded()
                        }
                    }
                }
            } finally {
                bytes.fill(0)
            }
        }
    }

    suspend fun documentBytes(documentId: String): ByteArray? {
        documentBytes[documentId]?.let { return it }
        val fetched = withContext(Dispatchers.IO) { runCatching { repository.downloadDocument(documentId) }.getOrNull() }
        if (fetched != null) documentBytes[documentId] = fetched
        return fetched
    }

    suspend fun agreementBytes(documentId: String): ByteArray? {
        val cacheKey = "agreement:$documentId"
        documentBytes[cacheKey]?.let { return it }
        val fetched = withContext(Dispatchers.IO) { runCatching { repository.downloadAgreement(documentId) }.getOrNull() }
        if (fetched != null) documentBytes[cacheKey] = fetched
        return fetched
    }

    fun reportError(error: StepError) {
        if (!state.value.busy) {
            mutableState.value = state.value.copy(
                error = error,
                outcome = errorOutcome(error, null, null, state.value.step),
            )
        }
    }

    fun draft(step: OnboardingStep, field: DraftField, initial: String): String {
        val key = draftKey(step, field)
        return if (isAssisted) assistedDrafts[key] ?: initial else savedState.get<String>(key) ?: initial
    }

    fun saveDraft(step: OnboardingStep, field: DraftField, value: String) {
        if (state.value.step?.currentStep != step) return
        val key = draftKey(step, field)
        if (isAssisted) assistedDrafts[key] = value else savedState[key] = value
    }

    fun remainingSeconds(challenge: OtpChallenge): Int =
        ((challenge.resendAtMillis - nowMillis()).coerceAtLeast(0) + 999).div(1000).toInt()

    fun locationDenied() = finish(OnboardingResult.LocationDenied)

    fun checkMockLocation() {
        val provider = deviceContextProvider ?: return
        if (state.value.result != null) return
        viewModelScope.launch {
            val snap = runCatching { provider.snapshot(forceFreshLocation = false) }.getOrNull() ?: return@launch
            if (snap.isMockLocation && repository.shouldBlockMockLocation() && state.value.result == null) {
                mutableState.value = state.value.copy(mockLocationBlocked = true)
            }
        }
    }

    fun recheckMockLocation() {
        val provider = deviceContextProvider ?: run {
            mutableState.value = state.value.copy(mockLocationBlocked = false, error = null)
            return
        }
        if (state.value.busy || state.value.result != null) return
        mutableState.value = state.value.copy(busy = true)
        viewModelScope.launch {
            val snap = runCatching { provider.snapshot(forceFreshLocation = true) }.getOrNull()
            val stillBlocked = snap?.isMockLocation == true && repository.shouldBlockMockLocation()
            mutableState.value = state.value.copy(
                busy = false,
                mockLocationBlocked = stillBlocked,
                error = if (stillBlocked) state.value.error else null,
            )
        }
    }

    fun exitMockLocationBlocked() = finish(OnboardingResult.Cancelled)

    fun exitUpdateRequired() = finish(OnboardingResult.Failed("SDK_UPDATE_REQUIRED"))

    fun refreshConfig() {
        if (state.value.result != null) return
        viewModelScope.launch {
            runCatching { repository.refreshConfig() }
        }
    }

    private fun draftKey(step: OnboardingStep, field: DraftField) = "form.${step.name}.${field.name}"

    private fun onCurrent(step: OnboardingStep, busyLabelRes: Int? = null, action: suspend () -> StepUpdate) {
        if (state.value.step?.currentStep == step) perform(busyLabelRes, action)
    }

    private fun rememberSavedInput(input: StepInput) {
        when (input) {
            is StepInput.Language -> selectLocale(input.locale)
            is StepInput.Identity -> {
                mobile = assistMobileLocked ?: input.mobile
                pan = input.pan
            }
            is StepInput.Email -> email = input.address
            else -> Unit
        }
    }

    private fun perform(busyLabelRes: Int? = null, action: suspend () -> StepUpdate) {
        val current = state.value
        if (current.busy || current.result != null) return
        cancelPostalLookup()
        mutableState.value = current.copy(
            busy = true,
            busyLabelRes = busyLabelRes,
            error = null,
            errorRequestId = null,
            outcome = null,
            fieldErrors = emptyMap(),
        )
        operation = viewModelScope.launch {
            try {
                when (val update = action()) {
                    is StepUpdate.Active -> {
                        val previousStep = state.value.step?.currentStep
                        if (previousStep != null && previousStep != update.state.currentStep) {
                            DraftField.entries.forEach {
                                val key = draftKey(previousStep, it)
                                assistedDrafts.remove(key)
                                savedState.remove<String>(key)
                            }
                        }
                        if (isAssisted && update.state.currentStep in ASSISTED_TERMINAL_CLEAR_STEPS) {
                            wipeAssistedArtifacts()
                        }
                        savedState[CHECKPOINT] = repository.checkpoint()
                        savedState[LOCALE] = state.value.locale.name
                        val outcome = when {
                            update.outcome != null -> OutcomeDialogState(
                                severity = update.outcome.severity,
                                error = update.outcome.fallbackError,
                                message = update.outcome.message,
                                supportRef = currentSupportRef(update.state),
                                requestId = update.outcome.requestId,
                                occurredAtMillis = wallClockMillis(),
                            )
                            update.notice != null -> errorOutcome(
                                update.notice, update.noticeMessage, update.noticeRequestId, update.state,
                            )
                            else -> null
                        }
                        mutableState.value = state.value.copy(
                            step = update.state,
                            busy = false,
                            busyLabelRes = null,
                            error = update.notice,
                            errorRequestId = update.noticeRequestId,
                            outcome = outcome,
                            fieldErrors = emptyMap(),
                            smsDelivery = update.smsDelivery ?: state.value.smsDelivery.takeIf {
                                update.state.otp != null && update.state.otp == state.value.step?.otp
                            },
                        )
                        checkMockLocation()
                    }
                    is StepUpdate.Finished -> finish(update.result)
                    is StepUpdate.Invalid -> {
                        val suppressDialog = update.smsDelivery != null ||
                            (update.error == StepError.INVALID_INPUT && update.fieldErrors.isNotEmpty())
                        mutableState.value = state.value.copy(
                            busy = false,
                            busyLabelRes = null,
                            error = update.error.takeIf { update.smsDelivery == null },
                            errorRequestId = update.requestId,
                            outcome = if (suppressDialog) null
                            else errorOutcome(update.error, update.message, update.requestId, state.value.step),
                            fieldErrors = update.fieldErrors,
                            smsDelivery = update.smsDelivery ?: state.value.smsDelivery.takeIf {
                                state.value.step?.currentStep == OnboardingStep.MOBILE_OTP
                            },
                            mockLocationBlocked = state.value.mockLocationBlocked || update.error == StepError.MOCK_LOCATION_BLOCKED,
                        )
                    }
                }
            } catch (error: CancellationException) {
                throw error
            } catch (_: Exception) {
                if (state.value.step == null) {
                    finish(OnboardingResult.Failed(if (current.step == null && savedState.contains(CHECKPOINT)) {
                        "SESSION_EXPIRED"
                    } else "START_FAILED"))
                } else {
                    mutableState.value = state.value.copy(
                        busy = false,
                        busyLabelRes = null,
                        error = StepError.REQUEST_FAILED,
                        errorRequestId = null,
                        outcome = errorOutcome(StepError.REQUEST_FAILED, null, null, state.value.step),
                    )
                }
            }
        }
    }

    private fun currentSupportRef(step: StepState?): String? = step?.reviewId ?: step?.applicationRef

    private fun errorOutcome(
        error: StepError,
        message: String?,
        requestId: String?,
        step: StepState?,
    ) = OutcomeDialogState(
        severity = OutcomeSeverity.ERROR,
        error = error,
        message = message,
        supportRef = currentSupportRef(step),
        requestId = requestId,
        occurredAtMillis = wallClockMillis(),
    )

    fun terminateForHostSessionEnd() = finish(OnboardingResult.Failed("SESSION_EXPIRED"))

    private fun wipeAssistedArtifacts() {
        captureDirectory?.deleteRecursively()
        documentBytes.values.forEach { it.fill(0) }
        documentBytes.clear()
        assistedDrafts.clear()
        savedState.keys().filter { it.startsWith("form.") }.forEach { savedState.remove<String>(it) }
    }

    private fun finish(result: OnboardingResult) {
        if (state.value.result != null) return
        clearSession()
        savedState.keys().filter { it == CHECKPOINT || it == LOCALE || it == ASSISTED || it.startsWith("form.") }
            .forEach { savedState.remove<String>(it) }
        mutableState.value = OnboardingUiState(result = result)
    }

    override fun onCleared() = clearSession()

    internal fun clearSession() {
        operation?.cancel()
        postalJob?.cancel()
        activePostalPincode = null
        repository.close()
        wipeAssistedArtifacts()
        launchedHostedAttempts.clear()
        mobile = ""
        pan = ""
        email = ""
    }

    private companion object {
        const val CHECKPOINT = "onboarding.checkpoint"
        const val LOCALE = "onboarding.locale"
        const val ASSISTED = "onboarding.assisted"
        const val KEY_BUSINESS_PROOF_SUBTYPE = "onboarding.business_proof_subtype"
        val ASSISTED_TERMINAL_CLEAR_STEPS = setOf(
            OnboardingStep.APPLICATION_RECEIVED,
            OnboardingStep.REKYC_RECEIVED,
            OnboardingStep.UNDER_REVIEW,
        )
    }
}

// Only these editable fields can be written to SavedStateHandle.
internal enum class DraftField {
    EMAIL, NAME, DOB, GENDER, EDUCATION, MARITAL_STATUS, RELIGION, REFERRAL, EMPLOYEE,
    LINE1, LINE2, PINCODE, STATE, DISTRICT, TEHSIL, CITY, ENTRY_MODE, PEP, SELF_DECLARED, BUSINESS_NAME,
    CATEGORY, AREA_TYPE, ACCOUNT_TYPE, IFSC, HOLDER_NAME,
}
