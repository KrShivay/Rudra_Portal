package com.application.rdagent.registration

import com.application.rdagent.common.AgentHost
import com.application.rdagent.common.AgentNavigator
import com.application.rdagent.common.AgentSession
import com.application.rdagent.common.ServiceConfig
import com.application.rdagent.common.SessionState
import com.application.rdagent.common.WalletBalance
import com.application.rdagent.common.money.MoneySubmitter
import com.application.rdagent.common.money.PendingMoneyStore
import com.application.rdagent.common.money.TpinPrompter
import com.application.rdagent.common.net.AgentCallException
import com.application.rdagent.common.net.AppTransport
import dev.rd.kit.core.http.RawHttpResponse
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test

private class RecordingTransport(private val respond: (String) -> RawHttpResponse) : AppTransport {
    val gets = mutableListOf<String>()
    class Post(val path: String, val body: String, val key: String?)
    val posts = mutableListOf<Post>()

    override suspend fun get(pathOrUrl: String, requiresAuth: Boolean, headers: Map<String, String>): RawHttpResponse {
        gets += pathOrUrl
        return respond(pathOrUrl)
    }

    override suspend fun postJson(
        pathOrUrl: String,
        jsonBody: String,
        idempotencyKey: String?,
        requiresAuth: Boolean,
        headers: Map<String, String>,
    ): RawHttpResponse {
        posts += Post(pathOrUrl, jsonBody, idempotencyKey)
        return respond(pathOrUrl)
    }

    override suspend fun putJson(pathOrUrl: String, jsonBody: String, idempotencyKey: String?, requiresAuth: Boolean, headers: Map<String, String>) =
        respond(pathOrUrl)

    override suspend fun delete(pathOrUrl: String, idempotencyKey: String?, requiresAuth: Boolean, headers: Map<String, String>) =
        respond(pathOrUrl)
}

internal class FakeRegistrationHost(transportImpl: AppTransport) : AgentHost {
    override val session: AgentSession = object : AgentSession {
        override val state: StateFlow<SessionState> = MutableStateFlow(SessionState.Active("10000001"))
        override suspend fun authHeaders(): Map<String, String> = mapOf("Authorization" to "Bearer test")
    }
    override val transport: AppTransport = transportImpl
    override val tpin: TpinPrompter = TpinPrompter { null }
    override val money: MoneySubmitter = MoneySubmitter(transport, session, tpin, PendingMoneyStore.inMemory())
    override val wallet: StateFlow<WalletBalance?> = MutableStateFlow(null)
    override val services: StateFlow<ServiceConfig> = MutableStateFlow(ServiceConfig())
    override val navigator: AgentNavigator = object : AgentNavigator {
        override fun openService(serviceId: String, route: String?) = Unit
        override fun back() = Unit
        override fun sessionExpired() = Unit
        override suspend fun signOut() = Unit
    }
}

private fun json(status: Int, body: String) = RawHttpResponse(status, body.toByteArray(), null, "req-1", 3)

class RegistrationApiTest {
    @Test fun listAndStepUseTheAppRoutesAndParseTheUnion() = runTest {
        val transport = RecordingTransport { path ->
            if (path == "/app/registration/v1") {
                json(200, """{"items":[{"option":"example_bank","titleCode":"REGISTRATION_EXAMPLE_BANK","status":"not_started","retryAllowed":false}],
                    "redirect":{"target":"rd://registration/example_bank","reason":"REGISTRATION_REQUIRED"}}""")
            } else {
                json(200, OTP_JSON)
            }
        }
        val api = HostRegistrationApi(FakeRegistrationHost(transport))
        val list = api.list()
        assertEquals("example_bank", list.items.single().option)
        assertEquals("rd://registration/example_bank", list.redirect?.target)
        assertTrue(api.step("example_bank") is RegistrationStep.Otp)
        assertEquals(listOf("/app/registration/v1", "/app/registration/v1/example_bank"), transport.gets)
    }

    @Test fun submitSendsTheIdempotencyKeyAndStepIdWithPayload() = runTest {
        val transport = RecordingTransport { json(200, DONE_JSON) }
        val api = HostRegistrationApi(FakeRegistrationHost(transport))
        val payload = JsonObject(mapOf("action" to JsonPrimitive("verify")))
        val result = api.submit("example_bank", "step-1", payload, "11111111-1111-4111-8111-111111111111")
        assertTrue(result is RegistrationStep.Done)
        val post = transport.posts.single()
        assertEquals("/app/registration/v1/example_bank", post.path)
        assertEquals("11111111-1111-4111-8111-111111111111", post.key)
        assertEquals("""{"stepId":"step-1","payload":{"action":"verify"}}""", post.body)
    }

    @Test fun problemsKeepTheirCodeStatusAndFieldErrors() = runTest {
        val transport = RecordingTransport {
            json(400, """{"type":"about:blank","title":"Bad Request","status":400,"code":"REGISTRATION_FORM_INVALID","detail":"Check","fieldErrors":{"aadhaar":"registration.aadhaar.invalid"}}""")
        }
        val api = HostRegistrationApi(FakeRegistrationHost(transport))
        try {
            api.submit("example_bank", "step-0", JsonObject(emptyMap()), "k")
            fail("expected a problem")
        } catch (e: AgentCallException) {
            assertEquals("REGISTRATION_FORM_INVALID", e.code)
            assertEquals(400, e.status)
            assertEquals(listOf("registration.aadhaar.invalid"), e.fieldErrors["aadhaar"])
        }
    }

    @Test fun anUnreadableStepBecomesAnUnexpectedResponseError() = runTest {
        val api = HostRegistrationApi(FakeRegistrationHost(RecordingTransport { json(200, """{"kind":"form"}""") }))
        try {
            api.step("example_bank")
            fail("expected an error")
        } catch (e: AgentCallException) {
            assertEquals("UNEXPECTED_RESPONSE", e.code)
            assertNull(e.status)
        }
    }
}
