package com.application.rdagent.dashboard

import com.application.rdagent.common.AgentHost
import com.application.rdagent.common.AgentNavigator
import com.application.rdagent.common.AgentSession
import com.application.rdagent.common.ServiceConfig
import com.application.rdagent.common.SessionState
import com.application.rdagent.common.WalletBalance
import com.application.rdagent.common.money.MoneySubmitter
import com.application.rdagent.common.money.TpinPrompter
import com.application.rdagent.common.net.AppTransport
import com.application.rdagent.common.ui.SaveResult
import dev.rd.kit.core.http.RawHttpResponse
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

private class Sent(val method: String, val path: String, val body: String = "", val bytes: ByteArray? = null)

private class RecordingHost(private val answer: (Sent) -> RawHttpResponse) : AgentHost {
    val sent = mutableListOf<Sent>()

    private fun send(request: Sent): RawHttpResponse {
        sent += request
        return answer(request)
    }

    override val session: AgentSession = object : AgentSession {
        override val state: StateFlow<SessionState> = MutableStateFlow(SessionState.Active("10000001"))
        override suspend fun authHeaders() = mapOf("Authorization" to "Bearer test")
    }
    override val transport: AppTransport = object : AppTransport {
        override suspend fun get(pathOrUrl: String, requiresAuth: Boolean, headers: Map<String, String>) =
            send(Sent("GET", pathOrUrl))

        override suspend fun postJson(
            pathOrUrl: String,
            jsonBody: String,
            idempotencyKey: String?,
            requiresAuth: Boolean,
            headers: Map<String, String>,
        ) = send(Sent("POST", pathOrUrl, jsonBody))

        override suspend fun putJson(
            pathOrUrl: String,
            jsonBody: String,
            idempotencyKey: String?,
            requiresAuth: Boolean,
            headers: Map<String, String>,
        ) = send(Sent("PUT", pathOrUrl, jsonBody))

        override suspend fun delete(
            pathOrUrl: String,
            idempotencyKey: String?,
            requiresAuth: Boolean,
            headers: Map<String, String>,
        ) = send(Sent("DELETE", pathOrUrl))

        override suspend fun postBytes(
            pathOrUrl: String,
            bytes: ByteArray,
            contentType: String,
            idempotencyKey: String?,
            requiresAuth: Boolean,
            headers: Map<String, String>,
        ) = send(Sent("POST", pathOrUrl, contentType, bytes))
    }
    override val tpin = TpinPrompter { null }
    override val money: MoneySubmitter get() = error("No money here")
    override val wallet: StateFlow<WalletBalance?> = MutableStateFlow(null)
    override val services: StateFlow<ServiceConfig> = MutableStateFlow(ServiceConfig(setOf("recharge", "credit")))
    override val navigator: AgentNavigator = object : AgentNavigator {
        override fun openService(serviceId: String, route: String?) = Unit
        override fun back() = Unit
        override fun sessionExpired() = Unit
        override suspend fun signOut() = Unit
    }
}

private fun reply(body: String, status: Int = 200) =
    RawHttpResponse(status, body.toByteArray(), null, "req-1", 1)

private const val DETAILS = """{"ownerName":"Asha","mobileLast4":"1234","businessName":"Asha Store","email":null,
"address":{"line1":"12 Market Road","line2":null,"pinCode":"560001","postOffice":"GPO","district":"Bengaluru","state":"Karnataka"},
"updatedAt":null}"""
private const val OFFICES = """{"pinCode":"560001","offices":[{"postOffice":"GPO","district":"Bengaluru","state":"Karnataka"}]}"""
private const val NO_CERTIFICATE = """{"status":"not_uploaded","contentType":null,"size":null,"uploadedAt":null,"reviewReason":null}"""
private const val PENDING = """{"status":"pending_review","contentType":"application/pdf","size":8,"uploadedAt":"2026-12-28T05:00:00Z","reviewReason":null}"""

private val pdf = "%PDF-1.4".toByteArray()

class ProfileFilesExportTest {
    private val words = DashboardFormStrings.en

    private fun detailsHost(put: () -> RawHttpResponse = { reply(DETAILS) }) = RecordingHost { request ->
        when {
            request.method == "PUT" -> put()
            "/postal/" in request.path -> reply(OFFICES)
            else -> reply(DETAILS)
        }
    }

    @Test
    fun detailsSaveSendsTrimmedBodyToTheProfileRoute() = runTest {
        val host = detailsHost()
        val vm = ProfileDetailsViewModel(host)
        vm.load()
        vm.lookupPostal()
        assertFalse(vm.state.value.dirty)
        assertEquals("GPO", vm.state.value.office?.postOffice)

        vm.edit(DetailsField.BUSINESS_NAME, "  New Store ")
        assertTrue(vm.state.value.dirty)
        vm.save()

        val put = host.sent.single { it.method == "PUT" }
        assertEquals("/app/profile/v1/me/profile/details", put.path)
        assertEquals(
            """{"businessName":"New Store","line1":"12 Market Road","pinCode":"560001","postOffice":"GPO"}""",
            put.body,
        )
        assertTrue(vm.state.value.success)
        assertFalse(vm.state.value.dirty)
    }

    @Test
    fun detailsValidateEveryFieldBeforeSending() = runTest {
        val host = detailsHost()
        val vm = ProfileDetailsViewModel(host)
        vm.load()
        vm.edit(DetailsField.BUSINESS_NAME, "A")
        vm.edit(DetailsField.EMAIL, "not-an-email")
        vm.edit(DetailsField.LINE1, "x")
        vm.edit(DetailsField.PIN_CODE, "01234")
        vm.save()

        assertEquals(
            mapOf(
                DetailsField.BUSINESS_NAME to words.businessNameRequired,
                DetailsField.EMAIL to words.emailInvalid,
                DetailsField.LINE1 to words.line1Required,
                DetailsField.PIN_CODE to words.pinCodeInvalid,
                DetailsField.POST_OFFICE to words.postOfficeRequired,
            ),
            vm.state.value.fieldErrors,
        )
        assertTrue(host.sent.none { it.method == "PUT" })
    }

    @Test
    fun pinCodeChangeClearsThePostOfficeAndLooksUpTheNewCode() = runTest {
        val host = RecordingHost { request ->
            when {
                "/postal/999999" in request.path -> reply("""{"status":404,"code":"NOT_FOUND"}""", 404)
                "/postal/" in request.path -> reply(OFFICES)
                else -> reply(DETAILS)
            }
        }
        val vm = ProfileDetailsViewModel(host)
        vm.load()
        vm.edit(DetailsField.PIN_CODE, "999999")
        assertEquals("", vm.state.value.form.postOffice)
        vm.lookupPostal()

        assertEquals("/app/profile/v1/me/profile/postal/999999", host.sent.last().path)
        assertTrue(vm.state.value.pinUnknown)
        vm.save()
        assertEquals(words.pinCodeNotFound, vm.state.value.fieldErrors[DetailsField.PIN_CODE])
    }

    @Test
    fun failedPinCodeLookupIsNotAnUnknownCodeAndSavingAsksAgain() = runTest {
        var down = true
        val host = RecordingHost { request ->
            when {
                "/postal/" !in request.path -> reply(DETAILS)
                down -> reply("""{"status":503,"code":"SERVICE_UNAVAILABLE","detail":"Try again"}""", 503)
                else -> reply(OFFICES)
            }
        }
        val vm = ProfileDetailsViewModel(host)
        vm.load()
        vm.save()
        assertFalse(vm.state.value.pinUnknown)
        assertNotNull(vm.state.value.error)
        assertTrue(host.sent.none { it.method == "PUT" })

        down = false
        vm.save()
        assertTrue(vm.state.value.success)
    }

    @Test
    fun serverFieldErrorsLandOnTheirFields() = runTest {
        val host = detailsHost {
            reply("""{"status":422,"code":"VALIDATION_ERROR","detail":"Check","fieldErrors":{"email":"Email is not valid"}}""", 422)
        }
        val vm = ProfileDetailsViewModel(host)
        vm.load()
        vm.lookupPostal()
        vm.save()

        assertEquals(mapOf(DetailsField.EMAIL to "Email is not valid"), vm.state.value.fieldErrors)
        assertNull(vm.state.value.error)
        assertFalse(vm.state.value.success)
    }

    @Test
    fun certificateRulesRefuseWrongTypeEmptyLargeAndMismatchedFiles() {
        assertEquals(words.wrongType, IibfRules.problem(pdf, "text/plain", words))
        assertEquals(words.emptyFile, IibfRules.problem(ByteArray(0), "application/pdf", words))
        val large = pdf.copyOf(IibfRules.MAX_BYTES + 1)
        assertEquals(words.fileTooLarge, IibfRules.problem(large, "application/pdf", words))
        assertEquals(words.contentMismatch, IibfRules.problem(pdf, "image/png", words))
        assertNull(IibfRules.problem(pdf.copyOf(IibfRules.MAX_BYTES), "application/pdf", words))
        // Reading stops one byte past the limit.
        assertEquals(IibfRules.MAX_BYTES + 1, ByteArray(IibfRules.MAX_BYTES * 2).inputStream().readCertificate().size)
    }

    @Test
    fun certificateUploadSendsTheBytesOnlyAfterTheyPass() = runTest {
        val host = RecordingHost { if (it.method == "POST") reply(PENDING, 201) else reply(NO_CERTIFICATE) }
        val vm = IibfViewModel(host)
        vm.load()

        vm.pick(pdf, "image/png")
        assertEquals(words.contentMismatch, vm.state.value.error)
        vm.upload()
        assertTrue(host.sent.none { it.method == "POST" })

        vm.pick(pdf, "application/pdf")
        vm.upload()
        val post = host.sent.single { it.method == "POST" }
        assertEquals("/app/profile/v1/me/profile/iibf", post.path)
        assertEquals("application/pdf", post.body)
        assertArrayEquals(pdf, post.bytes)
        assertTrue(vm.state.value.uploaded)
        assertNull(vm.state.value.picked)
    }

    @Test
    fun certificateDownloadFetchesTheFileAndOffersItForSaving() = runTest {
        val host = RecordingHost { if (it.path.endsWith("/file")) reply("%PDF-1.4") else reply(PENDING) }
        val vm = IibfViewModel(host)
        vm.load()
        vm.open()
        vm.requestSave()

        assertEquals("/app/profile/v1/me/profile/iibf/file", host.sent.last().path)
        val file = vm.state.value.saveFile!!
        assertEquals("iibf-certificate.pdf", file.name)
        assertEquals("application/pdf", file.mimeType)
        assertArrayEquals(pdf, file.bytes)
        vm.onSaved(SaveResult.SAVED)
        assertTrue(vm.state.value.saved)
        assertNull(vm.state.value.saveFile)
    }

    private fun reportsHost(csv: () -> RawHttpResponse) = RecordingHost { request ->
        if ("/reports/export" in request.path) {
            csv()
        } else {
            reply("""{"items":[],"counts":{"success":0},"filters":[],"nextCursor":null}""")
        }
    }

    @Test
    fun exportUsesTheCurrentFilters() = runTest {
        val host = reportsHost { reply("Date,Amount\n28 Dec,100\n") }
        val vm = ReportsViewModel(host)
        vm.applyFilters(
            service = "recharge",
            status = ReportStateFilter.SUCCESS,
            preset = DatePreset.CUSTOM,
            customRange = IstDateRange("2026-12-01", "2026-12-28"),
            searchQuery = " REF 9 ",
            serviceFilters = mapOf("kind" to "mobile"),
        )
        vm.export()

        assertEquals(
            "/app/reports/v1/reports/export?service=recharge&from=2026-12-01&to=2026-12-28&search=REF%209&kind=mobile",
            host.sent.last().path,
        )
        val file = vm.state.value.exportFile!!
        assertEquals("recharge-report.csv", file.name)
        assertEquals("text/csv", file.mimeType)
        vm.onExportSaved(SaveResult.SAVED)
        assertTrue(vm.state.value.exportSaved)
        assertNull(vm.state.value.exportFile)
    }

    @Test
    fun exportReportsAnEmptyResultAndServerRefusals() = runTest {
        var answer = reply("Date,Amount\r\n")
        val vm = ReportsViewModel(reportsHost { answer })
        vm.selectService("credit")
        vm.export()
        assertEquals(words.exportEmpty, vm.state.value.exportError)
        assertNull(vm.state.value.exportFile)

        answer = reply("""{"status":422,"code":"REPORT_EXPORT_TOO_LARGE","detail":"Choose a shorter range"}""", 422)
        vm.export()
        assertNotNull(vm.state.value.exportError)
        assertNull(vm.state.value.exportFile)
        assertFalse(vm.state.value.exporting)
    }

    @Test
    fun homeShortcutsKeepOnlyModulesInTheBuild() {
        val offered = setOf("insurance", "cms", "recharge", "dmt", "dashboard")
        assertEquals(
            listOf("recharge", "cms", "dmt"),
            homeShortcuts(offered, setOf("dashboard", "recharge", "cms", "dmt")),
        )
        assertTrue("insurance" in homeShortcuts(offered, null))
    }
}
