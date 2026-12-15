package com.application.rdagent.common.net

import com.application.rdagent.common.AgentHost
import com.application.rdagent.common.AgentNavigator
import com.application.rdagent.common.AgentSession
import com.application.rdagent.common.ServiceConfig
import com.application.rdagent.common.SessionState
import com.application.rdagent.common.WalletBalance
import com.application.rdagent.common.api.generated.AppRoutes
import com.application.rdagent.common.money.MoneySubmitter
import com.application.rdagent.common.money.TpinPrompter
import dev.rd.kit.core.KitError
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.builtins.serializer
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Test

class AgentCallsTest {
    private val body = """
        {
          "code":"VALIDATION_ERROR",
          "detail":"Check the account details.",
          "fieldErrors":{"accountNumber":"Enter a valid account number."},
          "fields":{"reference":["Enter the reference."]},
          "errors":[{"path":["accountNumber"],"message":"Check account number."}]
        }
    """.trimIndent()

    @Test
    fun keepsFieldIssuesForRawAndKitTransportFailures() = runTest {
        val raw = FakeAppTransport { response(body, status = 422, requestId = "req-1") }
        val kit = FakeAppTransport {
            throw KitError.Validation(
                fields = mapOf("accountNumber" to listOf("Enter a valid account number.")),
                requestId = "req-2",
                problemStatus = 422,
                problemBody = body,
            )
        }

        listOf("req-1" to raw, "req-2" to kit).forEach { (requestId, transport) ->
            val error = try {
                host(transport).call(AppRoutes.appAddPgAccount(), String.serializer())
                error("Expected a problem response")
            } catch (caught: AgentCallException) {
                caught
            }
            assertEquals(requestId, error.requestId)
            assertEquals(422, error.status)
            assertEquals("Check the account details.", error.message)
            assertEquals(listOf("Enter a valid account number."), error.fieldErrors["accountNumber"])
            assertEquals(listOf("Enter the reference."), error.fieldErrors["reference"])
            assertEquals("Check account number.", error.errors?.single()?.jsonObject?.get("message")?.jsonPrimitive?.content)
        }
    }

    private fun host(appTransport: AppTransport) = object : AgentHost {
        override val session = object : AgentSession {
            override val state = MutableStateFlow<SessionState>(SessionState.Active("agent"))
            override suspend fun authHeaders() = emptyMap<String, String>()
        }
        override val transport = appTransport
        override val tpin: TpinPrompter get() = error("Unused")
        override val money: MoneySubmitter get() = error("Unused")
        override val navigator: AgentNavigator get() = error("Unused")
        override val wallet = MutableStateFlow<WalletBalance?>(null)
        override val services = MutableStateFlow(ServiceConfig())
    }
}
