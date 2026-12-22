package com.application.rdagent.registration

import com.application.rdagent.common.AgentHost
import com.application.rdagent.common.api.generated.AppListRegistrationsResponse
import com.application.rdagent.common.api.generated.AppRoutes
import com.application.rdagent.common.api.generated.AppSubmitRegistrationStepRequest
import com.application.rdagent.common.net.AppJson
import com.application.rdagent.common.net.AgentCallException
import com.application.rdagent.common.net.call
import com.application.rdagent.common.net.callWithIdempotencyKey
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject

/** The three registration calls. Errors are [AgentCallException]. */
internal interface RegistrationApi {
    suspend fun list(): AppListRegistrationsResponse
    suspend fun step(option: String): RegistrationStep

    /** [payload] may hold Aadhaar, OTP or PID: send it, never log or keep it. */
    suspend fun submit(option: String, stepId: String, payload: JsonObject, idempotencyKey: String): RegistrationStep
}

internal class HostRegistrationApi(private val host: AgentHost) : RegistrationApi {
    override suspend fun list(): AppListRegistrationsResponse =
        host.call(AppRoutes.appListRegistrations(), AppListRegistrationsResponse.serializer())

    override suspend fun step(option: String): RegistrationStep =
        parse(host.call(AppRoutes.appGetRegistrationStep(option), JsonElement.serializer()))

    override suspend fun submit(
        option: String,
        stepId: String,
        payload: JsonObject,
        idempotencyKey: String,
    ): RegistrationStep {
        val body = AppJson.encodeToString(
            AppSubmitRegistrationStepRequest.serializer(),
            AppSubmitRegistrationStepRequest(stepId = stepId, payload = payload),
        )
        return parse(
            host.callWithIdempotencyKey(
                AppRoutes.appSubmitRegistrationStep(option),
                JsonElement.serializer(),
                body,
                idempotencyKey,
            ),
        )
    }

    private fun parse(element: JsonElement): RegistrationStep = try {
        RegistrationStepParser.parse(element)
    } catch (_: IllegalArgumentException) {
        throw AgentCallException("UNEXPECTED_RESPONSE", "Unexpected response", null, null)
    }
}
