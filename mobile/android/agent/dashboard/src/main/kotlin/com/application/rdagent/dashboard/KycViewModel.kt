package com.application.rdagent.dashboard

import com.application.rdagent.common.AgentHost
import com.application.rdagent.common.aeps.RdCaptureOutcome
import com.application.rdagent.common.aeps.RdDeviceProfile
import com.application.rdagent.common.api.generated.AppGetAgentKycRecordResponse
import com.application.rdagent.common.api.generated.AppGetAgentKycResponse
import com.application.rdagent.common.api.generated.AppGetAgentKycResponseSession
import com.application.rdagent.common.api.generated.AppGetAgentKycResponseSessionStep
import com.application.rdagent.common.api.generated.AppGetAgentKycResponseStatus
import com.application.rdagent.common.api.generated.AppGetAgentKycResponseSupport
import com.application.rdagent.common.api.generated.AppResendAgentKycOtpRequest
import com.application.rdagent.common.api.generated.AppRoutes
import com.application.rdagent.common.api.generated.AppStartAgentKycOtpRequest
import com.application.rdagent.common.api.generated.AppSubmitAgentKycBiometricRequest
import com.application.rdagent.common.api.generated.AppSubmitAgentKycBiometricRequestDeviceInfo
import com.application.rdagent.common.api.generated.AppVerifyAgentKycOtpRequest
import com.application.rdagent.common.net.AgentCallException
import com.application.rdagent.common.net.AppJson
import com.application.rdagent.common.net.call
import java.time.Instant
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.JsonPrimitive

internal fun describeKycReason(
    code: String?,
    remark: String?,
    words: KycMessageSet,
): String {
    if (code.isNullOrBlank()) return remark?.trim()?.takeIf { it.isNotEmpty() } ?: words.reasonUnknownFallback
    return when (code) {
        "DOCUMENT_UNREADABLE" -> words.reasonDocumentUnreadable
        "KYC_DOCUMENT_MISMATCH" -> words.reasonDocumentMismatch
        "DOCUMENT_EXPIRED" -> words.reasonDocumentExpired
        "INFORMATION_MISMATCH" -> words.reasonInfoMismatch
        "OTHER" -> remark?.trim()?.takeIf { it.isNotEmpty() } ?: words.reasonOtherFallback
        else -> words.reasonUnknownFallback
    }
}

internal fun formatKycSupport(
    support: AppGetAgentKycResponseSupport?,
    words: KycMessageSet,
): String? {
    if (support == null) return null
    val parts = listOfNotNull(
        support.phone?.trim()?.takeIf { it.isNotEmpty() },
        support.email?.trim()?.takeIf { it.isNotEmpty() },
    )
    return if (parts.isEmpty()) null else "${words.supportPrefix} ${parts.joinToString(" · ")}"
}

internal fun isValidAadhaar(digits: String): Boolean = Regex("^[0-9]{12}$").matches(digits)

data class KycCapturedBiometric(
    val pidData: String,
    val dpId: String,
    val rdsId: String,
    val dc: String,
    val mi: String,
)

data class KycUiState(
    val loading: Boolean = false,
    val kyc: AppGetAgentKycResponse? = null,
    val record: AppGetAgentKycRecordResponse? = null,
    val loadError: UiError? = null,
    val session: AppGetAgentKycResponseSession? = null,
    val aadhaarInput: String = "",
    val consentAccepted: Boolean = false,
    val aadhaarError: String? = null,
    val consentError: String? = null,
    val otpInput: String = "",
    val otpError: String? = null,
    val formError: String? = null,
    val busy: Boolean = false,
    val retryWaitSeconds: Int = 0,
    val resendWaitSeconds: Int = 0,
    val capturing: Boolean = false,
    val captured: KycCapturedBiometric? = null,
) {
    val needsFlow: Boolean
        get() = kyc != null && kyc.status != AppGetAgentKycResponseStatus.VERIFIED

    val isRekyc: Boolean
        get() = kyc?.status == AppGetAgentKycResponseStatus.REKYC_DUE ||
            session?.mode?.name?.equals("REKYC", ignoreCase = true) == true
}

class KycViewModel(
    private val host: AgentHost,
    private val nowMillis: () -> Long = System::currentTimeMillis,
) {
    private val _state = MutableStateFlow(KycUiState())
    val state: StateFlow<KycUiState> = _state.asStateFlow()

    private val words get() = App13Strings.kycForLang(host.language.value)

    suspend fun load() {
        _state.update { it.copy(loading = true, loadError = null) }
        try {
            val status = host.call(AppRoutes.appGetAgentKyc(), AppGetAgentKycResponse.serializer())
            val record = if (status.status in setOf(
                    AppGetAgentKycResponseStatus.VERIFIED,
                    AppGetAgentKycResponseStatus.REJECTED,
                    AppGetAgentKycResponseStatus.REKYC_DUE,
                )
            ) {
                runCatching {
                    host.call(AppRoutes.appGetAgentKycRecord(), AppGetAgentKycRecordResponse.serializer())
                }.getOrNull()
            } else {
                null
            }
            val session = status.session
            _state.update {
                it.copy(
                    loading = false,
                    kyc = status,
                    record = record,
                    session = session,
                    loadError = null,
                    resendWaitSeconds = computeResendWait(session),
                )
            }
        } catch (t: Throwable) {
            if (t is CancellationException) {
                _state.update { it.copy(loading = false) }
                throw t
            }
            handlePossibleExpiry(host, t)
            _state.update { it.copy(loading = false, loadError = t.toUiError()) }
        }
    }

    fun updateAadhaar(value: String) {
        val digits = value.filter { it.isDigit() }.take(12)
        _state.update { it.copy(aadhaarInput = digits, aadhaarError = null, formError = null) }
    }

    fun toggleConsent(accepted: Boolean) {
        _state.update { it.copy(consentAccepted = accepted, consentError = null, formError = null) }
    }

    fun updateOtp(value: String) {
        val digits = value.filter { it.isDigit() }.take(6)
        _state.update { it.copy(otpInput = digits, otpError = null, formError = null) }
    }

    fun tickTimers() {
        _state.update { cur ->
            val nextRetry = (cur.retryWaitSeconds - 1).coerceAtLeast(0)
            val nextResend = (cur.resendWaitSeconds - 1).coerceAtLeast(0)
            if (nextRetry == cur.retryWaitSeconds && nextResend == cur.resendWaitSeconds) cur
            else cur.copy(retryWaitSeconds = nextRetry, resendWaitSeconds = nextResend)
        }
    }

    suspend fun startOtp() {
        val cur = _state.value
        if (cur.busy || cur.retryWaitSeconds > 0) return
        val aadhaarErr = if (!isValidAadhaar(cur.aadhaarInput)) words.aadhaarInvalid else null
        val consentErr = if (!cur.consentAccepted) words.consentRequired else null
        if (aadhaarErr != null || consentErr != null) {
            _state.update { it.copy(aadhaarError = aadhaarErr, consentError = consentErr, formError = null) }
            return
        }
        val aadhaar = cur.aadhaarInput
        // Clear Aadhaar number immediately for privacy (matches web KycFlow.tsx).
        _state.update {
            it.copy(
                aadhaarInput = "",
                aadhaarError = null,
                consentError = null,
                formError = null,
                busy = true,
            )
        }
        try {
            val req = AppStartAgentKycOtpRequest(
                aadhaar = aadhaar,
                consent = JsonPrimitive(true),
            )
            val session = host.call(
                AppRoutes.appStartAgentKycOtp(),
                AppGetAgentKycResponseSession.serializer(),
                jsonBody = AppJson.encodeToString(req),
            )
            _state.update {
                it.copy(
                    busy = false,
                    session = session,
                    otpInput = "",
                    otpError = null,
                    resendWaitSeconds = computeResendWait(session),
                )
            }
        } catch (t: Throwable) {
            if (t is CancellationException) {
                _state.update { it.copy(busy = false) }
                throw t
            }
            handlePossibleExpiry(host, t)
            val callError = t as? AgentCallException
            val code = callError?.code
            val limited = callError?.status == 429 ||
                code == "KYC_OTP_LIMIT" ||
                code == "OTP_LIMIT_REACHED" ||
                code == "RATE_LIMITED"
            val waitSeconds = if (limited) (callError?.retryAfterSeconds ?: 0) else 0
            val suffix = when {
                limited && waitSeconds > 0 -> words.aadhaarClearedWaitFormat.format(waitSeconds)
                limited -> words.aadhaarClearedWaitGeneric
                else -> words.aadhaarClearedRetry
            }
            _state.update {
                it.copy(
                    busy = false,
                    retryWaitSeconds = waitSeconds,
                    formError = "${t.toUiError().message} ${words.aadhaarClearedPrivacy} $suffix",
                )
            }
        }
    }

    suspend fun verifyOtp() {
        val cur = _state.value
        val session = cur.session ?: return
        if (cur.busy) return
        if (!Regex("^[0-9]{6}$").matches(cur.otpInput)) {
            _state.update { it.copy(otpError = words.otpInvalid) }
            return
        }
        _state.update { it.copy(busy = true, otpError = null, formError = null) }
        try {
            val req = AppVerifyAgentKycOtpRequest(
                sessionRef = session.sessionRef,
                otp = cur.otpInput,
            )
            val next = host.call(
                AppRoutes.appVerifyAgentKycOtp(),
                AppGetAgentKycResponseSession.serializer(),
                jsonBody = AppJson.encodeToString(req),
            )
            _state.update {
                it.copy(
                    busy = false,
                    session = next,
                    otpInput = "",
                    otpError = null,
                    resendWaitSeconds = computeResendWait(next),
                )
            }
        } catch (t: Throwable) {
            if (t is CancellationException) {
                _state.update { it.copy(busy = false) }
                throw t
            }
            handlePossibleExpiry(host, t)
            _state.update {
                it.copy(
                    busy = false,
                    otpInput = "",
                    otpError = t.toUiError().message,
                )
            }
        }
    }

    suspend fun resendOtp() {
        val cur = _state.value
        val session = cur.session ?: return
        if (cur.busy || cur.resendWaitSeconds > 0 || session.sendsLeft <= 0L) return
        _state.update { it.copy(busy = true, otpError = null, otpInput = "", formError = null) }
        try {
            val req = AppResendAgentKycOtpRequest(sessionRef = session.sessionRef)
            val next = host.call(
                AppRoutes.appResendAgentKycOtp(),
                AppGetAgentKycResponseSession.serializer(),
                jsonBody = AppJson.encodeToString(req),
            )
            _state.update {
                it.copy(
                    busy = false,
                    session = next,
                    resendWaitSeconds = computeResendWait(next),
                )
            }
        } catch (t: Throwable) {
            if (t is CancellationException) {
                _state.update { it.copy(busy = false) }
                throw t
            }
            handlePossibleExpiry(host, t)
            _state.update {
                it.copy(
                    busy = false,
                    otpError = t.toUiError().message,
                )
            }
        }
    }

    suspend fun captureFingerprint(profile: RdDeviceProfile = RdDeviceProfile.MANTRA_L1) {
        val cur = _state.value
        if (cur.capturing || cur.busy) return
        val provider = host.rdCaptureProvider
        if (provider == null) {
            _state.update { it.copy(formError = words.biometricUnavailable) }
            return
        }
        _state.update { it.copy(capturing = true, formError = null) }
        try {
            when (val outcome = provider.capture(profile)) {
                is RdCaptureOutcome.Success -> {
                    val info = outcome.result.deviceInfo
                    if (info.dpId.isBlank() || info.rdsId.isBlank() || info.dc.isBlank() || info.mi.isBlank()) {
                        _state.update { it.copy(capturing = false, captured = null, formError = words.deviceInfoMissing) }
                    } else {
                        _state.update {
                            it.copy(
                                capturing = false,
                                captured = KycCapturedBiometric(
                                    pidData = outcome.result.pidData,
                                    dpId = info.dpId,
                                    rdsId = info.rdsId,
                                    dc = info.dc,
                                    mi = info.mi,
                                ),
                                formError = null,
                            )
                        }
                    }
                }
                is RdCaptureOutcome.Cancelled -> {
                    _state.update { it.copy(capturing = false) }
                }
                is RdCaptureOutcome.Failed -> {
                    _state.update { it.copy(capturing = false, captured = null, formError = outcome.message) }
                }
            }
        } catch (t: Throwable) {
            if (t is CancellationException) throw t
            _state.update { it.copy(capturing = false, captured = null, formError = t.toUiError().message) }
        }
    }

    suspend fun submitBiometric() {
        val cur = _state.value
        val session = cur.session ?: return
        val captured = cur.captured ?: return
        if (cur.busy || session.step != AppGetAgentKycResponseSessionStep.BIOMETRIC) return
        _state.update { it.copy(busy = true, formError = null) }
        try {
            val req = AppSubmitAgentKycBiometricRequest(
                sessionRef = session.sessionRef,
                pidData = captured.pidData,
                deviceInfo = AppSubmitAgentKycBiometricRequestDeviceInfo(
                    dpId = captured.dpId,
                    rdsId = captured.rdsId,
                    mi = captured.mi,
                    dc = captured.dc,
                ),
            )
            host.call(
                AppRoutes.appSubmitAgentKycBiometric(),
                AppGetAgentKycResponse.serializer(),
                jsonBody = AppJson.encodeToString(req),
            )
            _state.update { it.copy(busy = false, captured = null, formError = null) }
            load()
        } catch (t: Throwable) {
            if (t is CancellationException) {
                _state.update { it.copy(busy = false) }
                throw t
            }
            handlePossibleExpiry(host, t)
            // PID block is single-use, so clear on error (matches web KycFlow.tsx).
            _state.update {
                it.copy(
                    busy = false,
                    captured = null,
                    formError = t.toUiError().message,
                )
            }
        }
    }

    private fun computeResendWait(session: AppGetAgentKycResponseSession?): Int {
        val raw = session?.resendAvailableAt ?: return 0
        val target = runCatching { Instant.parse(raw).toEpochMilli() }.getOrNull() ?: return 0
        val diff = ((target - nowMillis()) + 999L) / 1000L
        return diff.toInt().coerceAtLeast(0)
    }
}
