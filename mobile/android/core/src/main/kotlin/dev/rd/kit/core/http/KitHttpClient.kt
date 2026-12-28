package dev.rd.kit.core.http

import dev.rd.kit.core.KitError
import dev.rd.kit.core.log.Redactor
import java.io.IOException
import java.io.InterruptedIOException
import java.net.InetAddress
import java.net.SocketTimeoutException
import java.util.UUID
import java.util.concurrent.TimeUnit
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import okhttp3.Call
import okhttp3.Callback
import okhttp3.ConnectionSpec
import okhttp3.Dns
import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MultipartBody
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response

sealed interface ConditionalResponse {
    data object NotModified : ConditionalResponse
    data class Ok(
        val body: String,
        val etag: String?,
        val requestId: String,
        val durationMs: Long,
    ) : ConditionalResponse
}

data class RawHttpResponse(
    val status: Int,
    val body: ByteArray,
    val etag: String?,
    val requestId: String,
    val durationMs: Long,
) {
    val bodyText: String get() = String(body, Charsets.UTF_8)
}

@Serializable
internal data class ProblemDto(
    val type: String? = null,
    val title: String? = null,
    val status: Int? = null,
    val detail: String? = null,
    val message: String? = null,
    val code: String? = null,
    val reason: String? = null,
    val requestId: String? = null,
    val fields: Map<String, List<String>>? = null,
    val fieldErrors: Map<String, String>? = null,
)

/**
 * Hardened OkHttp wrapper for FieldKit SDK modules:
 * - TLS 1.2+ (`ConnectionSpec.MODERN_TLS`) and HTTPS only
 * - Redirects disabled (`followRedirects = false`, `followSslRedirects = false`)
 * - HTTP cache disabled (`cache = null`)
 * - Origin allowlist enforced on every call
 * - Per-origin auth headers fetched per request via [authProvider]
 * - `Idempotency-Key` on writes, `X-Request-ID`, `Accept-Language`, and device context headers
 * - Redacted logging (never logs request/response bodies, auth headers, or field values)
 */
class KitHttpClient internal constructor(
    baseUrl: String,
    private val authProvider: suspend (origin: String) -> Map<String, String>? = { null },
    allowedOrigins: Set<String> = emptySet(),
    private val localeProvider: () -> String = { "en" },
    private val deviceContextProvider: DeviceContextProvider? = null,
    private val logger: KitLogger = KitLogger.None,
    debugHostAddress: String? = null,
    private val allowInsecureForTests: Boolean = false,
    httpClient: OkHttpClient? = null,
    private val nowMillis: () -> Long = System::currentTimeMillis,
    private val newId: () -> String = { UUID.randomUUID().toString() },
    private val geoProvider: (() -> GeoFix?)? = null,
    private val integrityTokenSource: IntegrityTokenSource? = null,
    private val defaultHeaders: Map<String, String> = emptyMap(),
) {
    constructor(
        baseUrl: String,
        authProvider: suspend (origin: String) -> Map<String, String>? = { null },
        allowedOrigins: Set<String> = emptySet(),
        localeProvider: () -> String = { "en" },
        deviceContextProvider: DeviceContextProvider? = null,
        logger: KitLogger = KitLogger.None,
        debugHostAddress: String? = null,
        geoProvider: (() -> GeoFix?)? = null,
        integrityTokenSource: IntegrityTokenSource? = null,
        defaultHeaders: Map<String, String> = emptyMap(),
    ) : this(
        baseUrl = baseUrl,
        authProvider = authProvider,
        allowedOrigins = allowedOrigins,
        localeProvider = localeProvider,
        deviceContextProvider = deviceContextProvider,
        logger = logger,
        debugHostAddress = debugHostAddress,
        allowInsecureForTests = false,
        geoProvider = geoProvider,
        integrityTokenSource = integrityTokenSource,
        defaultHeaders = defaultHeaders,
    )
    private val baseRoot: HttpUrl = requireNotNull(baseUrl.trimEnd('/').plus("/").toHttpUrlOrNull()) {
        "Invalid baseUrl"
    }.also {
        require(it.isHttps || allowInsecureForTests) { "HTTPS is required for baseUrl" }
    }

    private val normalizedAllowedOrigins: Set<String> = if (allowedOrigins.isEmpty()) {
        setOf(originOf(baseRoot))
    } else {
        allowedOrigins.mapNotNull { raw ->
            raw.toHttpUrlOrNull()?.let { originOf(it) }
        }.toSet()
    }

    private val okHttp: OkHttpClient = httpClient ?: buildOkHttp(
        host = baseRoot.host,
        hostAddress = debugHostAddress,
        allowInsecureForTests = allowInsecureForTests,
        geoProvider = geoProvider,
        integrityTokenSource = integrityTokenSource,
    )

    suspend fun get(
        pathOrUrl: String,
        requiresAuth: Boolean = true,
        headers: Map<String, String> = emptyMap(),
    ): RawHttpResponse = execute(
        method = "GET",
        pathOrUrl = pathOrUrl,
        body = null,
        requiresAuth = requiresAuth,
        idempotencyKey = null,
        extraHeaders = headers,
    )

    suspend fun getConditional(
        pathOrUrl: String,
        ifNoneMatch: String? = null,
        requiresAuth: Boolean = false,
    ): ConditionalResponse {
        val extra = if (!ifNoneMatch.isNullOrBlank()) mapOf("If-None-Match" to ifNoneMatch) else emptyMap()
        val response = execute(
            method = "GET",
            pathOrUrl = pathOrUrl,
            body = null,
            requiresAuth = requiresAuth,
            idempotencyKey = null,
            extraHeaders = extra,
            allowNotModified = true,
        )
        return if (response.status == 304) {
            ConditionalResponse.NotModified
        } else {
            ConditionalResponse.Ok(
                body = response.bodyText,
                etag = response.etag,
                requestId = response.requestId,
                durationMs = response.durationMs,
            )
        }
    }

    suspend fun postJson(
        pathOrUrl: String,
        jsonBody: String,
        idempotencyKey: String? = null,
        requiresAuth: Boolean = true,
        headers: Map<String, String> = emptyMap(),
        requiresIntegrity: Boolean = false,
    ): RawHttpResponse = execute(
        method = "POST",
        pathOrUrl = pathOrUrl,
        body = jsonBody.toRequestBody(JSON_MEDIA_TYPE),
        requiresAuth = requiresAuth,
        idempotencyKey = idempotencyKey ?: newId(),
        extraHeaders = headers,
        requiresIntegrity = requiresIntegrity,
    )

    suspend fun putJson(
        pathOrUrl: String,
        jsonBody: String,
        idempotencyKey: String? = null,
        requiresAuth: Boolean = true,
        headers: Map<String, String> = emptyMap(),
        requiresIntegrity: Boolean = false,
    ): RawHttpResponse = execute(
        method = "PUT",
        pathOrUrl = pathOrUrl,
        body = jsonBody.toRequestBody(JSON_MEDIA_TYPE),
        requiresAuth = requiresAuth,
        idempotencyKey = idempotencyKey ?: newId(),
        extraHeaders = headers,
        requiresIntegrity = requiresIntegrity,
    )

    suspend fun patchJson(
        pathOrUrl: String,
        jsonBody: String,
        idempotencyKey: String? = null,
        requiresAuth: Boolean = true,
        headers: Map<String, String> = emptyMap(),
        requiresIntegrity: Boolean = false,
    ): RawHttpResponse = execute(
        method = "PATCH",
        pathOrUrl = pathOrUrl,
        body = jsonBody.toRequestBody(JSON_MEDIA_TYPE),
        requiresAuth = requiresAuth,
        idempotencyKey = idempotencyKey ?: newId(),
        extraHeaders = headers,
        requiresIntegrity = requiresIntegrity,
    )

    suspend fun deleteJson(
        pathOrUrl: String,
        jsonBody: String,
        idempotencyKey: String? = null,
        requiresAuth: Boolean = true,
        headers: Map<String, String> = emptyMap(),
        requiresIntegrity: Boolean = false,
    ): RawHttpResponse = execute(
        method = "DELETE",
        pathOrUrl = pathOrUrl,
        body = jsonBody.toRequestBody(JSON_MEDIA_TYPE),
        requiresAuth = requiresAuth,
        idempotencyKey = idempotencyKey ?: newId(),
        extraHeaders = headers,
        requiresIntegrity = requiresIntegrity,
    )

    suspend fun delete(
        pathOrUrl: String,
        idempotencyKey: String? = null,
        requiresAuth: Boolean = true,
        headers: Map<String, String> = emptyMap(),
        requiresIntegrity: Boolean = false,
    ): RawHttpResponse = execute(
        method = "DELETE",
        pathOrUrl = pathOrUrl,
        body = null,
        requiresAuth = requiresAuth,
        idempotencyKey = idempotencyKey ?: newId(),
        extraHeaders = headers,
        requiresIntegrity = requiresIntegrity,
    )

    suspend fun postBytes(
        pathOrUrl: String,
        bytes: ByteArray,
        contentType: String,
        idempotencyKey: String? = null,
        requiresAuth: Boolean = true,
        headers: Map<String, String> = emptyMap(),
        requiresIntegrity: Boolean = false,
    ): RawHttpResponse = execute(
        method = "POST",
        pathOrUrl = pathOrUrl,
        body = bytes.toRequestBody(contentType.toMediaType()),
        requiresAuth = requiresAuth,
        idempotencyKey = idempotencyKey ?: newId(),
        extraHeaders = headers,
        requiresIntegrity = requiresIntegrity,
    )

    data class MultipartFilePart(
        val fieldName: String,
        val fileName: String,
        val bytes: ByteArray,
        val contentType: String,
    )

    suspend fun sendMultipart(
        method: String = "POST",
        pathOrUrl: String,
        fields: Map<String, String> = emptyMap(),
        files: List<MultipartFilePart> = emptyList(),
        idempotencyKey: String? = null,
        requiresAuth: Boolean = true,
        headers: Map<String, String> = emptyMap(),
    ): RawHttpResponse {
        val builder = MultipartBody.Builder().setType(MultipartBody.FORM)
        for ((k, v) in fields) {
            builder.addFormDataPart(k, v)
        }
        for (file in files) {
            builder.addFormDataPart(
                file.fieldName,
                file.fileName,
                file.bytes.toRequestBody(file.contentType.toMediaType()),
            )
        }
        return execute(
            method = method,
            pathOrUrl = pathOrUrl,
            body = builder.build(),
            requiresAuth = requiresAuth,
            idempotencyKey = idempotencyKey ?: newId(),
            extraHeaders = headers,
        )
    }

    /**
     * Downloads raw bytes from an explicit HTTPS URL (for example font files).
     * Does not require the URL to be in [allowedOrigins] if [enforceOriginAllowlist] is false,
     * but always enforces HTTPS (unless [allowInsecureForTests] is true) and no redirects.
     */
    suspend fun downloadBytes(
        url: String,
        enforceOriginAllowlist: Boolean = false,
    ): ByteArray {
        val target = url.toHttpUrlOrNull()
            ?: throw KitError.OriginNotAllowed(url, "Invalid URL")
        val origin = originOf(target)
        if (!target.isHttps && !allowInsecureForTests) {
            throw KitError.OriginNotAllowed(origin, "HTTPS is required")
        }
        if (enforceOriginAllowlist && origin !in normalizedAllowedOrigins) {
            throw KitError.OriginNotAllowed(origin)
        }
        val requestId = newId()
        val request = Request.Builder()
            .url(target)
            .get()
            .header("X-Request-ID", requestId)
            .build()
        val startedAt = nowMillis()
        val route = redactUrlForLog(target.encodedPath)
        val response = awaitCall(request, "GET", route, requestId, startedAt)
        if (response.status in 300..399) {
            emitLog("GET", route, response.status, startedAt, response.requestId, "REDIRECT_NOT_ALLOWED")
            throw KitError.Server("Redirects are not allowed", "REDIRECT_NOT_ALLOWED", response.requestId, response.status)
        }
        if (response.status !in 200..299) {
            throw mapError(response.status, response.bodyText, null, response.requestId)
        }
        emitLog("GET", route, response.status, startedAt, response.requestId, null)
        return response.body
    }

    private suspend fun awaitCall(
        request: Request,
        method: String,
        routeTemplate: String,
        requestId: String,
        startedAt: Long,
    ): InternalResponse = try {
        withContext(Dispatchers.IO) {
            okHttp.newCall(request).await().use { res ->
                val resolvedId = res.header("X-Request-ID")?.takeIf { it.isNotBlank() } ?: requestId
                val retryAfter = res.header("Retry-After")?.trim()?.toIntOrNull()?.coerceIn(0, 86_400)
                val etag = res.header("ETag")?.takeIf { it.isNotBlank() }
                val bytes = res.body?.bytes() ?: ByteArray(0)
                val elapsed = (nowMillis() - startedAt).coerceAtLeast(0L)
                InternalResponse(
                    status = res.code,
                    body = bytes,
                    etag = etag,
                    retryAfterSeconds = retryAfter,
                    requestId = resolvedId,
                    durationMs = elapsed,
                )
            }
        }
    } catch (e: SocketTimeoutException) {
        emitLog(method, routeTemplate, 0, startedAt, requestId, "TIMEOUT")
        throw KitError.Timeout(requestId = requestId, cause = e)
    } catch (e: InterruptedIOException) {
        emitLog(method, routeTemplate, 0, startedAt, requestId, "TIMEOUT")
        throw KitError.Timeout(requestId = requestId, cause = e)
    } catch (e: IOException) {
        emitLog(method, routeTemplate, 0, startedAt, requestId, "NETWORK_ERROR")
        throw KitError.Network(requestId = requestId, cause = e)
    }

    private fun resolveUrl(pathOrUrl: String): HttpUrl {
        if (pathOrUrl.startsWith("http://", ignoreCase = true) ||
            pathOrUrl.startsWith("https://", ignoreCase = true)
        ) {
            return pathOrUrl.toHttpUrlOrNull()
                ?: throw KitError.OriginNotAllowed(pathOrUrl, "Invalid URL")
        }
        val normalizedPath = pathOrUrl.trimStart('/')
        return baseRoot.resolve(normalizedPath)
            ?: throw KitError.OriginNotAllowed(pathOrUrl, "Invalid relative path")
    }

    private fun mapError(
        status: Int,
        bodyText: String,
        retryAfterSeconds: Int?,
        requestId: String,
        method: String? = null,
        routeTemplate: String? = null,
    ): KitError {
        val problem = runCatching { problemJson.decodeFromString(ProblemDto.serializer(), bodyText) }.getOrNull()
        val resolvedRequestId = problem?.requestId?.takeIf { it.isNotBlank() } ?: requestId
        val message = problem?.detail?.takeIf { it.isNotBlank() }
            ?: problem?.message?.takeIf { it.isNotBlank() }
            ?: problem?.title?.takeIf { it.isNotBlank() }
            ?: "Request failed ($status)"
        val code = problem?.code?.takeIf { it.isNotBlank() } ?: "HTTP_$status"

        return when {
            status == 401 -> KitError.SessionExpired(
                message = message,
                waitingForAuth = false,
                requestId = resolvedRequestId,
                problemStatus = status,
                problemBody = bodyText,
                method = method,
                route = routeTemplate?.let(Redactor::routeTemplate),
                reason = problem?.reason?.takeIf { it.isNotBlank() },
            )
            status == 429 -> KitError.RateLimited(
                retryAfterSeconds = retryAfterSeconds,
                message = message,
                requestId = resolvedRequestId,
                problemStatus = status,
                problemBody = bodyText,
            )
            status == 400 || status == 422 -> {
                val mergedFields = buildMap<String, List<String>> {
                    problem?.fields?.forEach { (k, v) -> put(k, v) }
                    problem?.fieldErrors?.forEach { (k, v) ->
                        if (k !in this) put(k, listOf(v))
                    }
                }
                KitError.Validation(
                    fields = mergedFields,
                    message = message,
                    requestId = resolvedRequestId,
                    problemStatus = status,
                    problemBody = bodyText,
                )
            }
            else -> KitError.Server(
                message = message,
                code = code,
                requestId = resolvedRequestId,
                status = status,
                problemBody = bodyText,
            )
        }
    }

    private fun problemReasonOf(bodyText: String): String? =
        runCatching { problemJson.decodeFromString(ProblemDto.serializer(), bodyText) }.getOrNull()
            ?.reason?.takeIf { it.isNotBlank() }

    private fun emitLog(
        method: String,
        routeTemplate: String,
        status: Int,
        startedAt: Long,
        requestId: String,
        failureCode: String?,
        reason: String? = null,
    ) {
        val elapsed = (nowMillis() - startedAt).coerceAtLeast(0L)
        runCatching {
            logger.log(
                KitLogEvent(
                    method = method,
                    routeTemplate = routeTemplate,
                    status = status,
                    durationMs = elapsed,
                    requestId = requestId,
                    failureCode = failureCode,
                    reason = reason,
                ),
            )
        }
    }

    private class InternalResponse(
        val status: Int,
        val body: ByteArray,
        val etag: String?,
        val retryAfterSeconds: Int?,
        val requestId: String,
        val durationMs: Long,
    ) {
        val bodyText: String get() = String(body, Charsets.UTF_8)
        fun toRaw(): RawHttpResponse = RawHttpResponse(status, body, etag, requestId, durationMs)
    }

    private suspend fun execute(
        method: String,
        pathOrUrl: String,
        body: RequestBody?,
        requiresAuth: Boolean,
        idempotencyKey: String?,
        extraHeaders: Map<String, String>,
        requiresIntegrity: Boolean = false,
    ): RawHttpResponse = execute(
        method = method,
        pathOrUrl = pathOrUrl,
        body = body,
        requiresAuth = requiresAuth,
        idempotencyKey = idempotencyKey,
        extraHeaders = extraHeaders,
        allowNotModified = false,
        requiresIntegrity = requiresIntegrity,
    )

    private suspend fun execute(
        method: String,
        pathOrUrl: String,
        body: RequestBody?,
        requiresAuth: Boolean,
        idempotencyKey: String?,
        extraHeaders: Map<String, String>,
        allowNotModified: Boolean,
        requiresIntegrity: Boolean = false,
    ): RawHttpResponse {
        val target = resolveUrl(pathOrUrl)
        val origin = originOf(target)
        if (!target.isHttps && !allowInsecureForTests) {
            throw KitError.OriginNotAllowed(origin, "HTTPS is required")
        }
        if (origin !in normalizedAllowedOrigins) {
            throw KitError.OriginNotAllowed(origin)
        }

        val authHeaders = authProvider(origin)
        if (requiresAuth && authHeaders == null) {
            throw KitError.SessionExpired(
                message = "Waiting for sign-in",
                waitingForAuth = true,
                method = method,
                route = Redactor.routeTemplate(ApiPaths.routeTemplateOf(target.encodedPath)),
                reason = "NO_AUTH_HEADERS",
            )
        }

        val requestId = newId()
        val routeTemplate = ApiPaths.routeTemplateOf(target.encodedPath)
        val builder = Request.Builder()
            .url(target)
            .method(method, body)
            .header("X-Request-ID", requestId)
            .header("Accept-Language", localeProvider().ifBlank { "en" })
        if (requiresIntegrity) {
            builder.tag(IntegrityRequiredTag::class.java, IntegrityRequiredTag)
        }

        if (idempotencyKey != null || method in WRITE_METHODS) {
            builder.header("Idempotency-Key", idempotencyKey ?: newId())
        }

        defaultHeaders.forEach { (k, v) ->
            builder.header(k, v)
        }
        deviceContextProvider?.headers()?.forEach { (k, v) ->
            builder.header(k, v)
        }
        authHeaders?.forEach { (k, v) ->
            builder.header(k, v)
        }
        extraHeaders.forEach { (k, v) ->
            builder.header(k, v)
        }

        val startedAt = nowMillis()
        val result = awaitCall(builder.build(), method, routeTemplate, requestId, startedAt)

        if (allowNotModified && result.status == 304) {
            emitLog(method, routeTemplate, 304, startedAt, result.requestId, null)
            return result.toRaw()
        }
        if (result.status in 300..399) {
            emitLog(method, routeTemplate, result.status, startedAt, result.requestId, "REDIRECT_NOT_ALLOWED")
            throw KitError.Server(
                message = "Redirects are not allowed",
                code = "REDIRECT_NOT_ALLOWED",
                requestId = result.requestId,
                status = result.status,
            )
        }
        if (result.status in 200..299) {
            emitLog(method, routeTemplate, result.status, startedAt, result.requestId, null)
            return result.toRaw()
        }

        val error = mapError(result.status, result.bodyText, result.retryAfterSeconds, result.requestId, method, routeTemplate)
        val reason = (error as? KitError.SessionExpired)?.reason ?: problemReasonOf(result.bodyText)
        emitLog(method, routeTemplate, result.status, startedAt, error.requestId ?: result.requestId, error.code, reason)
        throw error
    }

    companion object {
        fun forLocalhostTest(
            baseUrl: String,
            authProvider: suspend (origin: String) -> Map<String, String>? = { null },
        ): KitHttpClient {
            val url = requireNotNull(baseUrl.toHttpUrlOrNull()) { "Invalid baseUrl" }
            require(url.host == "localhost" || url.host == "127.0.0.1") {
                "forLocalhostTest only allows localhost/127.0.0.1"
            }
            return KitHttpClient(
                baseUrl = baseUrl,
                authProvider = authProvider,
                allowInsecureForTests = true,
            )
        }

        private val JSON_MEDIA_TYPE = "application/json; charset=utf-8".toMediaType()
        private val WRITE_METHODS = setOf("POST", "PUT", "PATCH", "DELETE")
        private val IP_LITERAL = Regex("[0-9]{1,3}(\\.[0-9]{1,3}){3}")
        private val problemJson = Json {
            ignoreUnknownKeys = true
            explicitNulls = false
        }

        internal fun originOf(url: HttpUrl): String {
            val defaultPort = if (url.isHttps) 443 else 80
            return if (url.port == defaultPort) {
                "${url.scheme}://${url.host}"
            } else {
                "${url.scheme}://${url.host}:${url.port}"
            }
        }

        private suspend fun Call.await(): Response = suspendCancellableCoroutine { continuation ->
            continuation.invokeOnCancellation { cancel() }
            enqueue(object : Callback {
                override fun onFailure(call: Call, e: IOException) = continuation.resumeWithException(e)
                override fun onResponse(call: Call, response: Response) = continuation.resume(response)
            })
        }

        fun newHardenedOkHttpClient(
            host: String,
            hostAddress: String? = null,
            allowInsecureForTests: Boolean = false,
        ): OkHttpClient = buildOkHttp(
            host = host,
            hostAddress = hostAddress,
            allowInsecureForTests = allowInsecureForTests,
            geoProvider = null,
            integrityTokenSource = null,
        )

        private fun buildOkHttp(
            host: String,
            hostAddress: String?,
            allowInsecureForTests: Boolean,
            geoProvider: (() -> GeoFix?)?,
            integrityTokenSource: IntegrityTokenSource?,
        ): OkHttpClient {
            val builder = OkHttpClient.Builder()
                .connectTimeout(10, TimeUnit.SECONDS)
                .readTimeout(30, TimeUnit.SECONDS)
                .writeTimeout(30, TimeUnit.SECONDS)
                .followRedirects(false)
                .followSslRedirects(false)
                .cache(null)
                .apply {
                    if (geoProvider != null) addInterceptor(GeoHeaderInterceptor(geoProvider))
                    if (integrityTokenSource != null) addInterceptor(IntegrityInterceptor(integrityTokenSource))
                }
                .connectionSpecs(
                    if (allowInsecureForTests) {
                        listOf(ConnectionSpec.MODERN_TLS, ConnectionSpec.CLEARTEXT)
                    } else {
                        listOf(ConnectionSpec.MODERN_TLS)
                    },
                )
            if (hostAddress != null && IP_LITERAL.matches(hostAddress)) {
                val address = InetAddress.getByName(hostAddress)
                builder.dns(object : Dns {
                    override fun lookup(hostname: String): List<InetAddress> =
                        if (hostname.equals(host, ignoreCase = true)) listOf(address) else Dns.SYSTEM.lookup(hostname)
                })
            }
            return builder.build()
        }
    }
}
