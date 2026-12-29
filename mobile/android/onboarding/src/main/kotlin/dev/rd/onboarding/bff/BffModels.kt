package dev.rd.onboarding.bff

import dev.rd.onboarding.flow.Address
import dev.rd.onboarding.flow.AgentType
import dev.rd.onboarding.flow.BankCheck
import dev.rd.onboarding.flow.BusinessDetails
import dev.rd.onboarding.flow.CheckStatus
import dev.rd.onboarding.flow.Correction
import dev.rd.onboarding.flow.CorrectionSection
import dev.rd.onboarding.flow.Declarations
import dev.rd.onboarding.flow.DocumentKind
import dev.rd.onboarding.flow.PanCheck
import dev.rd.onboarding.flow.PanStatus
import dev.rd.onboarding.flow.PersonalDetails
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonClassDiscriminator

// Wire models for /sdk/onboarding/v1, written against contracts/bff-api/openapi.json.
// OpenApiContractTest fails when a field or enum value used here is missing from that file.
// Values that identify a person are never part of toString().

internal val bffJson = Json {
    ignoreUnknownKeys = true
    explicitNulls = false
    encodeDefaults = true
    classDiscriminator = "kind"
}

@Serializable
internal enum class ServerStep {
    @SerialName("email") EMAIL,
    @SerialName("pan") PAN,
    @SerialName("pan_declaration") PAN_DECLARATION,
    @SerialName("personal") PERSONAL,
    @SerialName("aadhaar") AADHAAR,
    @SerialName("address") ADDRESS,
    @SerialName("declarations") DECLARATIONS,
    @SerialName("business") BUSINESS,
    @SerialName("documents") DOCUMENTS,
    @SerialName("bank") BANK,
    @SerialName("bank_mismatch") BANK_MISMATCH,
    @SerialName("corrections") CORRECTIONS,
    @SerialName("review") REVIEW,
    @SerialName("esign") ESIGN,
    @SerialName("submit") SUBMIT,
    @SerialName("submitted") SUBMITTED,
}

@Serializable
internal enum class ApplicationStatus {
    @SerialName("draft") DRAFT,
    @SerialName("submitted") SUBMITTED,
}

@Serializable
internal enum class ReviewStatus {
    @SerialName("pending") PENDING,
    @SerialName("approved") APPROVED,
    @SerialName("rejected") REJECTED,
}

@Serializable
internal enum class StatusValue {
    @SerialName("draft") DRAFT,
    @SerialName("submitted") SUBMITTED,
    @SerialName("approved") APPROVED,
    @SerialName("rejected") REJECTED,
}

@Serializable
internal enum class ApiLocale {
    @SerialName("en") EN,
    @SerialName("hi") HI,
}

// ---- Responses

@Serializable
internal data class ProblemDto(
    val type: String? = null,
    val title: String? = null,
    val status: Int = 0,
    val code: String = "",
    val detail: String? = null,
    val requestId: String? = null,
    val attemptsLeft: Int? = null,
    val required: List<String>? = null,
    val fieldErrors: Map<String, String>? = null,
)

@Serializable
internal data class ChallengeDto(
    val challengeId: String,
    val expiresIn: Int,
    val resendIn: Int? = null,
    val sendsLeft: Int,
) {
    override fun toString() = "ChallengeDto"
}

@Serializable
internal data class MobileChallengeDto(
    val sessionId: String,
    val challengeId: String,
    val expiresIn: Int,
    val resendIn: Int? = null,
    val sendsLeft: Int,
    val message: String? = null,
) {
    override fun toString() = "MobileChallengeDto"
}

@Serializable
internal data class AadhaarOtpDto(
    val sessionRef: String,
    val aadhaarMasked: String,
    val expiresAt: String,
    val resendAvailableAt: String? = null,
    val sendsLeft: Int,
) {
    override fun toString() = "AadhaarOtpDto"
}

@Serializable
internal data class AadhaarResultDto(
    val aadhaarMasked: String,
    val name: String,
    val dob: String,
    val address: Address,
    val photoPresent: Boolean,
) {
    override fun toString() = "AadhaarResultDto"
}

@Serializable
internal enum class DocumentReviewStatus {
    @SerialName("uploaded") UPLOADED,
    @SerialName("accepted") ACCEPTED,
    @SerialName("rejected") REJECTED,
}

@Serializable
internal data class DocumentDto(
    val documentId: String,
    val label: String? = null,
    val contentType: String,
    val sizeBytes: Long,
    val uploadedAt: String,
    val type: DocumentKind,
    val sha256: String,
    val reviewStatus: DocumentReviewStatus = DocumentReviewStatus.UPLOADED,
    val reasonCode: String? = null,
    val subtype: String? = null,
)

@Serializable
internal data class SupportDto(
    val phone: String? = null,
    val email: String? = null,
)

@Serializable
internal data class WalletDto(
    val attemptId: String,
    val redirectUrl: String,
    val status: CheckStatus,
    val failureCode: String? = null,
    val identity: AadhaarResultDto? = null,
    val openInBrowser: Boolean = false,
    val allowedOrigins: List<String> = emptyList(),
    val returnUrl: String? = null,
) {
    override fun toString() = "WalletDto(status=$status)"
}

@Serializable
internal data class EsignDto(
    val attemptId: String,
    val redirectUrl: String,
    val status: CheckStatus,
    val failureCode: String? = null,
    val signedDocument: DocumentDto? = null,
    val openInBrowser: Boolean = false,
    val allowedOrigins: List<String> = emptyList(),
    val returnUrl: String? = null,
) {
    override fun toString() = "EsignDto(status=$status)"
}

@Serializable
internal data class GstinCheckDto(val gstin: String, val status: PanStatus, val legalName: String)

@Serializable
internal data class BankFieldsDto(
    val accountNumber: String,
    val ifsc: String,
    val holderName: String,
    val accountType: String? = null,
) {
    override fun toString() = "BankFieldsDto"
}

@Serializable
internal data class BankOcrDto(
    val documentId: String,
    val status: CheckStatus,
    val fields: BankFieldsDto? = null,
)

@Serializable
internal data class AgreementConsentDto(val termsVersion: String, val acceptedAt: String)

@Serializable
internal data class AgreementDto(val documentId: String, val sizeBytes: Long, val sha256: String)

@Serializable
internal data class SectionsDto(
    val personal: PersonalDetails? = null,
    val address: Address? = null,
    val declarations: Declarations? = null,
    val business: BusinessDetails? = null,
)

@Serializable
internal data class ApplicationDto(
    val applicationId: String,
    val panMasked: String? = null,
    val agentType: AgentType,
    val locale: ApiLocale,
    val version: Long,
    val status: ApplicationStatus,
    val sourceReviewId: String? = null,
    val reviewId: String? = null,
    val reviewStatus: ReviewStatus? = null,
    val corrections: List<Correction> = emptyList(),
    val correctedSections: List<CorrectionSection> = emptyList(),
    val sections: SectionsDto = SectionsDto(),
    val documents: List<DocumentDto> = emptyList(),
    val panCheck: PanCheck? = null,
    val aadhaarOtp: AadhaarOtpDto? = null,
    val aadhaar: AadhaarResultDto? = null,
    val wallet: WalletDto? = null,
    val gstinCheck: GstinCheckDto? = null,
    val bankCheck: BankCheck? = null,
    val bankOcr: BankOcrDto? = null,
    val agreementConsent: AgreementConsentDto? = null,
    val agreement: AgreementDto? = null,
    val esign: EsignDto? = null,
    val mobileMasked: String,
    val emailVerified: Boolean,
    val currentStep: ServerStep,
    val completedSteps: List<ServerStep> = emptyList(),
    val allowedNextSteps: List<ServerStep> = emptyList(),
    val editableSections: List<CorrectionSection> = emptyList(),
    val allowedDocumentTypes: List<DocumentKind> = emptyList(),
    val requiredDocumentTypes: List<DocumentKind> = emptyList(),
    val readyToSubmit: Boolean,
    val support: SupportDto? = null,
) {
    override fun toString() = "ApplicationDto"
}

@OptIn(kotlinx.serialization.ExperimentalSerializationApi::class)
@JsonClassDiscriminator("state")
@Serializable
internal sealed interface VerifiedApplicantDto {
    @Serializable
    @SerialName("new")
    class New(val accessToken: String, val expiresIn: Int) : VerifiedApplicantDto

    @Serializable
    @SerialName("draft")
    class Draft(val accessToken: String, val expiresIn: Int, val application: ApplicationDto) : VerifiedApplicantDto

    @Serializable
    @SerialName("rejected")
    class Rejected(val accessToken: String, val expiresIn: Int, val application: ApplicationDto) : VerifiedApplicantDto

    @Serializable
    @SerialName("submitted")
    class Submitted(
        val reference: String,
        val submittedAt: String? = null,
        val accessToken: String? = null,
        val expiresIn: Int? = null,
    ) : VerifiedApplicantDto

    @Serializable
    @SerialName("registered")
    data object Registered : VerifiedApplicantDto
}

@Serializable
internal data class TokenDto(
    val accessToken: String,
    val tokenType: String,
    val expiresIn: Int,
    val application: ApplicationDto,
) {
    override fun toString() = "TokenDto"
}

@Serializable
internal data class RejectionReasonDto(
    val code: String,
    val documentId: String? = null,
    val documentType: DocumentKind? = null,
    val field: String? = null,
    val remark: String? = null,
)

@Serializable
internal data class StatusDto(
    val applicationId: String,
    val reviewId: String? = null,
    val status: StatusValue,
    val signInReady: Boolean = false,
    val rejectionReasons: List<RejectionReasonDto> = emptyList(),
    val support: SupportDto? = null,
)

@Serializable
internal data class LogoutDto(val status: String)

@Serializable
internal data class PincodeDto(
    val pincode: String,
    val state: String,
    val district: String,
    val tehsils: List<String>,
)

@Serializable
internal data class IfscDto(val ifsc: String, val bank: String, val branch: String)

// ---- Requests

@Serializable
internal data class StartBody(
    val mobile: String,
    val pan: String,
    val locale: ApiLocale,
    val assistTicket: String? = null,
) {
    override fun toString() = "StartBody"
}

@Serializable
internal data class RekycBody(val sourceReviewId: String? = null, val mobile: String) {
    override fun toString() = "RekycBody"
}

@Serializable
internal data class CreateApplicationBody(val agentType: AgentType)

@Serializable
internal data class OtpBody(val otp: String) {
    override fun toString() = "OtpBody"
}

@Serializable
internal data class EmailBody(val email: String) {
    override fun toString() = "EmailBody"
}

@Serializable
internal data class EmailVerifyBody(val otp: String, val challengeId: String) {
    override fun toString() = "EmailVerifyBody"
}

@Serializable
internal data class SectionBody<T>(val expectedVersion: Long, val data: T) {
    override fun toString() = "SectionBody"
}

@Serializable
internal data class VersionBody(val expectedVersion: Long)

@Serializable
internal data class PanCheckBody(val expectedVersion: Long, val name: String)

@Serializable
internal data class PanDeclarationBody(val expectedVersion: Long, val name: String, val consent: Boolean)

@Serializable
internal data class AadhaarStartBody(val expectedVersion: Long, val aadhaar: String, val consent: Boolean) {
    override fun toString() = "AadhaarStartBody"
}

@Serializable
internal data class AadhaarResendBody(val expectedVersion: Long, val sessionRef: String)

@Serializable
internal data class AadhaarVerifyBody(val expectedVersion: Long, val sessionRef: String, val otp: String) {
    override fun toString() = "AadhaarVerifyBody"
}

@Serializable
internal data class WalletBody(val expectedVersion: Long, val consent: Boolean)

@Serializable
internal data class BankStartBody(
    val expectedVersion: Long,
    val accountType: String? = null,
    val accountNumber: String,
    val ifsc: String,
    val holderName: String,
) {
    override fun toString() = "BankStartBody"
}

@Serializable
internal data class BankConsentBody(val expectedVersion: Long, val attemptId: String, val consent: Boolean)

@Serializable
internal data class OcrBody(val expectedVersion: Long, val documentId: String)

@Serializable
internal data class AgreementConsentBody(val expectedVersion: Long, val termsVersion: String, val consent: Boolean)

@Serializable
internal data class SubmitBody(val expectedVersion: Long, val consentTimestamp: String)
