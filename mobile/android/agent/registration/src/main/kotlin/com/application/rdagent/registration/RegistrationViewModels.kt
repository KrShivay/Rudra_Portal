package com.application.rdagent.registration

import com.application.rdagent.common.aeps.RdPidOptionsOutcome
import com.application.rdagent.common.api.generated.AppListRegistrationsResponseItemsItem
import com.application.rdagent.common.net.AgentCallException
import java.util.UUID
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

internal data class RegistrationListUiState(
    val loading: Boolean = true,
    val items: List<AppListRegistrationsResponseItemsItem> = emptyList(),
    val error: String? = null,
    val sessionExpired: Boolean = false,
    /** A server redirect to open once; the screen calls [RegistrationListViewModel.consumeRedirect]. */
    val pendingRedirect: RegistrationLink? = null,
)

/** The Registration screen's list: only the options the server returns. */
internal class RegistrationListViewModel(
    private val api: RegistrationApi,
    private val langProvider: () -> String,
) {
    private val mutable = MutableStateFlow(RegistrationListUiState())
    val state: StateFlow<RegistrationListUiState> = mutable.asStateFlow()

    suspend fun load() {
        mutable.update { it.copy(loading = it.items.isEmpty(), error = null) }
        try {
            val response = api.list()
            val redirect = RegistrationRedirects.claim(response.redirect?.target)
            mutable.update {
                it.copy(loading = false, items = response.items, error = null, pendingRedirect = redirect ?: it.pendingRedirect)
            }
        } catch (e: CancellationException) {
            throw e
        } catch (e: AgentCallException) {
            mutable.update {
                it.copy(loading = false, error = messageFor(e, langProvider()), sessionExpired = e.isSessionExpired)
            }
        }
    }

    fun consumeRedirect() = mutable.update { it.copy(pendingRedirect = null) }
}

internal data class RegistrationFlowUiState(
    val option: String,
    val loading: Boolean = true,
    val submitting: Boolean = false,
    val capturing: Boolean = false,
    val step: RegistrationStep? = null,
    val values: FormValues = emptyMap(),
    val fieldErrors: Map<String, String> = emptyMap(),
    val otp: String = "",
    /** Error banner text. */
    val error: String? = null,
    /** Neutral notice, for example "this step changed". */
    val notice: String? = null,
    val sessionExpired: Boolean = false,
    val pendingRedirect: RegistrationLink? = null,
)

/**
 * One registration option's step machine. The server owns the flow: every response is the next
 * step, and a reopen always fetches the current step again.
 *
 * Privacy: values, OTP and PID live only in memory. The PID is never put in state or kept for a
 * retry. Nothing here logs payloads.
 */
internal class RegistrationFlowViewModel(
    val option: String,
    private val api: RegistrationApi,
    private val langProvider: () -> String,
    private val capture: suspend (pidOptions: String) -> RdPidOptionsOutcome,
    private val newKey: () -> String = { UUID.randomUUID().toString() },
) {
    private val mutable = MutableStateFlow(RegistrationFlowUiState(option))
    val state: StateFlow<RegistrationFlowUiState> = mutable.asStateFlow()

    /** The last submit whose outcome is unknown. A retry of the same action reuses its key. */
    private var uncertain: PendingAction? = null

    private class PendingAction(val stepId: String, val payload: JsonObject, val key: String)

    private val lang: String get() = langProvider()

    suspend fun load() {
        if (mutable.value.submitting) return
        mutable.update { it.copy(loading = it.step == null, error = null) }
        try {
            applyStep(api.step(option), notice = null)
        } catch (e: CancellationException) {
            throw e
        } catch (e: AgentCallException) {
            mutable.update {
                it.copy(loading = false, error = messageFor(e, lang), sessionExpired = e.isSessionExpired)
            }
        }
    }

    fun updateValue(key: String, value: Any) {
        mutable.update { it.copy(values = it.values + (key to value), fieldErrors = it.fieldErrors - key, error = null) }
    }

    fun updateOtp(text: String) {
        mutable.update { it.copy(otp = text.filter(Char::isDigit).take(8), error = null) }
    }

    suspend fun submitForm() {
        val step = mutable.value.step as? RegistrationStep.Form ?: return
        val values = mutable.value.values
        val errors = RegistrationForm.validate(step.fields, values, step.hi, lang)
        if (errors.isNotEmpty()) {
            mutable.update { it.copy(fieldErrors = errors, error = RegistrationStrings.formHasErrors(lang)) }
            return
        }
        submit(step, RegistrationForm.payload(step.fields, values))
    }

    suspend fun verifyOtp() {
        val step = mutable.value.step as? RegistrationStep.Otp ?: return
        val code = mutable.value.otp
        if (code.length < 4) {
            mutable.update { it.copy(error = RegistrationStrings.otpInvalidInput(lang)) }
            return
        }
        submit(
            step,
            JsonObject(
                mapOf(
                    "action" to JsonPrimitive("verify"),
                    "challengeId" to JsonPrimitive(step.challengeId),
                    "otp" to JsonPrimitive(code),
                ),
            ),
        )
    }

    suspend fun resendOtp() {
        val step = mutable.value.step as? RegistrationStep.Otp ?: return
        submit(
            step,
            JsonObject(mapOf("action" to JsonPrimitive("resend"), "challengeId" to JsonPrimitive(step.challengeId))),
        )
    }

    /** Info step action: continue or retry, whichever the server offered. */
    suspend fun runInfoAction() {
        val step = mutable.value.step as? RegistrationStep.Info ?: return
        val action = step.action ?: return
        submit(step, JsonObject(mapOf("action" to JsonPrimitive(action.wire))))
    }

    suspend fun captureBiometric() {
        val step = mutable.value.step as? RegistrationStep.Biometric ?: return
        val current = mutable.value
        if (current.capturing || current.submitting) return
        mutable.update { it.copy(capturing = true, error = null, notice = null) }
        val outcome = try {
            capture(step.pidOptions)
        } catch (e: CancellationException) {
            mutable.update { it.copy(capturing = false) }
            throw e
        } catch (_: Exception) {
            RdPidOptionsOutcome.Failed("")
        }
        mutable.update { it.copy(capturing = false) }
        when (outcome) {
            is RdPidOptionsOutcome.Captured ->
                submit(
                    step,
                    JsonObject(mapOf("outcome" to JsonPrimitive("captured"), "pidData" to JsonPrimitive(outcome.pidData))),
                    retainForRetry = false,
                )
            RdPidOptionsOutcome.RdMissing ->
                submit(step, JsonObject(mapOf("outcome" to JsonPrimitive("rd_missing"))))
            is RdPidOptionsOutcome.Failed ->
                submit(step, JsonObject(mapOf("outcome" to JsonPrimitive("capture_failed"))))
            RdPidOptionsOutcome.Cancelled ->
                mutable.update { it.copy(error = RegistrationStrings.captureCancelled(lang)) }
        }
    }

    fun consumeRedirect() = mutable.update { it.copy(pendingRedirect = null) }

    private suspend fun submit(step: RegistrationStep, payload: JsonObject, retainForRetry: Boolean = true) {
        if (mutable.value.submitting) return
        val previous = uncertain
        val key = if (previous != null && previous.stepId == step.stepId && previous.payload == payload) {
            previous.key
        } else {
            newKey()
        }
        mutable.update { it.copy(submitting = true, error = null, notice = null, fieldErrors = emptyMap()) }
        try {
            val next = api.submit(option, step.stepId, payload, key)
            uncertain = null
            applyStep(next, notice = null)
        } catch (e: CancellationException) {
            if (retainForRetry) uncertain = PendingAction(step.stepId, payload, key)
            mutable.update { it.copy(submitting = false) }
            throw e
        } catch (e: AgentCallException) {
            handleSubmitFailure(step, payload, key, e, retainForRetry)
        }
    }

    private suspend fun handleSubmitFailure(
        step: RegistrationStep,
        payload: JsonObject,
        key: String,
        e: AgentCallException,
        retainForRetry: Boolean,
    ) {
        val status = e.status
        when {
            e.isSessionExpired -> {
                uncertain = null
                mutable.update { it.copy(submitting = false, sessionExpired = true) }
            }
            e.code == "REGISTRATION_STEP_STALE" -> {
                uncertain = null
                mutable.update { it.copy(submitting = false) }
                try {
                    applyStep(api.step(option), notice = RegistrationStrings.stepChanged(lang))
                } catch (inner: CancellationException) {
                    throw inner
                } catch (inner: AgentCallException) {
                    mutable.update { it.copy(error = messageFor(inner, lang), sessionExpired = inner.isSessionExpired) }
                }
            }
            e.code == "REGISTRATION_FORM_INVALID" && step is RegistrationStep.Form -> {
                uncertain = null
                val (byField, general) = RegistrationForm.resolveServerErrors(e.fieldErrors, step.fields, step.hi, lang)
                mutable.update {
                    it.copy(
                        submitting = false,
                        fieldErrors = byField,
                        error = general ?: RegistrationStrings.formHasErrors(lang),
                    )
                }
            }
            // A 4xx answer is definitive: nothing was applied, so the next action gets a new key.
            status != null && status in 400..499 && status != 429 -> {
                uncertain = null
                mutable.update { it.copy(submitting = false, error = messageFor(e, lang)) }
            }
            else -> {
                // Network, 5xx, 429 or unreadable answer: the outcome is unknown.
                uncertain = if (retainForRetry) PendingAction(step.stepId, payload, key) else null
                mutable.update { it.copy(submitting = false, error = RegistrationStrings.uncertain(lang)) }
                if (!retainForRetry) resyncAfterUncertain(step)
            }
        }
    }

    /** A captured PID is not kept for a retry, so ask the server where the flow is instead. */
    private suspend fun resyncAfterUncertain(step: RegistrationStep) {
        try {
            val current = api.step(option)
            if (current.stepId != step.stepId || current::class != step::class) applyStep(current, notice = null)
        } catch (e: CancellationException) {
            throw e
        } catch (_: AgentCallException) {
            // Keep the uncertain message; the user can capture again.
        }
    }

    private fun applyStep(next: RegistrationStep, notice: String?) {
        val redirect = RegistrationRedirects.claim(next.redirect?.target)?.takeIf { it.option != option }
        mutable.update { old ->
            val same = old.step?.stepId == next.stepId && old.step?.let { it::class } == next::class
            old.copy(
                loading = false,
                submitting = false,
                step = next,
                values = when {
                    next !is RegistrationStep.Form -> emptyMap()
                    same -> old.values
                    else -> RegistrationForm.initialValues(next.fields)
                },
                fieldErrors = if (same) old.fieldErrors else emptyMap(),
                otp = if (same) old.otp else "",
                error = null,
                notice = notice,
                pendingRedirect = redirect ?: old.pendingRedirect,
            )
        }
    }
}

/** Server text for a failed call: a known registration code first, else the BFF's localized detail. */
internal fun messageFor(e: AgentCallException, lang: String): String =
    RegistrationStrings.codeText(e.code, lang) ?: e.message.ifBlank { RegistrationStrings.tryAgain(lang) }
