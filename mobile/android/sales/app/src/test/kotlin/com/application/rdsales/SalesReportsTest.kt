package com.application.rdsales

import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.List
import dev.rd.kit.core.http.RawHttpResponse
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
class SalesReportsTest {
    @Before
    fun setup() = Dispatchers.setMain(StandardTestDispatcher())

    @After
    fun tearDown() = Dispatchers.resetMain()

    private val reportId = "11111111-1111-4111-8111-111111111111"
    private val versionId1 = "22222222-2222-4222-8222-222222222222"
    private val versionId2 = "33333333-3333-4333-8333-333333333333"

    private fun listJson() =
        """{"items":[{"id":"$reportId","versionId":"$versionId1","name":"Collection Summary","group":"Collections"},{"id":"44444444-4444-4444-8444-444444444444","versionId":"$versionId1","name":"Lead Funnel","group":"Leads"},{"id":"55555555-5555-4555-8555-555555555555","versionId":"$versionId1","name":"Overdue Ageing","group":"Collections"}]}"""

    private fun detailJson(
        versionId: String = versionId1,
        requiredText: Boolean = false,
        dateMode: String? = "range",
        dateRequired: Boolean = true,
        maxDays: Int = 31,
        startJson: String = """{"from":"2026-12-01","to":"2026-12-29"}""",
        table: Boolean = true,
        download: Boolean = true,
        background: Boolean = true,
    ): String {
        val dateBlock = if (dateMode == null) {
            "null"
        } else {
            """{"label":"Period","mode":"$dateMode","required":$dateRequired,"maxDays":$maxDays,"start":$startJson}"""
        }
        return """{"id":"$reportId","versionId":"$versionId","name":"Collection Summary","group":"Collections","levels":[{"columns":[{"label":"Employee","type":"text"},{"label":"Amount","type":"money"},{"label":"Date","type":"date"}]},{"columns":[{"label":"Shop","type":"text"},{"label":"Amount","type":"money"}]}],"filters":[{"key":"note","label":"Note","kind":"text","valueType":"text","required":$requiredText,"options":[]},{"key":"emp","label":"Employee","kind":"lookup","valueType":"text","required":false,"options":[]},{"key":"amt","label":"Amount","kind":"number","valueType":"money","required":false,"options":[]}],"date":$dateBlock,"output":{"table":$table,"download":$download,"background":$background}}"""
    }

    private inner class Rig(
        permissions: List<String> = listOf("sales.reports.read"),
        pollIntervalMs: Long = 100L,
        var respond: suspend (RecordingFieldTransport.RecordedCall) -> RawHttpResponse? = { null },
    ) {
        val transport = RecordingFieldTransport { call ->
            respond(call) ?: when {
                call.path == "/field/reports/v1/" -> okResponse(listJson())
                call.path == "/field/reports/v1/exports" -> okResponse("""{"items":[]}""")
                call.path == "/field/reports/v1/$reportId" -> okResponse(detailJson())
                call.path == "/field/reports/v1/$reportId/lookup" ->
                    okResponse("""{"items":[{"value":"u1","label":"Asha"}]}""")
                call.path == "/field/reports/v1/$reportId/download" ->
                    RawHttpResponse(200, "h\r\nv\r\n".toByteArray(Charsets.UTF_8), null, "r1", 0L)
                call.path == "/field/reports/v1/$reportId/exports" ->
                    RawHttpResponse(
                        202,
                        """{"id":"exp-1","reportId":"$reportId","name":"Collection Summary","status":"queued","failure":null,"rowCount":null,"capped":false,"createdAt":"2026-12-29T06:00:00Z","expiresAt":null}""".toByteArray(Charsets.UTF_8),
                        null,
                        "r1",
                        0L,
                    )
                call.path == "/field/reports/v1/$reportId/run" -> {
                    when {
                        call.body?.contains(""""path":["k-exact-0"]""") == true ->
                            okResponse("""{"items":[{"cells":["Shop 1","50000"],"key":null}],"nextCursor":null,"capped":false}""")
                        call.body?.contains(""""cursor":20""") == true ->
                            okResponse("""{"items":[{"cells":["Ravi","25000",null],"key":"k-exact-1"}],"nextCursor":null,"capped":false}""")
                        else ->
                            okResponse("""{"items":[{"cells":["Asha","125050","2026-12-29"],"key":"k-exact-0"}],"nextCursor":20,"capped":false}""")
                    }
                }
                else -> problemResponse(404, "SALES_REPORT_NOT_FOUND", "Not found")
            }
        }
        var expired = 0
        val vm = SalesReportsViewModel(
            permissions = permissions,
            api = DefaultSalesReportsApi { transport },
            authHeadersProvider = { mapOf("Authorization" to "Bearer t") },
            onSessionExpired = { expired++ },
            lookupDebounceMs = 0L,
            pollIntervalMs = pollIntervalMs,
            nowMsProvider = { 1766988000000L },
        )
        val state get() = vm.state.value
        val calls get() = transport.calls
    }

    @Test
    fun groupsPreserveServerOrderAndPermissionGuardsAccess() = runTest {
        val rig = Rig()
        rig.vm.start()
        advanceUntilIdle()
        assertEquals(listOf("Collections", "Leads"), rig.state.groups.map { it.name })
        assertEquals(listOf("Collection Summary", "Overdue Ageing"), rig.state.groups[0].items.map { it.name })
        assertEquals(listOf("Lead Funnel"), rig.state.groups[1].items.map { it.name })

        val noPerm = Rig(permissions = listOf("sales.dsr.read"))
        noPerm.vm.start()
        advanceUntilIdle()
        assertTrue(noPerm.calls.isEmpty())

        val dest = SalesMenuDestination(
            id = "sales.reports.read",
            titleEn = "Reports",
            titleHi = "रिपोर्ट्स",
            icon = Icons.AutoMirrored.Filled.List,
            testTag = "sales-menu-reports",
        )
        assertTrue(SalesMenuMapper.map(listOf("sales.dsr.read"), listOf(dest)).isEmpty())
        assertEquals(listOf("sales.reports.read"), SalesMenuMapper.map(listOf("sales.reports.read"), listOf(dest)).map { it.id })
    }

    @Test
    fun requiredFilterBlocksAutoAndManualRunUntilFilled() = runTest {
        val rig = Rig { call ->
            if (call.path == "/field/reports/v1/$reportId") {
                okResponse(detailJson(requiredText = true))
            } else {
                null
            }
        }
        rig.vm.start()
        advanceUntilIdle()
        rig.vm.openReport(reportId)
        advanceUntilIdle()

        assertFalse(rig.calls.any { it.path.endsWith("/run") })
        rig.vm.applyAndRun()
        advanceUntilIdle()
        assertFalse(rig.calls.any { it.path.endsWith("/run") })
        assertNotNull(rig.state.opened?.fieldErrors?.get("note"))

        rig.vm.updateTextFilter("note", "  hello  ")
        rig.vm.applyAndRun()
        advanceUntilIdle()
        val runCall = rig.calls.last { it.path.endsWith("/run") }
        assertTrue(runCall.body?.contains(""""text":"hello"""") == true)
    }

    @Test
    fun rupeesConvertToPaiseWithoutFloatsAndCellsFormatCorrectly() {
        assertEquals(0L, SalesReportsHelper.parseRupeesToPaise("0"))
        assertEquals(0L, SalesReportsHelper.parseRupeesToPaise("0.00"))
        assertEquals(125050L, SalesReportsHelper.parseRupeesToPaise("1250.5"))
        assertEquals(10005L, SalesReportsHelper.parseRupeesToPaise(" 100.05 "))
        assertNull(SalesReportsHelper.parseRupeesToPaise("-10"))
        assertNull(SalesReportsHelper.parseRupeesToPaise("12.345"))
        assertNull(SalesReportsHelper.parseRupeesToPaise("abc"))

        assertEquals("—", SalesReportsHelper.formatCell(null, com.application.rdsales.api.generated.FieldReportsDetailResponseLevelsItemColumnsItemType.MONEY))
        assertEquals("₹1,250.50", SalesReportsHelper.formatCell("125050", com.application.rdsales.api.generated.FieldReportsDetailResponseLevelsItemColumnsItemType.MONEY))
        assertEquals("29 Dec 2026", SalesReportsHelper.formatCell("2026-12-29", com.application.rdsales.api.generated.FieldReportsDetailResponseLevelsItemColumnsItemType.DATE))
    }

    @Test
    fun moneyFilterSendsPaiseAndDateLimitsAreEnforced() = runTest {
        val rig = Rig { call ->
            if (call.path == "/field/reports/v1/$reportId") {
                okResponse(detailJson(maxDays = 7, startJson = """{"from":"2026-12-23","to":"2026-12-29"}"""))
            } else {
                null
            }
        }
        rig.vm.start()
        advanceUntilIdle()
        rig.vm.openReport(reportId)
        advanceUntilIdle()

        // Invalid range (> 7 days)
        rig.vm.updateDateRange("2026-12-01", "2026-12-10")
        rig.vm.applyAndRun()
        assertNotNull(rig.state.opened?.fieldErrors?.get("date"))

        // Reversed range
        rig.vm.updateDateRange("2026-12-29", "2026-12-25")
        rig.vm.applyAndRun()
        assertNotNull(rig.state.opened?.fieldErrors?.get("date"))

        // Valid range + money filter in rupees
        rig.vm.updateDateRange("2026-12-23", "2026-12-29")
        rig.vm.updateNumberFilter("amt", "0", "1250.5")
        rig.vm.applyAndRun()
        advanceUntilIdle()

        val runCall = rig.calls.last { it.path.endsWith("/run") }
        assertTrue(runCall.body?.contains(""""min":0""") == true)
        assertTrue(runCall.body?.contains(""""max":125050""") == true)
    }

    @Test
    fun monthDateModeValidatesYearMonth() = runTest {
        val rig = Rig { call ->
            if (call.path == "/field/reports/v1/$reportId") {
                okResponse(detailJson(dateMode = "month", startJson = """{"month":"2026-12"}"""))
            } else {
                null
            }
        }
        rig.vm.start()
        advanceUntilIdle()
        rig.vm.openReport(reportId)
        advanceUntilIdle()

        rig.vm.updateDateMonth("2026-13")
        rig.vm.applyAndRun()
        assertNotNull(rig.state.opened?.fieldErrors?.get("date"))

        rig.vm.updateDateMonth("2026-11")
        rig.vm.applyAndRun()
        advanceUntilIdle()
        assertTrue(rig.calls.last { it.path.endsWith("/run") }.body?.contains(""""month":"2026-11"""") == true)
    }

    @Test
    fun lookupDropsStaleAnswers() = runTest {
        val firstGate = CompletableDeferred<Unit>()
        val secondGate = CompletableDeferred<Unit>()
        val rig = Rig { call ->
            if (call.path.endsWith("/lookup")) {
                if (call.body?.contains(""""search":"old"""") == true) {
                    firstGate.await()
                    okResponse("""{"items":[{"value":"old","label":"Old Result"}]}""")
                } else {
                    secondGate.await()
                    okResponse("""{"items":[{"value":"new","label":"New Result"}]}""")
                }
            } else {
                null
            }
        }
        rig.vm.start()
        advanceUntilIdle()
        rig.vm.openReport(reportId)
        advanceUntilIdle()

        rig.vm.updateLookupSearch("emp", "old")
        advanceUntilIdle()
        rig.vm.updateLookupSearch("emp", "new")
        secondGate.complete(Unit)
        advanceUntilIdle()
        firstGate.complete(Unit)
        advanceUntilIdle()

        val items = rig.state.opened?.lookupStates?.get("emp")?.items.orEmpty()
        assertEquals(listOf("New Result"), items.map { it.label })
    }

    @Test
    fun drillDownSendsExactKeyLoadMoreAppendsAndBackRestoresRows() = runTest {
        val rig = Rig()
        rig.vm.start()
        advanceUntilIdle()
        rig.vm.openReport(reportId)
        advanceUntilIdle()

        assertEquals(1, rig.state.opened?.rows?.size)
        assertEquals(20L, rig.state.opened?.nextCursor)

        rig.vm.loadMore()
        advanceUntilIdle()
        assertEquals(2, rig.state.opened?.rows?.size)
        assertNull(rig.state.opened?.nextCursor)

        rig.vm.openRow(0)
        advanceUntilIdle()
        val drillCall = rig.calls.last { it.path.endsWith("/run") }
        assertTrue(drillCall.body?.contains(""""path":["k-exact-0"]""") == true)
        assertEquals(listOf("Asha"), rig.state.opened?.breadcrumbs)
        assertEquals(listOf("Shop 1"), rig.state.opened?.rows?.map { it.cells.first() })

        val callsBeforeBack = rig.calls.size
        assertTrue(rig.vm.back())
        assertEquals("back restores cached level 0 rows without calling run", callsBeforeBack, rig.calls.size)
        assertEquals(2, rig.state.opened?.rows?.size)
        assertTrue(rig.state.opened?.path?.isEmpty() == true)

        assertTrue(rig.vm.back())
        assertNull(rig.state.opened)
        assertFalse(rig.vm.back())
    }

    @Test
    fun editsInTheFormDoNotChangeThePagesAndLevelsAlreadyShown() = runTest {
        val rig = Rig()
        rig.vm.start()
        advanceUntilIdle()
        rig.vm.openReport(reportId)
        advanceUntilIdle()

        rig.vm.updateTextFilter("note", "typed only")
        rig.vm.updateDateRange("not", "ready")
        rig.vm.loadMore()
        advanceUntilIdle()
        rig.vm.openRow(0)
        advanceUntilIdle()
        val runs = rig.calls.filter { it.path.endsWith("/run") }.map { it.body.orEmpty() }
        assertEquals(3, runs.size)
        assertTrue(runs.none { "typed only" in it })
        assertTrue(runs.all { "2026-12-01" in it })

        rig.vm.updateDateRange("2026-12-05", "2026-12-06")
        rig.vm.applyAndRun()
        advanceUntilIdle()
        val last = rig.calls.last { it.path.endsWith("/run") }.body.orEmpty()
        assertTrue("typed only" in last && "2026-12-05" in last)
    }

    @Test
    fun updatedReportKeepsItsNoticeAndNeverLoops() = runTest {
        var served = versionId1
        var refuse = versionId1
        val rig = Rig { call ->
            when {
                call.path == "/field/reports/v1/$reportId" -> okResponse(detailJson(versionId = served))
                call.path.endsWith("/run") && call.body.orEmpty().contains(refuse) -> {
                    served = versionId2
                    problemResponse(409, "SALES_REPORT_CHANGED", "Report was updated")
                }
                call.path.endsWith("/lookup") -> problemResponse(404, "SALES_REPORT_NOT_FOUND", "Gone")
                else -> null
            }
        }
        val updated = SalesStrings.forLang("en").reports.reportUpdated
        rig.vm.start()
        advanceUntilIdle()
        rig.vm.openReport(reportId)
        advanceUntilIdle()
        assertEquals(updated, rig.state.opened?.notice)
        assertEquals(1, rig.state.opened?.rows?.size)

        // The reload answers with the refused version again: no second automatic run.
        refuse = versionId2
        val before = rig.calls.count { it.path.endsWith("/run") }
        rig.vm.applyAndRun()
        advanceUntilIdle()
        assertEquals(before + 1, rig.calls.count { it.path.endsWith("/run") })
        assertEquals(updated, rig.state.opened?.notice)

        rig.vm.updateLookupSearch("emp", "a")
        advanceUntilIdle()
        assertNull(rig.state.opened)
        assertEquals(SalesStrings.forLang("en").reports.reportUnavailable, rig.state.bannerMessage)
    }

    @Test
    fun handles409Changed422FieldErrors503TooLargeCappedAndSessionExpired() = runTest {
        var mode = "normal"
        val rig = Rig { call ->
            when {
                call.path == "/field/reports/v1/$reportId" && mode == "changed" ->
                    okResponse(detailJson(versionId = versionId2))
                call.path.endsWith("/run") && mode == "409_changed" -> {
                    mode = "changed"
                    problemResponse(409, "SALES_REPORT_CHANGED", "Report was updated")
                }
                call.path.endsWith("/run") && mode == "422" ->
                    RawHttpResponse(
                        status = 422,
                        body = """{"status":422,"code":"VALIDATION_ERROR","detail":"Invalid","requestId":"r","fieldErrors":{"date":"Server date error","filters.note":"Server note error"}}""".toByteArray(),
                        etag = null,
                        requestId = "r",
                        durationMs = 0L,
                    )
                call.path.endsWith("/run") && mode == "503" ->
                    problemResponse(503, "SALES_REPORT_TOO_LARGE", "Too large")
                call.path.endsWith("/run") && mode == "capped" ->
                    okResponse("""{"items":[{"cells":["Asha","100","2026-12-29"],"key":null}],"nextCursor":null,"capped":true}""")
                call.path.endsWith("/run") && mode == "401" ->
                    problemResponse(401, "SESSION_EXPIRED", "Expired")
                else -> null
            }
        }
        rig.vm.start()
        advanceUntilIdle()
        rig.vm.openReport(reportId)
        advanceUntilIdle()

        // 422 field errors
        mode = "422"
        rig.vm.applyAndRun()
        advanceUntilIdle()
        assertEquals("Server date error", rig.state.opened?.fieldErrors?.get("date"))
        assertEquals("Server note error", rig.state.opened?.fieldErrors?.get("note"))

        // 503 too large
        mode = "503"
        rig.vm.applyAndRun()
        advanceUntilIdle()
        assertEquals(SalesStrings.forLang("en").reports.tooLarge, rig.state.opened?.runError)

        // capped
        mode = "capped"
        rig.vm.applyAndRun()
        advanceUntilIdle()
        assertTrue(rig.state.opened?.capped == true)

        // 409 changed reloads definition and clears filters/path
        rig.vm.updateTextFilter("note", "keep")
        mode = "409_changed"
        rig.vm.applyAndRun()
        advanceUntilIdle()
        assertEquals(versionId2, rig.state.opened?.definition?.versionId)
        assertTrue(rig.state.opened?.filterInputs?.isEmpty() == true)
        assertTrue(rig.state.opened?.path?.isEmpty() == true)

        // 401 session expired
        mode = "401"
        rig.vm.applyAndRun()
        advanceUntilIdle()
        assertEquals(1, rig.expired)
    }

    @Test
    fun hindiStringsAreComplete() {
        val hi = SalesStrings.forLang("hi").reports
        val en = SalesStrings.forLang("en").reports
        assertTrue(hi.menuTitle.isNotBlank() && hi.menuTitle != en.menuTitle)
        assertTrue(hi.tooLarge.isNotBlank())
        assertTrue(hi.cappedNotice.isNotBlank())
        assertTrue(hi.reportUpdated.isNotBlank())
        assertTrue(hi.noTable.isNotBlank())
        assertTrue(hi.loadMore.isNotBlank())
        assertTrue(hi.selectedCount(2).contains("2"))
        assertTrue(hi.dateMaxDaysError(7).contains("7"))
        assertTrue(hi.downloadButton.isNotBlank() && hi.downloadButton != en.downloadButton)
        assertTrue(hi.prepareFileButton.isNotBlank() && hi.prepareFileButton != en.prepareFileButton)
        assertTrue(hi.myFilesHeading.isNotBlank() && hi.myFilesHeading != en.myFilesHeading)
        assertTrue(hi.statusQueued.isNotBlank() && hi.statusRunning.isNotBlank() && hi.statusReady.isNotBlank())
        assertTrue(hi.statusFailed.isNotBlank() && hi.statusExpired.isNotBlank())
        assertTrue(hi.failureTooLarge.isNotBlank() && hi.failureNotAllowed.isNotBlank() && hi.failureError.isNotBlank())
        assertTrue(hi.rowsCapped(50000).contains("50000"))
        assertTrue(hi.fileSaved.isNotBlank() && hi.openFileButton.isNotBlank() && hi.noAppToOpenFile.isNotBlank())
        assertTrue(hi.exportExpired.isNotBlank() && hi.exportBusy.isNotBlank())
    }

    @Test
    fun appliedFiltersSentInsteadOfUnsavedEditsForDownloadAndPrepare() = runTest {
        val rig = Rig()
        rig.vm.start()
        advanceUntilIdle()
        rig.vm.openReport(reportId)
        advanceUntilIdle()

        rig.vm.updateTextFilter("note", "applied-val")
        rig.vm.applyAndRun()
        advanceUntilIdle()

        rig.vm.updateTextFilter("note", "unsaved-edit")
        rig.vm.downloadReport()
        advanceUntilIdle()

        val dlCall = rig.calls.last { it.path.endsWith("/download") }
        assertTrue(dlCall.body?.contains("applied-val") == true)
        assertFalse(dlCall.body?.contains("unsaved-edit") == true)
        assertNotNull(rig.state.pendingSave)
        rig.vm.onSaveResult(SaveCsvResult.CANCELLED, null)
        assertNull(rig.state.pendingSave)

        rig.vm.prepareExport()
        advanceUntilIdle()
        val expCall = rig.calls.last { it.path.endsWith("/exports") }
        assertTrue(expCall.body?.contains("applied-val") == true)
        assertFalse(expCall.body?.contains("unsaved-edit") == true)
    }

    @Test
    fun fileOnlyReportValidatesFiltersBeforeDownloadOrPrepare() = runTest {
        val rig = Rig { call ->
            if (call.path == "/field/reports/v1/$reportId") {
                okResponse(detailJson(requiredText = true, table = false, download = true, background = true))
            } else {
                null
            }
        }
        rig.vm.start()
        advanceUntilIdle()
        rig.vm.openReport(reportId)
        advanceUntilIdle()

        rig.vm.downloadReport()
        advanceUntilIdle()
        assertNotNull(rig.state.opened?.fieldErrors?.get("note"))
        assertFalse(rig.calls.any { it.path.endsWith("/download") })

        rig.vm.updateTextFilter("note", "ok-note")
        rig.vm.downloadReport()
        advanceUntilIdle()
        assertTrue(rig.calls.last { it.path.endsWith("/download") }.body?.contains("ok-note") == true)
    }

    @Test
    fun tooLongOffersBackgroundWhenEnabledAndBusyBlocksPrepare() = runTest {
        var backgroundEnabled = true
        val rig = Rig { call ->
            when {
                call.path == "/field/reports/v1/$reportId" ->
                    okResponse(detailJson(download = true, background = backgroundEnabled))
                call.path == "/field/reports/v1/$reportId/download" ->
                    problemResponse(409, "SALES_REPORT_FILE_TOO_LONG", "Too many rows")
                call.path == "/field/reports/v1/$reportId/exports" ->
                    problemResponse(409, "SALES_REPORT_EXPORT_BUSY", "Already preparing")
                else -> null
            }
        }
        rig.vm.start()
        advanceUntilIdle()
        rig.vm.openReport(reportId)
        advanceUntilIdle()

        rig.vm.downloadReport()
        advanceUntilIdle()
        assertTrue(rig.state.opened?.offerBackgroundOnTooLong == true)
        assertEquals(SalesStrings.forLang("en").reports.downloadTooLong, rig.state.opened?.fileError)

        rig.vm.prepareExport()
        advanceUntilIdle()
        assertEquals(SalesStrings.forLang("en").reports.exportBusy, rig.state.opened?.fileError)

        backgroundEnabled = false
        rig.vm.openReport(reportId)
        advanceUntilIdle()
        rig.vm.downloadReport()
        advanceUntilIdle()
        assertFalse(rig.state.opened?.offerBackgroundOnTooLong == true)
        assertEquals(SalesStrings.forLang("en").reports.downloadTooLongNoBackground, rig.state.opened?.fileError)
    }

    @Test
    fun doubleTapDownloadSendsOnce() = runTest {
        val gate = CompletableDeferred<RawHttpResponse>()
        val rig = Rig { call ->
            if (call.path == "/field/reports/v1/$reportId/download") gate.await() else null
        }
        rig.vm.start()
        advanceUntilIdle()
        rig.vm.openReport(reportId)
        advanceUntilIdle()

        rig.vm.downloadReport()
        rig.vm.downloadReport()
        testScheduler.runCurrent()
        assertEquals(1, rig.calls.count { it.path.endsWith("/download") })
        gate.complete(RawHttpResponse(200, "a\r\n1\r\n".toByteArray(), null, "r", 0L))
        advanceUntilIdle()
        assertNotNull(rig.state.pendingSave)
    }

    @Test
    fun pollingStopsWhenFinishedOrHidden() = runTest {
        var pollStep = 0
        val rig = Rig(pollIntervalMs = 50L) { call ->
            if (call.path == "/field/reports/v1/exports") {
                pollStep++
                val status = if (pollStep < 3) "queued" else "ready"
                okResponse("""{"items":[{"id":"exp-1","reportId":"$reportId","name":"Collection Summary","status":"$status","failure":null,"rowCount":10,"capped":false,"createdAt":"2026-12-29T06:00:00Z","expiresAt":"2026-12-30T06:00:00Z"}]}""")
            } else {
                null
            }
        }
        rig.vm.setScreenStarted(true)
        rig.vm.start()
        advanceUntilIdle()
        assertEquals(3, pollStep)

        // Hide screen while queued -> no further polls
        pollStep = 0
        val rigHidden = Rig(pollIntervalMs = 50L) { call ->
            if (call.path == "/field/reports/v1/exports") {
                pollStep++
                okResponse("""{"items":[{"id":"exp-1","reportId":"$reportId","name":"Collection Summary","status":"queued","failure":null,"rowCount":null,"capped":false,"createdAt":"2026-12-29T06:00:00Z","expiresAt":null}]}""")
            } else {
                null
            }
        }
        rigHidden.vm.setScreenStarted(true)
        rigHidden.vm.start()
        testScheduler.runCurrent()
        assertEquals(1, pollStep)
        rigHidden.vm.setScreenStarted(false)
        testScheduler.advanceTimeBy(500L)
        testScheduler.runCurrent()
        assertEquals(1, pollStep)
    }

    @Test
    fun saveCancelExpiredAndSafeFileName() = runTest {
        val rig = Rig { call ->
            when (call.path) {
                "/field/reports/v1/exports" -> okResponse(
                    """{"items":[{"id":"exp-1","reportId":"$reportId","name":"Collection Summary","status":"ready","failure":null,"rowCount":10,"capped":false,"createdAt":"2026-12-29T06:00:00Z","expiresAt":"2026-12-30T06:00:00Z"}]}""",
                )
                "/field/reports/v1/exports/exp-1/file" ->
                    problemResponse(409, "SALES_REPORT_EXPORT_EXPIRED", "Expired")
                else -> null
            }
        }
        rig.vm.start()
        advanceUntilIdle()

        rig.vm.downloadExport("exp-1")
        advanceUntilIdle()
        assertEquals(SalesStrings.forLang("en").reports.exportExpired, rig.state.bannerMessage)

        rig.vm.onSaveResult(SaveCsvResult.SAVED, "content://docs/123")
        assertEquals("content://docs/123", rig.state.savedFileUri)
        rig.vm.onSaveResult(SaveCsvResult.CANCELLED, null)
        assertNull(rig.state.savedFileUri)
        assertNull(rig.state.pendingSave)

        assertEquals(
            "Collection - Summary 2026-12-01_to_2026-12-29.csv",
            SalesReportsHelper.safeCsvFileName("Collection / Summary?", "2026-12-01_to_2026-12-29"),
        )
        assertEquals("वसूली रिपोर्ट 2026-12.csv", SalesReportsHelper.safeCsvFileName("वसूली रिपोर्ट", "2026-12"))
    }

    @Test
    fun oneFileAtATimeAndPollingSurvivesAServerError() = runTest {
        val gate = CompletableDeferred<RawHttpResponse>()
        var lists = 0
        fun item(id: String, status: String) =
            """{"id":"$id","reportId":"$reportId","name":"Collection Summary","status":"$status","failure":null,"rowCount":10,"capped":false,"createdAt":"2026-12-29T06:00:00Z","expiresAt":"2026-12-30T06:00:00Z"}"""
        val rig = Rig(pollIntervalMs = 50L) { call ->
            when {
                call.path == "/field/reports/v1/exports" -> when (++lists) {
                    1 -> okResponse("""{"items":[${item("a", "ready")},${item("b", "queued")}]}""")
                    2 -> problemResponse(500, "INTERNAL", "Failed")
                    else -> okResponse("""{"items":[${item("a", "ready")},${item("b", "ready")}]}""")
                }
                call.path.endsWith("/a/file") -> gate.await()
                else -> null
            }
        }
        rig.vm.setScreenStarted(true)
        rig.vm.start()
        advanceUntilIdle()
        assertEquals(3, lists)

        rig.vm.downloadExport("a")
        rig.vm.downloadExport("b")
        advanceUntilIdle()
        assertFalse(rig.calls.any { it.path.endsWith("/b/file") })

        rig.vm.openReport(reportId)
        advanceUntilIdle()
        rig.vm.downloadReport()
        advanceUntilIdle()
        val first = rig.state.pendingSave
        assertNotNull(first)
        gate.complete(RawHttpResponse(200, "other".toByteArray(), null, "r", 0L))
        rig.vm.downloadReport()
        advanceUntilIdle()
        assertTrue(rig.state.pendingSave === first)
        assertEquals(1, rig.calls.count { it.path.endsWith("/$reportId/download") })
    }

    @Test
    fun serverFieldErrorsKeyedWithFiltersPrefixAreMappedToFilterKeys() {
        val parsed = SalesReportsHelper.parseServerFieldErrors(
            dev.rd.session.SessionJson.parseToJsonElement(
                """{"filters.employee":"Invalid employee","date":"Too many days"}""",
            ),
        )
        assertEquals("Invalid employee", parsed["employee"])
        assertEquals("Too many days", parsed["date"])
        assertFalse(parsed.containsKey("filters.employee"))
    }
}
