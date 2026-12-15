package dev.rd.onboarding.bff

import androidx.lifecycle.SavedStateHandle
import dev.rd.onboarding.OnboardingLocale
import dev.rd.onboarding.config.ConfigRepository
import dev.rd.onboarding.flow.CorrectionSection
import dev.rd.onboarding.flow.DocumentKind
import dev.rd.onboarding.flow.OnboardingStep.*
import dev.rd.onboarding.flow.OnboardingViewModel
import dev.rd.onboarding.flow.StepError
import dev.rd.onboarding.flow.StepInput
import java.io.File
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import okhttp3.mockwebserver.MockWebServer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Before
import org.junit.Test

/** The view model drives the BFF repository: a captured file is deleted only after a confirmed upload. */
@OptIn(ExperimentalCoroutinesApi::class)
class BffViewModelTest {
    private val server = MockWebServer()
    private lateinit var captures: File
    private val jpeg = byteArrayOf(0xff.toByte(), 0xd8.toByte(), 0xff.toByte(), 0xe0.toByte(), 1, 2, 3, 4)

    @Before fun setUp() {
        Dispatchers.setMain(UnconfinedTestDispatcher())
        server.start()
        captures = File.createTempFile("rd-bff-captures", "").also { it.delete(); it.mkdirs() }
    }

    @After fun tearDown() {
        Dispatchers.resetMain()
        server.shutdown()
        captures.deleteRecursively()
    }

    private fun awaitIdle(model: OnboardingViewModel) {
        val end = System.currentTimeMillis() + 5_000
        while (model.state.value.busy || (model.state.value.step == null && model.state.value.result == null)) {
            if (System.currentTimeMillis() > end) fail("The view model stayed busy")
            Thread.sleep(10)
        }
    }

    private fun atOtp(): OnboardingViewModel {
        val clock = { 0L }
        val model = OnboardingViewModel(
            newAgentRequest(),
            BffOnboardingRepository(clock) { BffClient(server.url("/").toString(), clock, allowInsecureForTests = true) },
            clock, SavedStateHandle(), captures,
        )
        awaitIdle(model)
        model.continueStep(GET_STARTED, StepInput.Language(OnboardingLocale.EN)); awaitIdle(model)
        server.enqueueChallenge()
        model.continueStep(MOBILE_PAN, StepInput.Identity("9876543210", "ABCDE1234F")); awaitIdle(model)
        assertEquals(MOBILE_OTP, model.state.value.step!!.currentStep)
        return model
    }

    private fun atDocuments(): OnboardingViewModel {
        val model = atOtp()
        server.enqueueToken(
            sampleApp(3, ServerStep.DOCUMENTS) {
                copy(
                    emailVerified = true,
                    requiredDocumentTypes = listOf(DocumentKind.SHOP_PHOTO),
                    allowedDocumentTypes = listOf(DocumentKind.SHOP_PHOTO),
                )
            },
        )
        model.continueStep(MOBILE_OTP, StepInput.Otp("123456")); awaitIdle(model)
        assertEquals(DOCUMENTS, model.state.value.step!!.currentStep)
        return model
    }

    @Test fun otpResponseRoutesTheViewModel() {
        val routes = listOf(
            VerifiedApplicantDto.New(TOKEN, 900) to AGENT_TYPE,
            VerifiedApplicantDto.Draft(TOKEN, 900, sampleApp(step = ServerStep.ADDRESS)) to ADDRESS,
            VerifiedApplicantDto.Submitted(APP_ID, "2026-12-03T08:00:00Z") to UNDER_REVIEW,
            VerifiedApplicantDto.Rejected(
                TOKEN, 900, sampleApp(step = ServerStep.CORRECTIONS) { copy(sourceReviewId = "review-0001") },
            ) to REKYC_REQUIREMENTS,
            VerifiedApplicantDto.Registered to ALREADY_REGISTERED,
        )
        routes.forEach { (response, step) ->
            val model = atOtp()
            server.enqueueVerified(response)
            model.continueStep(MOBILE_OTP, StepInput.Otp("123456"))
            awaitIdle(model)
            assertEquals(step, model.state.value.step!!.currentStep)
        }
    }

    private fun capture(model: OnboardingViewModel) = model.captureFile()!!.also { it.writeBytes(jpeg) }

    @Test fun confirmedUploadDeletesTheLocalFile() {
        val model = atDocuments()
        val file = capture(model)
        server.enqueueApp(
            sampleApp(4, ServerStep.DOCUMENTS) {
                copy(documents = listOf(DocumentDto(DOC_ID, null, "image/jpeg", 8, "2023-11-14T22:13:20.000Z", DocumentKind.SHOP_PHOTO, "0".repeat(64))))
            },
        )
        var confirmed = false
        model.upload(DOCUMENTS, DocumentKind.SHOP_PHOTO, file) { confirmed = true }
        awaitIdle(model)
        assertTrue(confirmed)
        assertFalse("the photo must not stay on the device", file.exists())
    }

    @Test fun failedUploadKeepsTheFileForARetryAndReportsTheError() {
        val model = atDocuments()
        val file = capture(model)
        server.enqueueProblem(503, "SERVICE_UNAVAILABLE")
        var confirmed = false
        model.upload(DOCUMENTS, DocumentKind.SHOP_PHOTO, file) { confirmed = true }
        awaitIdle(model)
        assertFalse(confirmed)
        assertTrue(file.exists())
        assertEquals(StepError.REQUEST_FAILED, model.state.value.error)
    }

    private fun seedConfigRepo(): ConfigRepository {
        val seedFile = listOf(
            "src/main/assets/${ConfigRepository.SEED_ASSET_NAME}",
            "onboarding/src/main/assets/${ConfigRepository.SEED_ASSET_NAME}",
        ).map(::File).first { it.isFile }
        return ConfigRepository.bundledOnly(loadSeedJson = { seedFile.readText(Charsets.UTF_8) })
    }

    private fun runSignInWithDeepLink(
        deepLink: String?,
        application: ApplicationDto,
    ): OnboardingViewModel {
        val clock = { 0L }
        val cfgRepo = seedConfigRepo()
        val req = newAgentRequest().copy(deepLink = deepLink)
        // 1. start -> refreshPublished
        server.enqueue(okhttp3.mockwebserver.MockResponse().setResponseCode(200).setBody(
            listOf("src/main/assets/${ConfigRepository.SEED_ASSET_NAME}", "onboarding/src/main/assets/${ConfigRepository.SEED_ASSET_NAME}")
                .map(::File).first { it.isFile }.readText(Charsets.UTF_8),
        ))
        // 2. MOBILE_PAN -> sessions
        server.enqueueJson(MobileChallengeDto.serializer(), MobileChallengeDto("s-1", "c-1", 300, 30, 4))
        // 3. MOBILE_OTP -> verify (returns Draft)
        server.enqueueJson(VerifiedApplicantDto.serializer(), VerifiedApplicantDto.Draft("tok-1", 900, application))
        // 4. fetchAndPinForApplication
        server.enqueue(okhttp3.mockwebserver.MockResponse().setResponseCode(200).setBody(
            listOf("src/main/assets/${ConfigRepository.SEED_ASSET_NAME}", "onboarding/src/main/assets/${ConfigRepository.SEED_ASSET_NAME}")
                .map(::File).first { it.isFile }.readText(Charsets.UTF_8),
        ))
        val model = OnboardingViewModel(
            req,
            BffOnboardingRepository(clock, configRepository = cfgRepo) {
                BffClient(server.url("/").toString(), clock, allowInsecureForTests = true)
            },
            clock, SavedStateHandle(), captures, configRepository = cfgRepo,
        )
        awaitIdle(model)
        model.continueStep(GET_STARTED, StepInput.Language(OnboardingLocale.EN)); awaitIdle(model)
        model.continueStep(MOBILE_PAN, StepInput.Identity("9876543210", "ABCDE1234F")); awaitIdle(model)
        model.continueStep(MOBILE_OTP, StepInput.Otp("123456")); awaitIdle(model)
        return model
    }

    @Test fun deepLinkOpensAllowedEditableStepAfterSignIn() {
        val app = sampleApp(4, ServerStep.BANK) {
            copy(
                allowedNextSteps = listOf(ServerStep.BANK),
                editableSections = listOf(CorrectionSection.PERSONAL, CorrectionSection.ADDRESS),
            )
        }
        val model = runSignInWithDeepLink("personal", app)
        assertEquals(PERSONAL_DETAILS, model.state.value.step?.currentStep)
    }

    @Test fun deepLinkIgnoredWhenNotAllowedByBff() {
        val app = sampleApp(2, ServerStep.PAN) {
            copy(
                allowedNextSteps = listOf(ServerStep.PAN),
                editableSections = emptyList(),
            )
        }
        val model = runSignInWithDeepLink("bank", app)
        assertEquals(PAN_CHECK, model.state.value.step?.currentStep)
    }
}
