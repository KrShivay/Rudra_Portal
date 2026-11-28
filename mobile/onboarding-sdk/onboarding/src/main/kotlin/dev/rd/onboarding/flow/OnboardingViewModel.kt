package dev.rd.onboarding.flow

import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dev.rd.onboarding.OnboardingLocale
import dev.rd.onboarding.OnboardingRequest
import dev.rd.onboarding.OnboardingResult
import dev.rd.onboarding.hasSecureBaseUrl
import dev.rd.onboarding.secureHttpsUri
import java.io.File
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

internal data class OnboardingUiState(
    val step: StepState? = null,
    val locale: OnboardingLocale = OnboardingLocale.EN,
    val busy: Boolean = false,
    val error: StepError? = null,
    val errorRequestId: String? = null,
    val result: OnboardingResult? = null,
)

internal class OnboardingViewModel(
    request: OnboardingRequest?,
    private val repository: OnboardingRepository,
    private val nowMillis: () -> Long,
    private val savedState: SavedStateHandle = SavedStateHandle(),
    private val captureDirectory: File? = null,
    restoring: Boolean = false,
) : ViewModel() {
    var mobile = request?.prefillMobile?.takeIf(Validators::isMobile).orEmpty()
        private set
    var pan = request?.prefillPan?.takeIf(Validators::isPan).orEmpty()
        private set
    var email = ""
        private set
    private val mutableState = MutableStateFlow(
        OnboardingUiState(locale = request?.locale ?: savedState.get<String>(LOCALE)?.let(OnboardingLocale::valueOf)
            ?: OnboardingLocale.EN),
    )
    val state = mutableState.asStateFlow()
    private var operation: Job? = null
    private val documentBytes = HashMap<String, ByteArray>()

    init {
        val checkpoint = savedState.get<String>(CHECKPOINT)
        when {
            request != null && !request.hasSecureBaseUrl() -> finish(OnboardingResult.Failed("INSECURE_BASE_URL"))
            request != null -> perform { repository.start(request) }
            restoring && checkpoint != null -> perform { repository.restore(checkpoint) }
            else -> finish(OnboardingResult.Failed(if (restoring) "SESSION_EXPIRED" else "INVALID_REQUEST"))
        }
    }

    fun continueStep(step: OnboardingStep, input: StepInput = StepInput.None, next: OnboardingStep? = null) {
        val current = state.value.step ?: return
        if (step != current.currentStep) return
        val allowed = current.allowedNextSteps
        val target = next ?: allowed.singleOrNull()
        if (target == null && step !in setOf(OnboardingStep.APPLICATION_RECEIVED, OnboardingStep.REKYC_RECEIVED)) return
        if (target != null && target !in allowed) return

        perform {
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
        if (valid) onCurrent(step) { repository.saveStep(step, input, null) }
    }

    fun back() {
        val current = state.value.step
        when {
            state.value.busy -> Unit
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
        if (state.value.step?.otp != null) onCurrent(step) { repository.resendOtp(step) }
    }

    fun lookup(step: OnboardingStep, kind: LookupKind, query: String) =
        onCurrent(step) { repository.lookup(step, kind, query) }

    fun poll(step: OnboardingStep) = onCurrent(step) { repository.poll(step) }

    fun abandonHosted(step: OnboardingStep) = onCurrent(step) { repository.abandonHosted(step) }

    fun captureFile(): File? = runCatching {
        captureDirectory?.let { directory ->
            check(directory.isDirectory || directory.mkdirs())
            File.createTempFile("capture-", ".jpg", directory)
        }
    }.getOrNull()

    fun upload(step: OnboardingStep, type: DocumentKind, file: File, onUploaded: () -> Unit) {
        if (file.parentFile != captureDirectory || type !in state.value.step?.requiredDocuments.orEmpty()) return
        onCurrent(step) {
            val bytes = withContext(Dispatchers.IO) {
                if (file.length() in 1L..DOCUMENT_MAX_BYTES.toLong()) file.readBytes() else null
            } ?: return@onCurrent StepUpdate.Invalid(StepError.UPLOAD_FAILED)
            try {
                repository.upload(step, type, bytes).also { update ->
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

    fun reportError(error: StepError) {
        if (!state.value.busy) mutableState.value = state.value.copy(error = error)
    }

    fun draft(step: OnboardingStep, field: DraftField, initial: String): String =
        savedState.get<String>(draftKey(step, field)) ?: initial

    fun saveDraft(step: OnboardingStep, field: DraftField, value: String) {
        if (state.value.step?.currentStep == step) savedState[draftKey(step, field)] = value
    }

    fun remainingSeconds(challenge: OtpChallenge): Int =
        ((challenge.resendAtMillis - nowMillis()).coerceAtLeast(0) + 999).div(1000).toInt()

    fun locationDenied() = finish(OnboardingResult.LocationDenied)

    private fun draftKey(step: OnboardingStep, field: DraftField) = "form.${step.name}.${field.name}"

    private fun onCurrent(step: OnboardingStep, action: suspend () -> StepUpdate) {
        if (state.value.step?.currentStep == step) perform(action)
    }

    private fun rememberSavedInput(input: StepInput) {
        when (input) {
            is StepInput.Language -> mutableState.value = state.value.copy(locale = input.locale)
            is StepInput.Identity -> {
                mobile = input.mobile
                pan = input.pan
            }
            is StepInput.Email -> email = input.address
            else -> Unit
        }
    }

    private fun perform(action: suspend () -> StepUpdate) {
        val current = state.value
        if (current.busy || current.result != null) return
        mutableState.value = current.copy(busy = true, error = null, errorRequestId = null)
        operation = viewModelScope.launch {
            try {
                when (val update = action()) {
                    is StepUpdate.Active -> {
                        val previousStep = state.value.step?.currentStep
                        if (previousStep != null && previousStep != update.state.currentStep) {
                            DraftField.entries.forEach { savedState.remove<String>(draftKey(previousStep, it)) }
                        }
                        savedState[CHECKPOINT] = repository.checkpoint()
                        savedState[LOCALE] = state.value.locale.name
                        mutableState.value = state.value.copy(
                            step = update.state,
                            busy = false,
                            error = update.notice,
                            errorRequestId = update.noticeRequestId,
                        )
                    }
                    is StepUpdate.Finished -> finish(update.result)
                    is StepUpdate.Invalid -> mutableState.value = state.value.copy(
                        busy = false,
                        error = update.error,
                        errorRequestId = update.requestId,
                    )
                }
            } catch (error: CancellationException) {
                throw error
            } catch (_: Exception) {
                if (state.value.step == null) {
                    finish(OnboardingResult.Failed(if (current.step == null && savedState.contains(CHECKPOINT)) {
                        "SESSION_EXPIRED"
                    } else "START_FAILED"))
                } else {
                    mutableState.value = state.value.copy(busy = false, error = StepError.REQUEST_FAILED, errorRequestId = null)
                }
            }
        }
    }

    private fun finish(result: OnboardingResult) {
        if (state.value.result != null) return
        clearSession()
        savedState.keys().filter { it == CHECKPOINT || it == LOCALE || it.startsWith("form.") }
            .forEach { savedState.remove<String>(it) }
        mutableState.value = OnboardingUiState(result = result)
    }

    override fun onCleared() = clearSession()

    private fun clearSession() {
        operation?.cancel()
        repository.close()
        captureDirectory?.deleteRecursively()
        documentBytes.values.forEach { it.fill(0) }
        documentBytes.clear()
        mobile = ""
        pan = ""
        email = ""
    }

    private companion object {
        const val CHECKPOINT = "onboarding.checkpoint"
        const val LOCALE = "onboarding.locale"
    }
}

// Only these editable fields can be written to SavedStateHandle.
internal enum class DraftField {
    EMAIL, NAME, DOB, GENDER, EDUCATION, MARITAL_STATUS, RELIGION, REFERRAL, EMPLOYEE,
    LINE1, LINE2, PINCODE, STATE, DISTRICT, TEHSIL, PEP, SELF_DECLARED, BUSINESS_NAME,
    CATEGORY, IFSC, HOLDER_NAME,
}

/** Hosted pages open only over https. When [origins] is not empty, the origin must also be listed. */
internal fun isAllowedHostedUrl(value: String, origins: Set<String> = emptySet()): Boolean {
    val uri = secureHttpsUri(value) ?: return false
    if (uri.port != -1 && uri.port !in 1..65535) return false
    if (origins.isEmpty()) return true
    val origin = "https://" + uri.host.lowercase() + if (uri.port == -1 || uri.port == 443) "" else ":${uri.port}"
    return origins.any { it.trimEnd('/').equals(origin, ignoreCase = true) }
}
