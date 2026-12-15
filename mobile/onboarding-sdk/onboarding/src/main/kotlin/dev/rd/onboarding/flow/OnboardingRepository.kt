package dev.rd.onboarding.flow

import dev.rd.onboarding.OnboardingLocale
import dev.rd.onboarding.OnboardingRequest
import dev.rd.onboarding.OnboardingResult
import kotlinx.serialization.Serializable
import kotlinx.serialization.SerialName

@Serializable
internal enum class OnboardingStep {
    GET_STARTED, MOBILE_PAN, MOBILE_OTP, AGENT_TYPE, EMAIL, EMAIL_OTP,
    UNDER_REVIEW, ALREADY_REGISTERED,
    PAN_CHECK, NAME_DECLARATION, PERSONAL_DETAILS, AADHAAR_METHOD, AADHAAR_OTP,
    AADHAAR_WALLET, ADDRESS, DECLARATIONS, BUSINESS_DETAILS, DOCUMENTS, BANK_ACCOUNT,
    BANK_MANUAL, BANK_PROOF, PENNY_DROP, BANK_NAME_MISMATCH, BANK_MISMATCH_CONSENT,
    REVIEW, TERMS, ESIGN, APPLICATION_RECEIVED,
    REKYC_REQUIREMENTS, REKYC_CORRECTIONS, REKYC_REVIEW, REKYC_SUBMIT, REKYC_RECEIVED,
}

@Serializable
internal enum class AgentType {
    @SerialName("agent") AGENT,
    @SerialName("distributor") DISTRIBUTOR,
}

internal data class OtpChallenge(
    val resendAtMillis: Long,
    val expiresAtMillis: Long,
    val sessionRef: String? = null,
    val sendsLeft: Int = 4,
    val challengeId: String? = null,
    val deliveryPollUntilMillis: Long = 0,
) {
    override fun toString() = "OtpChallenge"
}

@Serializable
internal enum class SmsDeliveryStatus {
    @SerialName("queued") QUEUED,
    @SerialName("sent") SENT,
    @SerialName("failed") FAILED,
}

@Serializable
internal enum class SmsDeliveryReason {
    TEST_MODE_NUMBER, PROVIDER_UNAVAILABLE, DELIVERY_FAILED,
}

@Serializable
internal data class SmsDelivery(
    val status: SmsDeliveryStatus,
    val reason: SmsDeliveryReason? = null,
    val message: String? = null,
)

internal data class StepState(
    val currentStep: OnboardingStep,
    val allowedNextSteps: Set<OnboardingStep>,
    val canGoBack: Boolean,
    val agentType: AgentType? = null,
    val otp: OtpChallenge? = null,
    val details: ApplicationDetails = ApplicationDetails(),
    val hosted: HostedAttempt? = null,
    val postal: PincodeLookup? = null,
    val branch: IfscLookup? = null,
    val businessCategories: List<String> = emptyList(),
    val requiredDocuments: Set<DocumentKind> = emptySet(),
    val corrections: List<Correction> = emptyList(),
    val correctedSections: Set<CorrectionSection> = emptySet(),
    val editableSteps: Set<OnboardingStep> = emptySet(),
    val termsVersion: String = "draft.20",
    // Empty means https only; the BFF has already limited hosted URLs to its configured origins.
    val hostedOrigins: Set<String> = emptySet(),
    val pollsStatus: Boolean = false,
    val applicationRef: String? = null,
    val submittedAt: String? = null,
    val mobileMasked: String? = null,
    val panMasked: String? = null,
    val reviewId: String? = null,
    val support: SupportContact? = null,
    val focusedField: String? = null,
    val config: dev.rd.onboarding.config.OnboardingConfigDto? = null,
)

internal sealed interface StepInput {
    data object None : StepInput
    data class Language(val locale: OnboardingLocale) : StepInput
    class Identity(val mobile: String, val pan: String) : StepInput
    class Email(val address: String) : StepInput
    class Otp(val otp: String) : StepInput
    data class Type(val agentType: AgentType) : StepInput
    data class Consent(val consent: Boolean) : StepInput
    class PanRequest(val name: String, val pan: String?) : StepInput
    class DeclareName(val name: String, val consent: Boolean) : StepInput
    class AadhaarStart(val aadhaar: String, val consent: Boolean) : StepInput
    class Terms(val termsVersion: String, val consent: Boolean) : StepInput
}

internal enum class OutcomeSeverity { ERROR, PENDING, SUCCESS }

internal data class OutcomeNotice(
    val severity: OutcomeSeverity,
    val message: String? = null,
    val fallbackError: StepError? = null,
    val requestId: String? = null,
)

internal sealed interface StepUpdate {
    data class Active(
        val state: StepState,
        val notice: StepError? = null,
        val noticeRequestId: String? = null,
        val smsDelivery: SmsDelivery? = null,
        val noticeMessage: String? = null,
        val outcome: OutcomeNotice? = null,
    ) : StepUpdate
    data class Finished(val result: OnboardingResult) : StepUpdate
    data class Invalid(
        val error: StepError,
        val requestId: String? = null,
        val fieldErrors: Map<String, String> = emptyMap(),
        val smsDelivery: SmsDelivery? = null,
        val message: String? = null,
    ) : StepUpdate
}

internal enum class StepError {
    INVALID_INPUT, INVALID_OTP, OTP_EXPIRED, WAIT_TO_RESEND, CONSENT_REQUIRED, SIGNING_FAILED,
    SIGNING_CANCELLED, WALLET_FAILED, WALLET_CANCELLED, REQUEST_FAILED, INVALID_POSTAL, INVALID_IFSC,
    UPLOAD_FAILED, UNSAFE_HOSTED_URL, OTP_SEND_LIMIT, RATE_LIMITED, OTP_LOCKED, SESSION_EXPIRED, STEP_CHANGED,
    MOCK_LOCATION_BLOCKED, PAN_IN_USE,
}

internal enum class LookupKind { POSTAL, IFSC }

internal interface OnboardingRepository {
    suspend fun start(request: OnboardingRequest): StepUpdate
    suspend fun restore(checkpoint: String): StepUpdate
    fun checkpoint(): String?
    suspend fun saveStep(step: OnboardingStep, input: StepInput, next: OnboardingStep?): StepUpdate
    suspend fun goBack(step: OnboardingStep): StepUpdate
    suspend fun edit(step: OnboardingStep, target: OnboardingStep): StepUpdate
    suspend fun resendOtp(step: OnboardingStep): StepUpdate
    suspend fun otpDelivery(challenge: OtpChallenge): SmsDelivery? = null
    suspend fun lookup(step: OnboardingStep, kind: LookupKind, query: String): StepUpdate
    suspend fun upload(
        step: OnboardingStep,
        type: DocumentKind,
        bytes: ByteArray,
        subtype: String? = null,
    ): StepUpdate
    suspend fun downloadDocument(documentId: String): ByteArray? = null
    suspend fun downloadAgreement(documentId: String): ByteArray? = null
    suspend fun poll(step: OnboardingStep): StepUpdate
    suspend fun abandonHosted(step: OnboardingStep): StepUpdate
    fun shouldBlockMockLocation(): Boolean = true
    fun setLocale(locale: OnboardingLocale) {}
    suspend fun refreshConfig() {}
    fun close()
}
