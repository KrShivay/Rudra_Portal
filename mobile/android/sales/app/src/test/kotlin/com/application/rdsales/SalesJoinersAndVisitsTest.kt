package com.application.rdsales

import com.application.rdsales.api.generated.FieldJoinersDetailResponse
import com.application.rdsales.api.generated.FieldJoinersDetailResponseAgentStatus
import com.application.rdsales.api.generated.FieldJoinersDetailResponseCustomerType
import com.application.rdsales.api.generated.FieldJoinersDetailResponseOutcome
import com.application.rdsales.api.generated.FieldJoinersDetailResponseStatus
import com.application.rdsales.api.generated.FieldJoinersListResponse
import com.application.rdsales.api.generated.FieldJoinersListResponseItemsItem
import com.application.rdsales.api.generated.FieldJoinersListResponseItemsItemAgentStatus
import com.application.rdsales.api.generated.FieldJoinersSearchRequest
import com.application.rdsales.api.generated.FieldJoinersSearchResponse
import com.application.rdsales.api.generated.FieldJoinersSearchResponseItemsItem
import com.application.rdsales.api.generated.FieldJoinersSearchResponseItemsItemAgentStatus
import com.application.rdsales.api.generated.FieldVisitsCreateRequest
import com.application.rdsales.api.generated.FieldVisitsCreateResponse
import com.application.rdsales.api.generated.FieldVisitsCreateResponseInteractionType
import com.application.rdsales.api.generated.FieldVisitsCreateResponseSubjectType
import com.application.rdsales.api.generated.FieldVisitsListResponse
import com.application.rdsales.api.generated.FieldVisitsOptionsResponse
import com.application.rdsales.api.generated.FieldVisitsOptionsResponseOutcomesItem
import dev.rd.kit.core.http.GeoFix
import dev.rd.session.SessionAuthException
import java.io.IOException
import java.nio.file.Files
import java.util.concurrent.atomic.AtomicInteger
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class SalesJoinersAndVisitsTest {
    private val testDispatcher = StandardTestDispatcher()

    @Before
    fun setup() {
        Dispatchers.setMain(testDispatcher)
    }

    @After
    fun tearDown() {
        Dispatchers.resetMain()
    }

    private fun joinerRow(id: String, blocked: Boolean = false) = FieldJoinersListResponseItemsItem(
        agentId = id,
        agentCode = "10000001",
        leadId = "lead-$id",
        customerName = "Seema Devi",
        shopName = "Seema Telecom",
        rmnMasked = "******5566",
        ownerEmployeeId = "emp-1",
        ownerName = "Asha",
        ownerEmployeeCode = "EMP001",
        approvedAt = "2026-12-20T06:00:00Z",
        agentStatus = if (blocked) FieldJoinersListResponseItemsItemAgentStatus.BLOCKED else FieldJoinersListResponseItemsItemAgentStatus.ACTIVE,
        lastVisitAt = null,
    )

    private fun searchRow(id: String) = FieldJoinersSearchResponseItemsItem(
        agentId = id,
        agentCode = "10000002",
        leadId = "lead-$id",
        customerName = "Mohan Lal",
        shopName = "Mohan Traders",
        rmnMasked = "******7788",
        ownerEmployeeId = "emp-1",
        ownerName = "Asha",
        ownerEmployeeCode = "EMP001",
        approvedAt = "2026-12-18T06:00:00Z",
        agentStatus = FieldJoinersSearchResponseItemsItemAgentStatus.BLOCKED,
        lastVisitAt = null,
    )

    private fun joinerDetail(id: String, blocked: Boolean = false) = FieldJoinersDetailResponse(
        agentId = id,
        agentCode = "10000001",
        leadId = "lead-$id",
        customerName = "Seema Devi",
        shopName = "Seema Telecom",
        rmnMasked = "******5566",
        ownerEmployeeId = "emp-1",
        ownerName = "Asha",
        ownerEmployeeCode = "EMP001",
        approvedAt = "2026-12-20T06:00:00Z",
        agentStatus = if (blocked) FieldJoinersDetailResponseAgentStatus.BLOCKED else FieldJoinersDetailResponseAgentStatus.ACTIVE,
        lastVisitAt = null,
        customerType = FieldJoinersDetailResponseCustomerType.AGENT,
        outcome = FieldJoinersDetailResponseOutcome.ONBOARDING,
        status = FieldJoinersDetailResponseStatus.APPROVED,
        rmn = "9876505566",
        shopPhotoFileId = "photo-1",
        latitude = 28.6139,
        longitude = 77.2090,
        accuracyM = 10.0,
        locationFixAt = "2026-12-20T05:30:00Z",
        shopAddress = "45 Station Road",
        pincode = "110001",
        city = "New Delhi",
        district = "New Delhi",
        state = "Delhi",
        businessType = "kirana",
        businessTypeLabel = "Kirana",
        businessPotential = "high",
        businessPotentialLabel = "High",
        remarks = null,
        nextVisitAt = null,
        email = null,
        alternateMobile = null,
        alternateMobileMasked = null,
        productsInterested = emptyList(),
        productsInterestedLabels = emptyList(),
        competitor = null,
        createdByEmployeeId = "emp-1",
        applicationId = "app-1",
        formSubmittedAt = "2026-12-19T05:30:00Z",
        kycSubmittedAt = "2026-12-19T08:00:00Z",
        version = 2L,
        createdAt = "2026-12-19T05:30:00Z",
        updatedAt = "2026-12-20T06:00:00Z",
        events = emptyList(),
        canRecordVisit = true,
    )

    private fun visitResponse(req: FieldVisitsCreateRequest) = FieldVisitsCreateResponse(
        id = "visit-1",
        subjectType = if (req.subjectType.name == "JOINER") FieldVisitsCreateResponseSubjectType.JOINER else FieldVisitsCreateResponseSubjectType.LEAD,
        subjectId = req.subjectId,
        interactionType = FieldVisitsCreateResponseInteractionType.VISIT,
        employeeId = "emp-1",
        employeeName = "Asha",
        employeeCode = "EMP001",
        shopPhotoFileId = req.shopPhotoFileId,
        latitude = 28.6139,
        longitude = 77.2090,
        accuracyM = 10.0,
        locationFixAt = "2026-12-29T05:00:00Z",
        distanceM = 20.0,
        outcome = req.outcome,
        outcomeLabel = "Follow up",
        remarks = req.remarks,
        nextVisitAt = req.nextVisitAt,
        createdAt = "2026-12-29T05:00:00Z",
    )

    private class FakeJoinersApi(
        private val listHandler: (String?) -> FieldJoinersListResponse = { FieldJoinersListResponse(20, null, emptyList()) },
        private val searchHandler: (FieldJoinersSearchRequest) -> FieldJoinersSearchResponse = { FieldJoinersSearchResponse(20, null, emptyList()) },
        private val detailHandler: (String) -> FieldJoinersDetailResponse,
    ) : SalesJoinersApi {
        val searchRequests = mutableListOf<FieldJoinersSearchRequest>()
        val cursors = mutableListOf<String?>()

        override suspend fun list(headers: Map<String, String>, ownerId: String?, fromDate: String?, toDate: String?, cursor: String?, limit: Int): FieldJoinersListResponse {
            cursors += cursor
            return listHandler(cursor)
        }

        override suspend fun search(headers: Map<String, String>, request: FieldJoinersSearchRequest): FieldJoinersSearchResponse {
            searchRequests += request
            return searchHandler(request)
        }

        override suspend fun detail(headers: Map<String, String>, agentId: String): FieldJoinersDetailResponse =
            detailHandler(agentId)
    }

    private class FakeVisitsApi(
        private val createHandler: suspend (String, GeoFix, FieldVisitsCreateRequest) -> FieldVisitsCreateResponse = { _, _, req ->
            FieldVisitsCreateResponse(
                id = "visit-1",
                subjectType = FieldVisitsCreateResponseSubjectType.JOINER,
                subjectId = req.subjectId,
                interactionType = FieldVisitsCreateResponseInteractionType.VISIT,
                employeeId = "emp-1",
                employeeName = "Asha",
                employeeCode = "EMP001",
                shopPhotoFileId = req.shopPhotoFileId,
                latitude = 28.6,
                longitude = 77.2,
                accuracyM = 10.0,
                locationFixAt = "2026-12-29T05:00:00Z",
                distanceM = 10.0,
                outcome = req.outcome,
                outcomeLabel = "Follow up",
                remarks = req.remarks,
                nextVisitAt = req.nextVisitAt,
                createdAt = "2026-12-29T05:00:00Z",
            )
        },
    ) : SalesVisitsApi {
        val createCalls = mutableListOf<Triple<String, GeoFix, FieldVisitsCreateRequest>>()

        override suspend fun options(headers: Map<String, String>) = FieldVisitsOptionsResponse(
            outcomes = listOf(FieldVisitsOptionsResponseOutcomesItem("follow_up", "Follow up", 1)),
        )

        override suspend fun list(headers: Map<String, String>, subjectType: String, subjectId: String, cursor: String?, limit: Int) =
            FieldVisitsListResponse(20, null, emptyList())

        override suspend fun create(headers: Map<String, String>, idempotencyKey: String, geoFix: GeoFix, request: FieldVisitsCreateRequest): FieldVisitsCreateResponse {
            createCalls += Triple(idempotencyKey, geoFix, request)
            return createHandler(idempotencyKey, geoFix, request)
        }

        override suspend fun photoBytes(headers: Map<String, String>, visitId: String): ByteArray? = null
    }

    private fun fakeSdkSessions() = SalesSdkSessionManager(
        mintSession = { FieldSdkSessionDto(token = "sdk-tok", expiresIn = 3600L, expiresAt = "2099-01-01T00:00:00Z", trackingIntervalMinutes = 5, trackingEndTime = "20:00") },
    )

    @Test
    fun listPagingAndPostSearchWork() = runTest {
        val dir = Files.createTempDirectory("sales-j1").toFile()
        val store = testSecureStore(dir)
        val media = SalesEncryptedMediaStore(store)
        val queue = SalesVisitQueueStore(store, media)
        val visitsApi = FakeVisitsApi()
        val joinersApi = FakeJoinersApi(
            listHandler = { cursor ->
                if (cursor == null) {
                    FieldJoinersListResponse(1, "cur-2", listOf(joinerRow("a1", blocked = false)))
                } else {
                    FieldJoinersListResponse(1, null, listOf(joinerRow("a2", blocked = true)))
                }
            },
            searchHandler = { FieldJoinersSearchResponse(20, null, listOf(searchRow("a3"))) },
            detailHandler = { joinerDetail(it) },
        )
        val sender = SalesVisitQueueSender(
            queue, media, visitsApi,
            photoUploader = { _, _, _ -> SdkFileUploadResponse("file-1", "sha", "image/jpeg", 3) },
            activeEmployeeId = { "emp-1" },
            authHeadersProvider = { mapOf("Authorization" to "Bearer t") },
            sdkSessions = fakeSdkSessions(),
            stringsProvider = { SalesStrings.forLang("en").visits },
        )
        val vm = SalesJoinersViewModel(
            employeeId = "emp-1",
            permissions = listOf("sales.joiners.read", "sales.visits.read"),
            joinersApi = joinersApi,
            visitsApi = visitsApi,
            authHeadersProvider = { mapOf("Authorization" to "Bearer t") },
            mediaStore = media,
            visitQueueStore = queue,
            visitQueueSender = sender,
            enqueueWorker = {},
            geoProvider = { GeoFix(28.6, 77.2, 10, 1000L, "precise", false) },
        )

        vm.start()
        advanceUntilIdle()
        assertEquals(listOf("a1"), vm.state.value.items.map { it.agentId })
        assertTrue(vm.state.value.canLoadMore)

        vm.loadList(reset = false)
        advanceUntilIdle()
        assertEquals(listOf("a1", "a2"), vm.state.value.items.map { it.agentId })
        assertTrue(vm.state.value.items[1].isBlocked)
        assertFalse(vm.state.value.canLoadMore)

        vm.updateSearchInput("9876507788")
        vm.runSearch()
        advanceUntilIdle()
        assertEquals("9876507788", joinersApi.searchRequests.single().query)
        assertEquals(listOf("a3"), vm.state.value.items.map { it.agentId })
        assertTrue(vm.state.value.items.single().isBlocked)
    }

    @Test
    fun visitHappyPathEncryptsDeletesPlainFileAndUploadsPhotoFirst() = runTest {
        val dir = Files.createTempDirectory("sales-v-happy").toFile()
        val store = testSecureStore(dir)
        val media = SalesEncryptedMediaStore(store)
        val queue = SalesVisitQueueStore(store, media)
        val visitsApi = FakeVisitsApi()
        val joinersApi = FakeJoinersApi(detailHandler = { joinerDetail(it) })
        var deletedPath: String? = null
        val uploadCount = AtomicInteger(0)
        val now = 1_767_000_000_000L
        val sender = SalesVisitQueueSender(
            queue, media, visitsApi,
            photoUploader = { _, bytes, _ ->
                uploadCount.incrementAndGet()
                assertEquals(3, bytes.size)
                SdkFileUploadResponse("file-99", "sha", "image/jpeg", 3)
            },
            activeEmployeeId = { "emp-1" },
            authHeadersProvider = { mapOf("Authorization" to "Bearer t") },
            sdkSessions = fakeSdkSessions(),
            stringsProvider = { SalesStrings.forLang("en").visits },
            clock = { now },
        )
        val vm = SalesJoinersViewModel(
            employeeId = "emp-1",
            permissions = listOf("sales.joiners.read", "sales.visits.read", "sales.visits.create"),
            joinersApi = joinersApi,
            visitsApi = visitsApi,
            authHeadersProvider = { mapOf("Authorization" to "Bearer t") },
            mediaStore = media,
            visitQueueStore = queue,
            visitQueueSender = sender,
            enqueueWorker = {},
            geoProvider = { GeoFix(28.6139, 77.2090, 10, now, "precise", false) },
            readPlainFile = { byteArrayOf(1, 2, 3) },
            deletePlainFile = { deletedPath = it },
            newIdempotencyKey = { "idem-1" },
            clock = { now },
        )

        vm.openDetail("agent-1")
        advanceUntilIdle()
        vm.openRecordVisit()
        advanceUntilIdle()
        vm.onVisitPhotoCaptured("/tmp/plain.jpg", "image/jpeg")
        advanceUntilIdle()
        assertEquals("/tmp/plain.jpg", deletedPath)
        val savedMediaKey = vm.state.value.visitForm!!.draft.photoMediaKey!!
        assertNotNull(media.getBytes("emp-1", savedMediaKey))

        vm.updateVisitDraft { it.copy(outcome = "follow_up", outcomeLabel = "Follow up", remarks = "Good shop") }
        vm.submitVisit()
        advanceUntilIdle()

        assertEquals(1, uploadCount.get())
        assertEquals(1, visitsApi.createCalls.size)
        assertEquals("idem-1", visitsApi.createCalls.single().first)
        assertEquals("file-99", visitsApi.createCalls.single().third.shopPhotoFileId)
        assertEquals(SalesJoinersScreenMode.DETAIL, vm.state.value.mode)
        // Photo deleted from phone after server confirmation.
        assertNull(media.getBytes("emp-1", savedMediaKey))
    }

    @Test
    fun offlineSaveRetrySameKeyAndProcessKillPreserveKeyAndCaptureTime() = runTest {
        val dir = Files.createTempDirectory("sales-v-offline").toFile()
        val now = 1_767_000_000_000L
        var currentNow = now
        val store1 = testSecureStore(dir)
        val media1 = SalesEncryptedMediaStore(store1)
        val queue1 = SalesVisitQueueStore(store1, media1) { currentNow }
        val photoKey = media1.putBytes("emp-1", byteArrayOf(9, 8, 7))
        val queued = queue1.enqueueNew(
            employeeId = "emp-1",
            draft = VisitFormDraft(
                subjectType = "joiner",
                subjectId = "agent-1",
                outcome = "follow_up",
                photoMediaKey = photoKey,
                latitude = 28.6,
                longitude = 77.2,
                accuracyM = 8,
                fixAtEpochMs = now,
                capturedAtEpochMs = now,
            ),
            idempotencyKey = "stable-key-123",
        )

        var attempts = 0
        val visitsApi = FakeVisitsApi { _, _, req ->
            attempts++
            if (attempts == 1) throw IOException("Connection lost after send")
            visitResponse(req)
        }
        val sender1 = SalesVisitQueueSender(
            queue1, media1, visitsApi,
            photoUploader = { _, _, _ -> SdkFileUploadResponse("file-abc", "sha", "image/jpeg", 3) },
            activeEmployeeId = { "emp-1" },
            authHeadersProvider = { mapOf("Authorization" to "Bearer t") },
            sdkSessions = fakeSdkSessions(),
            stringsProvider = { SalesStrings.forLang("en").visits },
            clock = { currentNow },
        )

        // First attempt: network lost after uploading photo.
        assertEquals(SalesVisitQueueSender.SendOneResult.RETRY, sender1.sendOne("emp-1", queued))
        assertEquals("stable-key-123", visitsApi.createCalls[0].first)
        assertEquals(now, visitsApi.createCalls[0].second.fixAtEpochMs)

        // Simulate app kill: recreate store, media store, and sender from disk 2 hours later.
        currentNow = now + 2 * 60 * 60 * 1000L
        val store2 = testSecureStore(dir)
        val media2 = SalesEncryptedMediaStore(store2)
        val queue2 = SalesVisitQueueStore(store2, media2) { currentNow }
        val sender2 = SalesVisitQueueSender(
            queue2, media2, visitsApi,
            photoUploader = { _, _, _ -> error("Photo already uploaded before app kill") },
            activeEmployeeId = { "emp-1" },
            authHeadersProvider = { mapOf("Authorization" to "Bearer t") },
            sdkSessions = fakeSdkSessions(),
            stringsProvider = { SalesStrings.forLang("en").visits },
            clock = { currentNow },
        )

        val drained = sender2.drainForOwner("emp-1")
        assertTrue(drained is VisitQueueDrainResult.Done && drained.sentCount == 1)
        assertEquals(2, visitsApi.createCalls.size)
        assertEquals("stable-key-123", visitsApi.createCalls[1].first)
        assertEquals(now, visitsApi.createCalls[1].second.fixAtEpochMs)
        assertNull(media2.getBytes("emp-1", photoKey))
    }

    @Test
    fun sevenDayExpiryKeepsVisitWithReasonUntilUserRemoves() = runTest {
        val dir = Files.createTempDirectory("sales-v-exp").toFile()
        val capturedAt = 1_767_000_000_000L
        val eightDaysLater = capturedAt + 8L * 24L * 60L * 60L * 1000L
        val store = testSecureStore(dir)
        val media = SalesEncryptedMediaStore(store)
        val queue = SalesVisitQueueStore(store, media) { capturedAt }
        val photoKey = media.putBytes("emp-1", byteArrayOf(1, 2))
        val queued = queue.enqueueNew(
            "emp-1",
            VisitFormDraft("joiner", "agent-1", outcome = "follow_up", photoMediaKey = photoKey, latitude = 28.6, longitude = 77.2, fixAtEpochMs = capturedAt, capturedAtEpochMs = capturedAt),
            "key-exp",
        )
        val visitsApi = FakeVisitsApi()
        val sender = SalesVisitQueueSender(
            queue, media, visitsApi,
            photoUploader = { _, _, _ -> SdkFileUploadResponse("f", "s", "image/jpeg", 2) },
            activeEmployeeId = { "emp-1" },
            authHeadersProvider = { mapOf("Authorization" to "Bearer t") },
            sdkSessions = fakeSdkSessions(),
            stringsProvider = { SalesStrings.forLang("en").visits },
            clock = { eightDaysLater },
        )

        assertEquals(SalesVisitQueueSender.SendOneResult.EXPIRED, sender.sendOne("emp-1", queued))
        assertEquals(0, visitsApi.createCalls.size)
        val stored = queue.get("emp-1", queued.localId)!!
        assertEquals(QueuedVisitState.EXPIRED, stored.state)
        assertEquals(SalesStrings.forLang("en").visits.visitExpiredReason, stored.errorMessage)

        // Never dropped silently on subsequent drains.
        assertEquals(VisitQueueDrainResult.Done(0, 0), sender.drainForOwner("emp-1"))
        assertNotNull(queue.get("emp-1", queued.localId))

        // Only removed when user acts.
        queue.remove("emp-1", queued.localId, deletePhoto = true)
        assertNull(queue.get("emp-1", queued.localId))
        assertNull(media.getBytes("emp-1", photoKey))
    }

    @Test
    fun refusedAfterRemapClosedLeadAndOutcomeRemovedStayWithReason() = runTest {
        val dir = Files.createTempDirectory("sales-v-ref").toFile()
        val now = 1_767_000_000_000L
        val store = testSecureStore(dir)
        val media = SalesEncryptedMediaStore(store)
        val queue = SalesVisitQueueStore(store, media) { now }
        val strings = SalesStrings.forLang("en").visits

        val cases = listOf(
            Triple("SALES_VISIT_NOT_FOUND", 404, null) to strings.refusedRemappedOrMissing,
            Triple("SALES_VISIT_SUBJECT_CLOSED", 409, null) to strings.refusedSubjectClosed,
            Triple("SALES_VISIT_TAIL_READ_ONLY", 403, null) to strings.refusedTailReadOnly,
            Triple("VALIDATION_ERROR", 422, buildJsonObject { put("outcome", JsonPrimitive("FIELD_VISIT_OUTCOME")) }) to strings.refusedOutcomeRemoved,
        )

        for ((idx, pair) in cases.withIndex()) {
            val (errSpec, expectedMsg) = pair
            val (code, status, fieldErrors) = errSpec
            val photoKey = media.putBytes("emp-1", byteArrayOf(1))
            val queued = queue.enqueueNew(
                "emp-1",
                VisitFormDraft("lead", "lead-$idx", outcome = "old", photoMediaKey = photoKey, latitude = 28.6, longitude = 77.2, fixAtEpochMs = now),
                "ref-key-$idx",
            )
            val sender = SalesVisitQueueSender(
                queue, media,
                FakeVisitsApi { _, _, _ ->
                    throw SalesLeadApiException(SessionAuthException(code, "refused", status = status), fieldErrors)
                },
                photoUploader = { _, _, _ -> SdkFileUploadResponse("f-$idx", "s", "image/jpeg", 1) },
                activeEmployeeId = { "emp-1" },
                authHeadersProvider = { mapOf("Authorization" to "Bearer t") },
                sdkSessions = fakeSdkSessions(),
                stringsProvider = { strings },
                clock = { now },
            )
            assertEquals(SalesVisitQueueSender.SendOneResult.REFUSED, sender.sendOne("emp-1", queued))
            val saved = queue.get("emp-1", queued.localId)!!
            assertEquals(QueuedVisitState.REFUSED, saved.state)
            assertEquals(expectedMsg, saved.errorMessage)
        }
    }

    @Test
    fun viewerWithoutCreatePermissionCannotOpenRecordVisit() = runTest {
        val dir = Files.createTempDirectory("sales-v-viewer").toFile()
        val store = testSecureStore(dir)
        val media = SalesEncryptedMediaStore(store)
        val queue = SalesVisitQueueStore(store, media)
        val visitsApi = FakeVisitsApi()
        val sender = SalesVisitQueueSender(
            queue, media, visitsApi,
            photoUploader = { _, _, _ -> SdkFileUploadResponse("f", "s", "image/jpeg", 1) },
            activeEmployeeId = { "emp-1" },
            authHeadersProvider = { mapOf("Authorization" to "Bearer t") },
            sdkSessions = fakeSdkSessions(),
            stringsProvider = { SalesStrings.forLang("en").visits },
        )
        val vm = SalesJoinersViewModel(
            employeeId = "emp-1",
            permissions = listOf("sales.joiners.read", "sales.visits.read"),
            joinersApi = FakeJoinersApi(detailHandler = { joinerDetail(it) }),
            visitsApi = visitsApi,
            authHeadersProvider = { mapOf("Authorization" to "Bearer t") },
            mediaStore = media,
            visitQueueStore = queue,
            visitQueueSender = sender,
            enqueueWorker = {},
            geoProvider = { GeoFix(28.6, 77.2, 10, 1000L, "precise", false) },
        )
        assertFalse(vm.canRecordVisit)
        vm.openDetail("agent-1")
        advanceUntilIdle()
        vm.openRecordVisit()
        assertEquals(SalesJoinersScreenMode.DETAIL, vm.state.value.mode)
        assertNull(vm.state.value.visitForm)
    }

    @Test
    fun userChangeNeverSendsEmployeeAVisitUnderEmployeeBSession() = runTest {
        val dir = Files.createTempDirectory("sales-v-user").toFile()
        val store = testSecureStore(dir)
        val media = SalesEncryptedMediaStore(store)
        val queue = SalesVisitQueueStore(store, media)
        val photoKey = media.putBytes("emp-A", byteArrayOf(1, 2))
        val queuedA = queue.enqueueNew(
            "emp-A",
            VisitFormDraft("joiner", "agent-1", outcome = "follow_up", photoMediaKey = photoKey, latitude = 28.6, longitude = 77.2, fixAtEpochMs = 1_767_000_000_000L),
            "key-A",
        )
        val visitsApi = FakeVisitsApi()
        val sender = SalesVisitQueueSender(
            queue, media, visitsApi,
            photoUploader = { _, _, _ -> SdkFileUploadResponse("f", "s", "image/jpeg", 2) },
            activeEmployeeId = { "emp-B" },
            authHeadersProvider = { mapOf("Authorization" to "Bearer B") },
            sdkSessions = fakeSdkSessions(),
            stringsProvider = { SalesStrings.forLang("en").visits },
        )

        assertTrue(queue.list("emp-B").isEmpty())
        assertEquals(SalesVisitQueueSender.SendOneResult.OWNER_CHANGED, sender.sendOne("emp-B", queuedA))
        assertEquals(VisitQueueDrainResult.OwnerNotSignedIn, sender.drainForOwner("emp-A"))
        assertEquals(0, visitsApi.createCalls.size)
        assertNotNull(queue.get("emp-A", queuedA.localId))
    }

    @Test
    fun mockLocationIsRefusedAndDoubleTapSubmitsOnce() = runTest {
        val dir = Files.createTempDirectory("sales-v-mock").toFile()
        val now = 1_767_000_000_000L
        val store = testSecureStore(dir)
        val media = SalesEncryptedMediaStore(store)
        val queue = SalesVisitQueueStore(store, media) { now }
        val visitsApi = FakeVisitsApi()
        var currentFix = GeoFix(28.6, 77.2, 10, now, "precise", mock = true)
        val sender = SalesVisitQueueSender(
            queue, media, visitsApi,
            photoUploader = { _, _, _ -> SdkFileUploadResponse("f", "s", "image/jpeg", 3) },
            activeEmployeeId = { "emp-1" },
            authHeadersProvider = { mapOf("Authorization" to "Bearer t") },
            sdkSessions = fakeSdkSessions(),
            stringsProvider = { SalesStrings.forLang("en").visits },
            clock = { now },
        )
        val vm = SalesJoinersViewModel(
            employeeId = "emp-1",
            permissions = listOf("sales.joiners.read", "sales.visits.read", "sales.visits.create"),
            joinersApi = FakeJoinersApi(detailHandler = { joinerDetail(it) }),
            visitsApi = visitsApi,
            authHeadersProvider = { mapOf("Authorization" to "Bearer t") },
            mediaStore = media,
            visitQueueStore = queue,
            visitQueueSender = sender,
            enqueueWorker = {},
            geoProvider = { currentFix },
            readPlainFile = { byteArrayOf(1, 2, 3) },
            deletePlainFile = {},
            clock = { now },
        )

        vm.openDetail("agent-1")
        advanceUntilIdle()
        vm.openRecordVisit()
        advanceUntilIdle()
        vm.onVisitPhotoCaptured("/tmp/p.jpg", "image/jpeg")
        advanceUntilIdle()
        vm.updateVisitDraft { it.copy(outcome = "follow_up") }

        // Mock location must be refused without sending.
        assertEquals(SalesStrings.forLang("en").visits.mockLocationError, vm.state.value.visitForm!!.locationNotice)
        vm.submitVisit()
        advanceUntilIdle()
        assertEquals(0, visitsApi.createCalls.size)

        // Real location fixed -> double tap sends only once.
        currentFix = GeoFix(28.6, 77.2, 10, now, "precise", mock = false)
        vm.retryVisitLocation()
        advanceUntilIdle()
        vm.submitVisit()
        vm.submitVisit()
        advanceUntilIdle()
        assertEquals(1, visitsApi.createCalls.size)
    }

    @Test
    fun englishAndHindiStringsCompleteAndRedactedToString() {
        for (lang in listOf("en", "hi")) {
            val s = SalesStrings.forLang(lang)
            val j = s.joiners
            val v = s.visits
            assertTrue(j.menuTitle.isNotBlank())
            assertTrue(j.detailTitle.isNotBlank())
            assertTrue(j.statusActive.isNotBlank())
            assertTrue(j.statusBlocked.isNotBlank())
            assertTrue(j.blockedBanner.isNotBlank())
            assertTrue(j.actionWhatsApp.isNotBlank())
            assertTrue(j.actionOpenMap.isNotBlank())
            assertTrue(v.recordVisitButton.isNotBlank())
            assertTrue(v.visitExpiredReason.isNotBlank())
            assertTrue(v.refusedRemappedOrMissing.isNotBlank())
            assertTrue(v.refusedSubjectClosed.isNotBlank())
            assertTrue(v.refusedTailReadOnly.isNotBlank())
            assertTrue(v.refusedOutcomeRemoved.isNotBlank())
            assertTrue(v.distanceFromShop(42).contains("42"))
        }

        val draft = VisitFormDraft(
            subjectType = "joiner",
            subjectId = "agent-1",
            remarks = "private remark",
            latitude = 28.6139,
            longitude = 77.2090,
            photoMediaKey = "secret-media-key",
        )
        val text = draft.toString()
        assertFalse(text.contains("private remark"))
        assertFalse(text.contains("28.6139"))
        assertFalse(text.contains("secret-media-key"))
    }

    // ---- Review fix regression tests ----

    @Test
    fun fix1_nextVisitDateWithoutTimeDefaultsTo1000IstAndTimeOnlyErrors() {
        val strings = SalesStrings.forLang("en").visits
        val dateOnlyDraft = VisitFormDraft(
            subjectType = "joiner",
            subjectId = "a1",
            outcome = "follow_up",
            photoMediaKey = "p1",
            latitude = 28.6,
            longitude = 77.2,
            fixAtEpochMs = 1000L,
            nextVisitDate = "2027-01-10",
            nextVisitTime = "",
        )
        assertTrue(SalesVisitValidation.validate(dateOnlyDraft, strings).isEmpty())
        val req = SalesVisitQueueSender.buildCreateRequest(dateOnlyDraft, "file-1")
        assertEquals(SalesDateTime.istDateTimeToIsoUtc("2027-01-10", "10:00"), req.nextVisitAt)

        val timeOnlyDraft = dateOnlyDraft.copy(nextVisitDate = "", nextVisitTime = "14:30")
        assertTrue(SalesVisitValidation.validate(timeOnlyDraft, strings).containsKey("nextVisitAt"))
    }

    @Test
    fun fix2_removingVisitDuringPhotoUploadStopsBeforeCreateAndNeverResurrects() = runTest {
        val dir = Files.createTempDirectory("sales-fix2").toFile()
        val now = 1_767_000_000_000L
        val store = testSecureStore(dir)
        val media = SalesEncryptedMediaStore(store)
        val queue = SalesVisitQueueStore(store, media) { now }
        val photoKey = media.putBytes("emp-1", byteArrayOf(1, 2, 3))
        val queued = queue.enqueueNew(
            "emp-1",
            VisitFormDraft("joiner", "a1", outcome = "follow_up", photoMediaKey = photoKey, latitude = 28.6, longitude = 77.2, fixAtEpochMs = now),
            "k-fix2",
        )
        val visitsApi = FakeVisitsApi()
        val sender = SalesVisitQueueSender(
            queue, media, visitsApi,
            photoUploader = { _, _, _ ->
                // User removes the visit while photo upload is in flight.
                queue.remove("emp-1", queued.localId, deletePhoto = true)
                SdkFileUploadResponse("file-late", "sha", "image/jpeg", 3)
            },
            activeEmployeeId = { "emp-1" },
            authHeadersProvider = { mapOf("Authorization" to "Bearer t") },
            sdkSessions = fakeSdkSessions(),
            stringsProvider = { SalesStrings.forLang("en").visits },
            clock = { now },
        )

        val result = sender.sendOne("emp-1", queued)
        assertEquals(SalesVisitQueueSender.SendOneResult.SKIPPED, result)
        assertEquals(0, visitsApi.createCalls.size)
        assertNull(queue.get("emp-1", queued.localId))
        assertNull(media.getBytes("emp-1", photoKey))
    }

    @Test
    fun fix3_lateDetailSearchAndLoadMoreResponsesAreIgnored() = runTest {
        val dir = Files.createTempDirectory("sales-fix3").toFile()
        val store = testSecureStore(dir)
        val media = SalesEncryptedMediaStore(store)
        val queue = SalesVisitQueueStore(store, media)
        val detailDeferreds = mutableMapOf(
            "A" to kotlinx.coroutines.CompletableDeferred<FieldJoinersDetailResponse>(),
            "B" to kotlinx.coroutines.CompletableDeferred<FieldJoinersDetailResponse>(),
        )
        val searchDeferred = kotlinx.coroutines.CompletableDeferred<FieldJoinersSearchResponse>()
        val clearDeferred = kotlinx.coroutines.CompletableDeferred<FieldJoinersListResponse>()
        val loadMoreDeferred = kotlinx.coroutines.CompletableDeferred<FieldJoinersListResponse>()
        var listCall = 0

        val joinersApi = object : SalesJoinersApi {
            override suspend fun list(headers: Map<String, String>, ownerId: String?, fromDate: String?, toDate: String?, cursor: String?, limit: Int): FieldJoinersListResponse {
                listCall++
                return when {
                    cursor != null -> loadMoreDeferred.await()
                    listCall == 1 -> FieldJoinersListResponse(1, "cur-2", listOf(joinerRow("a1")))
                    else -> clearDeferred.await()
                }
            }
            override suspend fun search(headers: Map<String, String>, request: FieldJoinersSearchRequest): FieldJoinersSearchResponse =
                searchDeferred.await()
            override suspend fun detail(headers: Map<String, String>, agentId: String): FieldJoinersDetailResponse =
                detailDeferreds.getOrPut(agentId) { kotlinx.coroutines.CompletableDeferred() }.await()
        }
        val visitsApi = FakeVisitsApi()
        val sender = SalesVisitQueueSender(
            queue, media, visitsApi,
            photoUploader = { _, _, _ -> SdkFileUploadResponse("f", "s", "image/jpeg", 1) },
            activeEmployeeId = { "emp-1" },
            authHeadersProvider = { mapOf("Authorization" to "Bearer t") },
            sdkSessions = fakeSdkSessions(),
            stringsProvider = { SalesStrings.forLang("en").visits },
        )
        val vm = SalesJoinersViewModel(
            employeeId = "emp-1",
            permissions = listOf("sales.joiners.read", "sales.visits.read"),
            joinersApi = joinersApi,
            visitsApi = visitsApi,
            authHeadersProvider = { mapOf("Authorization" to "Bearer t") },
            mediaStore = media,
            visitQueueStore = queue,
            visitQueueSender = sender,
            enqueueWorker = {},
            geoProvider = { GeoFix(28.6, 77.2, 10, 1000L, "precise", false) },
        )

        // Open A, open B, then A answers -> B's screen shows nothing of A.
        vm.openDetail("A")
        vm.openDetail("B")
        detailDeferreds["B"]!!.complete(joinerDetail("B"))
        advanceUntilIdle()
        assertEquals("B", vm.state.value.detail?.agentId)
        detailDeferreds["A"]!!.complete(joinerDetail("A"))
        advanceUntilIdle()
        assertEquals("B", vm.state.value.detail?.agentId)

        // Slow loadMore followed by cleared/new list -> new list wins.
        vm.backFromDetail()
        vm.loadList(reset = true)
        advanceUntilIdle()
        vm.loadList(reset = false) // slow loadMore
        vm.updateSearchInput("seema")
        vm.runSearch() // slow search
        vm.clearSearch() // newest
        clearDeferred.complete(FieldJoinersListResponse(1, null, listOf(joinerRow("fresh"))))
        advanceUntilIdle()
        assertEquals(listOf("fresh"), vm.state.value.items.map { it.agentId })

        loadMoreDeferred.complete(FieldJoinersListResponse(1, null, listOf(joinerRow("stale-more"))))
        searchDeferred.complete(FieldJoinersSearchResponse(1, null, listOf(searchRow("stale-search"))))
        advanceUntilIdle()
        assertEquals(listOf("fresh"), vm.state.value.items.map { it.agentId })
    }

    @Test
    fun fix4_cachedOutcomesWorkOfflineAndOfflineDetailStillOpensRecordVisit() = runTest {
        val dir = Files.createTempDirectory("sales-fix4").toFile()
        val store = testSecureStore(dir)
        val media = SalesEncryptedMediaStore(store)
        val queue = SalesVisitQueueStore(store, media)
        val cache = SalesVisitOptionsCache(store)
        var online = true

        val visitsApi = object : SalesVisitsApi {
            override suspend fun options(headers: Map<String, String>): FieldVisitsOptionsResponse {
                if (!online) throw IOException("offline")
                return FieldVisitsOptionsResponse(listOf(FieldVisitsOptionsResponseOutcomesItem("follow_up", "Follow up", 1)))
            }
            override suspend fun list(headers: Map<String, String>, subjectType: String, subjectId: String, cursor: String?, limit: Int) =
                FieldVisitsListResponse(20, null, emptyList())
            override suspend fun create(headers: Map<String, String>, idempotencyKey: String, geoFix: GeoFix, request: FieldVisitsCreateRequest) =
                visitResponse(request)
            override suspend fun photoBytes(headers: Map<String, String>, visitId: String): ByteArray? = null
        }
        val joinersApi = FakeJoinersApi(
            listHandler = { FieldJoinersListResponse(1, null, listOf(joinerRow("a-off"))) },
            detailHandler = { if (online) joinerDetail(it) else throw IOException("offline") },
        )
        val sender = SalesVisitQueueSender(
            queue, media, visitsApi,
            photoUploader = { _, _, _ -> SdkFileUploadResponse("f", "s", "image/jpeg", 1) },
            activeEmployeeId = { "emp-1" },
            authHeadersProvider = { mapOf("Authorization" to "Bearer t") },
            sdkSessions = fakeSdkSessions(),
            stringsProvider = { SalesStrings.forLang("en").visits },
        )
        val vm = SalesJoinersViewModel(
            employeeId = "emp-1",
            permissions = listOf("sales.joiners.read", "sales.visits.read", "sales.visits.create"),
            joinersApi = joinersApi,
            visitsApi = visitsApi,
            authHeadersProvider = { mapOf("Authorization" to "Bearer t") },
            mediaStore = media,
            visitQueueStore = queue,
            visitQueueSender = sender,
            visitOptionsCache = cache,
            enqueueWorker = {},
            geoProvider = { GeoFix(28.6, 77.2, 10, 1000L, "precise", false) },
        )

        // Fetch list online so selectedRow is cached, then fetch outcomes once online.
        vm.start()
        advanceUntilIdle()
        vm.openDetail("a-off")
        advanceUntilIdle()
        vm.openRecordVisit()
        advanceUntilIdle()
        assertEquals(1, vm.state.value.visitForm!!.outcomes.size)

        // Now go offline: detail fails, yet Record visit opens using tapped row and cached outcomes!
        online = false
        vm.confirmDiscardVisitForm()
        vm.openDetail("a-off")
        advanceUntilIdle()
        assertNotNull(vm.state.value.detailError)
        assertNull(vm.state.value.detail)
        vm.openRecordVisit()
        advanceUntilIdle()
        assertEquals(SalesJoinersScreenMode.RECORD_VISIT, vm.state.value.mode)
        assertEquals("a-off", vm.state.value.visitForm!!.draft.subjectId)
        assertEquals("Seema Telecom", vm.state.value.visitForm!!.draft.subjectLabel)
        assertEquals(1, vm.state.value.visitForm!!.outcomes.size)
        assertNull(vm.state.value.visitForm!!.outcomesError)

        // Without cache and offline, show clear message that list is needed once online.
        val emptyCacheStore = testSecureStore(Files.createTempDirectory("sales-fix4-empty").toFile())
        val emptyCache = SalesVisitOptionsCache(emptyCacheStore)
        val vmNoCache = SalesJoinersViewModel(
            employeeId = "emp-1",
            permissions = listOf("sales.joiners.read", "sales.visits.create"),
            joinersApi = joinersApi,
            visitsApi = visitsApi,
            authHeadersProvider = { mapOf("Authorization" to "Bearer t") },
            mediaStore = media,
            visitQueueStore = queue,
            visitQueueSender = sender,
            visitOptionsCache = emptyCache,
            enqueueWorker = {},
            geoProvider = { GeoFix(28.6, 77.2, 10, 1000L, "precise", false) },
        )
        vmNoCache.start()
        advanceUntilIdle()
        vmNoCache.openDetail("a-off")
        advanceUntilIdle()
        vmNoCache.openRecordVisit()
        advanceUntilIdle()
        assertEquals(SalesStrings.forLang("en").visits.outcomesOfflineNeedOnce, vmNoCache.state.value.visitForm!!.outcomesError)
    }

    @Test
    fun fix5_secondPhotoOrDiscardBeforeLocationNeverOrphansFile() = runTest {
        val dir = Files.createTempDirectory("sales-fix5").toFile()
        val store = testSecureStore(dir)
        val media = SalesEncryptedMediaStore(store)
        val queue = SalesVisitQueueStore(store, media)
        val geo1 = kotlinx.coroutines.CompletableDeferred<GeoFix?>()
        val geo2 = kotlinx.coroutines.CompletableDeferred<GeoFix?>()
        var captureCount = 0
        val sender = SalesVisitQueueSender(
            queue, media, FakeVisitsApi(),
            photoUploader = { _, _, _ -> SdkFileUploadResponse("f", "s", "image/jpeg", 1) },
            activeEmployeeId = { "emp-1" },
            authHeadersProvider = { mapOf("Authorization" to "Bearer t") },
            sdkSessions = fakeSdkSessions(),
            stringsProvider = { SalesStrings.forLang("en").visits },
        )
        val vm = SalesJoinersViewModel(
            employeeId = "emp-1",
            permissions = listOf("sales.joiners.read", "sales.visits.create"),
            joinersApi = FakeJoinersApi(detailHandler = { joinerDetail(it) }),
            visitsApi = FakeVisitsApi(),
            authHeadersProvider = { mapOf("Authorization" to "Bearer t") },
            mediaStore = media,
            visitQueueStore = queue,
            visitQueueSender = sender,
            enqueueWorker = {},
            geoProvider = { if (++captureCount == 1) geo1.await() else geo2.await() },
            readPlainFile = { byteArrayOf(1, 2, 3) },
            deletePlainFile = {},
        )

        vm.openDetail("a1")
        advanceUntilIdle()
        vm.openRecordVisit()
        advanceUntilIdle()

        vm.onVisitPhotoCaptured("/p1.jpg", "image/jpeg")
        val key1 = vm.state.value.visitForm!!.draft.photoMediaKey!!
        assertNotNull(media.getBytes("emp-1", key1))

        // Second photo taken before first location arrives -> key1 deleted, key2 stored immediately.
        vm.onVisitPhotoCaptured("/p2.jpg", "image/jpeg")
        val key2 = vm.state.value.visitForm!!.draft.photoMediaKey!!
        assertNull(media.getBytes("emp-1", key1))
        assertNotNull(media.getBytes("emp-1", key2))

        // First (stale) location completes -> ignored because photoMediaKey is now key2.
        geo1.complete(GeoFix(11.1, 22.2, 5, 1000L, "precise", false))
        advanceUntilIdle()
        assertNull(vm.state.value.visitForm!!.draft.latitude)

        // Discard before geo2 completes -> key2 deleted, no orphan.
        vm.confirmDiscardVisitForm()
        assertNull(media.getBytes("emp-1", key2))
        geo2.complete(GeoFix(33.3, 44.4, 5, 2000L, "precise", false))
        advanceUntilIdle()
        assertNull(vm.state.value.visitForm)
    }

    @Test
    fun fix6_and_fix7_and_small_skippedOwnerChangedExpiredAttemptedAndSingleHistoryLoad() = runTest {
        val dir = Files.createTempDirectory("sales-fix67").toFile()
        val capturedAt = 1_767_000_000_000L
        val eightDaysLater = capturedAt + 8L * 24L * 60L * 60L * 1000L
        val store = testSecureStore(dir)
        val media = SalesEncryptedMediaStore(store)
        val queue = SalesVisitQueueStore(store, media) { capturedAt }

        // Fix 7: expired visit with attempts > 0 warns to check history first.
        val pk = media.putBytes("emp-1", byteArrayOf(1))
        val attemptedExpired = queue.enqueueNew(
            "emp-1",
            VisitFormDraft("joiner", "a1", outcome = "follow_up", photoMediaKey = pk, latitude = 28.6, longitude = 77.2, fixAtEpochMs = capturedAt, capturedAtEpochMs = capturedAt),
            "k-exp-att",
        ).copy(attempts = 1)
        queue.upsert(attemptedExpired)
        val expSender = SalesVisitQueueSender(
            queue, media, FakeVisitsApi(),
            photoUploader = { _, _, _ -> SdkFileUploadResponse("f", "s", "image/jpeg", 1) },
            activeEmployeeId = { "emp-1" },
            authHeadersProvider = { mapOf("Authorization" to "Bearer t") },
            sdkSessions = fakeSdkSessions(),
            stringsProvider = { SalesStrings.forLang("en").visits },
            clock = { eightDaysLater },
        )
        assertEquals(SalesVisitQueueSender.SendOneResult.EXPIRED, expSender.sendOne("emp-1", attemptedExpired))
        assertEquals(SalesStrings.forLang("en").visits.visitExpiredAttemptedReason, queue.get("emp-1", attemptedExpired.localId)!!.errorMessage)
        assertTrue(SalesStrings.forLang("hi").visits.visitExpiredAttemptedReason.isNotBlank())

        // Fix 6: OWNER_CHANGED closes form.
        val otherSender = SalesVisitQueueSender(
            queue, media, FakeVisitsApi(),
            photoUploader = { _, _, _ -> SdkFileUploadResponse("f", "s", "image/jpeg", 1) },
            activeEmployeeId = { "emp-OTHER" },
            authHeadersProvider = { mapOf("Authorization" to "Bearer t") },
            sdkSessions = fakeSdkSessions(),
            stringsProvider = { SalesStrings.forLang("en").visits },
            clock = { capturedAt },
        )
        val vmOwner = SalesJoinersViewModel(
            employeeId = "emp-1",
            permissions = listOf("sales.joiners.read", "sales.visits.create"),
            joinersApi = FakeJoinersApi(detailHandler = { joinerDetail(it) }),
            visitsApi = FakeVisitsApi(),
            authHeadersProvider = { mapOf("Authorization" to "Bearer t") },
            mediaStore = media,
            visitQueueStore = queue,
            visitQueueSender = otherSender,
            enqueueWorker = {},
            geoProvider = { GeoFix(28.6, 77.2, 10, capturedAt, "precise", false) },
            readPlainFile = { byteArrayOf(1, 2) },
            deletePlainFile = {},
            clock = { capturedAt },
        )
        vmOwner.openDetail("a1")
        advanceUntilIdle()
        vmOwner.openRecordVisit()
        advanceUntilIdle()
        vmOwner.onVisitPhotoCaptured("/p.jpg", "image/jpeg")
        advanceUntilIdle()
        vmOwner.updateVisitDraft { it.copy(outcome = "follow_up") }
        vmOwner.submitVisit()
        advanceUntilIdle()
        assertEquals(SalesJoinersScreenMode.DETAIL, vmOwner.state.value.mode)
        assertNull(vmOwner.state.value.visitForm)

        // Small: after successful visit on agent, listVisits is called ONCE (via openDetail), not twice.
        val listCalls = AtomicInteger(0)
        val countingVisitsApi = object : SalesVisitsApi {
            override suspend fun options(headers: Map<String, String>) =
                FieldVisitsOptionsResponse(listOf(FieldVisitsOptionsResponseOutcomesItem("follow_up", "Follow up", 1)))
            override suspend fun list(headers: Map<String, String>, subjectType: String, subjectId: String, cursor: String?, limit: Int): FieldVisitsListResponse {
                listCalls.incrementAndGet()
                return FieldVisitsListResponse(20, null, emptyList())
            }
            override suspend fun create(headers: Map<String, String>, idempotencyKey: String, geoFix: GeoFix, request: FieldVisitsCreateRequest) =
                visitResponse(request)
            override suspend fun photoBytes(headers: Map<String, String>, visitId: String): ByteArray? = null
        }
        val okSender = SalesVisitQueueSender(
            queue, media, countingVisitsApi,
            photoUploader = { _, _, _ -> SdkFileUploadResponse("f-ok", "s", "image/jpeg", 2) },
            activeEmployeeId = { "emp-1" },
            authHeadersProvider = { mapOf("Authorization" to "Bearer t") },
            sdkSessions = fakeSdkSessions(),
            stringsProvider = { SalesStrings.forLang("en").visits },
            clock = { capturedAt },
        )
        val vmCount = SalesJoinersViewModel(
            employeeId = "emp-1",
            permissions = listOf("sales.joiners.read", "sales.visits.read", "sales.visits.create"),
            joinersApi = FakeJoinersApi(detailHandler = { joinerDetail(it) }),
            visitsApi = countingVisitsApi,
            authHeadersProvider = { mapOf("Authorization" to "Bearer t") },
            mediaStore = media,
            visitQueueStore = queue,
            visitQueueSender = okSender,
            enqueueWorker = {},
            geoProvider = { GeoFix(28.6, 77.2, 10, capturedAt, "precise", false) },
            readPlainFile = { byteArrayOf(1, 2) },
            deletePlainFile = {},
            clock = { capturedAt },
        )
        vmCount.openDetail("a1")
        advanceUntilIdle()
        listCalls.set(0)
        vmCount.openRecordVisit()
        advanceUntilIdle()
        vmCount.onVisitPhotoCaptured("/p.jpg", "image/jpeg")
        advanceUntilIdle()
        vmCount.updateVisitDraft { it.copy(outcome = "follow_up") }
        vmCount.submitVisit()
        advanceUntilIdle()
        assertEquals(1, listCalls.get())
    }
}
