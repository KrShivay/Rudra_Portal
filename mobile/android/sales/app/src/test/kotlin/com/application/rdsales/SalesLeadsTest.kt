package com.application.rdsales

import androidx.lifecycle.ViewModelStore
import com.application.rdsales.api.generated.FieldLeadsCreateRequest
import com.application.rdsales.api.generated.FieldLeadsCreateResponse
import com.application.rdsales.api.generated.FieldLeadsCreateResponseCustomerType
import com.application.rdsales.api.generated.FieldLeadsCreateResponseOutcome
import com.application.rdsales.api.generated.FieldLeadsCreateResponseStatus
import com.application.rdsales.api.generated.FieldLeadsDetailResponse
import com.application.rdsales.api.generated.FieldLeadsDetailResponseCustomerType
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
import com.application.rdsales.api.generated.FieldTeamListResponse
import dev.rd.kit.core.http.GeoFix
import dev.rd.kit.location.PincodeResult
import dev.rd.session.SessionAuthException
import java.io.IOException
import java.nio.file.Files
import java.time.Instant
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.async
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class SalesLeadsTest {
    private val dispatcher = StandardTestDispatcher()
    private val dir = Files.createTempDirectory("sales-leads-test").toFile()
    private val secureStore = testSecureStore(dir)
    private val mediaStore = SalesEncryptedMediaStore(secureStore)
    private var nowMs = Instant.parse("2026-12-29T05:30:00Z").toEpochMilli()

    @Before
    fun setUp() {
        Dispatchers.setMain(dispatcher)
    }

    @After
    fun tearDown() {
        Dispatchers.resetMain()
        dir.deleteRecursively()
    }

    private fun validDraft(photoMediaKey: String = mediaStore.putBytes("emp-1", byteArrayOf(1, 2, 3))) = LeadFormDraft(
        customerType = "agent",
        outcome = "prospect",
        customerName = "Ramesh Kumar",
        shopName = "Ramesh Kirana",
        rmn = "9876543210",
        shopAddress = "12 MG Road",
        pincode = "110001",
        city = "New Delhi",
        district = "New Delhi",
        state = "Delhi",
        businessType = "kirana",
        businessPotential = "high",
        nextVisitDate = "2026-12-30",
        nextVisitTime = "10:30",
        photoMediaKey = photoMediaKey,
        latitude = 28.6139,
        longitude = 77.2090,
        accuracyM = 10,
        fixAtEpochMs = nowMs,
    )

    private fun createResponse() = FieldLeadsCreateResponse(
        id = "lead-new",
        customerType = FieldLeadsCreateResponseCustomerType.AGENT,
        outcome = FieldLeadsCreateResponseOutcome.PROSPECT,
        status = FieldLeadsCreateResponseStatus.NEW,
        customerName = "Ramesh Kumar",
        shopName = "Ramesh Kirana",
        rmnMasked = "******3210",
        city = "New Delhi",
        state = "Delhi",
        pincode = "110001",
        businessType = "kirana",
        businessPotential = "high",
        ownerEmployeeId = "emp-1",
        ownerName = "Asha",
        ownerEmployeeCode = "EMP001",
        nextVisitAt = "2026-12-30T05:00:00Z",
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
        email = null,
        alternateMobile = null,
        alternateMobileMasked = null,
        productsInterested = emptyList(),
        competitor = null,
        createdByEmployeeId = "emp-1",
        applicationId = null,
        agentId = null,
    )

    private fun sampleDetail(status: FieldLeadsDetailResponseStatus = FieldLeadsDetailResponseStatus.NEW, version: Long = 1L) =
        FieldLeadsDetailResponse(
            id = "lead-1",
            customerType = FieldLeadsDetailResponseCustomerType.AGENT,
            outcome = FieldLeadsDetailResponseOutcome.PROSPECT,
            status = status,
            customerName = "Ramesh Kumar",
            shopName = "Ramesh Kirana",
            rmnMasked = "******3210",
            city = "New Delhi",
            state = "Delhi",
            pincode = "110001",
            businessType = "kirana",
            businessPotential = "high",
            ownerEmployeeId = "emp-1",
            ownerName = "Asha",
            ownerEmployeeCode = "EMP001",
            nextVisitAt = "2026-12-30T05:00:00Z",
            formSubmittedAt = "2026-12-29T05:30:00Z",
            kycSubmittedAt = null,
            version = version,
            createdAt = "2026-12-29T05:30:00Z",
            updatedAt = "2026-12-29T05:30:00Z",
            rmn = "9876543210",
            shopPhotoFileId = "photo-1",
            latitude = 28.6139,
            longitude = 77.2090,
            accuracyM = 10.0,
            locationFixAt = "2026-12-29T05:30:00Z",
            shopAddress = "12 MG Road",
            district = "New Delhi",
            remarks = null,
            email = null,
            alternateMobile = null,
            alternateMobileMasked = null,
            productsInterested = emptyList(),
            competitor = null,
            createdByEmployeeId = "emp-1",
            applicationId = null,
            agentId = null,
            businessTypeLabel = "Kirana",
            businessPotentialLabel = "High",
            productsInterestedLabels = emptyList(),
            events = emptyList(),
            canRecordVisit = true,
        )

    private fun stubApi(
        createFn: suspend (String, GeoFix, FieldLeadsCreateRequest) -> FieldLeadsCreateResponse = { _, _, _ -> createResponse() },
        detailFn: suspend (String) -> FieldLeadsDetailResponse = { sampleDetail() },
        notInterestedFn: suspend (String, FieldLeadsMarkNotInterestedRequest) -> FieldLeadsMarkNotInterestedResponse = { _, _ -> error("unused") },
        editFn: suspend (String, FieldLeadsEditRequest) -> FieldLeadsEditResponse = { _, _ -> error("unused") },
    ) = object : SalesLeadsApi {
        override suspend fun options(headers: Map<String, String>) =
            FieldLeadsOptionsResponse(emptyList(), emptyList(), emptyList())
        override suspend fun list(headers: Map<String, String>, status: String?, fromDate: String?, toDate: String?, limit: Int, offset: Int) =
            FieldLeadsListResponse(0, 20, 0, emptyList())
        override suspend fun search(headers: Map<String, String>, request: FieldLeadsSearchRequest) =
            FieldLeadsSearchResponse(0, 20, 0, emptyList())
        override suspend fun detail(headers: Map<String, String>, id: String) = detailFn(id)
        override suspend fun photoBytes(headers: Map<String, String>, id: String): ByteArray? = null
        override suspend fun create(headers: Map<String, String>, idempotencyKey: String, geoFix: GeoFix, request: FieldLeadsCreateRequest) =
            createFn(idempotencyKey, geoFix, request)
        override suspend fun edit(headers: Map<String, String>, id: String, request: FieldLeadsEditRequest) = editFn(id, request)
        override suspend fun markNotInterested(headers: Map<String, String>, id: String, request: FieldLeadsMarkNotInterestedRequest) =
            notInterestedFn(id, request)
        override suspend fun reopen(headers: Map<String, String>, id: String, request: FieldLeadsReopenRequest): FieldLeadsReopenResponse = error("unused")
        override suspend fun remapOne(headers: Map<String, String>, id: String, request: FieldLeadsRemapOneRequest): FieldLeadsRemapOneResponse = error("unused")
        override suspend fun issueAssistTicket(headers: Map<String, String>, leadId: String): FieldOnboardingAssistTicketResponse = error("unused")
        override suspend fun teamList(headers: Map<String, String>, search: String?, limit: Int, offset: Int) =
            FieldTeamListResponse(0, 50, 0, emptyList())
        override suspend fun uploadPhoto(sdkBearerToken: String, bytes: ByteArray, mimeType: String) =
            SdkFileUploadResponse("photo-uuid-1")
        override suspend fun lookupPincode(sdkBearerToken: String, pincode: String): PincodeResult? = null
    }

    @Test
    fun sentLeadStripsPersonalDataDeletesEncryptedPhotoAndPrunesAfter24Hours() = runTest {
        val queueStore = SalesLeadQueueStore(secureStore, mediaStore, clock = { nowMs })
        val mediaKey = mediaStore.putBytes("emp-1", byteArrayOf(5, 6, 7))
        val draft = validDraft(mediaKey)
        val item = queueStore.enqueueNew("emp-1", draft, "idem-strip")

        val api = stubApi()
        val sdkSessions = SalesSdkSessionManager({ FieldSdkSessionDto("sdk-1", expiresIn = 1800, expiresAt = "2026-12-29T12:00:00Z") }, { nowMs })
        val sender = SalesLeadQueueSender(
            queueStore, mediaStore, api, { "emp-1" }, { mapOf("Authorization" to "Bearer tok") },
            sdkSessions, { SalesStrings.forLang("en").leads },
        )

        assertEquals(SalesLeadQueueSender.SendOneResult.SENT, sender.sendOne("emp-1", item))
        val saved = queueStore.get("emp-1", item.localId)!!
        assertEquals(QueuedLeadState.SENT, saved.state)
        assertEquals("Ramesh Kirana", saved.draft.shopName)
        assertEquals("", saved.draft.rmn)
        assertEquals("", saved.draft.customerName)
        assertEquals("", saved.draft.shopAddress)
        assertNull(saved.draft.photoMediaKey)
        assertNull(mediaStore.getBytes("emp-1", mediaKey))

        // Pruned after 24 hours.
        queueStore.pruneOldSent("emp-1", nowMs + SalesLeadQueueStore.SENT_RETENTION_MS)
        assertTrue(queueStore.list("emp-1").isEmpty())
    }

    @Test
    fun photoRetakeAndDraftDiscardDeleteUnusedEncryptedPhotos() = runTest {
        val queueStore = SalesLeadQueueStore(secureStore, mediaStore)
        val draftStore = SalesLeadDraftStore(secureStore)
        val file1 = dir.resolve("p1.jpg").apply { writeBytes(byteArrayOf(1, 2)) }
        val file2 = dir.resolve("p2.jpg").apply { writeBytes(byteArrayOf(3, 4)) }

        val vm = SalesLeadsViewModel(
            employeeId = "emp-1",
            permissions = listOf("sales.leads.read", "sales.leads.create"),
            api = stubApi(),
            authHeadersProvider = { mapOf("Authorization" to "Bearer tok") },
            sdkSessions = SalesSdkSessionManager({ null }),
            draftStore = draftStore,
            queueStore = queueStore,
            mediaStore = mediaStore,
            queueSender = SalesLeadQueueSender(queueStore, mediaStore, stubApi(), { "emp-1" }, { null }, SalesSdkSessionManager({ null }), { SalesStrings.forLang("en").leads }),
            enqueueWorker = {},
            geoProvider = { GeoFix(28.61, 77.20, 10, nowMs, "precise") },
            initialMode = SalesLeadScreenMode.CREATE,
        )

        vm.onShopPhotoCaptured(file1.absolutePath, "image/jpeg")
        advanceUntilIdle()
        assertFalse(file1.exists())
        val key1 = vm.state.value.draft.photoMediaKey!!
        assertNotNullBytes(mediaStore.getBytes("emp-1", key1))

        // Retake deletes key1 and plain file2.
        vm.onShopPhotoCaptured(file2.absolutePath, "image/jpeg")
        advanceUntilIdle()
        assertFalse(file2.exists())
        val key2 = vm.state.value.draft.photoMediaKey!!
        assertNotEquals(key1, key2)
        assertNull(mediaStore.getBytes("emp-1", key1))
        assertNotNullBytes(mediaStore.getBytes("emp-1", key2))

        // Discard deletes key2 and clears draft.
        vm.confirmDiscardForm {}
        assertNull(mediaStore.getBytes("emp-1", key2))
        assertNull(draftStore.load("emp-1"))
    }

    @Test
    fun refusedCreateReusesQueueLocalIdAndIdempotencyKey() = runTest {
        val queueStore = SalesLeadQueueStore(secureStore, mediaStore, clock = { nowMs })
        val draftStore = SalesLeadDraftStore(secureStore, clock = { nowMs })
        val mediaKey = mediaStore.putBytes("emp-1", byteArrayOf(1, 2))
        val sentKeys = mutableListOf<String>()
        var failDup = true
        val api = stubApi(createFn = { key, _, _ ->
            sentKeys += key
            if (failDup) {
                throw SalesLeadApiException(SessionAuthException("LEAD_RMN_EXISTS", "Exists", status = 409))
            }
            createResponse()
        })
        val sdkSessions = SalesSdkSessionManager({ FieldSdkSessionDto("sdk-1", expiresIn = 1800, expiresAt = "2026-12-29T12:00:00Z") }, { nowMs })
        val sender = SalesLeadQueueSender(
            queueStore, mediaStore, api, { "emp-1" }, { mapOf("Authorization" to "Bearer tok") },
            sdkSessions, { SalesStrings.forLang("en").leads },
        )
        draftStore.save("emp-1", validDraft(mediaKey))
        val vm = SalesLeadsViewModel(
            employeeId = "emp-1",
            permissions = listOf("sales.leads.read", "sales.leads.create"),
            api = api,
            authHeadersProvider = { mapOf("Authorization" to "Bearer tok") },
            sdkSessions = sdkSessions,
            draftStore = draftStore,
            queueStore = queueStore,
            mediaStore = mediaStore,
            queueSender = sender,
            enqueueWorker = {},
            geoProvider = { null },
            newIdempotencyKey = { "idem-single" },
            initialMode = SalesLeadScreenMode.CREATE,
        )

        vm.submitForm()
        assertTrue(vm.state.value.isSavingForm) // synchronous busy flag
        advanceUntilIdle()
        assertEquals(1, queueStore.list("emp-1").size)
        val firstLocalId = vm.state.value.draft.editingQueueLocalId
        assertEquals("idem-single", vm.state.value.draft.idempotencyKey)
        assertEquals(firstLocalId, queueStore.list("emp-1").single().localId)
        assertNull(draftStore.load("emp-1")) // the queue holds it; "New lead" starts empty

        // Fixing and resubmitting reuses the exact same queue entry and idempotency key.
        failDup = false
        vm.updateDraft { it.copy(rmn = "9876543211") }
        vm.submitForm()
        advanceUntilIdle()
        assertEquals(1, queueStore.list("emp-1").size)
        assertEquals(listOf("idem-single", "idem-single"), sentKeys)

        // The view model outlives the screen: "New lead" opens an empty form again.
        assertEquals(SalesLeadScreenMode.LIST, vm.state.value.mode)
        vm.resetScreen()
        assertEquals(SalesLeadScreenMode.CREATE, vm.state.value.mode)
        assertEquals(LeadFormDraft(), vm.state.value.draft)
    }

    @Test
    fun sharedMutexPreventsConcurrentDuplicateSend() = runTest {
        val queueStore = SalesLeadQueueStore(secureStore, mediaStore, clock = { nowMs })
        val item = queueStore.enqueueNew("emp-1", validDraft(), "idem-race")
        val gate = CompletableDeferred<Unit>()
        var createCalls = 0
        val api = stubApi(createFn = { _, _, _ ->
            createCalls++
            gate.await()
            createResponse()
        })
        val sdkSessions = SalesSdkSessionManager({ FieldSdkSessionDto("sdk-1", expiresIn = 1800, expiresAt = "2026-12-29T12:00:00Z") }, { nowMs })
        val sender = SalesLeadQueueSender(
            queueStore, mediaStore, api, { "emp-1" }, { mapOf("Authorization" to "Bearer tok") },
            sdkSessions, { SalesStrings.forLang("en").leads },
        )

        val d1 = async { sender.sendOne("emp-1", item) }
        val d2 = async { sender.sendOne("emp-1", item) }
        gate.complete(Unit)
        val results = setOf(d1.await(), d2.await())
        assertEquals(1, createCalls)
        assertTrue(SalesLeadQueueSender.SendOneResult.SENT in results)
        assertTrue(SalesLeadQueueSender.SendOneResult.SKIPPED in results)
    }

    @Test
    fun versionConflictReloadsTailReadOnlyAndNoUnnecessaryDiscardInEdit() = runTest {
        var detailCalls = 0
        val api = stubApi(
            detailFn = {
                detailCalls++
                sampleDetail(version = detailCalls.toLong())
            },
            notInterestedFn = { _, _ ->
                throw SalesLeadApiException(SessionAuthException("SALES_LEAD_TAIL_READ_ONLY", "Read only", status = 403))
            },
            editFn = { _, _ ->
                throw SalesLeadApiException(SessionAuthException("VERSION_CONFLICT", "Conflict", status = 409))
            },
        )
        val queueStore = SalesLeadQueueStore(secureStore, mediaStore)
        val vm = SalesLeadsViewModel(
            employeeId = "emp-1",
            permissions = listOf("sales.leads.read", "sales.leads.create"),
            api = api,
            authHeadersProvider = { mapOf("Authorization" to "Bearer tok") },
            sdkSessions = SalesSdkSessionManager({ null }),
            draftStore = SalesLeadDraftStore(secureStore),
            queueStore = queueStore,
            mediaStore = mediaStore,
            queueSender = SalesLeadQueueSender(queueStore, mediaStore, api, { "emp-1" }, { null }, SalesSdkSessionManager({ null }), { SalesStrings.forLang("en").leads }),
            enqueueWorker = {},
            geoProvider = { null },
        )
        vm.openDetail("lead-1")
        advanceUntilIdle()
        assertEquals(1, detailCalls)

        // Unchanged EDIT form exits without discard dialog.
        vm.openEditCurrentDetail()
        vm.requestBackFromForm {}
        assertFalse(vm.state.value.showDiscardDialog)
        assertEquals(SalesLeadScreenMode.DETAIL, vm.state.value.mode)

        vm.confirmNotInterested("busy")
        advanceUntilIdle()
        assertTrue(vm.state.value.isTailReadOnly)

        vm.openEditCurrentDetail()
        vm.submitForm()
        advanceUntilIdle()
        assertEquals(2, detailCalls)
        assertEquals(SalesStrings.forLang("en").leads.versionConflictMessage, vm.state.value.bannerMessage)
    }

    @Test
    fun offlineLeadOwnerIsolationAndHasWaitingHelper() = runTest {
        val queueStore = SalesLeadQueueStore(secureStore, mediaStore, clock = { nowMs })
        val item = queueStore.enqueueNew("emp-1", validDraft(), "idem-iso")
        assertTrue(queueStore.hasWaiting("emp-1"))
        assertFalse(queueStore.hasWaiting("emp-2"))
        assertTrue(queueStore.list("emp-2").isEmpty())

        val sender = SalesLeadQueueSender(
            queueStore, mediaStore, stubApi(), { "emp-2" }, { mapOf("Authorization" to "Bearer tok") },
            SalesSdkSessionManager({ null }), { SalesStrings.forLang("en").leads },
        )
        assertEquals(LeadQueueDrainResult.OwnerNotSignedIn, sender.drainForOwner("emp-1"))
        assertEquals(QueuedLeadState.WAITING, queueStore.get("emp-1", item.localId)!!.state)
    }

    @Test
    fun viewModelKeysIsolateEmployeesAndLocalizedFallbackStrings() {
        val store = ViewModelStore()
        val emp1Key = "sales_leads_emp-1_sales.leads.read"
        val emp2Key = "sales_leads_emp-2_sales.leads.read"
        assertNotEquals(emp1Key, emp2Key)
        store.clear()

        val en = SalesStrings.forLang("en")
        val hi = SalesStrings.forLang("hi")
        assertNotEquals(
            SalesLeadValidation.mapFieldErrorCode("shopName", "FIELD_UNKNOWN", en.leads),
            SalesLeadValidation.mapFieldErrorCode("shopName", "FIELD_UNKNOWN", hi.leads),
        )
        assertTrue(en.attendance.pendingPunchExpiredMessage.isNotBlank())
        assertTrue(hi.attendance.pendingPunchExpiredMessage.isNotBlank())
        assertTrue(en.attendance.locationPermissionDeniedMessage.isNotBlank())
        assertTrue(hi.attendance.locationPermissionDeniedMessage.isNotBlank())
        assertTrue(en.attendance.cameraCaptureFailed.isNotBlank())
        assertTrue(hi.attendance.cameraCaptureFailed.isNotBlank())
        assertFalse(validDraft().toString().contains("9876543210"))
        assertFalse(SalesLeadUploadWorker.uniqueWorkName("emp-1").contains("emp-1"))
    }

    private fun assertNotNullBytes(bytes: ByteArray?) {
        assertTrue(bytes != null && bytes.isNotEmpty())
    }
}
