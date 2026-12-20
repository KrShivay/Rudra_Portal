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
import dev.rd.kit.core.KitError
import dev.rd.kit.core.http.RawHttpResponse
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

private class FakeSupportHost(
    private val handler: (method: String, path: String, body: String?) -> RawHttpResponse,
    enabledServices: Set<String> = setOf("recharge", "bbps", "bc", "settlement", "aeps"),
) : AgentHost {
    override val session: AgentSession = object : AgentSession {
        override val state: StateFlow<SessionState> = MutableStateFlow(SessionState.Active("10000001"))
        override suspend fun authHeaders(): Map<String, String> = mapOf("Authorization" to "Bearer test")
    }

    override val transport: AppTransport = object : AppTransport {
        override suspend fun get(pathOrUrl: String, requiresAuth: Boolean, headers: Map<String, String>) =
            handler("GET", pathOrUrl, null)

        override suspend fun postJson(
            pathOrUrl: String,
            jsonBody: String,
            idempotencyKey: String?,
            requiresAuth: Boolean,
            headers: Map<String, String>,
        ) = handler("POST", pathOrUrl, jsonBody)

        override suspend fun putJson(
            pathOrUrl: String,
            jsonBody: String,
            idempotencyKey: String?,
            requiresAuth: Boolean,
            headers: Map<String, String>,
        ) = handler("PUT", pathOrUrl, jsonBody)

        override suspend fun delete(
            pathOrUrl: String,
            idempotencyKey: String?,
            requiresAuth: Boolean,
            headers: Map<String, String>,
        ) = handler("DELETE", pathOrUrl, null)
    }

    override val tpin: TpinPrompter = TpinPrompter { null }
    override val money: MoneySubmitter get() = error("Unused")
    override val wallet: StateFlow<WalletBalance?> = MutableStateFlow(null)
    override val services: StateFlow<ServiceConfig> = MutableStateFlow(ServiceConfig(enabledServices))
    override val navigator: AgentNavigator = object : AgentNavigator {
        override fun openService(serviceId: String, route: String?) = Unit
        override fun back() = Unit
        override fun sessionExpired() = Unit
        override suspend fun signOut() = Unit
    }
}

private fun jsonOk(body: String, status: Int = 200) = RawHttpResponse(
    status = status,
    body = body.toByteArray(Charsets.UTF_8),
    etag = null,
    requestId = "req-1",
    durationMs = 5L,
)

class SupportViewModelTest {

    @Test
    fun prefillsLookupServiceAndDmtAliasAndGeneralContext() {
        val host = FakeSupportHost({ _, _, _ -> jsonOk("{}") })

        val settlementVm = SupportViewModel(host, initialService = "settlement", initialReference = "txn-123")
        assertEquals("settlement", settlementVm.state.value.selectedService)
        assertEquals("txn-123", settlementVm.state.value.transactionRef)
        assertEquals("", settlementVm.state.value.description)

        val dmtVm = SupportViewModel(host, initialService = "dmt", initialReference = "dmt-456")
        assertEquals("bc", dmtVm.state.value.selectedService)
        assertEquals("dmt-456", dmtVm.state.value.transactionRef)

        val creditVm = SupportViewModel(host, initialService = "credit", initialReference = "req-one")
        assertNull(creditVm.state.value.selectedService)
        assertEquals("", creditVm.state.value.transactionRef)
        assertEquals("Service: credit. Reference: req-one.", creditVm.state.value.description)

        val unknownVm = SupportViewModel(host, initialService = "unknown", initialReference = "valid-id")
        assertNull(unknownVm.state.value.selectedService)
        assertEquals("", unknownVm.state.value.description)
    }

    @Test
    fun lookupAndSubmitTicketValidateFieldsAndRefreshList() = runTest {
        var createdBody: String? = null
        val ticketJson = """
            {
              "reference": "11111111-1111-4111-8111-111111111111",
              "subject": "Settlement delayed",
              "status": "open",
              "serviceCode": "settlement",
              "transactionRef": "22222222-2222-4222-8222-222222222222",
              "createdAt": "2026-12-20T10:00:00Z",
              "updatedAt": "2026-12-20T10:00:00Z"
            }
        """.trimIndent()
        val host = FakeSupportHost({ method, path, body ->
            when {
                method == "GET" && path.startsWith("/app/support/v1/transactions/settlement/") -> jsonOk(
                    """
                    {
                      "serviceCode": "settlement",
                      "transactionRef": "22222222-2222-4222-8222-222222222222",
                      "amount": 10000,
                      "status": "pending",
                      "createdAt": "2026-12-20T09:00:00Z"
                    }
                    """.trimIndent(),
                )
                method == "POST" && path == "/app/support/v1/tickets" -> {
                    createdBody = body
                    jsonOk(ticketJson, status = 201)
                }
                method == "GET" && path == "/app/support/v1/tickets?page=1" -> jsonOk(
                    """{"items": [$ticketJson], "hasMore": false}""",
                )
                else -> error("Unexpected $method $path")
            }
        })

        val vm = SupportViewModel(host, initialService = "settlement", initialReference = "22222222-2222-4222-8222-222222222222")
        vm.onSubjectChange("Settlement delayed")
        vm.onDescriptionChange("Money has not arrived in bank account yet.")

        // Submit before lookup fails validation
        vm.submitTicket()
        assertEquals(SupportStrings.en.lookupRequired, vm.state.value.fieldErrors.transactionRef)
        assertNull(createdBody)

        // Lookup succeeds
        vm.lookupTransaction()
        assertNotNull(vm.state.value.lookedUpTransaction)
        assertEquals(10000L, vm.state.value.lookedUpTransaction?.amountPaise)

        // Submit succeeds
        vm.submitTicket()
        assertNotNull(createdBody)
        assertTrue(createdBody!!.contains("\"serviceCode\":\"settlement\""))
        assertEquals("11111111-1111-4111-8111-111111111111", vm.state.value.createdReference)
        assertEquals(1, vm.state.value.tickets.size)
        assertEquals("", vm.state.value.subject)
    }

    @Test
    fun mapsServerFieldErrorsAnd429RetryAfter() = runTest {
        var mode = "422"
        val host = FakeSupportHost({ _, _, _ ->
            if (mode == "422") {
                throw KitError.Validation(
                    message = "Transaction not found",
                    fields = mapOf("transactionRef" to listOf("FIELD_SUPPORT_TRANSACTION_NOT_FOUND")),
                )
            } else {
                throw KitError.RateLimited(
                    retryAfterSeconds = 45,
                    message = "Too Many Requests",
                )
            }
        })

        val vm = SupportViewModel(host)
        vm.onSelectService("bbps")
        vm.onTransactionRefChange("missing-id")
        vm.lookupTransaction()
        assertEquals(
            SupportStrings.en.fieldTransactionNotFoundError,
            vm.state.value.fieldErrors.transactionRef,
        )

        mode = "429"
        vm.onSelectService(null)
        vm.onSubjectChange("General issue")
        vm.onDescriptionChange("Need help with account settings please.")
        vm.submitTicket()
        assertEquals("Too many requests. Try again in 45 seconds.", vm.state.value.formError)
    }

    @Test
    fun loadsDetailAddsRemarkAndHandles409Resolved() = runTest {
        var conflict = false
        val ticketId = "11111111-1111-4111-8111-111111111111"
        val detailOpen = """
            {
              "reference": "$ticketId",
              "subject": "Delayed settlement",
              "status": "open",
              "serviceCode": null,
              "transactionRef": null,
              "createdAt": "2026-12-20T10:00:00Z",
              "updatedAt": "2026-12-20T10:00:00Z",
              "description": "Please check my settlement.",
              "transaction": null,
              "remarks": [
                {"id": 1, "authorKind": "staff", "staffName": "Anita", "text": "Checking.", "createdAt": "2026-12-20T10:05:00Z"}
              ]
            }
        """.trimIndent()
        val detailResolved = detailOpen.replace("\"status\": \"open\"", "\"status\": \"resolved\"")

        val host = FakeSupportHost({ method, path, _ ->
            when {
                method == "GET" && path == "/app/support/v1/tickets/$ticketId" ->
                    jsonOk(if (conflict) detailResolved else detailOpen)
                method == "POST" && path == "/app/support/v1/tickets/$ticketId/remarks" -> {
                    if (conflict) {
                        jsonOk(
                            """{"code": "SUPPORT_TICKET_RESOLVED", "detail": "Ticket is resolved"}""",
                            status = 409,
                        )
                    } else {
                        jsonOk(detailOpen, status = 201)
                    }
                }
                method == "GET" && path.startsWith("/app/support/v1/tickets?page=") ->
                    jsonOk("""{"items": [], "hasMore": false}""")
                else -> error("Unexpected $method $path")
            }
        })

        val vm = SupportViewModel(host)
        vm.toggleTicketDetail(ticketId)
        assertEquals(1, vm.state.value.detail?.remarks?.size)

        // Too short remark
        vm.onRemarkTextChange("a")
        vm.submitRemark()
        assertEquals(SupportStrings.en.remarkLength, vm.state.value.remarkFieldError)

        // 409 conflict
        conflict = true
        vm.onRemarkTextChange("Still waiting")
        vm.submitRemark()
        assertEquals(SupportStrings.en.ticketResolved, vm.state.value.remarkError)
        assertFalse(vm.state.value.addingRemark)
    }
}
