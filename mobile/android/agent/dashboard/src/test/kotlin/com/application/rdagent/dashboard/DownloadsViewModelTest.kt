package com.application.rdagent.dashboard

import com.application.rdagent.common.AgentBiometric
import com.application.rdagent.common.AgentHost
import com.application.rdagent.common.AgentNavigator
import com.application.rdagent.common.AgentSession
import com.application.rdagent.common.ServiceConfig
import com.application.rdagent.common.SessionState
import com.application.rdagent.common.WalletBalance
import com.application.rdagent.common.api.generated.AppListDownloadsResponseGroupsItemItemsItemContentType
import com.application.rdagent.common.money.MoneySubmitter
import com.application.rdagent.common.money.PendingMoneyStore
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

private class FakeDownloadsHost(
    private val handler: (method: String, path: String) -> RawHttpResponse,
) : AgentHost {
    val calls = mutableListOf<Pair<String, String>>()

    override val session: AgentSession = object : AgentSession {
        override val state: StateFlow<SessionState> = MutableStateFlow(SessionState.Active("10000001"))
        override suspend fun authHeaders(): Map<String, String> = mapOf("Authorization" to "Bearer test")
        override fun updateTokens(accessToken: String, refreshToken: String, expiresIn: Long, agentCode: String) = Unit
    }

    override val transport: AppTransport = object : AppTransport {
        override suspend fun get(pathOrUrl: String, requiresAuth: Boolean, headers: Map<String, String>): RawHttpResponse {
            calls.add("GET" to pathOrUrl)
            return handler("GET", pathOrUrl)
        }

        override suspend fun postJson(
            pathOrUrl: String,
            jsonBody: String,
            idempotencyKey: String?,
            requiresAuth: Boolean,
            headers: Map<String, String>,
        ): RawHttpResponse {
            calls.add("POST" to pathOrUrl)
            return handler("POST", pathOrUrl)
        }

        override suspend fun putJson(
            pathOrUrl: String,
            jsonBody: String,
            idempotencyKey: String?,
            requiresAuth: Boolean,
            headers: Map<String, String>,
        ) = handler("PUT", pathOrUrl)

        override suspend fun delete(
            pathOrUrl: String,
            idempotencyKey: String?,
            requiresAuth: Boolean,
            headers: Map<String, String>,
        ) = handler("DELETE", pathOrUrl)
    }

    override val tpin: TpinPrompter = TpinPrompter { null }
    override val money: MoneySubmitter = MoneySubmitter(transport, session, tpin, PendingMoneyStore.inMemory())
    override val wallet: StateFlow<WalletBalance?> = MutableStateFlow(null)
    override val services: StateFlow<ServiceConfig> = MutableStateFlow(ServiceConfig(setOf("dashboard")))
    override val biometric: AgentBiometric? = null
    override val navigator: AgentNavigator = object : AgentNavigator {
        override fun openService(serviceId: String, route: String?) = Unit
        override fun back() = Unit
        override fun sessionExpired() = Unit
        override suspend fun signOut() = Unit
    }
}

class DownloadsViewModelTest {
    private val sampleJson = """
        {
          "groups": [
            {
              "category": "Forms",
              "items": [
                {
                  "id": "11111111-1111-4111-8111-111111111111",
                  "title": "KYC/Form: 2026",
                  "service": "aeps",
                  "description": "Onboarding declaration",
                  "contentType": "application/pdf",
                  "size": 2048
                }
              ]
            },
            {
              "category": "Guides",
              "items": [
                {
                  "id": "22222222-2222-4222-8222-222222222222",
                  "title": "Device Manual",
                  "service": null,
                  "description": "Setup steps",
                  "contentType": "image/png",
                  "size": 512
                }
              ]
            }
          ]
        }
    """.trimIndent()

    @Test
    fun loadsFiltersAndSearchesDownloads() = runTest {
        val host = FakeDownloadsHost { _, _ ->
            RawHttpResponse(200, sampleJson.toByteArray(Charsets.UTF_8), null, "req-1", 5)
        }
        val vm = DownloadsViewModel(host)
        vm.load()

        assertTrue(vm.state.value.loaded)
        assertEquals(2, vm.state.value.visibleGroups.size)

        vm.selectCategory("Guides")
        assertEquals(1, vm.state.value.visibleGroups.size)
        assertEquals("Device Manual", vm.state.value.visibleGroups.first().items.first().title)

        vm.selectCategory("")
        vm.updateSearch("pdf")
        assertEquals(1, vm.state.value.visibleGroups.size)
        assertEquals("Forms", vm.state.value.visibleGroups.first().category)
    }

    @Test
    fun downloadUsesPostAndPreparesSafeSaveFile() = runTest {
        val pdfBytes = "%PDF-1.4\nhello".toByteArray(Charsets.UTF_8)
        val host = FakeDownloadsHost { method, path ->
            when {
                method == "GET" && path == "/app/downloads/v1" ->
                    RawHttpResponse(200, sampleJson.toByteArray(Charsets.UTF_8), null, "req-1", 5)
                method == "POST" && path == "/app/downloads/v1/11111111-1111-4111-8111-111111111111/file" ->
                    RawHttpResponse(200, pdfBytes, null, "req-2", 5)
                else -> error("Unexpected $method $path")
            }
        }
        val vm = DownloadsViewModel(host)
        vm.load()
        val item = vm.state.value.groups.first().items.first()
        vm.downloadItem(item)

        val saveFile = vm.state.value.saveFile
        assertNotNull(saveFile)
        assertEquals("KYC-Form- 2026.pdf", saveFile!!.name)
        assertEquals("application/pdf", saveFile.mimeType)
        assertArrayEquals(pdfBytes, saveFile.bytes)

        vm.onSaveResult(SaveResult.SAVED)
        assertNull(vm.state.value.saveFile)
        assertTrue(vm.state.value.savedNotice)
        assertNull(vm.state.value.saveError)

        vm.onSaveResult(SaveResult.FAILED)
        assertFalse(vm.state.value.savedNotice)
        assertNotNull(vm.state.value.saveError)
    }

    @Test
    fun sanitizeFilenameStripsUnsafeCharacters() {
        assertEquals(
            "Agent-Guide.pdf",
            safeDownloadFileName("Agent/Guide", AppListDownloadsResponseGroupsItemItemsItemContentType.APPLICATION_PDF),
        )
        assertEquals(
            "download.zip",
            safeDownloadFileName("///", AppListDownloadsResponseGroupsItemItemsItemContentType.APPLICATION_ZIP),
        )
    }

    @Test
    fun handlesLoadErrorState() = runTest {
        val host = FakeDownloadsHost { _, _ ->
            RawHttpResponse(
                503,
                """{"code":"SERVICE_UNAVAILABLE","detail":"Downloads unavailable"}""".toByteArray(Charsets.UTF_8),
                null,
                "req-err",
                5,
            )
        }
        val vm = DownloadsViewModel(host)
        vm.load()

        assertFalse(vm.state.value.loading)
        assertNotNull(vm.state.value.error)
    }
}
