package dev.rd.onboarding

import android.app.Activity
import android.content.Intent
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class LegacyLaunchAdapterTest {
    @Test fun mapsPrefillReferenceAndLocale() {
        val request = LegacyLaunchAdapter.toRequest(
            Intent()
                .putExtra("mobileNoEta", "9876543210")
                .putExtra("panNoEta", "ABCDE1234F")
                .putExtra("sessionRefString", " demo-\nreference ")
                .putExtra("isRekycJourney", "correction")
                .putExtra("userName", "Example")
                .putExtra("agentID", "demo-id"),
            baseUrl,
            OnboardingLocale.HI,
        )

        assertEquals(OnboardingMode.ReKyc("demo-reference"), request.mode)
        assertEquals("9876543210", request.prefillMobile)
        assertEquals("ABCDE1234F", request.prefillPan)
        assertEquals(OnboardingLocale.HI, request.locale)
        assertFalse(request.toString().contains("demo-reference"))
    }

    @Test fun deepLinkCannotControlTheNewJourneyAndIncompleteReKycUsesMobileLookup() {
        val intent = Intent().putExtra("deeplinkString", "submit")
        assertEquals(OnboardingMode.NewAgent, LegacyLaunchAdapter.toRequest(intent, baseUrl).mode)
        assertNull(LegacyLaunchAdapter.toRequest(Intent(), baseUrl).prefillMobile)
        assertEquals(
            OnboardingMode.ReKyc(null),
            LegacyLaunchAdapter.toRequest(intent.putExtra("isRekycJourney", "correction"), baseUrl).mode,
        )
        assertThrows(IllegalArgumentException::class.java) {
            OnboardingMode.ReKyc("   ")
        }
    }

    @Test fun roundTripsDocumentedLegacyResults() {
        val cases = listOf(
            OnboardingResult.Completed to "Completed",
            OnboardingResult.Pending("demo-ref") to "Pending",
            OnboardingResult.Rejected to "LoanReject",
            OnboardingResult.LocationDenied to "loactionPermissionDenied",
        )
        for ((result, legacyName) in cases) {
            val legacy = LegacyLaunchAdapter.toLegacyResult(result)
            assertEquals(Activity.RESULT_OK, legacy.resultCode)
            assertEquals(legacyName, legacy.data?.getStringExtra("REQUEST_RESULT"))
            assertEquals(result, LegacyLaunchAdapter.fromLegacyResult(legacy.resultCode, legacy.data))
        }
        assertEquals(
            OnboardingResult.Cancelled,
            LegacyLaunchAdapter.fromLegacyResult(Activity.RESULT_CANCELED, null),
        )
        val failed = LegacyLaunchAdapter.toLegacyResult(OnboardingResult.Failed("DEMO_FAILURE"))
        assertEquals(Activity.RESULT_CANCELED, failed.resultCode)
        assertNull(failed.data)
    }

    @Test fun oldPendingResultNeedsAReferenceFromTheHost() {
        val intent = Intent().putExtra("REQUEST_RESULT", "Pending")
        assertEquals(
            OnboardingResult.Pending("host-ref"),
            LegacyLaunchAdapter.fromLegacyResult(Activity.RESULT_OK, intent, "host-ref"),
        )
        assertEquals(
            OnboardingResult.Failed("LEGACY_PENDING_WITHOUT_REFERENCE"),
            LegacyLaunchAdapter.fromLegacyResult(Activity.RESULT_OK, intent),
        )
        assertEquals(
            OnboardingResult.Failed("UNKNOWN_LEGACY_RESULT"),
            LegacyLaunchAdapter.fromLegacyResult(Activity.RESULT_OK, Intent()),
        )
    }

    @Test fun typedContractPreservesResultsAndIsExplicit() {
        val contract = OnboardingContract()
        val request = OnboardingRequest(OnboardingMode.ReKyc("demo-ref"), baseUrl)
        val intent = contract.createIntent(RuntimeEnvironment.getApplication(), request)
        assertEquals(OnboardingActivity::class.java.name, intent.component?.className)
        assertEquals(request, OnboardingContract.readRequest(intent))
        val pending = OnboardingResult.Pending("demo-ref")
        assertEquals(pending, contract.parseResult(Activity.RESULT_OK, OnboardingContract.resultIntent(pending)))
        assertEquals(OnboardingResult.Failed("INVALID_RESULT"), contract.parseResult(Activity.RESULT_OK, null))
        assertEquals(OnboardingResult.Cancelled, contract.parseResult(Activity.RESULT_CANCELED, null))
    }

    private val baseUrl = "https://onboarding.example.invalid"
}
