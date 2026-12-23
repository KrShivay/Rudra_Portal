package dev.rd.onboarding.flow

import dev.rd.kit.location.IndianStates
import dev.rd.onboarding.OnboardingMode
import dev.rd.onboarding.OnboardingRequest
import dev.rd.onboarding.OnboardingResult
import dev.rd.onboarding.config.ConfigRepository
import dev.rd.onboarding.config.ConfigStepId
import dev.rd.onboarding.config.OnboardingConfigDto
import dev.rd.onboarding.config.parseOnboardingConfigResponse
import dev.rd.onboarding.flow.OnboardingStep.*
import java.io.File
import java.util.UUID
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

internal data class FakeScenario(
    val resumeAt: OnboardingStep? = null,
    val corrections: List<Correction> = listOf(
        Correction.Section(CorrectionSection.ADDRESS, "ADDRESS_PROOF_MISMATCH"),
        Correction.Document(DocumentKind.SHOP_PHOTO, "DOCUMENT_UNREADABLE"),
    ),
)

/** In-memory simulator. Its checkpoint contains no credentials, full identifiers, or image bytes. */
internal class FakeOnboardingRepository(
    private val nowMillis: () -> Long,
    private val scenario: FakeScenario = FakeScenario(),
    private val configRepository: ConfigRepository? = null,
) : OnboardingRepository {
    @Serializable
    private data class Checkpoint(
        val current: OnboardingStep,
        val applicationRef: String,
        val history: List<OnboardingStep>,
        val agentType: AgentType?,
        val personal: PersonalDetails,
        val address: Address,
        val declarations: Declarations?,
        val business: BusinessDetails,
        val panCheck: PanCheck?,
        val aadhaarVerified: Boolean,
        val bankCheck: BankCheck?,
        val documents: Map<DocumentKind, String>,
        val corrections: List<Correction>,
        val correctedSections: Set<CorrectionSection>,
        val pendingBankOutcome: Int,
        val esignOutcome: CheckStatus,
        val signingTried: Boolean,
        val editReturn: OnboardingStep?,
        val editRoot: OnboardingStep?,
        val editHistorySize: Int,
        val agreementConsent: Boolean,
        val panMismatch: Boolean,
        val panInactive: Boolean,
        val walletOutcome: CheckStatus,
        val mobileMasked: String? = null,
        val panMasked: String? = null,
    )

    private val history = mutableListOf<OnboardingStep>()
    private var current: OnboardingStep? = null
    private var applicationRef: String? = null
    private var mobileMasked: String? = null
    private var panMasked: String? = null
    private var agentType: AgentType? = null
    private var otp: OtpChallenge? = null
    private var details = ApplicationDetails()
    private var postal: PincodeLookup? = null
    private var branch: IfscLookup? = null
    private var hosted: HostedAttempt? = null
    private var hostedPolls = 0
    private var pendingBankOutcome = 0
    private var bankReadyAt = 0L
    private var panMismatch = false
    private var panInactive = false
    private var walletOutcome = CheckStatus.SUCCESS
    private var esignOutcome = CheckStatus.SUCCESS
    private var signingTried = false
    private var corrections = emptyList<Correction>()
    private var correctedSections = emptySet<CorrectionSection>()
    private var editReturn: OnboardingStep? = null
    private var editRoot: OnboardingStep? = null
    private var editHistorySize = 0
    private val uploadedBytes = HashMap<String, ByteArray>()

    override suspend fun start(request: OnboardingRequest): StepUpdate {
        close()
        return when (request.mode) {
            OnboardingMode.NewAgent, is OnboardingMode.Resume -> moveTo(GET_STARTED)
            is OnboardingMode.ReKyc -> {
                applicationRef = UUID.randomUUID().toString()
                mobileMasked = "XXXXXX3210"
                panMasked = "XXXXXX234F"
                corrections = scenario.corrections
                agentType = AgentType.AGENT
                details = ApplicationDetails(
                    personal = PersonalDetails("Sample Agent", "1990-01-01", "agent@example.test"),
                    address = sampleAddress,
                )
                moveTo(REKYC_REQUIREMENTS)
            }
        }
    }

    override fun checkpoint(): String? {
        val step = current ?: return null
        return Json.encodeToString(
            Checkpoint.serializer(),
            Checkpoint(
                step, applicationRef.orEmpty(), history.toList(), agentType, details.personal,
                details.address, details.declarations, details.business.copy(gstin = null),
                details.panCheck, details.aadhaarVerified, details.bankCheck?.copy(accountMasked = ""),
                details.documents, corrections, correctedSections, pendingBankOutcome, esignOutcome,
                signingTried, editReturn, editRoot, editHistorySize, details.agreementConsent,
                panMismatch, panInactive, walletOutcome, mobileMasked, panMasked,
            ),
        )
    }

    override suspend fun restore(checkpoint: String): StepUpdate {
        val saved = Json.decodeFromString(Checkpoint.serializer(), checkpoint)
        close()
        applicationRef = saved.applicationRef.takeIf { it.isNotBlank() }
        mobileMasked = saved.mobileMasked
        panMasked = saved.panMasked
        history.addAll(saved.history)
        agentType = saved.agentType
        details = ApplicationDetails(
            panCheck = saved.panCheck, personal = saved.personal, address = saved.address,
            declarations = saved.declarations, business = saved.business, bankCheck = saved.bankCheck,
            documents = saved.documents, aadhaarVerified = saved.aadhaarVerified,
            agreementConsent = saved.agreementConsent,
        )
        corrections = saved.corrections
        correctedSections = saved.correctedSections
        pendingBankOutcome = saved.pendingBankOutcome
        esignOutcome = saved.esignOutcome
        signingTried = saved.signingTried
        editReturn = saved.editReturn
        editRoot = saved.editRoot
        editHistorySize = saved.editHistorySize
        panMismatch = saved.panMismatch
        panInactive = saved.panInactive
        walletOutcome = saved.walletOutcome
        return moveTo(saved.current, rememberPrevious = false)
    }

    override suspend fun saveStep(step: OnboardingStep, input: StepInput, next: OnboardingStep?): StepUpdate {
        if (step != current) return invalid()
        if (step == APPLICATION_RECEIVED || step == REKYC_RECEIVED) {
            if (input != StepInput.None || next != null) return invalid()
            val ref = checkNotNull(applicationRef)
            close()
            return StepUpdate.Finished(OnboardingResult.Pending(ref))
        }
        if (step == PAN_CHECK && input is StepInput.PanRequest) {
            if (next != null) return invalid()
            return checkPan(input)
        }
        if (step == AADHAAR_OTP && input is StepInput.AadhaarStart) {
            if (next != null || otp != null) return invalid()
            if (!input.consent) return invalid(StepError.CONSENT_REQUIRED)
            if (!Validators.isAadhaar(input.aadhaar)) return invalid()
            otp = newChallenge()
            return active(step)
        }
        if ((step == ESIGN || step == AADHAAR_WALLET) && input is StepInput.Consent) {
            if (next != null || hosted?.status in setOf(CheckStatus.PENDING, CheckStatus.SUCCESS)) return invalid()
            if (!input.consent || (step == ESIGN && !details.agreementConsent)) {
                return invalid(StepError.CONSENT_REQUIRED)
            }
            hosted = HostedAttempt(uuid(), CheckStatus.PENDING, redirectUrl = null)
            hostedPolls = 0
            return active(step)
        }
        if (next == null || next !in allowedNext(step)) return invalid()

        when (step) {
            GET_STARTED -> if (input !is StepInput.Language) return invalid()
            MOBILE_PAN -> {
                if (input !is StepInput.Identity || !Validators.isMobile(input.mobile) || !Validators.isPan(input.pan)) {
                    return invalid()
                }
                mobileMasked = "XXXXXX${input.mobile.takeLast(4)}"
                panMasked = "XXXXXX${input.pan.takeLast(4)}"
                panMismatch = input.pan.endsWith("M")
                panInactive = input.pan.endsWith("F")
                walletOutcome = when (input.pan.last()) {
                    'W' -> CheckStatus.FAILED
                    'X' -> CheckStatus.CANCELLED
                    else -> CheckStatus.SUCCESS
                }
                esignOutcome = when (input.mobile.last()) {
                    '7' -> CheckStatus.FAILED
                    '8' -> CheckStatus.CANCELLED
                    else -> CheckStatus.SUCCESS
                }
            }
            MOBILE_OTP, EMAIL_OTP, AADHAAR_OTP -> {
                val challenge = otp ?: return invalid(StepError.OTP_EXPIRED)
                if (nowMillis() >= challenge.expiresAtMillis) return invalid(StepError.OTP_EXPIRED)
                if (input !is StepInput.Otp || input.otp != DEMO_OTP) return invalid(StepError.INVALID_OTP)
                if (step == MOBILE_OTP && next != AGENT_TYPE && next != ALREADY_REGISTERED) {
                    applicationRef = UUID.randomUUID().toString()
                    agentType = AgentType.AGENT
                    if (next == REKYC_REQUIREMENTS) corrections = scenario.corrections
                }
                if (step == AADHAAR_OTP) verifyAadhaar()
            }
            EMAIL -> {
                if (input !is StepInput.Email || !Validators.isEmail(input.address)) return invalid()
                details = details.copy(personal = details.personal.copy(email = input.address))
            }
            AGENT_TYPE -> {
                if (input !is StepInput.Type) return invalid()
                agentType = input.agentType
                applicationRef = UUID.randomUUID().toString()
            }
            NAME_DECLARATION -> {
                val check = details.panCheck ?: return invalid()
                if (input !is StepInput.DeclareName || !input.consent) return invalid(StepError.CONSENT_REQUIRED)
                if (input.name !in setOf(check.name, check.submittedName)) return invalid()
                details = details.copy(
                    panCheck = check.copy(declaration = PanDeclaration(input.name, SAMPLE_TIME)),
                    personal = if (corrections.isEmpty()) details.personal.copy(name = input.name) else details.personal,
                )
            }
            PERSONAL_DETAILS -> {
                if (input !is PersonalDetails || !Validators.isPersonal(input)) return invalid()
                details = details.copy(personal = input)
            }
            ADDRESS -> {
                if (input !is Address || !Validators.isAddress(input) || !validPostal(input)) return invalid()
                details = details.copy(address = input)
            }
            DECLARATIONS -> {
                if (input !is Declarations || !input.selfDeclared) return invalid(StepError.CONSENT_REQUIRED)
                details = details.copy(declarations = input)
            }
            BUSINESS_DETAILS -> {
                if (input !is BusinessDetails || !Validators.isBusiness(input) || input.category !in categories()) {
                    return invalid()
                }
                details = details.copy(business = input)
            }
            BANK_MANUAL, BANK_PROOF -> {
                if (input !is BankAccount || !Validators.isBank(input) || branch?.ifsc != input.ifsc ||
                    (step == BANK_PROOF && DocumentKind.BANK_PROOF !in details.documents)
                ) return invalid()
                startBank(input)
            }
            BANK_MISMATCH_CONSENT -> {
                val check = details.bankCheck ?: return invalid()
                if (input !is StepInput.Consent || !input.consent) return invalid(StepError.CONSENT_REQUIRED)
                details = details.copy(bankCheck = check.copy(mismatchAcceptedAt = SAMPLE_TIME))
            }
            TERMS -> {
                if (input !is StepInput.Terms || !input.consent) return invalid(StepError.CONSENT_REQUIRED)
                if (input.termsVersion != TERMS_VERSION) return invalid()
                details = details.copy(
                    agreementConsent = true,
                    agreementDocumentId = details.agreementDocumentId ?: "fake-agreement-doc",
                )
            }
            else -> if (input != StepInput.None) return invalid()
        }

        // Branches inside an edit still run their checks. Only a completed edit returns to review.
        val returning = editReturn == next
        val submitted = step == REKYC_SUBMIT || step == ESIGN
        val identityReady = step == MOBILE_OTP || step == AGENT_TYPE
        if (returning) {
            CorrectionSection.entries.firstOrNull { it.step == editRoot }?.let {
                correctedSections = correctedSections + it
            }
            endEdit()
        }
        if (submitted || identityReady) history.clear()
        return moveTo(next, rememberPrevious = !submitted && !identityReady && !returning)
    }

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

    private fun endEdit() {
        while (history.size > editHistorySize) history.removeAt(history.lastIndex)
        editReturn = null
        editRoot = null
        editHistorySize = 0
        uploadedBytes.values.forEach { it.fill(0) }
        uploadedBytes.clear()
    }

    override suspend fun resendOtp(step: OnboardingStep): StepUpdate {
        val challenge = otp ?: return invalid()
        if (step != current) return invalid()
        if (challenge.sendsLeft == 0) return invalid(StepError.OTP_SEND_LIMIT)
        if (nowMillis() < challenge.resendAtMillis) return invalid(StepError.WAIT_TO_RESEND)
        otp = newChallenge(challenge.sendsLeft - 1)
        return active(step)
    }

    override suspend fun lookup(step: OnboardingStep, kind: LookupKind, query: String): StepUpdate {
        if (step != current) return invalid()
        when (kind) {
            LookupKind.POSTAL -> {
                if (step != ADDRESS || !Validators.isPincode(query)) return invalid(StepError.INVALID_POSTAL)
                postal = PincodeLookup(query, "Delhi", "New Delhi", listOf("Chanakyapuri", "Vasant Vihar"))
            }
            LookupKind.IFSC -> {
                if (step !in setOf(BANK_MANUAL, BANK_PROOF) || !Validators.isIfsc(query)) {
                    return invalid(StepError.INVALID_IFSC)
                }
                branch = IfscLookup(query, "Sample Bank", "New Delhi")
            }
        }
        return active(step)
    }

    override suspend fun upload(
        step: OnboardingStep,
        type: DocumentKind,
        bytes: ByteArray,
        subtype: String?,
    ): StepUpdate {
        if (step != current || type == DocumentKind.SIGNED_AGREEMENT ||
            type !in requiredDocuments(step) || bytes.size !in 1..DOCUMENT_MAX_BYTES ||
            bytes.size < 4 || bytes[0] != 0xff.toByte() || bytes[1] != 0xd8.toByte()
        ) {
            return invalid(StepError.UPLOAD_FAILED)
        }
        val documentId = uuid()
        uploadedBytes[documentId] = bytes.copyOf()
        details = details.copy(documents = details.documents + (type to documentId))
        if (step == BANK_PROOF) {
            val fields = BankAccount("1234567891", "SBIN0000001", "Sample Agent")
            details = details.copy(bankOcr = BankOcr(documentId, CheckStatus.SUCCESS, fields))
            branch = IfscLookup(fields.ifsc, "Sample Bank", "New Delhi")
        }
        return active(step)
    }

    override suspend fun downloadDocument(documentId: String): ByteArray? =
        uploadedBytes[documentId]?.copyOf()

    override suspend fun downloadAgreement(documentId: String): ByteArray? =
        MINIMAL_PDF_BYTES.takeIf { documentId == details.agreementDocumentId }?.copyOf()

    override suspend fun poll(step: OnboardingStep): StepUpdate {
        if (step != current) return invalid()
        if (step == PENNY_DROP) {
            if (nowMillis() >= bankReadyAt && details.bankCheck?.status == CheckStatus.PENDING) resolveBank()
            return active(step)
        }
        if (step !in setOf(AADHAAR_WALLET, ESIGN)) return invalid()
        val attempt = hosted ?: return invalid()
        if (attempt.status != CheckStatus.PENDING || ++hostedPolls < 2) return active(step)
        val status = if (step == ESIGN) {
            (if (signingTried) CheckStatus.SUCCESS else esignOutcome).also { signingTried = true }
        } else walletOutcome
        return completeHosted(step, status)
    }

    override suspend fun abandonHosted(step: OnboardingStep): StepUpdate {
        if (step != current || step !in setOf(AADHAAR_WALLET, ESIGN) ||
            hosted?.status != CheckStatus.PENDING
        ) return invalid()
        return completeHosted(step, CheckStatus.CANCELLED)
    }

    private fun completeHosted(step: OnboardingStep, status: CheckStatus): StepUpdate {
        if (step == ESIGN && status != CheckStatus.SUCCESS) {
            details = details.copy(agreementConsent = false)
            if (history.lastOrNull() == TERMS) history.removeAt(history.lastIndex)
            return moveTo(TERMS, false, if (status == CheckStatus.CANCELLED) {
                StepError.SIGNING_CANCELLED
            } else StepError.SIGNING_FAILED)
        }
        hosted = checkNotNull(hosted).copy(status = status, failureCode = when (status) {
            CheckStatus.CANCELLED -> "CANCELLED"
            CheckStatus.FAILED -> "WALLET_DECLINED"
            else -> null
        })
        val notice = when (status) {
            CheckStatus.CANCELLED -> StepError.WALLET_CANCELLED
            CheckStatus.FAILED -> StepError.WALLET_FAILED
            else -> null
        }
        if (status == CheckStatus.SUCCESS) {
            if (step == AADHAAR_WALLET) verifyAadhaar()
            else details = details.copy(documents = details.documents + (DocumentKind.SIGNED_AGREEMENT to uuid()))
        }
        return active(step, notice)
    }

    private fun checkPan(input: StepInput.PanRequest): StepUpdate {
        if (!Validators.text(input.name, 100) || (input.pan != null && !Validators.isPan(input.pan))) return invalid()
        if (corrections.isNotEmpty() && input.pan == null) return invalid()
        val inactive = input.pan?.endsWith("F") ?: panInactive
        val mismatch = input.pan?.endsWith("M") ?: panMismatch
        val coreName = if (mismatch && input.name != "Sample PAN Holder") "Sample PAN Holder" else input.name
        val match = when {
            inactive -> NameMatch.UNAVAILABLE
            mismatch -> NameMatch.MISMATCH
            else -> NameMatch.MATCH
        }
        details = details.copy(
            panCheck = PanCheck(coreName, input.name, if (inactive) PanStatus.INACTIVE else PanStatus.ACTIVE, match),
            personal = if (corrections.isEmpty()) details.personal.copy(name = input.name) else details.personal,
        )
        return active(PAN_CHECK)
    }

    private fun verifyAadhaar() {
        val address = if (corrections.isEmpty() && details.address.line1.isBlank()) sampleAddress else details.address
        details = details.copy(aadhaarVerified = true, address = address)
    }

    private fun startBank(input: BankAccount) {
        val suffix = input.accountNumber.last().digitToInt()
        pendingBankOutcome = when (suffix) {
            3 -> 3
            4, 5 -> 4
            else -> 0
        }
        bankReadyAt = nowMillis() + 2_000
        details = details.copy(bankCheck = BankCheck(
            attemptId = uuid(),
            accountType = input.accountType,
            accountMasked = "X".repeat(input.accountNumber.length - 4) + input.accountNumber.takeLast(4),
            ifsc = input.ifsc,
            holderName = input.holderName,
            status = CheckStatus.PENDING,
        ))
        if (suffix !in setOf(2, 3, 5)) resolveBank()
    }

    private fun resolveBank() {
        val check = checkNotNull(details.bankCheck)
        val result = when (pendingBankOutcome) {
            3 -> check.copy(status = CheckStatus.FAILED, failureCode = "BANK_ACCOUNT_FAILED")
            4 -> check.copy(
                status = CheckStatus.SUCCESS, nameMatch = NameMatch.MISMATCH, score = 45,
                returnedName = if (check.holderName == "Sample Bank Holder") "Sample Agent" else "Sample Bank Holder",
            )
            else -> check.copy(
                status = CheckStatus.SUCCESS, returnedName = check.holderName, nameMatch = NameMatch.MATCH, score = 100,
            )
        }
        details = details.copy(bankCheck = result)
    }

    private fun validPostal(input: Address): Boolean {
        if (input.entryMode == AddressEntryMode.MANUAL) {
            return input.state in IndianStates.allSet &&
                Validators.isManualRegion(input.district) &&
                Validators.isManualRegion(input.tehsil)
        }
        val match = postal?.takeIf { it.pincode == input.pincode }
        return if (match == null) {
            val existing = details.address
            input.pincode == existing.pincode && input.state == existing.state &&
                input.district == existing.district && input.tehsil == existing.tehsil
        } else input.state == match.state && input.district == match.district && input.tehsil in match.tehsils
    }

    private fun moveTo(step: OnboardingStep, rememberPrevious: Boolean = true, notice: StepError? = null): StepUpdate {
        if (rememberPrevious) current?.let(history::add)
        if (current != step) hosted = null
        current = step
        if (step == BANK_ACCOUNT) {
            branch = null
            details = details.copy(bankOcr = null)
        }
        otp = if (step == MOBILE_OTP || step == EMAIL_OTP) {
            newChallenge()
        } else null
        return active(step, notice)
    }

    private fun activeConfig(): OnboardingConfigDto? = configRepository?.currentConfig ?: bundledSeedConfig

    private fun active(step: OnboardingStep, notice: StepError? = null) = StepUpdate.Active(
        StepState(
            currentStep = step, allowedNextSteps = allowedNext(step), canGoBack = history.isNotEmpty() || editReturn != null,
            agentType = agentType, otp = otp, details = details, hosted = hosted, postal = postal, branch = branch,
            businessCategories = categories(), requiredDocuments = requiredDocuments(step),
            corrections = corrections, correctedSections = correctedSections, editableSteps = editableSteps(step),
            termsVersion = TERMS_VERSION, applicationRef = applicationRef,
            submittedAt = SAMPLE_TIME.takeIf { step == UNDER_REVIEW },
            mobileMasked = if (applicationRef != null) mobileMasked else null,
            panMasked = if (applicationRef != null) panMasked else null,
            config = activeConfig(),
        ),
        notice,
    )

    private fun editableSteps(step: OnboardingStep): Set<OnboardingStep> = when (step) {
        REVIEW -> CorrectionSection.entries.map { it.step }.toSet() + DOCUMENTS
        REKYC_CORRECTIONS, REKYC_REVIEW -> corrections.filterIsInstance<Correction.Section>().map { it.key.step }.toSet()
        else -> emptySet()
    }

    private fun requiredDocuments(step: OnboardingStep): Set<DocumentKind> = when (step) {
        DOCUMENTS -> {
            val configured = agentType?.let { type ->
                activeConfig()?.requiredDocumentsFor(type)
                    ?.filterNot { it == DocumentKind.BANK_PROOF || it == DocumentKind.SIGNED_AGREEMENT }
                    ?.toSet()
            }
            if (!configured.isNullOrEmpty()) configured
            else if (agentType == AgentType.DISTRIBUTOR) newDocuments + DocumentKind.PAN_CARD
            else newDocuments
        }
        BANK_PROOF -> if (corrections.isEmpty() || corrections.any {
                it is Correction.Document && it.key == DocumentKind.BANK_PROOF
            }
        ) setOf(DocumentKind.BANK_PROOF) else emptySet()
        REKYC_CORRECTIONS -> corrections.filterIsInstance<Correction.Document>()
            .map { it.key }.filterNot { it == DocumentKind.SIGNED_AGREEMENT }.toSet()
        else -> emptySet()
    }

    private fun categories(): List<String> {
        val fromConfig = activeConfig()?.field("business.category")?.options?.map { it.code }
        if (!fromConfig.isNullOrEmpty()) return fromConfig
        return if (agentType == AgentType.DISTRIBUTOR) {
            listOf("wholesale", "distribution")
        } else {
            listOf("retail", "services")
        }
    }

    private fun correctionsComplete() = corrections.all {
        when (it) {
            is Correction.Section -> it.key in correctedSections
            is Correction.Document -> it.key in details.documents
        }
    }

    private fun allowedNext(step: OnboardingStep): Set<OnboardingStep> {
        fun after(normal: OnboardingStep) = setOf(editReturn ?: normal)
        return when (step) {
            GET_STARTED -> setOf(MOBILE_PAN)
            MOBILE_PAN -> setOf(MOBILE_OTP)
            MOBILE_OTP -> setOf(scenario.resumeAt ?: AGENT_TYPE)
            EMAIL -> setOf(EMAIL_OTP)
            EMAIL_OTP -> setOf(PAN_CHECK)
            AGENT_TYPE -> setOf(EMAIL)
            PAN_CHECK -> when {
                details.panCheck?.status != PanStatus.ACTIVE -> emptySet()
                details.panCheck?.nameMatch == NameMatch.MISMATCH -> setOf(NAME_DECLARATION)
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
            BANK_ACCOUNT -> if (requiredDocuments(BANK_PROOF).isEmpty()) setOf(BANK_MANUAL) else setOf(BANK_MANUAL, BANK_PROOF)
            BANK_MANUAL, BANK_PROOF -> setOf(PENNY_DROP)
            PENNY_DROP -> when {
                details.bankCheck?.status == CheckStatus.FAILED -> setOf(BANK_ACCOUNT)
                details.bankCheck?.status != CheckStatus.SUCCESS -> emptySet()
                details.bankCheck?.nameMatch == NameMatch.MISMATCH &&
                    details.bankCheck?.mismatchAcceptedAt == null -> setOf(BANK_NAME_MISMATCH)
                else -> after(REVIEW)
            }
            BANK_NAME_MISMATCH -> setOf(BANK_MISMATCH_CONSENT, BANK_ACCOUNT)
            BANK_MISMATCH_CONSENT -> after(REVIEW)
            REVIEW -> setOf(TERMS)
            TERMS -> setOf(ESIGN)
            ESIGN -> if (hosted?.status == CheckStatus.SUCCESS) setOf(APPLICATION_RECEIVED) else emptySet()
            APPLICATION_RECEIVED, REKYC_RECEIVED, UNDER_REVIEW, ALREADY_REGISTERED -> emptySet()
            REKYC_REQUIREMENTS -> setOf(REKYC_CORRECTIONS)
            REKYC_CORRECTIONS -> if (correctionsComplete()) setOf(REKYC_REVIEW) else emptySet()
            REKYC_REVIEW -> if (correctionsComplete()) setOf(REKYC_SUBMIT) else emptySet()
            REKYC_SUBMIT -> if (correctionsComplete()) setOf(REKYC_RECEIVED) else emptySet()
        }
    }

    override fun close() {
        history.clear()
        current = null
        applicationRef = null
        mobileMasked = null
        panMasked = null
        agentType = null
        otp = null
        details = ApplicationDetails()
        postal = null
        branch = null
        hosted = null
        hostedPolls = 0
        pendingBankOutcome = 0
        bankReadyAt = 0L
        panMismatch = false
        panInactive = false
        walletOutcome = CheckStatus.SUCCESS
        esignOutcome = CheckStatus.SUCCESS
        signingTried = false
        corrections = emptyList()
        correctedSections = emptySet()
        editReturn = null
        editRoot = null
        editHistorySize = 0
        uploadedBytes.values.forEach { it.fill(0) }
        uploadedBytes.clear()
    }

    private fun newChallenge(sendsLeft: Int = 4): OtpChallenge {
        val now = nowMillis()
        return OtpChallenge(now + 30_000, now + 300_000, uuid(), sendsLeft)
    }

    private fun invalid(error: StepError = StepError.INVALID_INPUT) = StepUpdate.Invalid(error)

    private companion object {
        const val DEMO_OTP = "123456"
        const val SAMPLE_TIME = "2026-11-23T00:00:00Z"
        const val TERMS_VERSION = "draft.20"
        private val MINIMAL_PDF_BYTES = (
            "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n" +
                "2 0 obj<</Type/Pages/Count 1/Kids[3 0 R]>>endobj\n" +
                "3 0 obj<</Type/Page/MediaBox[0 0 300 400]/Parent 2 0 R>>endobj\n" +
                "xref\n0 4\n0000000000 65535 f \n0000000009 00000 n \n0000000052 00000 n \n0000000101 00000 n \n" +
                "trailer<</Size 4/Root 1 0 R>>\nstartxref\n170\n%%EOF"
            ).toByteArray(Charsets.US_ASCII)
        val newDocuments = setOf(DocumentKind.BUSINESS_PROOF, DocumentKind.SHOP_PHOTO, DocumentKind.SELFIE_WITH_STORE)
        val sampleAddress = Address("1 Sample Road", null, "110001", "Delhi", "New Delhi", "Chanakyapuri")
        fun uuid() = UUID.randomUUID().toString()
        val bundledSeedConfig: OnboardingConfigDto? by lazy {
            listOf(
                File("src/main/assets/${ConfigRepository.SEED_ASSET_NAME}"),
                File("onboarding/src/main/assets/${ConfigRepository.SEED_ASSET_NAME}"),
            ).firstOrNull { it.isFile }?.let { file ->
                runCatching { parseOnboardingConfigResponse(file.readText(Charsets.UTF_8)).config }.getOrNull()
            }
        }
    }
}
