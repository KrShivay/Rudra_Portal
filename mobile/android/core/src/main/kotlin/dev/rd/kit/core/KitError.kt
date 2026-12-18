package dev.rd.kit.core

/**
 * Typed errors returned or thrown by `:core` and downstream SDK modules.
 * Never exposes raw exceptions, request bodies, or field values.
 */
sealed class KitError(
    override val message: String,
    val code: String,
    val requestId: String? = null,
    cause: Throwable? = null,
    /** HTTP status of a server problem response, when there was one. */
    val problemStatus: Int? = null,
    /** Raw problem+json body, so callers can read service-specific fields (code, attemptsLeft). */
    val problemBody: String? = null,
) : Exception(message, cause) {

    class Network(
        message: String = "Network request failed",
        requestId: String? = null,
        cause: Throwable? = null,
    ) : KitError(message, code = "NETWORK_ERROR", requestId = requestId, cause = cause)

    class Timeout(
        message: String = "Request timed out",
        requestId: String? = null,
        cause: Throwable? = null,
    ) : KitError(message, code = "TIMEOUT", requestId = requestId, cause = cause)

    class SessionExpired(
        message: String = "Session expired or authentication required",
        val waitingForAuth: Boolean = false,
        requestId: String? = null,
        problemStatus: Int? = null,
        problemBody: String? = null,
        /** The call that returned 401: HTTP method and route template (no IDs or query). */
        val method: String? = null,
        val route: String? = null,
        /** The BFF problem `reason`, when present. */
        val reason: String? = null,
    ) : KitError(
        message,
        code = if (waitingForAuth) "WAITING_FOR_SIGN_IN" else "SESSION_EXPIRED",
        requestId = requestId,
        problemStatus = problemStatus,
        problemBody = problemBody,
    )

    class Validation(
        val fields: Map<String, List<String>>,
        message: String = "Validation failed",
        requestId: String? = null,
        problemStatus: Int? = null,
        problemBody: String? = null,
    ) : KitError(
        message,
        code = "VALIDATION_ERROR",
        requestId = requestId,
        problemStatus = problemStatus,
        problemBody = problemBody,
    )

    class RateLimited(
        val retryAfterSeconds: Int?,
        message: String = "Too many requests",
        requestId: String? = null,
        problemStatus: Int? = null,
        problemBody: String? = null,
    ) : KitError(
        message,
        code = "RATE_LIMITED",
        requestId = requestId,
        problemStatus = problemStatus,
        problemBody = problemBody,
    )

    class Server(
        message: String,
        code: String,
        requestId: String? = null,
        val status: Int = 500,
        problemBody: String? = null,
    ) : KitError(message, code = code, requestId = requestId, problemStatus = status, problemBody = problemBody)

    class OriginNotAllowed(
        val origin: String,
        message: String = "Origin is not allowed: $origin",
    ) : KitError(message, code = "ORIGIN_NOT_ALLOWED")

    class SdkUpdateRequired(
        val minSdkVersion: String,
        message: String = "SDK update required (minimum $minSdkVersion)",
    ) : KitError(message, code = "SDK_UPDATE_REQUIRED")
}
