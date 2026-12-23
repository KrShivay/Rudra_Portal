package dev.rd.onboarding.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import dev.rd.kit.core.config.FormStep
import dev.rd.kit.core.config.HostActionStep
import dev.rd.kit.core.config.JourneyConfig
import dev.rd.kit.core.config.JourneyEntry
import dev.rd.kit.core.config.NextTarget
import dev.rd.kit.core.config.OfflineConfig
import dev.rd.kit.forms.FormResult
import dev.rd.kit.forms.ui.JourneyHost
import dev.rd.onboarding.flow.Address
import dev.rd.onboarding.flow.AddressEntryMode
import dev.rd.onboarding.flow.BankAccount
import dev.rd.onboarding.flow.BusinessDetails
import dev.rd.onboarding.flow.Gender
import dev.rd.onboarding.flow.OnboardingStep
import dev.rd.onboarding.flow.OnboardingViewModel
import dev.rd.onboarding.flow.PersonalDetails
import dev.rd.onboarding.flow.StepInput
import dev.rd.onboarding.flow.StepState

@Composable
internal fun OnboardingFormStepHost(
    step: StepState,
    formStep: FormStep,
    model: OnboardingViewModel,
    modifier: Modifier = Modifier,
) {
    val current = step.currentStep
    val returnKeys = remember(formStep) {
        formStep.pages.flatMap { page -> page.fields.map { it.key } }
    }
    val journey = remember(formStep, returnKeys) {
        JourneyConfig(
            kind = "journey",
            schemaVersion = 1,
            id = "onboarding-${formStep.id}",
            version = 1,
            minSdkVersion = "0.1.0",
            title = formStep.title,
            entry = JourneyEntry(title = formStep.title, purpose = formStep.title),
            allowedOrigins = emptyList(),
            offline = OfflineConfig(drafts = false, queue = false, maxAgeHours = 24),
            prefill = null,
            submitTargets = emptyMap(),
            steps = listOf(
                formStep.copy(next = NextTarget.Direct("done")),
                HostActionStep(
                    id = "done",
                    actionId = "submit",
                    returnKeys = returnKeys,
                ),
            ),
            startStep = formStep.id,
        )
    }

    val prefill = remember(current, step.details) {
        buildPrefill(current, step, model)
    }

    JourneyHost(
        journeyId = journey.id,
        initialJourney = journey,
        prefill = prefill,
        allowDraftResume = false,
        onResult = { result ->
            when (result) {
                is FormResult.HostAction -> {
                    val input = mapValuesToStepInput(current, result.values)
                    if (input != null) {
                        model.continueStep(current, input)
                    }
                }
                is FormResult.Cancelled -> model.back()
                else -> Unit
            }
        },
        modifier = modifier,
    )
}

private fun buildPrefill(
    current: OnboardingStep,
    step: StepState,
    model: OnboardingViewModel,
): Map<String, Any?> {
    val out = linkedMapOf<String, Any?>()
    when (current) {
        OnboardingStep.PERSONAL_DETAILS -> {
            val p = step.details.personal
            if (p.name.isNotBlank()) out["name"] = p.name
            if (p.dob.isNotBlank()) out["dob"] = p.dob
            val email = p.email.ifBlank { model.email }
            if (email.isNotBlank()) out["email"] = email
            p.gender?.let { out["gender"] = it.name.lowercase() }
            p.education?.let { out["education"] = it }
            p.maritalStatus?.let { out["maritalStatus"] = it }
            p.religion?.let { out["religion"] = it }
            p.referralCode?.let { out["referralCode"] = it }
            p.employeeCode?.let { out["employeeCode"] = it }
        }
        OnboardingStep.ADDRESS -> {
            val a = step.details.address
            if (a.line1.isNotBlank()) out["line1"] = a.line1
            a.line2?.let { out["line2"] = it }
            if (a.pincode.isNotBlank()) out["pincode"] = a.pincode
            if (a.state.isNotBlank()) out["state"] = a.state
            if (a.district.isNotBlank()) out["district"] = a.district
            if (a.tehsil.isNotBlank()) out["tehsil"] = a.tehsil
            a.city?.let { out["city"] = it }
            a.entryMode?.let { out["entryMode"] = it.name.lowercase() }
        }
        OnboardingStep.BUSINESS_DETAILS -> {
            val b = step.details.business
            if (b.name.isNotBlank()) out["name"] = b.name
            if (b.category.isNotBlank()) out["category"] = b.category
            b.areaType?.let { out["areaType"] = it }
            b.gstin?.let { out["gstin"] = it }
        }
        OnboardingStep.BANK_MANUAL -> {
            val check = step.details.bankCheck
            if (check != null) {
                if (check.ifsc.isNotBlank()) out["ifsc"] = check.ifsc
                if (check.holderName.isNotBlank()) out["holderName"] = check.holderName
                check.accountType?.let { out["accountType"] = it }
            }
        }
        else -> Unit
    }
    return out
}

private fun mapValuesToStepInput(
    current: OnboardingStep,
    values: Map<String, Any?>,
): StepInput? {
    fun str(key: String): String = (values[key] as? String)?.trim().orEmpty()
    fun optStr(key: String): String? = str(key).takeIf { it.isNotEmpty() }

    return when (current) {
        OnboardingStep.PERSONAL_DETAILS -> PersonalDetails(
            name = str("name"),
            dob = str("dob"),
            email = str("email"),
            gender = optStr("gender")?.let { g ->
                Gender.entries.firstOrNull { it.name.equals(g, ignoreCase = true) }
            },
            education = optStr("education"),
            maritalStatus = optStr("maritalStatus"),
            religion = optStr("religion"),
            referralCode = optStr("referralCode"),
            employeeCode = optStr("employeeCode"),
        )
        OnboardingStep.ADDRESS -> Address(
            line1 = str("line1"),
            line2 = optStr("line2"),
            pincode = str("pincode"),
            state = str("state"),
            district = str("district"),
            tehsil = str("tehsil"),
            city = optStr("city"),
            entryMode = optStr("entryMode")?.let { m ->
                AddressEntryMode.entries.firstOrNull { it.name.equals(m, ignoreCase = true) }
            },
        )
        OnboardingStep.BUSINESS_DETAILS -> BusinessDetails(
            name = str("name"),
            category = str("category"),
            areaType = optStr("areaType"),
            gstin = optStr("gstin"),
        )
        OnboardingStep.BANK_MANUAL -> BankAccount(
            accountNumber = str("accountNumber"),
            ifsc = str("ifsc").uppercase(),
            holderName = str("holderName"),
            accountType = optStr("accountType"),
        )
        else -> null
    }
}
