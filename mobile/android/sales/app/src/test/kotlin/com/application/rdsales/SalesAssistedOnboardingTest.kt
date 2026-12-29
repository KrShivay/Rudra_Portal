package com.application.rdsales

import com.application.rdsales.api.generated.FieldLeadsCreateRequest
import com.application.rdsales.api.generated.FieldLeadsCreateResponse
import com.application.rdsales.api.generated.FieldLeadsDetailResponse
import com.application.rdsales.api.generated.FieldLeadsDetailResponseCustomerType
import com.application.rdsales.api.generated.FieldLeadsDetailResponseEventsItem
import com.application.rdsales.api.generated.FieldLeadsDetailResponseOutcome
import com.application.rdsales.api.generated.FieldLeadsDetailResponseStatus
import com.application.rdsales.api.generated.FieldLeadsEditRequest
import com.application.rdsales.api.generated.FieldLeadsEditResponse
import com.application.rdsales.api.generated.FieldLeadsListResponse
import com.application.rdsales.api.generated.FieldLeadsMarkNotInterestedRequest
import com.application.rdsales.api.generated.FieldLeadsMarkNotInterestedResponse
import com.application.rdsales.api.generated.FieldLeadsOptionsResponse
import com.application.rdsales.api.generated.FieldLeadsRemapOneRequest
import com.application.rdsales.api.generated.FieldLeadsRemapOneResponse
import com.application.rdsales.api.generated.FieldLeadsReopenRequest
import com.application.rdsales.api.generated.FieldLeadsReopenResponse
import com.application.rdsales.api.generated.FieldLeadsSearchRequest
import com.application.rdsales.api.generated.FieldLeadsSearchResponse
import com.application.rdsales.api.generated.FieldOnboardingAssistTicketResponse
import com.application.rdsales.api.generated.FieldOnboardingAssistTicketResponseMode
import com.application.rdsales.api.generated.FieldOnboardingAssistTicketResponsePrefill
import com.application.rdsales.api.generated.FieldTeamListResponse
import dev.rd.kit.core.http.GeoFix
import dev.rd.kit.location.PincodeResult
import dev.rd.onboarding.OnboardingMode
import dev.rd.onboarding.OnboardingResult
import dev.rd.session.SessionAuthException
import java.io.IOException
import java.nio.file.Files
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class SalesAssistedOnboardingTest {
    private val dispatcher = StandardTestDispatcher()
    private val dir = Files.createTempDirectory("sales-assist-test").toFile()
    private val secureStore = testSecureStore(dir)
    private val mediaStore = SalesEncryptedMediaStore(secureStore)

    @Before
    fun setUp() {
        Dispatchers.setMain(dispatcher)
    }

    @After
    fun tearDown() {
        Dispatchers.resetMain()
        dir.deleteRecursively()
    }

    private fun detail(
        status: FieldLeadsDetailResponseStatus = FieldLeadsDetailResponseStatus.NEW,
        ownerEmployeeId: String = "emp-1",
        events: List<FieldLeadsDetailResponseEventsItem> = emptyList(),
    ) = FieldLeadsDetailResponse(
        id = "lead-1",
        customerType = FieldLeadsDetailResponseCustomerType.AGENT,
        outcome = FieldLeadsDetailResponseOutcome.ONBOARDING,
        status = status,
        customerName = "Ramesh Kumar",
        shopName = "Ramesh Kirana",
        rmnMasked = "******3210",
        city = "New Delhi",
        state = "Delhi",
        pincode = "110001",
        businessType = "kirana",
        businessPotential = "high",
        ownerEmployeeId = ownerEmployeeId,
        ownerName = "Asha",
        ownerEmployeeCode = "EMP001",
        nextVisitAt = null,
        formSubmittedAt = "2026-12-29T05:30:00Z",
        kycSubmittedAt = null,
        version = 1L,
        createdAt = "2026-12-29T05:30:00Z",
        updatedAt = "2026-12-29T05:30:00Z",
        rmn = "9876543210",
        shopPhotoFileId = "photo-uuid-1",
        latitude = 28.6139,
        longitude = 77.2090,
        accuracyM = 10.0,
        locationFixAt = "2026-12-29T05:30:00Z",
        shopAddress = "12 MG Road",
        district = "New Delhi",
        remarks = null,
        email = "ramesh@example.com",
        alternateMobile = null,
        alternateMobileMasked = null,
        productsInterested = emptyList(),
        competitor = null,
        createdByEmployeeId = ownerEmployeeId,
        applicationId = null,
        agentId = null,
        businessTypeLabel = "Kirana",
        businessPotentialLabel = "High",
        productsInterestedLabels = emptyList(),
        events = events,
        canRecordVisit = true,
    )

    private fun ticketResponse(ticket: String) = FieldOnboardingAssistTicketResponse(
        ticket = ticket,
        expiresAt = "2026-12-29T06:00:00Z",
        rmnMasked = "XXXXXX3210",
        mode = FieldOnboardingAssistTicketResponseMode.ONBOARDING,
        prefill = FieldOnboardingAssistTicketResponsePrefill(
            customerName = "Ramesh Kumar",
            shopName = "Ramesh Kirana",
            shopAddress = "12 MG Road",
            pincode = "110001",
            city = "New Delhi",
            district = "New Delhi",
            state = "Delhi",
            email = "ramesh@example.com",
        ),
    )

    private fun makeVm(
        employeeId: String = "emp-1",
        permissions: List<String> = listOf("sales.leads.read", "sales.leads.create"),
        lang: String = "en",
        detailFn: suspend (String) -> FieldLeadsDetailResponse = { detail() },
        ticketFn: suspend (String) -> FieldOnboardingAssistTicketResponse = { ticketResponse("tk-1") },
        listFn: suspend () -> FieldLeadsListResponse = { FieldLeadsListResponse(0, 20, 0, emptyList()) },
    ): SalesLeadsViewModel {
        val api = object : SalesLeadsApi {
            override suspend fun options(headers: Map<String, String>) = FieldLeadsOptionsResponse(emptyList(), emptyList(), emptyList())
            override suspend fun list(headers: Map<String, String>, status: String?, fromDate: String?, toDate: String?, limit: Int, offset: Int) =
                listFn()
            override suspend fun search(headers: Map<String, String>, request: FieldLeadsSearchRequest) =
                FieldLeadsSearchResponse(0, 20, 0, emptyList())
            override suspend fun detail(headers: Map<String, String>, id: String) = detailFn(id)
            override suspend fun photoBytes(headers: Map<String, String>, id: String): ByteArray? = null
            override suspend fun create(headers: Map<String, String>, idempotencyKey: String, geoFix: GeoFix, request: FieldLeadsCreateRequest): FieldLeadsCreateResponse = error("unused")
            override suspend fun edit(headers: Map<String, String>, id: String, request: FieldLeadsEditRequest): FieldLeadsEditResponse = error("unused")
            override suspend fun markNotInterested(headers: Map<String, String>, id: String, request: FieldLeadsMarkNotInterestedRequest): FieldLeadsMarkNotInterestedResponse = error("unused")
            override suspend fun reopen(headers: Map<String, String>, id: String, request: FieldLeadsReopenRequest): FieldLeadsReopenResponse = error("unused")
            override suspend fun remapOne(headers: Map<String, String>, id: String, request: FieldLeadsRemapOneRequest): FieldLeadsRemapOneResponse = error("unused")
            override suspend fun issueAssistTicket(headers: Map<String, String>, leadId: String) = ticketFn(leadId)
            override suspend fun teamList(headers: Map<String, String>, search: String?, limit: Int, offset: Int) = FieldTeamListResponse(0, 50, 0, emptyList())
            override suspend fun uploadPhoto(sdkBearerToken: String, bytes: ByteArray, mimeType: String): SdkFileUploadResponse = error("unused")
            override suspend fun lookupPincode(sdkBearerToken: String, pincode: String): PincodeResult? = null
        }
        val queueStore = SalesLeadQueueStore(secureStore, mediaStore)
        val sdkSessions = SalesSdkSessionManager({ FieldSdkSessionDto("sdk-1", expiresIn = 1800, expiresAt = "2026-12-29T12:00:00Z") })
        return SalesLeadsViewModel(
            employeeId = employeeId,
            permissions = permissions,
            api = api,
            authHeadersProvider = { mapOf("Authorization" to "Bearer emp-token") },
            sdkSessions = sdkSessions,
            draftStore = SalesLeadDraftStore(secureStore),
            queueStore = queueStore,
            mediaStore = mediaStore,
            queueSender = SalesLeadQueueSender(queueStore, mediaStore, api, { employeeId }, { mapOf("Authorization" to "Bearer emp-token") }, sdkSessions, { SalesStrings.forLang("en").leads }),
            enqueueWorker = {},
            geoProvider = { null },
            langProvider = { lang },
            onboardingBaseUrl = "https://bff.example.invalid",
        )
    }

    @Test
    fun startAndContinueOnboardingRequestFreshTicketEachTimeAndNeverLeakTicketInToString() = runTest {
        var ticketSeq = 0
        val vm = makeVm(
            detailFn = { detail(FieldLeadsDetailResponseStatus.NEW) },
            ticketFn = {
                ticketSeq++
                ticketResponse("tk-fresh-$ticketSeq")
            },
        )
        vm.openDetail("lead-1")
        advanceUntilIdle()

        vm.startAssistedOnboarding()
        advanceUntilIdle()
        val firstLaunch = vm.consumePendingOnboardingLaunch()
        assertNotNull(firstLaunch)
        assertNull(vm.state.value.pendingOnboardingLaunch)
        assertEquals(OnboardingMode.NewAgent, firstLaunch!!.request.mode)
        assertEquals("tk-fresh-1", firstLaunch.request.assist?.ticket)
        assertFalse(firstLaunch.toString().contains("tk-fresh-1"))
        assertFalse(firstLaunch.request.toString().contains("tk-fresh-1"))

        vm.startAssistedOnboarding()
        advanceUntilIdle()
        val secondLaunch = vm.consumePendingOnboardingLaunch()
        assertNotNull(secondLaunch)
        assertEquals("tk-fresh-2", secondLaunch!!.request.assist?.ticket)
        assertEquals(2, ticketSeq)
    }

    @Test
    fun continueOnboardingUsesResumeModeForInProgressLead() = runTest {
        val vm = makeVm(
            detailFn = { detail(FieldLeadsDetailResponseStatus.ONBOARDING_IN_PROGRESS) },
            ticketFn = { ticketResponse("tk-resume") },
        )
        vm.openDetail("lead-1")
        advanceUntilIdle()

        vm.startAssistedOnboarding()
        advanceUntilIdle()
        val launch = vm.consumePendingOnboardingLaunch()
        assertNotNull(launch)
        assertTrue(launch!!.request.mode is OnboardingMode.Resume)
    }

    @Test
    fun doubleTapOnlyRequestsOneTicketWhileBusy() = runTest {
        val gate = CompletableDeferred<FieldOnboardingAssistTicketResponse>()
        var calls = 0
        val vm = makeVm(
            ticketFn = {
                calls++
                gate.await()
            },
        )
        vm.openDetail("lead-1")
        advanceUntilIdle()

        vm.startAssistedOnboarding()
        assertTrue(vm.state.value.isStartingOnboarding)
        runCurrent()
        vm.startAssistedOnboarding()
        runCurrent()
        assertEquals(1, calls)

        gate.complete(ticketResponse("tk-single"))
        advanceUntilIdle()
        assertFalse(vm.state.value.isStartingOnboarding)
        assertEquals(1, calls)
    }

    @Test
    fun blockedWhenNotOwnerMissingPermissionOrSubmittedOrClosed() = runTest {
        var ticketCalls = 0
        listOf(FieldLeadsDetailResponseStatus.NEW, FieldLeadsDetailResponseStatus.REJECTED).forEach { status ->
            val nonOwnerVm = makeVm(
                employeeId = "emp-2",
                detailFn = { detail(status = status, ownerEmployeeId = "emp-1") },
                ticketFn = { ticketCalls++; ticketResponse("no") },
            )
            nonOwnerVm.openDetail("lead-1")
            advanceUntilIdle()
            nonOwnerVm.startAssistedOnboarding()
            advanceUntilIdle()
            assertEquals("Non-owner must not request ticket for $status", 0, ticketCalls)
        }

        val noPermVm = makeVm(
            permissions = listOf("sales.leads.read"),
            detailFn = { detail(ownerEmployeeId = "emp-1") },
            ticketFn = { ticketCalls++; ticketResponse("no") },
        )
        noPermVm.openDetail("lead-1")
        advanceUntilIdle()
        noPermVm.startAssistedOnboarding()
        advanceUntilIdle()
        assertEquals(0, ticketCalls)

        listOf(
            FieldLeadsDetailResponseStatus.KYC_SUBMITTED,
            FieldLeadsDetailResponseStatus.APPROVED,
            FieldLeadsDetailResponseStatus.NOT_INTERESTED,
        ).forEach { status ->
            val vm = makeVm(
                detailFn = { detail(status = status) },
                ticketFn = { ticketCalls++; ticketResponse("no") },
            )
            vm.openDetail("lead-1")
            advanceUntilIdle()
            vm.startAssistedOnboarding()
            advanceUntilIdle()
            assertEquals("Status $status must not request ticket", 0, ticketCalls)
        }
    }

    @Test
    fun ticketRefusalsMapToPlainMessagesIncludingNoNetwork() = runTest {
        val en = SalesStrings.forLang("en").leads
        val cases = listOf(
            SalesLeadApiException(SessionAuthException("SALES_ASSIST_NOT_OWNER", "raw", status = 403)) to en.onboardingTicketNotOwner,
            SalesLeadApiException(SessionAuthException("SALES_ASSIST_STATUS_UNAVAILABLE", "raw", status = 409)) to en.onboardingTicketStatusUnavailable,
            SalesLeadApiException(SessionAuthException("SALES_ASSIST_EMPLOYEE_RMN_FORBIDDEN", "raw", status = 409)) to en.onboardingTicketEmployeeRmn,
            SalesLeadApiException(SessionAuthException("SALES_ASSIST_AGENT_ALREADY_EXISTS", "raw", status = 409)) to en.onboardingTicketAgentExists,
            IOException("offline") to SalesStrings.forLang("en").noNetworkMessage,
        )
        cases.forEach { (err, expectedMsg) ->
            val vm = makeVm(ticketFn = { throw err })
            vm.openDetail("lead-1")
            advanceUntilIdle()
            vm.startAssistedOnboarding()
            advanceUntilIdle()
            assertEquals(expectedMsg, vm.state.value.dialogErrorMessage)
            assertFalse(vm.state.value.isStartingOnboarding)
        }
    }

    @Test
    fun leadReloadsAfterSdkClosesForAnyReason() = runTest {
        var detailCalls = 0
        val vm = makeVm(
            detailFn = {
                detailCalls++
                detail(FieldLeadsDetailResponseStatus.ONBOARDING_IN_PROGRESS)
            },
        )
        val results = listOf(
            OnboardingResult.Pending("app-ref-1"),
            OnboardingResult.Completed,
            OnboardingResult.Rejected,
            OnboardingResult.Cancelled,
            OnboardingResult.LocationDenied,
            OnboardingResult.Failed("ASSIST_TICKET_INVALID"),
            OnboardingResult.Failed("ASSIST_TICKET_RMN_MISMATCH"),
            OnboardingResult.Failed("ASSIST_APPLICATION_SUBMITTED"),
            OnboardingResult.Failed("APPLICANT_REQUIRED"),
        )
        results.forEachIndexed { idx, res ->
            vm.onAssistedOnboardingResult("lead-1", res)
            advanceUntilIdle()
            assertEquals("Expected reload for $res", idx + 1, detailCalls)
        }
        assertEquals(SalesStrings.forLang("en").leads.onboardingResultSessionEnded, vm.state.value.bannerMessage)
    }

    @Test
    fun englishAndHindiStringsCompleteForAssistedOnboarding() {
        val en = SalesStrings.forLang("en").leads
        val hi = SalesStrings.forLang("hi").leads
        val pairs = listOf(
            en.actionStartOnboarding to hi.actionStartOnboarding,
            en.actionContinueOnboarding to hi.actionContinueOnboarding,
            en.actionContinueCorrection to hi.actionContinueCorrection,
            en.actionCorrectApplication to hi.actionCorrectApplication,
            en.correctionsDialogTitle to hi.correctionsDialogTitle,
            en.correctionsDialogSubtitle to hi.correctionsDialogSubtitle,
            en.correctionsDialogContinue to hi.correctionsDialogContinue,
            en.correctionItemUnknown to hi.correctionItemUnknown,
            en.correctionReasonFallback to hi.correctionReasonFallback,
            en.correctionRemarkLabel("x") to hi.correctionRemarkLabel("x"),
            en.onboardingTicketNotOwner to hi.onboardingTicketNotOwner,
            en.onboardingTicketStatusUnavailable to hi.onboardingTicketStatusUnavailable,
            en.onboardingTicketCorrectionUnavailable to hi.onboardingTicketCorrectionUnavailable,
            en.onboardingTicketEmployeeRmn to hi.onboardingTicketEmployeeRmn,
            en.onboardingTicketAgentExists to hi.onboardingTicketAgentExists,
            en.onboardingTicketLeadNotFound to hi.onboardingTicketLeadNotFound,
            en.onboardingTicketForbidden to hi.onboardingTicketForbidden,
            en.onboardingTicketFailed to hi.onboardingTicketFailed,
            en.onboardingResultPending to hi.onboardingResultPending,
            en.onboardingResultCompleted to hi.onboardingResultCompleted,
            en.onboardingResultRejected to hi.onboardingResultRejected,
            en.onboardingResultLocationDenied to hi.onboardingResultLocationDenied,
            en.onboardingResultTicketInvalid to hi.onboardingResultTicketInvalid,
            en.onboardingResultRmnMismatch to hi.onboardingResultRmnMismatch,
            en.onboardingResultSubmittedClosed to hi.onboardingResultSubmittedClosed,
            en.onboardingResultSessionEnded to hi.onboardingResultSessionEnded,
            en.onboardingResultCorrectionUnavailable to hi.onboardingResultCorrectionUnavailable,
            en.onboardingResultFailed to hi.onboardingResultFailed,
            en.rejectedDecisionTitle to hi.rejectedDecisionTitle,
            en.rejectedDecisionDefaultBody to hi.rejectedDecisionDefaultBody,
        )
        pairs.forEach { (enVal, hiVal) ->
            assertTrue("EN blank", enVal.isNotBlank())
            assertTrue("HI blank", hiVal.isNotBlank())
        }
        assertEquals(en.correctionItemLabels.keys, hi.correctionItemLabels.keys)
        assertEquals(en.correctionFieldLabels.keys, hi.correctionFieldLabels.keys)
    }

    @Test
    fun rejectedLeadShowsCorrectionPreviewWithoutPrefillAndUnknownKeyUsesPlainLabel() = runTest {
        val rawCorrections = listOf(
            Json.parseToJsonElement("""{"kind":"document","key":"pan_card","reasonCode":"BLURRY","reasonLabel":"Image blurry","remark":"Retake clearly"}"""),
            Json.parseToJsonElement("""{"kind":"document","key":"mystery_internal_doc_xyz","field":"weird_raw_field","reasonCode":"INTERNAL_CODE_999"}"""),
        )
        val vm = makeVm(
            detailFn = { detail(FieldLeadsDetailResponseStatus.REJECTED) },
            ticketFn = {
                FieldOnboardingAssistTicketResponse(
                    ticket = "tk-corr-secret",
                    expiresAt = "2026-12-29T06:00:00Z",
                    rmnMasked = "XXXXXX3210",
                    mode = FieldOnboardingAssistTicketResponseMode.CORRECTION,
                    corrections = rawCorrections,
                    prefill = FieldOnboardingAssistTicketResponsePrefill(
                        customerName = "Ramesh Kumar",
                        shopName = "Ramesh Kirana",
                        shopAddress = "12 MG Road",
                        pincode = "110001",
                        city = "New Delhi",
                        district = "New Delhi",
                        state = "Delhi",
                        email = "ramesh@example.com",
                    ),
                )
            },
        )
        vm.openDetail("lead-1")
        advanceUntilIdle()
        vm.startAssistedOnboarding()
        advanceUntilIdle()

        // Held in preview before SDK opens; nothing launched yet.
        assertNull(vm.state.value.pendingOnboardingLaunch)
        val preview = vm.state.value.pendingCorrectionPreview
        assertNotNull(preview)
        assertFalse(preview.toString().contains("tk-corr-secret"))
        assertEquals(2, preview!!.items.size)
        assertEquals("PAN card photo", preview.items[0].itemLabel)
        assertEquals("Image blurry", preview.items[0].reasonText)
        assertEquals("Retake clearly", preview.items[0].remark)

        // Unknown key and unknown field never leak raw keys or raw reason codes.
        assertEquals(SalesStrings.forLang("en").leads.correctionItemUnknown, preview.items[1].itemLabel)
        assertNull(preview.items[1].fieldLabel)
        assertEquals(SalesStrings.forLang("en").leads.correctionReasonFallback, preview.items[1].reasonText)
        assertFalse(preview.items[1].itemLabel.contains("mystery_internal_doc_xyz"))
        assertFalse(preview.items[1].reasonText.contains("INTERNAL_CODE_999"))

        // Lead marked as correction so onboarding_in_progress keeps showing correction text.
        assertTrue("lead-1" in vm.state.value.correctionLeadIds)

        // Confirming moves launch to pendingOnboardingLaunch with EMPTY prefill.
        vm.confirmCorrectionPreview()
        assertNull(vm.state.value.pendingCorrectionPreview)
        val launch = vm.consumePendingOnboardingLaunch()
        assertNotNull(launch)
        assertEquals(OnboardingMode.Resume(), launch!!.request.mode)
        val prefill = launch.request.assist!!.prefill
        assertEquals("", prefill.customerName)
        assertEquals("", prefill.shopName)
        assertEquals("", prefill.shopAddress)
        assertEquals("", prefill.pincode)
        assertEquals("", prefill.city)
        assertEquals("", prefill.district)
        assertEquals("", prefill.state)
        assertNull(prefill.email)
    }

    @Test
    fun continueAfterLeavingRequestsFreshTicketAndWipesPreviewOnBackOrSignOut() = runTest {
        var ticketSeq = 0
        var detailCalls = 0
        var listCalls = 0
        val vm = makeVm(
            detailFn = {
                detailCalls++
                detail(FieldLeadsDetailResponseStatus.ONBOARDING_IN_PROGRESS)
            },
            listFn = {
                listCalls++
                FieldLeadsListResponse(0, 20, 0, emptyList())
            },
            ticketFn = {
                ticketSeq++
                FieldOnboardingAssistTicketResponse(
                    ticket = "tk-corr-$ticketSeq",
                    expiresAt = "2026-12-29T06:00:00Z",
                    rmnMasked = "XXXXXX3210",
                    mode = FieldOnboardingAssistTicketResponseMode.CORRECTION,
                    corrections = listOf(
                        Json.parseToJsonElement("""{"kind":"section","key":"address","remark":"Fix pincode"}"""),
                    ),
                    prefill = FieldOnboardingAssistTicketResponsePrefill("A", "B", "C", "110001", "D", "E", "F", "g@h.com"),
                )
            },
        )
        vm.openDetail("lead-1")
        advanceUntilIdle()
        vm.startAssistedOnboarding()
        advanceUntilIdle()
        assertEquals(1, ticketSeq)
        assertNotNull(vm.state.value.pendingCorrectionPreview)
        // Dismiss preview wipes in-memory ticket.
        vm.dismissCorrectionPreview()
        assertNull(vm.state.value.pendingCorrectionPreview)
        assertNull(vm.state.value.pendingOnboardingLaunch)

        // Tap again: requests a brand new ticket.
        vm.startAssistedOnboarding()
        advanceUntilIdle()
        assertEquals(2, ticketSeq)
        vm.confirmCorrectionPreview()
        val launch = vm.consumePendingOnboardingLaunch()
        assertEquals("tk-corr-2", launch!!.request.assist!!.ticket)

        // Return from SDK with Pending reloads both detail and list.
        val beforeDetail = detailCalls
        val beforeList = listCalls
        vm.onAssistedOnboardingResult("lead-1", OnboardingResult.Pending("app-1"))
        advanceUntilIdle()
        assertEquals(beforeDetail + 1, detailCalls)
        assertEquals(beforeList + 1, listCalls)

        // Reset screen (sign-out) wipes any preview/launch state.
        vm.resetScreen()
        assertNull(vm.state.value.pendingCorrectionPreview)
        assertNull(vm.state.value.pendingOnboardingLaunch)
    }

    @Test
    fun correctionRefusalsMapToPlainMessagesInEnglishAndHindi() = runTest {
        listOf("en", "hi").forEach { lang ->
            val msgSet = SalesStrings.forLang(lang)
            val s = msgSet.leads
            val vm = makeVm(
                lang = lang,
                detailFn = { detail(FieldLeadsDetailResponseStatus.REJECTED) },
                ticketFn = { throw SalesLeadApiException(SessionAuthException("SALES_ASSIST_STATUS_UNAVAILABLE", "raw", status = 409)) },
            )
            vm.openDetail("lead-1")
            advanceUntilIdle()
            vm.startAssistedOnboarding()
            advanceUntilIdle()
            assertEquals(s.onboardingTicketCorrectionUnavailable, vm.state.value.dialogErrorMessage)

            val ownerVm = makeVm(
                lang = lang,
                detailFn = { detail(FieldLeadsDetailResponseStatus.REJECTED) },
                ticketFn = { throw SalesLeadApiException(SessionAuthException("SALES_ASSIST_NOT_OWNER", "raw", status = 403)) },
            )
            ownerVm.openDetail("lead-1")
            advanceUntilIdle()
            ownerVm.startAssistedOnboarding()
            advanceUntilIdle()
            assertEquals(s.onboardingTicketNotOwner, ownerVm.state.value.dialogErrorMessage)

            val netVm = makeVm(
                lang = lang,
                detailFn = { detail(FieldLeadsDetailResponseStatus.REJECTED) },
                ticketFn = { throw IOException("offline") },
            )
            netVm.openDetail("lead-1")
            advanceUntilIdle()
            netVm.startAssistedOnboarding()
            advanceUntilIdle()
            assertEquals(msgSet.noNetworkMessage, netVm.state.value.dialogErrorMessage)

            // SDK failure refusals: expired ticket, RMN mismatch, active agent / unavailable.
            netVm.onAssistedOnboardingResult("lead-1", OnboardingResult.Failed("ASSIST_TICKET_INVALID"))
            assertEquals(s.onboardingResultTicketInvalid, netVm.state.value.bannerMessage)
            netVm.onAssistedOnboardingResult("lead-1", OnboardingResult.Failed("ASSIST_TICKET_RMN_MISMATCH"))
            assertEquals(s.onboardingResultRmnMismatch, netVm.state.value.bannerMessage)
            netVm.onAssistedOnboardingResult("lead-1", OnboardingResult.Failed("ONBOARDING_STEP_UNAVAILABLE"))
            assertEquals(s.onboardingResultCorrectionUnavailable, netVm.state.value.bannerMessage)
        }
    }
}
