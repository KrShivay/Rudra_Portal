package dev.rd.onboarding

import android.app.Activity
import android.content.Intent
import androidx.activity.result.ActivityResult

/** Translates host data. Launch the translated request with [OnboardingContract]. */
object LegacyLaunchAdapter {
    const val AGENT_ID = "agentID"
    const val MOBILE_NO_TAG = "mobileNoEta"
    const val PAN_NO_TAG = "panNoEta"
    const val DEEPLINK_STRING = "deeplinkString"
    const val SESSION_REF_STRING = "sessionRefString"
    const val REKYC_JOURNEY_STRING = "isRekycJourney"
    const val REKYC_USER_NAME = "userName"
    const val REQUEST_RESULT = "REQUEST_RESULT"

    private const val APPLICATION_REF = "dev.rd.onboarding.LEGACY_APPLICATION_REF"
    private const val COMPLETED = "Completed"
    private const val PENDING = "Pending"
    private const val REJECTED = "LoanReject"
    private const val LOCATION_DENIED = "loactionPermissionDenied"

    fun toRequest(
        extras: Intent,
        baseUrl: String,
        locale: OnboardingLocale = OnboardingLocale.EN,
    ): OnboardingRequest {
        val reference = extras.getStringExtra(SESSION_REF_STRING)
            ?.replace("\n", "")?.replace("\r", "")?.trim()?.takeIf(String::isNotEmpty)
        val reKycHint = !extras.getStringExtra(REKYC_JOURNEY_STRING).isNullOrBlank()
        val deepLink = extras.getStringExtra(DEEPLINK_STRING)
            ?.replace("\n", "")?.replace("\r", "")?.trim()?.takeIf(String::isNotEmpty)

        return OnboardingRequest(
            mode = if (reference != null || reKycHint) OnboardingMode.ReKyc(reference) else OnboardingMode.NewAgent,
            baseUrl = baseUrl,
            prefillMobile = extras.getStringExtra(MOBILE_NO_TAG)?.takeIf(String::isNotBlank),
            prefillPan = extras.getStringExtra(PAN_NO_TAG)?.takeIf(String::isNotBlank),
            locale = locale,
            deepLink = deepLink,
        )
    }

    fun toLegacyResult(result: OnboardingResult): ActivityResult {
        val status = when (result) {
            OnboardingResult.Completed -> COMPLETED
            is OnboardingResult.Pending -> PENDING
            OnboardingResult.Rejected -> REJECTED
            OnboardingResult.LocationDenied -> LOCATION_DENIED
            OnboardingResult.Cancelled, is OnboardingResult.Failed -> null
        } ?: return ActivityResult(Activity.RESULT_CANCELED, null)

        val data = Intent().putExtra(REQUEST_RESULT, status)
        if (result is OnboardingResult.Pending) data.putExtra(APPLICATION_REF, result.applicationRef)
        return ActivityResult(Activity.RESULT_OK, data)
    }

    fun fromLegacyResult(
        resultCode: Int,
        data: Intent?,
        applicationRef: String? = null,
    ): OnboardingResult = when (resultCode) {
        Activity.RESULT_CANCELED -> OnboardingResult.Cancelled
        Activity.RESULT_OK -> when (data?.getStringExtra(REQUEST_RESULT)) {
            COMPLETED -> OnboardingResult.Completed
            PENDING -> (data.getStringExtra(APPLICATION_REF) ?: applicationRef)
                ?.takeIf(String::isNotBlank)
                ?.let { OnboardingResult.Pending(it) }
                ?: OnboardingResult.Failed("LEGACY_PENDING_WITHOUT_REFERENCE")
            REJECTED -> OnboardingResult.Rejected
            LOCATION_DENIED -> OnboardingResult.LocationDenied
            else -> OnboardingResult.Failed("UNKNOWN_LEGACY_RESULT")
        }
        else -> OnboardingResult.Failed("INVALID_RESULT_CODE")
    }
}
