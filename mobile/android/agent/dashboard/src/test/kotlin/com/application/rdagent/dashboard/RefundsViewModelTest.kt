package com.application.rdagent.dashboard

import com.application.rdagent.common.AgentBiometric
import com.application.rdagent.common.AgentHost
import com.application.rdagent.common.AgentNavigator
import com.application.rdagent.common.AgentSession
import com.application.rdagent.common.ServiceConfig
import com.application.rdagent.common.SessionState
import com.application.rdagent.common.WalletBalance
import com.application.rdagent.common.api.generated.AppListRefundsResponseItemsItemService
import com.application.rdagent.common.api.generated.AppListRefundsResponseItemsItemStatus
import com.application.rdagent.common.money.MoneySubmitter
import com.application.rdagent.common.money.PendingMoneyStore
import com.application.rdagent.common.money.TpinPrompter
import com.application.rdagent.common.net.AppTransport
import dev.rd.kit.core.http.RawHttpResponse
import java.time.LocalDate
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test

private class FakeRefundsHost(
    enabledServices: Set<String> = setOf("recharge", "aeps", "dashboard"),
    private val handler: (path: String) -> RawHttpResponse,
) : AgentHost {
    val requestedPaths = mutableListOf<String>()
    override val session: AgentSession = object : AgentSession {
        override val state: StateFlow<SessionState> = MutableStateFlow(SessionState.Active("10000001"))
        override suspend fun authHeaders(): Map<String, String> = mapOf("Authorization" to "Bearer test")
        override fun updateTokens(accessToken: String, refreshToken: String, expiresIn: Long, agentCode: String) = Unit
    }
    override val transport: AppTransport = object : AppTransport {
        override suspend fun get(pathOrUrl: String, requiresAuth: Boolean, headers: Map<String, String>): RawHttpResponse {
            requestedPaths.add(pathOrUrl)
            return handler(pathOrUrl)
        }
        override suspend fun postJson(pathOrUrl: String, jsonBody: String, idempotencyKey: String?, requiresAuth: Boolean, headers: Map<String, String>) = error("unused")
        override suspend fun putJson(pathOrUrl: String, jsonBody: String, idempotencyKey: String?, requiresAuth: Boolean, headers: Map<String, String>) = error("unused")
        override suspend fun delete(pathOrUrl: String, idempotencyKey: String?, requiresAuth: Boolean, headers: Map<String, String>) = error("unused")
    }
    override val tpin: TpinPrompter = TpinPrompter { null }
    override val money: MoneySubmitter = MoneySubmitter(transport, session, tpin, PendingMoneyStore.inMemory())
    override val wallet: StateFlow<WalletBalance?> = MutableStateFlow(null)
    override val services: StateFlow<ServiceConfig> = MutableStateFlow(ServiceConfig(enabledServices))
    override val biometric: AgentBiometric? = null
    override val navigator: AgentNavigator = object : AgentNavigator {
        override fun openService(serviceId: String, route: String?) = Unit
        override fun back() = Unit
        override fun sessionExpired() = Unit
        override suspend fun signOut() = Unit
    }
}

class RefundsViewModelTest {
    private val page1Json = """
        {
          "items": [
            {
              "id": "ref-1",
              "service": "recharge",
              "status": "refunded",
              "amount": 19900,
              "requestedAt": "2026-12-28T10:00:00Z"
            }
          ],
          "nextCursor": "cur-2"
        }
    """.trimIndent()

    private val detailJson = """
        {
          "id": "ref-1",
          "service": "recharge",
          "status": "refunded",
          "amount": 19900,
          "requestedAt": "2026-12-28T10:00:00Z",
          "originalTransaction": {
            "id": "txn-99",
            "amount": 19900,
            "state": "failed",
            "createdAt": "2026-12-28T09:50:00Z"
          },
          "reason": "Operator failure",
          "refundReference": "RRN-123",
          "creditedAt": "2026-12-28T10:05:00Z"
        }
    """.trimIndent()

    @Test
    fun loadsWithEntitledServicesAndFilters() = runTest {
        val host = FakeRefundsHost(setOf("recharge", "dashboard")) { _ ->
            RawHttpResponse(200, page1Json.toByteArray(Charsets.UTF_8), null, "req-1", 5)
        }
        val vm = RefundsViewModel(host, todayProvider = { LocalDate.of(2026, 12, 29) })
        vm.load()

        assertEquals(listOf(AppListRefundsResponseItemsItemService.RECHARGE), vm.state.value.entitledServices)
        assertTrue(host.requestedPaths.last().contains("from=2026-12-23"))
        assertTrue(host.requestedPaths.last().contains("to=2026-12-29"))
        assertTrue(vm.state.value.hasNextPage)

        vm.selectStatus(AppListRefundsResponseItemsItemStatus.REFUNDED)
        assertTrue(host.requestedPaths.last().contains("status=refunded"))

        vm.nextPage()
        assertEquals(2, vm.state.value.pageNumber)
        assertTrue(host.requestedPaths.last().contains("cursor=cur-2"))

        vm.previousPage()
        assertEquals(1, vm.state.value.pageNumber)
        assertFalse(vm.state.value.hasPreviousPage)
    }

    @Test
    fun opensAndClosesRefundDetail() = runTest {
        val host = FakeRefundsHost { path ->
            val body = if (path.endsWith("/ref-1")) detailJson else page1Json
            RawHttpResponse(200, body.toByteArray(Charsets.UTF_8), null, "req-1", 5)
        }
        val vm = RefundsViewModel(host, todayProvider = { LocalDate.of(2026, 12, 29) })
        vm.load()
        vm.openDetail("ref-1")

        assertNotNull(vm.state.value.detail)
        assertEquals("txn-99", vm.state.value.detail!!.originalTransaction.id)
        assertEquals("RRN-123", vm.state.value.detail!!.refundReference)

        vm.closeDetail()
        assertEquals(null, vm.state.value.selectedRefundId)
    }

    @Test
    fun rejectsInvertedCustomDateRange() = runTest {
        val host = FakeRefundsHost { RawHttpResponse(200, page1Json.toByteArray(Charsets.UTF_8), null, "req-1", 5) }
        val vm = RefundsViewModel(host, todayProvider = { LocalDate.of(2026, 12, 29) })
        vm.applyCustomRange("2026-12-29", "2026-12-20")

        assertNotNull(vm.state.value.rangeError)
        assertTrue(host.requestedPaths.isEmpty())
    }
}
