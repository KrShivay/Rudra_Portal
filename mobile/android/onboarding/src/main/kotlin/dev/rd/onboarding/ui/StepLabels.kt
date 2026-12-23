package dev.rd.onboarding.ui

import androidx.annotation.StringRes
import dev.rd.onboarding.R
import dev.rd.onboarding.config.ConfigStepId
import dev.rd.onboarding.config.progressGroupStepId
import dev.rd.onboarding.flow.OnboardingStep
import dev.rd.onboarding.flow.OnboardingStep.*
import dev.rd.onboarding.flow.StepError
import dev.rd.onboarding.flow.StepState

@get:StringRes
internal val OnboardingStep.title: Int
    get() = when (this) {
        OnboardingStep.GET_STARTED -> R.string.rd_welcome_title
        OnboardingStep.MOBILE_PAN -> R.string.rd_mobile_pan
        OnboardingStep.MOBILE_OTP -> R.string.rd_mobile_otp
        OnboardingStep.EMAIL -> R.string.rd_email_step
        OnboardingStep.EMAIL_OTP -> R.string.rd_email_otp
        UNDER_REVIEW -> R.string.rd_onboarding_under_review
        ALREADY_REGISTERED -> R.string.rd_onboarding_already_registered
        OnboardingStep.AGENT_TYPE -> R.string.rd_agent_type
        OnboardingStep.PAN_CHECK -> R.string.rd_pan_check
        OnboardingStep.NAME_DECLARATION -> R.string.rd_name_declaration
        OnboardingStep.PERSONAL_DETAILS -> R.string.rd_personal_details
        OnboardingStep.AADHAAR_METHOD -> R.string.rd_aadhaar_method
        OnboardingStep.AADHAAR_OTP -> R.string.rd_aadhaar_otp
        OnboardingStep.AADHAAR_WALLET -> R.string.rd_aadhaar_wallet
        OnboardingStep.ADDRESS -> R.string.rd_address
        OnboardingStep.DECLARATIONS -> R.string.rd_declarations
        OnboardingStep.BUSINESS_DETAILS -> R.string.rd_business_details
        OnboardingStep.DOCUMENTS -> R.string.rd_documents
        OnboardingStep.BANK_ACCOUNT -> R.string.rd_bank_account
        OnboardingStep.BANK_MANUAL -> R.string.rd_bank_manual
        OnboardingStep.BANK_PROOF -> R.string.rd_bank_proof
        OnboardingStep.PENNY_DROP -> R.string.rd_penny_drop
        OnboardingStep.BANK_NAME_MISMATCH -> R.string.rd_bank_name_mismatch
        OnboardingStep.BANK_MISMATCH_CONSENT -> R.string.rd_bank_mismatch_consent
        OnboardingStep.REVIEW -> R.string.rd_review
        OnboardingStep.TERMS -> R.string.rd_terms
        OnboardingStep.ESIGN -> R.string.rd_esign
        OnboardingStep.APPLICATION_RECEIVED -> R.string.rd_application_received
        OnboardingStep.REKYC_REQUIREMENTS -> R.string.rd_rekyc_requirements
        OnboardingStep.REKYC_CORRECTIONS -> R.string.rd_rekyc_corrections
        OnboardingStep.REKYC_REVIEW -> R.string.rd_rekyc_review
        OnboardingStep.REKYC_SUBMIT -> R.string.rd_rekyc_submit
        OnboardingStep.REKYC_RECEIVED -> R.string.rd_rekyc_received
    }

@get:StringRes
internal val StepError.label: Int
    get() = when (this) {
        StepError.INVALID_INPUT -> R.string.rd_invalid_input
        StepError.INVALID_OTP -> R.string.rd_invalid_otp
        StepError.OTP_EXPIRED -> R.string.rd_otp_expired
        StepError.WAIT_TO_RESEND -> R.string.rd_wait_to_resend
        StepError.CONSENT_REQUIRED -> R.string.rd_consent_required
        StepError.SIGNING_FAILED -> R.string.rd_signing_failed
        StepError.SIGNING_CANCELLED -> R.string.rd_signing_cancelled
        StepError.WALLET_FAILED -> R.string.rd_wallet_failed
        StepError.WALLET_CANCELLED -> R.string.rd_wallet_cancelled
        StepError.REQUEST_FAILED -> R.string.rd_request_failed
        StepError.INVALID_POSTAL -> R.string.rd_invalid_postal
        StepError.INVALID_IFSC -> R.string.rd_invalid_ifsc
        StepError.UPLOAD_FAILED -> R.string.rd_upload_failed
        StepError.UNSAFE_HOSTED_URL -> R.string.rd_unsafe_url
        StepError.OTP_SEND_LIMIT -> R.string.rd_otp_send_limit
        StepError.RATE_LIMITED -> R.string.rd_rate_limited
        StepError.OTP_LOCKED -> R.string.rd_otp_locked
        StepError.SESSION_EXPIRED -> R.string.rd_session_expired
        StepError.STEP_CHANGED -> R.string.rd_step_changed
        StepError.PAN_IN_USE -> R.string.rd_onboarding_pan_in_use
        StepError.MOCK_LOCATION_BLOCKED -> R.string.rd_mock_location_title
    }

internal fun stepProgress(step: StepState): Pair<Int, Int> {
    val isRekyc = step.currentStep.name.startsWith("REKYC_") || step.corrections.isNotEmpty()
    if (isRekyc) {
        val index = when (step.currentStep) {
            MOBILE_PAN, MOBILE_OTP, REKYC_REQUIREMENTS -> 1
            REKYC_REVIEW, TERMS, ESIGN, REKYC_SUBMIT -> 3
            REKYC_RECEIVED -> 4
            else -> 2
        }
        return index to 4
    }
    val config = step.config
    if (config != null) {
        // Same 9 user-facing stages as without config; stages whose steps are all disabled drop out.
        val stages = config.activeMainSteps(step.agentType).mapNotNull(::progressStage).distinct()
        val total = stages.size.coerceAtLeast(1)
        val stage = step.currentStep.progressGroupStepId?.let(::progressStage)
        val idx = if (stage != null) stages.indexOf(stage) else -1
        val index = if (idx >= 0) idx + 1 else total
        return index to total
    }
    val index = when (step.currentStep) {
        GET_STARTED -> 1
        MOBILE_PAN, AGENT_TYPE, MOBILE_OTP -> 2
        EMAIL, EMAIL_OTP -> 3
        PAN_CHECK, NAME_DECLARATION -> 4
        PERSONAL_DETAILS -> 5
        AADHAAR_METHOD, AADHAAR_OTP, AADHAAR_WALLET -> 6
        ADDRESS, DECLARATIONS, BUSINESS_DETAILS -> 7
        DOCUMENTS, BANK_ACCOUNT, BANK_MANUAL, BANK_PROOF, PENNY_DROP, BANK_NAME_MISMATCH, BANK_MISMATCH_CONSENT -> 8
        REVIEW, TERMS, ESIGN, APPLICATION_RECEIVED, UNDER_REVIEW, ALREADY_REGISTERED -> 9
        REKYC_REQUIREMENTS, REKYC_CORRECTIONS, REKYC_REVIEW, REKYC_SUBMIT, REKYC_RECEIVED -> 1
    }
    return index to 9
}

/** User-facing progress stage (1..9) of a config step, matching the stages used without config. */
internal fun progressStage(id: ConfigStepId): Int? = when (id) {
    ConfigStepId.LANGUAGE -> 1
    ConfigStepId.MOBILE_PAN, ConfigStepId.MOBILE_OTP, ConfigStepId.AGENT_TYPE -> 2
    ConfigStepId.EMAIL -> 3
    ConfigStepId.PAN, ConfigStepId.PAN_DECLARATION -> 4
    ConfigStepId.PERSONAL -> 5
    ConfigStepId.AADHAAR -> 6
    ConfigStepId.ADDRESS, ConfigStepId.DECLARATIONS, ConfigStepId.BUSINESS -> 7
    ConfigStepId.DOCUMENTS, ConfigStepId.BANK, ConfigStepId.BANK_MISMATCH -> 8
    ConfigStepId.REVIEW, ConfigStepId.ESIGN, ConfigStepId.SUBMIT, ConfigStepId.SUBMITTED -> 9
    ConfigStepId.CORRECTIONS -> null
}
