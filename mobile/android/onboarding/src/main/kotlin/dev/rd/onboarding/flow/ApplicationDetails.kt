package dev.rd.onboarding.flow

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

// Section and check payloads use the draft.20 field names. Routing and UI metadata live in StepState.
@Serializable
internal enum class Gender {
    @SerialName("male") MALE,
    @SerialName("female") FEMALE,
    @SerialName("other") OTHER,
}

@Serializable
internal data class PersonalDetails(
    val name: String = "",
    val dob: String = "",
    val email: String = "",
    val gender: Gender? = null,
    val education: String? = null,
    val maritalStatus: String? = null,
    val religion: String? = null,
    val referralCode: String? = null,
    val employeeCode: String? = null,
) : StepInput {
    override fun toString() = "PersonalDetails"
}

@Serializable
internal enum class AddressEntryMode {
    @SerialName("lookup") LOOKUP,
    @SerialName("manual") MANUAL,
}

@Serializable
internal data class Address(
    val line1: String = "",
    val line2: String? = null,
    val pincode: String = "",
    val state: String = "",
    val district: String = "",
    val tehsil: String = "",
    val city: String? = null,
    val entryMode: AddressEntryMode? = null,
) : StepInput {
    override fun toString() = "Address"
}

@Serializable
internal data class Declarations(val politicallyExposed: Boolean, val selfDeclared: Boolean) : StepInput

@Serializable
internal data class BusinessDetails(
    val name: String = "",
    val category: String = "",
    val areaType: String? = null,
    val gstin: String? = null,
) : StepInput {
    override fun toString() = "BusinessDetails"
}

internal data class BankAccount(
    val accountNumber: String = "",
    val ifsc: String = "",
    val holderName: String = "",
    val accountType: String? = null,
) : StepInput {
    override fun toString() = "BankAccount"
}

@Serializable
internal enum class NameMatch {
    @SerialName("match") MATCH,
    @SerialName("mismatch") MISMATCH,
    @SerialName("unavailable") UNAVAILABLE,
}

@Serializable
internal enum class PanStatus {
    @SerialName("active") ACTIVE,
    @SerialName("inactive") INACTIVE,
}

@Serializable
internal data class PanDeclaration(val name: String, val acceptedAt: String) {
    override fun toString() = "PanDeclaration"
}

@Serializable
internal data class PanCheck(
    val name: String,
    val submittedName: String,
    val status: PanStatus,
    val nameMatch: NameMatch,
    val declaration: PanDeclaration? = null,
) {
    override fun toString() = "PanCheck"
}

@Serializable
internal enum class CheckStatus {
    @SerialName("pending") PENDING,
    @SerialName("success") SUCCESS,
    @SerialName("failed") FAILED,
    @SerialName("cancelled") CANCELLED,
}

@Serializable
internal data class BankCheck(
    val attemptId: String,
    val accountMasked: String,
    val ifsc: String,
    val holderName: String,
    val status: CheckStatus,
    val returnedName: String? = null,
    val nameMatch: NameMatch? = null,
    val score: Int? = null,
    val mismatchAcceptedAt: String? = null,
    val failureCode: String? = null,
    val accountType: String? = null,
) {
    override fun toString() = "BankCheck(status=$status)"
}

internal data class HostedAttempt(
    val attemptId: String,
    val status: CheckStatus,
    val redirectUrl: String?,
    val failureCode: String? = null,
    val openInBrowser: Boolean = false,
    val allowedOrigins: Set<String> = emptySet(),
    val returnUrl: String? = null,
) {
    override fun toString() = "HostedAttempt(status=$status)"
}

@Serializable
internal enum class DocumentKind {
    @SerialName("pan_card") PAN_CARD,
    @SerialName("aadhaar_front") AADHAAR_FRONT,
    @SerialName("aadhaar_back") AADHAAR_BACK,
    @SerialName("aadhaar_photo") AADHAAR_PHOTO,
    @SerialName("business_proof") BUSINESS_PROOF,
    @SerialName("business_goods_photo") BUSINESS_GOODS_PHOTO,
    @SerialName("shop_photo") SHOP_PHOTO,
    @SerialName("selfie_with_store") SELFIE_WITH_STORE,
    @SerialName("employee_photo_with_owner") EMPLOYEE_PHOTO_WITH_OWNER,
    @SerialName("bank_proof") BANK_PROOF,
    @SerialName("signed_agreement") SIGNED_AGREEMENT,
}

@Serializable
internal enum class CorrectionSection(val step: OnboardingStep) {
    @SerialName("personal") PERSONAL(OnboardingStep.PERSONAL_DETAILS),
    @SerialName("address") ADDRESS(OnboardingStep.ADDRESS),
    @SerialName("declarations") DECLARATIONS(OnboardingStep.DECLARATIONS),
    @SerialName("business") BUSINESS(OnboardingStep.BUSINESS_DETAILS),
    @SerialName("pan") PAN(OnboardingStep.PAN_CHECK),
    @SerialName("aadhaar") AADHAAR(OnboardingStep.AADHAAR_METHOD),
    @SerialName("bank") BANK(OnboardingStep.BANK_ACCOUNT),
}

@Serializable
internal sealed interface Correction {
    val reasonCode: String
    val field: String?
    val remark: String?
    /** The reason's text from the server, in the language used when the correction began; absent on old data. */
    val reasonLabel: String?

    @Serializable
    @SerialName("section")
    data class Section(
        val key: CorrectionSection,
        override val reasonCode: String,
        override val field: String? = null,
        override val remark: String? = null,
        override val reasonLabel: String? = null,
    ) : Correction

    @Serializable
    @SerialName("document")
    data class Document(
        val key: DocumentKind,
        override val reasonCode: String,
        override val field: String? = null,
        override val remark: String? = null,
        override val reasonLabel: String? = null,
    ) : Correction
}

internal enum class DocumentAcceptanceStatus { UPLOADED, ACCEPTED, REJECTED }

internal data class DocumentReviewInfo(
    val reviewStatus: DocumentAcceptanceStatus = DocumentAcceptanceStatus.UPLOADED,
    val reasonCode: String? = null,
    val reasonLabel: String? = null,
    val remark: String? = null,
)

internal data class SupportContact(
    val phone: String? = null,
    val email: String? = null,
)

internal data class PincodeLookup(val pincode: String, val state: String, val district: String, val tehsils: List<String>)
internal data class IfscLookup(val ifsc: String, val bankName: String, val branch: String)

internal data class BankOcr(val documentId: String, val status: CheckStatus, val fields: BankAccount?)

internal data class ApplicationDetails(
    val panCheck: PanCheck? = null,
    val personal: PersonalDetails = PersonalDetails(),
    val address: Address = Address(),
    val declarations: Declarations? = null,
    val business: BusinessDetails = BusinessDetails(),
    val bankCheck: BankCheck? = null,
    val bankOcr: BankOcr? = null,
    val documents: Map<DocumentKind, String> = emptyMap(),
    val documentStatuses: Map<DocumentKind, DocumentReviewInfo> = emptyMap(),
    val aadhaarVerified: Boolean = false,
    val agreementConsent: Boolean = false,
    val agreementDocumentId: String? = null,
)

internal const val DOCUMENT_MAX_BYTES = 5 * 1024 * 1024
