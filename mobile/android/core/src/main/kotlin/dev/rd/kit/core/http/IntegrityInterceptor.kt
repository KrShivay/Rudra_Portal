package dev.rd.kit.core.http

import java.security.MessageDigest
import java.util.Base64
import java.util.Locale
import okhttp3.Interceptor
import okhttp3.Response
import okio.Buffer

/** Marker tag attached to OkHttp requests whose generated [AppRoute.requiresIntegrity] is true. */
internal object IntegrityRequiredTag

sealed interface IntegrityTokenResult {
    data class Token(val value: String) : IntegrityTokenResult
    data class Unavailable(val reason: String) : IntegrityTokenResult
}

interface IntegrityTokenSource {
    fun prepare(force: Boolean = false) {}
    fun token(requestHash: String): IntegrityTokenResult
}

fun computeIntegrityRequestHash(
    method: String,
    pathWithoutQuery: String,
    idempotencyKey: String,
    bodyBytes: ByteArray,
    xGeo: String,
): String {
    val bodySha256Hex = sha256Hex(bodyBytes)
    val canonical = "rd-integrity-v1\n${method.uppercase(Locale.US)}\n$pathWithoutQuery\n$idempotencyKey\n$bodySha256Hex\n$xGeo"
    val digest = MessageDigest.getInstance("SHA-256").digest(canonical.toByteArray(Charsets.UTF_8))
    return Base64.getUrlEncoder().withoutPadding().encodeToString(digest)
}

internal fun sha256Hex(bytes: ByteArray): String {
    val digest = MessageDigest.getInstance("SHA-256").digest(bytes)
    val out = StringBuilder(digest.size * 2)
    for (b in digest) {
        val v = b.toInt() and 0xff
        out.append(HEX_CHARS[v ushr 4])
        out.append(HEX_CHARS[v and 0x0f])
    }
    return out.toString()
}

private val HEX_CHARS = charArrayOf(
    '0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'a', 'b', 'c', 'd', 'e', 'f',
)

private fun sanitizeUnavailableReason(reason: String): String =
    reason.trim()
        .replace(Regex("[^A-Za-z0-9._-]"), "_")
        .ifBlank { "UNAVAILABLE" }
        .take(64)

/**
 * Attaches `X-Integrity` on requests marked with [IntegrityRequiredTag].
 * Must be registered after [GeoHeaderInterceptor] so `Idempotency-Key` and `X-Geo` are finalized.
 */
class IntegrityInterceptor(
    private val tokenSource: IntegrityTokenSource,
) : Interceptor {
    override fun intercept(chain: Interceptor.Chain): Response {
        val request = chain.request()
        if (request.tag(IntegrityRequiredTag::class.java) == null) {
            return chain.proceed(request)
        }
        if (request.header("X-Integrity") != null) {
            return chain.proceed(request)
        }
        val bodyBytes = request.body?.let { body ->
            val buffer = Buffer()
            body.writeTo(buffer)
            buffer.readByteArray()
        } ?: ByteArray(0)
        val requestHash = computeIntegrityRequestHash(
            method = request.method,
            pathWithoutQuery = request.url.encodedPath,
            idempotencyKey = request.header("Idempotency-Key").orEmpty(),
            bodyBytes = bodyBytes,
            xGeo = request.header("X-Geo").orEmpty(),
        )
        val headerValue = when (val result = tokenSource.token(requestHash)) {
            is IntegrityTokenResult.Token -> result.value
            is IntegrityTokenResult.Unavailable -> "unavailable;${sanitizeUnavailableReason(result.reason)}"
        }
        return chain.proceed(
            request.newBuilder()
                .header("X-Integrity", headerValue)
                .build(),
        )
    }
}
