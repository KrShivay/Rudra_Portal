package com.application.rdagent.pg

import android.content.Context
import android.content.Intent
import androidx.core.content.FileProvider
import com.application.rdagent.common.AgentHost
import com.application.rdagent.common.api.generated.AppListPgPaymentsResponse
import com.application.rdagent.common.api.generated.AppListPgPaymentsResponseItemsItemStatus
import com.application.rdagent.common.api.generated.AppAddPgAccountRequest
import com.application.rdagent.common.api.generated.AppAddPgAccountResponse
import com.application.rdagent.common.api.generated.AppAddPgCustomerAccountRequest
import com.application.rdagent.common.api.generated.AppAddPgCustomerAccountResponse
import com.application.rdagent.common.api.generated.AppCreatePgSessionRequest
import com.application.rdagent.common.api.generated.AppCreatePgSessionResponse
import com.application.rdagent.common.api.generated.AppCreatePgSessionResponseStatus
import com.application.rdagent.common.api.generated.AppCreatePgSettlementRequest
import com.application.rdagent.common.api.generated.AppCreatePgSettlementResponse
import com.application.rdagent.common.api.generated.AppGetPgConfigResponse
import com.application.rdagent.common.api.generated.AppGetPgConfigResponseCategoriesItemId
import com.application.rdagent.common.api.generated.AppGetPgCustomerKycResponse
import com.application.rdagent.common.api.generated.AppGetPgCustomerKycResponseStatus
import com.application.rdagent.common.api.generated.AppGetPgPaymentResponse
import com.application.rdagent.common.api.generated.AppGetPgPaymentResponseStatus
import com.application.rdagent.common.api.generated.AppGetPgReportResponse
import com.application.rdagent.common.api.generated.AppGetPgReportResponseActionsItemActionsItem
import com.application.rdagent.common.api.generated.AppGetPgStatsResponse
import com.application.rdagent.common.api.generated.AppGetPgWalletResponse
import com.application.rdagent.common.api.generated.AppListPgAccountsResponse
import com.application.rdagent.common.api.generated.AppListPgAccountsResponseItemsItem
import com.application.rdagent.common.api.generated.AppListPgAccountsResponseItemsItemStatus
import com.application.rdagent.common.api.generated.AppListPgCustomerAccountsResponse
import com.application.rdagent.common.api.generated.AppListPgCustomerAccountsResponseItemsItemStatus
import com.application.rdagent.common.api.generated.AppListPgReportsResponse
import com.application.rdagent.common.api.generated.AppLookupPgBinResponse
import com.application.rdagent.common.api.generated.AppLookupPgCustomerResponse
import com.application.rdagent.common.api.generated.AppLookupPgCustomerResponseStatus
import com.application.rdagent.common.api.generated.AppLookupPgIfscResponse
import com.application.rdagent.common.api.generated.AppQuotePgRequest
import com.application.rdagent.common.api.generated.AppQuotePgResponse
import com.application.rdagent.common.api.generated.AppQuotePgSettlementResponse
import com.application.rdagent.common.api.generated.AppRoutes
import com.application.rdagent.common.api.generated.AppSendPgCustomerOtpRequest
import com.application.rdagent.common.api.generated.AppSendPgCustomerOtpResponse
import com.application.rdagent.common.api.generated.AppSetPgAccountStatusRequest
import com.application.rdagent.common.api.generated.AppSetPgAccountStatusResponse
import com.application.rdagent.common.api.generated.AppSetPgAccountStatusResponseStatus
import com.application.rdagent.common.api.generated.AppStartPgCustomerKycResponse
import com.application.rdagent.common.api.generated.AppUpdatePgCustomerProfileResponse
import com.application.rdagent.common.api.generated.AppUpdatePgCustomerProfileResponseStatus
import com.application.rdagent.common.api.generated.AppVerifyPgAccountResponse
import com.application.rdagent.common.api.generated.AppVerifyPgBankAccountResponse
import com.application.rdagent.common.api.generated.AppVerifyPgCustomerBankAccountResponse
import com.application.rdagent.common.api.generated.AppVerifyPgCustomerOtpResponse
import com.application.rdagent.common.api.generated.AppVerifyPgCustomerOtpResponseCustomerStatus
import com.application.rdagent.common.money.PendingStatusPoller
import com.application.rdagent.common.money.MoneyAction
import com.application.rdagent.common.money.MoneyOutcome
import com.application.rdagent.common.money.PendingMoneyRecord
import com.application.rdagent.common.money.TxnState
import com.application.rdagent.common.net.AgentCallException
import com.application.rdagent.common.net.AppJson
import com.application.rdagent.common.net.call
import com.application.rdagent.common.ui.ReceiptStatus
import com.application.rdagent.common.ui.formatRupees
import java.io.File
import java.net.URLEncoder
import java.util.UUID
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.serialization.encodeToString

class PgViewModel(
    private val host: AgentHost,
    private val pendingRecordsProvider: () -> List<PendingMoneyRecord> = { host.money.pendingRecords("pg") },
) {
    private val _state = MutableStateFlow(PgUiState())
    val state: StateFlow<PgUiState> = _state.asStateFlow()

    private val _lastNavEvent = MutableStateFlow<PgNavEvent?>(null)
    val lastNavEvent: StateFlow<PgNavEvent?> = _lastNavEvent.asStateFlow()

    fun consumeNavEvent() {
        _lastNavEvent.value = null
    }

    /** Idempotency keys of sent payments that were still pending, by payment ID. */
    private val pendingKeys = mutableMapOf<String, String>()
    private val pollers = mutableMapOf<String, PendingStatusPoller>()
    private var todayRequest = 0

    /** One poller per payment: it keeps checking until the status is final. */
    fun pendingPoller(paymentId: String): PendingStatusPoller = pollers.getOrPut(paymentId) {
        PendingStatusPoller(maxDelayMillis = 30_000L, maxAutomaticChecks = Int.MAX_VALUE)
    }

    private fun clearFinishedRecord(paymentId: String) {
        val key = pendingKeys.remove(paymentId) ?: return
        val record = pendingRecordsProvider().firstOrNull { it.idempotencyKey == key } ?: return
        host.money.clearAfterFinalStatus(record)
        checkStoredPendingRecords()
    }

    fun checkStoredPendingRecords() {
        val pending = pendingRecordsProvider().firstOrNull { it.serviceId == "pg" }
        _state.update { it.copy(availablePendingRecord = pending) }
    }

    fun dismissPendingBanner() {
        _state.update { it.copy(availablePendingRecord = null) }
    }

    fun dismissOutcomeDialog() {
        _state.update { it.copy(outcomeDialog = null) }
    }

    fun updateWalletBalanceFromTransfer(balancePaise: Long) {
        _state.update { it.copy(pgWalletBalancePaise = balancePaise) }
    }

    suspend fun loadInitial() {
        _state.update { it.copy(loadingInitial = true, initialError = null) }
        try {
            val config = host.call(
                route = AppRoutes.appGetPgConfig(),
                responseSerializer = AppGetPgConfigResponse.serializer(),
            )
            val wallet = runCatching {
                host.call(
                    route = AppRoutes.appGetPgWallet(),
                    responseSerializer = AppGetPgWalletResponse.serializer(),
                )
            }.getOrNull()
            val accounts = host.call(
                route = AppRoutes.appListPgAccounts(),
                responseSerializer = AppListPgAccountsResponse.serializer(),
            )
            val statsPeriod = _state.value.statsPeriod
            val stats = runCatching {
                host.call(
                    route = AppRoutes.appGetPgStats(),
                    responseSerializer = AppGetPgStatsResponse.serializer(),
                    pathOverride = "${AppRoutes.appGetPgStats().path}?period=${statsPeriod.apiValue}",
                )
            }.getOrNull()
            _state.update { cur ->
                val defaultCat = cur.selectedCategory ?: config.categories.firstOrNull()?.id
                val defaultSettleAcct = cur.settleAccountId
                    ?: accounts.items.firstOrNull { it.status == AppListPgAccountsResponseItemsItemStatus.ACTIVE }?.id
                cur.copy(
                    config = config,
                    pgWalletBalancePaise = wallet?.balance ?: cur.pgWalletBalancePaise,
                    accounts = accounts.items,
                    stats = stats,
                    selectedCategory = defaultCat,
                    settleAccountId = defaultSettleAcct,
                    loadingInitial = false,
                    initialError = null,
                )
            }
        } catch (cancelled: kotlinx.coroutines.CancellationException) {
            _state.update { it.copy(loadingInitial = false) }
            throw cancelled
        } catch (error: AgentCallException) {
            if (handleSessionExpired(error)) return
            _state.update { it.copy(loadingInitial = false, initialError = error.message) }
        }
    }

    suspend fun refreshWallet() {
        _state.update { it.copy(pgWalletLoading = true) }
        try {
            val wallet = host.call(
                route = AppRoutes.appGetPgWallet(),
                responseSerializer = AppGetPgWalletResponse.serializer(),
            )
            _state.update { it.copy(pgWalletBalancePaise = wallet.balance, pgWalletLoading = false) }
        } catch (cancelled: kotlinx.coroutines.CancellationException) {
            _state.update { it.copy(pgWalletLoading = false) }
            throw cancelled
        } catch (error: AgentCallException) {
            if (handleSessionExpired(error)) return
            _state.update { it.copy(pgWalletLoading = false) }
        }
    }

    suspend fun selectStatsPeriod(period: PgStatsPeriod) {
        _state.update { it.copy(statsPeriod = period, statsLoading = true) }
        try {
            val stats = host.call(
                route = AppRoutes.appGetPgStats(),
                responseSerializer = AppGetPgStatsResponse.serializer(),
                pathOverride = "${AppRoutes.appGetPgStats().path}?period=${period.apiValue}",
            )
            _state.update { it.copy(stats = stats, statsLoading = false) }
        } catch (cancelled: kotlinx.coroutines.CancellationException) {
            _state.update { it.copy(statsLoading = false) }
            throw cancelled
        } catch (error: AgentCallException) {
            if (handleSessionExpired(error)) return
            _state.update { it.copy(statsLoading = false) }
        }
    }

    fun selectMode(mode: PgMode) {
        _state.update {
            it.copy(
                mode = mode,
                method = if (mode == PgMode.SETTLE_NOW) PgMethod.CARD else it.method,
                quote = null,
                paymentOtpRef = null,
                paymentOtpInput = "",
                paymentOtpVerifiedRef = null,
                activeSessionIdempotencyKey = null,
                fieldErrors = PgFieldErrors(),
            )
        }
    }

    fun selectMethod(method: PgMethod) {
        _state.update {
            it.copy(
                method = if (it.mode == PgMode.SETTLE_NOW) PgMethod.CARD else method,
                binInput = "",
                last4Input = "",
                cardInfo = null,
                quote = null,
                activeSessionIdempotencyKey = null,
                fieldErrors = it.fieldErrors.copy(bin = null, last4 = null),
            )
        }
    }

    fun selectCategory(category: AppGetPgConfigResponseCategoriesItemId) {
        _state.update {
            it.copy(
                selectedCategory = category,
                quote = null,
                activeSessionIdempotencyKey = null,
                fieldErrors = it.fieldErrors.copy(category = null, amount = null),
            )
        }
    }

    fun updateBin(bin: String) {
        val cleaned = bin.filter { it.isDigit() }.take(6)
        _state.update {
            it.copy(
                binInput = cleaned,
                cardInfo = null,
                quote = null,
                activeSessionIdempotencyKey = null,
                fieldErrors = it.fieldErrors.copy(bin = null),
            )
        }
    }

    fun updateLast4(last4: String) {
        val cleaned = last4.filter { it.isDigit() }.take(4)
        _state.update {
            it.copy(
                last4Input = cleaned,
                quote = null,
                activeSessionIdempotencyKey = null,
                fieldErrors = it.fieldErrors.copy(last4 = null),
            )
        }
    }

    fun updatePayerMobile(mobile: String) {
        val cleaned = mobile.filter { it.isDigit() }.take(10)
        _state.update {
            it.copy(
                payerMobileInput = cleaned,
                activeSessionIdempotencyKey = null,
                fieldErrors = it.fieldErrors.copy(payerMobile = null),
            )
        }
    }

    fun updateAmountInput(input: String) {
        _state.update {
            it.copy(
                amountInput = input,
                quote = null,
                activeSessionIdempotencyKey = null,
                fieldErrors = it.fieldErrors.copy(amount = null),
            )
        }
    }

    fun selectSuggestedAmount(paise: Long) {
        val rupees = if (paise % 100L == 0L) (paise / 100L).toString() else String.format("%.2f", paise / 100.0)
        updateAmountInput(rupees)
    }

    // Settle Now: Customer onboarding
    fun updateCustomerMobile(mobile: String) {
        val cleaned = mobile.filter { it.isDigit() }.take(10)
        _state.update {
            it.copy(
                customerMobileInput = cleaned,
                fieldErrors = it.fieldErrors.copy(customerMobile = null),
            )
        }
    }

    fun changeCustomer() {
        _state.update {
            it.copy(
                customer = null,
                onboardingOtpRef = null,
                onboardingOtpInput = "",
                customerEmailInput = "",
                customerAccounts = emptyList(),
                selectedCustomerAccountId = null,
                paymentOtpRef = null,
                paymentOtpInput = "",
                paymentOtpVerifiedRef = null,
                quote = null,
                activeSessionIdempotencyKey = null,
                fieldErrors = PgFieldErrors(),
            )
        }
    }

    suspend fun lookupCustomer(strings: PgMessageSet = PgStrings.en) {
        val mobile = _state.value.customerMobileInput
        if (!PgValidation.validMobile(mobile)) {
            _state.update {
                it.copy(
                    fieldErrors = it.fieldErrors.copy(customerMobile = strings.mobileInvalid),
                    validationErrorTick = it.validationErrorTick + 1,
                )
            }
            return
        }
        _state.update { it.copy(lookingUpCustomer = true, fieldErrors = it.fieldErrors.copy(customerMobile = null)) }
        try {
            val res = host.call(
                route = AppRoutes.appLookupPgCustomer(),
                responseSerializer = AppLookupPgCustomerResponse.serializer(),
                jsonBody = AppJson.encodeToString(PgRequestBuilders.buildLookupCustomerRequest(mobile)),
            )
            _state.update {
                it.copy(
                    lookingUpCustomer = false,
                    customer = res,
                    customerEmailInput = res.email.orEmpty(),
                    onboardingOtpRef = null,
                    onboardingOtpInput = "",
                    customerAccounts = emptyList(),
                    selectedCustomerAccountId = null,
                )
            }
            if (res.isVerified()) {
                loadCustomerAccounts(res.id)
            }
        } catch (error: AgentCallException) {
            if (handleSessionExpired(error)) return
            val mapped = PgValidation.mapServerFieldErrors(error.fieldErrors, strings)
            _state.update {
                it.copy(
                    lookingUpCustomer = false,
                    fieldErrors = if (mapped.customerMobile != null) it.fieldErrors.copy(customerMobile = mapped.customerMobile) else it.fieldErrors,
                    outcomeDialog = if (mapped.customerMobile == null) PgOutcomeDialogState(
                        status = ReceiptStatus.FAILED,
                        title = strings.lookupFailedTitle,
                        message = error.message,
                        requestId = error.requestId,
                    ) else null,
                )
            }
        }
    }

    suspend fun sendOnboardingOtp(strings: PgMessageSet = PgStrings.en) {
        val customer = _state.value.customer ?: return
        _state.update { it.copy(sendingOnboardingOtp = true, fieldErrors = it.fieldErrors.copy(customerOtp = null)) }
        try {
            val res = host.call(
                route = AppRoutes.appSendPgCustomerOtp(customer.id),
                responseSerializer = AppSendPgCustomerOtpResponse.serializer(),
                jsonBody = AppJson.encodeToString(AppSendPgCustomerOtpRequest.serializer(), PgRequestBuilders.buildSendOnboardingOtpRequest()),
            )
            _state.update {
                it.copy(
                    sendingOnboardingOtp = false,
                    onboardingOtpRef = res.otpRef,
                    onboardingOtpInput = "",
                )
            }
        } catch (error: AgentCallException) {
            if (handleSessionExpired(error)) return
            _state.update {
                it.copy(
                    sendingOnboardingOtp = false,
                    outcomeDialog = PgOutcomeDialogState(ReceiptStatus.FAILED, strings.lookupFailedTitle, error.message, error.requestId),
                )
            }
        }
    }

    fun updateOnboardingOtp(value: String) {
        _state.update {
            it.copy(
                onboardingOtpInput = value.filter { ch -> ch.isDigit() }.take(6),
                fieldErrors = it.fieldErrors.copy(customerOtp = null),
            )
        }
    }

    suspend fun verifyOnboardingOtp(strings: PgMessageSet = PgStrings.en) {
        val s = _state.value
        val customer = s.customer ?: return
        val otpRef = s.onboardingOtpRef ?: return
        if (!PgValidation.validOtp(s.onboardingOtpInput)) {
            _state.update {
                it.copy(
                    fieldErrors = it.fieldErrors.copy(customerOtp = strings.otpInvalid),
                    validationErrorTick = it.validationErrorTick + 1,
                )
            }
            return
        }
        _state.update { it.copy(verifyingOnboardingOtp = true, fieldErrors = it.fieldErrors.copy(customerOtp = null)) }
        try {
            val res = host.call(
                route = AppRoutes.appVerifyPgCustomerOtp(customer.id),
                responseSerializer = AppVerifyPgCustomerOtpResponse.serializer(),
                jsonBody = AppJson.encodeToString(PgRequestBuilders.buildVerifyCustomerOtpRequest(otpRef, s.onboardingOtpInput)),
            )
            val updated = AppLookupPgCustomerResponse(
                id = res.customer.id,
                mobile = res.customer.mobile,
                status = when (res.customer.status) {
                    AppVerifyPgCustomerOtpResponseCustomerStatus.VERIFIED -> AppLookupPgCustomerResponseStatus.VERIFIED
                    AppVerifyPgCustomerOtpResponseCustomerStatus.OTP_REQUIRED -> AppLookupPgCustomerResponseStatus.OTP_REQUIRED
                    AppVerifyPgCustomerOtpResponseCustomerStatus.KYC_REQUIRED -> AppLookupPgCustomerResponseStatus.KYC_REQUIRED
                },
                name = res.customer.name,
                email = res.customer.email,
                digiLockerVerified = res.customer.digiLockerVerified,
            )
            _state.update {
                it.copy(
                    verifyingOnboardingOtp = false,
                    customer = updated,
                    onboardingOtpRef = null,
                    onboardingOtpInput = "",
                )
            }
            if (updated.isVerified()) {
                loadCustomerAccounts(updated.id)
            }
        } catch (error: AgentCallException) {
            if (handleSessionExpired(error)) return
            val mapped = PgValidation.mapServerFieldErrors(error.fieldErrors, strings)
            _state.update {
                it.copy(
                    verifyingOnboardingOtp = false,
                    fieldErrors = it.fieldErrors.copy(customerOtp = mapped.customerOtp ?: error.message),
                )
            }
        }
    }

    suspend fun startCustomerKyc(strings: PgMessageSet = PgStrings.en) {
        val customer = _state.value.customer ?: return
        _state.update { it.copy(startingKyc = true) }
        try {
            val res = host.call(
                route = AppRoutes.appStartPgCustomerKyc(customer.id),
                responseSerializer = AppStartPgCustomerKycResponse.serializer(),
            )
            _state.update {
                it.copy(
                    startingKyc = false,
                    hostedKind = PgHostedKind.DIGILOCKER,
                    hostedUrl = res.redirectUrl,
                    hostedRequestId = null,
                )
            }
            _lastNavEvent.value = PgNavEvent.OpenHosted
        } catch (error: AgentCallException) {
            if (handleSessionExpired(error)) return
            _state.update {
                it.copy(
                    startingKyc = false,
                    outcomeDialog = PgOutcomeDialogState(ReceiptStatus.FAILED, strings.lookupFailedTitle, error.message, error.requestId),
                )
            }
        }
    }

    suspend fun checkCustomerKycStatus(customerIdOverride: String? = null, strings: PgMessageSet = PgStrings.en) {
        val id = customerIdOverride ?: _state.value.customer?.id ?: return
        _state.update { it.copy(checkingKyc = true) }
        try {
            val res = host.call(
                route = AppRoutes.appGetPgCustomerKyc(id),
                responseSerializer = AppGetPgCustomerKycResponse.serializer(),
            )
            val updated = AppLookupPgCustomerResponse(
                id = res.id,
                mobile = res.mobile,
                status = when (res.status) {
                    AppGetPgCustomerKycResponseStatus.VERIFIED -> AppLookupPgCustomerResponseStatus.VERIFIED
                    AppGetPgCustomerKycResponseStatus.OTP_REQUIRED -> AppLookupPgCustomerResponseStatus.OTP_REQUIRED
                    AppGetPgCustomerKycResponseStatus.KYC_REQUIRED -> AppLookupPgCustomerResponseStatus.KYC_REQUIRED
                },
                name = res.name,
                email = res.email,
                digiLockerVerified = res.digiLockerVerified,
            )
            _state.update {
                it.copy(
                    checkingKyc = false,
                    customer = updated,
                    customerEmailInput = updated.email ?: it.customerEmailInput,
                )
            }
            if (updated.isVerified()) {
                loadCustomerAccounts(updated.id)
            }
        } catch (error: AgentCallException) {
            if (handleSessionExpired(error)) return
            _state.update {
                it.copy(
                    checkingKyc = false,
                    outcomeDialog = PgOutcomeDialogState(ReceiptStatus.FAILED, strings.lookupFailedTitle, error.message, error.requestId),
                )
            }
        }
    }

    fun updateCustomerEmailInput(email: String) {
        _state.update {
            it.copy(
                customerEmailInput = email.take(254),
                fieldErrors = it.fieldErrors.copy(customerEmail = null),
            )
        }
    }

    suspend fun saveCustomerEmail(strings: PgMessageSet = PgStrings.en) {
        val s = _state.value
        val customer = s.customer ?: return
        val email = s.customerEmailInput.trim()
        if (email.isEmpty() || !PgValidation.validEmail(email)) {
            _state.update {
                it.copy(
                    fieldErrors = it.fieldErrors.copy(customerEmail = if (email.isEmpty()) strings.emailRequired else strings.emailInvalid),
                    validationErrorTick = it.validationErrorTick + 1,
                )
            }
            return
        }
        _state.update { it.copy(savingEmail = true, fieldErrors = it.fieldErrors.copy(customerEmail = null)) }
        try {
            val res = host.call(
                route = AppRoutes.appUpdatePgCustomerProfile(customer.id),
                responseSerializer = AppUpdatePgCustomerProfileResponse.serializer(),
                jsonBody = AppJson.encodeToString(PgRequestBuilders.buildUpdateCustomerProfileRequest(email)),
            )
            val updated = AppLookupPgCustomerResponse(
                id = res.id,
                mobile = res.mobile,
                status = when (res.status) {
                    AppUpdatePgCustomerProfileResponseStatus.VERIFIED -> AppLookupPgCustomerResponseStatus.VERIFIED
                    AppUpdatePgCustomerProfileResponseStatus.OTP_REQUIRED -> AppLookupPgCustomerResponseStatus.OTP_REQUIRED
                    AppUpdatePgCustomerProfileResponseStatus.KYC_REQUIRED -> AppLookupPgCustomerResponseStatus.KYC_REQUIRED
                },
                name = res.name,
                email = res.email,
                digiLockerVerified = res.digiLockerVerified,
            )
            _state.update { it.copy(savingEmail = false, customer = updated, customerEmailInput = updated.email.orEmpty()) }
        } catch (error: AgentCallException) {
            if (handleSessionExpired(error)) return
            val mapped = PgValidation.mapServerFieldErrors(error.fieldErrors, strings)
            _state.update {
                it.copy(
                    savingEmail = false,
                    fieldErrors = it.fieldErrors.copy(customerEmail = mapped.customerEmail ?: error.message),
                )
            }
        }
    }

    suspend fun loadCustomerAccounts(customerId: String) {
        _state.update { it.copy(loadingCustomerAccounts = true) }
        try {
            val res = host.call(
                route = AppRoutes.appListPgCustomerAccounts(customerId),
                responseSerializer = AppListPgCustomerAccountsResponse.serializer(),
            )
            _state.update { cur ->
                val selected = cur.selectedCustomerAccountId?.takeIf { id -> res.items.any { it.id == id && it.status == AppListPgCustomerAccountsResponseItemsItemStatus.ACTIVE } }
                    ?: res.items.firstOrNull { it.status == AppListPgCustomerAccountsResponseItemsItemStatus.ACTIVE }?.id
                cur.copy(
                    loadingCustomerAccounts = false,
                    customerAccounts = res.items,
                    selectedCustomerAccountId = selected,
                )
            }
        } catch (cancelled: kotlinx.coroutines.CancellationException) {
            _state.update { it.copy(loadingCustomerAccounts = false) }
            throw cancelled
        } catch (error: AgentCallException) {
            if (handleSessionExpired(error)) return
            _state.update { it.copy(loadingCustomerAccounts = false) }
        }
    }

    fun selectCustomerAccount(accountId: String) {
        _state.update {
            it.copy(
                selectedCustomerAccountId = accountId,
                fieldErrors = it.fieldErrors.copy(customerAccount = null),
            )
        }
    }

    // Quote & Continue to Confirm
    suspend fun requestQuote(strings: PgMessageSet = PgStrings.en) {
        val current = _state.value
        val config = current.config ?: return
        val effectiveMethod = if (current.mode == PgMode.SETTLE_NOW) PgMethod.CARD else current.method

        // Validate ALL fields at once
        var customerMobileErr: String? = null
        var customerEmailErr: String? = null
        var customerAccountErr: String? = null
        var payerMobileErr: String? = null

        if (current.mode == PgMode.SETTLE_NOW) {
            val cust = current.customer
            if (cust == null || !cust.isVerified()) {
                customerMobileErr = strings.mobileRequired
            } else {
                if (cust.email.isNullOrBlank()) customerEmailErr = strings.emailRequired
                val activeCustAccts = current.customerAccounts.filter { it.status == AppListPgCustomerAccountsResponseItemsItemStatus.ACTIVE }
                if (activeCustAccts.none { it.id == current.selectedCustomerAccountId }) {
                    customerAccountErr = strings.accountRequired
                }
            }
        } else {
            if (!PgValidation.validMobile(current.payerMobileInput)) {
                payerMobileErr = if (current.payerMobileInput.isBlank()) strings.mobileRequired else strings.mobileInvalid
            }
        }

        val categoryErr = if (current.selectedCategory == null) strings.categoryRequired else null
        val binErr = if (effectiveMethod == PgMethod.CARD && !PgValidation.validBin(current.binInput)) strings.binInvalid else null
        val last4Err = if (effectiveMethod == PgMethod.CARD && !PgValidation.validLast4(current.last4Input)) strings.last4Invalid else null
        val minPaise = current.effectiveMinAmountPaise()
        val maxPaise = current.effectiveMaxAmountPaise()
        val amountPaise = PgValidation.parseRupeesToPaise(current.amountInput)
        val amountErr = if (amountPaise == null || amountPaise < minPaise || amountPaise > maxPaise) {
            "${strings.amountInvalid} (${formatRupees(minPaise)} – ${formatRupees(maxPaise)})"
        } else null

        val allErrors = PgFieldErrors(
            customerMobile = customerMobileErr,
            customerEmail = customerEmailErr,
            customerAccount = customerAccountErr,
            payerMobile = payerMobileErr,
            category = categoryErr,
            bin = binErr,
            last4 = last4Err,
            amount = amountErr,
        )
        if (listOfNotNull(customerMobileErr, customerEmailErr, customerAccountErr, payerMobileErr, categoryErr, binErr, last4Err, amountErr).isNotEmpty()) {
            _state.update {
                it.copy(
                    fieldErrors = allErrors,
                    validationErrorTick = it.validationErrorTick + 1,
                )
            }
            return
        }

        _state.update { it.copy(quoting = true, fieldErrors = PgFieldErrors()) }
        try {
            val cardInfo = if (effectiveMethod == PgMethod.CARD) {
                current.cardInfo ?: host.call(
                    route = AppRoutes.appLookupPgBin(),
                    responseSerializer = AppLookupPgBinResponse.serializer(),
                    jsonBody = AppJson.encodeToString(PgRequestBuilders.buildBinRequest(current.binInput)),
                )
            } else null

            val req = PgRequestBuilders.buildQuoteRequest(
                method = effectiveMethod,
                category = current.selectedCategory,
                bin = current.binInput,
                last4 = current.last4Input,
                amountPaise = amountPaise!!,
            )
            val quote = host.call(
                route = AppRoutes.appQuotePg(),
                responseSerializer = AppQuotePgResponse.serializer(),
                jsonBody = AppJson.encodeToString(AppQuotePgRequest.serializer(), req),
            )
            _state.update {
                it.copy(
                    quoting = false,
                    cardInfo = cardInfo,
                    quote = quote,
                    paymentOtpRef = null,
                    paymentOtpInput = "",
                    paymentOtpVerifiedRef = null,
                )
            }
            _lastNavEvent.value = PgNavEvent.OpenConfirm
        } catch (error: AgentCallException) {
            if (handleSessionExpired(error)) return
            val mapped = PgValidation.mapServerFieldErrors(error.fieldErrors, strings)
            val hasFieldError = listOfNotNull(mapped.bin, mapped.last4, mapped.category, mapped.amount).isNotEmpty()
            _state.update {
                it.copy(
                    quoting = false,
                    fieldErrors = if (hasFieldError) mapped else it.fieldErrors,
                    validationErrorTick = if (hasFieldError) it.validationErrorTick + 1 else it.validationErrorTick,
                    outcomeDialog = if (!hasFieldError) PgOutcomeDialogState(
                        status = ReceiptStatus.FAILED,
                        title = strings.quoteFailedTitle,
                        message = error.message,
                        requestId = error.requestId,
                    ) else null,
                )
            }
        }
    }

    // Settle Now Payment OTP
    suspend fun sendPaymentOtp(strings: PgMessageSet = PgStrings.en) {
        val s = _state.value
        val customer = s.customer ?: return
        val quote = s.quote ?: return
        val category = s.selectedCategory ?: return
        val accountId = s.selectedCustomerAccountId ?: return
        _state.update { it.copy(sendingPaymentOtp = true, fieldErrors = it.fieldErrors.copy(paymentOtp = null)) }
        try {
            val req = PgRequestBuilders.buildSendPaymentOtpRequest(
                amountPaise = quote.amount,
                category = category,
                expectedFeePaise = quote.fee,
                accountId = accountId,
                bin = s.binInput,
                last4 = s.last4Input,
            )
            val res = host.call(
                route = AppRoutes.appSendPgCustomerOtp(customer.id),
                responseSerializer = AppSendPgCustomerOtpResponse.serializer(),
                jsonBody = AppJson.encodeToString(AppSendPgCustomerOtpRequest.serializer(), req),
            )
            _state.update {
                it.copy(
                    sendingPaymentOtp = false,
                    paymentOtpRef = res.otpRef,
                    paymentOtpInput = "",
                    paymentOtpVerifiedRef = null,
                )
            }
        } catch (error: AgentCallException) {
            if (handleSessionExpired(error)) return
            _state.update {
                it.copy(
                    sendingPaymentOtp = false,
                    outcomeDialog = PgOutcomeDialogState(ReceiptStatus.FAILED, strings.paymentFailedTitle, error.message, error.requestId),
                )
            }
        }
    }

    fun updatePaymentOtp(value: String) {
        _state.update {
            it.copy(
                paymentOtpInput = value.filter { ch -> ch.isDigit() }.take(6),
                fieldErrors = it.fieldErrors.copy(paymentOtp = null),
            )
        }
    }

    suspend fun verifyPaymentOtpAndPay(strings: PgMessageSet = PgStrings.en) {
        val s = _state.value
        if (s.paymentOtpVerifiedRef != null) {
            createSession(strings)
            return
        }
        val customer = s.customer ?: return
        val otpRef = s.paymentOtpRef
        if (otpRef == null || !PgValidation.validOtp(s.paymentOtpInput)) {
            _state.update {
                it.copy(
                    fieldErrors = it.fieldErrors.copy(paymentOtp = strings.otpInvalid),
                    validationErrorTick = it.validationErrorTick + 1,
                )
            }
            return
        }
        _state.update { it.copy(verifyingPaymentOtp = true, fieldErrors = it.fieldErrors.copy(paymentOtp = null)) }
        try {
            val res = host.call(
                route = AppRoutes.appVerifyPgCustomerOtp(customer.id),
                responseSerializer = AppVerifyPgCustomerOtpResponse.serializer(),
                jsonBody = AppJson.encodeToString(PgRequestBuilders.buildVerifyCustomerOtpRequest(otpRef, s.paymentOtpInput)),
            )
            _state.update {
                it.copy(
                    verifyingPaymentOtp = false,
                    paymentOtpVerifiedRef = res.otpRef,
                )
            }
            createSession(strings)
        } catch (error: AgentCallException) {
            if (handleSessionExpired(error)) return
            _state.update {
                it.copy(
                    verifyingPaymentOtp = false,
                    fieldErrors = it.fieldErrors.copy(paymentOtp = error.message),
                )
            }
        }
    }

    suspend fun createSession(strings: PgMessageSet = PgStrings.en) {
        val current = _state.value
        val quote = current.quote ?: return
        val category = current.selectedCategory ?: return
        if (current.submitting) return
        val idempotencyKey = current.activeSessionIdempotencyKey ?: UUID.randomUUID().toString()
        val action = MoneyAction<AppCreatePgSessionRequest, AppCreatePgSessionResponse>(
            serviceId = "pg",
            route = AppRoutes.appCreatePgSession(),
            title = strings.confirmTitle,
            amountPaise = quote.amount,
            buildBody = { tpin ->
                if (current.mode == PgMode.SETTLE_NOW) {
                    PgRequestBuilders.buildCreateSettleNowSessionRequest(
                        category = category,
                        bin = current.binInput,
                        last4 = current.last4Input,
                        amountPaise = quote.amount,
                        customerId = current.customer!!.id,
                        accountId = current.selectedCustomerAccountId!!,
                        otpRef = current.paymentOtpVerifiedRef!!,
                        expectedFeePaise = quote.fee,
                        tpin = tpin,
                    )
                } else {
                    PgRequestBuilders.buildCreateSettleLaterSessionRequest(
                        method = current.method,
                        category = category,
                        bin = current.binInput,
                        last4 = current.last4Input,
                        amountPaise = quote.amount,
                        customerMobile = current.payerMobileInput,
                        expectedFeePaise = quote.fee,
                        tpin = tpin,
                    )
                }
            },
            serializer = AppCreatePgSessionRequest.serializer(),
            responseSerializer = AppCreatePgSessionResponse.serializer(),
            stateOf = { res ->
                when {
                    res.redirectUrl != null -> TxnState.SUCCESS
                    res.status == AppCreatePgSessionResponseStatus.SUCCESS -> TxnState.SUCCESS
                    res.status == AppCreatePgSessionResponseStatus.PENDING -> TxnState.PENDING
                    else -> TxnState.FAILED
                }
            },
            referenceOf = { it.id },
            messageOf = { it.message },
            poll = null,
            tpinRequired = true,
        )
        _state.update { it.copy(submitting = true, outcomeDialog = null, activeSessionIdempotencyKey = idempotencyKey) }
        val outcome = host.money.submit(action, idempotencyKey)
        when (outcome) {
            is MoneyOutcome.Success -> {
                val res = outcome.response
                val url = res.redirectUrl
                _state.update {
                    it.copy(
                        submitting = false,
                        activeSessionIdempotencyKey = null,
                        activePaymentId = res.id,
                        hostedKind = PgHostedKind.PAYMENT,
                        hostedUrl = url,
                        hostedRequestId = outcome.requestId,
                        statusFromHistory = false,
                        paymentStatus = null,
                        statusError = null,
                        binInput = "",
                        last4Input = "",
                        amountInput = "",
                        quote = null,
                        paymentOtpRef = null,
                        paymentOtpInput = "",
                        paymentOtpVerifiedRef = null,
                    )
                }
                _lastNavEvent.value = if (url != null) PgNavEvent.OpenHosted else PgNavEvent.OpenStatus
            }
            is MoneyOutcome.Pending -> {
                val res = outcome.response
                if (res != null) pendingKeys[res.id] = idempotencyKey
                // A sent payment leaves the entry, so Confirm cannot send it again under a new key.
                _state.update {
                    it.copy(
                        submitting = false,
                        activeSessionIdempotencyKey = null,
                        activePaymentId = res?.id,
                        hostedKind = PgHostedKind.PAYMENT,
                        hostedUrl = res?.redirectUrl,
                        hostedRequestId = outcome.requestId,
                        statusFromHistory = false,
                        paymentStatus = null,
                        statusError = null,
                        binInput = "",
                        last4Input = "",
                        amountInput = "",
                        quote = null,
                        paymentOtpRef = null,
                        paymentOtpInput = "",
                        paymentOtpVerifiedRef = null,
                        outcomeDialog = if (res == null) {
                            PgOutcomeDialogState(
                                ReceiptStatus.PENDING,
                                strings.paymentPendingTitle,
                                outcome.message ?: strings.paymentPendingTitle,
                                outcome.requestId,
                            )
                        } else {
                            null
                        },
                    )
                }
                _lastNavEvent.value = when {
                    res == null -> PgNavEvent.ReturnHome
                    res.redirectUrl != null -> PgNavEvent.OpenHosted
                    else -> PgNavEvent.OpenStatus
                }
            }
            is MoneyOutcome.Failed -> {
                _state.update {
                    it.copy(
                        submitting = false,
                        outcomeDialog = PgOutcomeDialogState(
                            status = ReceiptStatus.FAILED,
                            title = strings.paymentFailedTitle,
                            message = outcome.message ?: strings.paymentFailedTitle,
                            requestId = outcome.requestId,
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
                _lastNavEvent.value = PgNavEvent.SessionExpired
            }
        }
    }

    /** Shows a resumed card or net-banking payment as the current one. */
    fun adoptResumedSession(paymentId: String, redirectUrl: String?, requestId: String?, idempotencyKey: String) {
        pendingKeys[paymentId] = idempotencyKey
        _state.update {
            it.copy(
                activePaymentId = paymentId,
                hostedKind = PgHostedKind.PAYMENT,
                hostedUrl = redirectUrl,
                hostedRequestId = requestId,
                statusFromHistory = false,
                paymentStatus = null,
                statusError = null,
            )
        }
    }

    fun onHostedReturn(paymentIdFromUrl: String? = null, customerIdFromUrl: String? = null) {
        val current = _state.value
        if (current.hostedKind == PgHostedKind.DIGILOCKER) {
            _state.update { it.copy(hostedUrl = null) }
            _lastNavEvent.value = PgNavEvent.CloseHostedToHome
            // Caller will trigger checkCustomerKycStatus on Home
            return
        }
        val id = paymentIdFromUrl ?: current.activePaymentId
        _state.update { it.copy(hostedUrl = null, activePaymentId = id, statusFromHistory = false) }
        _lastNavEvent.value = PgNavEvent.OpenStatus
    }

    fun onHostedRejected(message: String, strings: PgMessageSet = PgStrings.en) {
        _state.update {
            it.copy(
                hostedUrl = null,
                outcomeDialog = PgOutcomeDialogState(
                    status = ReceiptStatus.FAILED,
                    title = strings.blockedUrlTitle,
                    message = message,
                    requestId = it.hostedRequestId,
                ),
            )
        }
    }

    /** One status check. Returns true when nothing is left to poll. */
    suspend fun pollPaymentStatus(automatic: Boolean = false): Boolean {
        val id = _state.value.activePaymentId ?: return true
        if (!automatic || _state.value.paymentStatus == null) {
            _state.update { it.copy(pollingStatus = true, statusError = null) }
        }
        return try {
            val res = host.call(
                route = AppRoutes.appGetPgPayment(id),
                responseSerializer = AppGetPgPaymentResponse.serializer(),
            )
            _state.update {
                it.copy(
                    paymentStatus = res,
                    pollingStatus = false,
                    statusError = null,
                    receipt = if (res.status == AppGetPgPaymentResponseStatus.SUCCESS) res.toReceiptModel(host.language.value) else it.receipt,
                )
            }
            val final = res.status != AppGetPgPaymentResponseStatus.PENDING
            if (final) clearFinishedRecord(id)
            if (res.status == AppGetPgPaymentResponseStatus.SUCCESS) {
                refreshWallet()
                selectStatsPeriod(_state.value.statsPeriod)
            }
            final
        } catch (error: AgentCallException) {
            if (handleSessionExpired(error)) return true
            _state.update { it.copy(pollingStatus = false, statusError = error.message) }
            false
        }
    }

    suspend fun loadToday(loadMore: Boolean = false) {
        val current = _state.value
        val cursor = if (loadMore) current.todayNextCursor else null
        if (loadMore && (cursor == null || current.todayLoading)) return
        val request = ++todayRequest
        _state.update { it.copy(todayLoading = true, todayError = null) }
        val today = currentIstDateString()
        val query = buildList {
            add("from=$today")
            add("to=$today")
            if (cursor != null) add("cursor=${URLEncoder.encode(cursor, "UTF-8")}")
            add("limit=10")
        }.joinToString("&")
        try {
            val res = host.call(
                route = AppRoutes.appListPgPayments(),
                responseSerializer = AppListPgPaymentsResponse.serializer(),
                pathOverride = "${AppRoutes.appListPgPayments().path}?$query",
            )
            if (request != todayRequest) return
            // Standing rule: success-only lists.
            val rows = res.items.filter { it.status == AppListPgPaymentsResponseItemsItemStatus.SUCCESS }
            _state.update {
                it.copy(
                    todayItems = if (loadMore) it.todayItems + rows else rows,
                    todayNextCursor = res.nextCursor,
                    todayLoading = false,
                )
            }
        } catch (cancelled: kotlinx.coroutines.CancellationException) {
            if (request == todayRequest) {
                _state.update { it.copy(todayLoading = false) }
            }
            throw cancelled
        } catch (error: AgentCallException) {
            if (handleSessionExpired(error)) return
            if (request != todayRequest) return
            _state.update { it.copy(todayLoading = false, todayError = error.message) }
        }
    }

    /** Receipt of an earlier payment: Back returns to the list. */
    suspend fun openPaymentReceipt(paymentId: String, strings: PgMessageSet = PgStrings.en) {
        try {
            val res = host.call(
                route = AppRoutes.appGetPgPayment(paymentId),
                responseSerializer = AppGetPgPaymentResponse.serializer(),
            )
            _state.update { it.copy(receipt = res.toReceiptModel(host.language.value)) }
            _lastNavEvent.value = PgNavEvent.OpenHistoryReceipt
        } catch (error: AgentCallException) {
            if (handleSessionExpired(error)) return
            _state.update {
                it.copy(
                    outcomeDialog = PgOutcomeDialogState(ReceiptStatus.FAILED, strings.reportFailedTitle, error.message, error.requestId),
                )
            }
        }
    }

    fun openReceiptForCurrentPayment() {
        val payment = _state.value.paymentStatus ?: return
        if (payment.status == AppGetPgPaymentResponseStatus.SUCCESS) {
            _state.update { it.copy(receipt = payment.toReceiptModel(host.language.value)) }
            _lastNavEvent.value =
                if (_state.value.statusFromHistory) PgNavEvent.OpenHistoryReceipt else PgNavEvent.OpenReceipt
        }
    }

    // Bank Accounts (Agent or Customer, IFSC lookup -> Penny-drop -> Confirm with TPIN)
    fun setAccountScope(scope: PgAccountOwnerScope) {
        _state.update {
            it.copy(
                accountScope = scope,
                ifscInput = "",
                ifscBankName = null,
                accountNumberInput = "",
                accountType = PgAccountType.SAVINGS,
                pennyDropPreview = null,
                accountNotice = null,
                fieldErrors = it.fieldErrors.copy(ifsc = null, accountNumber = null),
            )
        }
    }

    suspend fun loadAccounts() {
        val s = _state.value
        _state.update { it.copy(accountsLoading = true, accountsError = null) }
        try {
            if (s.accountScope == PgAccountOwnerScope.CUSTOMER && s.customer != null) {
                val res = host.call(
                    route = AppRoutes.appListPgCustomerAccounts(s.customer.id),
                    responseSerializer = AppListPgCustomerAccountsResponse.serializer(),
                )
                _state.update { it.copy(customerAccounts = res.items, accountsLoading = false, accountsError = null) }
            } else {
                val res = host.call(
                    route = AppRoutes.appListPgAccounts(),
                    responseSerializer = AppListPgAccountsResponse.serializer(),
                )
                _state.update { it.copy(accounts = res.items, accountsLoading = false, accountsError = null) }
            }
        } catch (cancelled: kotlinx.coroutines.CancellationException) {
            _state.update { it.copy(accountsLoading = false) }
            throw cancelled
        } catch (error: AgentCallException) {
            if (handleSessionExpired(error)) return
            _state.update { it.copy(accountsLoading = false, accountsError = error.message) }
        }
    }

    fun updateIfsc(value: String) {
        _state.update {
            it.copy(
                ifscInput = value.uppercase().filter { ch -> ch.isLetterOrDigit() }.take(11),
                ifscBankName = null,
                pennyDropPreview = null,
                accountNotice = null,
                fieldErrors = it.fieldErrors.copy(ifsc = null),
            )
        }
    }

    suspend fun lookupIfsc(strings: PgMessageSet = PgStrings.en) {
        val ifsc = _state.value.ifscInput
        if (!PgValidation.validIfsc(ifsc)) {
            _state.update {
                it.copy(
                    fieldErrors = it.fieldErrors.copy(ifsc = strings.ifscInvalid),
                    validationErrorTick = it.validationErrorTick + 1,
                )
            }
            return
        }
        _state.update { it.copy(lookingUpIfsc = true, fieldErrors = it.fieldErrors.copy(ifsc = null)) }
        try {
            val res = host.call(
                route = AppRoutes.appLookupPgIfsc(),
                responseSerializer = AppLookupPgIfscResponse.serializer(),
                jsonBody = AppJson.encodeToString(PgRequestBuilders.buildLookupIfscRequest(ifsc)),
            )
            _state.update { it.copy(lookingUpIfsc = false, ifscBankName = res.bankName) }
        } catch (error: AgentCallException) {
            if (handleSessionExpired(error)) return
            _state.update {
                it.copy(
                    lookingUpIfsc = false,
                    ifscBankName = null,
                    fieldErrors = it.fieldErrors.copy(ifsc = error.message),
                )
            }
        }
    }

    fun updateAccountNumber(value: String) {
        _state.update {
            it.copy(
                accountNumberInput = value.filter { ch -> ch.isLetterOrDigit() }.take(40),
                pennyDropPreview = null,
                accountNotice = null,
                fieldErrors = it.fieldErrors.copy(accountNumber = null),
            )
        }
    }

    fun selectAccountType(type: PgAccountType) {
        _state.update {
            it.copy(
                accountType = type,
                pennyDropPreview = null,
                accountNotice = null,
            )
        }
    }

    suspend fun verifyPennyDrop(strings: PgMessageSet = PgStrings.en) {
        val s = _state.value
        val ifscErr = if (!PgValidation.validIfsc(s.ifscInput)) strings.ifscInvalid else null
        val acctErr = if (!PgValidation.validAccountNumber(s.accountNumberInput)) strings.accountNumberInvalid else null
        if (ifscErr != null || acctErr != null) {
            _state.update {
                it.copy(
                    fieldErrors = it.fieldErrors.copy(ifsc = ifscErr, accountNumber = acctErr),
                    validationErrorTick = it.validationErrorTick + 1,
                )
            }
            return
        }
        _state.update { it.copy(verifyingPennyDrop = true, pennyDropPreview = null, accountNotice = null) }
        try {
            val preview = if (s.accountScope == PgAccountOwnerScope.CUSTOMER && s.customer != null) {
                val res = host.call(
                    route = AppRoutes.appVerifyPgCustomerBankAccount(s.customer.id),
                    responseSerializer = AppVerifyPgCustomerBankAccountResponse.serializer(),
                    jsonBody = AppJson.encodeToString(
                        PgRequestBuilders.buildVerifyCustomerBankAccountRequest(s.accountNumberInput, s.ifscInput, s.accountType),
                    ),
                )
                res.toPreview()
            } else {
                val res = host.call(
                    route = AppRoutes.appVerifyPgBankAccount(),
                    responseSerializer = AppVerifyPgBankAccountResponse.serializer(),
                    jsonBody = AppJson.encodeToString(
                        PgRequestBuilders.buildVerifyAgentBankAccountRequest(s.accountNumberInput, s.ifscInput, s.accountType),
                    ),
                )
                res.toPreview()
            }
            _state.update {
                it.copy(
                    verifyingPennyDrop = false,
                    pennyDropPreview = preview,
                    ifscBankName = preview.bankName,
                )
            }
        } catch (error: AgentCallException) {
            if (handleSessionExpired(error)) return
            val mapped = PgValidation.mapServerFieldErrors(error.fieldErrors, strings)
            val hasFieldError = mapped.ifsc != null || mapped.accountNumber != null
            _state.update {
                it.copy(
                    verifyingPennyDrop = false,
                    fieldErrors = if (hasFieldError) it.fieldErrors.copy(ifsc = mapped.ifsc, accountNumber = mapped.accountNumber) else it.fieldErrors,
                    outcomeDialog = if (!hasFieldError) PgOutcomeDialogState(ReceiptStatus.FAILED, strings.accountFailedTitle, error.message, error.requestId) else null,
                )
            }
        }
    }

    suspend fun confirmAddAccount(strings: PgMessageSet = PgStrings.en) {
        val s = _state.value
        val preview = s.pennyDropPreview ?: run {
            _state.update {
                it.copy(
                    outcomeDialog = PgOutcomeDialogState(ReceiptStatus.FAILED, strings.accountFailedTitle, strings.pennyDropRequired),
                )
            }
            return
        }
        _state.update { it.copy(addingAccount = true, accountNotice = null) }
        if (s.accountScope == PgAccountOwnerScope.CUSTOMER && s.customer != null) {
            val action = MoneyAction<AppAddPgCustomerAccountRequest, AppAddPgCustomerAccountResponse>(
                serviceId = "pg",
                route = AppRoutes.appAddPgCustomerAccount(s.customer.id),
                title = strings.confirmAddAccount,
                amountPaise = null,
                buildBody = { tpin -> PgRequestBuilders.buildAddCustomerAccountRequest(preview.verificationId, tpin) },
                serializer = AppAddPgCustomerAccountRequest.serializer(),
                responseSerializer = AppAddPgCustomerAccountResponse.serializer(),
                stateOf = { TxnState.SUCCESS },
                referenceOf = { it.id },
                messageOf = { it.message },
                tpinRequired = true,
            )
            when (val outcome = host.money.submit(action)) {
                is MoneyOutcome.Success -> {
                    val addedId = outcome.response.id
                    _state.update {
                        it.copy(
                            addingAccount = false,
                            ifscInput = "",
                            ifscBankName = null,
                            accountNumberInput = "",
                            pennyDropPreview = null,
                            selectedCustomerAccountId = addedId,
                            accountNotice = outcome.message ?: outcome.response.message,
                        )
                    }
                    loadCustomerAccounts(s.customer.id)
                    _lastNavEvent.value = PgNavEvent.CloseAccountsToHome
                }
                is MoneyOutcome.Failed -> {
                    _state.update {
                        it.copy(
                            addingAccount = false,
                            outcomeDialog = PgOutcomeDialogState(ReceiptStatus.FAILED, strings.accountFailedTitle, outcome.message ?: strings.accountFailedTitle, outcome.requestId),
                        )
                    }
                }
                MoneyOutcome.Cancelled -> _state.update { it.copy(addingAccount = false) }
                MoneyOutcome.SessionExpired -> {
                    _state.update { it.copy(addingAccount = false) }
                    host.navigator.sessionExpired()
                    _lastNavEvent.value = PgNavEvent.SessionExpired
                }
                is MoneyOutcome.Pending -> _state.update { it.copy(addingAccount = false) }
            }
        } else {
            val action = MoneyAction<AppAddPgAccountRequest, AppAddPgAccountResponse>(
                serviceId = "pg",
                route = AppRoutes.appAddPgAccount(),
                title = strings.confirmAddAccount,
                amountPaise = null,
                buildBody = { tpin -> PgRequestBuilders.buildAddAgentAccountRequest(preview.verificationId, tpin) },
                serializer = AppAddPgAccountRequest.serializer(),
                responseSerializer = AppAddPgAccountResponse.serializer(),
                stateOf = { TxnState.SUCCESS },
                referenceOf = { it.id },
                messageOf = { it.message },
                tpinRequired = true,
            )
            when (val outcome = host.money.submit(action)) {
                is MoneyOutcome.Success -> {
                    _state.update {
                        it.copy(
                            addingAccount = false,
                            ifscInput = "",
                            ifscBankName = null,
                            accountNumberInput = "",
                            pennyDropPreview = null,
                            accountNotice = outcome.message ?: outcome.response.message,
                        )
                    }
                    loadAccounts()
                }
                is MoneyOutcome.Failed -> {
                    _state.update {
                        it.copy(
                            addingAccount = false,
                            outcomeDialog = PgOutcomeDialogState(ReceiptStatus.FAILED, strings.accountFailedTitle, outcome.message ?: strings.accountFailedTitle, outcome.requestId),
                        )
                    }
                }
                MoneyOutcome.Cancelled -> _state.update { it.copy(addingAccount = false) }
                MoneyOutcome.SessionExpired -> {
                    _state.update { it.copy(addingAccount = false) }
                    host.navigator.sessionExpired()
                    _lastNavEvent.value = PgNavEvent.SessionExpired
                }
                is MoneyOutcome.Pending -> _state.update { it.copy(addingAccount = false) }
            }
        }
    }

    fun openOtpForAccount(account: AppListPgAccountsResponseItemsItem?) {
        _state.update { it.copy(otpAccount = account, otpInput = "", otpError = null) }
    }

    fun updateOtpInput(value: String) {
        _state.update { it.copy(otpInput = value.filter { ch -> ch.isDigit() }.take(6), otpError = null) }
    }

    suspend fun verifyAccountOtp(strings: PgMessageSet = PgStrings.en) {
        val account = _state.value.otpAccount ?: return
        val otp = _state.value.otpInput
        if (!PgValidation.validOtp(otp)) {
            _state.update { it.copy(otpError = strings.otpInvalid) }
            return
        }
        _state.update { it.copy(verifyingOtp = true, otpError = null) }
        try {
            val req = PgRequestBuilders.buildVerifyAccountRequest(otp)
            val verified = host.call(
                route = AppRoutes.appVerifyPgAccount(account.id),
                responseSerializer = AppVerifyPgAccountResponse.serializer(),
                jsonBody = AppJson.encodeToString(req),
            )
            _state.update { s ->
                s.copy(
                    verifyingOtp = false,
                    otpAccount = null,
                    otpInput = "",
                    accounts = s.accounts.map {
                        if (it.id == verified.id) it.copy(status = AppListPgAccountsResponseItemsItemStatus.ACTIVE, otpExpiresAt = null)
                        else it
                    },
                )
            }
        } catch (error: AgentCallException) {
            if (handleSessionExpired(error)) return
            _state.update { it.copy(verifyingOtp = false, otpError = error.message) }
        }
    }

    suspend fun toggleAccountStatus(account: AppListPgAccountsResponseItemsItem, strings: PgMessageSet = PgStrings.en) {
        val activate = account.status != AppListPgAccountsResponseItemsItemStatus.ACTIVE
        val action = MoneyAction<AppSetPgAccountStatusRequest, AppSetPgAccountStatusResponse>(
            serviceId = "pg",
            route = AppRoutes.appSetPgAccountStatus(account.id),
            title = if (activate) strings.activateAction else strings.deactivateAction,
            amountPaise = null,
            buildBody = { tpin -> PgRequestBuilders.buildSetAccountStatusRequest(activate, tpin) },
            serializer = AppSetPgAccountStatusRequest.serializer(),
            responseSerializer = AppSetPgAccountStatusResponse.serializer(),
            stateOf = { TxnState.SUCCESS },
            referenceOf = { it.id },
            messageOf = { null },
            tpinRequired = true,
        )
        when (val outcome = host.money.submit(action)) {
            is MoneyOutcome.Success -> {
                val updatedStatus = when (outcome.response.status) {
                    AppSetPgAccountStatusResponseStatus.ACTIVE -> AppListPgAccountsResponseItemsItemStatus.ACTIVE
                    AppSetPgAccountStatusResponseStatus.INACTIVE -> AppListPgAccountsResponseItemsItemStatus.INACTIVE
                    AppSetPgAccountStatusResponseStatus.PENDING -> AppListPgAccountsResponseItemsItemStatus.PENDING
                }
                _state.update { s ->
                    s.copy(
                        accounts = s.accounts.map {
                            if (it.id == account.id) it.copy(status = updatedStatus) else it
                        },
                    )
                }
            }
            is MoneyOutcome.Failed -> {
                _state.update {
                    it.copy(
                        outcomeDialog = PgOutcomeDialogState(
                            status = ReceiptStatus.FAILED,
                            title = strings.accountFailedTitle,
                            message = outcome.message ?: strings.accountFailedTitle,
                            requestId = outcome.requestId,
                        ),
                    )
                }
            }
            MoneyOutcome.Cancelled, is MoneyOutcome.Pending -> Unit
            MoneyOutcome.SessionExpired -> {
                host.navigator.sessionExpired()
                _lastNavEvent.value = PgNavEvent.SessionExpired
            }
        }
    }

    // PG Wallet Settlement
    fun selectSettleAccount(accountId: String) {
        _state.update {
            it.copy(
                settleAccountId = accountId,
                settlementQuote = null,
                activeSettlementIdempotencyKey = null,
                fieldErrors = it.fieldErrors.copy(settleAccount = null),
            )
        }
    }

    fun updateSettleAmount(input: String) {
        _state.update {
            it.copy(
                settleAmountInput = input,
                settlementQuote = null,
                activeSettlementIdempotencyKey = null,
                fieldErrors = it.fieldErrors.copy(settleAmount = null),
            )
        }
    }

    suspend fun quoteSettlement(strings: PgMessageSet = PgStrings.en) {
        val s = _state.value
        val activeAccts = s.accounts.filter { it.status == AppListPgAccountsResponseItemsItemStatus.ACTIVE }
        val acctErr = if (activeAccts.none { it.id == s.settleAccountId }) strings.accountRequired else null
        val minAmt = s.config?.settlement?.minAmount ?: 10_000L
        val maxAmt = s.config?.settlement?.maxAmount ?: 20_000_000L
        val amountPaise = PgValidation.parseRupeesToPaise(s.settleAmountInput)
        val amtErr = if (amountPaise == null || amountPaise < minAmt || amountPaise > maxAmt) {
            "${strings.amountInvalid} (${formatRupees(minAmt)} – ${formatRupees(maxAmt)})"
        } else null
        if (acctErr != null || amtErr != null) {
            _state.update {
                it.copy(
                    fieldErrors = it.fieldErrors.copy(settleAccount = acctErr, settleAmount = amtErr),
                    validationErrorTick = it.validationErrorTick + 1,
                )
            }
            return
        }
        _state.update { it.copy(quotingSettlement = true, settlementQuote = null) }
        try {
            val quote = host.call(
                route = AppRoutes.appQuotePgSettlement(),
                responseSerializer = AppQuotePgSettlementResponse.serializer(),
                jsonBody = AppJson.encodeToString(PgRequestBuilders.buildQuoteSettlementRequest(s.settleAccountId!!, amountPaise!!)),
            )
            _state.update { it.copy(quotingSettlement = false, settlementQuote = quote) }
        } catch (error: AgentCallException) {
            if (handleSessionExpired(error)) return
            val mapped = PgValidation.mapServerFieldErrors(error.fieldErrors, strings)
            _state.update {
                it.copy(
                    quotingSettlement = false,
                    fieldErrors = if (mapped.settleAmount != null) it.fieldErrors.copy(settleAmount = mapped.settleAmount) else it.fieldErrors,
                    outcomeDialog = if (mapped.settleAmount == null) PgOutcomeDialogState(
                        ReceiptStatus.FAILED,
                        strings.settlementFailedTitle,
                        error.message,
                        error.requestId,
                    ) else null,
                )
            }
        }
    }

    suspend fun confirmSettlement(strings: PgMessageSet = PgStrings.en) {
        val s = _state.value
        val quote = s.settlementQuote ?: return
        if (s.settlingWallet) return
        val key = s.activeSettlementIdempotencyKey ?: UUID.randomUUID().toString()
        val action = MoneyAction<AppCreatePgSettlementRequest, AppCreatePgSettlementResponse>(
            serviceId = "pg",
            route = AppRoutes.appCreatePgSettlement(),
            title = strings.settleConfirmButton,
            amountPaise = quote.amount,
            buildBody = { tpin ->
                PgRequestBuilders.buildCreateSettlementRequest(
                    accountId = quote.accountId,
                    amountPaise = quote.amount,
                    expectedChargesPaise = quote.totalCharges,
                    tpin = tpin,
                )
            },
            serializer = AppCreatePgSettlementRequest.serializer(),
            responseSerializer = AppCreatePgSettlementResponse.serializer(),
            stateOf = { TxnState.SUCCESS },
            referenceOf = { it.id },
            messageOf = { it.message },
            tpinRequired = true,
        )
        _state.update { it.copy(settlingWallet = true, activeSettlementIdempotencyKey = key, outcomeDialog = null) }
        when (val outcome = host.money.submit(action, key)) {
            is MoneyOutcome.Success -> {
                val res = outcome.response
                _state.update {
                    it.copy(
                        settlingWallet = false,
                        activeSettlementIdempotencyKey = null,
                        pgWalletBalancePaise = res.availableBalance,
                        settleAmountInput = "",
                        settlementQuote = null,
                        receipt = res.toReceiptModel(host.language.value),
                    )
                }
                _lastNavEvent.value = PgNavEvent.OpenReceipt
            }
            is MoneyOutcome.Failed -> {
                _state.update {
                    it.copy(
                        settlingWallet = false,
                        outcomeDialog = PgOutcomeDialogState(
                            ReceiptStatus.FAILED,
                            strings.settlementFailedTitle,
                            outcome.message ?: strings.settlementFailedTitle,
                            outcome.requestId,
                        ),
                    )
                }
            }
            MoneyOutcome.Cancelled -> _state.update { it.copy(settlingWallet = false) }
            MoneyOutcome.SessionExpired -> {
                _state.update { it.copy(settlingWallet = false) }
                host.navigator.sessionExpired()
                _lastNavEvent.value = PgNavEvent.SessionExpired
            }
            is MoneyOutcome.Pending -> _state.update {
                it.copy(
                    settlingWallet = false,
                    activeSettlementIdempotencyKey = null,
                    settleAmountInput = "",
                    settlementQuote = null,
                    outcomeDialog = PgOutcomeDialogState(
                        ReceiptStatus.PENDING,
                        strings.paymentPendingTitle,
                        outcome.message ?: strings.paymentPendingTitle,
                        outcome.requestId,
                    ),
                )
            }
        }
    }

    // Server-driven Reports
    suspend fun loadReportCatalogue(strings: PgMessageSet = PgStrings.en) {
        _state.update { it.copy(reportsLoading = true, reportsError = null) }
        try {
            val res = host.call(
                route = AppRoutes.appListPgReports(),
                responseSerializer = AppListPgReportsResponse.serializer(),
            )
            val firstId = _state.value.selectedReportId?.takeIf { id -> res.items.any { it.id == id } }
                ?: res.items.firstOrNull()?.id
            val firstSearchField = res.items.firstOrNull { it.id == firstId }
                ?.filters?.firstOrNull { it.name == "searchField" }?.options?.firstOrNull()?.value.orEmpty()
            _state.update {
                it.copy(
                    reportCatalogue = res.items,
                    selectedReportId = firstId,
                    reportSearchField = it.reportSearchField.ifBlank { firstSearchField },
                    reportsLoading = false,
                )
            }
            if (firstId != null) {
                loadReport(loadMore = false, strings = strings)
            }
        } catch (cancelled: kotlinx.coroutines.CancellationException) {
            _state.update { it.copy(reportsLoading = false) }
            throw cancelled
        } catch (error: AgentCallException) {
            if (handleSessionExpired(error)) return
            _state.update { it.copy(reportsLoading = false, reportsError = error.message) }
        }
    }

    suspend fun selectReport(reportId: String, strings: PgMessageSet = PgStrings.en) {
        val report = _state.value.reportCatalogue.firstOrNull { it.id == reportId }
        val defaultSearchField = report?.filters?.firstOrNull { it.name == "searchField" }?.options?.firstOrNull()?.value.orEmpty()
        _state.update {
            it.copy(
                selectedReportId = reportId,
                reportSearchField = defaultSearchField,
                reportSearchValue = "",
                reportData = null,
                reportsError = null,
                fieldErrors = it.fieldErrors.copy(reportFrom = null, reportTo = null, reportSearch = null),
            )
        }
        loadReport(loadMore = false, strings = strings)
    }

    fun updateReportFromDate(value: String) {
        _state.update { it.copy(reportFromDate = value.take(10), fieldErrors = it.fieldErrors.copy(reportFrom = null)) }
    }

    fun updateReportToDate(value: String) {
        _state.update { it.copy(reportToDate = value.take(10), fieldErrors = it.fieldErrors.copy(reportTo = null)) }
    }

    fun updateReportSearchField(value: String) {
        _state.update { it.copy(reportSearchField = value) }
    }

    fun updateReportSearchValue(value: String) {
        _state.update { it.copy(reportSearchValue = value, fieldErrors = it.fieldErrors.copy(reportSearch = null)) }
    }

    suspend fun loadReport(loadMore: Boolean = false, strings: PgMessageSet = PgStrings.en) {
        val s = _state.value
        val reportId = s.selectedReportId ?: return
        val cursor = if (loadMore) s.reportData?.nextCursor else null
        if (loadMore && cursor == null) return

        val fromErr = if (!PgValidation.validDate(s.reportFromDate)) strings.fromDateLabel else null
        val toErr = if (!PgValidation.validDate(s.reportToDate)) strings.toDateLabel else null
        if (fromErr != null || toErr != null) {
            _state.update {
                it.copy(
                    fieldErrors = it.fieldErrors.copy(reportFrom = fromErr, reportTo = toErr),
                    validationErrorTick = it.validationErrorTick + 1,
                )
            }
            return
        }

        _state.update { it.copy(reportsLoading = true, reportsError = null) }
        val params = buildList {
            add("from=${URLEncoder.encode(s.reportFromDate, "UTF-8")}")
            add("to=${URLEncoder.encode(s.reportToDate, "UTF-8")}")
            if (s.reportSearchField.isNotBlank() && s.reportSearchValue.isNotBlank()) {
                add("searchField=${URLEncoder.encode(s.reportSearchField, "UTF-8")}")
                add("search=${URLEncoder.encode(s.reportSearchValue.trim(), "UTF-8")}")
            }
            if (!cursor.isNullOrBlank()) add("cursor=${URLEncoder.encode(cursor, "UTF-8")}")
            add("limit=25")
        }.joinToString("&")
        val route = AppRoutes.appGetPgReport(reportId)
        try {
            val res = host.call(
                route = route,
                responseSerializer = AppGetPgReportResponse.serializer(),
                pathOverride = "${route.path}?$params",
            )
            _state.update { cur ->
                val mergedRows = if (loadMore && cur.reportData != null) {
                    val existing = cur.reportData.rows
                    val incomingData = if (res.rows.size > 1) res.rows.drop(1) else emptyList()
                    existing + incomingData
                } else {
                    res.rows
                }
                val mergedActions = if (loadMore && cur.reportData != null) {
                    val offset = (cur.reportData.rows.size - 1).coerceAtLeast(0).toLong()
                    val existingActions = cur.reportData.actions.orEmpty()
                    val shiftedActions = res.actions.orEmpty().map { it.copy(rowIndex = it.rowIndex + offset) }
                    existingActions + shiftedActions
                } else {
                    res.actions.orEmpty()
                }
                cur.copy(
                    reportData = AppGetPgReportResponse(
                        rows = mergedRows,
                        nextCursor = res.nextCursor,
                        actions = mergedActions,
                    ),
                    reportsLoading = false,
                    reportsError = null,
                )
            }
        } catch (cancelled: kotlinx.coroutines.CancellationException) {
            _state.update { it.copy(reportsLoading = false) }
            throw cancelled
        } catch (error: AgentCallException) {
            if (handleSessionExpired(error)) return
            val mapped = PgValidation.mapServerFieldErrors(error.fieldErrors, strings)
            _state.update {
                it.copy(
                    reportsLoading = false,
                    reportsError = error.message,
                    fieldErrors = it.fieldErrors.copy(
                        reportFrom = mapped.reportFrom,
                        reportTo = mapped.reportTo,
                        reportSearch = mapped.reportSearch,
                    ),
                )
            }
        }
    }

    fun triggerReportAction(action: AppGetPgReportResponseActionsItemActionsItem) {
        if (action.reference.isBlank()) return
        val s = _state.value
        when (action.name) {
            "invoice" -> {
                _lastNavEvent.value = PgNavEvent.OpenImpsInvoice(action.reference)
            }
            "pull" -> {
                val report = s.reportData
                val headers = report?.rows?.firstOrNull().orEmpty()
                val actionRowIdx = report?.actions.orEmpty()
                    .firstOrNull { item -> item.actions.any { it.name == action.name && it.reference == action.reference } }
                    ?.rowIndex?.toInt()
                val row = if (actionRowIdx != null) report?.rows?.getOrNull(actionRowIdx).orEmpty() else emptyList()
                val cpIdIdx = headers.indexOfFirst { it.equals("Counterparty ID", ignoreCase = true) }
                val cpNameIdx = headers.indexOfFirst { it.equals("Counterparty", ignoreCase = true) }
                val remIdx = headers.indexOfFirst { it.contains("Available to pull", ignoreCase = true) }
                val cpId = row.getOrNull(cpIdIdx).orEmpty()
                val cpName = row.getOrNull(cpNameIdx).orEmpty()
                val remPaise = row.getOrNull(remIdx)?.let { PgValidation.parseRupeesToPaise(it) }
                _lastNavEvent.value = PgNavEvent.OpenInterFtPull(
                    PgInterPullPrefill(
                        originalTransferId = action.reference,
                        counterpartyId = cpId,
                        counterpartyName = cpName,
                        remainingPaise = remPaise,
                    ),
                )
            }
            "details" -> {
                if (s.selectedReportId == "credit-request") {
                    _lastNavEvent.value = PgNavEvent.OpenCreditDetails(action.reference)
                } else {
                    _state.update {
                        it.copy(
                            activePaymentId = action.reference,
                            statusFromHistory = true,
                            paymentStatus = null,
                            statusError = null,
                        )
                    }
                    _lastNavEvent.value = PgNavEvent.OpenStatus
                }
            }
        }
    }

    suspend fun exportReportCsv(context: Context, strings: PgMessageSet = PgStrings.en) {
        val s = _state.value
        val reportId = s.selectedReportId ?: return
        _state.update { it.copy(exportingCsv = true) }
        try {
            val headers = host.session.authHeaders() ?: run {
                host.navigator.sessionExpired()
                _lastNavEvent.value = PgNavEvent.SessionExpired
                _state.update { it.copy(exportingCsv = false) }
                return
            }
            val params = buildList {
                add("from=${URLEncoder.encode(s.reportFromDate, "UTF-8")}")
                add("to=${URLEncoder.encode(s.reportToDate, "UTF-8")}")
                if (s.reportSearchField.isNotBlank() && s.reportSearchValue.isNotBlank()) {
                    add("searchField=${URLEncoder.encode(s.reportSearchField, "UTF-8")}")
                    add("search=${URLEncoder.encode(s.reportSearchValue.trim(), "UTF-8")}")
                }
            }.joinToString("&")
            val route = AppRoutes.appExportPgReport(reportId)
            val response = host.transport.get("${route.path}?$params", route.requiresAuth, headers)
            if (response.status !in 200..299) {
                _state.update {
                    it.copy(
                        exportingCsv = false,
                        outcomeDialog = PgOutcomeDialogState(
                            ReceiptStatus.FAILED,
                            strings.reportFailedTitle,
                            strings.csvExportFailed,
                            response.requestId,
                        ),
                    )
                }
                return
            }
            val dir = File(context.cacheDir, "receipts").apply { mkdirs() }
            val file = File(dir, "$reportId-${s.reportFromDate}.csv")
            file.writeText(response.bodyText, Charsets.UTF_8)
            val uri = FileProvider.getUriForFile(context, "${context.packageName}.rdagent.receipts", file)
            val sendIntent = Intent(Intent.ACTION_SEND).apply {
                type = "text/csv"
                putExtra(Intent.EXTRA_STREAM, uri)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            val chooser = Intent.createChooser(sendIntent, strings.csvShareChooser).apply {
                if (context !is android.app.Activity) addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            context.startActivity(chooser)
            _state.update { it.copy(exportingCsv = false) }
        } catch (error: Exception) {
            _state.update {
                it.copy(
                    exportingCsv = false,
                    outcomeDialog = PgOutcomeDialogState(
                        ReceiptStatus.FAILED,
                        strings.reportFailedTitle,
                        error.message ?: strings.csvExportFailed,
                    ),
                )
            }
        }
    }

    private fun handleSessionExpired(error: AgentCallException): Boolean {
        if (!error.isSessionExpired) return false
        host.navigator.sessionExpired()
        _lastNavEvent.value = PgNavEvent.SessionExpired
        return true
    }
}
