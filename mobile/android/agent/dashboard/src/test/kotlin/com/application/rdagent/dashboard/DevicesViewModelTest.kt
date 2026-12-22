package com.application.rdagent.dashboard

import com.application.rdagent.common.AgentBiometric
import com.application.rdagent.common.AgentHost
import com.application.rdagent.common.AgentNavigator
import com.application.rdagent.common.AgentSession
import com.application.rdagent.common.ServiceConfig
import com.application.rdagent.common.SessionState
import com.application.rdagent.common.WalletBalance
import com.application.rdagent.common.money.MoneySubmitter
import com.application.rdagent.common.money.PendingMoneyStore
import com.application.rdagent.common.money.TpinPrompter
import com.application.rdagent.common.net.AppTransport
import com.application.rdagent.common.ui.ReceiptStatus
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

private class FakeDevicesHost(
    private val tpinResult: () -> String? = { "123456" },
    private val handler: (method: String, path: String, body: String?, idempotencyKey: String?) -> RawHttpResponse,
) : AgentHost {
    var tpinPromptCount = 0
    val seenKeys = mutableListOf<String>()

    override val session: AgentSession = object : AgentSession {
        override val state: StateFlow<SessionState> = MutableStateFlow(SessionState.Active("10000001"))
        override suspend fun authHeaders(): Map<String, String> = mapOf("Authorization" to "Bearer test")
        override fun updateTokens(accessToken: String, refreshToken: String, expiresIn: Long, agentCode: String) = Unit
    }

    override val transport: AppTransport = object : AppTransport {
        override suspend fun get(pathOrUrl: String, requiresAuth: Boolean, headers: Map<String, String>) =
            handler("GET", pathOrUrl, null, null)

        override suspend fun postJson(
            pathOrUrl: String,
            jsonBody: String,
            idempotencyKey: String?,
            requiresAuth: Boolean,
            headers: Map<String, String>,
        ): RawHttpResponse {
            if (idempotencyKey != null) seenKeys.add(idempotencyKey)
            return handler("POST", pathOrUrl, jsonBody, idempotencyKey)
        }

        override suspend fun putJson(
            pathOrUrl: String,
            jsonBody: String,
            idempotencyKey: String?,
            requiresAuth: Boolean,
            headers: Map<String, String>,
        ) = handler("PUT", pathOrUrl, jsonBody, idempotencyKey)

        override suspend fun delete(
            pathOrUrl: String,
            idempotencyKey: String?,
            requiresAuth: Boolean,
            headers: Map<String, String>,
        ) = handler("DELETE", pathOrUrl, null, idempotencyKey)
    }

    override val tpin: TpinPrompter = TpinPrompter {
        tpinPromptCount += 1
        tpinResult()
    }

    override val money: MoneySubmitter = MoneySubmitter(
        transport = transport,
        session = session,
        tpin = tpin,
        pending = PendingMoneyStore.inMemory(),
    )

    override val wallet: StateFlow<WalletBalance?> = MutableStateFlow(null)
    override val services: StateFlow<ServiceConfig> = MutableStateFlow(ServiceConfig(setOf("aeps", "dashboard")))
    override val biometric: AgentBiometric? = null
    override val navigator: AgentNavigator = object : AgentNavigator {
        override fun openService(serviceId: String, route: String?) = Unit
        override fun back() = Unit
        override fun sessionExpired() = Unit
        override suspend fun signOut() = Unit
    }
}

class DevicesViewModelTest {
    private val bookingsJson = """
        {
          "items": [
            {
              "id": "bk-1",
              "model": {
                "id": "m-1",
                "name": "Morpho MSO 1300",
                "kind": "rd",
                "price": 150000,
                "deposit": 0,
                "subscription": null,
                "gst": 27000,
                "total": 177000,
                "available": true
              },
              "quantity": 3,
              "total": 531000,
              "remainingQuantity": 2,
              "status": "booked",
              "createdAt": "2026-12-20T10:00:00Z",
              "courier": null,
              "trackingNumber": null,
              "dispatchedAt": null,
              "deliveredAt": null,
              "payment": { "id": "pay-1", "state": "success", "reason": null }
            }
          ],
          "nextCursor": null
        }
    """.trimIndent()

    private val catalogueJson = """{"items":[]}"""

    private fun profileJson(role: String) = """
        {
          "id": "agent-1",
          "name": "Test User",
          "mobile": "9876543210",
          "status": "active",
          "role": "$role",
          "createdAt": "2026-01-01T00:00:00Z",
          "entitlements": ["aeps"],
          "factors": { "pinSet": true, "tpinSet": true, "tpinChangedAt": null },
          "moneyBlockedUntil": null
        }
    """.trimIndent()

    private fun ok(body: String, reqId: String = "req-1") =
        RawHttpResponse(200, body.toByteArray(Charsets.UTF_8), null, reqId, 5)

    @Test
    fun distributorGatingHidesDispatchForNonDistributors() = runTest {
        val host = FakeDevicesHost { _, path, _, _ ->
            when {
                path == "/app/devices/v1/bookings" -> ok(bookingsJson)
                path == "/app/devices/v1/catalogue" -> ok(catalogueJson)
                path == "/app/dashboard/v1/profile" -> ok(profileJson("agent"))
                else -> error("Unexpected path: $path")
            }
        }
        val vm = DevicesViewModel(host)
        vm.load()

        assertFalse(vm.state.value.isDistributor)
        vm.selectTab(DevicesTab.DISPATCH)
        assertEquals(DevicesTab.ORDERS, vm.state.value.selectedTab)
        vm.loadDispatches()
        assertFalse(vm.state.value.dispatchesLoaded)
    }

    @Test
    fun subscriptionsPagingMergesPagesAndStopsAtNullCursor() = runTest {
        val page1 = """
            {
              "items": [
                {
                  "id": "sub-1",
                  "device": "Morpho MSO 1300",
                  "serial": "SN-001",
                  "plan": "Annual RD",
                  "startsOn": "2026-01-01",
                  "endsOn": "2026-12-31",
                  "renewsOn": null,
                  "status": "active"
                }
              ],
              "nextCursor": "cur-2"
            }
        """.trimIndent()
        val page2 = """
            {
              "items": [
                {
                  "id": "sub-2",
                  "device": "Mantra MFS110",
                  "serial": null,
                  "plan": "Monthly RD",
                  "startsOn": "2025-01-01",
                  "endsOn": "2025-12-31",
                  "renewsOn": null,
                  "status": "expired"
                }
              ],
              "nextCursor": null
            }
        """.trimIndent()

        val host = FakeDevicesHost { _, path, _, _ ->
            when {
                path.startsWith("/app/devices/v1/subscriptions") && path.contains("cursor=cur-2") -> ok(page2)
                path.startsWith("/app/devices/v1/subscriptions") -> ok(page1)
                else -> error("Unexpected path: $path")
            }
        }
        val vm = DevicesViewModel(host)
        vm.loadSubscriptions(reset = true)
        assertEquals(1, vm.state.value.subscriptions.size)
        assertEquals("cur-2", vm.state.value.subscriptionsNextCursor)

        vm.loadMoreSubscriptions()
        assertEquals(2, vm.state.value.subscriptions.size)
        assertNull(vm.state.value.subscriptionsNextCursor)
    }

    @Test
    fun recipientLookupValidatesMobileAndClearsOnEdit() = runTest {
        var lookupCalls = 0
        val host = FakeDevicesHost { _, path, _, _ ->
            when {
                path == "/app/devices/v1/bookings" -> ok(bookingsJson)
                path == "/app/devices/v1/catalogue" -> ok(catalogueJson)
                path == "/app/dashboard/v1/profile" -> ok(profileJson("distributor"))
                path == "/app/devices/v1/dispatch-recipients/lookup" -> {
                    lookupCalls += 1
                    ok("""{"id":"11111111-1111-4111-8111-111111111111","name":"Asha Sub-Agent"}""")
                }
                else -> error("Unexpected path: $path")
            }
        }
        val vm = DevicesViewModel(host)
        vm.load()
        assertTrue(vm.state.value.isDistributor)

        vm.updateDispatchMobile("12345")
        vm.lookupRecipient()
        assertEquals(0, lookupCalls)
        assertNotNull(vm.state.value.dispatchFieldErrors.mobile)

        vm.updateDispatchMobile("9876543210")
        vm.lookupRecipient()
        assertEquals(1, lookupCalls)
        assertEquals("Asha Sub-Agent", vm.state.value.dispatchRecipient?.name)
        assertNull(vm.state.value.dispatchFieldErrors.mobile)

        vm.updateDispatchMobile("9876543211")
        assertNull(vm.state.value.dispatchRecipient)
    }

    @Test
    fun submitValidatesQuantityBoundsAndRequiredFieldsWithoutCallingApi() = runTest {
        var dispatchPosts = 0
        val host = FakeDevicesHost { method, path, _, _ ->
            when {
                path == "/app/devices/v1/bookings" -> ok(bookingsJson)
                path == "/app/devices/v1/catalogue" -> ok(catalogueJson)
                path == "/app/dashboard/v1/profile" -> ok(profileJson("distributor"))
                method == "POST" && path == "/app/devices/v1/dispatches" -> {
                    dispatchPosts += 1
                    error("Should not submit")
                }
                else -> error("Unexpected path: $path")
            }
        }
        val vm = DevicesViewModel(host)
        vm.load()
        vm.updateDispatchQuantity("5")
        vm.submitDispatch()

        assertEquals(0, dispatchPosts)
        assertEquals(0, host.tpinPromptCount)
        assertNotNull(vm.state.value.dispatchFieldErrors.mobile)
        assertNotNull(vm.state.value.dispatchFieldErrors.shipping)
        assertNotNull(vm.state.value.dispatchFieldErrors.quantity)
    }

    @Test
    fun submitRequiresTpinAndCancelsCleanlyWhenTpinDismissed() = runTest {
        var dispatchPosts = 0
        val host = FakeDevicesHost(tpinResult = { null }) { method, path, _, _ ->
            when {
                path == "/app/devices/v1/bookings" -> ok(bookingsJson)
                path == "/app/devices/v1/catalogue" -> ok(catalogueJson)
                path == "/app/dashboard/v1/profile" -> ok(profileJson("distributor"))
                path == "/app/devices/v1/dispatch-recipients/lookup" ->
                    ok("""{"id":"11111111-1111-4111-8111-111111111111","name":"Asha Sub-Agent"}""")
                method == "POST" && path == "/app/devices/v1/dispatches" -> {
                    dispatchPosts += 1
                    error("Should not post without TPIN")
                }
                else -> error("Unexpected path: $path")
            }
        }
        val vm = DevicesViewModel(host)
        vm.load()
        vm.updateDispatchMobile("9876543210")
        vm.lookupRecipient()
        vm.updateDispatchShipping("BlueDart AWB123")
        vm.updateDispatchQuantity("1")
        vm.submitDispatch()

        assertEquals(1, host.tpinPromptCount)
        assertEquals(0, dispatchPosts)
        assertFalse(vm.state.value.dispatchSubmitting)
    }

    @Test
    fun pendingByKeyResolvesRecordedAndRetryPromptsFreshTpin() = runTest {
        var postCount = 0
        var byKeyCount = 0
        val dispatchResponse = """
            {
              "bookingId": "bk-1",
              "recipientId": "11111111-1111-4111-8111-111111111111",
              "quantity": 1,
              "id": "22222222-2222-4222-8222-222222222222",
              "device": "Morpho MSO 1300",
              "recipientName": "Asha Sub-Agent",
              "status": "recorded",
              "createdAt": "2026-12-20T12:00:00Z",
              "shippingDetails": "BlueDart AWB123",
              "message": "Device dispatch recorded."
            }
        """.trimIndent()

        val host = FakeDevicesHost(tpinResult = { "654321" }) { method, path, _, _ ->
            when {
                path == "/app/devices/v1/bookings" -> ok(bookingsJson)
                path == "/app/devices/v1/catalogue" -> ok(catalogueJson)
                path == "/app/dashboard/v1/profile" -> ok(profileJson("distributor"))
                path == "/app/devices/v1/dispatch-recipients/lookup" ->
                    ok("""{"id":"11111111-1111-4111-8111-111111111111","name":"Asha Sub-Agent"}""")
                method == "POST" && path == "/app/devices/v1/dispatches" -> {
                    postCount += 1
                    if (postCount == 1) {
                        RawHttpResponse(
                            504,
                            """{"status":504,"code":"OUTCOME_UNKNOWN","detail":"Outcome unknown"}""".toByteArray(Charsets.UTF_8),
                            null,
                            "req-unknown",
                            5,
                        )
                    } else {
                        ok(dispatchResponse)
                    }
                }
                path.startsWith("/app/devices/v1/dispatches/by-key/") -> {
                    byKeyCount += 1
                    if (byKeyCount == 1) {
                        ok("""{"dispatch":null}""")
                    } else {
                        ok("""{"dispatch":$dispatchResponse}""")
                    }
                }
                path.startsWith("/app/devices/v1/dispatches") -> ok("""{"items":[],"nextCursor":null}""")
                else -> error("Unexpected path: $path")
            }
        }
        val vm = DevicesViewModel(host)
        vm.load()
        vm.updateDispatchMobile("9876543210")
        vm.lookupRecipient()
        vm.updateDispatchShipping("BlueDart AWB123")
        vm.updateDispatchQuantity("1")

        // First submit returns OUTCOME_UNKNOWN -> pendingDispatch set
        vm.submitDispatch()
        assertEquals(1, host.tpinPromptCount)
        val pending = vm.state.value.pendingDispatch
        assertNotNull(pending)

        // First check by key returns null -> stays pending
        vm.checkPendingDispatchStatus()
        assertEquals(1, byKeyCount)
        assertNotNull(vm.state.value.pendingDispatch)

        // Retry prompts fresh TPIN and reuses the same idempotency key
        vm.retryPendingDispatch()
        assertEquals(2, host.tpinPromptCount)
        assertEquals(2, host.seenKeys.size)
        assertEquals(host.seenKeys[0], host.seenKeys[1])
        assertNull(vm.state.value.pendingDispatch)
        val receipt = vm.state.value.activeDispatchReceipt
        assertNotNull(receipt)
        assertEquals(ReceiptStatus.SUCCESS, receipt?.status)
        assertEquals(1L, vm.state.value.bookings?.items?.first()?.remainingQuantity)
    }
}
