package com.application.rdagent.dmt

import com.application.rdagent.common.AgentHost
import com.application.rdagent.common.api.generated.AppAddDmtBeneficiaryRequest
import com.application.rdagent.common.api.generated.AppCreateTransactionRequest
import com.application.rdagent.common.api.generated.AppCreateTransactionRequestService
import com.application.rdagent.common.api.generated.AppCreateTransactionResponse
import com.application.rdagent.common.api.generated.AppCreateTransactionResponseDmtChunksItem
import com.application.rdagent.common.api.generated.AppCreateTransactionResponseDmtChunksItemState
import com.application.rdagent.common.api.generated.AppCreateTransactionResponseState
import com.application.rdagent.common.api.generated.AppGetDmtChunkResponse
import com.application.rdagent.common.api.generated.AppGetDmtChunkResponseReceipt
import com.application.rdagent.common.api.generated.AppGetDmtChunkResponseState
import com.application.rdagent.common.api.generated.AppGetDmtConfigResponse
import com.application.rdagent.common.api.generated.AppGetDmtConfigResponseRequiredSenderFieldsItem
import com.application.rdagent.common.api.generated.AppGetDmtSenderRequest
import com.application.rdagent.common.api.generated.AppGetDmtSenderResponse
import com.application.rdagent.common.api.generated.AppGetTransactionResponse
import com.application.rdagent.common.api.generated.AppGetTransactionResponseDmtChunksItem
import com.application.rdagent.common.api.generated.AppGetTransactionResponseDmtChunksItemState
import com.application.rdagent.common.api.generated.AppGetTransactionResponseState
import com.application.rdagent.common.api.generated.AppListDmtBanksResponse
import com.application.rdagent.common.api.generated.AppListDmtBanksResponseItemsItem
import com.application.rdagent.common.api.generated.AppListDmtBeneficiariesRequest
import com.application.rdagent.common.api.generated.AppListDmtBeneficiariesResponse
import com.application.rdagent.common.api.generated.AppListDmtBeneficiariesResponseItemsItem
import com.application.rdagent.common.api.generated.AppListReportResponse
import com.application.rdagent.common.api.generated.AppListTransactionsResponse
import com.application.rdagent.common.api.generated.AppListTransactionsResponseItemsItem
import com.application.rdagent.common.api.generated.AppListTransactionsResponseItemsItemState
import com.application.rdagent.common.api.generated.AppListReportResponseItemsItem
import com.application.rdagent.common.api.generated.AppListReportResponseItemsItemKind
import com.application.rdagent.common.api.generated.AppListReportResponseItemsItemMode
import com.application.rdagent.common.api.generated.AppProblem
import com.application.rdagent.common.api.generated.AppLookupDmtIfscResponse
import com.application.rdagent.common.api.generated.AppQuoteDmtResponse
import com.application.rdagent.common.api.generated.AppRegisterDmtSenderRequest
import com.application.rdagent.common.api.generated.AppRoutes
import com.application.rdagent.common.api.generated.AppStartDmtKycOtpRequest
import com.application.rdagent.common.api.generated.AppStartDmtKycOtpResponse
import com.application.rdagent.common.api.generated.AppSubmitDmtKycBiometricRequest
import com.application.rdagent.common.api.generated.AppSubmitDmtKycBiometricRequestDeviceInfo
import com.application.rdagent.common.api.generated.AppSubmitDmtKycBiometricRequestDeviceInfoProfile
import com.application.rdagent.common.api.generated.AppSubmitDmtKycBiometricResponse
import com.application.rdagent.common.api.generated.AppVerifyDmtKycOtpRequest
import com.application.rdagent.common.api.generated.AppVerifyDmtKycOtpResponse
import com.application.rdagent.common.api.generated.AppVerifyDmtSenderRequest
import com.application.rdagent.common.api.generated.AppVerifyDmtSenderResponse
import com.application.rdagent.common.money.MoneyAction
import com.application.rdagent.common.money.MoneyOutcome
import com.application.rdagent.common.money.PendingMoneyRecord
import com.application.rdagent.common.money.PendingStatusPoller
import com.application.rdagent.common.money.TxnState
import com.application.rdagent.common.net.AgentCallException
import com.application.rdagent.common.net.AppJson
import com.application.rdagent.common.net.call
import com.application.rdagent.common.net.callWithIdempotencyKey
import com.application.rdagent.common.ui.AgentLeavePolicy
import com.application.rdagent.common.ui.ReceiptStatus
import dev.rd.kit.biometric.BiometricCaptureConfig
import dev.rd.kit.biometric.BiometricCaptureState
import dev.rd.kit.core.KitError
import java.time.Instant
import java.util.UUID
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.JsonPrimitive

data class DmtOutcomeDialogState(
    val status: ReceiptStatus,
    val title: String,
    val message: String,
    val requestId: String? = null,
    val quoteInvalid: Boolean = false,
    val transactionId: String? = null,
)

data class DmtPendingState(
    val transactionId: String? = null,
    val clientRef: String? = null,
    val message: String,
    val requestId: String? = null,
    val checking: Boolean = false,
    val record: PendingMoneyRecord? = null,
    val chunks: List<DmtChunkStatusItem> = emptyList(),
    val chunkReceipt: AppGetDmtChunkResponseReceipt? = null,
    val chunkReceiptIndex: Int? = null,
    val loadingChunkReceiptId: String? = null,
)

data class DmtVerifyDialogState(
    val draft: DmtBeneficiaryDraft? = null,
    val existingBeneficiary: AppListDmtBeneficiariesResponseItemsItem? = null,
    val quoteLoading: Boolean = false,
    val quote: AppQuoteDmtResponse? = null,
    val quoteError: String? = null,
    val submitting: Boolean = false,
    val outcomeStatus: ReceiptStatus? = null,
    val outcomeMessage: String? = null,
    val verifiedName: String? = null,
    val verificationRef: String? = null,
    val savingBeneficiary: Boolean = false,
) {
    val name: String get() = draft?.name ?: existingBeneficiary?.name.orEmpty()
    val bankName: String get() = draft?.bankName ?: existingBeneficiary?.bankName.orEmpty()
    val ifsc: String get() = draft?.ifsc ?: existingBeneficiary?.ifsc.orEmpty()
    val isDraft: Boolean get() = draft != null
}

data class DmtUiState(
    val homeTab: DmtHomeTab = DmtHomeTab.TRANSFER,
    val todayItems: List<AppListTransactionsResponseItemsItem> = emptyList(),
    val todayNextCursor: String? = null,
    val todayLoading: Boolean = false,
    val todayError: String? = null,

    // Config & Bank master
    val dmtConfig: AppGetDmtConfigResponse? = null,
    val banks: List<AppListDmtBanksResponseItemsItem> = emptyList(),
    val loadingBanks: Boolean = false,
    val bankSearchQuery: String = "",
    val selectedBank: AppListDmtBanksResponseItemsItem? = null,

    // Step 1: Sender lookup, registration, KYC
    val mobileInput: String = "",
    val mobileError: String? = null,
    val lookedUpMobile: String? = null,
    val lookingUpSender: Boolean = false,
    val senderLookupError: String? = null,
    val senderNotFound: Boolean = false,
    val sender: DmtSender? = null,

    // Registration + OTP
    val registerName: String = "",
    val registerNameError: String? = null,
    val registerAddress: String = "",
    val registerAddressError: String? = null,
    val registerDob: String = "",
    val registerDobError: String? = null,
    val registerPincode: String = "",
    val registerPincodeError: String? = null,
    val registerOtpRef: String? = null,
    val registerOtp: String = "",
    val registerOtpError: String? = null,
    val registerSends: Int = 0,
    val registerOtpIssuedAt: Long = 0L,
    val registeringSender: Boolean = false,
    val verifyingSenderOtp: Boolean = false,

    // KYC
    val showKyc: Boolean = false,
    val kycTab: DmtKycTab = DmtKycTab.OTP,
    val kycAadhaar: String = "",
    val kycConsent: Boolean = false,
    val kycAadhaarError: String? = null,
    val kycConsentError: String? = null,
    val kycRef: String? = null,
    val kycOtp: String = "",
    val kycOtpError: String? = null,
    val kycSends: Int = 0,
    val kycOtpIssuedAt: Long = 0L,
    val startingKycOtp: Boolean = false,
    val verifyingKycOtp: Boolean = false,
    val kycBiometricState: BiometricCaptureState = BiometricCaptureState.Idle,
    val kycBiometricError: String? = null,
    val submittingKycBiometric: Boolean = false,

    // Step 2: Beneficiaries
    val beneficiaries: List<AppListDmtBeneficiariesResponseItemsItem> = emptyList(),
    val loadingBeneficiaries: Boolean = false,
    val beneficiariesError: String? = null,
    val beneficiarySearch: String = "",
    val selectedBeneficiaryId: String? = null,
    val beneficiaryError: String? = null,
    val rememberedAccounts: Map<String, String> = emptyMap(),

    // Add beneficiary dialog
    val showAddBeneficiary: Boolean = false,
    val addName: String = "",
    val addAccount: String = "",
    val addConfirmAccount: String = "",
    val addIfsc: String = "",
    val addFieldErrors: BeneficiaryFieldErrors = BeneficiaryFieldErrors(),
    val ifscLookup: AppLookupDmtIfscResponse? = null,
    val ifscLoading: Boolean = false,
    val ifscNotFound: Boolean = false,
    val ifscError: String? = null,
    val addingBeneficiary: Boolean = false,

    // Verify & Delete beneficiary dialogs
    val verifyDialog: DmtVerifyDialogState? = null,
    val deletingBeneficiary: AppListDmtBeneficiariesResponseItemsItem? = null,
    val deletingInProgress: Boolean = false,

    // Step 3: Amount & Mode
    val amountInput: String = "",
    val amountError: String? = null,
    val mode: DmtMode = DmtMode.IMPS,
    val quotingTransfer: Boolean = false,
    val transferQuote: AppQuoteDmtResponse? = null,
    val quoteError: String? = null,
    val quoteExpired: Boolean = false,
    val recentToBeneficiary: List<AppListReportResponseItemsItem> = emptyList(),
    val cooldownUntilByBeneficiary: Map<String, Long> = emptyMap(),

    // Step 4: Review & Payment
    val reviewQuote: AppQuoteDmtResponse? = null,
    val submitting: Boolean = false,
    val outcomeDialog: DmtOutcomeDialogState? = null,
    val pending: DmtPendingState? = null,
    val availablePendingRecord: PendingMoneyRecord? = null,
) {
    val selectedBeneficiary: AppListDmtBeneficiariesResponseItemsItem?
        get() = beneficiaries.firstOrNull { it.id == selectedBeneficiaryId }

    val filteredBeneficiaries: List<AppListDmtBeneficiariesResponseItemsItem>
        get() {
            val q = beneficiarySearch.trim().lowercase()
            if (q.isEmpty()) return beneficiaries
            return beneficiaries.filter { item ->
                val acc = item.accountNumber ?: rememberedAccounts[item.id] ?: item.accountMasked
                "${item.name} ${item.bankName} $acc ${item.ifsc}".lowercase().contains(q)
            }
        }

    fun accountDisplay(item: AppListDmtBeneficiariesResponseItemsItem): String =
        item.accountNumber ?: rememberedAccounts[item.id] ?: item.accountMasked

    fun isCoolingDown(beneficiaryId: String?, nowMillis: Long = System.currentTimeMillis()): Boolean {
        if (beneficiaryId == null) return false
        val until = cooldownUntilByBeneficiary[beneficiaryId] ?: return false
        return until > nowMillis
    }
}

sealed interface DmtNavEvent {
    data class OpenReceipt(val transactionId: String) : DmtNavEvent
    data object OpenBeneficiaries : DmtNavEvent
    data object OpenAmount : DmtNavEvent
    data object OpenConfirm : DmtNavEvent
    data object OpenPending : DmtNavEvent
    /** A split transfer that completed: its chunk results replace the confirm steps. */
    data object OpenSplitResult : DmtNavEvent
    data object SessionExpired : DmtNavEvent
}

private fun DmtUiState.withoutTransferEntry() = copy(
    amountInput = "",
    amountError = null,
    transferQuote = null,
    reviewQuote = null,
)

internal fun dmtLeavePolicy(state: DmtUiState, strings: DmtMessageSet): AgentLeavePolicy? {
    val otpWait = state.registerOtpRef != null || state.kycRef != null
    val unsavedSender = state.senderNotFound &&
        listOf(state.registerName, state.registerAddress, state.registerDob, state.registerPincode).any { it.isNotBlank() }
    return when {
        state.submitting || state.verifyDialog?.submitting == true -> AgentLeavePolicy.Block(strings.leaveSubmitting)
        state.quotingTransfer -> AgentLeavePolicy.Block(strings.leaveQuoting)
        state.registeringSender || state.verifyingSenderOtp || state.startingKycOtp ||
            state.verifyingKycOtp || state.submittingKycBiometric || state.addingBeneficiary ->
            AgentLeavePolicy.Block(strings.leaveRequest)
        otpWait -> AgentLeavePolicy.Confirm(strings.leaveOtp)
        unsavedSender -> AgentLeavePolicy.Confirm(strings.leaveUnsaved)
        else -> null
    }
}

class DmtViewModel(
    private val host: AgentHost,
    private val pendingRecordsProvider: () -> List<PendingMoneyRecord> = { emptyList() },
    private val clock: () -> Long = System::currentTimeMillis,
) {
    private fun strings(): DmtMessageSet = DmtStrings.forLang(host.language.value)

    private val _state = MutableStateFlow(DmtUiState())
    val state: StateFlow<DmtUiState> = _state.asStateFlow()

    private val _lastNavEvent = MutableStateFlow<DmtNavEvent?>(null)
    val lastNavEvent: StateFlow<DmtNavEvent?> = _lastNavEvent.asStateFlow()


    private val pendingPollers = mutableMapOf<String, PendingStatusPoller>()
    private var beneficiariesRequest = 0
    private var beneficiariesSenderMobile: String? = null

    /** One poller per pending ID, shared by the automatic checks and the Check status button. */
    fun pendingPoller(transactionId: String): PendingStatusPoller =
        pendingPollers.getOrPut(transactionId) { PendingStatusPoller() }

    fun consumeNavEvent() {
        _lastNavEvent.value = null
    }

    fun checkStoredPendingRecords() {
        val pending = pendingRecordsProvider().firstOrNull { it.serviceId == "dmt" }
        _state.update { it.copy(availablePendingRecord = pending) }
    }

    fun dismissAvailablePendingBanner() {
        _state.update { it.copy(availablePendingRecord = null) }
    }

    fun dismissOutcomeDialog() {
        _state.update { it.copy(outcomeDialog = null) }
    }

    // --- Today ---

    fun selectHomeTab(tab: DmtHomeTab) {
        _state.update { it.copy(homeTab = tab) }
    }

    /** Today's successful transfers; [cursor] appends the next page. */
    suspend fun loadToday(cursor: String? = null) {
        _state.update {
            it.copy(
                todayLoading = true,
                todayError = null,
                todayItems = if (cursor == null) emptyList() else it.todayItems,
            )
        }
        val today = istTodayDate(clock())
        val route = AppRoutes.appListTransactions()
        val query = encodeQuery("service" to "bc", "from" to today, "to" to today, "cursor" to cursor)
        try {
            val response = host.call(
                route = route,
                responseSerializer = AppListTransactionsResponse.serializer(),
                pathOverride = "${route.path}?$query",
            )
            val successful = response.items.filter {
                it.state == AppListTransactionsResponseItemsItemState.SUCCESS
            }
            _state.update {
                it.copy(
                    todayItems = if (cursor == null) successful else it.todayItems + successful,
                    todayNextCursor = response.nextCursor,
                    todayLoading = false,
                )
            }
        } catch (cancelled: kotlinx.coroutines.CancellationException) {
            _state.update { it.copy(todayLoading = false) }
            throw cancelled
        } catch (error: AgentCallException) {
            if (handleSessionExpiry(error)) return
            _state.update { it.copy(todayLoading = false, todayError = error.message) }
        }
    }

    // --- Step 1: Sender lookup / register / KYC ---

    fun updateMobileInput(value: String) {
        val digits = value.filter { it.isDigit() }.take(10)
        _state.update { it.copy(mobileInput = digits, mobileError = null) }
    }

    suspend fun lookupSender() {
        val mobile = _state.value.mobileInput.trim()
        if (!DmtValidation.MOBILE_REGEX.matches(mobile)) {
            _state.update {
                it.copy(mobileError = strings().mobileError)
            }
            return
        }
        _state.update {
            it.copy(
                lookedUpMobile = mobile,
                lookingUpSender = true,
                senderLookupError = null,
                senderNotFound = false,
                mobileError = null,
            )
        }
        try {
            val response = host.call(
                route = AppRoutes.appGetDmtSender(),
                responseSerializer = AppGetDmtSenderResponse.serializer(),
                jsonBody = AppJson.encodeToString(AppGetDmtSenderRequest(mobile)),
            )
            val mapped = response.toDmtSender()
            _state.update {
                it.copy(
                    lookingUpSender = false,
                    sender = mapped,
                    senderNotFound = false,
                    senderLookupError = null,
                    showKyc = false,
                )
            }
        } catch (error: AgentCallException) {
            if (handleSessionExpiry(error)) return
            if (error.status == 404 || error.code == "SENDER_NOT_FOUND") {
                _state.update {
                    it.copy(
                        lookingUpSender = false,
                        sender = null,
                        senderNotFound = true,
                        senderLookupError = null,
                    )
                }
            } else {
                _state.update {
                    it.copy(
                        lookingUpSender = false,
                        sender = null,
                        senderNotFound = false,
                        senderLookupError = error.message,
                    )
                }
            }
        }
    }

    fun clearSender() {
        _state.update {
            DmtUiState(
                homeTab = it.homeTab,
                availablePendingRecord = it.availablePendingRecord,
                cooldownUntilByBeneficiary = it.cooldownUntilByBeneficiary,
            )
        }
    }

    suspend fun loadConfigAndBanks() {
        _state.update { it.copy(loadingBanks = true) }
        try {
            val config = host.call(
                route = AppRoutes.appGetDmtConfig(),
                responseSerializer = AppGetDmtConfigResponse.serializer(),
            )
            _state.update { it.copy(dmtConfig = config) }
        } catch (cancelled: kotlinx.coroutines.CancellationException) {
            _state.update { it.copy(loadingBanks = false) }
            throw cancelled
        } catch (error: AgentCallException) {
            if (handleSessionExpiry(error)) return
        }
        try {
            val banksRes = host.call(
                route = AppRoutes.appListDmtBanks(),
                responseSerializer = AppListDmtBanksResponse.serializer(),
            )
            _state.update { it.copy(banks = banksRes.items, loadingBanks = false) }
        } catch (error: AgentCallException) {
            if (handleSessionExpiry(error)) return
            _state.update { it.copy(loadingBanks = false) }
        }
    }

    fun updateRegisterName(value: String) {
        _state.update { it.copy(registerName = value.take(80), registerNameError = null) }
    }

    fun updateRegisterAddress(value: String) {
        _state.update { it.copy(registerAddress = value.take(200), registerAddressError = null) }
    }

    fun updateRegisterDob(value: String) {
        _state.update { it.copy(registerDob = value.take(10), registerDobError = null) }
    }

    fun updateRegisterPincode(value: String) {
        _state.update { it.copy(registerPincode = value.filter(Char::isDigit).take(6), registerPincodeError = null) }
    }

    fun updateRegisterOtp(value: String) {
        _state.update { it.copy(registerOtp = value.filter { c -> c.isDigit() }.take(6), registerOtpError = null) }
    }

    suspend fun registerSender() = try {
        registerSenderNow()
    } finally {
        _state.update { it.copy(registeringSender = false) }
    }

    private suspend fun registerSenderNow() {
        val mobile = _state.value.lookedUpMobile ?: return
        val snapshot = _state.value
        val required = snapshot.dmtConfig?.requiredSenderFields.orEmpty().toSet()
        val name = snapshot.registerName.trim()
        val address = snapshot.registerAddress.trim()
        val dob = snapshot.registerDob.trim()
        val pincode = snapshot.registerPincode.trim()

        val nameErr = if (name.isEmpty()) strings().customerNameError else null
        val addressErr = DmtValidation.validateAddress(
            address,
            required = AppGetDmtConfigResponseRequiredSenderFieldsItem.ADDRESS in required,
            strings = strings(),
        )
        val dobErr = DmtValidation.validateDob(
            dob,
            required = AppGetDmtConfigResponseRequiredSenderFieldsItem.DATE_OF_BIRTH in required,
            strings = strings(),
        )
        val pincodeErr = DmtValidation.validatePincode(
            pincode,
            required = AppGetDmtConfigResponseRequiredSenderFieldsItem.PINCODE in required,
            strings = strings(),
        )

        if (nameErr != null || addressErr != null || dobErr != null || pincodeErr != null) {
            _state.update {
                it.copy(
                    registerNameError = nameErr,
                    registerAddressError = addressErr,
                    registerDobError = dobErr,
                    registerPincodeError = pincodeErr,
                )
            }
            return
        }
        _state.update {
            it.copy(
                registeringSender = true,
                registerNameError = null,
                registerAddressError = null,
                registerDobError = null,
                registerPincodeError = null,
                registerOtpError = null,
            )
        }
        try {
            val res = host.call(
                route = AppRoutes.appRegisterDmtSender(),
                responseSerializer = DmtRegisterSenderResponse.serializer(),
                jsonBody = AppJson.encodeToString(
                    AppRegisterDmtSenderRequest(
                        mobile = mobile,
                        name = name,
                        address = address.ifBlank { null },
                        dateOfBirth = dob.ifBlank { null },
                        pincode = pincode.ifBlank { null },
                    ),
                ),
            )
            _state.update {
                it.copy(
                    registeringSender = false,
                    registerOtpRef = res.otpRef,
                    registerOtp = "",
                    registerSends = it.registerSends + 1,
                    registerOtpIssuedAt = clock(),
                )
            }
        } catch (error: AgentCallException) {
            if (handleSessionExpiry(error)) return
            val fe = error.fieldErrors
            val hasFieldErrors = fe.isNotEmpty()
            _state.update {
                it.copy(
                    registeringSender = false,
                    registerNameError = fe["name"]?.firstOrNull() ?: if (!hasFieldErrors) error.message else null,
                    registerAddressError = fe["address"]?.firstOrNull(),
                    registerDobError = fe["dateOfBirth"]?.firstOrNull(),
                    registerPincodeError = fe["pincode"]?.firstOrNull(),
                )
            }
        }
    }

    suspend fun verifySenderOtp() = try {
        verifySenderOtpNow()
    } finally {
        _state.update { it.copy(verifyingSenderOtp = false) }
    }

    private suspend fun verifySenderOtpNow() {
        val mobile = _state.value.lookedUpMobile ?: return
        val otpRef = _state.value.registerOtpRef ?: return
        val otp = _state.value.registerOtp.trim()
        if (!DmtValidation.OTP_REGEX.matches(otp)) {
            _state.update { it.copy(registerOtpError = strings().otpError) }
            return
        }
        _state.update { it.copy(verifyingSenderOtp = true, registerOtpError = null) }
        try {
            val verified = host.call(
                route = AppRoutes.appVerifyDmtSender(),
                responseSerializer = AppVerifyDmtSenderResponse.serializer(),
                jsonBody = AppJson.encodeToString(
                    AppVerifyDmtSenderRequest(otpRef = otpRef, otp = otp, mobile = mobile),
                ),
            ).toDmtSender()
            _state.update {
                it.copy(
                    verifyingSenderOtp = false,
                    sender = verified,
                    senderNotFound = false,
                    registerOtpRef = null,
                    registerOtp = "",
                    showKyc = verified.kyc == DmtKycStatus.NONE,
                )
            }
        } catch (error: AgentCallException) {
            if (handleSessionExpiry(error)) return
            _state.update { it.copy(verifyingSenderOtp = false, registerOtpError = error.message) }
        }
    }

    fun openKyc(open: Boolean) {
        _state.update {
            it.copy(
                showKyc = open,
                kycAadhaar = "",
                kycConsent = false,
                kycAadhaarError = null,
                kycConsentError = null,
                kycRef = null,
                kycOtp = "",
                kycOtpError = null,
                kycBiometricState = BiometricCaptureState.Idle,
                kycBiometricError = null,
            )
        }
    }

    fun selectKycTab(tab: DmtKycTab) {
        _state.update {
            it.copy(
                kycTab = tab,
                kycAadhaarError = null,
                kycConsentError = null,
                kycBiometricError = null,
            )
        }
    }

    fun updateKycAadhaar(value: String) {
        _state.update {
            it.copy(kycAadhaar = value.filter { c -> c.isDigit() }.take(12), kycAadhaarError = null)
        }
    }

    fun updateKycConsent(checked: Boolean) {
        _state.update { it.copy(kycConsent = checked, kycConsentError = null) }
    }

    fun updateKycOtp(value: String) {
        _state.update { it.copy(kycOtp = value.filter { c -> c.isDigit() }.take(6), kycOtpError = null) }
    }

    fun resetKycOtpStep() {
        _state.update { it.copy(kycRef = null, kycOtp = "", kycOtpError = null) }
    }

    suspend fun startKycOtp() = try {
        startKycOtpNow()
    } finally {
        _state.update { it.copy(startingKycOtp = false) }
    }

    private suspend fun startKycOtpNow() {
        val mobile = _state.value.sender?.mobile ?: _state.value.lookedUpMobile ?: return
        val aadhaar = _state.value.kycAadhaar
        val consent = _state.value.kycConsent
        val aadhaarErr = DmtValidation.aadhaarError(aadhaar, strings())
        val consentErr = if (consent) null else strings().consentRequiredError
        if (aadhaarErr != null || consentErr != null) {
            _state.update { it.copy(kycAadhaarError = aadhaarErr, kycConsentError = consentErr) }
            return
        }
        // Never keep Aadhaar in state after dispatching
        _state.update {
            it.copy(
                kycAadhaar = "",
                kycAadhaarError = null,
                kycConsentError = null,
                startingKycOtp = true,
                kycOtpError = null,
            )
        }
        try {
            val res = host.call(
                route = AppRoutes.appStartDmtKycOtp(),
                responseSerializer = AppStartDmtKycOtpResponse.serializer(),
                jsonBody = AppJson.encodeToString(
                    AppStartDmtKycOtpRequest(
                        aadhaar = aadhaar,
                        consent = JsonPrimitive(true),
                        mobile = mobile,
                    ),
                ),
            )
            _state.update {
                it.copy(
                    startingKycOtp = false,
                    kycRef = res.kycRef,
                    kycOtp = "",
                    kycSends = it.kycSends + 1,
                    kycOtpIssuedAt = clock(),
                )
            }
        } catch (error: AgentCallException) {
            if (handleSessionExpiry(error)) return
            _state.update { it.copy(startingKycOtp = false, kycAadhaarError = error.message) }
        }
    }

    suspend fun verifyKycOtp() = try {
        verifyKycOtpNow()
    } finally {
        _state.update { it.copy(verifyingKycOtp = false) }
    }

    private suspend fun verifyKycOtpNow() {
        val mobile = _state.value.sender?.mobile ?: _state.value.lookedUpMobile ?: return
        val kycRef = _state.value.kycRef ?: return
        val otp = _state.value.kycOtp.trim()
        if (!DmtValidation.OTP_REGEX.matches(otp)) {
            _state.update { it.copy(kycOtpError = strings().otpError) }
            return
        }
        _state.update { it.copy(verifyingKycOtp = true, kycOtpError = null) }
        try {
            val verifiedSender = host.call(
                route = AppRoutes.appVerifyDmtKycOtp(),
                responseSerializer = AppVerifyDmtKycOtpResponse.serializer(),
                jsonBody = AppJson.encodeToString(
                    AppVerifyDmtKycOtpRequest(kycRef = kycRef, otp = otp, mobile = mobile),
                ),
            ).toDmtSender()
            _state.update {
                it.copy(
                    verifyingKycOtp = false,
                    sender = verifiedSender,
                    showKyc = false,
                    kycRef = null,
                    kycOtp = "",
                )
            }
        } catch (error: AgentCallException) {
            if (handleSessionExpiry(error)) return
            _state.update { it.copy(verifyingKycOtp = false, kycOtpError = error.message) }
        }
    }

    suspend fun captureKycBiometric() {
        val client = host.biometricClient
        if (client == null) {
            val msg = DmtStrings.forLang(host.language.value).biometricCaptureUnavailable
            _state.update {
                it.copy(
                    kycBiometricState = BiometricCaptureState.Failed(msg),
                    kycBiometricError = null,
                )
            }
            return
        }
        _state.update { it.copy(kycBiometricError = null) }
        val finalState = client.capture(BiometricCaptureConfig(minQuality = 40)) { s ->
            _state.update { it.copy(kycBiometricState = s) }
        }
        _state.update { it.copy(kycBiometricState = finalState) }
    }

    suspend fun submitKycBiometric() {
        if (_state.value.submittingKycBiometric) return
        val mobile = _state.value.sender?.mobile ?: _state.value.lookedUpMobile ?: return
        val strings = DmtStrings.forLang(host.language.value)
        val aadhaar = _state.value.kycAadhaar
        val consent = _state.value.kycConsent
        val captured = _state.value.kycBiometricState as? BiometricCaptureState.Captured

        val aadhaarErr = DmtValidation.aadhaarError(aadhaar, strings)
        val consentErr = if (consent) null else strings.consentRequiredError
        val captureErr = if (captured != null) null else strings.fingerprintRequiredError
        if (aadhaarErr != null || consentErr != null || captureErr != null) {
            _state.update {
                it.copy(
                    kycAadhaarError = aadhaarErr,
                    kycConsentError = consentErr,
                    kycBiometricError = captureErr,
                )
            }
            return
        }

        // Never keep Aadhaar in state after dispatching
        _state.update {
            it.copy(
                kycAadhaar = "",
                kycAadhaarError = null,
                kycConsentError = null,
                kycBiometricError = null,
                submittingKycBiometric = true,
            )
        }
        val profile = when (captured!!.device.id) {
            "mantra-l1" -> AppSubmitDmtKycBiometricRequestDeviceInfoProfile.MANTRA_L1
            "startek-l1" -> AppSubmitDmtKycBiometricRequestDeviceInfoProfile.STARTEK_L1
            else -> null
        }
        try {
            val verifiedSender = host.callWithIdempotencyKey(
                route = AppRoutes.appSubmitDmtKycBiometric(),
                responseSerializer = AppSubmitDmtKycBiometricResponse.serializer(),
                jsonBody = AppJson.encodeToString(
                    AppSubmitDmtKycBiometricRequest(
                        aadhaar = aadhaar,
                        consent = JsonPrimitive(true),
                        pidData = captured.result.pidData,
                        deviceInfo = AppSubmitDmtKycBiometricRequestDeviceInfo(
                            dpId = captured.result.deviceInfo.dpId,
                            rdsId = captured.result.deviceInfo.rdsId,
                            mi = captured.result.deviceInfo.mi,
                            dc = captured.result.deviceInfo.dc,
                            profile = profile,
                        ),
                        mobile = mobile,
                    ),
                ),
                idempotencyKey = UUID.randomUUID().toString(),
            ).toDmtSender()
            _state.update {
                it.copy(
                    submittingKycBiometric = false,
                    sender = verifiedSender,
                    showKyc = false,
                    kycAadhaar = "",
                    kycConsent = false,
                    kycBiometricState = BiometricCaptureState.Idle,
                    kycBiometricError = null,
                )
            }
        } catch (error: AgentCallException) {
            if (handleSessionExpiry(error)) return
            val fe = error.fieldErrors
            val aadhaarFieldErr = fe["aadhaar"]?.firstOrNull()
            val consentFieldErr = fe["consent"]?.firstOrNull()
            val bioFieldErr = fe["pidData"]?.firstOrNull()
                ?: fe["deviceInfo"]?.firstOrNull()
                ?: fe["capture"]?.firstOrNull()
            val fallbackErr = if (aadhaarFieldErr == null && consentFieldErr == null && bioFieldErr == null) {
                error.message
            } else {
                null
            }
            // A PID block is single use, so a failed attempt needs a new capture.
            _state.update {
                it.copy(
                    submittingKycBiometric = false,
                    kycBiometricState = BiometricCaptureState.Idle,
                    kycAadhaarError = aadhaarFieldErr,
                    kycConsentError = consentFieldErr,
                    kycBiometricError = bioFieldErr ?: fallbackErr,
                )
            }
        }
    }

    suspend fun proceedToBeneficiaries() {
        val sender = _state.value.sender ?: return
        if (sender.status != DmtSenderStatus.ACTIVE) return
        // The next screen loads the list; never let it open on another sender's beneficiaries.
        if (sender.mobile != beneficiariesSenderMobile) {
            _state.update { it.copy(beneficiaries = emptyList(), beneficiariesError = null) }
        }
        _lastNavEvent.value = DmtNavEvent.OpenBeneficiaries
    }

    // --- Step 2: Beneficiaries ---

    suspend fun loadBeneficiaries() {
        val mobile = _state.value.sender?.mobile ?: return
        val request = ++beneficiariesRequest
        val senderChanged = mobile != beneficiariesSenderMobile
        beneficiariesSenderMobile = mobile
        _state.update {
            it.copy(
                beneficiaries = if (senderChanged) emptyList() else it.beneficiaries,
                loadingBeneficiaries = true,
                beneficiariesError = null,
            )
        }
        try {
            val res = host.call(
                route = AppRoutes.appListDmtBeneficiaries(),
                responseSerializer = AppListDmtBeneficiariesResponse.serializer(),
                jsonBody = AppJson.encodeToString(AppListDmtBeneficiariesRequest(mobile)),
            )
            if (request != beneficiariesRequest || _state.value.sender?.mobile != mobile) return
            _state.update {
                it.copy(
                    beneficiaries = res.items,
                    loadingBeneficiaries = false,
                    beneficiariesError = null,
                )
            }
        } catch (cancelled: kotlinx.coroutines.CancellationException) {
            if (request == beneficiariesRequest) {
                _state.update { it.copy(loadingBeneficiaries = false) }
            }
            throw cancelled
        } catch (error: AgentCallException) {
            if (handleSessionExpiry(error)) return
            if (request != beneficiariesRequest || _state.value.sender?.mobile != mobile) return
            _state.update {
                it.copy(loadingBeneficiaries = false, beneficiariesError = error.message)
            }
        }
    }

    fun updateBeneficiarySearch(value: String) {
        _state.update { it.copy(beneficiarySearch = value) }
    }

    fun selectBeneficiary(item: AppListDmtBeneficiariesResponseItemsItem) {
        _state.update {
            it.copy(
                selectedBeneficiaryId = item.id,
                beneficiaryError = null,
                transferQuote = null,
                quoteError = null,
                quoteExpired = false,
            )
        }
    }

    fun validateBeneficiarySelection(): Boolean {
        if (_state.value.selectedBeneficiary == null) {
            _state.update { it.copy(beneficiaryError = strings().selectBeneficiaryError) }
            return false
        }
        _lastNavEvent.value = DmtNavEvent.OpenAmount
        return true
    }

    // Add beneficiary
    fun openAddBeneficiary() {
        _state.update {
            it.copy(
                showAddBeneficiary = true,
                addName = "",
                addAccount = "",
                addConfirmAccount = "",
                addIfsc = "",
                addFieldErrors = BeneficiaryFieldErrors(),
                ifscLookup = null,
                ifscLoading = false,
                ifscNotFound = false,
                ifscError = null,
            )
        }
    }

    fun closeAddBeneficiary() {
        if (_state.value.addingBeneficiary) return
        _state.update { it.copy(showAddBeneficiary = false) }
    }

    fun updateAddName(value: String) {
        _state.update {
            it.copy(addName = value.take(80), addFieldErrors = it.addFieldErrors.copy(name = null))
        }
    }

    fun updateAddAccount(value: String) {
        _state.update {
            it.copy(
                addAccount = value.filter { c -> c.isDigit() }.take(18),
                addFieldErrors = it.addFieldErrors.copy(accountNumber = null),
            )
        }
    }

    fun updateAddConfirmAccount(value: String) {
        _state.update {
            it.copy(
                addConfirmAccount = value.filter { c -> c.isDigit() }.take(18),
                addFieldErrors = it.addFieldErrors.copy(confirmAccountNumber = null),
            )
        }
    }

    fun updateBankSearchQuery(value: String) {
        _state.update { it.copy(bankSearchQuery = value) }
    }

    fun selectBank(bank: AppListDmtBanksResponseItemsItem) {
        val prefix = bank.ifscPrefix.uppercase()
        _state.update {
            it.copy(
                selectedBank = bank,
                addIfsc = prefix,
                addFieldErrors = it.addFieldErrors.copy(ifsc = null),
                ifscLookup = null,
                ifscNotFound = false,
                ifscError = null,
            )
        }
    }

    fun updateAddIfsc(value: String) {
        val cleaned = value.filter { it.isLetterOrDigit() }.uppercase().take(11)
        _state.update {
            it.copy(
                addIfsc = cleaned,
                addFieldErrors = it.addFieldErrors.copy(ifsc = null),
                ifscLookup = if (it.ifscLookup?.ifsc == cleaned) it.ifscLookup else null,
                ifscNotFound = false,
                ifscError = null,
            )
        }
    }

    suspend fun lookupIfsc(ifsc: String = _state.value.addIfsc) {
        if (!DmtValidation.IFSC_REGEX.matches(ifsc)) return
        _state.update { it.copy(ifscLoading = true, ifscNotFound = false, ifscError = null) }
        try {
            val res = host.call(
                route = AppRoutes.appLookupDmtIfsc(ifsc),
                responseSerializer = AppLookupDmtIfscResponse.serializer(),
            )
            _state.update {
                if (it.addIfsc == ifsc) {
                    it.copy(ifscLookup = res, ifscLoading = false, ifscNotFound = false, ifscError = null)
                } else {
                    it.copy(ifscLoading = false)
                }
            }
        } catch (cancelled: kotlinx.coroutines.CancellationException) {
            _state.update { it.copy(ifscLoading = false) }
            throw cancelled
        } catch (error: AgentCallException) {
            if (handleSessionExpiry(error)) return
            _state.update {
                if (error.status == 404) {
                    it.copy(ifscLookup = null, ifscLoading = false, ifscNotFound = true, ifscError = null)
                } else {
                    it.copy(ifscLookup = null, ifscLoading = false, ifscNotFound = false, ifscError = error.message)
                }
            }
        }
    }

    private fun validateAddDraft(): DmtBeneficiaryDraft? {
        val s = _state.value
        val errors = DmtValidation.validateBeneficiaryDraft(
            name = s.addName,
            account = s.addAccount,
            confirmAccount = s.addConfirmAccount,
            ifsc = s.addIfsc,
            ifscLookup = s.ifscLookup,
            ifscNotFound = s.ifscNotFound,
            strings = strings(),
        )
        _state.update { it.copy(addFieldErrors = errors) }
        if (errors.hasErrors) return null
        val lookup = s.ifscLookup ?: return null
        return DmtBeneficiaryDraft(
            name = s.addName.trim(),
            accountNumber = s.addAccount,
            ifsc = s.addIfsc,
            bankName = lookup.bank,
        )
    }

    suspend fun addBeneficiaryDirectly() {
        val draft = validateAddDraft() ?: return
        saveBeneficiary(draft, verificationRef = null, autoSelect = false)
    }

    suspend fun startVerifyAndAdd() {
        val draft = validateAddDraft() ?: return
        _state.update {
            it.copy(
                showAddBeneficiary = false,
                verifyDialog = DmtVerifyDialogState(draft = draft, quoteLoading = true),
            )
        }
        fetchVerifyQuote()
    }

    suspend fun startVerifyExisting(beneficiary: AppListDmtBeneficiariesResponseItemsItem) {
        _state.update {
            it.copy(
                verifyDialog = DmtVerifyDialogState(existingBeneficiary = beneficiary, quoteLoading = true),
            )
        }
        fetchVerifyQuote()
    }

    fun closeVerifyDialog() {
        if (_state.value.verifyDialog?.submitting == true) return
        _state.update { it.copy(verifyDialog = null) }
    }

    suspend fun fetchVerifyQuote() {
        val mobile = _state.value.sender?.mobile ?: return
        _state.update {
            it.copy(verifyDialog = it.verifyDialog?.copy(quoteLoading = true, quoteError = null))
        }
        try {
            val quote = host.call(
                route = AppRoutes.appQuoteDmt(),
                responseSerializer = AppQuoteDmtResponse.serializer(),
                jsonBody = AppJson.encodeToString(DmtValidation.buildVerifyQuoteRequest(mobile)),
            )
            _state.update {
                it.copy(verifyDialog = it.verifyDialog?.copy(quoteLoading = false, quote = quote, quoteError = null))
            }
        } catch (cancelled: kotlinx.coroutines.CancellationException) {
            _state.update { it.copy(verifyDialog = it.verifyDialog?.copy(quoteLoading = false)) }
            throw cancelled
        } catch (error: AgentCallException) {
            if (handleSessionExpiry(error)) return
            _state.update {
                it.copy(verifyDialog = it.verifyDialog?.copy(quoteLoading = false, quoteError = error.message))
            }
        }
    }

    suspend fun submitVerification() {
        val sender = _state.value.sender ?: return
        val dialog = _state.value.verifyDialog ?: return
        val quote = dialog.quote ?: return
        if (dialog.submitting || dialog.outcomeStatus == ReceiptStatus.PENDING ||
            dialog.outcomeStatus == ReceiptStatus.SUCCESS
        ) {
            return
        }
        val details = if (dialog.draft != null) {
            DmtValidation.buildVerifyDraftTransactionDetails(
                senderMobile = sender.mobile,
                name = dialog.draft.name,
                accountNumber = dialog.draft.accountNumber,
                ifsc = dialog.draft.ifsc,
            )
        } else {
            val existing = dialog.existingBeneficiary ?: return
            DmtValidation.buildVerifyExistingTransactionDetails(
                senderMobile = sender.mobile,
                beneficiaryId = existing.id,
            )
        }
        val action = MoneyAction(
            serviceId = "dmt",
            route = AppRoutes.appCreateTransaction(),
            title = if (dialog.isDraft) strings().verifyAndAddTpinTitle else strings().verifyAccount,
            amountPaise = quote.fee,
            buildBody = { tpin ->
                AppCreateTransactionRequest(
                    service = AppCreateTransactionRequestService.BC,
                    amount = quote.fee,
                    details = details,
                    tpin = tpin,
                )
            },
            serializer = AppCreateTransactionRequest.serializer(),
            responseSerializer = AppCreateTransactionResponse.serializer(),
            stateOf = { res ->
                when (res.state) {
                    AppCreateTransactionResponseState.SUCCESS -> TxnState.SUCCESS
                    AppCreateTransactionResponseState.PENDING -> TxnState.PENDING
                    AppCreateTransactionResponseState.FAILED,
                    AppCreateTransactionResponseState.REVERSED,
                    -> TxnState.FAILED
                }
            },
            referenceOf = { it.partnerRef ?: it.id },
            messageOf = { it.message },
            poll = { prev ->
                val latest = host.call(
                    route = AppRoutes.appGetTransaction(prev.id),
                    responseSerializer = AppGetTransactionResponse.serializer(),
                )
                prev.copy(
                    state = when (latest.state) {
                        AppGetTransactionResponseState.SUCCESS -> AppCreateTransactionResponseState.SUCCESS
                        AppGetTransactionResponseState.PENDING -> AppCreateTransactionResponseState.PENDING
                        AppGetTransactionResponseState.FAILED -> AppCreateTransactionResponseState.FAILED
                        AppGetTransactionResponseState.REVERSED -> AppCreateTransactionResponseState.REVERSED
                    },
                    partnerRef = latest.partnerRef ?: prev.partnerRef,
                    updatedAt = latest.updatedAt,
                    completedAt = latest.completedAt,
                    reversedAt = latest.reversedAt,
                    message = latest.message ?: prev.message,
                )
            },
            tpinRequired = true,
        )

        _state.update { it.copy(verifyDialog = it.verifyDialog?.copy(submitting = true, outcomeStatus = null, outcomeMessage = null)) }
        when (val outcome = host.money.submit(action)) {
            is MoneyOutcome.Success -> {
                var verifiedName: String? = null
                var verificationRef: String? = null
                try {
                    val txn = host.call(
                        route = AppRoutes.appGetTransaction(outcome.response.id),
                        responseSerializer = AppGetTransactionResponse.serializer(),
                    )
                    verifiedName = txn.dmtReceipt?.beneficiaryName
                    verificationRef = txn.dmtReceipt?.verificationRef
                } catch (error: AgentCallException) {
                    if (handleSessionExpiry(error)) return
                }
                _state.update {
                    it.copy(
                        verifyDialog = it.verifyDialog?.copy(
                            submitting = false,
                            outcomeStatus = ReceiptStatus.SUCCESS,
                            outcomeMessage = outcome.message ?: strings().accountVerified,
                            verifiedName = verifiedName,
                            verificationRef = verificationRef,
                        ),
                    )
                }
                if (!dialog.isDraft) {
                    loadBeneficiaries()
                    refreshSenderSilently()
                }
            }
            is MoneyOutcome.Pending -> {
                _state.update {
                    it.copy(
                        verifyDialog = it.verifyDialog?.copy(
                            submitting = false,
                            outcomeStatus = ReceiptStatus.PENDING,
                            outcomeMessage = outcome.message ?: strings().verificationPending,
                        ),
                    )
                }
            }
            is MoneyOutcome.Failed -> {
                _state.update {
                    it.copy(
                        verifyDialog = it.verifyDialog?.copy(
                            submitting = false,
                            outcomeStatus = ReceiptStatus.FAILED,
                            outcomeMessage = outcome.message ?: strings().verificationFailed,
                        ),
                    )
                }
            }
            MoneyOutcome.Cancelled -> {
                _state.update { it.copy(verifyDialog = it.verifyDialog?.copy(submitting = false)) }
            }
            MoneyOutcome.SessionExpired -> {
                _state.update { it.copy(verifyDialog = null) }
                host.navigator.sessionExpired()
                _lastNavEvent.value = DmtNavEvent.SessionExpired
            }
        }
    }

    suspend fun saveVerifiedDraftBeneficiary(withVerificationRef: Boolean) {
        val dialog = _state.value.verifyDialog ?: return
        val draft = dialog.draft ?: return
        val ref = if (withVerificationRef) dialog.verificationRef else null
        saveBeneficiary(draft, verificationRef = ref, autoSelect = withVerificationRef)
    }

    private suspend fun saveBeneficiary(
        draft: DmtBeneficiaryDraft,
        verificationRef: String?,
        autoSelect: Boolean,
    ) {
        val mobile = _state.value.sender?.mobile ?: return
        _state.update {
            it.copy(
                addingBeneficiary = true,
                verifyDialog = it.verifyDialog?.copy(savingBeneficiary = true),
            )
        }
        try {
            val added = host.call(
                route = AppRoutes.appAddDmtBeneficiary(),
                responseSerializer = AppListDmtBeneficiariesResponseItemsItem.serializer(),
                jsonBody = AppJson.encodeToString(
                    AppAddDmtBeneficiaryRequest(
                        name = draft.name,
                        accountNumber = draft.accountNumber,
                        ifsc = draft.ifsc,
                        verificationRef = verificationRef,
                        mobile = mobile,
                    ),
                ),
            )
            _state.update {
                it.copy(
                    addingBeneficiary = false,
                    showAddBeneficiary = false,
                    verifyDialog = null,
                    rememberedAccounts = it.rememberedAccounts + (added.id to draft.accountNumber),
                    selectedBeneficiaryId = if (autoSelect) added.id else it.selectedBeneficiaryId,
                    beneficiaryError = if (autoSelect) null else it.beneficiaryError,
                )
            }
            loadBeneficiaries()
        } catch (error: AgentCallException) {
            if (handleSessionExpiry(error)) return
            _state.update {
                it.copy(
                    addingBeneficiary = false,
                    verifyDialog = it.verifyDialog?.copy(savingBeneficiary = false, outcomeMessage = error.message),
                    outcomeDialog = if (it.verifyDialog == null) {
                        DmtOutcomeDialogState(
                            status = ReceiptStatus.FAILED,
                            title = strings().couldNotAddBeneficiaryTitle,
                            message = error.message,
                            requestId = error.requestId,
                        )
                    } else {
                        it.outcomeDialog
                    },
                )
            }
        }
    }

    fun requestDeleteBeneficiary(item: AppListDmtBeneficiariesResponseItemsItem) {
        _state.update { it.copy(deletingBeneficiary = item) }
    }

    fun cancelDeleteBeneficiary() {
        if (_state.value.deletingInProgress) return
        _state.update { it.copy(deletingBeneficiary = null) }
    }

    suspend fun confirmDeleteBeneficiary() {
        val target = _state.value.deletingBeneficiary ?: return
        _state.update { it.copy(deletingInProgress = true) }
        try {
            callNoContent(AppRoutes.appDeleteDmtBeneficiary(target.id))
            _state.update {
                it.copy(
                    deletingBeneficiary = null,
                    deletingInProgress = false,
                    selectedBeneficiaryId = if (it.selectedBeneficiaryId == target.id) null else it.selectedBeneficiaryId,
                )
            }
            loadBeneficiaries()
        } catch (error: AgentCallException) {
            if (handleSessionExpiry(error)) return
            _state.update {
                it.copy(
                    deletingBeneficiary = null,
                    deletingInProgress = false,
                    outcomeDialog = DmtOutcomeDialogState(
                        status = ReceiptStatus.FAILED,
                        title = strings().deleteFailedTitle,
                        message = error.message,
                        requestId = error.requestId,
                    ),
                )
            }
        }
    }

    // --- Step 3: Amount, Mode, Quote, Context ---

    fun updateAmountInput(value: String) {
        _state.update {
            it.copy(
                amountInput = value,
                amountError = null,
                transferQuote = null,
                quoteError = null,
                quoteExpired = false,
            )
        }
    }

    fun applyQuickAmount(rupees: Long) {
        updateAmountInput(rupees.toString())
    }

    fun selectMode(mode: DmtMode) {
        if (_state.value.mode == mode) return
        _state.update {
            it.copy(
                mode = mode,
                transferQuote = null,
                quoteError = null,
                quoteExpired = false,
            )
        }
    }

    suspend fun fetchTransferQuote(walletAvailablePaise: Long?) = try {
        quoteTransfer(walletAvailablePaise)
    } finally {
        _state.update { it.copy(quotingTransfer = false) }
    }

    private suspend fun quoteTransfer(walletAvailablePaise: Long?) {
        val sender = _state.value.sender ?: return
        val (err, paise) = DmtValidation.validateAmount(
            input = _state.value.amountInput,
            senderAvailablePaise = sender.availableLimitPaise,
            walletAvailablePaise = walletAvailablePaise,
            strings = strings(),
        )
        if (err != null || paise == null) {
            _state.update { it.copy(transferQuote = null, quotingTransfer = false, amountError = err) }
            return
        }
        _state.update { it.copy(quotingTransfer = true, quoteError = null, quoteExpired = false) }
        try {
            val quote = host.call(
                route = AppRoutes.appQuoteDmt(),
                responseSerializer = AppQuoteDmtResponse.serializer(),
                jsonBody = AppJson.encodeToString(
                    DmtValidation.buildTransferQuoteRequest(sender.mobile, paise, _state.value.mode),
                ),
            )
            _state.update {
                it.copy(quotingTransfer = false, transferQuote = quote, quoteError = null, quoteExpired = false)
            }
        } catch (error: AgentCallException) {
            if (handleSessionExpiry(error)) return
            _state.update {
                it.copy(quotingTransfer = false, transferQuote = null, quoteError = error.message)
            }
        }
    }

    suspend fun loadRecentToBeneficiary() {
        val sender = _state.value.sender ?: return
        val beneficiary = _state.value.selectedBeneficiary ?: return
        val account = _state.value.accountDisplay(beneficiary)
        val to = istTodayDate(clock())
        val from = istTodayDate(clock() - 30L * 86_400_000L)
        val path = "${AppRoutes.appListReport().path}?${encodeQuery("service" to "bc", "from" to from, "to" to to, "limit" to "50")}"
        try {
            val report = host.call(
                route = AppRoutes.appListReport(),
                responseSerializer = AppListReportResponse.serializer(),
                pathOverride = path,
            )
            val recent = report.items.filter { row ->
                row.kind == AppListReportResponseItemsItemKind.TRANSFER &&
                    row.senderMobile == sender.mobile &&
                    row.accountNumber == account &&
                    row.ifsc == beneficiary.ifsc &&
                    (row.mode == AppListReportResponseItemsItemMode.IMPS || row.mode == AppListReportResponseItemsItemMode.NEFT)
            }.take(3)
            _state.update { it.copy(recentToBeneficiary = recent) }
        } catch (_: AgentCallException) {
            // Context panel recent transfers are best-effort; do not block transfer flow
        }
    }

    fun validateAmountForConfirm(walletAvailablePaise: Long?): Boolean {
        val s = _state.value
        val sender = s.sender ?: return false
        val beneficiary = s.selectedBeneficiary ?: return false
        if (s.isCoolingDown(beneficiary.id, clock())) return false
        val (err, _) = DmtValidation.validateAmount(s.amountInput, sender.availableLimitPaise, walletAvailablePaise, strings())
        if (err != null) {
            _state.update { it.copy(amountError = err) }
            return false
        }
        val quote = s.transferQuote
        if (quote == null) {
            _state.update { it.copy(quoteError = strings().quoteRequiredError) }
            return false
        }
        if (isExpired(quote.expiresAt)) {
            _state.update { it.copy(quoteExpired = true) }
            return false
        }
        _state.update { it.copy(reviewQuote = quote, amountError = null) }
        _lastNavEvent.value = DmtNavEvent.OpenConfirm
        return true
    }

    // --- Step 4: Transfer Submit & Pending ---

    suspend fun submitTransfer() {
        val s = _state.value
        val sender = s.sender ?: return
        val beneficiary = s.selectedBeneficiary ?: return
        val quote = s.reviewQuote ?: return
        if (s.submitting) return
        if (s.isCoolingDown(beneficiary.id, clock())) return
        if (isExpired(quote.expiresAt)) {
            _state.update { it.copy(quoteExpired = true) }
            return
        }
        val action = buildTransferMoneyAction(
            senderMobile = sender.mobile,
            beneficiaryId = beneficiary.id,
            mode = s.mode,
            quote = quote,
        )
        _state.update { it.copy(submitting = true, outcomeDialog = null) }
        val outcome = host.money.submit(action)
        handleTransferOutcome(outcome, beneficiary.id, record = null)
    }

    /** Always rebuilt from the saved record: fresh TPIN, same idempotency key and fields. */
    suspend fun resumePending(record: PendingMoneyRecord? = _state.value.availablePendingRecord ?: _state.value.pending?.record) {
        if (record == null || _state.value.submitting) return
        val action = buildResumeActionFromRecord(record)
        if (action == null) {
            // The record stays: the transfer may have reached the server.
            _state.update {
                it.copy(
                    outcomeDialog = DmtOutcomeDialogState(
                        status = ReceiptStatus.FAILED,
                        title = strings().cannotResumeTitle,
                        message = strings().cannotResumeMessage,
                    ),
                )
            }
            return
        }
        _state.update {
            it.copy(
                submitting = true,
                pending = (
                    it.pending?.takeIf { pending -> pending.record == record }
                        ?: DmtPendingState(message = strings().checkingStatusMessage, record = record)
                    ).copy(
                    checking = true,
                    record = record,
                ),
            )
        }
        val outcome = host.money.resume(record, action)
        handleTransferOutcome(outcome, beneficiaryId = null, record = record)
    }

    /** Returns true once there is nothing left to check. [automatic] checks stay quiet on errors. */
    suspend fun checkPendingStatusById(transactionId: String, automatic: Boolean = false): Boolean {
        if (automatic && _state.value.pending == null) return true
        if (!automatic) _state.update { it.copy(pending = it.pending?.copy(checking = true)) }
        try {
            val latest = host.call(
                route = AppRoutes.appGetTransaction(transactionId),
                responseSerializer = AppGetTransactionResponse.serializer(),
            )
            val chunks = latest.dmtChunks.orEmpty().mapIndexed { idx, chunk -> chunk.toStatusItem(idx + 1) }
            if (chunks.size > 1) {
                _state.update {
                    it.copy(
                        submitting = false,
                        pending = it.pending?.copy(
                            transactionId = latest.id,
                            clientRef = it.pending?.clientRef ?: it.pending?.record?.idempotencyKey ?: latest.id,
                            checking = false,
                            message = latest.message ?: when (latest.state) {
                                AppGetTransactionResponseState.SUCCESS -> strings().splitCompletedMessage
                                AppGetTransactionResponseState.PENDING -> strings().splitSomePendingMessage
                                AppGetTransactionResponseState.FAILED -> strings().splitAllFailedMessage
                                AppGetTransactionResponseState.REVERSED -> strings().reversedMessage
                            },
                            chunks = chunks,
                        ),
                    )
                }
                val finished = latest.state != AppGetTransactionResponseState.PENDING &&
                    chunks.none { it.state == AppGetTransactionResponseDmtChunksItemState.PENDING }
                if (finished) clearFinishedRecord(latest.id)
                return finished
            }
            when (latest.state) {
                AppGetTransactionResponseState.SUCCESS -> {
                    clearFinishedRecord(transactionId)
                    _state.update { it.copy(pending = null, submitting = false).withoutTransferEntry() }
                    refreshSenderSilently()
                    host.navigator.completeAndOpen("dmt", "dashboard/receipt/${latest.id}")
                    _lastNavEvent.value = DmtNavEvent.OpenReceipt(latest.id)
                }
                AppGetTransactionResponseState.PENDING -> {
                    _state.update {
                        it.copy(
                            pending = it.pending?.copy(
                                checking = false,
                                message = latest.message ?: strings().stillPendingMessage,
                            ),
                        )
                    }
                }
                AppGetTransactionResponseState.FAILED,
                AppGetTransactionResponseState.REVERSED,
                -> {
                    clearFinishedRecord(transactionId)
                    _state.update {
                        it.copy(
                            pending = null,
                            outcomeDialog = DmtOutcomeDialogState(
                                status = ReceiptStatus.FAILED,
                                title = if (latest.state == AppGetTransactionResponseState.REVERSED) {
                                    strings().transferReversedTitle
                                } else {
                                    strings().transferFailedTitle
                                },
                                message = latest.message ?: strings().transferIncompleteMessage,
                                transactionId = latest.id,
                            ),
                        )
                    }
                }
            }
        } catch (error: AgentCallException) {
            if (handleSessionExpiry(error)) return true
            if (!automatic) {
                _state.update {
                    it.copy(pending = it.pending?.copy(checking = false, message = error.message))
                }
            }
            return false
        }
        return _state.value.pending == null
    }

    /** A status check by ID returned a final result: the saved payment for it is no longer needed. */
    private fun clearFinishedRecord(statusId: String) {
        val record = _state.value.pending?.takeIf { it.transactionId == statusId }?.record ?: return
        host.money.clearAfterFinalStatus(record)
        checkStoredPendingRecords()
    }

    suspend fun checkChunkStatus(chunkId: String, openReceiptOnSuccess: Boolean = false) {
        val currentPending = _state.value.pending ?: return
        val clientRef = currentPending.clientRef ?: currentPending.record?.idempotencyKey ?: return
        _state.update { st ->
            st.copy(
                pending = st.pending?.copy(
                    loadingChunkReceiptId = if (openReceiptOnSuccess) chunkId else st.pending.loadingChunkReceiptId,
                    chunks = st.pending.chunks.map { c ->
                        if (c.id == chunkId) c.copy(checking = true) else c
                    },
                ),
            )
        }
        try {
            val res = host.call(
                route = AppRoutes.appGetDmtChunk(clientRef, chunkId),
                responseSerializer = AppGetDmtChunkResponse.serializer(),
            )
            val mappedState = when (res.state) {
                AppGetDmtChunkResponseState.PENDING -> AppGetTransactionResponseDmtChunksItemState.PENDING
                AppGetDmtChunkResponseState.SUCCESS -> AppGetTransactionResponseDmtChunksItemState.SUCCESS
                AppGetDmtChunkResponseState.FAILED -> AppGetTransactionResponseDmtChunksItemState.FAILED
                AppGetDmtChunkResponseState.REVERSED -> AppGetTransactionResponseDmtChunksItemState.REVERSED
            }
            _state.update { st ->
                val targetChunk = st.pending?.chunks?.firstOrNull { it.id == chunkId }
                st.copy(
                    pending = st.pending?.copy(
                        loadingChunkReceiptId = null,
                        chunkReceipt = if (openReceiptOnSuccess && res.receipt != null) res.receipt else st.pending.chunkReceipt,
                        chunkReceiptIndex = if (openReceiptOnSuccess && res.receipt != null) targetChunk?.index else st.pending.chunkReceiptIndex,
                        chunks = st.pending.chunks.map { c ->
                            if (c.id == chunkId) {
                                c.copy(
                                    state = mappedState,
                                    message = res.message ?: c.message,
                                    completedAt = res.completedAt ?: c.completedAt,
                                    checking = false,
                                    receipt = res.receipt ?: c.receipt,
                                )
                            } else {
                                c
                            }
                        },
                    ),
                )
            }
        } catch (error: AgentCallException) {
            if (handleSessionExpiry(error)) return
            _state.update { st ->
                st.copy(
                    pending = st.pending?.copy(
                        loadingChunkReceiptId = null,
                        chunks = st.pending.chunks.map { c ->
                            if (c.id == chunkId) c.copy(checking = false) else c
                        },
                    ),
                    outcomeDialog = DmtOutcomeDialogState(
                        status = ReceiptStatus.FAILED,
                        title = strings().chunkStatusTitle,
                        message = error.message,
                        requestId = error.requestId,
                    ),
                )
            }
        }
    }

    suspend fun openChunkReceipt(chunkId: String) {
        val chunk = _state.value.pending?.chunks?.firstOrNull { it.id == chunkId } ?: return
        if (chunk.receipt != null) {
            _state.update { it.copy(pending = it.pending?.copy(chunkReceipt = chunk.receipt, chunkReceiptIndex = chunk.index)) }
        } else {
            checkChunkStatus(chunkId, openReceiptOnSuccess = true)
        }
    }

    fun dismissChunkReceipt() {
        _state.update { it.copy(pending = it.pending?.copy(chunkReceipt = null, chunkReceiptIndex = null)) }
    }

    private fun handleTransferOutcome(
        outcome: MoneyOutcome<AppCreateTransactionResponse>,
        beneficiaryId: String?,
        record: PendingMoneyRecord?,
    ) {
        // A resume that ends here drops the spinner, and a failed one may have removed the record.
        if (record != null && (outcome is MoneyOutcome.Failed || outcome == MoneyOutcome.Cancelled)) {
            _state.update { it.copy(pending = it.pending?.copy(checking = false)) }
            if (outcome is MoneyOutcome.Failed) checkStoredPendingRecords()
        }
        when (outcome) {
            is MoneyOutcome.Success -> {
                val chunks = outcome.response.dmtChunks.orEmpty().mapIndexed { idx, chunk -> chunk.toStatusItem(idx + 1) }
                if (chunks.size > 1) {
                    _state.update {
                        it.copy(
                            submitting = false,
                            availablePendingRecord = null,
                            pending = DmtPendingState(
                                transactionId = outcome.response.id,
                                clientRef = outcome.response.id,
                                message = outcome.response.message ?: strings().splitCompletedMessage,
                                checking = false,
                                record = null,
                                chunks = chunks,
                            ),
                        ).withoutTransferEntry()
                    }
                    _lastNavEvent.value = DmtNavEvent.OpenSplitResult
                } else {
                    _state.update {
                        it.copy(
                            submitting = false,
                            pending = null,
                            availablePendingRecord = null,
                        ).withoutTransferEntry()
                    }
                    host.navigator.completeAndOpen("dmt", "dashboard/receipt/${outcome.response.id}")
                    _lastNavEvent.value = DmtNavEvent.OpenReceipt(outcome.response.id)
                }
            }
            is MoneyOutcome.Pending -> {
                val msg = outcome.message
                    ?: strings().unknownOutcomeMessage
                val chunks = outcome.response?.dmtChunks.orEmpty().mapIndexed { idx, chunk -> chunk.toStatusItem(idx + 1) }
                _state.update {
                    val updatedCooldowns = if (beneficiaryId != null) {
                        it.cooldownUntilByBeneficiary + (beneficiaryId to (clock() + DmtValidation.PENDING_COOLDOWN_MS))
                    } else {
                        it.cooldownUntilByBeneficiary
                    }
                    val sent = record ?: pendingRecordsProvider().lastOrNull { r -> r.serviceId == "dmt" }
                    // A sent entry is spent: another transfer needs a new quote and review.
                    (if (record == null) it.withoutTransferEntry() else it).copy(
                        submitting = false,
                        cooldownUntilByBeneficiary = updatedCooldowns,
                        pending = DmtPendingState(
                            transactionId = outcome.response?.id,
                            clientRef = sent?.idempotencyKey ?: outcome.response?.id,
                            message = msg,
                            requestId = outcome.requestId,
                            checking = false,
                            record = sent,
                            chunks = chunks,
                        ),
                    )
                }
                _lastNavEvent.value = DmtNavEvent.OpenPending
            }
            is MoneyOutcome.Failed -> {
                val isQuoteInvalid = outcome.code == "QUOTE_INVALID"
                _state.update {
                    it.copy(
                        submitting = false,
                        quoteExpired = isQuoteInvalid || it.quoteExpired,
                        outcomeDialog = DmtOutcomeDialogState(
                            status = ReceiptStatus.FAILED,
                            title = strings().transferFailedTitle,
                            message = outcome.message ?: strings().transferIncompleteMessage,
                            requestId = outcome.requestId,
                            quoteInvalid = isQuoteInvalid,
                        ),
                    )
                }
            }
            MoneyOutcome.Cancelled -> {
                _state.update { it.copy(submitting = false) }
            }
            MoneyOutcome.SessionExpired -> {
                _state.update { it.copy(submitting = false) }
                host.navigator.sessionExpired()
                _lastNavEvent.value = DmtNavEvent.SessionExpired
            }
        }
    }

    private fun buildTransferMoneyAction(
        senderMobile: String,
        beneficiaryId: String,
        mode: DmtMode,
        quote: AppQuoteDmtResponse,
    ): MoneyAction<AppCreateTransactionRequest, AppCreateTransactionResponse> = MoneyAction(
        serviceId = "dmt",
        route = AppRoutes.appCreateTransaction(),
        title = strings().confirmMoneyTransferTitle,
        amountPaise = quote.total,
        buildBody = { tpin ->
            AppCreateTransactionRequest(
                service = AppCreateTransactionRequestService.BC,
                amount = quote.total,
                details = DmtValidation.buildTransferTransactionDetails(
                    senderMobile = senderMobile,
                    beneficiaryId = beneficiaryId,
                    mode = mode,
                    quoteRef = quote.quoteRef,
                ),
                tpin = tpin,
            )
        },
        serializer = AppCreateTransactionRequest.serializer(),
        responseSerializer = AppCreateTransactionResponse.serializer(),
        stateOf = { res ->
            when (res.state) {
                AppCreateTransactionResponseState.SUCCESS -> TxnState.SUCCESS
                AppCreateTransactionResponseState.PENDING -> TxnState.PENDING
                AppCreateTransactionResponseState.FAILED,
                AppCreateTransactionResponseState.REVERSED,
                -> TxnState.FAILED
            }
        },
        referenceOf = { it.partnerRef ?: it.id },
        messageOf = { it.message },
        poll = { prev ->
            val latest = host.call(
                route = AppRoutes.appGetTransaction(prev.id),
                responseSerializer = AppGetTransactionResponse.serializer(),
            )
            prev.copy(
                state = when (latest.state) {
                    AppGetTransactionResponseState.SUCCESS -> AppCreateTransactionResponseState.SUCCESS
                    AppGetTransactionResponseState.PENDING -> AppCreateTransactionResponseState.PENDING
                    AppGetTransactionResponseState.FAILED -> AppCreateTransactionResponseState.FAILED
                    AppGetTransactionResponseState.REVERSED -> AppCreateTransactionResponseState.REVERSED
                },
                partnerRef = latest.partnerRef ?: prev.partnerRef,
                updatedAt = latest.updatedAt,
                completedAt = latest.completedAt,
                reversedAt = latest.reversedAt,
                message = latest.message ?: prev.message,
            )
        },
        tpinRequired = true,
    )

    private fun buildResumeActionFromRecord(
        record: PendingMoneyRecord,
    ): MoneyAction<AppCreateTransactionRequest, AppCreateTransactionResponse>? = try {
        val base = AppJson.decodeFromString(AppCreateTransactionRequest.serializer(), record.bodyWithoutTpinJson)
        MoneyAction(
            serviceId = "dmt",
            route = AppRoutes.appCreateTransaction(),
            title = strings().confirmMoneyTransferTitle,
            amountPaise = base.amount,
            buildBody = { tpin -> base.copy(tpin = tpin) },
            serializer = AppCreateTransactionRequest.serializer(),
            responseSerializer = AppCreateTransactionResponse.serializer(),
            stateOf = { res ->
                when (res.state) {
                    AppCreateTransactionResponseState.SUCCESS -> TxnState.SUCCESS
                    AppCreateTransactionResponseState.PENDING -> TxnState.PENDING
                    AppCreateTransactionResponseState.FAILED,
                    AppCreateTransactionResponseState.REVERSED,
                    -> TxnState.FAILED
                }
            },
            referenceOf = { it.partnerRef ?: it.id },
            messageOf = { it.message },
            tpinRequired = true,
        )
    } catch (_: Exception) {
        null
    }

    private suspend fun refreshSenderSilently() {
        val mobile = _state.value.sender?.mobile ?: return
        try {
            val res = host.call(
                route = AppRoutes.appGetDmtSender(),
                responseSerializer = AppGetDmtSenderResponse.serializer(),
                jsonBody = AppJson.encodeToString(AppGetDmtSenderRequest(mobile)),
            ).toDmtSender()
            _state.update { it.copy(sender = res) }
        } catch (_: AgentCallException) {
        }
    }

    private suspend fun callNoContent(route: com.application.rdagent.common.api.generated.AppRoute) {
        val headers = host.session.authHeaders()
            ?: throw AgentCallException("SESSION_EXPIRED", strings().sessionExpiredMessage, null, 401)
        val response = try {
            host.transport.delete(route.path, null, route.requiresAuth, headers)
        } catch (error: KitError) {
            throw AgentCallException(
                error.code,
                error.message,
                error.requestId,
                null,
            )
        }
        if (response.status >= 400) {
            val problem = parseProblem(response.bodyText)
            throw AgentCallException(
                problem?.code ?: "HTTP_${response.status}",
                problem?.detail ?: strings().requestFailedMessage,
                problem?.requestId ?: response.requestId,
                response.status,
            )
        }
    }

    private fun parseProblem(text: String?): AppProblem? = try {
        if (text.isNullOrBlank()) null else AppJson.decodeFromString(AppProblem.serializer(), text)
    } catch (_: Exception) {
        null
    }

    private fun isExpired(expiresAt: String): Boolean = try {
        Instant.parse(expiresAt).toEpochMilli() <= clock()
    } catch (_: Exception) {
        false
    }

    private fun handleSessionExpiry(error: AgentCallException): Boolean {
        if (!error.isSessionExpired) return false
        host.navigator.sessionExpired()
        _lastNavEvent.value = DmtNavEvent.SessionExpired
        return true
    }
}

private fun AppCreateTransactionResponseDmtChunksItem.toStatusItem(index: Int): DmtChunkStatusItem =
    DmtChunkStatusItem(
        id = id,
        index = index,
        amountPaise = amount,
        feePaise = fee,
        reference = reference,
        state = when (state) {
            AppCreateTransactionResponseDmtChunksItemState.PENDING -> AppGetTransactionResponseDmtChunksItemState.PENDING
            AppCreateTransactionResponseDmtChunksItemState.SUCCESS -> AppGetTransactionResponseDmtChunksItemState.SUCCESS
            AppCreateTransactionResponseDmtChunksItemState.FAILED -> AppGetTransactionResponseDmtChunksItemState.FAILED
            AppCreateTransactionResponseDmtChunksItemState.REVERSED -> AppGetTransactionResponseDmtChunksItemState.REVERSED
        },
        message = message,
        completedAt = completedAt,
    )

private fun AppGetTransactionResponseDmtChunksItem.toStatusItem(index: Int): DmtChunkStatusItem =
    DmtChunkStatusItem(
        id = id,
        index = index,
        amountPaise = amount,
        feePaise = fee,
        reference = reference,
        state = state,
        message = message,
        completedAt = completedAt,
    )
