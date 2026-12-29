package com.application.rdsales

import com.application.rdsales.api.generated.FieldOverdueCaptureVisitRequest
import com.application.rdsales.api.generated.FieldOverdueSearchRequest
import dev.rd.kit.core.http.GeoFix
import dev.rd.kit.core.http.RawHttpResponse
import java.io.IOException
import java.nio.file.Files
import kotlinx.coroutines.CompletableDeferred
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
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class SalesOverdueTest {
    private val now = 1_767_000_000_000L

    @Before
    fun setup() = Dispatchers.setMain(StandardTestDispatcher())

    @After
    fun tearDown() = Dispatchers.resetMain()

    private fun summary(id: String, listed: Boolean = true) =
        """"id":"$id","loanId":"LN-$id","customerName":"Seema Devi","customerMobileMasked":"******5566","shopName":null,"customerType":"agent","ownerEmployeeId":"owner-1","ownerName":"Asha","ownerEmployeeCode":"E1","dpd":12,"overdueAmountPaise":1250050,"ediPaise":null,"disbursalDate":null,"asOfDate":"2026-12-28","listed":$listed"""

    private fun detail(id: String, canRecord: Boolean = true, listed: Boolean = true) =
        """{${summary(id, listed)},"latitude":null,"longitude":null,"canRecordVisit":$canRecord,"customerMobile":${if (canRecord) "\"9876505566\"" else "null"},"alternateMobile":null,"shopAddress":"45 Station Road","pincode":"110001","agentCode":null,"lender":null,"loanAmountPaise":null,"lastPaymentDate":null}"""

    private val saved =
        """{"id":"rec-1","interactionType":"visit","employeeName":"Asha","employeeCode":"E1","outcome":"paid","outcomeLabel":"Paid","remarks":null,"nextVisitAt":null,"paymentMade":true,"paymentAmountPaise":125050,"nonPaymentReason":null,"nonPaymentReasonLabel":null,"hasPaymentProof":true,"hasShopPhoto":true,"shopAddress":null,"pincode":null,"alternateMobile":null,"latitude":28.6,"longitude":77.2,"accuracyM":10.0,"locationFixAt":null,"distanceM":null,"createdAt":"2026-12-29T05:35:00Z"}"""

    private val options =
        """{"outcomes":[{"value":"promise_to_pay","label":"Promise","sort":1,"requiresNextDate":true},{"value":"paid","label":"Paid","sort":2,"requiresNextDate":false}],"nonPaymentReasons":[{"value":"other","label":"Other","sort":1,"requiresNextDate":false}]}"""

    /** The app's own API, queue and view model over a scripted server. */
    private inner class Rig(
        permissions: List<String> = listOf("sales.overdue.read", "sales.overdue.capture"),
        var geo: suspend () -> GeoFix? = { GeoFix(28.6, 77.2, 10, now, "precise", false) },
        var respond: suspend (RecordingFieldTransport.RecordedCall) -> RawHttpResponse? = { null },
    ) {
        val transport = RecordingFieldTransport { call ->
            respond(call) ?: when {
                call.path.endsWith("/options") -> okResponse(options)
                call.path.contains("/history") -> okResponse("""{"limit":20,"nextCursor":null,"items":[],"figureHistory":[]}""")
                call.method == "POST" && call.path.endsWith("/search") -> okResponse("""{"limit":20,"nextCursor":null,"items":[{${summary("s1")}}]}""")
                call.method == "POST" -> okResponse(saved)
                call.path.contains("/v1/?") -> okResponse("""{"limit":20,"nextCursor":null,"items":[{${summary("l1")}}]}""")
                else -> okResponse(detail(call.path.substringAfterLast('/')))
            }
        }
        val store = testSecureStore(Files.createTempDirectory("sales-overdue").toFile())
        val media = SalesEncryptedMediaStore(store)
        val queue = SalesVisitQueueStore(store, media) { now }
        val uploads = mutableListOf<Int>()
        val scheduled = mutableListOf<String>()
        val api = DefaultSalesOverdueApi { transport }
        private val headers = mapOf("Authorization" to "Bearer t")
        val sender = SalesVisitQueueSender(
            queue, media, DefaultSalesVisitsApi { transport },
            photoUploader = { _, bytes, _ ->
                uploads += bytes.size
                SdkFileUploadResponse("file-${bytes.size}", "sha", "image/jpeg", bytes.size.toLong())
            },
            activeEmployeeId = { "emp-1" },
            authHeadersProvider = { headers },
            sdkSessions = SalesSdkSessionManager(
                mintSession = { FieldSdkSessionDto(token = "sdk", expiresIn = 3600L, expiresAt = "2099-01-01T00:00:00Z", trackingIntervalMinutes = 5, trackingEndTime = "20:00") },
            ),
            stringsProvider = { SalesStrings.forLang("en").visits },
            clock = { now },
            overdueApi = api,
            overdueStringsProvider = { records },
        )
        val vm = SalesOverdueViewModel(
            employeeId = "emp-1",
            permissions = permissions,
            api = api,
            authHeadersProvider = { headers },
            mediaStore = media,
            queueStore = queue,
            queueSender = sender,
            optionsCache = SalesOverdueOptionsCache(store),
            enqueueWorker = { scheduled += it },
            geoProvider = { geo() },
            // The path gives the photo size, so a test can tell the two photos apart.
            readPlainFile = { ByteArray(it.toInt()) { 1 } },
            deletePlainFile = {},
            newIdempotencyKey = { "key-1" },
            clock = { now },
        )
        val state get() = vm.state.value
        val captures get() = transport.calls.filter { it.path.endsWith("/visit") || it.path.endsWith("/call") }
    }

    private val records = overdueRecordStrings("en", SalesStrings.forLang("en").visits)
    private val offline: RawHttpResponse get() = throw IOException("no network")

    private val unpaid: (VisitFormDraft) -> VisitFormDraft =
        { it.copy(outcome = "paid", paymentMade = false, nonPaymentReason = "other", remarks = "Shop closed") }

    @Test
    fun moneyIsParsedAndShownExactly() {
        assertEquals(125050L, SalesMoney.parseRupeesToPaise("1250.5"))
        assertEquals(125005L, SalesMoney.parseRupeesToPaise(" 1250.05 "))
        listOf("", "0", "0.00", "-5", "1,250", "12.345", "1e5", "abc", "1234567890").forEach {
            assertNull(it, SalesMoney.parseRupeesToPaise(it))
        }
        assertEquals("₹0.05", SalesMoney.format(5))
        assertEquals("₹999.00", SalesMoney.format(99_900))
        assertEquals("₹1,23,45,678.90", SalesMoney.format(1_234_567_890))
    }

    @Test
    fun filtersAreCheckedBeforeTheyAreSent() {
        assertTrue(OverdueFilters(minDpd = "1", maxDpd = "30", disbursalMonth = "2026-08", notContactedSince = "2026-12-01").isValid())
        listOf(
            OverdueFilters(minDpd = "30", maxDpd = "1"),
            OverdueFilters(minDpd = "x"),
            OverdueFilters(disbursalMonth = "2026-13"),
            OverdueFilters(notContactedSince = "2026-02-30"),
        ).forEach { assertFalse(it.toString(), it.isValid()) }
    }

    @Test
    fun filtersGoInTheUrlAndASearchNeverDoes() = runTest {
        val rig = Rig()
        rig.vm.updateFilters(OverdueFilters(minDpd = "5", disbursalMonth = "2026-08"))
        rig.vm.applyFilters()
        advanceUntilIdle()
        assertEquals("/field/overdue/v1/?minDpd=5&disbursalMonth=2026-08&limit=20", rig.transport.calls.single().path)

        rig.vm.updateSearch("9876505566")
        rig.vm.runSearch()
        advanceUntilIdle()
        val search = rig.transport.calls.last()
        assertEquals("/field/overdue/v1/search", search.path)
        val body = dev.rd.session.SessionJson.decodeFromString<FieldOverdueSearchRequest>(search.body!!)
        assertEquals("9876505566", body.query)
        assertEquals(5L, body.minDpd)
        assertEquals(listOf("s1"), rig.state.items.map { it.id })
        assertTrue(rig.transport.calls.none { "9876505566" in it.path })
    }

    @Test
    fun aLateListAnswerIsIgnoredAndPagesDoNotRepeatRows() = runTest {
        val slow = CompletableDeferred<Unit>()
        val rig = Rig()
        rig.respond = { call ->
            when {
                call.path.contains("minDpd=9") -> null
                call.path.contains("cursor=c2") -> okResponse("""{"limit":20,"nextCursor":null,"items":[{${summary("a")}},{${summary("b")}}]}""")
                call.path.contains("minDpd=1") -> {
                    slow.await()
                    okResponse("""{"limit":20,"nextCursor":null,"items":[{${summary("late")}}]}""")
                }
                else -> okResponse("""{"limit":20,"nextCursor":"c2","items":[{${summary("a")}}]}""")
            }
        }
        rig.vm.updateFilters(OverdueFilters(minDpd = "1"))
        rig.vm.applyFilters()
        advanceUntilIdle()
        rig.vm.clearFilters()
        advanceUntilIdle()
        slow.complete(Unit)
        advanceUntilIdle()
        assertEquals(listOf("a"), rig.state.items.map { it.id })
        rig.vm.loadList(more = true)
        advanceUntilIdle()
        assertEquals(listOf("a", "b"), rig.state.items.map { it.id })
        assertNull(rig.state.nextCursor)
    }

    @Test
    fun aVisitSendsShopPhotoProofAndOwnerAndLeavesNothingBehind() = runTest {
        val rig = Rig()
        rig.vm.openDetail("l1")
        advanceUntilIdle()
        rig.vm.openRecord(call = false)
        advanceUntilIdle()
        assertNull("no location before the photo", rig.state.form!!.draft.latitude)
        rig.vm.onPhotoCaptured("3", "image/jpeg", proof = false)
        advanceUntilIdle()
        rig.vm.updateDraft {
            it.copy(
                outcome = "paid", paymentMade = true, paymentAmount = "1250.50",
                // Typed before the answer changed to yes: must not be sent.
                nonPaymentReason = "other", shopAddress = " New road ", pincode = "110002", alternateMobile = "9876500001",
            )
        }
        rig.vm.onPhotoCaptured("5", "image/png", proof = true)
        val shopKey = rig.state.form!!.draft.photoMediaKey!!
        val proofKey = rig.state.form!!.draft.proofMediaKey!!
        rig.vm.submit()
        rig.vm.submit()
        advanceUntilIdle()

        val sent = rig.captures.single()
        assertEquals("/field/overdue/v1/l1/visit", sent.path)
        assertEquals("key-1", sent.headers["Idempotency-Key"])
        assertNotNull(sent.headers["X-Geo"])
        assertEquals(
            FieldOverdueCaptureVisitRequest(
                ownerId = "owner-1", outcome = "paid", paymentMade = true, paymentAmountPaise = 125050,
                paymentProofFileId = "file-5", shopPhotoFileId = "file-3", shopAddress = "New road",
                pincode = "110002", alternateMobile = "9876500001",
            ),
            dev.rd.session.SessionJson.decodeFromString<FieldOverdueCaptureVisitRequest>(sent.body!!),
        )
        assertEquals(listOf(3, 5), rig.uploads)
        assertNull(rig.media.getBytes("emp-1", shopKey))
        assertNull(rig.media.getBytes("emp-1", proofKey))
        val kept = rig.queue.list("emp-1").single().draft
        assertEquals(listOf("", "", "", "", null, null), listOf(kept.paymentAmount, kept.shopAddress, kept.alternateMobile, kept.remarks, kept.paymentMade, kept.latitude))
        assertEquals(SalesOverdueScreenMode.DETAIL, rig.state.mode)
        assertEquals(records.visitSavedSuccess, rig.state.bannerMessage)
    }

    @Test
    fun aLostAnswerIsRetriedWithTheSameKeyBodyLocationAndPhotos() = runTest {
        val rig = Rig()
        var lost = true
        rig.respond = { call -> if (call.path.endsWith("/visit") && lost) offline else null }
        rig.vm.openDetail("l1")
        advanceUntilIdle()
        rig.vm.openRecord(call = false)
        rig.vm.onPhotoCaptured("3", "image/jpeg", proof = false)
        advanceUntilIdle()
        rig.vm.updateDraft { it.copy(outcome = "paid", paymentMade = true, paymentAmount = "10") }
        rig.vm.onPhotoCaptured("5", "image/jpeg", proof = true)
        rig.vm.submit()
        advanceUntilIdle()
        assertEquals(records.visitQueuedMessage, rig.state.bannerMessage)
        assertEquals(listOf("emp-1"), rig.scheduled)
        assertEquals(1, rig.state.queued.size)

        lost = false
        rig.geo = { GeoFix(1.0, 1.0, 1, now + 1, "precise", false) }
        assertEquals(VisitQueueDrainResult.Done(1, 0), rig.sender.drainForOwner("emp-1"))
        val (first, second) = rig.captures
        assertEquals(first.body, second.body)
        assertEquals("key-1", second.headers["Idempotency-Key"])
        assertEquals(first.headers["X-Geo"], second.headers["X-Geo"])
        assertEquals("photos are uploaded once", listOf(3, 5), rig.uploads)
    }

    @Test
    fun aCallNeedsLocationButNoPhoto() = runTest {
        val rig = Rig(geo = { null })
        rig.vm.openDetail("l1")
        advanceUntilIdle()
        rig.vm.openRecord(call = true)
        advanceUntilIdle()
        assertEquals(records.locationRequiredError, rig.state.form!!.locationNotice)
        rig.vm.updateDraft(unpaid)
        rig.vm.submit()
        assertEquals(setOf("location"), rig.state.form!!.fieldErrors.keys)

        rig.geo = { GeoFix(28.6, 77.2, 10, now, "precise", mock = true) }
        rig.vm.refreshLocation()
        advanceUntilIdle()
        assertEquals(records.mockLocationError, rig.state.form!!.locationNotice)

        rig.geo = { GeoFix(28.6, 77.2, 10, now, "precise", false) }
        rig.vm.refreshLocation()
        advanceUntilIdle()
        rig.vm.submit()
        advanceUntilIdle()
        assertEquals("/field/overdue/v1/l1/call", rig.captures.single().path)
        assertFalse("shopPhotoFileId" in rig.captures.single().body!!)
        assertTrue(rig.uploads.isEmpty())
    }

    @Test
    fun theFormAsksForExactlyWhatTheAnswerNeeds() {
        val o = SalesStrings.forLang("en").overdue
        val base = VisitFormDraft(
            subjectType = VisitFormDraft.SUBJECT_OVERDUE, subjectId = "l1", photoMediaKey = "m",
            latitude = 1.0, longitude = 1.0, fixAtEpochMs = now,
        )
        fun errors(draft: VisitFormDraft, next: Boolean = false) = SalesOverdueValidation.validate(draft, next, o, records).keys
        assertEquals(setOf("outcome", "paymentMade"), errors(base))
        assertEquals(setOf("shopPhotoFileId"), errors(unpaid(base).copy(photoMediaKey = null)))
        assertEquals(setOf("nextVisitAt"), errors(unpaid(base), next = true))
        assertEquals(setOf("nextVisitAt"), errors(unpaid(base).copy(nextVisitTime = "10:00")))
        assertEquals(emptySet<String>(), errors(unpaid(base).copy(nextVisitDate = "2027-01-05"), next = true))
        assertEquals(setOf("nonPaymentReason", "remarks"), errors(base.copy(outcome = "paid", paymentMade = false)))
        assertEquals(setOf("paymentAmountPaise", "paymentProofFileId"), errors(base.copy(outcome = "paid", paymentMade = true, paymentAmount = "0")))
        assertEquals(setOf("pincode", "alternateMobile"), errors(unpaid(base).copy(pincode = "12", alternateMobile = "123")))
    }

    @Test
    fun aMovedLoanShowsTheServerReasonAndReloads() = runTest {
        val rig = Rig()
        var moved = false
        rig.respond = { call ->
            when {
                call.path.endsWith("/call") -> {
                    moved = true
                    problemResponse(409, "SALES_OVERDUE_CHANGED", "This loan left the list.")
                }
                moved && call.path.endsWith("/l1") -> okResponse(detail("l1", canRecord = false, listed = false))
                else -> null
            }
        }
        rig.vm.openDetail("l1")
        advanceUntilIdle()
        assertTrue(rig.vm.canRecord(rig.state))
        rig.vm.openRecord(call = true)
        advanceUntilIdle()
        rig.vm.updateDraft(unpaid)
        rig.vm.submit()
        advanceUntilIdle()
        assertEquals("This loan left the list.", rig.state.bannerMessage)
        assertTrue(rig.state.bannerIsError)
        assertFalse(rig.vm.canRecord(rig.state))
        assertNull(rig.state.detail!!.customerMobile)
        val refused = rig.state.queued.single()
        assertEquals(QueuedVisitState.REFUSED, refused.state)
        rig.vm.removeQueued(refused.localId)
        assertTrue(rig.state.queued.isEmpty())
    }

    @Test
    fun recordingWorksOfflineFromTheListRowButNotAfterARefusal() = runTest {
        val rig = Rig()
        rig.vm.start()
        advanceUntilIdle()
        rig.vm.openDetail("l1")
        advanceUntilIdle()
        rig.vm.openRecord(call = true)
        advanceUntilIdle()
        rig.vm.confirmDiscard()
        rig.vm.backFromDetail()

        rig.respond = { offline }
        rig.vm.openDetail("l1")
        advanceUntilIdle()
        assertTrue(rig.vm.canRecord(rig.state))
        rig.vm.openRecord(call = true)
        advanceUntilIdle()
        assertEquals("the saved option list is used", 2, rig.state.form!!.options!!.outcomes.size)
        rig.vm.updateDraft(unpaid)
        rig.vm.submit()
        advanceUntilIdle()
        assertEquals(QueuedVisitState.WAITING, rig.state.queued.single().state)
        assertEquals("owner-1", rig.state.queued.single().draft.loanOwnerId)

        rig.respond = { problemResponse(404, "SALES_OVERDUE_NOT_FOUND", "Not available.") }
        rig.vm.openDetail("l1")
        advanceUntilIdle()
        assertFalse(rig.vm.canRecord(rig.state))
    }

    @Test
    fun readOnlyViewersCannotRecord() = runTest {
        val viewer = Rig(permissions = listOf("sales.overdue.read"))
        viewer.vm.openDetail("l1")
        advanceUntilIdle()
        assertFalse(viewer.vm.canRecord(viewer.state))
        val tail = Rig(respond = { call -> if (call.path.endsWith("/l1")) okResponse(detail("l1", canRecord = false)) else null })
        tail.vm.openDetail("l1")
        advanceUntilIdle()
        tail.vm.openRecord(call = true)
        assertNull(tail.state.form)
    }

    @Test
    fun leavingAFormDeletesItsPhotosAndIgnoresALateLocation() = runTest {
        val slow = CompletableDeferred<GeoFix?>()
        val rig = Rig(geo = { slow.await() })
        rig.vm.openDetail("l1")
        advanceUntilIdle()
        rig.vm.openRecord(call = false)
        rig.vm.onPhotoCaptured("3", "image/jpeg", proof = false)
        rig.vm.onPhotoCaptured("5", "image/jpeg", proof = true)
        advanceUntilIdle()
        val keys = rig.state.form!!.draft.let { listOf(it.photoMediaKey!!, it.proofMediaKey!!) }
        rig.vm.requestBackFromForm()
        assertTrue(rig.state.form!!.showDiscardDialog)
        rig.vm.confirmDiscard()
        keys.forEach { assertNull(rig.media.getBytes("emp-1", it)) }

        rig.vm.openRecord(call = false)
        slow.complete(GeoFix(28.6, 77.2, 10, now, "precise", false))
        advanceUntilIdle()
        assertNull(rig.state.form!!.draft.latitude)
    }

    @Test
    fun queueTextNeverShowsCustomerData() {
        val draft = VisitFormDraft(
            subjectType = VisitFormDraft.SUBJECT_OVERDUE, subjectId = "l1", subjectLabel = "Seema",
            paymentAmount = "1250", remarks = "private", shopAddress = "Station Road", alternateMobile = "9876500001",
        )
        val text = draft.toString()
        listOf("Seema", "1250", "private", "Station Road", "9876500001").forEach { assertFalse(it in text) }
    }

    @Test
    fun recordsSavedByAnOlderVersionStillLoad() {
        val old = """{"localId":"v1","ownerEmployeeId":"emp-1","idempotencyKey":"k","draft":{"subjectType":"lead","subjectId":"lead-1","outcome":"follow_up"},"capturedAtMs":1,"createdAtMs":1,"updatedAtMs":1}"""
        val visit = dev.rd.session.SessionJson.decodeFromString(QueuedVisit.serializer(), old)
        assertFalse(visit.draft.isOverdue)
        assertTrue(visit.draft.needsShopPhoto)
    }
}
