package com.application.rdagent.registration

import com.application.rdagent.common.api.generated.AppListRegistrationsResponse
import com.application.rdagent.common.net.AgentCallException
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject

internal fun step(json: String): RegistrationStep = RegistrationStepParser.parse(Json.parseToJsonElement(json))

internal const val FORM_JSON = """{
  "stepId":"step-0","kind":"form","fieldSchemaVersion":1,
  "fields":[
    {"key":"aadhaar","type":"aadhaar","label":{"key":"registration.aadhaar","en":"Aadhaar number"},"required":true,
     "rules":[{"type":"aadhaar","message":{"key":"registration.aadhaar.invalid","en":"Enter a valid Aadhaar number."}}]},
    {"key":"shopName","type":"text","label":{"key":"registration.shop","en":"Shop name"},"required":false,
     "rules":[{"type":"maxLength","max":10,"message":{"key":"registration.shop.long","en":"Too long."}}]},
    {"key":"homeBased","type":"toggle","label":{"key":"registration.home","en":"Home based"}}
  ],
  "hi":{"registration.aadhaar":"आधार संख्या","registration.aadhaar.invalid":"सही आधार संख्या दर्ज करें।"}
}"""

internal const val OTP_JSON = """{"stepId":"step-1","kind":"otp","challengeId":"0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b",
  "resendAfter":"2026-12-22T10:00:15Z","expiresAt":"2026-12-22T10:05:00Z"}"""

internal const val BIO_JSON = """{"stepId":"step-2","kind":"biometric",
  "capture":{"provider":"rd","modality":"finger","pidOptions":"<PidOptions ver=\"1.0\"/>"}}"""

internal const val INFO_RETRY_JSON = """{"stepId":"step-3","kind":"info","action":"retry","messageCode":"REGISTRATION_RD_MISSING"}"""

internal const val DONE_JSON = """{"stepId":"step-4","kind":"done","status":"active"}"""

/** A synthetic test Aadhaar that passes the Verhoeff check (the simulator fixture). */
internal const val GOOD_AADHAAR = "234567890124"

internal fun failure(code: String, status: Int?, message: String = "problem", fieldErrors: Map<String, List<String>> = emptyMap()) =
    AgentCallException(code, message, "req-1", status, fieldErrors = fieldErrors)

internal class FakeRegistrationApi : RegistrationApi {
    class Submit(val option: String, val stepId: String, val payload: JsonObject, val key: String)

    var list: AppListRegistrationsResponse = AppListRegistrationsResponse(items = emptyList())
    var listError: Throwable? = null
    val stepResults = ArrayDeque<Any>()
    val submitResults = ArrayDeque<Any>()
    val submits = mutableListOf<Submit>()
    var stepCalls = 0

    override suspend fun list(): AppListRegistrationsResponse {
        listError?.let { throw it }
        return list
    }

    override suspend fun step(option: String): RegistrationStep {
        stepCalls += 1
        return next(stepResults)
    }

    override suspend fun submit(option: String, stepId: String, payload: JsonObject, idempotencyKey: String): RegistrationStep {
        submits += Submit(option, stepId, payload, idempotencyKey)
        return next(submitResults)
    }

    private fun next(queue: ArrayDeque<Any>): RegistrationStep = when (val r = queue.removeFirst()) {
        is Throwable -> throw r
        is RegistrationStep -> r
        else -> error("bad fake result")
    }
}
