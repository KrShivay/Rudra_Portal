package dev.rd.onboarding.ui

import androidx.annotation.StringRes
import dev.rd.onboarding.R
import dev.rd.onboarding.flow.SupportContact

internal data class ReasonResolution(
    @StringRes val messageRes: Int?,
    val customMessage: String? = null,
    val isUnknown: Boolean = false,
    /** The reviewer's remark, when it is not already the message. Never log it. */
    val note: String? = null,
)

internal object ReasonCatalogue {
    fun resolve(reasonCode: String, remark: String? = null, label: String? = null): ReasonResolution {
        val note = remark?.trim()?.takeIf { it.isNotEmpty() }
        val serverText = label?.trim()?.takeIf { it.isNotEmpty() }
        if (serverText != null) return ReasonResolution(null, customMessage = serverText, note = note)
        // Built-in text for data saved before the server sent labels.
        return when (reasonCode) {
            "DOCUMENT_UNREADABLE" -> ReasonResolution(R.string.rd_reason_document, note = note)
            "KYC_DOCUMENT_MISMATCH" -> ReasonResolution(R.string.rd_reason_document_mismatch, note = note)
            "DOCUMENT_EXPIRED" -> ReasonResolution(R.string.rd_reason_expired, note = note)
            "INFORMATION_MISMATCH" -> ReasonResolution(R.string.rd_reason_information, note = note)
            "OTHER" ->
                if (note != null) ReasonResolution(null, customMessage = note)
                else ReasonResolution(R.string.rd_reason_other)
            else -> ReasonResolution(R.string.rd_reason_unknown, isUnknown = true, note = note)
        }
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
        "address.city" -> R.string.rd_city
        "declarations.politicallyExposed" -> R.string.rd_pep
        "declarations.selfDeclared" -> R.string.rd_field_self_declaration
        "business.name" -> R.string.rd_business_name
        "business.category" -> R.string.rd_category
        "business.gstin" -> R.string.rd_gstin
        "business.areaType" -> R.string.rd_area_type
        "pan.pan" -> R.string.rd_pan
        "aadhaar.aadhaar" -> R.string.rd_aadhaar_number
        "aadhaar.name", "aadhaar.nameOnCard" -> R.string.rd_field_aadhaar_name
        "aadhaar.dob" -> R.string.rd_field_aadhaar_dob
        "bank.accountNumber", "bank.account" -> R.string.rd_account_number
        "bank.accountType" -> R.string.rd_account_type
        "bank.bankName" -> R.string.rd_field_bank_name
        "bank.ifsc" -> R.string.rd_ifsc
        "bank.holderName" -> R.string.rd_account_holder
        else -> null
    }
}
