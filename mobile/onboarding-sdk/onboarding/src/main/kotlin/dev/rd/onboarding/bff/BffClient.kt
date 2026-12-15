package dev.rd.onboarding.bff

import dev.rd.onboarding.BuildConfig
import dev.rd.onboarding.OnboardingLogEvent
import dev.rd.onboarding.OnboardingLogger
import dev.rd.onboarding.context.DeviceContextDto
import dev.rd.onboarding.context.DeviceContextProvider
import dev.rd.onboarding.context.DeviceSnapshot
import dev.rd.onboarding.flow.SmsDelivery
import dev.rd.onboarding.flow.SmsDeliveryReason
import dev.rd.onboarding.flow.SmsDeliveryStatus
import java.io.IOException
import java.net.InetAddress
import java.security.MessageDigest
import java.util.UUID
import java.util.concurrent.TimeUnit
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import kotlinx.serialization.KSerializer
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import okhttp3.Call
import okhttp3.Callback
import okhttp3.ConnectionSpec
import okhttp3.Dns
import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response

internal enum class BffFailure {
    NETWORK, MALFORMED, SESSION_EXPIRED, VALIDATION, VERSION_CONFLICT, STEP_UNAVAILABLE, INCOMPLETE,
    RATE_LIMITED, OTP_INVALID, OTP_EXPIRED, OTP_LOCKED, OTP_COOLDOWN, EMAIL_NOT_VERIFIED, FILE_REJECTED,
    NOT_FOUND, FORBIDDEN, PAN_IN_USE, MOCK_LOCATION_BLOCKED, UNAVAILABLE, OTHER,
}

/** Typed failure from the BFF. It carries codes and counts, never request or response bodies. */
internal class BffException(
    val failure: BffFailure,
    val status: Int = 0,
    val code: String? = null,
    val retryAfterSeconds: Int? = null,
    val attemptsLeft: Int? = null,
    val fieldErrors: Set<String> = emptySet(),
    val requestId: String? = null,
    cause: Throwable? = null,
    val fieldErrorMessages: Map<String, String> = emptyMap(),
    val smsDelivery: SmsDelivery? = null,
    val detail: String? = null,
) : Exception("BFF failure $failure status=$status code=$code requestId=$requestId", cause) {
    companion object {
        fun classify(status: Int, problem: ProblemDto?, retryAfter: Int?, requestId: String?): BffException {
            val code = problem?.code.orEmpty()
            val failure = when {
                status == 401 -> BffFailure.SESSION_EXPIRED
                code == "OTP_LIMIT_REACHED" -> BffFailure.OTP_LOCKED
                code == "OTP_RESEND_COOLDOWN" -> BffFailure.OTP_COOLDOWN
                code == "OTP_INVALID" -> BffFailure.OTP_INVALID
                code == "OTP_EXPIRED" || code == "KYC_OTP_EXPIRED" -> BffFailure.OTP_EXPIRED
                code == "KYC_OTP_INVALID" -> BffFailure.OTP_INVALID
                code == "KYC_OTP_LIMIT" -> BffFailure.OTP_LOCKED
                code == "KYC_OTP_COOLDOWN" -> BffFailure.OTP_COOLDOWN
                code == "EMAIL_NOT_VERIFIED" -> BffFailure.EMAIL_NOT_VERIFIED
                code == "ONBOARDING_VERSION_MISMATCH" -> BffFailure.VERSION_CONFLICT
                code == "ONBOARDING_STATE_CONFLICT" || code == "ONBOARDING_STEP_UNAVAILABLE" -> BffFailure.STEP_UNAVAILABLE
                code == "ONBOARDING_INCOMPLETE" -> BffFailure.INCOMPLETE
                code == "UNSUPPORTED_FILE" || code == "FILE_TOO_LARGE" || status == 413 || status == 415 -> BffFailure.FILE_REJECTED
                status == 429 -> BffFailure.RATE_LIMITED
                status == 404 -> BffFailure.NOT_FOUND
                status == 403 && code == "MOCK_LOCATION_BLOCKED" -> BffFailure.MOCK_LOCATION_BLOCKED
                status == 403 && code == "ONBOARDING_PAN_IN_USE" -> BffFailure.PAN_IN_USE
                status == 403 -> BffFailure.FORBIDDEN
                status == 400 || status == 422 -> BffFailure.VALIDATION
                status == 409 -> BffFailure.STEP_UNAVAILABLE
                status >= 500 -> BffFailure.UNAVAILABLE
                else -> BffFailure.OTHER
            }
            val messages = problem?.fieldErrors.orEmpty()
            val reason = SmsDeliveryReason.entries.firstOrNull { it.name == code }
            return BffException(
                failure, status, code.ifEmpty { null }, retryAfter, problem?.attemptsLeft,
                messages.keys, problem?.requestId ?: requestId, fieldErrorMessages = messages,
                smsDelivery = reason?.let { SmsDelivery(SmsDeliveryStatus.FAILED, it, problem?.detail) },
                detail = problem?.detail?.takeIf { it.isNotBlank() },
            )
        }
    }
}

internal sealed interface ConditionalResponse {
    data object NotModified : ConditionalResponse
    data class Ok(val body: String, val etag: String?, val requestId: String, val durationMs: Long) : ConditionalResponse
}

/**
 * Thin OkHttp wrapper for /v1/onboarding. The applicant bearer token lives in memory only.
 *
 * The BFF has no token refresh call. Each authorized request slides a 15 minute idle window up to a
 * 2 hour absolute limit, so the client tracks both limits and reports SESSION_EXPIRED without a
 * request once either has passed. A 401 from the server reports the same failure.
 */
internal class BffClient(
    baseUrl: String,
    private val nowMillis: () -> Long,
    hostAddress: String? = null,
    private val allowInsecureForTests: Boolean = false,
    httpClient: OkHttpClient? = null,
    private val newId: () -> String = { UUID.randomUUID().toString() },
    private val logger: OnboardingLogger = OnboardingLogger.None,
    private val contextProvider: DeviceContextProvider? = null,
) {
    private val root: HttpUrl = requireNotNull(baseUrl.trimEnd('/').plus("/").toHttpUrlOrNull()) { "Invalid base URL" }
        .also { require(it.isHttps || allowInsecureForTests) { "HTTPS is required" } }
    private val http: OkHttpClient = httpClient ?: buildHttp(root.host, hostAddress)
    @Volatile private var token: String? = null
    @Volatile private var issuedAt = 0L
    @Volatile private var lastUsed = 0L
    @Volatile private var idleMillis = DEFAULT_IDLE_MILLIS
    @Volatile var blockMockLocation: Boolean = true
        private set
    @Volatile var acceptLanguage: String = "en"
    @Volatile var lastRequestId: String? = null
        private set
    @Volatile private var lastHeaders: Map<String, String> = emptyMap()
    private val keys = HashMap<String, String>()

    val hasToken: Boolean get() = token != null

    fun setToken(accessToken: String, expiresInSeconds: Int) {
        token = accessToken
        issuedAt = nowMillis()
        lastUsed = issuedAt
        idleMillis = expiresInSeconds * 1_000L
    }

    fun clearToken() {
        token = null
    }

    /** Fire and forget revoke. Never throws and never blocks the caller. */
    fun revokeInBackground() {
        val current = token ?: return
        token = null
        val path = "v1/onboarding/logout"
        val route = routeTemplateOf(path)
        val req = request(path).header("Authorization", "Bearer $current")
            .apply { lastHeaders.forEach { (k, v) -> header(k, v) } }
            .post(ByteArray(0).toRequestBody(null)).build()
        val requestId = req.header("X-Request-ID").orEmpty()
        val startedAt = nowMillis()
        runCatching {
            http.newCall(req).enqueue(object : Callback {
                override fun onFailure(call: Call, e: IOException) {
                    emitLog("POST", route, 0, startedAt, requestId, BffFailure.NETWORK.name)
                }

                override fun onResponse(call: Call, response: Response) {
                    val code = response.code
                    response.close()
                    emitLog("POST", route, code, startedAt, requestId, if (code in 200..299) null else "HTTP_$code")
                }
            })
        }
    }

    // ---- Calls

    suspend fun <R> get(path: String, response: KSerializer<R>, authorized: Boolean = true): R =
        execute("GET", path, request(path).get(), authorized, null) { payload ->
            decode(payload.body, response, payload.requestId)
        }

    suspend fun getConditional(
        path: String,
        ifNoneMatch: String? = null,
        authorized: Boolean = false,
    ): ConditionalResponse {
        val builder = request(path).get()
        if (!ifNoneMatch.isNullOrBlank()) {
            builder.header("If-None-Match", ifNoneMatch)
        }
        val resolvedSnapshot = contextProvider?.snapshot()
        if (resolvedSnapshot != null) {
            lastHeaders = resolvedSnapshot.headers
            resolvedSnapshot.headers.forEach { (k, v) -> builder.header(k, v) }
        }
        if (authorized) {
            val current = token ?: throw BffException(BffFailure.SESSION_EXPIRED, 401, "APPLICANT_REQUIRED")
            val now = nowMillis()
            if (now - lastUsed >= idleMillis || now - issuedAt >= ABSOLUTE_MILLIS) {
                token = null
                throw BffException(BffFailure.SESSION_EXPIRED, 401, "APPLICANT_REQUIRED")
            }
            builder.header("Authorization", "Bearer $current")
        }
        val req = builder.build()
        val requestId = req.header("X-Request-ID").orEmpty()
        val route = routeTemplateOf(path)
        val startedAt = nowMillis()
        val (status, payload, etag) = try {
            withContext(Dispatchers.IO) {
                http.newCall(req).await().use { resp ->
                    Triple(resp.code, read(resp, requestId), resp.header("ETag"))
                }
            }
        } catch (error: IOException) {
            emitLog("GET", route, 0, startedAt, requestId, BffFailure.NETWORK.name)
            throw BffException(BffFailure.NETWORK, requestId = requestId.ifEmpty { null }, cause = error)
        }
        val elapsedMs = (nowMillis() - startedAt).coerceAtLeast(0L)
        if (status == 304) {
            if (authorized) lastUsed = nowMillis()
            emitLog("GET", route, 304, startedAt, requestId, null)
            return ConditionalResponse.NotModified
        }
        if (status in 200..299) {
            if (authorized) lastUsed = nowMillis()
            emitLog("GET", route, status, startedAt, requestId, null)
            return ConditionalResponse.Ok(payload.body, etag, requestId, elapsedMs)
        }
        val problem = runCatching { bffJson.decodeFromString(ProblemDto.serializer(), payload.body) }.getOrNull()
        if (status == 401 && authorized) token = null
        val failure = BffException.classify(status, problem, payload.retryAfter, requestId.ifEmpty { null })
        emitLog("GET", route, status, startedAt, failure.requestId ?: requestId, failure.code ?: failure.failure.name)
        throw failure
    }

    suspend fun getBytes(path: String, authorized: Boolean = true): ByteArray =
        execute("GET", path, request(path, accept = "*/*").get(), authorized, null) { it.bytes }

    suspend fun <B, R> post(
        path: String,
        bodySerializer: KSerializer<B>,
        body: B,
        response: KSerializer<R>,
        authorized: Boolean = true,
        idempotent: Boolean = false,
    ): R = write("POST", path, bodySerializer, body, authorized, idempotent, response)

    suspend fun <R> postEmpty(path: String, response: KSerializer<R>, authorized: Boolean = false): R =
        execute("POST", path, request(path).post(ByteArray(0).toRequestBody(null)), authorized, null) { payload ->
            decode(payload.body, response, payload.requestId)
        }

    suspend fun <B, R> put(
        path: String,
        bodySerializer: KSerializer<B>,
        body: B,
        response: KSerializer<R>,
    ): R = write("PUT", path, bodySerializer, body, authorized = true, idempotent = true, response)

    /** Raw-body upload: the file bytes are the request body, not multipart. */
    suspend fun <R> upload(
        path: String,
        query: Map<String, String>,
        contentType: String,
        bytes: ByteArray,
        response: KSerializer<R>,
    ): R {
        val builder = request(path, query).post(bytes.toRequestBody(contentType.toMediaType()))
        val signature = signature("POST", path + query, MessageDigest.getInstance("SHA-256").digest(bytes))
        return execute("POST", path, builder, authorized = true, signature = signature) { payload ->
            decode(payload.body, response, payload.requestId)
        }
    }

    private suspend fun <B, R> write(
        method: String,
        path: String,
        serializer: KSerializer<B>,
        body: B,
        authorized: Boolean,
        idempotent: Boolean,
        response: KSerializer<R>,
    ): R {
        val rawElement = bffJson.encodeToJsonElement(serializer, body)
        val rawBytes = bffJson.encodeToString(serializer, body).toByteArray(Charsets.UTF_8)
        val sig = if (idempotent) signature(method, path, MessageDigest.getInstance("SHA-256").digest(rawBytes)) else null
        val snapshot = contextProvider?.snapshot()
        val payloadJson = if (snapshot != null && rawElement is JsonObject) {
            val enriched = JsonObject(
                rawElement + ("context" to contextJson.encodeToJsonElement(DeviceContextDto.serializer(), snapshot.context)),
            )
            bffJson.encodeToString(JsonObject.serializer(), enriched)
        } else {
            bffJson.encodeToString(serializer, body)
        }
        val bytes = payloadJson.toByteArray(Charsets.UTF_8)
        val builder = request(path).method(method, bytes.toRequestBody(JSON))
        return execute(method, path, builder, authorized, sig, snapshot) { payload ->
            decode(payload.body, response, payload.requestId)
        }
    }

    private fun signature(method: String, target: String, digest: ByteArray) =
        "$method $target ${digest.joinToString("") { "%02x".format(it) }}"

    private fun request(
        path: String,
        query: Map<String, String> = emptyMap(),
        accept: String = "application/json",
    ): Request.Builder {
        val url = root.newBuilder().addPathSegments(path).apply { query.forEach { (k, v) -> addQueryParameter(k, v) } }.build()
        return Request.Builder()
            .url(url)
            .header("Accept", accept)
            .header("Accept-Language", acceptLanguage)
            .header("X-Request-ID", newId())
            .header("X-Client", CLIENT_HEADER)
    }

    private suspend fun <R> execute(
        method: String,
        path: String,
        builder: Request.Builder,
        authorized: Boolean,
        signature: String?,
        snapshot: DeviceSnapshot? = null,
        parse: (Payload) -> R,
    ): R {
        val resolvedSnapshot = snapshot ?: contextProvider?.snapshot()
        if (resolvedSnapshot != null) {
            lastHeaders = resolvedSnapshot.headers
            resolvedSnapshot.headers.forEach { (k, v) -> builder.header(k, v) }
        }
        if (authorized) {
            val current = token ?: throw BffException(BffFailure.SESSION_EXPIRED, 401, "APPLICANT_REQUIRED")
            val now = nowMillis()
            if (now - lastUsed >= idleMillis || now - issuedAt >= ABSOLUTE_MILLIS) {
                token = null
                throw BffException(BffFailure.SESSION_EXPIRED, 401, "APPLICANT_REQUIRED")
            }
            builder.header("Authorization", "Bearer $current")
        }
        if (signature != null) {
            builder.header("Idempotency-Key", synchronized(keys) { keys.getOrPut(signature, newId) })
        }
        val request = builder.build()
        val requestId = request.header("X-Request-ID").orEmpty()
        val route = routeTemplateOf(path)
        val startedAt = nowMillis()
        val response = try {
            withContext(Dispatchers.IO) { http.newCall(request).await().use { it.code to read(it, requestId) } }
        } catch (error: IOException) {
            emitLog(method, route, 0, startedAt, requestId, BffFailure.NETWORK.name)
            throw BffException(BffFailure.NETWORK, requestId = requestId.ifEmpty { null }, cause = error)
        }
        val (status, payload) = response
        if (signature != null && status < 500) synchronized(keys) { keys.remove(signature) }
        if (status in 200..299) {
            if (authorized) lastUsed = nowMillis()
            return try {
                parse(payload).also {
                    emitLog(method, route, status, startedAt, requestId, null)
                }
            } catch (error: BffException) {
                emitLog(method, route, status, startedAt, requestId, error.code ?: error.failure.name)
                throw error
            }
        }
        val problem = runCatching { bffJson.decodeFromString(ProblemDto.serializer(), payload.body) }.getOrNull()
        if (status == 401 && authorized) token = null
        val failure = BffException.classify(status, problem, payload.retryAfter, requestId.ifEmpty { null })
        emitLog(method, route, status, startedAt, failure.requestId ?: requestId, failure.code ?: failure.failure.name)
        throw failure
    }

    private fun emitLog(
        method: String,
        routeTemplate: String,
        status: Int,
        startedAt: Long,
        requestId: String,
        failure: String?,
    ) {
        val elapsedMs = (nowMillis() - startedAt).coerceAtLeast(0L)
        runCatching {
            logger.log(OnboardingLogEvent(method, routeTemplate, status, elapsedMs, requestId, failure, CLIENT_HEADER))
        }
    }

    private class Payload(val bytes: ByteArray, val retryAfter: Int?, val requestId: String?) {
        val body: String get() = String(bytes, Charsets.UTF_8)
    }

    private fun read(response: Response, requestId: String): Payload {
        val resolvedId = response.header("X-Request-ID")?.takeIf { it.isNotBlank() } ?: requestId.ifEmpty { null }
        lastRequestId = resolvedId
        return Payload(
            response.body?.bytes() ?: ByteArray(0),
            response.header("Retry-After")?.trim()?.toIntOrNull()?.coerceIn(0, 86_400),
            resolvedId,
        )
    }

    private fun <R> decode(body: String, serializer: KSerializer<R>, requestId: String?): R = try {
        updatePolicyFromResponse(body)
        bffJson.decodeFromString(serializer, body)
    } catch (_: SerializationException) {
        throw BffException(BffFailure.MALFORMED, requestId = requestId)
    } catch (_: IllegalArgumentException) {
        throw BffException(BffFailure.MALFORMED, requestId = requestId)
    }

    private fun updatePolicyFromResponse(body: String) {
        runCatching {
            val obj = bffJson.parseToJsonElement(body) as? JsonObject ?: return
            val policyObj = obj["policy"] as? JsonObject ?: return
            val block = (policyObj["blockMockLocation"] as? JsonPrimitive)?.booleanOrNull
            if (block != null) blockMockLocation = block
        }
    }

    private suspend fun Call.await(): Response = suspendCancellableCoroutine { continuation ->
        continuation.invokeOnCancellation { cancel() }
        enqueue(object : Callback {
            override fun onFailure(call: Call, e: IOException) = continuation.resumeWithException(e)
            override fun onResponse(call: Call, response: Response) = continuation.resume(response)
        })
    }

    private fun buildHttp(host: String, hostAddress: String?): OkHttpClient {
        val builder = OkHttpClient.Builder()
            .connectTimeout(10, TimeUnit.SECONDS)
            .readTimeout(30, TimeUnit.SECONDS)
            .writeTimeout(30, TimeUnit.SECONDS)
            .followRedirects(false)
            .followSslRedirects(false)
            .connectionSpecs(
                if (allowInsecureForTests) listOf(ConnectionSpec.MODERN_TLS, ConnectionSpec.CLEARTEXT)
                else listOf(ConnectionSpec.MODERN_TLS),
            )
        if (hostAddress != null && IP_LITERAL.matches(hostAddress)) {
            // Debug builds only: the activity passes this solely for debuggable host apps.
            val address = InetAddress.getByName(hostAddress)
            builder.dns(object : Dns {
                override fun lookup(hostname: String): List<InetAddress> =
                    if (hostname.equals(host, ignoreCase = true)) listOf(address) else Dns.SYSTEM.lookup(hostname)
            })
        }
        return builder.build()
    }

    internal companion object {
        val JSON = "application/json".toMediaType()
        val contextJson = Json {
            explicitNulls = true
            encodeDefaults = true
        }
        val IP_LITERAL = Regex("[0-9]{1,3}(\\.[0-9]{1,3}){3}")
        const val DEFAULT_IDLE_MILLIS = 15 * 60_000L
        const val ABSOLUTE_MILLIS = 2 * 60 * 60_000L
        const val CLIENT_HEADER = "onboarding-sdk-android@${BuildConfig.ONBOARDING_SDK_VERSION}"
    }
}

internal fun routeTemplateOf(path: String): String {
    val clean = path.substringBefore('?').trim('/')
    val parts = clean.split('/')
    if (parts.size >= 4 && parts[0] == "v1" && parts[1] == "onboarding") {
        return when {
            parts[2] == "sessions" && parts.size == 6 && parts[4] == "otp" ->
                "/v1/onboarding/sessions/:id/otp/${parts[5]}"
            parts[2] == "lookups" && parts.size == 5 && parts[3] == "pincodes" ->
                "/v1/onboarding/lookups/pincodes/:pincode"
            parts[2] == "lookups" && parts.size == 5 && parts[3] == "ifsc" ->
                "/v1/onboarding/lookups/ifsc/:ifsc"
            parts[2] == "application" && parts.size == 5 && parts[3] == "sections" ->
                "/v1/onboarding/application/sections/:section"
            parts[2] == "application" && parts.size == 5 && parts[3] in setOf("wallet", "esign", "bank-checks") ->
                "/v1/onboarding/application/${parts[3]}/:attemptId"
            parts[2] == "application" && parts.size == 5 && parts[3] in setOf("documents", "agreement") ->
                "/v1/onboarding/application/${parts[3]}/:documentId"
            else -> "/$clean"
        }
    }
    return "/$clean"
}
