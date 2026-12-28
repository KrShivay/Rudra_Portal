package dev.rd.onboarding

import dev.rd.onboarding.flow.DocumentAcceptanceStatus
import dev.rd.onboarding.flow.DocumentReviewInfo
import dev.rd.onboarding.flow.FakeOnboardingRepository
import dev.rd.onboarding.flow.OnboardingStep
import dev.rd.onboarding.flow.OnboardingViewModel
import dev.rd.onboarding.flow.SupportContact
import dev.rd.onboarding.ui.ReasonCatalogue
import dev.rd.onboarding.ui.documentStatusPill
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class ReasonCatalogueTest {
    private val dispatcher = StandardTestDispatcher()

    @Before
    fun setUp() {
        Dispatchers.setMain(dispatcher)
    }

    @After
    fun tearDown() {
        Dispatchers.resetMain()
    }

    @Test
    fun `maps all closed catalogue codes and unknown fallback`() {
        assertEquals(R.string.rd_reason_document, ReasonCatalogue.resolve("DOCUMENT_UNREADABLE").messageRes)
        assertEquals(R.string.rd_reason_document_mismatch, ReasonCatalogue.resolve("KYC_DOCUMENT_MISMATCH").messageRes)
        assertEquals(R.string.rd_reason_expired, ReasonCatalogue.resolve("DOCUMENT_EXPIRED").messageRes)
        assertEquals(R.string.rd_reason_information, ReasonCatalogue.resolve("INFORMATION_MISMATCH").messageRes)

        val otherWithRemark = ReasonCatalogue.resolve("OTHER", "Sign clearly")
        assertNull(otherWithRemark.messageRes)
        assertEquals("Sign clearly", otherWithRemark.customMessage)
        assertFalse(otherWithRemark.isUnknown)

        val otherWithoutRemark = ReasonCatalogue.resolve("OTHER", null)
        assertEquals(R.string.rd_reason_other, otherWithoutRemark.messageRes)

        val unknown = ReasonCatalogue.resolve("FUTURE_CODE")
        assertEquals(R.string.rd_reason_unknown, unknown.messageRes)
        assertTrue(unknown.isUnknown)
    }

    @Test
    fun `formats support contact and field labels`() {
        assertEquals(
            "1800-111-222 · help@example.test",
            ReasonCatalogue.formatSupport(SupportContact(phone = "1800-111-222", email = "help@example.test")),
        )
        assertNull(ReasonCatalogue.formatSupport(SupportContact()))
        assertEquals(R.string.rd_dob, ReasonCatalogue.fieldLabelRes("personal.dob"))
        assertEquals(R.string.rd_ifsc, ReasonCatalogue.fieldLabelRes("bank.ifsc"))
        assertNull(ReasonCatalogue.fieldLabelRes("unknown.field"))
    }

    @Test
    fun `server label replaces built-in text and keeps the remark apart`() {
        val labelled = ReasonCatalogue.resolve("FUTURE_CODE", " Corner is cut off ", "Photo is cropped")
        assertEquals("Photo is cropped", labelled.customMessage)
        assertEquals("Corner is cut off", labelled.note)
        assertFalse(labelled.isUnknown)

        assertNull(ReasonCatalogue.resolve("OTHER", null, "Other").note)
        assertEquals("Blurred", ReasonCatalogue.resolve("DOCUMENT_UNREADABLE", "Blurred").note)
        assertNull(ReasonCatalogue.resolve("OTHER", "Sign clearly").note)
        assertEquals(R.string.rd_reason_document, ReasonCatalogue.resolve("DOCUMENT_UNREADABLE", "", "").messageRes)
    }

    @Test
    fun `labels every field the KYC web can send back`() {
        listOf(
            "personal.name", "personal.dob", "personal.email", "personal.gender", "personal.education",
            "personal.maritalStatus", "personal.religion", "personal.referralCode", "personal.employeeCode",
            "address.line1", "address.line2", "address.city", "address.pincode", "address.state",
            "address.district", "address.tehsil", "declarations.politicallyExposed", "declarations.selfDeclared",
            "business.name", "business.category", "business.areaType", "business.gstin",
            "pan.pan", "pan.name", "aadhaar.aadhaar", "aadhaar.name", "aadhaar.dob", "aadhaar.nameOnCard",
            "bank.accountNumber", "bank.account", "bank.accountType", "bank.ifsc", "bank.holderName", "bank.bankName",
        ).forEach { assertTrue(it, ReasonCatalogue.fieldLabelRes(it) != null) }
    }

    @Test
    fun `maps document acceptance status pills`() {
        assertEquals(R.string.rd_status_required, documentStatusPill(uploaded = false, info = null).first)
        assertEquals(R.string.rd_status_uploaded, documentStatusPill(uploaded = true, info = null).first)
        assertEquals(
            R.string.rd_status_accepted,
            documentStatusPill(uploaded = true, info = DocumentReviewInfo(DocumentAcceptanceStatus.ACCEPTED)).first,
        )
        assertEquals(
            R.string.rd_status_rejected,
            documentStatusPill(
                uploaded = true,
                info = DocumentReviewInfo(DocumentAcceptanceStatus.REJECTED, "DOCUMENT_UNREADABLE"),
            ).first,
        )
    }

    @Test
    fun `edit sets focusedField on target step`() = runTest {
        val repo = FakeOnboardingRepository({ 0L })
        val vm = OnboardingViewModel(
            request = OnboardingRequest(
                mode = OnboardingMode.ReKyc("kr_1"),
                baseUrl = "https://bff.example",
                backend = OnboardingBackend.SIMULATED,
            ),
            repository = repo,
            nowMillis = { 0L },
        )
        advanceUntilIdle()
        vm.continueStep(OnboardingStep.MOBILE_PAN, dev.rd.onboarding.flow.StepInput.Identity("9999100001", "ABCDE1234F"))
        advanceUntilIdle()
        vm.continueStep(OnboardingStep.MOBILE_OTP, dev.rd.onboarding.flow.StepInput.Otp("123456"))
        advanceUntilIdle()
        vm.continueStep(OnboardingStep.REKYC_REQUIREMENTS)
        advanceUntilIdle()
        vm.edit(OnboardingStep.REKYC_CORRECTIONS, OnboardingStep.ADDRESS, "address.pincode")
        advanceUntilIdle()
        assertEquals(OnboardingStep.ADDRESS, vm.state.value.step?.currentStep)
        assertEquals("address.pincode", vm.state.value.step?.focusedField)
    }
}
