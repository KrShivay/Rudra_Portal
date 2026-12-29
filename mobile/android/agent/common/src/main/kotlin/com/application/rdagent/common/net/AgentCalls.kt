package com.application.rdagent.common.net

import com.application.rdagent.common.AgentHost
import com.application.rdagent.common.api.generated.AppHttpMethod
import com.application.rdagent.common.api.generated.AppRoute
import com.application.rdagent.common.ui.AgentStrings
import com.application.rdagent.common.ui.messageForProblemCode
import dev.rd.kit.core.KitError
import kotlinx.serialization.KSerializer
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

/** A BFF problem from a module read call. `message` is the backend text, shown verbatim. */
class AgentCallException(
    val code: String,
    override val message: String,
    val requestId: String?,
    val status: Int?,
    val fieldErrors: Map<String, List<String>> = emptyMap(),
    val errors: JsonArray? = null,
    val attemptsLeft: Long? = null,
    val retryAfterSeconds: Int? = null,
) : Exception(message) {
    val isSessionExpired: Boolean get() = code == "SESSION_EXPIRED" || code == "SESSION_REPLACED" || status == 401
    val isLocationRequired: Boolean get() = code == "LOCATION_REQUIRED" || code == "LOCATION_STALE" || (status == 428 && code != "INTEGRITY_REQUIRED")
}

/**
 * One authenticated read or non-money write for a module. Money writes go through
 * [com.application.rdagent.common.money.MoneySubmitter] instead (TPIN + idempotency).
 *
 * `pathOverride` lets callers append a query string to `route.path`.
 */
suspend fun <Res> AgentHost.call(
    route: AppRoute,
    responseSerializer: KSerializer<Res>,
    jsonBody: String? = null,
    pathOverride: String? = null,
): Res {
    val path = pathOverride ?: route.path
    return execute(responseSerializer) { headers ->
        when (route.method) {
            AppHttpMethod.GET -> transport.get(path, route.requiresAuth, headers)
            AppHttpMethod.POST -> transport.postJson(path, jsonBody ?: "{}", null, route.requiresAuth, headers, route.requiresIntegrity)
            AppHttpMethod.PUT -> transport.putJson(path, jsonBody ?: "{}", null, route.requiresAuth, headers, route.requiresIntegrity)
            AppHttpMethod.PATCH -> transport.patchJson(path, jsonBody ?: "{}", null, route.requiresAuth, headers, route.requiresIntegrity)
            AppHttpMethod.DELETE -> transport.delete(path, null, route.requiresAuth, headers, route.requiresIntegrity)
        }
    }
}

/**
 * Authenticated JSON write that sends an `Idempotency-Key`. Reuse the same key only to retry the
 * same action after an uncertain outcome; use a new key for a new action. Errors as [call].
 */
suspend fun <Res> AgentHost.callWithIdempotencyKey(
    route: AppRoute,
    responseSerializer: KSerializer<Res>,
    jsonBody: String,
    idempotencyKey: String,
): Res = execute(responseSerializer) { headers ->
    when (route.method) {
        AppHttpMethod.PUT -> transport.putJson(route.path, jsonBody, idempotencyKey, route.requiresAuth, headers, route.requiresIntegrity)
        AppHttpMethod.PATCH -> transport.patchJson(route.path, jsonBody, idempotencyKey, route.requiresAuth, headers, route.requiresIntegrity)
        else -> transport.postJson(route.path, jsonBody, idempotencyKey, route.requiresAuth, headers, route.requiresIntegrity)
    }
}

/** Raw file upload for a module (e.g. a deposit slip); errors as [call]. */
suspend fun <Res> AgentHost.upload(
    route: AppRoute,
    bytes: ByteArray,
    contentType: String,
    responseSerializer: KSerializer<Res>,
): Res = execute(responseSerializer) { headers ->
    transport.postBytes(route.path, bytes, contentType, null, route.requiresAuth, headers, route.requiresIntegrity)
}

/** Authenticated file download: the raw response body (e.g. a CSV export or POST file download); errors as [call]. */
suspend fun AgentHost.download(
    route: AppRoute,
    pathOverride: String? = null,
    jsonBody: String? = null,
): ByteArray = respond { headers ->
    val path = pathOverride ?: route.path
    when (route.method) {
        AppHttpMethod.POST -> transport.postJson(path, jsonBody ?: "{}", null, route.requiresAuth, headers, route.requiresIntegrity)
        else -> transport.get(path, route.requiresAuth, headers)
    }
}.body

private suspend fun <Res> AgentHost.execute(
    responseSerializer: KSerializer<Res>,
    send: suspend (Map<String, String>) -> dev.rd.kit.core.http.RawHttpResponse,
): Res {
    val response = respond(send)
    return try {
        AppJson.decodeFromString(responseSerializer, response.bodyText)
    } catch (error: SerializationException) {
        throw AgentCallException("UNEXPECTED_RESPONSE", "Unexpected response", response.requestId, response.status)
    }
}

private suspend fun AgentHost.respond(
    send: suspend (Map<String, String>) -> dev.rd.kit.core.http.RawHttpResponse,
): dev.rd.kit.core.http.RawHttpResponse {
    val headers = session.authHeaders()
        ?: throw AgentCallException("SESSION_EXPIRED", "Session expired", null, 401)
    val response = try {
        send(headers)
    } catch (error: KitError) {
        val problem = error.appProblem()
        val issues = error.problemBody?.let(::decodeProblemIssues)
        val code = problem.code ?: error.code
        if (code == "SESSION_REPLACED" || problem.reason == "SESSION_REPLACED") {
            session.markSessionReplaced()
        }
        val message = AgentStrings.forLocale().messageForProblemCode(code, problem.detail ?: error.message) ?: error.message
        throw AgentCallException(
            code,
            message,
            problem.requestId ?: error.requestId,
            problem.status?.toInt() ?: error.problemStatus,
            fieldErrors = issues.extractFieldErrors((error as? KitError.Validation)?.fields.orEmpty()),
            errors = issues?.get("errors") as? JsonArray,
            attemptsLeft = problem.attemptsLeft,
            retryAfterSeconds = (error as? KitError.RateLimited)?.retryAfterSeconds,
        )
    }
    response.appProblem()?.let { problem ->
        val issues = decodeProblemIssues(response.bodyText)
        val code = problem.code ?: "HTTP_${response.status}"
        val message = AgentStrings.forLocale().messageForProblemCode(code, problem.detail ?: "Request failed") ?: "Request failed"
        throw AgentCallException(
            code,
            message,
            problem.requestId,
            response.status,
            fieldErrors = issues.extractFieldErrors(),
            errors = issues?.get("errors") as? JsonArray,
            attemptsLeft = problem.attemptsLeft,
        )
    }
    return response
}

internal fun decodeProblemIssues(body: String): JsonObject? = try {
    AppJson.parseToJsonElement(body) as? JsonObject
} catch (_: SerializationException) {
    null
}

internal fun JsonObject?.extractFieldErrors(
    fallback: Map<String, List<String>> = emptyMap(),
): Map<String, List<String>> = buildMap {
    putAll(fallback)
    listOf("fields", "fieldErrors").forEach { key ->
        (this@extractFieldErrors?.get(key) as? JsonObject)?.forEach { (field, value) ->
            val messages = when (value) {
                is JsonArray -> value.mapNotNull { (it as? JsonPrimitive)?.takeIf { item -> item.isString }?.content }
                is JsonPrimitive -> if (value.isString) listOf(value.content) else emptyList()
                else -> emptyList()
            }
            if (messages.isNotEmpty()) put(field, (get(field).orEmpty() + messages).distinct())
        }
    }
}
