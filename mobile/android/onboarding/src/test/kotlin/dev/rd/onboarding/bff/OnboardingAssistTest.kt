package dev.rd.onboarding.bff

import androidx.lifecycle.SavedStateHandle
import dev.rd.onboarding.OnboardingAssist
import dev.rd.onboarding.OnboardingAssistPrefill
import dev.rd.onboarding.OnboardingAssistSession
import dev.rd.onboarding.OnboardingLocale
import dev.rd.onboarding.OnboardingLogger
import dev.rd.onboarding.OnboardingMode
import dev.rd.onboarding.OnboardingRequest
import dev.rd.onboarding.OnboardingResult
import dev.rd.onboarding.flow.DraftField
import dev.rd.onboarding.flow.OnboardingStep
import dev.rd.onboarding.flow.OnboardingViewModel
import dev.rd.onboarding.flow.StepInput
import dev.rd.onboarding.flow.StepUpdate
import java.nio.file.Files
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import kotlinx.coroutines.Dispatchers
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class OnboardingAssistTest {
    private val server = MockWebServer()
    private val dispatcher = StandardTestDispatcher()
    private var now = 1_000L
    private val logged = mutableListOf<String>()

    @Before
    fun setUp() {
        server.start()
        Dispatchers.setMain(dispatcher)
        logged.clear()
    }

    @After
    fun tearDown() {
        Dispatchers.resetMain()
        server.shutdown()
    }

    private fun testClient(req: OnboardingRequest): BffClient = BffClient(
        baseUrl = server.url("/").toString(),
        nowMillis = { now },
        allowInsecureForTests = true,
        logger = OnboardingLogger { logged += it.format() },
    )

    private fun enqueueChallenge(sessionId: String = "00000000-0000-4000-8000-000000000001") {
        server.enqueue(
            MockResponse()
                .setResponseCode(200)
                .setHeader("Content-Type", "application/json")
                .setBody(
                    """{"sessionId":"$sessionId","challengeId":"00000000-0000-4000-8000-000000000002","expiresIn":300,"resendIn":30,"sendsLeft":3}""",
                ),
        )
    }

    private fun enqueueProblem(status: Int, code: String, detail: String) {
        server.enqueue(
            MockResponse()
                .setResponseCode(status)
                .setHeader("Content-Type", "application/json")
                .setBody("""{"status":$status,"code":"$code","detail":"$detail","requestId":"req-1"}"""),
        )
    }

    private fun assistRequest(
        ticket: String = "super-secret-ticket-xyz",
        mobile: String = "9876543210",
        prefill: OnboardingAssistPrefill = OnboardingAssistPrefill(
            customerName = "Lead Customer",
            shopName = "Lead Shop",
            shopAddress = "Lead Street 1",
            pincode = "110001",
            city = "New Delhi",
            district = "Central Delhi",
            state = "Delhi",
            email = "lead@example.com",
        ),
    ) = OnboardingRequest(
        mode = OnboardingMode.NewAgent,
        baseUrl = "https://onboarding.example.invalid",
        locale = OnboardingLocale.EN,
        assist = OnboardingAssist(ticket = ticket, mobile = mobile, prefill = prefill),
    )

    @Test
    fun ticketNeverAppearsInToStringOrLogs() = runTest {
        val secretTicket = "tk_SECRET_ONE_TIME_987654"
        val req = assistRequest(ticket = secretTicket)
        assertFalse(req.toString().contains(secretTicket))
        assertFalse(req.assist.toString().contains(secretTicket))
        assertFalse(req.assist!!.prefill.toString().contains("Lead Customer"))
        assertFalse(req.assist!!.toString().contains("9876543210"))

        val repo = BffOnboardingRepository(nowMillis = { now }, clientFactory = ::testClient)
        repo.start(req)
        repo.saveStep(OnboardingStep.GET_STARTED, StepInput.Language(OnboardingLocale.EN), OnboardingStep.MOBILE_PAN)
        enqueueChallenge()
        repo.saveStep(OnboardingStep.MOBILE_PAN, StepInput.Identity("9876543210", "ABCDE1234F"), OnboardingStep.MOBILE_OTP)

        val recorded = server.takeRequest()
        val bodyJson = Json.parseToJsonElement(recorded.body.readUtf8()).jsonObject
        assertEquals(secretTicket, bodyJson["assistTicket"]?.toString()?.trim('"'))
        assertTrue(logged.isNotEmpty())
        assertTrue(logged.none { it.contains(secretTicket) })
        assertTrue(logged.none { it.contains("9876543210") })
        repo.close()
    }

    @Test
    fun requestWithoutAssistOmitsAssistTicket() = runTest {
        val req = OnboardingRequest(
            mode = OnboardingMode.NewAgent,
            baseUrl = "https://onboarding.example.invalid",
            locale = OnboardingLocale.EN,
        )
        assertNull(req.assist)
        val repo = BffOnboardingRepository(nowMillis = { now }, clientFactory = ::testClient)
        repo.start(req)
        repo.saveStep(OnboardingStep.GET_STARTED, StepInput.Language(OnboardingLocale.EN), OnboardingStep.MOBILE_PAN)
        enqueueChallenge()
        repo.saveStep(OnboardingStep.MOBILE_PAN, StepInput.Identity("9876543210", "ABCDE1234F"), OnboardingStep.MOBILE_OTP)

        val recorded = server.takeRequest()
        val bodyJson = Json.parseToJsonElement(recorded.body.readUtf8()).jsonObject
        assertFalse(bodyJson.containsKey("assistTicket"))
        repo.close()
    }

    @Test
    fun secondStartAfterUsedTicketClosesInsteadOfGoingOnAlone() = runTest {
        val secretTicket = "tk_ONLY_ONCE_111"
        val req = assistRequest(ticket = secretTicket)
        val repo = BffOnboardingRepository(nowMillis = { now }, clientFactory = ::testClient)
        repo.start(req)
        repo.saveStep(OnboardingStep.GET_STARTED, StepInput.Language(OnboardingLocale.EN), OnboardingStep.MOBILE_PAN)

        enqueueChallenge("00000000-0000-4000-8000-000000000010")
        repo.saveStep(OnboardingStep.MOBILE_PAN, StepInput.Identity("9876543210", "ABCDE1234F"), OnboardingStep.MOBILE_OTP)
        val firstBody = Json.parseToJsonElement(server.takeRequest().body.readUtf8()).jsonObject
        assertEquals(secretTicket, firstBody["assistTicket"]?.toString()?.trim('"'))

        // Going back and starting again needs a new ticket: no request, and never an unassisted session.
        repo.goBack(OnboardingStep.MOBILE_OTP)
        val update = repo.saveStep(
            OnboardingStep.MOBILE_PAN,
            StepInput.Identity("9876543210", "ABCDE1234F"),
            OnboardingStep.MOBILE_OTP,
        )
        assertEquals(StepUpdate.Finished(OnboardingResult.Failed("ASSIST_TICKET_INVALID")), update)
        assertEquals(1, server.requestCount)
        repo.close()
    }

    @Test
    fun ticketIsSentAgainAfterFailedStartCall() = runTest {
        val secretTicket = "tk_RETRY_222"
        val repo = BffOnboardingRepository(nowMillis = { now }, clientFactory = ::testClient)
        repo.start(assistRequest(ticket = secretTicket))
        repo.saveStep(OnboardingStep.GET_STARTED, StepInput.Language(OnboardingLocale.EN), OnboardingStep.MOBILE_PAN)
        val identity = StepInput.Identity("9876543210", "ABCDE1234F")

        enqueueProblem(503, "NOT_READY", "Try again")
        val failed = repo.saveStep(OnboardingStep.MOBILE_PAN, identity, OnboardingStep.MOBILE_OTP)
        assertFalse(failed is StepUpdate.Finished)
        enqueueChallenge()
        repo.saveStep(OnboardingStep.MOBILE_PAN, identity, OnboardingStep.MOBILE_OTP)

        repeat(2) {
            val body = Json.parseToJsonElement(server.takeRequest().body.readUtf8()).jsonObject
            assertEquals(secretTicket, body["assistTicket"]?.toString()?.trim('"'))
        }
        repo.close()
    }

    @Test
    fun refusedTicketAndRmnMismatchCloseWithoutFallback() = runTest {
        listOf(
            Triple(403, "ASSIST_TICKET_INVALID", "Ticket expired"),
            Triple(422, "ASSIST_TICKET_RMN_MISMATCH", "Mobile mismatch"),
        ).forEach { (status, code, detail) ->
            val req = assistRequest(ticket = "tk_bad_$code")
            val repo = BffOnboardingRepository(nowMillis = { now }, clientFactory = ::testClient)
            repo.start(req)
            repo.saveStep(OnboardingStep.GET_STARTED, StepInput.Language(OnboardingLocale.EN), OnboardingStep.MOBILE_PAN)
            enqueueProblem(status, code, detail)
            val update = repo.saveStep(
                OnboardingStep.MOBILE_PAN,
                StepInput.Identity("9876543210", "ABCDE1234F"),
                OnboardingStep.MOBILE_OTP,
            )
            assertTrue("Expected Finished for $code, got $update", update is StepUpdate.Finished)
            val result = (update as StepUpdate.Finished).result
            assertEquals(OnboardingResult.Failed(code), result)
            assertFalse(result.toString().contains("tk_bad_"))
        }
    }

    @Test
    fun submittedAndApplicantRequiredCloseAssistedSessionWithoutOtpFallback() = runTest {
        var expectedRequests = 0
        listOf(
            Triple(403, "ASSIST_APPLICATION_SUBMITTED", "Already submitted"),
            Triple(401, "APPLICANT_REQUIRED", "Session ended"),
        ).forEach { (status, code, detail) ->
            val req = assistRequest(ticket = "tk_term_$code")
            val repo = BffOnboardingRepository(nowMillis = { now }, clientFactory = ::testClient)
            repo.start(req)
            repo.saveStep(OnboardingStep.GET_STARTED, StepInput.Language(OnboardingLocale.EN), OnboardingStep.MOBILE_PAN)
            enqueueProblem(status, code, detail)
            val update = repo.saveStep(
                OnboardingStep.MOBILE_PAN,
                StepInput.Identity("9876543210", "ABCDE1234F"),
                OnboardingStep.MOBILE_OTP,
            )
            assertEquals(StepUpdate.Finished(OnboardingResult.Failed(code)), update)
            // Must not have made a second fallback call to /sessions.
            assertEquals(++expectedRequests, server.requestCount)
        }
    }

    @Test
    fun prefillDoesNotOverwriteMerchantDraftValues() = runTest {
        val req = assistRequest(
            prefill = OnboardingAssistPrefill(
                customerName = "Lead Name",
                shopName = "Lead Shop",
                shopAddress = "Lead Address",
                pincode = "110001",
                city = "Lead City",
                district = "Lead District",
                state = "Lead State",
                email = "lead@example.com",
            ),
        )
        val repo = BffOnboardingRepository(nowMillis = { now }, clientFactory = ::testClient)
        repo.start(req)
        repo.saveStep(OnboardingStep.GET_STARTED, StepInput.Language(OnboardingLocale.EN), OnboardingStep.MOBILE_PAN)
        enqueueChallenge("00000000-0000-4000-8000-000000000020")
        repo.saveStep(OnboardingStep.MOBILE_PAN, StepInput.Identity("9876543210", "ABCDE1234F"), OnboardingStep.MOBILE_OTP)
        server.takeRequest()

        server.enqueue(
            MockResponse()
                .setResponseCode(200)
                .setHeader("Content-Type", "application/json")
                .setBody(
                    """
                    {
                      "state": "draft",
                      "accessToken": "oa_mem_only_token",
                      "expiresIn": 900,
                      "application": {
                        "applicationId": "00000000-0000-4000-8000-000000000099",
                        "agentType": "agent",
                        "locale": "en",
                        "version": 1,
                        "status": "draft",
                        "mobileMasked": "XXXXXX3210",
                        "emailVerified": false,
                        "currentStep": "personal",
                        "readyToSubmit": false,
                        "sections": {
                          "personal": { "name": "Merchant Saved Name", "dob": "1990-01-01", "email": "" },
                          "address": { "line1": "Merchant Street", "pincode": "", "state": "", "district": "", "tehsil": "", "city": "" },
                          "business": { "name": "", "category": "retail" }
                        }
                      }
                    }
                    """.trimIndent(),
                ),
        )
        val verifyUpdate = repo.saveStep(OnboardingStep.MOBILE_OTP, StepInput.Otp("123456"), OnboardingStep.AGENT_TYPE)
        assertTrue(verifyUpdate is StepUpdate.Active)
        val details = (verifyUpdate as StepUpdate.Active).state.details
        // Merchant's saved values win. An address is taken whole or not at all, never mixed with the shop's.
        assertEquals("Merchant Saved Name", details.personal.name)
        assertEquals("lead@example.com", details.personal.email)
        assertEquals("Merchant Street", details.address.line1)
        assertEquals("", details.address.pincode)
        assertEquals("", details.address.city.orEmpty())
        assertEquals("", details.address.district)
        assertEquals("", details.address.state)
        assertEquals("Lead Shop", details.business.name)
        repo.close()
    }

    @Test
    fun savedStateNeverStoresTicketOrDraftsAndWipesFilesOnCloseAndProcessDeath() = runTest {
        val captureDir = Files.createTempDirectory("assist-capture-test").toFile()
        val tempPhoto = captureDir.resolve("capture-1.jpg").apply { writeBytes(byteArrayOf(1, 2, 3)) }
        val savedState = SavedStateHandle()
        val secretTicket = "tk_NEVER_IN_SAVED_STATE"
        val req = assistRequest(ticket = secretTicket)
        val repo = BffOnboardingRepository(nowMillis = { now }, clientFactory = ::testClient)
        val vm = OnboardingViewModel(
            request = req,
            repository = repo,
            nowMillis = { now },
            savedState = savedState,
            captureDirectory = captureDir,
        )
        advanceUntilIdle()
        assertTrue(vm.state.value.isAssisted)
        assertEquals("9876543210", vm.mobile)

        // Saving draft in assisted mode must not write merchant data to SavedStateHandle.
        vm.saveDraft(OnboardingStep.GET_STARTED, DraftField.NAME, "Secret Merchant Name")
        val allSavedValues = savedState.keys().map { savedState.get<Any?>(it)?.toString().orEmpty() }
        assertTrue(allSavedValues.none { it.contains(secretTicket) })
        assertTrue(allSavedValues.none { it.contains("Secret Merchant Name") })
        assertTrue(allSavedValues.none { it.contains("9876543210") })
        assertTrue(savedState.keys().none { it.startsWith("form.") })

        // Terminating for host sign-out wipes camera files and finishes immediately.
        vm.terminateForHostSessionEnd()
        assertEquals(OnboardingResult.Failed("SESSION_EXPIRED"), vm.state.value.result)
        assertFalse(tempPhoto.exists())
        assertEquals("", vm.mobile)

        // Recreating after process death with assisted marker closes with SESSION_EXPIRED.
        val restoredState = SavedStateHandle(mapOf("onboarding.assisted" to true, "form.PERSONAL_DETAILS.NAME" to "Stale"))
        val restoredVm = OnboardingViewModel(
            request = null,
            repository = BffOnboardingRepository(nowMillis = { now }, clientFactory = ::testClient),
            nowMillis = { now },
            savedState = restoredState,
            captureDirectory = captureDir,
            restoring = true,
        )
        assertEquals(OnboardingResult.Failed("SESSION_EXPIRED"), restoredVm.state.value.result)
        assertTrue(restoredState.keys().none { it.startsWith("form.") })
        captureDir.deleteRecursively()
    }

    @Test
    fun assistSessionGenerationIncrementsOnTerminate() {
        val before = OnboardingAssistSession.currentGeneration()
        OnboardingAssistSession.terminateAll()
        assertTrue(OnboardingAssistSession.currentGeneration() > before)
    }

    @Test
    fun correctionModeIgnoresLeadPrefillSoMerchantSavedValuesStand() = runTest {
        val req = assistRequest(
            ticket = "tk-corr-1",
            prefill = OnboardingAssistPrefill(
                customerName = "Lead Customer",
                shopName = "Lead Shop",
                shopAddress = "Lead Street 1",
                pincode = "110001",
                city = "Lead City",
                district = "Lead District",
                state = "Lead State",
                email = "lead@example.com",
            ),
        )
        val repo = BffOnboardingRepository(nowMillis = { now }, clientFactory = ::testClient)
        repo.start(req)
        repo.saveStep(OnboardingStep.GET_STARTED, StepInput.Language(OnboardingLocale.EN), OnboardingStep.MOBILE_PAN)
        enqueueChallenge("00000000-0000-4000-8000-000000000030")
        repo.saveStep(OnboardingStep.MOBILE_PAN, StepInput.Identity("9876543210", "ABCDE1234F"), OnboardingStep.MOBILE_OTP)
        server.takeRequest()

        server.enqueue(
            MockResponse()
                .setResponseCode(200)
                .setHeader("Content-Type", "application/json")
                .setBody(
                    """
                    {
                      "state": "rejected",
                      "accessToken": "oa_corr_token",
                      "expiresIn": 900,
                      "application": {
                        "applicationId": "00000000-0000-4000-8000-000000000100",
                        "sourceReviewId": "00000000-0000-4000-8000-000000000200",
                        "agentType": "agent",
                        "locale": "en",
                        "version": 2,
                        "status": "draft",
                        "mobileMasked": "XXXXXX3210",
                        "emailVerified": true,
                        "currentStep": "corrections",
                        "readyToSubmit": false,
                        "corrections": [
                          {
                            "kind": "section",
                            "key": "address",
                            "field": "pincode",
                            "reasonCode": "ADDRESS_MISMATCH",
                            "reasonLabel": "Address mismatch",
                            "remark": "Fix pincode"
                          }
                        ],
                        "sections": {
                          "personal": { "name": "", "dob": "1990-01-01", "email": "" },
                          "address": { "line1": "Saved Street", "pincode": "110002", "state": "Delhi", "district": "South", "tehsil": "Hauz Khas", "city": "" },
                          "business": { "name": "", "category": "retail" }
                        }
                      }
                    }
                    """.trimIndent(),
                ),
        )
        val verifyUpdate = repo.saveStep(OnboardingStep.MOBILE_OTP, StepInput.Otp("123456"), OnboardingStep.AGENT_TYPE)
        assertTrue(verifyUpdate is StepUpdate.Active)
        val active = (verifyUpdate as StepUpdate.Active).state
        // Lands on the correction flow, never the main onboarding wizard.
        assertEquals(OnboardingStep.REKYC_REQUIREMENTS, active.currentStep)
        // Advancing into REKYC_CORRECTIONS exposes ONLY the rejected item as editable.
        val corrUpdate = repo.saveStep(OnboardingStep.REKYC_REQUIREMENTS, StepInput.None, OnboardingStep.REKYC_CORRECTIONS)
        assertTrue(corrUpdate is StepUpdate.Active)
        assertEquals(setOf(OnboardingStep.ADDRESS), (corrUpdate as StepUpdate.Active).state.editableSteps)
        // No prefill from the lead in a correction: blank saved fields stay blank.
        assertEquals("", active.details.personal.name)
        assertEquals("", active.details.personal.email)
        assertEquals("Saved Street", active.details.address.line1)
        assertEquals("", active.details.address.city.orEmpty())
        assertEquals("", active.details.business.name)
        repo.close()
    }

    @Test
    fun activeAgentStepUnavailableClosesAssistedSessionWithoutFallback() = runTest {
        val req = assistRequest(ticket = "tk-active-agent")
        val repo = BffOnboardingRepository(nowMillis = { now }, clientFactory = ::testClient)
        repo.start(req)
        repo.saveStep(OnboardingStep.GET_STARTED, StepInput.Language(OnboardingLocale.EN), OnboardingStep.MOBILE_PAN)
        enqueueChallenge("00000000-0000-4000-8000-000000000031")
        repo.saveStep(OnboardingStep.MOBILE_PAN, StepInput.Identity("9876543210", "ABCDE1234F"), OnboardingStep.MOBILE_OTP)
        server.takeRequest()

        enqueueProblem(409, "ONBOARDING_STEP_UNAVAILABLE", "Correction not available for active agent")
        val update = repo.saveStep(OnboardingStep.MOBILE_OTP, StepInput.Otp("123456"), OnboardingStep.AGENT_TYPE)
        assertEquals(StepUpdate.Finished(OnboardingResult.Failed("ONBOARDING_STEP_UNAVAILABLE")), update)
        repo.close()
    }
}
