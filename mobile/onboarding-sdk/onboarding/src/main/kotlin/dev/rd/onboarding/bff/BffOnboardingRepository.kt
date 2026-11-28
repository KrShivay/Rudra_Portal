package dev.rd.onboarding.bff

import dev.rd.onboarding.OnboardingLocale
import dev.rd.onboarding.OnboardingMode
import dev.rd.onboarding.OnboardingRequest
import dev.rd.onboarding.OnboardingResult
import dev.rd.onboarding.flow.Address
import dev.rd.onboarding.flow.AgentType
import dev.rd.onboarding.flow.ApplicationDetails
import dev.rd.onboarding.flow.BankAccount
import dev.rd.onboarding.flow.BankCheck
import dev.rd.onboarding.flow.BankOcr
import dev.rd.onboarding.flow.BusinessDetails
import dev.rd.onboarding.flow.CheckStatus
import dev.rd.onboarding.flow.Correction
import dev.rd.onboarding.flow.CorrectionSection
import dev.rd.onboarding.flow.DOCUMENT_MAX_BYTES
import dev.rd.onboarding.flow.Declarations
import dev.rd.onboarding.flow.DocumentAcceptanceStatus
import dev.rd.onboarding.flow.DocumentKind
import dev.rd.onboarding.flow.DocumentReviewInfo
import dev.rd.onboarding.flow.HostedAttempt
import dev.rd.onboarding.flow.IfscLookup
import dev.rd.onboarding.flow.LookupKind
import dev.rd.onboarding.flow.NameMatch
import dev.rd.onboarding.flow.OnboardingRepository
import dev.rd.onboarding.flow.OnboardingStep
import dev.rd.onboarding.flow.OnboardingStep.*
import dev.rd.onboarding.flow.OtpChallenge
import dev.rd.onboarding.flow.PanStatus
import dev.rd.onboarding.flow.PersonalDetails
import dev.rd.onboarding.flow.PincodeLookup
import dev.rd.onboarding.flow.SupportContact
import dev.rd.onboarding.flow.StepError
import dev.rd.onboarding.flow.StepInput
import dev.rd.onboarding.flow.StepState
import dev.rd.onboarding.flow.StepUpdate
import dev.rd.onboarding.flow.Validators

/**
 * Repository backed by the BFF /v1/onboarding API. Server state is the source of truth: after every write
 * the returned application replaces the local copy. Only navigation (history, edit scope, OTP timers,
 * hosted attempt) is kept here. Nothing is persisted, so a process death ends the session.
 *
 * Order differs from the fake in one place: the BFF needs the agent type to open the session, so the
 * agent type is asked after Mobile + PAN and before the mobile OTP.
 */
internal class BffOnboardingRepository(
    private val nowMillis: () -> Long,
    private val wallClockMillis: () -> Long = System::currentTimeMillis,
    private val clientFactory: (OnboardingRequest) -> BffClient,
) : OnboardingRepository {
    private var client: BffClient? = null
    private var rekycReference: String? = null
    private var mobile = ""
    private var pan = ""
    private var locale = OnboardingLocale.EN
    private var agentType: AgentType? = null
    private var hostedOrigins = emptySet<String>()
    private var sessionId: String? = null
    private var app: ApplicationDto? = null
    private var reviewId: String? = null
    private var verifiedEmail: String? = null
    private var pendingEmail: String? = null
    private var emailChallengeId: String? = null
    private var termsReset = false

    private val history = mutableListOf<OnboardingStep>()
    private var current: OnboardingStep? = null
    private var otp: OtpChallenge? = null
    private var hosted: HostedAttempt? = null
    private var postal: PincodeLookup? = null
    private var branch: IfscLookup? = null
    private var editReturn: OnboardingStep? = null
    private var editRoot: OnboardingStep? = null
    private var editHistorySize = 0

    private val rekyc get() = rekycReference != null
    private val http get() = checkNotNull(client) { "start() was not called" }

    override suspend fun start(request: OnboardingRequest): StepUpdate {
        close()
        client = clientFactory(request)
        locale = request.locale
        hostedOrigins = request.hostedOrigins.toSet()
        return when (val mode = request.mode) {
            OnboardingMode.NewAgent -> moveTo(GET_STARTED)
            is OnboardingMode.ReKyc -> {
                rekycReference = mode.reference
                val prefill = request.prefillMobile?.takeIf(Validators::isMobile)
                if (prefill == null) {
                    moveTo(MOBILE_PAN)
                } else {
                    mobile = prefill
                    moveTo(MOBILE_OTP, rememberPrevious = false, challenge = beginVerification())
                }
            }
        }
    }

    // Credentials and identifiers are never written down, so there is nothing to restore.
    override fun checkpoint(): String? = null

    override suspend fun restore(checkpoint: String): StepUpdate =
        StepUpdate.Finished(OnboardingResult.Failed("SESSION_EXPIRED"))

    override fun close() {
        client?.revokeInBackground()
        client = null
        rekycReference = null
        mobile = ""
        pan = ""
        agentType = null
        sessionId = null
        app = null
        reviewId = null
        verifiedEmail = null
        pendingEmail = null
        emailChallengeId = null
        termsReset = false
        history.clear()
        current = null
        otp = null
        hosted = null
        postal = null
        branch = null
        editReturn = null
        editRoot = null
        editHistorySize = 0
    }

    // ---- Operations. Each one maps BFF failures to a typed update.

    override suspend fun saveStep(step: OnboardingStep, input: StepInput, next: OnboardingStep?): StepUpdate =
        guarded(step) { save(step, input, next) }

    override suspend fun goBack(step: OnboardingStep): StepUpdate {
        if (step != current) return invalid()
        if (step == BANK_MANUAL || step == BANK_PROOF) branch = null
        if (step == ADDRESS) postal = null
        hosted = null
        if (step == editRoot) {
            val parent = checkNotNull(editReturn)
            endEdit()
            return moveTo(parent, rememberPrevious = false)
        }
        if (history.isEmpty()) return invalid()
        return moveTo(history.removeAt(history.lastIndex), rememberPrevious = false)
    }

    override suspend fun edit(step: OnboardingStep, target: OnboardingStep): StepUpdate {
        if (step != current || target !in editableSteps(step)) return invalid()
        editReturn = step
        editRoot = target
        editHistorySize = history.size
        return moveTo(target, rememberPrevious = false)
    }

    override suspend fun resendOtp(step: OnboardingStep): StepUpdate = guarded(step) {
        val challenge = otp ?: return@guarded invalid()
        if (step != current) return@guarded invalid()
        if (challenge.sendsLeft <= 0) return@guarded invalid(StepError.OTP_SEND_LIMIT)
        if (nowMillis() < challenge.resendAtMillis) return@guarded invalid(StepError.WAIT_TO_RESEND)
        when (step) {
            MOBILE_OTP -> {
                val id = sessionId ?: return@guarded invalid(StepError.OTP_EXPIRED)
                val reply = http.postEmpty("v1/onboarding/sessions/$id/otp/resend", MobileChallengeDto.serializer())
                otp = challengeOf(reply.expiresIn, reply.resendIn, reply.sendsLeft, reply.sessionId)
            }
            EMAIL_OTP -> {
                val address = pendingEmail ?: return@guarded invalid()
                val reply = http.post(
                    "v1/onboarding/application/email-otp", EmailBody.serializer(), EmailBody(address),
                    ChallengeDto.serializer(),
                )
                emailChallengeId = reply.challengeId
                otp = challengeOf(reply.expiresIn, reply.resendIn, reply.sendsLeft, null)
            }
            AADHAAR_OTP -> {
                val session = challenge.sessionRef ?: return@guarded invalid()
                write("aadhaar-otp/resend", AadhaarResendBody.serializer(), AadhaarResendBody(version(), session))
                otp = aadhaarChallenge()
            }
            else -> return@guarded invalid()
        }
        active(step)
    }

    override suspend fun lookup(step: OnboardingStep, kind: LookupKind, query: String): StepUpdate = guarded(step) {
        if (step != current) return@guarded invalid()
        try {
            when (kind) {
                LookupKind.POSTAL -> {
                    if (step != ADDRESS || !Validators.isPincode(query)) return@guarded invalid(StepError.INVALID_POSTAL)
                    val found = http.get("v1/onboarding/lookups/pincodes/$query", PincodeDto.serializer())
                    postal = PincodeLookup(found.pincode, found.state, found.district, found.tehsils)
                }
                LookupKind.IFSC -> {
                    if (step !in setOf(BANK_MANUAL, BANK_PROOF) || !Validators.isIfsc(query)) {
                        return@guarded invalid(StepError.INVALID_IFSC)
                    }
                    val found = http.get("v1/onboarding/lookups/ifsc/$query", IfscDto.serializer())
                    branch = IfscLookup(found.ifsc, found.bank, found.branch)
                }
            }
        } catch (error: BffException) {
            if (error.failure != BffFailure.NOT_FOUND && error.failure != BffFailure.VALIDATION) throw error
            return@guarded invalid(if (kind == LookupKind.POSTAL) StepError.INVALID_POSTAL else StepError.INVALID_IFSC)
        }
        active(step)
    }

    override suspend fun upload(step: OnboardingStep, type: DocumentKind, bytes: ByteArray): StepUpdate = guarded(step) {
        val contentType = contentTypeOf(bytes)
        if (step != current || type == DocumentKind.SIGNED_AGREEMENT || type !in requiredDocuments(step) ||
            bytes.size !in 1..DOCUMENT_MAX_BYTES || contentType == null
        ) {
            return@guarded invalid(StepError.UPLOAD_FAILED)
        }
        app = http.upload(
            "v1/onboarding/application/documents",
            mapOf("type" to serial(type), "expectedVersion" to version().toString()),
            contentType, bytes, ApplicationDto.serializer(),
        )
        if (step == BANK_PROOF) readBankProof(type)
        active(step)
    }

    override suspend fun downloadDocument(documentId: String): ByteArray? = runCatching {
        http.getBytes("v1/onboarding/application/documents/$documentId")
    }.getOrNull()

    override suspend fun poll(step: OnboardingStep): StepUpdate = guarded(step) {
        if (step != current) return@guarded invalid()
        when (step) {
            PENNY_DROP -> {
                val check = details().bankCheck
                if (check != null && check.status == CheckStatus.PENDING) {
                    val latest = http.get("v1/onboarding/application/bank-checks/${check.attemptId}", BankCheck.serializer())
                    if (latest.status != CheckStatus.PENDING) reload()
                }
                active(step)
            }
            AADHAAR_WALLET, ESIGN -> pollHosted(step)
            APPLICATION_RECEIVED, REKYC_RECEIVED -> {
                val status = http.get("v1/onboarding/application/status", StatusDto.serializer())
                if (!status.reviewId.isNullOrBlank()) reviewId = status.reviewId
                when (status.status) {
                    StatusValue.APPROVED -> StepUpdate.Finished(OnboardingResult.Completed)
                    StatusValue.REJECTED -> StepUpdate.Finished(OnboardingResult.Rejected)
                    else -> active(step)
                }
            }
            else -> invalid()
        }
    }

    // The BFF has no call to cancel a hosted attempt, so abandoning only stops this session waiting for it.
    override suspend fun abandonHosted(step: OnboardingStep): StepUpdate {
        if (step != current || step !in setOf(AADHAAR_WALLET, ESIGN) || hosted?.status != CheckStatus.PENDING) {
            return invalid()
        }
        return finishHosted(step, CheckStatus.CANCELLED, "CANCELLED")
    }

    // ---- saveStep

    private suspend fun save(step: OnboardingStep, input: StepInput, next: OnboardingStep?): StepUpdate {
        if (step != current) return invalid()
        if (step == APPLICATION_RECEIVED || step == REKYC_RECEIVED) {
            if (input != StepInput.None || next != null) return invalid()
            val reference = application().applicationId
            close()
            return StepUpdate.Finished(OnboardingResult.Pending(reference))
        }
        if (step == PAN_CHECK && input is StepInput.PanRequest) {
            if (next != null) return invalid()
            if (!Validators.text(input.name, 100)) return invalid()
            write("pan-check", PanCheckBody.serializer(), PanCheckBody(version(), input.name))
            return active(PAN_CHECK)
        }
        if (step == AADHAAR_OTP && input is StepInput.AadhaarStart) {
            if (next != null || otp != null) return invalid()
            if (!input.consent) return invalid(StepError.CONSENT_REQUIRED)
            if (!Validators.isAadhaar(input.aadhaar)) return invalid()
            write("aadhaar-otp", AadhaarStartBody.serializer(), AadhaarStartBody(version(), input.aadhaar, true))
            otp = aadhaarChallenge()
            return active(step)
        }
        if ((step == ESIGN || step == AADHAAR_WALLET) && input is StepInput.Consent) {
            if (next != null || hosted?.status in setOf(CheckStatus.PENDING, CheckStatus.SUCCESS)) return invalid()
            if (!input.consent || (step == ESIGN && !details().agreementConsent)) {
                return invalid(StepError.CONSENT_REQUIRED)
            }
            if (step == ESIGN) {
                write("esign", VersionBody.serializer(), VersionBody(version()))
                hosted = application().esign?.let { HostedAttempt(it.attemptId, it.status, it.redirectUrl, it.failureCode) }
            } else {
                write("wallet", WalletBody.serializer(), WalletBody(version(), true))
                hosted = application().wallet?.let { HostedAttempt(it.attemptId, it.status, it.redirectUrl, it.failureCode) }
            }
            return active(step)
        }
        if (next == null || next !in allowedNext(step)) return invalid()

        when (step) {
            GET_STARTED -> {
                if (input !is StepInput.Language) return invalid()
                locale = input.locale
            }
            MOBILE_PAN -> {
                if (input !is StepInput.Identity || !Validators.isMobile(input.mobile) || !Validators.isPan(input.pan)) {
                    return invalid()
                }
                mobile = input.mobile
                pan = input.pan
                // Re-KYC needs only the mobile; the PAN field is accepted and not sent.
                if (rekyc) return moveTo(MOBILE_OTP, challenge = beginVerification())
            }
            AGENT_TYPE -> {
                if (input !is StepInput.Type) return invalid()
                agentType = input.agentType
                return moveTo(MOBILE_OTP, challenge = beginVerification())
            }
            MOBILE_OTP -> {
                if (input !is StepInput.Otp || !Validators.isOtp(input.otp)) return invalid(StepError.INVALID_OTP)
                return verifyMobile(input.otp)
            }
            EMAIL -> {
                if (input !is StepInput.Email || !Validators.isEmail(input.address)) return invalid()
                val reply = http.post(
                    "v1/onboarding/application/email-otp", EmailBody.serializer(), EmailBody(input.address),
                    ChallengeDto.serializer(),
                )
                pendingEmail = input.address.lowercase()
                emailChallengeId = reply.challengeId
                return moveTo(EMAIL_OTP, challenge = challengeOf(reply.expiresIn, reply.resendIn, reply.sendsLeft, null))
            }
            EMAIL_OTP -> {
                val challengeId = emailChallengeId ?: return invalid(StepError.OTP_EXPIRED)
                if (input !is StepInput.Otp || !Validators.isOtp(input.otp)) return invalid(StepError.INVALID_OTP)
                app = http.post(
                    "v1/onboarding/application/email-otp/verify", EmailVerifyBody.serializer(),
                    EmailVerifyBody(input.otp, challengeId), ApplicationDto.serializer(),
                )
                verifiedEmail = pendingEmail
            }
            AADHAAR_OTP -> {
                val session = otp?.sessionRef ?: return invalid(StepError.OTP_EXPIRED)
                if (input !is StepInput.Otp || !Validators.isOtp(input.otp)) return invalid(StepError.INVALID_OTP)
                write(
                    "aadhaar-otp/verify", AadhaarVerifyBody.serializer(),
                    AadhaarVerifyBody(version(), session, input.otp),
                )
            }
            NAME_DECLARATION -> {
                val check = application().panCheck ?: return invalid()
                if (input !is StepInput.DeclareName || !input.consent) return invalid(StepError.CONSENT_REQUIRED)
                if (input.name !in setOf(check.name, check.submittedName)) return invalid()
                write("pan-declaration", PanDeclarationBody.serializer(), PanDeclarationBody(version(), input.name, true))
            }
            PERSONAL_DETAILS -> {
                if (input !is PersonalDetails || !Validators.isPersonal(input)) return invalid()
                val body = input.copy(email = (verifiedEmail ?: input.email).lowercase())
                section("personal", PersonalDetails.serializer(), body)
            }
            ADDRESS -> {
                if (input !is Address || !Validators.isAddress(input)) return invalid()
                section("address", Address.serializer(), input)
            }
            DECLARATIONS -> {
                if (input !is Declarations || !input.selfDeclared) return invalid(StepError.CONSENT_REQUIRED)
                section("declarations", Declarations.serializer(), input)
            }
            BUSINESS_DETAILS -> {
                if (input !is BusinessDetails || !Validators.isBusiness(input) || input.category !in categories()) {
                    return invalid()
                }
                section("business", BusinessDetails.serializer(), input)
                checkGstin()
            }
            BANK_MANUAL, BANK_PROOF -> {
                if (input !is BankAccount || !Validators.isBank(input) ||
                    (step == BANK_PROOF && DocumentKind.BANK_PROOF !in details().documents)
                ) return invalid()
                write(
                    "bank-checks", BankStartBody.serializer(),
                    BankStartBody(version(), input.accountNumber, input.ifsc, input.holderName),
                )
            }
            BANK_MISMATCH_CONSENT -> {
                val check = details().bankCheck ?: return invalid()
                if (input !is StepInput.Consent || !input.consent) return invalid(StepError.CONSENT_REQUIRED)
                write(
                    "bank-mismatch-consent", BankConsentBody.serializer(),
                    BankConsentBody(version(), check.attemptId, true),
                )
            }
            TERMS -> {
                if (input !is StepInput.Terms || !input.consent) return invalid(StepError.CONSENT_REQUIRED)
                if (input.termsVersion != TERMS_VERSION) return invalid()
                acceptTerms()
                termsReset = false
            }
            REKYC_SUBMIT -> {
                if (input != StepInput.None) return invalid()
                submit()
            }
            ESIGN -> {
                if (input != StepInput.None) return invalid()
                submit()
            }
            else -> if (input != StepInput.None) return invalid()
        }

        // Branches inside an edit still run their checks. Only a completed edit returns to review.
        val returning = editReturn == next
        val submitted = step == REKYC_SUBMIT || step == ESIGN
        if (returning) endEdit()
        if (submitted) history.clear()
        return moveTo(next, rememberPrevious = !submitted && !returning)
    }

    private suspend fun beginVerification(): OtpChallenge {
        val reference = rekycReference
        val reply = if (reference == null) {
            val type = agentType ?: throw BffException(BffFailure.VALIDATION)
            http.post(
                "v1/onboarding/sessions", StartBody.serializer(),
                StartBody(mobile, pan, type, if (locale == OnboardingLocale.HI) ApiLocale.HI else ApiLocale.EN),
                MobileChallengeDto.serializer(), authorized = false,
            )
        } else {
            http.post(
                "v1/onboarding/rekyc-sessions", RekycBody.serializer(), RekycBody(reference, mobile),
                MobileChallengeDto.serializer(), authorized = false,
            )
        }
        sessionId = reply.sessionId
        return challengeOf(reply.expiresIn, reply.resendIn, reply.sendsLeft, reply.sessionId)
    }

    private suspend fun verifyMobile(code: String): StepUpdate {
        val id = sessionId ?: return invalid(StepError.OTP_EXPIRED)
        val reply = http.post(
            "v1/onboarding/sessions/$id/otp/verify", OtpBody.serializer(), OtpBody(code),
            TokenDto.serializer(), authorized = false,
        )
        http.setToken(reply.accessToken, reply.expiresIn)
        sessionId = null
        app = reply.application
        history.clear()
        return moveTo(resumeStep(reply.application), rememberPrevious = false)
    }

    private suspend fun acceptTerms() {
        if (application().agreementConsent == null) {
            write(
                "agreement-consent", AgreementConsentBody.serializer(),
                AgreementConsentBody(version(), TERMS_VERSION, true),
            )
        }
        if (application().agreement == null) {
            write("agreement", VersionBody.serializer(), VersionBody(version()))
        }
    }

    private suspend fun submit() {
        val body = SubmitBody(version(), Iso.format(wallClockMillis()))
        write("submit", SubmitBody.serializer(), body)
    }

    // A GSTIN check never blocks the flow: only an ended session stops it.
    private suspend fun checkGstin() {
        if (application().sections.business?.gstin == null) return
        try {
            write("gstin-check", VersionBody.serializer(), VersionBody(version()))
        } catch (error: BffException) {
            if (error.failure == BffFailure.SESSION_EXPIRED) throw error
            runCatching { reload() }
        }
    }

    private suspend fun readBankProof(type: DocumentKind) {
        val document = application().documents.lastOrNull { it.type == type } ?: return
        write("bank-ocr", OcrBody.serializer(), OcrBody(version(), document.documentId))
        val fields = application().bankOcr?.fields ?: return
        try {
            val found = http.get("v1/onboarding/lookups/ifsc/${fields.ifsc}", IfscDto.serializer())
            branch = IfscLookup(found.ifsc, found.bank, found.branch)
        } catch (error: BffException) {
            if (error.failure == BffFailure.SESSION_EXPIRED) throw error
        }
    }

    private suspend fun pollHosted(step: OnboardingStep): StepUpdate {
        val attempt = hosted ?: return invalid()
        if (attempt.status != CheckStatus.PENDING) return active(step)
        val (status, redirect, failure) = if (step == ESIGN) {
            http.get("v1/onboarding/application/esign/${attempt.attemptId}", EsignDto.serializer())
                .let { Triple(it.status, it.redirectUrl, it.failureCode) }
        } else {
            http.get("v1/onboarding/application/wallet/${attempt.attemptId}", WalletDto.serializer())
                .let { Triple(it.status, it.redirectUrl, it.failureCode) }
        }
        if (status == CheckStatus.PENDING) {
            hosted = attempt.copy(redirectUrl = redirect)
            return active(step)
        }
        if (status == CheckStatus.SUCCESS) reload()
        return finishHosted(step, status, failure)
    }

    private fun finishHosted(step: OnboardingStep, status: CheckStatus, failure: String?): StepUpdate {
        if (step == ESIGN && status != CheckStatus.SUCCESS) {
            termsReset = true
            if (history.lastOrNull() == TERMS) history.removeAt(history.lastIndex)
            return moveTo(
                TERMS, false,
                if (status == CheckStatus.CANCELLED) StepError.SIGNING_CANCELLED else StepError.SIGNING_FAILED,
            )
        }
        hosted = checkNotNull(hosted).copy(status = status, failureCode = failure)
        val notice = when (status) {
            CheckStatus.CANCELLED -> StepError.WALLET_CANCELLED
            CheckStatus.FAILED -> StepError.WALLET_FAILED
            else -> null
        }
        return active(step, notice)
    }

    // ---- Server calls

    private suspend fun <B> write(path: String, serializer: kotlinx.serialization.KSerializer<B>, body: B) {
        app = http.post("v1/onboarding/application/$path", serializer, body, ApplicationDto.serializer(), idempotent = true)
    }

    private suspend fun <T> section(name: String, serializer: kotlinx.serialization.KSerializer<T>, data: T) {
        app = http.put(
            "v1/onboarding/application/sections/$name", SectionBody.serializer(serializer),
            SectionBody(version(), data), ApplicationDto.serializer(),
        )
    }

    private suspend fun reload() {
        app = http.get("v1/onboarding/application", ApplicationDto.serializer())
    }

    private fun application(): ApplicationDto = app ?: throw BffException(BffFailure.SESSION_EXPIRED, 401)
    private fun version(): Long = application().version

    private fun serial(type: DocumentKind) =
        bffJson.encodeToString(DocumentKind.serializer(), type).trim('"')

    private fun contentTypeOf(bytes: ByteArray): String? = when {
        bytes.size >= 3 && bytes[0] == 0xff.toByte() && bytes[1] == 0xd8.toByte() && bytes[2] == 0xff.toByte() -> "image/jpeg"
        bytes.size >= 4 && bytes[0] == 0x89.toByte() && bytes[1] == 0x50.toByte() && bytes[2] == 0x4e.toByte() &&
            bytes[3] == 0x47.toByte() -> "image/png"
        bytes.size >= 5 && String(bytes, 0, 5, Charsets.ISO_8859_1) == "%PDF-" -> "application/pdf"
        else -> null
    }

    // ---- Errors

    private suspend fun guarded(step: OnboardingStep, block: suspend () -> StepUpdate): StepUpdate = try {
        block()
    } catch (error: BffException) {
        failure(error, step)
    }

    private suspend fun failure(error: BffException, step: OnboardingStep): StepUpdate = when (error.failure) {
        BffFailure.SESSION_EXPIRED -> backToOtp(error.requestId)
        BffFailure.VERSION_CONFLICT -> reloadThen(step, stay = true, requestId = error.requestId)
        BffFailure.STEP_UNAVAILABLE, BffFailure.INCOMPLETE -> reloadThen(step, stay = false, requestId = error.requestId)
        BffFailure.RATE_LIMITED -> invalid(StepError.RATE_LIMITED, error.requestId)
        BffFailure.OTP_INVALID -> invalid(StepError.INVALID_OTP, error.requestId)
        BffFailure.OTP_EXPIRED -> invalid(StepError.OTP_EXPIRED, error.requestId)
        BffFailure.OTP_LOCKED -> invalid(StepError.OTP_LOCKED, error.requestId)
        BffFailure.OTP_COOLDOWN -> {
            otp = otp?.copy(resendAtMillis = nowMillis() + (error.retryAfterSeconds ?: 30) * 1_000L)
            invalid(StepError.WAIT_TO_RESEND, error.requestId)
        }
        BffFailure.EMAIL_NOT_VERIFIED -> moveTo(
            EMAIL, rememberPrevious = false, notice = StepError.STEP_CHANGED, noticeRequestId = error.requestId,
        )
        BffFailure.FILE_REJECTED -> invalid(StepError.UPLOAD_FAILED, error.requestId)
        BffFailure.VALIDATION -> invalid(StepError.INVALID_INPUT, error.requestId)
        else -> invalid(StepError.REQUEST_FAILED, error.requestId)
    }

    // A conflicting version means another device or a retry changed the application: reload and show it.
    private suspend fun reloadThen(step: OnboardingStep, stay: Boolean, requestId: String? = null): StepUpdate {
        try {
            reload()
        } catch (error: BffException) {
            return if (error.failure == BffFailure.SESSION_EXPIRED) backToOtp(error.requestId)
            else invalid(StepError.REQUEST_FAILED, error.requestId)
        }
        if (stay) return active(step, StepError.STEP_CHANGED, requestId)
        history.clear()
        endEdit()
        return moveTo(
            resumeStep(checkNotNull(app)),
            rememberPrevious = false,
            notice = StepError.STEP_CHANGED,
            noticeRequestId = requestId,
        )
    }

    // The token is gone (idle, absolute limit or revoked). Verify the mobile again; the application resumes.
    private suspend fun backToOtp(requestId: String? = null): StepUpdate {
        client?.clearToken()
        app = null
        history.clear()
        endEdit()
        if (mobile.isBlank()) return StepUpdate.Finished(OnboardingResult.Failed("SESSION_EXPIRED"))
        return try {
            moveTo(MOBILE_OTP, false, StepError.SESSION_EXPIRED, beginVerification(), noticeRequestId = requestId)
        } catch (_: BffException) {
            StepUpdate.Finished(OnboardingResult.Failed("SESSION_EXPIRED"))
        }
    }

    // ---- Step state

    private fun resumeStep(a: ApplicationDto): OnboardingStep = when {
        a.status == ApplicationStatus.SUBMITTED -> if (rekyc) REKYC_RECEIVED else APPLICATION_RECEIVED
        rekyc && a.currentStep == ServerStep.ESIGN -> rekycAfterReview(a) ?: REKYC_REQUIREMENTS
        rekyc && a.readyToSubmit -> REKYC_SUBMIT
        rekyc -> REKYC_REQUIREMENTS
        else -> when (a.currentStep) {
            ServerStep.EMAIL -> EMAIL
            ServerStep.PAN -> PAN_CHECK
            ServerStep.PAN_DECLARATION -> NAME_DECLARATION
            ServerStep.PERSONAL -> PERSONAL_DETAILS
            ServerStep.AADHAAR -> AADHAAR_METHOD
            ServerStep.ADDRESS -> ADDRESS
            ServerStep.DECLARATIONS -> DECLARATIONS
            ServerStep.BUSINESS -> BUSINESS_DETAILS
            ServerStep.DOCUMENTS -> DOCUMENTS
            ServerStep.BANK -> BANK_ACCOUNT
            ServerStep.BANK_MISMATCH -> BANK_NAME_MISMATCH
            ServerStep.CORRECTIONS, ServerStep.REVIEW -> REVIEW
            ServerStep.ESIGN, ServerStep.SUBMIT -> ESIGN
            ServerStep.SUBMITTED -> APPLICATION_RECEIVED
        }
    }

    private fun moveTo(
        step: OnboardingStep,
        rememberPrevious: Boolean = true,
        notice: StepError? = null,
        challenge: OtpChallenge? = null,
        noticeRequestId: String? = null,
    ): StepUpdate {
        if (rememberPrevious) current?.let(history::add)
        if (current != step) hosted = null
        current = step
        otp = challenge
        if (step == BANK_ACCOUNT) branch = null
        if (hosted == null) hosted = resumedAttempt(step)
        return active(step, notice, noticeRequestId)
    }

    // Reopening a pending or finished attempt resumes it. Failed and cancelled attempts start clean.
    private fun resumedAttempt(step: OnboardingStep): HostedAttempt? {
        val a = app ?: return null
        val attempt = when (step) {
            ESIGN -> a.esign?.let { HostedAttempt(it.attemptId, it.status, it.redirectUrl, it.failureCode) }
            AADHAAR_WALLET -> a.wallet?.let { HostedAttempt(it.attemptId, it.status, it.redirectUrl, it.failureCode) }
            else -> null
        }
        return attempt?.takeIf { it.status == CheckStatus.PENDING || it.status == CheckStatus.SUCCESS }
    }

    private fun active(step: OnboardingStep, notice: StepError? = null, noticeRequestId: String? = null) = StepUpdate.Active(
        StepState(
            currentStep = step,
            allowedNextSteps = allowedNext(step),
            canGoBack = history.isNotEmpty() || editReturn != null,
            agentType = app?.agentType ?: agentType,
            otp = otp,
            details = details(),
            hosted = hosted,
            postal = postal,
            branch = branch,
            businessCategories = categories(),
            requiredDocuments = requiredDocuments(step),
            corrections = app?.corrections.orEmpty(),
            correctedSections = app?.correctedSections.orEmpty().toSet(),
            editableSteps = editableSteps(step),
            termsVersion = TERMS_VERSION,
            hostedOrigins = hostedOrigins,
            pollsStatus = step == APPLICATION_RECEIVED || step == REKYC_RECEIVED,
            applicationRef = app?.applicationId,
            reviewId = app?.reviewId ?: reviewId,
            support = app?.support?.let { SupportContact(it.phone, it.email) },
        ),
        notice,
        noticeRequestId,
    )

    private fun details(): ApplicationDetails {
        val a = app ?: return ApplicationDetails()
        val personal = (a.sections.personal ?: PersonalDetails()).copy(email = verifiedEmail.orEmpty())
        val ocr = a.bankOcr
        return ApplicationDetails(
            panCheck = a.panCheck,
            personal = personal,
            address = a.sections.address ?: a.aadhaar?.address ?: Address(),
            declarations = a.sections.declarations,
            business = a.sections.business ?: BusinessDetails(),
            bankCheck = a.bankCheck,
            bankOcr = ocr?.let {
                BankOcr(it.documentId, it.status, it.fields?.let { f -> BankAccount(f.accountNumber, f.ifsc, f.holderName) })
            },
            documents = a.documents.associate { it.type to it.documentId },
            documentStatuses = a.documents.associate {
                val status = when (it.reviewStatus) {
                    DocumentReviewStatus.ACCEPTED -> DocumentAcceptanceStatus.ACCEPTED
                    DocumentReviewStatus.REJECTED -> DocumentAcceptanceStatus.REJECTED
                    DocumentReviewStatus.UPLOADED -> DocumentAcceptanceStatus.UPLOADED
                }
                it.type to DocumentReviewInfo(status, it.reasonCode)
            },
            aadhaarVerified = a.aadhaar != null,
            agreementConsent = a.agreementConsent != null && !termsReset,
        )
    }

    private fun categories() = if ((app?.agentType ?: agentType) == AgentType.DISTRIBUTOR) {
        listOf("wholesale", "distribution")
    } else listOf("retail", "services")

    private fun requiredDocuments(step: OnboardingStep): Set<DocumentKind> {
        val a = app ?: return emptySet()
        return when (step) {
            DOCUMENTS -> a.requiredDocumentTypes.filter { it != DocumentKind.BANK_PROOF && it in a.allowedDocumentTypes }.toSet()
            BANK_PROOF -> if (DocumentKind.BANK_PROOF in a.allowedDocumentTypes) setOf(DocumentKind.BANK_PROOF) else emptySet()
            REKYC_CORRECTIONS -> a.corrections.filterIsInstance<Correction.Document>().map { it.key }
                .filter { it != DocumentKind.SIGNED_AGREEMENT && it in a.allowedDocumentTypes }.toSet()
            else -> emptySet()
        }
    }

    private fun editableSteps(step: OnboardingStep): Set<OnboardingStep> {
        val a = app ?: return emptySet()
        return when (step) {
            REVIEW -> if (rekyc) emptySet() else buildSet {
                a.editableSections.forEach { add(it.step) }
                add(PAN_CHECK)
                add(AADHAAR_METHOD)
                add(BANK_ACCOUNT)
                if (a.allowedDocumentTypes.isNotEmpty()) add(DOCUMENTS)
            }
            REKYC_CORRECTIONS, REKYC_REVIEW ->
                a.corrections.filterIsInstance<Correction.Section>().map { it.key.step }.toSet()
            else -> emptySet()
        }
    }

    private fun rekycAfterReview(a: ApplicationDto): OnboardingStep? =
        when (a.currentStep) {
            ServerStep.REVIEW -> TERMS
            ServerStep.ESIGN -> if (a.agreement == null || termsReset) TERMS else ESIGN
            ServerStep.SUBMIT -> REKYC_SUBMIT.takeIf { a.readyToSubmit }
            else -> null
        }

    private fun allowedNext(step: OnboardingStep): Set<OnboardingStep> {
        fun after(normal: OnboardingStep) = setOf(editReturn ?: normal)
        val a = app
        val details = details()
        return when (step) {
            GET_STARTED -> setOf(MOBILE_PAN)
            MOBILE_PAN -> if (rekyc) setOf(MOBILE_OTP) else setOf(AGENT_TYPE)
            AGENT_TYPE -> setOf(MOBILE_OTP)
            // The real next step comes from the server application once the code is verified.
            MOBILE_OTP -> if (rekyc) setOf(REKYC_REQUIREMENTS) else setOf(EMAIL)
            EMAIL -> setOf(EMAIL_OTP)
            EMAIL_OTP -> setOf(PAN_CHECK)
            PAN_CHECK -> when {
                details.panCheck?.status != PanStatus.ACTIVE -> emptySet()
                details.panCheck?.nameMatch == NameMatch.MISMATCH && details.panCheck?.declaration == null ->
                    setOf(NAME_DECLARATION)
                else -> after(PERSONAL_DETAILS)
            }
            NAME_DECLARATION -> after(PERSONAL_DETAILS)
            PERSONAL_DETAILS -> after(AADHAAR_METHOD)
            AADHAAR_METHOD -> setOf(AADHAAR_OTP, AADHAAR_WALLET)
            AADHAAR_OTP -> if (otp != null) after(ADDRESS) else emptySet()
            AADHAAR_WALLET -> if (hosted?.status == CheckStatus.SUCCESS) after(ADDRESS) else emptySet()
            ADDRESS -> after(DECLARATIONS)
            DECLARATIONS -> after(BUSINESS_DETAILS)
            BUSINESS_DETAILS -> after(DOCUMENTS)
            DOCUMENTS -> if (details.documents.keys.containsAll(requiredDocuments(step))) after(BANK_ACCOUNT) else emptySet()
            BANK_ACCOUNT ->
                if (requiredDocuments(BANK_PROOF).isEmpty()) setOf(BANK_MANUAL) else setOf(BANK_MANUAL, BANK_PROOF)
            BANK_MANUAL, BANK_PROOF -> setOf(PENNY_DROP)
            PENNY_DROP -> when {
                details.bankCheck?.status == CheckStatus.FAILED -> setOf(BANK_ACCOUNT)
                details.bankCheck?.status != CheckStatus.SUCCESS -> emptySet()
                details.bankCheck?.nameMatch == NameMatch.MISMATCH && details.bankCheck?.mismatchAcceptedAt == null ->
                    setOf(BANK_NAME_MISMATCH)
                else -> after(REVIEW)
            }
            BANK_NAME_MISMATCH -> setOf(BANK_MISMATCH_CONSENT, BANK_ACCOUNT)
            BANK_MISMATCH_CONSENT -> after(REVIEW)
            REVIEW -> setOf(TERMS)
            TERMS -> setOf(ESIGN)
            ESIGN -> when {
                hosted?.status != CheckStatus.SUCCESS -> emptySet()
                !rekyc -> setOf(APPLICATION_RECEIVED)
                a?.readyToSubmit == true -> setOf(REKYC_RECEIVED)
                else -> emptySet()
            }
            APPLICATION_RECEIVED, REKYC_RECEIVED -> emptySet()
            REKYC_REQUIREMENTS -> setOf(REKYC_CORRECTIONS)
            REKYC_CORRECTIONS -> if (a?.let(::rekycAfterReview) != null) setOf(REKYC_REVIEW) else emptySet()
            REKYC_REVIEW -> setOfNotNull(a?.let(::rekycAfterReview))
            REKYC_SUBMIT -> if (a?.readyToSubmit == true) setOf(REKYC_RECEIVED) else emptySet()
        }
    }

    private fun endEdit() {
        while (history.size > editHistorySize) history.removeAt(history.lastIndex)
        editReturn = null
        editRoot = null
        editHistorySize = 0
    }

    // ---- OTP timers use the monotonic clock; server timestamps are converted once.

    private fun challengeOf(expiresIn: Int, resendIn: Int?, sendsLeft: Int, sessionRef: String?): OtpChallenge {
        val now = nowMillis()
        val expires = now + expiresIn * 1_000L
        return OtpChallenge(resendIn?.let { now + it * 1_000L } ?: expires, expires, sessionRef, sendsLeft)
    }

    private fun aadhaarChallenge(): OtpChallenge? {
        val session = application().aadhaarOtp ?: return null
        val now = nowMillis()
        val wall = wallClockMillis()
        fun remaining(value: String?) = value?.let(Iso::parse)?.let { (it - wall).coerceAtLeast(0) }
        val expires = now + (remaining(session.expiresAt) ?: DEFAULT_OTP_MILLIS)
        val resend = remaining(session.resendAvailableAt)?.let { now + it } ?: expires
        return OtpChallenge(resend, expires, session.sessionRef, session.sendsLeft)
    }

    private fun invalid(error: StepError = StepError.INVALID_INPUT, requestId: String? = null) =
        StepUpdate.Invalid(error, requestId)

    private companion object {
        const val TERMS_VERSION = "draft.20"
        const val DEFAULT_OTP_MILLIS = 300_000L
    }
}
