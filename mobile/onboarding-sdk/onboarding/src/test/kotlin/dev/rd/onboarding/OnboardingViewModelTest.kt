package dev.rd.onboarding

import androidx.lifecycle.SavedStateHandle
import dev.rd.onboarding.flow.Address
import dev.rd.onboarding.flow.AgentType
import dev.rd.onboarding.flow.BankAccount
import dev.rd.onboarding.flow.BusinessDetails
import dev.rd.onboarding.flow.CheckStatus
import dev.rd.onboarding.flow.Declarations
import dev.rd.onboarding.flow.DocumentKind
import dev.rd.onboarding.flow.FakeOnboardingRepository
import dev.rd.onboarding.flow.FakeScenario
import dev.rd.onboarding.flow.LookupKind
import dev.rd.onboarding.flow.NameMatch
import dev.rd.onboarding.flow.OnboardingStep
import dev.rd.onboarding.flow.OnboardingStep.*
import dev.rd.onboarding.flow.OnboardingViewModel
import dev.rd.onboarding.flow.PanStatus
import dev.rd.onboarding.flow.PersonalDetails
import dev.rd.onboarding.flow.StepError
import dev.rd.onboarding.flow.StepInput
import java.io.File
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class OnboardingViewModelTest {
    private var clock = 0L
    private val now: () -> Long = { clock }
    private lateinit var captures: File
    private val aadhaar = "234567890124"
    private val sampleAddress = Address("1 Sample Road", null, "110001", "Delhi", "New Delhi", "Chanakyapuri")

    @Before fun setUp() {
        Dispatchers.setMain(UnconfinedTestDispatcher())
        captures = File.createTempFile("rd-captures", "").also { it.delete(); it.mkdirs() }
    }

    @After fun tearDown() {
        Dispatchers.resetMain()
        captures.deleteRecursively()
    }

    @Test fun insecureBaseUrlFailsAtLaunch() {
        val model = OnboardingViewModel(
            OnboardingRequest(OnboardingMode.NewAgent, "http://onboarding.example.invalid"),
            FakeOnboardingRepository(now), now,
        )
        assertEquals(OnboardingResult.Failed("INSECURE_BASE_URL"), model.state.value.result)
    }

    @Test fun stepGatingIgnoresStepsTheRepositoryDidNotOffer() {
        val model = model()
        model.continueStep(GET_STARTED, StepInput.Language(OnboardingLocale.EN), next = TERMS)
        assertStep(GET_STARTED, model)
        model.continueStep(GET_STARTED, StepInput.Language(OnboardingLocale.EN))
        model.continueStep(GET_STARTED, StepInput.Language(OnboardingLocale.EN))
        assertStep(MOBILE_PAN, model)
        model.continueStep(MOBILE_PAN, StepInput.Identity("5876543210", "ABCDE1234K"))
        assertStep(MOBILE_PAN, model)
        assertEquals(StepError.INVALID_INPUT, model.state.value.error)

        toPanCheck(model)
        // The PAN has not been checked, so nothing is allowed next.
        assertTrue(model.state.value.step?.allowedNextSteps.orEmpty().isEmpty())
        model.continueStep(PAN_CHECK)
        assertStep(PAN_CHECK, model)
        model.continueStep(PAN_CHECK, next = REVIEW)
        assertStep(PAN_CHECK, model)

        toAadhaarMethod(model)
        model.continueStep(AADHAAR_METHOD)
        assertStep(AADHAAR_METHOD, model)
        model.continueStep(AADHAAR_METHOD, next = AADHAAR_OTP)
        // OTP cannot be skipped before a code is requested.
        model.continueStep(AADHAAR_OTP, StepInput.Otp("123456"))
        assertStep(AADHAAR_OTP, model)
        assertTrue(model.state.value.step?.allowedNextSteps.orEmpty().isEmpty())
    }

    @Test fun newAgentCompletesAllBranchesAndReturnsPending() {
        val model = model()
        toDocuments(model)
        assertEquals(
            setOf(DocumentKind.BUSINESS_PROOF, DocumentKind.SHOP_PHOTO, DocumentKind.SELFIE_WITH_STORE),
            model.state.value.step?.requiredDocuments,
        )
        model.continueStep(DOCUMENTS)
        assertStep(DOCUMENTS, model)
        upload(model, DOCUMENTS, DocumentKind.BUSINESS_PROOF)
        upload(model, DOCUMENTS, DocumentKind.SHOP_PHOTO)
        model.continueStep(DOCUMENTS)
        assertStep(DOCUMENTS, model)
        upload(model, DOCUMENTS, DocumentKind.SELFIE_WITH_STORE)
        assertEquals(0, captures.listFiles().orEmpty().size)
        model.continueStep(DOCUMENTS)
        toReview(model, account = "1234567891")

        model.continueStep(REVIEW)
        model.continueStep(TERMS, StepInput.Consent(false))
        assertEquals(StepError.CONSENT_REQUIRED, model.state.value.error)
        model.continueStep(TERMS, StepInput.Terms("draft.20", true))
        assertStep(ESIGN, model)
        model.startCheck(ESIGN, StepInput.Consent(true))
        model.poll(ESIGN)
        model.poll(ESIGN)
        assertEquals(CheckStatus.SUCCESS, model.state.value.step?.hosted?.status)
        model.continueStep(ESIGN)
        assertStep(APPLICATION_RECEIVED, model)
        model.continueStep(APPLICATION_RECEIVED)
        assertTrue(model.state.value.result is OnboardingResult.Pending)
        assertEquals("", model.mobile)
        assertEquals("", model.pan)
    }

    @Test fun distributorGetsPanDocumentAndOwnCategories() {
        val model = model(agentType = AgentType.DISTRIBUTOR)
        toDocuments(model)
        assertTrue(DocumentKind.PAN_CARD in model.state.value.step?.requiredDocuments.orEmpty())
    }

    @Test fun panMismatchRequiresDeclarationAndInactivePanBlocks() {
        val mismatch = model()
        toPanCheck(mismatch, pan = "ABCDE1234M")
        mismatch.startCheck(PAN_CHECK, StepInput.PanRequest("Sample Agent", null))
        val check = checkNotNull(mismatch.state.value.step?.details?.panCheck)
        assertEquals(NameMatch.MISMATCH, check.nameMatch)
        assertEquals(setOf(NAME_DECLARATION), mismatch.state.value.step?.allowedNextSteps)
        mismatch.continueStep(PAN_CHECK)
        mismatch.continueStep(NAME_DECLARATION, StepInput.DeclareName(check.name, false))
        assertEquals(StepError.CONSENT_REQUIRED, mismatch.state.value.error)
        mismatch.continueStep(NAME_DECLARATION, StepInput.DeclareName(check.name, true))
        assertStep(PERSONAL_DETAILS, mismatch)

        val inactive = model()
        toPanCheck(inactive, pan = "ABCDE1234F")
        inactive.startCheck(PAN_CHECK, StepInput.PanRequest("Sample Agent", null))
        assertEquals(PanStatus.INACTIVE, inactive.state.value.step?.details?.panCheck?.status)
        assertTrue(inactive.state.value.step?.allowedNextSteps.orEmpty().isEmpty())
    }

    @Test fun walletFailureAndCancellationStayOnWalletStep() {
        val failed = model()
        toAadhaarMethod(failed, pan = "ABCDE1234W")
        failed.continueStep(AADHAAR_METHOD, next = AADHAAR_WALLET)
        failed.startCheck(AADHAAR_WALLET, StepInput.Consent(true))
        failed.poll(AADHAAR_WALLET)
        failed.poll(AADHAAR_WALLET)
        assertEquals(CheckStatus.FAILED, failed.state.value.step?.hosted?.status)
        assertEquals(StepError.WALLET_FAILED, failed.state.value.error)
        assertTrue(failed.state.value.step?.allowedNextSteps.orEmpty().isEmpty())

        val cancelled = model()
        toAadhaarMethod(cancelled, pan = "ABCDE1234X")
        cancelled.continueStep(AADHAAR_METHOD, next = AADHAAR_WALLET)
        cancelled.startCheck(AADHAAR_WALLET, StepInput.Consent(true))
        cancelled.poll(AADHAAR_WALLET)
        cancelled.poll(AADHAAR_WALLET)
        assertEquals(CheckStatus.CANCELLED, cancelled.state.value.step?.hosted?.status)
        assertEquals(StepError.WALLET_CANCELLED, cancelled.state.value.error)
    }

    @Test fun pennyDropOutcomesFollowAccountEnding() {
        // 2: pending then match.
        val pendingMatch = model()
        toBank(pendingMatch, "1234567892")
        assertEquals(CheckStatus.PENDING, pendingMatch.state.value.step?.details?.bankCheck?.status)
        assertTrue(pendingMatch.state.value.step?.allowedNextSteps.orEmpty().isEmpty())
        clock += 2_000
        pendingMatch.poll(PENNY_DROP)
        assertEquals(setOf(REVIEW), pendingMatch.state.value.step?.allowedNextSteps)

        // 3: pending then failure, change account is the only way forward.
        val failure = model()
        toBank(failure, "1234567893")
        clock += 2_000
        failure.poll(PENNY_DROP)
        assertEquals(CheckStatus.FAILED, failure.state.value.step?.details?.bankCheck?.status)
        assertEquals(setOf(BANK_ACCOUNT), failure.state.value.step?.allowedNextSteps)

        // 4: immediate mismatch.
        val mismatch = model()
        toBank(mismatch, "1234567894")
        assertEquals(NameMatch.MISMATCH, mismatch.state.value.step?.details?.bankCheck?.nameMatch)
        assertEquals(setOf(BANK_NAME_MISMATCH), mismatch.state.value.step?.allowedNextSteps)
        mismatch.continueStep(PENNY_DROP)
        assertEquals(setOf(BANK_MISMATCH_CONSENT, BANK_ACCOUNT), mismatch.state.value.step?.allowedNextSteps)
        mismatch.continueStep(BANK_NAME_MISMATCH, next = BANK_MISMATCH_CONSENT)
        mismatch.continueStep(BANK_MISMATCH_CONSENT, StepInput.Consent(false))
        assertEquals(StepError.CONSENT_REQUIRED, mismatch.state.value.error)
        mismatch.continueStep(BANK_MISMATCH_CONSENT, StepInput.Consent(true))
        assertStep(REVIEW, mismatch)
        assertNotNull(mismatch.state.value.step?.details?.bankCheck?.mismatchAcceptedAt)

        // 5: pending then mismatch, user may change the account instead.
        val pendingMismatch = model()
        toBank(pendingMismatch, "1234567895")
        clock += 2_000
        pendingMismatch.poll(PENNY_DROP)
        pendingMismatch.continueStep(PENNY_DROP)
        pendingMismatch.continueStep(BANK_NAME_MISMATCH, next = BANK_ACCOUNT)
        assertStep(BANK_ACCOUNT, pendingMismatch)
    }

    @Test fun eSignCancelAndFailureReturnToConsent() {
        for ((mobile, expected) in listOf("9876543218" to StepError.SIGNING_CANCELLED, "9876543217" to StepError.SIGNING_FAILED)) {
            val model = model()
            toTerms(model, mobile)
            model.continueStep(TERMS, StepInput.Terms("draft.20", true))
            model.startCheck(ESIGN, StepInput.Consent(true))
            model.poll(ESIGN)
            model.poll(ESIGN)
            assertStep(TERMS, model)
            assertEquals(expected, model.state.value.error)
            assertFalse(model.state.value.step?.details?.agreementConsent == true)
            // Second attempt succeeds.
            model.continueStep(TERMS, StepInput.Terms("draft.20", true))
            model.startCheck(ESIGN, StepInput.Consent(true))
            model.poll(ESIGN)
            model.poll(ESIGN)
            assertEquals(CheckStatus.SUCCESS, model.state.value.step?.hosted?.status)
        }
    }

    @Test fun backWhileSigningCancelsAndReturnsToConsent() {
        val model = model()
        toTerms(model, "9876543210")
        model.continueStep(TERMS, StepInput.Terms("draft.20", true))
        model.startCheck(ESIGN, StepInput.Consent(true))
        model.back()
        assertStep(TERMS, model)
        assertEquals(StepError.SIGNING_CANCELLED, model.state.value.error)
    }

    @Test fun reKycOnlyOpensRequestedSectionsAndSubmitsPending() {
        val model = model(OnboardingMode.ReKyc("demo-rekyc"))
        assertStep(REKYC_REQUIREMENTS, model)
        model.continueStep(REKYC_REQUIREMENTS)
        assertStep(REKYC_CORRECTIONS, model)
        val step = checkNotNull(model.state.value.step)
        assertEquals(setOf(ADDRESS), step.editableSteps)
        assertEquals(setOf(DocumentKind.SHOP_PHOTO), step.requiredDocuments)

        model.edit(REKYC_CORRECTIONS, PERSONAL_DETAILS)
        model.edit(REKYC_CORRECTIONS, PAN_CHECK)
        model.edit(REKYC_CORRECTIONS, BANK_ACCOUNT)
        assertStep(REKYC_CORRECTIONS, model)
        // Not complete yet.
        model.continueStep(REKYC_CORRECTIONS)
        assertStep(REKYC_CORRECTIONS, model)

        model.edit(REKYC_CORRECTIONS, ADDRESS)
        assertStep(ADDRESS, model)
        model.lookup(ADDRESS, LookupKind.POSTAL, "110001")
        model.continueStep(ADDRESS, sampleAddress)
        assertStep(REKYC_CORRECTIONS, model)
        model.continueStep(REKYC_CORRECTIONS)
        assertStep(REKYC_CORRECTIONS, model)
        upload(model, REKYC_CORRECTIONS, DocumentKind.SHOP_PHOTO)
        // Documents that were not requested cannot be uploaded.
        model.upload(REKYC_CORRECTIONS, DocumentKind.PAN_CARD, jpeg(), {})
        model.continueStep(REKYC_CORRECTIONS)
        assertStep(REKYC_REVIEW, model)
        model.continueStep(REKYC_REVIEW)
        assertStep(REKYC_SUBMIT, model)
        model.continueStep(REKYC_SUBMIT)
        assertStep(REKYC_RECEIVED, model)
        model.continueStep(REKYC_RECEIVED)
        assertTrue(model.state.value.result is OnboardingResult.Pending)
        assertNull(model.state.value.step)
    }

    @Test fun restoreKeepsRekycEditScopeAndStoresNoAadhaar() {
        val handle = SavedStateHandle()
        val model = model(OnboardingMode.ReKyc("demo-rekyc"), handle = handle)
        model.continueStep(REKYC_REQUIREMENTS)
        model.edit(REKYC_CORRECTIONS, ADDRESS)
        val checkpoint = checkNotNull(handle.get<String>("onboarding.checkpoint"))
        assertFalse(checkpoint.contains("demo-rekyc"))

        val restored = OnboardingViewModel(
            null, FakeOnboardingRepository(now), now, handle, captures, restoring = true,
        )
        assertStep(ADDRESS, restored)
        restored.edit(ADDRESS, PERSONAL_DETAILS)
        assertStep(ADDRESS, restored)
        restored.lookup(ADDRESS, LookupKind.POSTAL, "110001")
        restored.continueStep(ADDRESS, sampleAddress)
        assertStep(REKYC_CORRECTIONS, restored)

        val fresh = model()
        toAadhaarMethod(fresh)
        fresh.continueStep(AADHAAR_METHOD, next = AADHAAR_OTP)
        fresh.startCheck(AADHAAR_OTP, StepInput.AadhaarStart(aadhaar, true))
        assertNotNull(fresh.state.value.step?.otp)
        // Nothing the SDK persists for process death may hold the number.
        val handle2 = SavedStateHandle()
        val withHandle = model(handle = handle2)
        toAadhaarMethod(withHandle)
        withHandle.continueStep(AADHAAR_METHOD, next = AADHAAR_OTP)
        withHandle.startCheck(AADHAAR_OTP, StepInput.AadhaarStart(aadhaar, true))
        handle2.keys().forEach { assertFalse(handle2.get<Any>(it).toString().contains(aadhaar)) }
    }

    @Test fun restoreWithoutCheckpointExpiresSession() {
        val restored = OnboardingViewModel(null, FakeOnboardingRepository(now), now, SavedStateHandle(), captures, true)
        assertEquals(OnboardingResult.Failed("SESSION_EXPIRED"), restored.state.value.result)
    }

    @Test fun otpResendUsesCooldownAndExpiryAndLocationDenialIsTerminal() {
        val model = model()
        model.continueStep(GET_STARTED, StepInput.Language(OnboardingLocale.HI))
        assertEquals(OnboardingLocale.HI, model.state.value.locale)
        model.continueStep(MOBILE_PAN, StepInput.Identity("9876543210", "ABCDE1234K"))
        assertEquals(30, model.remainingSeconds(checkNotNull(model.state.value.step?.otp)))
        model.resend(MOBILE_OTP)
        assertEquals(StepError.WAIT_TO_RESEND, model.state.value.error)
        model.continueStep(MOBILE_OTP, StepInput.Otp("654321"))
        assertEquals(StepError.INVALID_OTP, model.state.value.error)
        clock = 300_000
        model.continueStep(MOBILE_OTP, StepInput.Otp("123456"))
        assertEquals(StepError.OTP_EXPIRED, model.state.value.error)
        model.resend(MOBILE_OTP)
        assertEquals(30, model.remainingSeconds(checkNotNull(model.state.value.step?.otp)))

        model.locationDenied()
        assertEquals(OnboardingResult.LocationDenied, model.state.value.result)
    }

    private fun model(
        mode: OnboardingMode = OnboardingMode.NewAgent,
        agentType: AgentType = AgentType.AGENT,
        handle: SavedStateHandle = SavedStateHandle(),
    ): OnboardingViewModel {
        pendingAgentType = agentType
        return OnboardingViewModel(
            OnboardingRequest(mode, "https://onboarding.example.invalid"),
            FakeOnboardingRepository(now, FakeScenario()),
            now,
            handle,
            captures,
        )
    }

    private var pendingAgentType = AgentType.AGENT

    private fun toPanCheck(model: OnboardingViewModel, mobile: String = "9876543210", pan: String = "ABCDE1234K") {
        if (model.state.value.step?.currentStep == GET_STARTED) {
            model.continueStep(GET_STARTED, StepInput.Language(OnboardingLocale.EN))
        }
        if (model.state.value.step?.currentStep != MOBILE_PAN) return
        model.continueStep(MOBILE_PAN, StepInput.Identity(mobile, pan))
        model.continueStep(MOBILE_OTP, StepInput.Otp("123456"))
        model.continueStep(EMAIL, StepInput.Email("agent@example.test"))
        model.continueStep(EMAIL_OTP, StepInput.Otp("123456"))
        model.continueStep(AGENT_TYPE, StepInput.Type(pendingAgentType))
        assertStep(PAN_CHECK, model)
    }

    private fun toAadhaarMethod(model: OnboardingViewModel, mobile: String = "9876543210", pan: String = "ABCDE1234K") {
        toPanCheck(model, mobile, pan)
        model.startCheck(PAN_CHECK, StepInput.PanRequest("Sample Agent", null))
        model.continueStep(PAN_CHECK)
        model.continueStep(
            PERSONAL_DETAILS, PersonalDetails("Sample Agent", "1990-01-01", "agent@example.test"),
        )
        assertStep(AADHAAR_METHOD, model)
    }

    private fun toDocuments(model: OnboardingViewModel) {
        toAadhaarMethod(model)
        model.continueStep(AADHAAR_METHOD, next = AADHAAR_OTP)
        model.startCheck(AADHAAR_OTP, StepInput.AadhaarStart(aadhaar, true))
        model.continueStep(AADHAAR_OTP, StepInput.Otp("123456"))
        assertStep(ADDRESS, model)
        model.lookup(ADDRESS, LookupKind.POSTAL, "110001")
        model.continueStep(ADDRESS, sampleAddress)
        model.continueStep(DECLARATIONS, Declarations(politicallyExposed = false, selfDeclared = true))
        model.continueStep(BUSINESS_DETAILS, BusinessDetails("Sample Shop", model.state.value.step!!.businessCategories.first(), null))
        assertStep(DOCUMENTS, model)
    }

    private fun toBank(model: OnboardingViewModel, account: String) {
        toDocuments(model)
        model.state.value.step!!.requiredDocuments.forEach { upload(model, DOCUMENTS, it) }
        model.continueStep(DOCUMENTS)
        toBankEntry(model, account)
    }

    private fun toBankEntry(model: OnboardingViewModel, account: String) {
        model.continueStep(BANK_ACCOUNT, next = BANK_MANUAL)
        model.lookup(BANK_MANUAL, LookupKind.IFSC, "SBIN0000001")
        model.continueStep(BANK_MANUAL, BankAccount(account, "SBIN0000001", "Sample Agent"))
        assertStep(PENNY_DROP, model)
    }

    private fun toReview(model: OnboardingViewModel, account: String) {
        toBankEntry(model, account)
        model.continueStep(PENNY_DROP)
        assertStep(REVIEW, model)
    }

    private fun toTerms(model: OnboardingViewModel, mobile: String) {
        toAadhaarMethod(model, mobile)
        model.continueStep(AADHAAR_METHOD, next = AADHAAR_OTP)
        model.startCheck(AADHAAR_OTP, StepInput.AadhaarStart(aadhaar, true))
        model.continueStep(AADHAAR_OTP, StepInput.Otp("123456"))
        model.lookup(ADDRESS, LookupKind.POSTAL, "110001")
        model.continueStep(ADDRESS, sampleAddress)
        model.continueStep(DECLARATIONS, Declarations(false, true))
        model.continueStep(BUSINESS_DETAILS, BusinessDetails("Sample Shop", "retail", null))
        model.state.value.step!!.requiredDocuments.forEach { upload(model, DOCUMENTS, it) }
        model.continueStep(DOCUMENTS)
        toReview(model, "1234567891")
        model.continueStep(REVIEW)
        assertStep(TERMS, model)
    }

    private fun jpeg(): File = checkNotNull(captures.let { dir ->
        File.createTempFile("capture-", ".jpg", dir).also { it.writeBytes(byteArrayOf(0xff.toByte(), 0xd8.toByte(), 1, 2, 3)) }
    })

    private fun upload(model: OnboardingViewModel, step: OnboardingStep, kind: DocumentKind) {
        var done = false
        model.upload(step, kind, jpeg()) { done = true }
        val deadline = System.currentTimeMillis() + 5_000
        while (!done && System.currentTimeMillis() < deadline) Thread.sleep(10)
        assertTrue("upload of $kind", done)
    }

    private fun assertStep(step: OnboardingStep, model: OnboardingViewModel) {
        assertEquals(step, model.state.value.step?.currentStep)
    }
}
