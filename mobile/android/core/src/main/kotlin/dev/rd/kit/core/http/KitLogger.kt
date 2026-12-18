package dev.rd.kit.core.http

/**
 * Redacted HTTP log event. Never contains request/response bodies, auth tokens, query parameters, or field values.
 */
data class KitLogEvent(
    val method: String,
    val routeTemplate: String,
    val status: Int,
    val durationMs: Long,
    val requestId: String,
    val failureCode: String? = null,
    val detail: String? = null,
    /** The BFF problem `reason`, when the error body had one. */
    val reason: String? = null,
)

fun interface KitLogger {
    fun log(event: KitLogEvent)

    companion object {
        val None: KitLogger = KitLogger {}
    }
}

/**
 * Strips query strings and fragments from a URL before logging.
 */
internal fun redactUrlForLog(url: String): String {
    val withoutFragment = url.substringBefore('#')
    val withoutQuery = withoutFragment.substringBefore('?')
    return if (withoutQuery.length < withoutFragment.length) "$withoutQuery?<redacted>" else withoutQuery
}
