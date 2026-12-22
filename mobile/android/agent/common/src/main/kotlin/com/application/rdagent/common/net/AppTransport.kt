package com.application.rdagent.common.net

import com.application.rdagent.common.api.generated.AppProblem
import dev.rd.kit.core.KitError
import dev.rd.kit.core.http.KitHttpClient
import dev.rd.kit.core.http.RawHttpResponse
import kotlinx.serialization.ExperimentalSerializationApi
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.Json

interface AppTransport {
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

    suspend fun putJson(
        pathOrUrl: String,
        jsonBody: String,
        idempotencyKey: String? = null,
        requiresAuth: Boolean = true,
        headers: Map<String, String> = emptyMap(),
    ): RawHttpResponse

    suspend fun patchJson(
        pathOrUrl: String,
        jsonBody: String,
        idempotencyKey: String? = null,
        requiresAuth: Boolean = true,
        headers: Map<String, String> = emptyMap(),
    ): RawHttpResponse = throw UnsupportedOperationException("This transport does not send PATCH requests")

    suspend fun delete(
        pathOrUrl: String,
        idempotencyKey: String? = null,
        requiresAuth: Boolean = true,
        headers: Map<String, String> = emptyMap(),
    ): RawHttpResponse

    suspend fun deleteJson(
        pathOrUrl: String,
        jsonBody: String,
        idempotencyKey: String? = null,
        requiresAuth: Boolean = true,
        headers: Map<String, String> = emptyMap(),
    ): RawHttpResponse = throw UnsupportedOperationException("This transport does not send JSON DELETE requests")

    /** Raw file upload (e.g. a credit deposit slip). Test transports may leave it unsupported. */
    suspend fun postBytes(
        pathOrUrl: String,
        bytes: ByteArray,
        contentType: String,
        idempotencyKey: String? = null,
        requiresAuth: Boolean = true,
        headers: Map<String, String> = emptyMap(),
    ): RawHttpResponse = throw UnsupportedOperationException("This transport does not upload files")
}

/** The session supplies bearer headers explicitly. Use a client without a session auth provider. */
class KitAppTransport(
    private val client: KitHttpClient,
    private val onLocationProblem: (AppProblem) -> Unit = {},
) : AppTransport {
    private suspend inline fun runCall(block: () -> RawHttpResponse): RawHttpResponse {
        return try {
            val response = block()
            response.appProblem()?.takeIf { it.isLocationProblem() }?.let(onLocationProblem)
            response
        } catch (error: KitError) {
            val problem = error.appProblem()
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
    ) = runCall { client.postJson(pathOrUrl, jsonBody, idempotencyKey, needsAuthProvider(requiresAuth, headers), headers) }

    override suspend fun putJson(
        pathOrUrl: String,
        jsonBody: String,
        idempotencyKey: String?,
        requiresAuth: Boolean,
        headers: Map<String, String>,
    ) = runCall { client.putJson(pathOrUrl, jsonBody, idempotencyKey, needsAuthProvider(requiresAuth, headers), headers) }

    override suspend fun patchJson(
        pathOrUrl: String,
        jsonBody: String,
        idempotencyKey: String?,
        requiresAuth: Boolean,
        headers: Map<String, String>,
    ) = runCall { client.patchJson(pathOrUrl, jsonBody, idempotencyKey, needsAuthProvider(requiresAuth, headers), headers) }

    override suspend fun delete(
        pathOrUrl: String,
        idempotencyKey: String?,
        requiresAuth: Boolean,
        headers: Map<String, String>,
    ) = runCall { client.delete(pathOrUrl, idempotencyKey, needsAuthProvider(requiresAuth, headers), headers) }

    override suspend fun deleteJson(
        pathOrUrl: String,
        jsonBody: String,
        idempotencyKey: String?,
        requiresAuth: Boolean,
        headers: Map<String, String>,
    ) = runCall { client.deleteJson(pathOrUrl, jsonBody, idempotencyKey, needsAuthProvider(requiresAuth, headers), headers) }

    override suspend fun postBytes(
        pathOrUrl: String,
        bytes: ByteArray,
        contentType: String,
        idempotencyKey: String?,
        requiresAuth: Boolean,
        headers: Map<String, String>,
    ) = runCall { client.postBytes(pathOrUrl, bytes, contentType, idempotencyKey, needsAuthProvider(requiresAuth, headers), headers) }

    private fun needsAuthProvider(requiresAuth: Boolean, headers: Map<String, String>): Boolean =
        requiresAuth && headers.none { (name, value) -> name.equals("Authorization", ignoreCase = true) && value.isNotBlank() }
}

@OptIn(ExperimentalSerializationApi::class)
val AppJson = Json {
    ignoreUnknownKeys = true
    explicitNulls = false
    encodeDefaults = false
}

fun decodeAppProblem(body: String): AppProblem? = try {
    AppJson.decodeFromString(AppProblem.serializer(), body)
} catch (_: SerializationException) {
    null
}

internal fun RawHttpResponse.appProblem(): AppProblem? {
    if (status in 200..299) return null
    val problem = decodeAppProblem(bodyText)
    return AppProblem(
        status = status.toLong(),
        code = problem?.code ?: if (status == 401) "SESSION_EXPIRED" else "HTTP_$status",
        detail = problem?.detail,
        requestId = problem?.requestId ?: requestId,
        attemptsLeft = problem?.attemptsLeft,
    )
}

internal fun KitError.appProblem(): AppProblem {
    // Prefer the BFF problem body: the kit maps 400/422/401 to generic types and drops the code.
    val body = problemBody?.let(::decodeAppProblem)
    if (body?.code != null) {
        return body.copy(
            status = body.status ?: problemStatus?.toLong(),
            requestId = body.requestId ?: requestId,
        )
    }
    return kitProblem()
}

internal fun AppProblem.isLocationProblem(): Boolean =
    status == 428L || code == "LOCATION_REQUIRED" || code == "LOCATION_STALE"

private fun KitError.kitProblem(): AppProblem = AppProblem(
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

