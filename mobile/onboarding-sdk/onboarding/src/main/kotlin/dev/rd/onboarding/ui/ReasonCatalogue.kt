package dev.rd.onboarding.ui

import androidx.annotation.StringRes
import dev.rd.onboarding.R
import dev.rd.onboarding.flow.SupportContact

internal data class ReasonResolution(
    @StringRes val messageRes: Int?,
    val customMessage: String? = null,
    val isUnknown: Boolean = false,
)

internal object ReasonCatalogue {
    fun resolve(reasonCode: String, remark: String? = null): ReasonResolution = when (reasonCode) {
        "DOCUMENT_UNREADABLE" -> ReasonResolution(R.string.rd_reason_document)
        "KYC_DOCUMENT_MISMATCH" -> ReasonResolution(R.string.rd_reason_document_mismatch)
        "DOCUMENT_EXPIRED" -> ReasonResolution(R.string.rd_reason_expired)
        "INFORMATION_MISMATCH" -> ReasonResolution(R.string.rd_reason_information)
        "OTHER" -> {
            val trimmed = remark?.trim().orEmpty()
            if (trimmed.isNotEmpty()) ReasonResolution(null, customMessage = trimmed)
            else ReasonResolution(R.string.rd_reason_other)
        }
        else -> ReasonResolution(R.string.rd_reason_unknown, isUnknown = true)
    }

    fun formatSupport(support: SupportContact?): String? {
        if (support == null) return null
        val parts = listOfNotNull(
            support.phone?.takeIf { it.isNotBlank() },
            support.email?.takeIf { it.isNotBlank() },
        )
        return parts.takeIf { it.isNotEmpty() }?.joinToString(" · ")
    }

    @StringRes
    fun fieldLabelRes(fieldKey: String): Int? = when (fieldKey) {
        "personal.name", "pan.name" -> R.string.rd_name
        "personal.dob" -> R.string.rd_dob
        "personal.email" -> R.string.rd_email
        "personal.gender" -> R.string.rd_gender
        "personal.education" -> R.string.rd_education
        "personal.maritalStatus" -> R.string.rd_marital
        "personal.religion" -> R.string.rd_religion
        "personal.referralCode" -> R.string.rd_referral
        "personal.employeeCode" -> R.string.rd_employee
        "address.line1" -> R.string.rd_line1
        "address.line2" -> R.string.rd_line2
        "address.pincode" -> R.string.rd_pincode
        "address.state" -> R.string.rd_state
        "address.district" -> R.string.rd_district
        "address.tehsil" -> R.string.rd_tehsil
        "declarations.politicallyExposed" -> R.string.rd_pep
        "business.name" -> R.string.rd_business_name
        "business.category" -> R.string.rd_category
        "business.gstin" -> R.string.rd_gstin
        "pan.pan" -> R.string.rd_pan
        "aadhaar.aadhaar" -> R.string.rd_aadhaar_number
        "bank.accountNumber" -> R.string.rd_account_number
        "bank.ifsc" -> R.string.rd_ifsc
        "bank.holderName" -> R.string.rd_account_holder
        else -> null
    }
}
