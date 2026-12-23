package dev.rd.onboarding.config

import dev.rd.kit.core.config.FormStep
import dev.rd.onboarding.OnboardingLocale
import dev.rd.onboarding.flow.AgentType
import dev.rd.onboarding.flow.DocumentKind
import dev.rd.onboarding.flow.OnboardingStep
import dev.rd.onboarding.flow.OnboardingStep.*
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable
internal enum class ConfigStepId {
    @SerialName("language") LANGUAGE,
    @SerialName("mobile_pan") MOBILE_PAN,
    @SerialName("mobile_otp") MOBILE_OTP,
    @SerialName("agent_type") AGENT_TYPE,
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
internal data class LocalizedTextDto(
    val en: String,
    val hi: String,
) {
    fun forLocale(locale: OnboardingLocale): String = when (locale) {
        OnboardingLocale.EN -> en
        OnboardingLocale.HI -> hi
    }
}

@Serializable
internal data class StepWhenDto(
    val agentType: List<AgentType>,
)

@Serializable
internal data class OnboardingStepConfigDto(
    val id: ConfigStepId,
    val enabled: Boolean,
    val whenCondition: StepWhenDto? = null,
)

@Serializable
internal data class OnboardingStepWireDto(
    val id: ConfigStepId,
    val enabled: Boolean,
    val `when`: StepWhenDto? = null,
) {
    fun toModel(): OnboardingStepConfigDto = OnboardingStepConfigDto(id, enabled, `when`)
}

@Serializable
internal data class FieldOptionDto(
    val code: String,
    val label: LocalizedTextDto,
)

@Serializable
internal data class OnboardingFieldConfigDto(
    val visible: Boolean,
    val required: Boolean,
    val label: LocalizedTextDto,
    val placeholder: LocalizedTextDto? = null,
    val minLength: Int? = null,
    val maxLength: Int? = null,
    val pattern: String? = null,
    val minAgeYears: Int? = null,
    val maxAgeYears: Int? = null,
    val options: List<FieldOptionDto>? = null,
    val allowOther: Boolean? = null,
    val otherMaxLength: Int? = null,
    val masked: Boolean? = null,
    val revealSeconds: Int? = null,
)

@Serializable
internal data class DocumentSubtypeConfigDto(
    val code: String,
    val label: LocalizedTextDto,
    val exampleImage: String? = null,
)

@Serializable
internal data class OnboardingDocumentsConfigDto(
    val requiredByAgentType: Map<AgentType, List<DocumentKind>> = emptyMap(),
    val businessProofSubtypes: List<DocumentSubtypeConfigDto> = emptyList(),
)

@Serializable
internal data class OnboardingConfigMetaDto(
    val minSdkVersion: String? = null,
)

@Serializable
internal data class OnboardingFormStepsDto(
    val personal: FormStep? = null,
    val address: FormStep? = null,
    val business: FormStep? = null,
    val bank: FormStep? = null,
)

@Serializable
internal data class OnboardingConfigDto(
    val schemaVersion: Int? = null,
    val steps: List<OnboardingStepWireDto>,
    val fields: Map<String, OnboardingFieldConfigDto>,
    val formSteps: OnboardingFormStepsDto? = null,
    val documents: OnboardingDocumentsConfigDto? = null,
    val deepLinks: Map<String, ConfigStepId> = emptyMap(),
    val meta: OnboardingConfigMetaDto = OnboardingConfigMetaDto(),
) {
    fun formStepFor(step: OnboardingStep): FormStep? = when (step) {
        PERSONAL_DETAILS -> formSteps?.personal
        ADDRESS -> formSteps?.address
        BUSINESS_DETAILS -> formSteps?.business
        BANK_MANUAL -> formSteps?.bank
        else -> null
    }
    fun field(key: String): OnboardingFieldConfigDto? = fields[key]

    fun requiredDocumentsFor(agentType: AgentType): List<DocumentKind> =
        documents?.requiredByAgentType?.get(agentType).orEmpty()

    fun businessProofSubtypes(): List<DocumentSubtypeConfigDto> =
        documents?.businessProofSubtypes.orEmpty()

    fun activeSteps(agentType: AgentType?): List<OnboardingStepConfigDto> =
        steps.map { it.toModel() }.filter { step ->
            step.enabled && (step.whenCondition == null || agentType == null || agentType in step.whenCondition.agentType)
        }

    fun isStepActive(stepId: ConfigStepId, agentType: AgentType?): Boolean =
        activeSteps(agentType).any { it.id == stepId }

    fun nextMainStepAfter(stepId: ConfigStepId, agentType: AgentType?): OnboardingStep? {
        val main = activeMainSteps(agentType)
        val idx = main.indexOf(stepId)
        if (idx < 0) return null
        for (i in (idx + 1) until main.size) {
            val mapped = main[i].primaryStep()
            if (mapped != null) return mapped
        }
        return null
    }

    fun activeMainSteps(agentType: AgentType?): List<ConfigStepId> =
        activeSteps(agentType)
            .map { it.id }
            .filter { it !in CONDITIONAL_OR_INTERNAL_STEPS }

    fun resolveDeepLink(name: String?): OnboardingStep? {
        val key = name?.trim()?.takeIf(String::isNotEmpty) ?: return null
        val targetId = deepLinks[key] ?: return null
        if (!isStepActive(targetId, agentType = null)) return null
        return targetId.primaryStep()
    }

    companion object {
        private val CONDITIONAL_OR_INTERNAL_STEPS = setOf(
            ConfigStepId.PAN_DECLARATION,
            ConfigStepId.BANK_MISMATCH,
            ConfigStepId.CORRECTIONS,
            ConfigStepId.SUBMIT,
        )
    }
}

@Serializable
internal data class OnboardingConfigResponseDto(
    val version: Int,
    val config: OnboardingConfigDto,
)

internal object OnboardingFieldKeys {
    val ALL = listOf(
        "personal.name",
        "personal.dob",
        "personal.email",
        "personal.gender",
        "personal.education",
        "personal.maritalStatus",
        "personal.religion",
        "personal.referralCode",
        "personal.employeeCode",
        "address.line1",
        "address.line2",
        "address.pincode",
        "address.state",
        "address.district",
        "address.tehsil",
        "address.city",
        "address.entryMode",
        "declarations.politicallyExposed",
        "declarations.selfDeclared",
        "business.name",
        "business.category",
        "business.areaType",
        "business.gstin",
        "bank.accountType",
        "bank.accountNumber",
        "bank.ifsc",
        "bank.holderName",
    )
}

internal fun ConfigStepId.primaryStep(): OnboardingStep? = when (this) {
    ConfigStepId.LANGUAGE -> GET_STARTED
    ConfigStepId.MOBILE_PAN -> MOBILE_PAN
    ConfigStepId.MOBILE_OTP -> MOBILE_OTP
    ConfigStepId.AGENT_TYPE -> AGENT_TYPE
    ConfigStepId.EMAIL -> EMAIL
    ConfigStepId.PAN -> PAN_CHECK
    ConfigStepId.PAN_DECLARATION -> NAME_DECLARATION
    ConfigStepId.PERSONAL -> PERSONAL_DETAILS
    ConfigStepId.AADHAAR -> AADHAAR_METHOD
    ConfigStepId.ADDRESS -> ADDRESS
    ConfigStepId.DECLARATIONS -> DECLARATIONS
    ConfigStepId.BUSINESS -> BUSINESS_DETAILS
    ConfigStepId.DOCUMENTS -> DOCUMENTS
    ConfigStepId.BANK -> BANK_ACCOUNT
    ConfigStepId.BANK_MISMATCH -> BANK_NAME_MISMATCH
    ConfigStepId.CORRECTIONS -> REKYC_CORRECTIONS
    ConfigStepId.REVIEW -> REVIEW
    ConfigStepId.ESIGN -> ESIGN
    ConfigStepId.SUBMIT -> null
    ConfigStepId.SUBMITTED -> APPLICATION_RECEIVED
}

internal val OnboardingStep.configStepId: ConfigStepId?
    get() = when (this) {
        GET_STARTED -> ConfigStepId.LANGUAGE
        MOBILE_PAN -> ConfigStepId.MOBILE_PAN
        MOBILE_OTP -> ConfigStepId.MOBILE_OTP
        AGENT_TYPE -> ConfigStepId.AGENT_TYPE
        EMAIL, EMAIL_OTP -> ConfigStepId.EMAIL
        PAN_CHECK -> ConfigStepId.PAN
        NAME_DECLARATION -> ConfigStepId.PAN_DECLARATION
        PERSONAL_DETAILS -> ConfigStepId.PERSONAL
        AADHAAR_METHOD, AADHAAR_OTP, AADHAAR_WALLET -> ConfigStepId.AADHAAR
        ADDRESS -> ConfigStepId.ADDRESS
        DECLARATIONS -> ConfigStepId.DECLARATIONS
        BUSINESS_DETAILS -> ConfigStepId.BUSINESS
        DOCUMENTS -> ConfigStepId.DOCUMENTS
        BANK_ACCOUNT, BANK_MANUAL, BANK_PROOF, PENNY_DROP -> ConfigStepId.BANK
        BANK_NAME_MISMATCH, BANK_MISMATCH_CONSENT -> ConfigStepId.BANK_MISMATCH
        REVIEW, TERMS -> ConfigStepId.REVIEW
        ESIGN -> ConfigStepId.ESIGN
        APPLICATION_RECEIVED -> ConfigStepId.SUBMITTED
        UNDER_REVIEW, ALREADY_REGISTERED -> null
        REKYC_REQUIREMENTS, REKYC_CORRECTIONS, REKYC_REVIEW, REKYC_SUBMIT, REKYC_RECEIVED -> ConfigStepId.CORRECTIONS
    }

internal val OnboardingStep.progressGroupStepId: ConfigStepId?
    get() = when (this) {
        NAME_DECLARATION -> ConfigStepId.PAN
        BANK_NAME_MISMATCH, BANK_MISMATCH_CONSENT -> ConfigStepId.BANK
        else -> configStepId
    }
