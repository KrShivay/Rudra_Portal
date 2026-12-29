package com.application.rdagent.aeps

import com.application.rdagent.common.AgentHost
import com.application.rdagent.common.aeps.RdCaptureResult
import com.application.rdagent.common.aeps.RdDeviceInfo
import com.application.rdagent.common.aeps.RdDeviceProfile
import dev.rd.kit.biometric.BiometricCaptureConfig
import dev.rd.kit.biometric.BiometricCaptureState
import dev.rd.kit.biometric.BiometricClient
import com.application.rdagent.common.api.generated.AppAuthenticateAepsAgentResponse
import com.application.rdagent.common.api.generated.AppCreateTransactionRequest
import com.application.rdagent.common.api.generated.AppCreateTransactionRequestService
import com.application.rdagent.common.api.generated.AppCreateTransactionResponse
import com.application.rdagent.common.api.generated.AppCreateTransactionResponseState
import com.application.rdagent.common.api.generated.AppGetAepsLimitsResponse
import com.application.rdagent.common.api.generated.AppGetTransactionResponse
import com.application.rdagent.common.api.generated.AppGetTransactionResponseState
import com.application.rdagent.common.api.generated.AppListAepsBanksResponse
import com.application.rdagent.common.api.generated.AppListAepsBanksResponseItemsItem
import com.application.rdagent.common.api.generated.AppListAepsBanksResponseRecentItem
import com.application.rdagent.common.api.generated.AppProveAepsIntentResponse
import com.application.rdagent.common.api.generated.AppRoutes
import com.application.rdagent.common.api.generated.AppStartAepsIntentRequest
import com.application.rdagent.common.api.generated.AppStartAepsIntentResponse
import com.application.rdagent.common.money.MoneyAction
import com.application.rdagent.common.money.MoneyOutcome
import com.application.rdagent.common.money.PendingMoneyRecord
import com.application.rdagent.common.money.TxnState
import com.application.rdagent.common.net.AgentCallException
import com.application.rdagent.common.net.AppJson
import com.application.rdagent.common.net.call
import com.application.rdagent.common.ui.ReceiptStatus
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

data class AepsOutcomeDialogState(
    val status: ReceiptStatus,
    val title: String,
    val message: String,
    val requestId: String? = null,
    val handoffAmountPaise: Long? = null,
    val transactionId: String? = null,
)

sealed interface AepsNavEvent {
    data object OpenProofs : AepsNavEvent
    data object OpenPending : AepsNavEvent
    data class OpenReceipt(val transactionId: String) : AepsNavEvent
    data class OpenUpiHandoff(val amountPaise: Long) : AepsNavEvent
    data object SessionExpired : AepsNavEvent
}

data class AepsUiState(
    // Init & daily 2FA
    val loadingInit: Boolean = false,
    val initError: String? = null,
    val dailyAuthenticated: Boolean = false,
    val dailyAuthValidUntil: String? = null,
    val authenticatingDaily: Boolean = false,
    val dailyAuthBiometricState: BiometricCaptureState = BiometricCaptureState.Idle,
    val dailyAuthError: String? = null,
    val banks: List<AppListAepsBanksResponseItemsItem> = emptyList(),
    val recentBanks: List<AppListAepsBanksResponseRecentItem> = emptyList(),
    val limits: AepsLimits? = null,

    // Form
    val kind: AepsKind = AepsKind.WITHDRAWAL,
    val selectedBankIin: String? = null,
    val selectedBankName: String? = null,
    val bankSearchQuery: String = "",
    val aadhaarInput: String = "",
    val aadhaarRevealed: Boolean = false,
    val mobileInput: String = "",
    val amountInput: String = "",
    val consentAccepted: Boolean = false,
    val selectedDeviceProfile: RdDeviceProfile = RdDeviceProfile.MANTRA_L1,

    // Field errors
    val bankError: String? = null,
    val aadhaarError: String? = null,
    val mobileError: String? = null,
    val amountError: String? = null,
    val consentError: String? = null,

    // Intent & Proofs
    val startingIntent: Boolean = false,
    val intent: AppStartAepsIntentResponse? = null,
    val validatedAmountPaise: Long = 0L,
    val otpSent: Boolean = false,
    val otpInput: String = "",
    val otpError: String? = null,
    val sendingOtp: Boolean = false,
    val verifyingOtp: Boolean = false,
    val otpVerified: Boolean = false,
    val ekycSubmitting: Boolean = false,
    val ekycCompleted: Boolean = false,
    val ekycBiometricState: BiometricCaptureState = BiometricCaptureState.Idle,
    val ekycError: String? = null,
    val capturingAgent: Boolean = false,
    val agentCapture: RdCaptureResult? = null,
    val agentBiometricState: BiometricCaptureState = BiometricCaptureState.Idle,
    val agentCaptureError: String? = null,
    val capturingCustomer: Boolean = false,
    val customerCapture: RdCaptureResult? = null,
    val customerBiometricState: BiometricCaptureState = BiometricCaptureState.Idle,
    val customerCaptureError: String? = null,

    // Submit / Pending / Outcome
    val submitting: Boolean = false,
    val pendingTransactionId: String? = null,
    val pendingMessage: String? = null,
    val pendingRequestId: String? = null,
    val pendingRecord: PendingMoneyRecord? = null,
    val checkingPending: Boolean = false,
    val outcomeDialog: AepsOutcomeDialogState? = null,
) {
    val canSubmit: Boolean
        get() {
            if (!dailyAuthenticated || customerCapture == null || submitting) return false
            if (!kind.isMoney) return true
            val curIntent = intent ?: return false
            if (curIntent.customerOtpRequired && !otpVerified) return false
            if (curIntent.ekycRequired && !ekycCompleted) return false
            if (curIntent.perTxn2faRequired && agentCapture == null) return false
            return true
        }
}

class AepsViewModel(
    private val host: AgentHost,
    private val biometricClient: BiometricClient? = host.biometricClient,
    private val langProvider: () -> String = { "en" },
    private val pendingRecordsProvider: () -> List<PendingMoneyRecord> = { emptyList() },
) {
    private val _state = MutableStateFlow(AepsUiState())
    val state: StateFlow<AepsUiState> = _state.asStateFlow()

    private val _lastNavEvent = MutableStateFlow<AepsNavEvent?>(null)
    val lastNavEvent: StateFlow<AepsNavEvent?> = _lastNavEvent.asStateFlow()

    fun consumeNavEvent() {
        _lastNavEvent.value = null
    }

    fun dismissOutcomeDialog() {
        _state.update { it.copy(outcomeDialog = null) }
    }

    suspend fun loadInit() {
        _state.update { it.copy(loadingInit = true, initError = null) }
        try {
            val authRaw = host.call(
                route = AppRoutes.appGetAepsAuthentication(),
                responseSerializer = JsonElement.serializer(),
            )
            val authObj = runCatching { authRaw.jsonObject }.getOrNull()
            val authenticated = authObj?.get("authenticated")?.jsonPrimitive?.booleanOrNull ?: false
            val validUntil = authObj?.get("validUntil")?.let { el ->
                runCatching { el.jsonPrimitive.content }.getOrNull()
            }

            val banksRes = host.call(
                route = AppRoutes.appListAepsBanks(),
                responseSerializer = AppListAepsBanksResponse.serializer(),
            )
            val limitsRes = host.call(
                route = AppRoutes.appGetAepsLimits(),
                responseSerializer = AppGetAepsLimitsResponse.serializer(),
            )

            _state.update {
                it.copy(
                    loadingInit = false,
                    initError = null,
                    dailyAuthenticated = authenticated,
                    dailyAuthValidUntil = validUntil,
                    banks = banksRes.items,
                    recentBanks = banksRes.recent,
                    limits = limitsRes.toAepsLimits(),
                )
            }
        } catch (cancelled: kotlinx.coroutines.CancellationException) {
            _state.update { it.copy(loadingInit = false) }
            throw cancelled
        } catch (error: AgentCallException) {
            if (handleSessionExpiry(error)) return
            _state.update { it.copy(loadingInit = false, initError = error.message) }
        }
    }

    private suspend fun captureBiometric(onState: (BiometricCaptureState) -> Unit): BiometricCaptureState {
        val client = biometricClient
        if (client == null) {
            val failed = BiometricCaptureState.Failed(AepsStrings.rdCaptureUnavailable(langProvider()))
            onState(failed)
            return failed
        }
        val config = BiometricCaptureConfig(
            minQuality = 40,
            preferredDeviceId = _state.value.selectedDeviceProfile.apiValue,
        )
        val finalState = client.capture(config, onState)
        onState(finalState)
        return finalState
    }

    private fun BiometricCaptureState.Captured.toRdCaptureResult(fallbackProfile: RdDeviceProfile): RdCaptureResult {
        val profile = RdDeviceProfile.entries.firstOrNull { it.apiValue == device.id } ?: fallbackProfile
        return RdCaptureResult(
            pidData = result.pidData,
            deviceInfo = RdDeviceInfo(
                dpId = result.deviceInfo.dpId,
                rdsId = result.deviceInfo.rdsId,
                mi = result.deviceInfo.mi,
                dc = result.deviceInfo.dc,
                profile = profile,
                qScore = result.qScore ?: 0,
            ),
        )
    }

    suspend fun performDailyAuth() {
        if (_state.value.authenticatingDaily) return
        _state.update { it.copy(authenticatingDaily = true, dailyAuthError = null) }
        try {
            val captureState = captureBiometric { s ->
                _state.update { it.copy(dailyAuthBiometricState = s) }
            }
            if (captureState is BiometricCaptureState.Captured) {
                val rdResult = captureState.toRdCaptureResult(_state.value.selectedDeviceProfile)
                try {
                    val res = host.call(
                        route = AppRoutes.appAuthenticateAepsAgent(),
                        responseSerializer = AppAuthenticateAepsAgentResponse.serializer(),
                        jsonBody = AppJson.encodeToString(
                            AepsValidation.buildAuthenticateRequestJson(rdResult),
                        ),
                    )
                    _state.update {
                        it.copy(
                            dailyAuthenticated = true,
                            dailyAuthValidUntil = res.validUntil,
                            dailyAuthBiometricState = BiometricCaptureState.Idle,
                            dailyAuthError = null,
                        )
                    }
                } catch (error: AgentCallException) {
                    if (handleSessionExpiry(error)) return
                    _state.update {
                        it.copy(
                            dailyAuthBiometricState = BiometricCaptureState.Idle,
                            dailyAuthError = error.message,
                        )
                    }
                }
            }
        } finally {
            _state.update { it.copy(authenticatingDaily = false) }
        }
    }

    fun selectKind(kind: AepsKind) {
        _state.update {
            it.copy(
                kind = kind,
                amountError = null,
                intent = null,
                otpSent = false,
                otpVerified = false,
                ekycCompleted = false,
                ekycBiometricState = BiometricCaptureState.Idle,
                agentCapture = null,
                agentBiometricState = BiometricCaptureState.Idle,
                customerCapture = null,
                customerBiometricState = BiometricCaptureState.Idle,
            )
        }
    }

    fun selectBank(iin: String, name: String) {
        _state.update {
            it.copy(
                selectedBankIin = iin,
                selectedBankName = name,
                bankError = null,
                amountError = null,
            )
        }
    }

    fun updateBankSearch(value: String) {
        _state.update { it.copy(bankSearchQuery = value) }
    }

    fun updateAadhaar(value: String) {
        _state.update {
            it.copy(
                aadhaarInput = value.filter(Char::isDigit).take(12),
                aadhaarError = null,
            )
        }
    }

    fun toggleAadhaarVisibility() {
        _state.update { it.copy(aadhaarRevealed = !it.aadhaarRevealed) }
    }

    fun updateMobile(value: String) {
        val digits = value.filter(Char::isDigit)
        val normalized = when {
            digits.length == 12 && digits.startsWith("91") -> digits.drop(2)
            digits.length == 11 && digits.startsWith("0") -> digits.drop(1)
            else -> digits
        }.take(10)
        _state.update { it.copy(mobileInput = normalized, mobileError = null) }
    }

    fun updateAmount(value: String) {
        val cleaned = value.filter { it.isDigit() || it == '.' }
        _state.update { it.copy(amountInput = cleaned, amountError = null) }
    }

    fun applyQuickAmount(rupees: Long) {
        _state.update { it.copy(amountInput = rupees.toString(), amountError = null) }
    }

    fun updateConsent(accepted: Boolean) {
        _state.update { it.copy(consentAccepted = accepted, consentError = null) }
    }

    fun selectDeviceProfile(profile: RdDeviceProfile) {
        _state.update { it.copy(selectedDeviceProfile = profile) }
    }

    fun updateOtpInput(value: String) {
        _state.update { it.copy(otpInput = value.filter(Char::isDigit).take(6), otpError = null) }
    }

    suspend fun startFlow() {
        val s = _state.value
        val lang = langProvider()
        if (!s.dailyAuthenticated && s.kind.isMoney) {
            _state.update { it.copy(dailyAuthError = AepsStrings.dailyAuthRequiredMessage(lang)) }
            return
        }
        val bankErr = if (s.selectedBankIin.isNullOrBlank()) AepsStrings.bankRequiredError(lang) else null
        val aadhaarErr = AepsValidation.validateAadhaar(s.aadhaarInput, lang)
        val mobileErr = AepsValidation.validateMobile(s.mobileInput, lang)
        val (amountErr, amountPaise) = if (s.kind.isMoney) {
            AepsValidation.validateAmount(s.amountInput, s.limits, s.selectedBankIin, lang)
        } else {
            null to 0L
        }
        val consentErr = if (!s.consentAccepted) AepsStrings.consentRequiredError(lang) else null

        if (bankErr != null || aadhaarErr != null || mobileErr != null || amountErr != null || consentErr != null) {
            _state.update {
                it.copy(
                    bankError = bankErr,
                    aadhaarError = aadhaarErr,
                    mobileError = mobileErr,
                    amountError = amountErr,
                    consentError = consentErr,
                )
            }
            return
        }

        if (!s.kind.isMoney) {
            _state.update {
                it.copy(
                    validatedAmountPaise = 0L,
                    intent = null,
                    otpSent = false,
                    otpVerified = false,
                    ekycCompleted = false,
                    agentCapture = null,
                    customerCapture = null,
                    customerCaptureError = null,
                )
            }
            _lastNavEvent.value = AepsNavEvent.OpenProofs
            return
        }

        val intentKind = s.kind.toIntentKind() ?: return
        val iin = s.selectedBankIin ?: return
        val paise = amountPaise ?: return

        _state.update { it.copy(startingIntent = true) }
        try {
            val intentRes = host.call(
                route = AppRoutes.appStartAepsIntent(),
                responseSerializer = AppStartAepsIntentResponse.serializer(),
                jsonBody = AppJson.encodeToString(
                    AppStartAepsIntentRequest(
                        kind = intentKind,
                        iin = iin,
                        customerMobile = s.mobileInput,
                        amount = paise,
                    ),
                ),
            )
            _state.update {
                it.copy(
                    startingIntent = false,
                    validatedAmountPaise = paise,
                    intent = intentRes,
                    otpSent = false,
                    otpInput = "",
                    otpError = null,
                    otpVerified = !intentRes.customerOtpRequired,
                    ekycCompleted = !intentRes.ekycRequired,
                    ekycBiometricState = BiometricCaptureState.Idle,
                    ekycError = null,
                    agentCapture = null,
                    agentBiometricState = BiometricCaptureState.Idle,
                    agentCaptureError = null,
                    customerCapture = null,
                    customerBiometricState = BiometricCaptureState.Idle,
                    customerCaptureError = null,
                )
            }
            _lastNavEvent.value = AepsNavEvent.OpenProofs
        } catch (error: AgentCallException) {
            if (handleSessionExpiry(error)) return
            val fe = error.fieldErrors
            val hasFieldErrors = fe.isNotEmpty()
            val lang = langProvider()
            _state.update {
                it.copy(
                    startingIntent = false,
                    bankError = fe["iin"]?.firstOrNull(),
                    mobileError = fe["customerMobile"]?.firstOrNull(),
                    amountError = fe["amount"]?.firstOrNull(),
                    outcomeDialog = if (!hasFieldErrors) {
                        AepsOutcomeDialogState(
                            status = ReceiptStatus.FAILED,
                            title = AepsStrings.startFailedTitle(lang),
                            message = error.message,
                            requestId = error.requestId,
                        )
                    } else {
                        null
                    },
                )
            }
        }
    }

    suspend fun sendCustomerOtp() {
        val intentId = _state.value.intent?.intentId ?: return
        _state.update { it.copy(sendingOtp = true, otpError = null) }
        try {
            host.call(
                route = AppRoutes.appProveAepsIntent(intentId),
                responseSerializer = AppProveAepsIntentResponse.serializer(),
                jsonBody = AppJson.encodeToString(AepsValidation.buildProofJson("send_otp")),
            )
            _state.update { it.copy(sendingOtp = false, otpSent = true, otpError = null) }
        } catch (error: AgentCallException) {
            if (handleSessionExpiry(error)) return
            _state.update { it.copy(sendingOtp = false, otpError = error.message) }
        }
    }

    suspend fun verifyCustomerOtp() {
        val intentId = _state.value.intent?.intentId ?: return
        val otp = _state.value.otpInput.trim()
        if (!AepsValidation.OTP_REGEX.matches(otp)) {
            _state.update { it.copy(otpError = AepsStrings.otpInvalidError(langProvider())) }
            return
        }
        _state.update { it.copy(verifyingOtp = true, otpError = null) }
        try {
            host.call(
                route = AppRoutes.appProveAepsIntent(intentId),
                responseSerializer = AppProveAepsIntentResponse.serializer(),
                jsonBody = AppJson.encodeToString(AepsValidation.buildProofJson("verify_otp", otp = otp)),
            )
            _state.update { it.copy(verifyingOtp = false, otpVerified = true, otpError = null) }
        } catch (error: AgentCallException) {
            if (handleSessionExpiry(error)) return
            _state.update { it.copy(verifyingOtp = false, otpError = error.message) }
        }
    }

    suspend fun captureAndSubmitEkyc() {
        val intentId = _state.value.intent?.intentId ?: return
        if (_state.value.ekycSubmitting) return
        _state.update { it.copy(ekycSubmitting = true, ekycError = null) }
        try {
            val captureState = captureBiometric { s ->
                _state.update { it.copy(ekycBiometricState = s) }
            }
            if (captureState is BiometricCaptureState.Captured) {
                val rdResult = captureState.toRdCaptureResult(_state.value.selectedDeviceProfile)
                try {
                    host.call(
                        route = AppRoutes.appProveAepsIntent(intentId),
                        responseSerializer = AppProveAepsIntentResponse.serializer(),
                        jsonBody = AppJson.encodeToString(
                            AepsValidation.buildProofJson("ekyc", capture = rdResult),
                        ),
                    )
                    _state.update { it.copy(ekycCompleted = true, ekycError = null) }
                } catch (error: AgentCallException) {
                    if (handleSessionExpiry(error)) return
                    _state.update {
                        it.copy(
                            ekycBiometricState = BiometricCaptureState.Idle,
                            ekycError = error.message,
                        )
                    }
                }
            }
        } finally {
            _state.update { it.copy(ekycSubmitting = false) }
        }
    }

    suspend fun captureAgentPerTxn() {
        if (_state.value.capturingAgent) return
        _state.update { it.copy(capturingAgent = true, agentCaptureError = null) }
        try {
            val captureState = captureBiometric { s ->
                _state.update { it.copy(agentBiometricState = s) }
            }
            if (captureState is BiometricCaptureState.Captured) {
                val rdResult = captureState.toRdCaptureResult(_state.value.selectedDeviceProfile)
                _state.update {
                    it.copy(agentCapture = rdResult, agentCaptureError = null)
                }
            } else {
                _state.update { it.copy(agentCapture = null) }
            }
        } finally {
            _state.update { it.copy(capturingAgent = false) }
        }
    }

    suspend fun captureCustomer() {
        if (_state.value.capturingCustomer) return
        _state.update { it.copy(capturingCustomer = true, customerCaptureError = null) }
        try {
            val captureState = captureBiometric { s ->
                _state.update { it.copy(customerBiometricState = s) }
            }
            if (captureState is BiometricCaptureState.Captured) {
                val rdResult = captureState.toRdCaptureResult(_state.value.selectedDeviceProfile)
                _state.update {
                    it.copy(customerCapture = rdResult, customerCaptureError = null)
                }
            } else {
                _state.update { it.copy(customerCapture = null) }
            }
        } finally {
            _state.update { it.copy(capturingCustomer = false) }
        }
    }

    suspend fun submitTransaction() {
        val s = _state.value
        val iin = s.selectedBankIin ?: return
        val customerCap = s.customerCapture ?: return
        if (!s.canSubmit) return

        val amount = if (s.kind.isMoney) s.validatedAmountPaise else 0L
        val details = AepsValidation.buildTransactionDetailsJson(
            kind = s.kind,
            aadhaar = s.aadhaarInput,
            iin = iin,
            customerMobile = s.mobileInput,
            customerCapture = customerCap,
            intentId = s.intent?.intentId,
            agentCapture = if (s.intent?.perTxn2faRequired == true) s.agentCapture else null,
        )

        var latestResponse: AppCreateTransactionResponse? = null
        val lang = langProvider()
        val action = MoneyAction(
            serviceId = "aeps",
            route = AppRoutes.appCreateTransaction(),
            title = AepsStrings.confirmTpinTitle(s.kind, lang),
            amountPaise = amount.takeIf { it > 0L },
            buildBody = { tpin ->
                AppCreateTransactionRequest(
                    service = AppCreateTransactionRequestService.AEPS,
                    amount = amount,
                    details = details,
                    tpin = tpin,
                )
            },
            serializer = AppCreateTransactionRequest.serializer(),
            responseSerializer = AppCreateTransactionResponse.serializer(),
            stateOf = { res ->
                latestResponse = res
                when (res.state) {
                    AppCreateTransactionResponseState.SUCCESS -> TxnState.SUCCESS
                    AppCreateTransactionResponseState.PENDING -> TxnState.PENDING
                    AppCreateTransactionResponseState.FAILED,
                    AppCreateTransactionResponseState.REVERSED,
                    -> TxnState.FAILED
                }
            },
            referenceOf = { it.id },
            messageOf = { it.message },
        )

        _state.update { it.copy(submitting = true) }
        val outcome = host.money.submit(action)
        handleOutcome(outcome, latestResponse)
    }

    suspend fun checkPendingStatus(transactionId: String) {
        _state.update { it.copy(checkingPending = true) }
        try {
            val latest = host.call(
                route = AppRoutes.appGetTransaction(transactionId),
                responseSerializer = AppGetTransactionResponse.serializer(),
            )
            when (latest.state) {
                AppGetTransactionResponseState.SUCCESS -> {
                    _state.update { it.copy(checkingPending = false, pendingTransactionId = null) }
                    host.navigator.openService("dashboard", "dashboard/receipt/${latest.id}")
                    _lastNavEvent.value = AepsNavEvent.OpenReceipt(latest.id)
                }
                AppGetTransactionResponseState.PENDING -> {
                    val lang = langProvider()
                    _state.update {
                        it.copy(
                            checkingPending = false,
                            pendingMessage = latest.message ?: AepsStrings.stillPendingMessage(lang),
                        )
                    }
                }
                AppGetTransactionResponseState.FAILED,
                AppGetTransactionResponseState.REVERSED,
                -> {
                    val lang = langProvider()
                    val handoffAmount = latest.handoff
                        ?.takeIf { it.service == "upi_cash_withdrawal" }
                        ?.amount
                    _state.update {
                        it.copy(
                            checkingPending = false,
                            pendingTransactionId = null,
                            outcomeDialog = AepsOutcomeDialogState(
                                status = ReceiptStatus.FAILED,
                                title = AepsStrings.aepsFailedTitle(lang),
                                message = latest.message ?: AepsStrings.aepsFailedFallback(lang),
                                handoffAmountPaise = handoffAmount,
                                transactionId = latest.id,
                            ),
                        )
                    }
                }
            }
        } catch (error: AgentCallException) {
            if (handleSessionExpiry(error)) return
            _state.update { it.copy(checkingPending = false, pendingMessage = error.message) }
        }
    }

    fun openUpiHandoff(amountPaise: Long) {
        _state.update { it.copy(outcomeDialog = null) }
        host.navigator.openService("upi", "upi/home?amount=$amountPaise")
        _lastNavEvent.value = AepsNavEvent.OpenUpiHandoff(amountPaise)
    }

    private fun handleOutcome(
        outcome: MoneyOutcome<AppCreateTransactionResponse>,
        latestResponse: AppCreateTransactionResponse?,
    ) {
        when (outcome) {
            is MoneyOutcome.Success -> {
                _state.update { it.copy(submitting = false, pendingTransactionId = null) }
                host.navigator.openService("dashboard", "dashboard/receipt/${outcome.response.id}")
                _lastNavEvent.value = AepsNavEvent.OpenReceipt(outcome.response.id)
            }
            is MoneyOutcome.Pending -> {
                val lang = langProvider()
                val pending = pendingRecordsProvider().firstOrNull()
                _state.update {
                    it.copy(
                        submitting = false,
                        pendingTransactionId = outcome.response?.id,
                        pendingMessage = outcome.message ?: AepsStrings.aepsPendingMessage(lang),
                        pendingRequestId = outcome.requestId,
                        pendingRecord = pending,
                    )
                }
                _lastNavEvent.value = AepsNavEvent.OpenPending
            }
            is MoneyOutcome.Failed -> {
                val lang = langProvider()
                val handoffAmount = latestResponse?.handoff
                    ?.takeIf { it.service == "upi_cash_withdrawal" }
                    ?.amount
                _state.update {
                    it.copy(
                        submitting = false,
                        outcomeDialog = AepsOutcomeDialogState(
                            status = ReceiptStatus.FAILED,
                            title = AepsStrings.aepsFailedTitle(lang),
                            message = outcome.message ?: latestResponse?.message ?: AepsStrings.aepsFailedFallback(lang),
                            requestId = outcome.requestId,
                            handoffAmountPaise = handoffAmount,
                            transactionId = latestResponse?.id,
                        ),
                    )
                }
            }
            MoneyOutcome.Cancelled -> _state.update { it.copy(submitting = false) }
            MoneyOutcome.SessionExpired -> {
                _state.update { it.copy(submitting = false) }
                host.navigator.sessionExpired()
                _lastNavEvent.value = AepsNavEvent.SessionExpired
            }
        }
    }

    private fun handleSessionExpiry(error: AgentCallException): Boolean {
        if (!error.isSessionExpired) return false
        host.navigator.sessionExpired()
        _lastNavEvent.value = AepsNavEvent.SessionExpired
        return true
    }
}
