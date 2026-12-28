package dev.rd.session

import dev.rd.kit.core.KitError
import dev.rd.kit.core.http.KitHttpClient
import dev.rd.kit.core.http.RawHttpResponse
import kotlinx.serialization.ExperimentalSerializationApi
import kotlinx.serialization.Serializable
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement

/** Shared problem payload decoded from BFF error responses across agent and sales apps. */
@Serializable
data class SessionProblem(
    val type: String? = null,
    val title: String? = null,
    val status: Long? = null,
    val code: String? = null,
    val reason: String? = null,
    val detail: String? = null,
    val requestId: String? = null,
    val moneyBlockedUntil: String? = null,
    val attemptsLeft: Long? = null,
    val required: List<String>? = null,
    val fieldErrors: JsonElement? = null,
)

interface SessionTransport {
    suspend fun get(
        pathOrUrl: String,
        requiresAuth: Boolean = true,
        headers: Map<String, String> = emptyMap(),
    ): RawHttpResponse

    suspend fun postJson(
        pathOrUrl: String,
        jsonBody: String,
        idempotencyKey: String? = null,
        requiresAuth: Boolean = true,
        headers: Map<String, String> = emptyMap(),
    ): RawHttpResponse

    suspend fun postJson(
        pathOrUrl: String,
        jsonBody: String,
        idempotencyKey: String? = null,
        requiresAuth: Boolean = true,
        headers: Map<String, String> = emptyMap(),
        requiresIntegrity: Boolean,
    ): RawHttpResponse = postJson(pathOrUrl, jsonBody, idempotencyKey, requiresAuth, headers)

    suspend fun putJson(
        pathOrUrl: String,
        jsonBody: String,
        idempotencyKey: String? = null,
        requiresAuth: Boolean = true,
        headers: Map<String, String> = emptyMap(),
    ): RawHttpResponse

    suspend fun putJson(
        pathOrUrl: String,
        jsonBody: String,
        idempotencyKey: String? = null,
        requiresAuth: Boolean = true,
        headers: Map<String, String> = emptyMap(),
        requiresIntegrity: Boolean,
    ): RawHttpResponse = putJson(pathOrUrl, jsonBody, idempotencyKey, requiresAuth, headers)

    suspend fun patchJson(
        pathOrUrl: String,
        jsonBody: String,
        idempotencyKey: String? = null,
        requiresAuth: Boolean = true,
        headers: Map<String, String> = emptyMap(),
    ): RawHttpResponse = throw UnsupportedOperationException("This transport does not send PATCH requests")

    suspend fun patchJson(
        pathOrUrl: String,
        jsonBody: String,
        idempotencyKey: String? = null,
        requiresAuth: Boolean = true,
        headers: Map<String, String> = emptyMap(),
        requiresIntegrity: Boolean,
    ): RawHttpResponse = patchJson(pathOrUrl, jsonBody, idempotencyKey, requiresAuth, headers)

    suspend fun delete(
        pathOrUrl: String,
        idempotencyKey: String? = null,
        requiresAuth: Boolean = true,
        headers: Map<String, String> = emptyMap(),
    ): RawHttpResponse

    suspend fun delete(
        pathOrUrl: String,
        idempotencyKey: String? = null,
        requiresAuth: Boolean = true,
        headers: Map<String, String> = emptyMap(),
        requiresIntegrity: Boolean,
    ): RawHttpResponse = delete(pathOrUrl, idempotencyKey, requiresAuth, headers)

    suspend fun deleteJson(
        pathOrUrl: String,
        jsonBody: String,
        idempotencyKey: String? = null,
        requiresAuth: Boolean = true,
        headers: Map<String, String> = emptyMap(),
    ): RawHttpResponse = throw UnsupportedOperationException("This transport does not send JSON DELETE requests")

    suspend fun deleteJson(
        pathOrUrl: String,
        jsonBody: String,
        idempotencyKey: String? = null,
        requiresAuth: Boolean = true,
        headers: Map<String, String> = emptyMap(),
        requiresIntegrity: Boolean,
    ): RawHttpResponse = deleteJson(pathOrUrl, jsonBody, idempotencyKey, requiresAuth, headers)

    suspend fun postBytes(
        pathOrUrl: String,
        bytes: ByteArray,
        contentType: String,
        idempotencyKey: String? = null,
        requiresAuth: Boolean = true,
        headers: Map<String, String> = emptyMap(),
    ): RawHttpResponse = throw UnsupportedOperationException("This transport does not upload files")

    suspend fun postBytes(
        pathOrUrl: String,
        bytes: ByteArray,
        contentType: String,
        idempotencyKey: String? = null,
        requiresAuth: Boolean = true,
        headers: Map<String, String> = emptyMap(),
        requiresIntegrity: Boolean,
    ): RawHttpResponse = postBytes(pathOrUrl, bytes, contentType, idempotencyKey, requiresAuth, headers)
}

/** Sent on every app request; the server refuses sign-in/unlock for builds below its minimum. */
fun appVersionHeaders(versionCode: Int): Map<String, String> = mapOf("X-App-Version-Code" to versionCode.toString())

/** The session supplies bearer headers explicitly. Use a client without a session auth provider. */
class KitSessionTransport(
    private val client: KitHttpClient,
    private val onLocationProblem: (SessionProblem) -> Unit = {},
) : SessionTransport {
    private suspend inline fun runCall(block: () -> RawHttpResponse): RawHttpResponse {
        return try {
            val response = block()
            response.sessionProblem()?.takeIf { it.isLocationProblem() }?.let(onLocationProblem)
            response
        } catch (error: KitError) {
            val problem = error.sessionProblem()
            if (problem.isLocationProblem()) {
                onLocationProblem(problem)
            }
            throw error
        }
    }

    override suspend fun get(pathOrUrl: String, requiresAuth: Boolean, headers: Map<String, String>) =
        runCall { client.get(pathOrUrl, needsAuthProvider(requiresAuth, headers), headers) }

    override suspend fun postJson(
        pathOrUrl: String,
        jsonBody: String,
        idempotencyKey: String?,
        requiresAuth: Boolean,
        headers: Map<String, String>,
    ) = postJson(pathOrUrl, jsonBody, idempotencyKey, requiresAuth, headers, requiresIntegrity = false)

    override suspend fun postJson(
        pathOrUrl: String,
        jsonBody: String,
        idempotencyKey: String?,
        requiresAuth: Boolean,
        headers: Map<String, String>,
        requiresIntegrity: Boolean,
    ) = runCall {
        client.postJson(pathOrUrl, jsonBody, idempotencyKey, needsAuthProvider(requiresAuth, headers), headers, requiresIntegrity)
    }

    override suspend fun putJson(
        pathOrUrl: String,
        jsonBody: String,
        idempotencyKey: String?,
        requiresAuth: Boolean,
        headers: Map<String, String>,
    ) = putJson(pathOrUrl, jsonBody, idempotencyKey, requiresAuth, headers, requiresIntegrity = false)

    override suspend fun putJson(
        pathOrUrl: String,
        jsonBody: String,
        idempotencyKey: String?,
        requiresAuth: Boolean,
        headers: Map<String, String>,
        requiresIntegrity: Boolean,
    ) = runCall {
        client.putJson(pathOrUrl, jsonBody, idempotencyKey, needsAuthProvider(requiresAuth, headers), headers, requiresIntegrity)
    }

    override suspend fun patchJson(
        pathOrUrl: String,
        jsonBody: String,
        idempotencyKey: String?,
        requiresAuth: Boolean,
        headers: Map<String, String>,
    ) = patchJson(pathOrUrl, jsonBody, idempotencyKey, requiresAuth, headers, requiresIntegrity = false)

    override suspend fun patchJson(
        pathOrUrl: String,
        jsonBody: String,
        idempotencyKey: String?,
        requiresAuth: Boolean,
        headers: Map<String, String>,
        requiresIntegrity: Boolean,
    ) = runCall {
        client.patchJson(pathOrUrl, jsonBody, idempotencyKey, needsAuthProvider(requiresAuth, headers), headers, requiresIntegrity)
    }

    override suspend fun delete(
        pathOrUrl: String,
        idempotencyKey: String?,
        requiresAuth: Boolean,
        headers: Map<String, String>,
    ) = delete(pathOrUrl, idempotencyKey, requiresAuth, headers, requiresIntegrity = false)

    override suspend fun delete(
        pathOrUrl: String,
        idempotencyKey: String?,
        requiresAuth: Boolean,
        headers: Map<String, String>,
        requiresIntegrity: Boolean,
    ) = runCall {
        client.delete(pathOrUrl, idempotencyKey, needsAuthProvider(requiresAuth, headers), headers, requiresIntegrity)
    }

    override suspend fun deleteJson(
        pathOrUrl: String,
        jsonBody: String,
        idempotencyKey: String?,
        requiresAuth: Boolean,
        headers: Map<String, String>,
    ) = deleteJson(pathOrUrl, jsonBody, idempotencyKey, requiresAuth, headers, requiresIntegrity = false)

    override suspend fun deleteJson(
        pathOrUrl: String,
        jsonBody: String,
        idempotencyKey: String?,
        requiresAuth: Boolean,
        headers: Map<String, String>,
        requiresIntegrity: Boolean,
    ) = runCall {
        client.deleteJson(pathOrUrl, jsonBody, idempotencyKey, needsAuthProvider(requiresAuth, headers), headers, requiresIntegrity)
    }

    override suspend fun postBytes(
        pathOrUrl: String,
        bytes: ByteArray,
        contentType: String,
        idempotencyKey: String?,
        requiresAuth: Boolean,
        headers: Map<String, String>,
    ) = postBytes(pathOrUrl, bytes, contentType, idempotencyKey, requiresAuth, headers, requiresIntegrity = false)

    override suspend fun postBytes(
        pathOrUrl: String,
        bytes: ByteArray,
        contentType: String,
        idempotencyKey: String?,
        requiresAuth: Boolean,
        headers: Map<String, String>,
        requiresIntegrity: Boolean,
    ) = runCall {
        client.postBytes(pathOrUrl, bytes, contentType, idempotencyKey, needsAuthProvider(requiresAuth, headers), headers, requiresIntegrity)
    }

    private fun needsAuthProvider(requiresAuth: Boolean, headers: Map<String, String>): Boolean =
        requiresAuth && headers.none { (name, value) -> name.equals("Authorization", ignoreCase = true) && value.isNotBlank() }
}

@OptIn(ExperimentalSerializationApi::class)
val SessionJson = Json {
    ignoreUnknownKeys = true
    explicitNulls = false
    encodeDefaults = false
}

fun decodeSessionProblem(body: String): SessionProblem? = try {
    SessionJson.decodeFromString(SessionProblem.serializer(), body)
} catch (_: SerializationException) {
    null
}

fun RawHttpResponse.sessionProblem(): SessionProblem? {
    if (status in 200..299) return null
    val problem = decodeSessionProblem(bodyText)
    return SessionProblem(
        status = status.toLong(),
        code = problem?.code ?: if (status == 401) "SESSION_EXPIRED" else "HTTP_$status",
        detail = problem?.detail,
        requestId = problem?.requestId ?: requestId,
        attemptsLeft = problem?.attemptsLeft,
        reason = problem?.reason,
        fieldErrors = problem?.fieldErrors,
    )
}

fun KitError.sessionProblem(): SessionProblem {
    val body = problemBody?.let(::decodeSessionProblem)
    if (body?.code != null) {
        return body.copy(
            status = body.status ?: problemStatus?.toLong(),
            requestId = body.requestId ?: requestId,
        )
    }
    return kitProblem()
}

fun SessionProblem.isLocationProblem(): Boolean =
    code == "LOCATION_REQUIRED" || code == "LOCATION_STALE" || (status == 428L && code != "INTEGRITY_REQUIRED")

private fun KitError.kitProblem(): SessionProblem = SessionProblem(
    code = code,
    detail = message,
    requestId = requestId,
    status = when (this) {
        is KitError.Server -> status.toLong()
        is KitError.SessionExpired -> 401
        is KitError.RateLimited -> 429
        else -> null
    },
)
