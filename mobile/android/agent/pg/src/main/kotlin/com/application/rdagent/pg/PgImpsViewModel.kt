package com.application.rdagent.pg

import com.application.rdagent.common.AgentHost
import com.application.rdagent.common.api.generated.AppConfirmPgImpsBeneficiaryResponse
import com.application.rdagent.common.api.generated.AppCreatePgImpsTransferRequest
import com.application.rdagent.common.api.generated.AppCreatePgImpsTransferResponse
import com.application.rdagent.common.api.generated.AppDeactivatePgImpsBeneficiaryResponse
import com.application.rdagent.common.api.generated.AppGetPgImpsTransferResponse
import com.application.rdagent.common.api.generated.AppGetPgTransferConfigResponse
import com.application.rdagent.common.api.generated.AppGetPgWalletResponse
import com.application.rdagent.common.api.generated.AppListPgImpsBanksResponse
import com.application.rdagent.common.api.generated.AppListPgImpsBanksResponseItemsItem
import com.application.rdagent.common.api.generated.AppListPgImpsTransfersResponse
import com.application.rdagent.common.api.generated.AppLookupPgImpsPincodeResponse
import com.application.rdagent.common.api.generated.AppQuotePgImpsPennyDropResponse
import com.application.rdagent.common.api.generated.AppQuotePgImpsTransferResponse
import com.application.rdagent.common.api.generated.AppRoutes
import com.application.rdagent.common.api.generated.AppSendPgImpsOtpResponse
import com.application.rdagent.common.api.generated.AppVerifyPgImpsBeneficiaryRequest
import com.application.rdagent.common.api.generated.AppVerifyPgImpsBeneficiaryResponse
import com.application.rdagent.common.api.generated.AppVerifyPgImpsOtpResponse
import com.application.rdagent.common.money.MoneyAction
import com.application.rdagent.common.money.MoneyOutcome
import com.application.rdagent.common.money.TxnState
import com.application.rdagent.common.net.AgentCallException
import com.application.rdagent.common.net.AppJson
import com.application.rdagent.common.net.call
import com.application.rdagent.common.ui.ReceiptStatus
import java.util.UUID
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.JsonElement

class PgImpsViewModel(
    private val host: AgentHost,
    private val onWalletBalanceUpdated: (Long) -> Unit = {},
) {
    private val _state = MutableStateFlow(PgImpsUiState())
    val state: StateFlow<PgImpsUiState> = _state.asStateFlow()

    private val _navEvent = MutableStateFlow<PgTransferNavEvent?>(null)
    val navEvent: StateFlow<PgTransferNavEvent?> = _navEvent.asStateFlow()

    fun consumeNavEvent() {
        _navEvent.value = null
    }

    fun dismissOutcomeDialog() {
        _state.update { it.copy(outcomeDialog = null) }
    }

    suspend fun loadInitial(service: PgImpsService) {
        val currentService = _state.value.service
        if (currentService != service) {
            _state.value = PgImpsUiState(service = service, loadingConfig = true)
        } else {
            _state.update { it.copy(service = service, loadingConfig = true) }
        }
        try {
            val config = host.call(
                route = AppRoutes.appGetPgTransferConfig(),
                responseSerializer = AppGetPgTransferConfigResponse.serializer(),
            )
            val wallet = runCatching {
                host.call(
                    route = AppRoutes.appGetPgWallet(),
                    responseSerializer = AppGetPgWalletResponse.serializer(),
                )
            }.getOrNull()
            wallet?.let { onWalletBalanceUpdated(it.balance) }
            val banks = runCatching {
                host.call(
                    route = AppRoutes.appListPgImpsBanks(),
                    responseSerializer = AppListPgImpsBanksResponse.serializer(),
                ).items
            }.getOrDefault(emptyList())
            _state.update {
                it.copy(
                    transferConfig = config,
                    walletBalancePaise = wallet?.balance ?: it.walletBalancePaise,
                    banks = banks,
                    loadingConfig = false,
                )
            }
            refreshRecentTransfers()
        } catch (cancelled: kotlinx.coroutines.CancellationException) {
            _state.update { it.copy(loadingConfig = false) }
            throw cancelled
        } catch (error: AgentCallException) {
            if (handleSessionExpired(error)) return
            _state.update {
                it.copy(
                    loadingConfig = false,
                    outcomeDialog = PgOutcomeDialogState(
                        ReceiptStatus.FAILED,
                        PgStrings.en.lookupFailedTitle,
                        error.message,
                        error.requestId,
                    ),
                )
            }
        }
    }

    suspend fun refreshWallet() {
        _state.update { it.copy(walletLoading = true) }
        try {
            val wallet = host.call(
                route = AppRoutes.appGetPgWallet(),
                responseSerializer = AppGetPgWalletResponse.serializer(),
            )
            onWalletBalanceUpdated(wallet.balance)
            _state.update { it.copy(walletBalancePaise = wallet.balance, walletLoading = false) }
        } catch (cancelled: kotlinx.coroutines.CancellationException) {
            _state.update { it.copy(walletLoading = false) }
            throw cancelled
        } catch (error: AgentCallException) {
            if (handleSessionExpired(error)) return
            _state.update { it.copy(walletLoading = false) }
        }
    }

    suspend fun refreshRecentTransfers() {
        val service = _state.value.service
        _state.update { it.copy(loadingRecent = true) }
        try {
            val route = AppRoutes.appListPgImpsTransfers()
            val res = host.call(
                route = route,
                responseSerializer = AppListPgImpsTransfersResponse.serializer(),
                pathOverride = "${route.path}?service=${service.apiValue}",
            )
            _state.update { it.copy(recentTransfers = res.items, loadingRecent = false) }
        } catch (cancelled: kotlinx.coroutines.CancellationException) {
            _state.update { it.copy(loadingRecent = false) }
            throw cancelled
        } catch (error: AgentCallException) {
            if (handleSessionExpired(error)) return
            _state.update { it.copy(loadingRecent = false) }
        }
    }

    fun updateSenderMobile(value: String) {
        val cleaned = value.filter { it.isDigit() }.take(10)
        _state.update {
            it.copy(
                senderMobileInput = cleaned,
                fieldErrors = it.fieldErrors.copy(senderMobile = null),
            )
        }
    }

    fun changeSender() {
        _state.update {
            it.copy(
                lookupState = PgImpsLookupState.Idle,
                viewOtpRef = null,
                viewOtpInput = "",
                selectedBeneficiary = null,
                showAddBeneficiary = false,
                pennyDropQuote = null,
                pennyDropResult = null,
                transferQuote = null,
                transferOtpRef = null,
                transferOtpInput = "",
                transferOtpVerifiedRef = null,
                transferIdempotencyKey = null,
                fieldErrors = PgImpsFieldErrors(),
            )
        }
    }

    suspend fun lookupSender(strings: PgMessageSet = PgStrings.en) {
        val s = _state.value
        if (!PgValidation.validMobile(s.senderMobileInput)) {
            _state.update {
                it.copy(
                    fieldErrors = it.fieldErrors.copy(senderMobile = strings.mobileInvalid),
                    validationErrorTick = it.validationErrorTick + 1,
                )
            }
            return
        }
        _state.update {
            it.copy(
                lookingUpSender = true,
                fieldErrors = it.fieldErrors.copy(senderMobile = null),
            )
        }
        try {
            val res = host.call(
                route = AppRoutes.appLookupPgImpsSender(),
                responseSerializer = JsonElement.serializer(),
                jsonBody = AppJson.encodeToString(
                    PgTransferBuilders.buildLookupSenderRequest(s.senderMobileInput, s.service),
                ),
            )
            val parsed = parsePgImpsLookupResponse(res, AppJson)
            _state.update {
                it.copy(
                    lookingUpSender = false,
                    lookupState = parsed,
                    viewOtpRef = null,
                    viewOtpInput = "",
                    selectedBeneficiary = null,
                    showAddBeneficiary = false,
                )
            }
        } catch (error: AgentCallException) {
            if (handleSessionExpired(error)) return
            val mapped = PgTransferValidation.mapImpsFieldErrors(error.fieldErrors)
            _state.update {
                it.copy(
                    lookingUpSender = false,
                    fieldErrors = if (mapped.senderMobile != null) it.fieldErrors.copy(senderMobile = mapped.senderMobile) else it.fieldErrors,
                    outcomeDialog = if (mapped.senderMobile == null) {
                        PgOutcomeDialogState(ReceiptStatus.FAILED, strings.lookupFailedTitle, error.message, error.requestId)
                    } else null,
                )
            }
        }
    }

    suspend fun sendViewOtp(strings: PgMessageSet = PgStrings.en) {
        val s = _state.value
        _state.update { it.copy(sendingViewOtp = true, fieldErrors = it.fieldErrors.copy(viewOtp = null)) }
        try {
            val res = host.call(
                route = AppRoutes.appSendPgImpsOtp(),
                responseSerializer = AppSendPgImpsOtpResponse.serializer(),
                jsonBody = AppJson.encodeToString(
                    PgTransferBuilders.buildSendViewOtpJson(s.senderMobileInput, s.service),
                ),
            )
            _state.update { it.copy(sendingViewOtp = false, viewOtpRef = res.otpRef, viewOtpInput = "") }
        } catch (error: AgentCallException) {
            if (handleSessionExpired(error)) return
            _state.update {
                it.copy(
                    sendingViewOtp = false,
                    outcomeDialog = PgOutcomeDialogState(ReceiptStatus.FAILED, strings.lookupFailedTitle, error.message, error.requestId),
                )
            }
        }
    }

    fun updateViewOtp(value: String) {
        _state.update {
            it.copy(
                viewOtpInput = value.filter { ch -> ch.isDigit() }.take(6),
                fieldErrors = it.fieldErrors.copy(viewOtp = null),
            )
        }
    }

    suspend fun verifyViewOtp(strings: PgMessageSet = PgStrings.en) {
        val s = _state.value
        val otpRef = s.viewOtpRef ?: return
        if (!PgValidation.validOtp(s.viewOtpInput)) {
            _state.update {
                it.copy(
                    fieldErrors = it.fieldErrors.copy(viewOtp = strings.otpInvalid),
                    validationErrorTick = it.validationErrorTick + 1,
                )
            }
            return
        }
        _state.update { it.copy(verifyingViewOtp = true, fieldErrors = it.fieldErrors.copy(viewOtp = null)) }
        try {
            host.call(
                route = AppRoutes.appVerifyPgImpsOtp(),
                responseSerializer = AppVerifyPgImpsOtpResponse.serializer(),
                jsonBody = AppJson.encodeToString(
                    PgTransferBuilders.buildVerifyImpsOtpRequest(s.senderMobileInput, s.service, s.viewOtpInput, otpRef),
                ),
            )
            _state.update { it.copy(verifyingViewOtp = false, viewOtpRef = null, viewOtpInput = "") }
            lookupSender(strings)
        } catch (error: AgentCallException) {
            if (handleSessionExpired(error)) return
            val mapped = PgTransferValidation.mapImpsFieldErrors(error.fieldErrors)
            _state.update {
                it.copy(
                    verifyingViewOtp = false,
                    fieldErrors = it.fieldErrors.copy(viewOtp = mapped.viewOtp ?: error.message),
                )
            }
        }
    }

    // Registration fields
    fun updateRegFirstName(v: String) = _state.update { it.copy(regFirstName = v, fieldErrors = it.fieldErrors.copy(firstName = null)) }
    fun updateRegLastName(v: String) = _state.update { it.copy(regLastName = v, fieldErrors = it.fieldErrors.copy(lastName = null)) }
    fun updateRegDob(v: String) = _state.update { it.copy(regDob = v.take(10), fieldErrors = it.fieldErrors.copy(dob = null)) }
    fun selectRegGender(g: PgImpsGender) = _state.update { it.copy(regGender = g) }
    fun updateRegPincode(v: String) = _state.update {
        it.copy(regPincode = v.filter { ch -> ch.isDigit() }.take(6), fieldErrors = it.fieldErrors.copy(pincode = null))
    }
    fun updateRegStateName(v: String) = _state.update { it.copy(regStateName = v, fieldErrors = it.fieldErrors.copy(stateName = null)) }
    fun updateRegDistrict(v: String) = _state.update { it.copy(regDistrict = v, fieldErrors = it.fieldErrors.copy(district = null)) }
    fun updateRegCity(v: String) = _state.update { it.copy(regCity = v, fieldErrors = it.fieldErrors.copy(city = null)) }
    fun updateRegAddress1(v: String) = _state.update { it.copy(regAddress1 = v, fieldErrors = it.fieldErrors.copy(address1 = null)) }
    fun updateRegAddress2(v: String) = _state.update { it.copy(regAddress2 = v) }
    fun selectRegDocType(t: PgImpsDocType) = _state.update { it.copy(regDocType = t, regDocNumber = "", fieldErrors = it.fieldErrors.copy(documentNumber = null)) }
    fun updateRegDocNumber(v: String) = _state.update { it.copy(regDocNumber = v, fieldErrors = it.fieldErrors.copy(documentNumber = null)) }

    suspend fun lookupPincode(strings: PgMessageSet = PgStrings.en, tStrings: PgTransferMessageSet = PgTransferStrings.en) {
        val pin = _state.value.regPincode
        if (!PgTransferValidation.validPincode(pin)) {
            _state.update {
                it.copy(
                    fieldErrors = it.fieldErrors.copy(pincode = tStrings.pincodeInvalid),
                    validationErrorTick = it.validationErrorTick + 1,
                )
            }
            return
        }
        _state.update { it.copy(lookingUpPincode = true, fieldErrors = it.fieldErrors.copy(pincode = null)) }
        try {
            val res = host.call(
                route = AppRoutes.appLookupPgImpsPincode(),
                responseSerializer = AppLookupPgImpsPincodeResponse.serializer(),
                jsonBody = AppJson.encodeToString(PgTransferBuilders.buildPincodeRequest(pin)),
            )
            _state.update {
                it.copy(
                    lookingUpPincode = false,
                    regStateName = res.state,
                    regDistrict = res.district,
                    regTehsils = res.tehsils,
                    regCity = res.tehsils.firstOrNull().orEmpty(),
                    fieldErrors = it.fieldErrors.copy(stateName = null, district = null, city = null),
                )
            }
        } catch (error: AgentCallException) {
            if (handleSessionExpired(error)) return
            _state.update {
                it.copy(
                    lookingUpPincode = false,
                    fieldErrors = it.fieldErrors.copy(pincode = error.message),
                )
            }
        }
    }

    suspend fun registerSender(strings: PgMessageSet = PgStrings.en, tStrings: PgTransferMessageSet = PgTransferStrings.en) {
        val s = _state.value
        val firstErr = if (!PgTransferValidation.validAlphaName(s.regFirstName)) tStrings.firstNameInvalid else null
        val lastErr = if (!PgTransferValidation.validAlphaName(s.regLastName)) tStrings.lastNameInvalid else null
        val dobErr = if (!PgTransferValidation.validDob(s.regDob)) tStrings.dobInvalid else null
        val pinErr = if (!PgTransferValidation.validPincode(s.regPincode)) tStrings.pincodeInvalid else null
        val stateErr = if (s.regStateName.trim().length < 2) tStrings.addressRequired else null
        val distErr = if (s.regDistrict.trim().length < 2) tStrings.addressRequired else null
        val cityErr = if (s.regCity.trim().length < 2) tStrings.addressRequired else null
        val addrErr = if (s.regAddress1.trim().isEmpty()) tStrings.addressRequired else null
        val docErr = if (!PgTransferValidation.validDocument(s.regDocType, s.regDocNumber)) tStrings.documentInvalid else null

        if (listOfNotNull(firstErr, lastErr, dobErr, pinErr, stateErr, distErr, cityErr, addrErr, docErr).isNotEmpty()) {
            _state.update {
                it.copy(
                    fieldErrors = it.fieldErrors.copy(
                        firstName = firstErr,
                        lastName = lastErr,
                        dob = dobErr,
                        pincode = pinErr,
                        stateName = stateErr,
                        district = distErr,
                        city = cityErr,
                        address1 = addrErr,
                        documentNumber = docErr,
                    ),
                    validationErrorTick = it.validationErrorTick + 1,
                )
            }
            return
        }

        _state.update { it.copy(registeringSender = true) }
        try {
            val res = host.call(
                route = AppRoutes.appRegisterPgImpsSender(),
                responseSerializer = JsonElement.serializer(),
                jsonBody = AppJson.encodeToString(
                    PgTransferBuilders.buildRegisterSenderRequest(
                        mobile = s.senderMobileInput,
                        service = s.service,
                        firstName = s.regFirstName,
                        lastName = s.regLastName,
                        dob = s.regDob,
                        gender = s.regGender,
                        pincode = s.regPincode,
                        stateName = s.regStateName,
                        address1 = s.regAddress1,
                        address2 = s.regAddress2,
                        district = s.regDistrict,
                        city = s.regCity,
                        docType = s.regDocType,
                        docNumber = s.regDocNumber,
                    ),
                ),
            )
            val parsed = parsePgImpsLookupResponse(res, AppJson)
            _state.update { it.copy(registeringSender = false, lookupState = parsed) }
        } catch (error: AgentCallException) {
            if (handleSessionExpired(error)) return
            val mapped = PgTransferValidation.mapImpsFieldErrors(error.fieldErrors)
            val hasField = listOfNotNull(
                mapped.firstName, mapped.lastName, mapped.dob, mapped.pincode,
                mapped.stateName, mapped.district, mapped.city, mapped.address1, mapped.documentNumber,
            ).isNotEmpty()
            _state.update {
                it.copy(
                    registeringSender = false,
                    fieldErrors = it.fieldErrors.copy(
                        firstName = mapped.firstName,
                        lastName = mapped.lastName,
                        dob = mapped.dob,
                        pincode = mapped.pincode,
                        stateName = mapped.stateName,
                        district = mapped.district,
                        city = mapped.city,
                        address1 = mapped.address1,
                        documentNumber = mapped.documentNumber,
                    ),
                    validationErrorTick = if (hasField) it.validationErrorTick + 1 else it.validationErrorTick,
                    outcomeDialog = if (!hasField) {
                        PgOutcomeDialogState(ReceiptStatus.FAILED, strings.lookupFailedTitle, error.message, error.requestId)
                    } else null,
                )
            }
        }
    }

    // Beneficiary management
    fun toggleAddBeneficiary(show: Boolean) {
        _state.update {
            it.copy(
                showAddBeneficiary = show,
                selectedBank = null,
                beneAccountNumber = "",
                beneIfsc = "",
                beneNickname = "",
                pennyDropQuote = null,
                pennyDropResult = null,
                pennyDropIdempotencyKey = null,
                fieldErrors = it.fieldErrors.copy(bank = null, accountNumber = null, ifsc = null, nickname = null),
            )
        }
    }

    fun selectBank(bank: AppListPgImpsBanksResponseItemsItem) {
        _state.update {
            it.copy(
                selectedBank = bank,
                beneIfsc = bank.ifsc,
                pennyDropQuote = null,
                pennyDropResult = null,
                fieldErrors = it.fieldErrors.copy(bank = null, ifsc = null),
            )
        }
    }

    fun updateBeneAccountNumber(v: String) = _state.update {
        it.copy(
            beneAccountNumber = v.filter { ch -> ch.isLetterOrDigit() }.take(40),
            pennyDropQuote = null,
            pennyDropResult = null,
            fieldErrors = it.fieldErrors.copy(accountNumber = null),
        )
    }

    fun updateBeneIfsc(v: String) = _state.update {
        it.copy(
            beneIfsc = v.filter { ch -> ch.isLetterOrDigit() }.uppercase().take(11),
            pennyDropQuote = null,
            pennyDropResult = null,
            fieldErrors = it.fieldErrors.copy(ifsc = null),
        )
    }

    fun updateBeneNickname(v: String) = _state.update {
        it.copy(
            beneNickname = v.take(50),
            pennyDropQuote = null,
            pennyDropResult = null,
            fieldErrors = it.fieldErrors.copy(nickname = null),
        )
    }

    suspend fun quotePennyDrop(strings: PgMessageSet = PgStrings.en, tStrings: PgTransferMessageSet = PgTransferStrings.en) {
        val s = _state.value
        val bankErr = if (s.selectedBank == null) tStrings.bankRequired else null
        val acctErr = if (!PgValidation.validAccountNumber(s.beneAccountNumber)) strings.accountNumberInvalid else null
        val ifscErr = if (!PgValidation.validIfsc(s.beneIfsc)) strings.ifscInvalid else null
        val nickErr = if (!PgTransferValidation.validNickname(s.beneNickname)) tStrings.nicknameInvalid else null
        if (listOfNotNull(bankErr, acctErr, ifscErr, nickErr).isNotEmpty()) {
            _state.update {
                it.copy(
                    fieldErrors = it.fieldErrors.copy(
                        bank = bankErr,
                        accountNumber = acctErr,
                        ifsc = ifscErr,
                        nickname = nickErr,
                    ),
                    validationErrorTick = it.validationErrorTick + 1,
                )
            }
            return
        }
        _state.update { it.copy(quotingPennyDrop = true, pennyDropQuote = null, pennyDropResult = null) }
        try {
            val res = host.call(
                route = AppRoutes.appQuotePgImpsPennyDrop(),
                responseSerializer = AppQuotePgImpsPennyDropResponse.serializer(),
                jsonBody = AppJson.encodeToString(
                    PgTransferBuilders.buildQuotePennyDropRequest(s.senderMobileInput, s.service),
                ),
            )
            _state.update {
                it.copy(
                    quotingPennyDrop = false,
                    pennyDropQuote = res,
                    pennyDropIdempotencyKey = UUID.randomUUID().toString(),
                )
            }
        } catch (error: AgentCallException) {
            if (handleSessionExpired(error)) return
            _state.update {
                it.copy(
                    quotingPennyDrop = false,
                    outcomeDialog = PgOutcomeDialogState(ReceiptStatus.FAILED, strings.accountFailedTitle, error.message, error.requestId),
                )
            }
        }
    }

    suspend fun verifyPennyDrop(strings: PgMessageSet = PgStrings.en, tStrings: PgTransferMessageSet = PgTransferStrings.en) {
        val s = _state.value
        val quote = s.pennyDropQuote ?: return
        val bank = s.selectedBank ?: return
        val idempKey = s.pennyDropIdempotencyKey ?: UUID.randomUUID().toString()
        _state.update { it.copy(verifyingPennyDrop = true, pennyDropIdempotencyKey = idempKey) }
        val action = MoneyAction(
            serviceId = "pg",
            route = AppRoutes.appVerifyPgImpsBeneficiary(),
            title = tStrings.pennyDropFeeConfirmTitle,
            amountPaise = quote.totalCharges,
            buildBody = { tpin ->
                PgTransferBuilders.buildVerifyBeneficiaryRequest(
                    mobile = s.senderMobileInput,
                    service = s.service,
                    bankName = bank.bankName,
                    accountNumber = s.beneAccountNumber,
                    ifsc = s.beneIfsc,
                    nickname = s.beneNickname,
                    expectedChargesPaise = quote.totalCharges,
                    tpin = tpin,
                )
            },
            serializer = AppVerifyPgImpsBeneficiaryRequest.serializer(),
            responseSerializer = AppVerifyPgImpsBeneficiaryResponse.serializer(),
            stateOf = { TxnState.SUCCESS },
            referenceOf = { it.verificationId },
            messageOf = { it.message },
            tpinRequired = true,
        )
        when (val outcome = host.money.submit(action, idempKey)) {
            is MoneyOutcome.Success -> {
                _state.update {
                    it.copy(
                        verifyingPennyDrop = false,
                        pennyDropResult = outcome.response,
                        pennyDropIdempotencyKey = null,
                    )
                }
                refreshWallet()
            }
            is MoneyOutcome.Pending -> {
                val res = outcome.response
                _state.update {
                    it.copy(
                        verifyingPennyDrop = false,
                        pennyDropResult = res,
                        pennyDropIdempotencyKey = null,
                        // A sent verification leaves the entry, so it cannot be sent again under a new key.
                        pennyDropQuote = if (res != null) it.pennyDropQuote else null,
                        beneAccountNumber = if (res != null) it.beneAccountNumber else "",
                        outcomeDialog = if (res == null) {
                            PgOutcomeDialogState(
                                ReceiptStatus.PENDING,
                                strings.paymentPendingTitle,
                                outcome.message ?: strings.paymentPendingTitle,
                                outcome.requestId,
                            )
                        } else null,
                    )
                }
                if (res != null) refreshWallet()
            }
            is MoneyOutcome.Failed -> {
                val keepKey = outcome.code in KEEP_IDEMPOTENCY_CODES || outcome.code.startsWith("HTTP_5")
                _state.update {
                    it.copy(
                        verifyingPennyDrop = false,
                        pennyDropIdempotencyKey = if (keepKey) idempKey else UUID.randomUUID().toString(),
                        outcomeDialog = PgOutcomeDialogState(
                            ReceiptStatus.FAILED,
                            strings.accountFailedTitle,
                            outcome.message ?: strings.accountFailedTitle,
                            outcome.requestId,
                        ),
                    )
                }
            }
            MoneyOutcome.Cancelled -> {
                _state.update { it.copy(verifyingPennyDrop = false) }
            }
            MoneyOutcome.SessionExpired -> {
                _state.update { it.copy(verifyingPennyDrop = false) }
                host.navigator.sessionExpired()
                _navEvent.value = PgTransferNavEvent.SessionExpired
            }
        }
    }

    suspend fun confirmBeneficiary(strings: PgMessageSet = PgStrings.en) {
        val s = _state.value
        val preview = s.pennyDropResult ?: return
        _state.update { it.copy(confirmingBeneficiary = true) }
        try {
            val saved = host.call(
                route = AppRoutes.appConfirmPgImpsBeneficiary(),
                responseSerializer = AppConfirmPgImpsBeneficiaryResponse.serializer(),
                jsonBody = AppJson.encodeToString(
                    PgTransferBuilders.buildConfirmBeneficiaryRequest(
                        mobile = s.senderMobileInput,
                        service = s.service,
                        verificationId = preview.verificationId,
                    ),
                ),
            )
            _state.update { cur ->
                val updatedLookup = (cur.lookupState as? PgImpsLookupState.Found)?.let { found ->
                    val newBene = PgImpsBeneficiaryDto(
                        id = saved.id,
                        bankName = saved.bankName,
                        accountNumber = saved.accountNumber,
                        ifsc = saved.ifsc,
                        nickname = saved.nickname,
                        holderName = saved.holderName,
                        status = saved.status.name.lowercase(),
                    )
                    found.copy(beneficiaries = found.beneficiaries.filterNot { it.id == saved.id } + newBene)
                } ?: cur.lookupState
                cur.copy(
                    confirmingBeneficiary = false,
                    lookupState = updatedLookup,
                    showAddBeneficiary = false,
                    pennyDropQuote = null,
                    pennyDropResult = null,
                )
            }
        } catch (error: AgentCallException) {
            if (handleSessionExpired(error)) return
            _state.update {
                it.copy(
                    confirmingBeneficiary = false,
                    outcomeDialog = PgOutcomeDialogState(ReceiptStatus.FAILED, strings.accountFailedTitle, error.message, error.requestId),
                )
            }
        }
    }

    suspend fun deactivateBeneficiary(beneficiaryId: String, strings: PgMessageSet = PgStrings.en) {
        val s = _state.value
        _state.update { it.copy(deactivatingBeneficiaryId = beneficiaryId) }
        try {
            host.call(
                route = AppRoutes.appDeactivatePgImpsBeneficiary(),
                responseSerializer = AppDeactivatePgImpsBeneficiaryResponse.serializer(),
                jsonBody = AppJson.encodeToString(
                    PgTransferBuilders.buildDeactivateBeneficiaryRequest(s.senderMobileInput, s.service, beneficiaryId),
                ),
            )
            _state.update { cur ->
                val updatedLookup = (cur.lookupState as? PgImpsLookupState.Found)?.let { found ->
                    found.copy(beneficiaries = found.beneficiaries.filterNot { it.id == beneficiaryId })
                } ?: cur.lookupState
                cur.copy(
                    deactivatingBeneficiaryId = null,
                    lookupState = updatedLookup,
                    selectedBeneficiary = if (cur.selectedBeneficiary?.id == beneficiaryId) null else cur.selectedBeneficiary,
                )
            }
        } catch (error: AgentCallException) {
            if (handleSessionExpired(error)) return
            _state.update {
                it.copy(
                    deactivatingBeneficiaryId = null,
                    outcomeDialog = PgOutcomeDialogState(ReceiptStatus.FAILED, strings.accountFailedTitle, error.message, error.requestId),
                )
            }
        }
    }

    // IMPS Transfer
    fun selectBeneficiaryForTransfer(bene: PgImpsBeneficiaryDto) {
        _state.update {
            it.copy(
                selectedBeneficiary = bene,
                transferNickname = bene.nickname,
                transferAmountInput = "",
                isMerchantOtp = false,
                transferQuote = null,
                transferOtpRef = null,
                transferOtpInput = "",
                transferOtpVerifiedRef = null,
                transferIdempotencyKey = null,
                fieldErrors = it.fieldErrors.copy(transferNickname = null, transferAmount = null, transferOtp = null),
            )
        }
    }

    fun clearSelectedBeneficiary() {
        _state.update {
            it.copy(
                selectedBeneficiary = null,
                transferQuote = null,
                transferOtpRef = null,
                transferOtpInput = "",
                transferOtpVerifiedRef = null,
                transferIdempotencyKey = null,
            )
        }
    }

    fun updateTransferNickname(v: String) = _state.update {
        it.copy(
            transferNickname = v.take(50),
            transferQuote = null,
            transferOtpRef = null,
            transferOtpVerifiedRef = null,
            fieldErrors = it.fieldErrors.copy(transferNickname = null),
        )
    }

    fun updateTransferAmount(v: String) = _state.update {
        it.copy(
            transferAmountInput = v,
            transferQuote = null,
            transferOtpRef = null,
            transferOtpVerifiedRef = null,
            fieldErrors = it.fieldErrors.copy(transferAmount = null),
        )
    }

    fun setMerchantOtp(isMerchant: Boolean) = _state.update {
        it.copy(
            isMerchantOtp = isMerchant,
            transferOtpRef = null,
            transferOtpInput = "",
            transferOtpVerifiedRef = null,
        )
    }

    suspend fun quoteTransfer(strings: PgMessageSet = PgStrings.en, tStrings: PgTransferMessageSet = PgTransferStrings.en) {
        val s = _state.value
        val bene = s.selectedBeneficiary ?: return
        val found = s.lookupState as? PgImpsLookupState.Found ?: return
        val nickErr = if (!PgTransferValidation.validNickname(s.transferNickname)) tStrings.nicknameInvalid else null
        val amountPaise = PgValidation.parseRupeesToPaise(s.transferAmountInput)
        val minAmt = s.transferConfig?.imps?.minAmount ?: 0L
        val maxAmt = minOf(s.transferConfig?.imps?.maxAmount ?: Long.MAX_VALUE, found.remainingDailyLimit)
        val amtErr = if (amountPaise == null || amountPaise < minAmt || amountPaise > maxAmt) strings.amountInvalid else null
        if (nickErr != null || amtErr != null) {
            _state.update {
                it.copy(
                    fieldErrors = it.fieldErrors.copy(transferNickname = nickErr, transferAmount = amtErr),
                    validationErrorTick = it.validationErrorTick + 1,
                )
            }
            return
        }
        _state.update { it.copy(quotingTransfer = true, transferQuote = null, transferOtpRef = null, transferOtpVerifiedRef = null) }
        try {
            val quote = host.call(
                route = AppRoutes.appQuotePgImpsTransfer(),
                responseSerializer = AppQuotePgImpsTransferResponse.serializer(),
                jsonBody = AppJson.encodeToString(
                    PgTransferBuilders.buildQuoteImpsTransferRequest(
                        mobile = s.senderMobileInput,
                        service = s.service,
                        beneficiaryId = bene.id,
                        amountPaise = amountPaise!!,
                    ),
                ),
            )
            _state.update {
                it.copy(
                    quotingTransfer = false,
                    transferQuote = quote,
                    transferIdempotencyKey = UUID.randomUUID().toString(),
                )
            }
        } catch (error: AgentCallException) {
            if (handleSessionExpired(error)) return
            val mapped = PgTransferValidation.mapImpsFieldErrors(error.fieldErrors)
            _state.update {
                it.copy(
                    quotingTransfer = false,
                    fieldErrors = it.fieldErrors.copy(
                        transferNickname = mapped.transferNickname,
                        transferAmount = mapped.transferAmount,
                    ),
                    outcomeDialog = if (mapped.transferNickname == null && mapped.transferAmount == null) {
                        PgOutcomeDialogState(ReceiptStatus.FAILED, strings.quoteFailedTitle, error.message, error.requestId)
                    } else null,
                )
            }
        }
    }

    suspend fun sendTransferOtp(strings: PgMessageSet = PgStrings.en) {
        val s = _state.value
        val bene = s.selectedBeneficiary ?: return
        val quote = s.transferQuote ?: return
        _state.update { it.copy(sendingTransferOtp = true, fieldErrors = it.fieldErrors.copy(transferOtp = null)) }
        try {
            val res = host.call(
                route = AppRoutes.appSendPgImpsOtp(),
                responseSerializer = AppSendPgImpsOtpResponse.serializer(),
                jsonBody = AppJson.encodeToString(
                    PgTransferBuilders.buildSendTransferOtpJson(
                        mobile = s.senderMobileInput,
                        service = s.service,
                        beneficiaryId = bene.id,
                        amountPaise = quote.amount,
                        nickname = s.transferNickname,
                        expectedChargesPaise = quote.totalCharges,
                        isMerchantOtp = s.isMerchantOtp,
                    ),
                ),
            )
            _state.update {
                it.copy(
                    sendingTransferOtp = false,
                    transferOtpRef = res.otpRef,
                    transferOtpInput = "",
                    transferOtpVerifiedRef = null,
                )
            }
        } catch (error: AgentCallException) {
            if (handleSessionExpired(error)) return
            _state.update {
                it.copy(
                    sendingTransferOtp = false,
                    outcomeDialog = PgOutcomeDialogState(ReceiptStatus.FAILED, strings.paymentFailedTitle, error.message, error.requestId),
                )
            }
        }
    }

    fun updateTransferOtp(v: String) = _state.update {
        it.copy(
            transferOtpInput = v.filter { ch -> ch.isDigit() }.take(6),
            fieldErrors = it.fieldErrors.copy(transferOtp = null),
        )
    }

    suspend fun verifyTransferOtp(strings: PgMessageSet = PgStrings.en) {
        val s = _state.value
        val otpRef = s.transferOtpRef ?: return
        if (!PgValidation.validOtp(s.transferOtpInput)) {
            _state.update {
                it.copy(
                    fieldErrors = it.fieldErrors.copy(transferOtp = strings.otpInvalid),
                    validationErrorTick = it.validationErrorTick + 1,
                )
            }
            return
        }
        _state.update { it.copy(verifyingTransferOtp = true, fieldErrors = it.fieldErrors.copy(transferOtp = null)) }
        try {
            val res = host.call(
                route = AppRoutes.appVerifyPgImpsOtp(),
                responseSerializer = AppVerifyPgImpsOtpResponse.serializer(),
                jsonBody = AppJson.encodeToString(
                    PgTransferBuilders.buildVerifyImpsOtpRequest(s.senderMobileInput, s.service, s.transferOtpInput, otpRef),
                ),
            )
            _state.update {
                it.copy(
                    verifyingTransferOtp = false,
                    transferOtpVerifiedRef = res.otpRef,
                )
            }
        } catch (error: AgentCallException) {
            if (handleSessionExpired(error)) return
            val mapped = PgTransferValidation.mapImpsFieldErrors(error.fieldErrors)
            _state.update {
                it.copy(
                    verifyingTransferOtp = false,
                    fieldErrors = it.fieldErrors.copy(transferOtp = mapped.transferOtp ?: error.message),
                )
            }
        }
    }

    suspend fun submitTransfer(strings: PgMessageSet = PgStrings.en, tStrings: PgTransferMessageSet = PgTransferStrings.en) {
        val s = _state.value
        val bene = s.selectedBeneficiary ?: return
        val quote = s.transferQuote ?: return
        val verifiedOtpRef = s.transferOtpVerifiedRef ?: return
        val idempKey = s.transferIdempotencyKey ?: UUID.randomUUID().toString()
        _state.update { it.copy(submittingTransfer = true, transferIdempotencyKey = idempKey) }
        val action = MoneyAction(
            serviceId = "pg",
            route = AppRoutes.appCreatePgImpsTransfer(),
            title = tStrings.impsTransferTitle,
            amountPaise = quote.amount,
            buildBody = { tpin ->
                PgTransferBuilders.buildCreateImpsTransferRequest(
                    mobile = s.senderMobileInput,
                    service = s.service,
                    beneficiaryId = bene.id,
                    amountPaise = quote.amount,
                    nickname = s.transferNickname,
                    expectedChargesPaise = quote.totalCharges,
                    isMerchantOtp = s.isMerchantOtp,
                    otpRef = verifiedOtpRef,
                    tpin = tpin,
                )
            },
            serializer = AppCreatePgImpsTransferRequest.serializer(),
            responseSerializer = AppCreatePgImpsTransferResponse.serializer(),
            stateOf = { TxnState.SUCCESS },
            referenceOf = { it.id },
            messageOf = { it.message },
            tpinRequired = true,
        )
        when (val outcome = host.money.submit(action, idempKey)) {
            is MoneyOutcome.Success -> applyImpsTransferResponse(outcome.response)
            is MoneyOutcome.Pending -> {
                val res = outcome.response
                if (res != null) {
                    applyImpsTransferResponse(res)
                } else {
                    _state.update {
                        it.copy(
                            submittingTransfer = false,
                            transferIdempotencyKey = null,
                            transferQuote = null,
                            selectedBeneficiary = null,
                            transferOtpRef = null,
                            transferOtpInput = "",
                            transferOtpVerifiedRef = null,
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
            is MoneyOutcome.Failed -> {
                val keepKey = outcome.code in KEEP_IDEMPOTENCY_CODES || outcome.code.startsWith("HTTP_5")
                _state.update {
                    it.copy(
                        submittingTransfer = false,
                        transferIdempotencyKey = if (keepKey) idempKey else UUID.randomUUID().toString(),
                        outcomeDialog = PgOutcomeDialogState(
                            ReceiptStatus.FAILED,
                            strings.paymentFailedTitle,
                            outcome.message ?: strings.paymentFailedTitle,
                            outcome.requestId,
                        ),
                    )
                }
            }
            MoneyOutcome.Cancelled -> {
                _state.update { it.copy(submittingTransfer = false) }
            }
            MoneyOutcome.SessionExpired -> {
                _state.update { it.copy(submittingTransfer = false) }
                host.navigator.sessionExpired()
                _navEvent.value = PgTransferNavEvent.SessionExpired
            }
        }
    }

    private suspend fun applyImpsTransferResponse(res: AppCreatePgImpsTransferResponse) {
        _state.update { cur ->
            val updatedLookup = (cur.lookupState as? PgImpsLookupState.Found)?.copy(
                remainingDailyLimit = res.remainingDailyLimit,
            ) ?: cur.lookupState
            cur.copy(
                submittingTransfer = false,
                transferIdempotencyKey = null,
                lookupState = updatedLookup,
                receipt = res.toReceiptModel(host.language.value),
                selectedBeneficiary = null,
                transferQuote = null,
                transferOtpRef = null,
                transferOtpInput = "",
                transferOtpVerifiedRef = null,
            )
        }
        _navEvent.value = PgTransferNavEvent.OpenImpsReceipt
        refreshWallet()
        refreshRecentTransfers()
    }

    suspend fun openTransferReceipt(transferId: String, strings: PgMessageSet = PgStrings.en) {
        try {
            val res = host.call(
                route = AppRoutes.appGetPgImpsTransfer(transferId),
                responseSerializer = AppGetPgImpsTransferResponse.serializer(),
            )
            _state.update { it.copy(receipt = res.toReceiptModel(host.language.value)) }
            _navEvent.value = PgTransferNavEvent.OpenImpsHistoryReceipt
        } catch (error: AgentCallException) {
            if (handleSessionExpired(error)) return
            _state.update {
                it.copy(
                    outcomeDialog = PgOutcomeDialogState(ReceiptStatus.FAILED, strings.reportFailedTitle, error.message, error.requestId),
                )
            }
        }
    }

    private fun handleSessionExpired(error: AgentCallException): Boolean {
        if (!error.isSessionExpired) return false
        host.navigator.sessionExpired()
        _navEvent.value = PgTransferNavEvent.SessionExpired
        return true
    }
}
