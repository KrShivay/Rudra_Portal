package dev.rd.kit.core.log

import dev.rd.kit.core.http.KitLogEvent
import dev.rd.kit.core.http.KitLogger

fun interface LogSink {
    fun write(level: LogLevel, tag: String, message: String)

    companion object {
        val None = LogSink { _, _, _ -> }
    }
}

/** Receives redacted breadcrumbs and reports (the Sentry bridge). Never given raw text. */
interface DiagnosticsReporter {
    fun breadcrumb(breadcrumb: Breadcrumb) {}
    fun report(level: LogLevel, message: String, tags: Map<String, String>) {}

    companion object {
        val None: DiagnosticsReporter = object : DiagnosticsReporter {}
    }
}

/** Facts about the call or local step that ended a session. */
data class SessionEndInfo(
    val source: String,
    val method: String? = null,
    val route: String? = null,
    val status: Int? = null,
    val requestId: String? = null,
    val code: String? = null,
    val reason: String? = null,
)

/**
 * The one redacted logger. [minLevel] decides what reaches [sink] (release uses WARN, so only warnings and errors);
 * every event is still kept as a breadcrumb and forwarded to [reporter].
 */
class Diagnostics(
    private val sink: LogSink = LogSink.None,
    private val minLevel: LogLevel = LogLevel.WARN,
    val breadcrumbs: BreadcrumbBuffer = BreadcrumbBuffer(),
    private val reporter: DiagnosticsReporter = DiagnosticsReporter.None,
    private val clock: () -> Long = System::currentTimeMillis,
) {
    @Volatile private var lastUnauthorized: Pair<Long, SessionEndInfo>? = null

    /** For [dev.rd.kit.core.FieldKit] / [dev.rd.kit.core.http.KitHttpClient]. */
    val httpLogger: KitLogger = KitLogger { http(it) }

    fun log(level: LogLevel, tag: String, message: String) {
        val safe = Redactor.redact(message)
        if (level >= minLevel) runCatching { sink.write(level, tag, safe) }
    }

    fun breadcrumb(category: String, message: String, level: LogLevel = LogLevel.INFO, data: Map<String, String> = emptyMap()) {
        val crumb = Breadcrumb(
            timestampMs = clock(),
            category = category,
            message = Redactor.redact(message),
            level = level,
            data = data.mapValues { (k, v) -> Redactor.redactValue(k, v) },
        )
        breadcrumbs.add(crumb)
        runCatching { reporter.breadcrumb(crumb) }
    }

    fun navigation(route: String) {
        val template = Redactor.routeTemplate(route)
        breadcrumb("navigation", template)
        log(LogLevel.DEBUG, TAG, "screen $template")
    }

    fun http(event: KitLogEvent) {
        val route = Redactor.routeTemplate(event.routeTemplate)
        val failed = event.status >= 400 || event.failureCode != null
        val level = when {
            event.status >= 500 -> LogLevel.ERROR
            failed -> LogLevel.WARN
            else -> LogLevel.DEBUG
        }
        val data = buildMap {
            put("method", event.method)
            put("route", route)
            put("status", event.status.toString())
            put("requestId", event.requestId)
            event.failureCode?.let { put("code", Redactor.redact(it)) }
            event.reason?.let { put("reason", Redactor.redact(it)) }
        }
        breadcrumb("http", "${event.method} $route ${event.status}", if (failed) LogLevel.WARN else LogLevel.INFO, data)
        val line = buildString {
            append("${event.method} $route -> ${event.status} in ${event.durationMs}ms req=${event.requestId}")
            event.failureCode?.let { append(" code=$it") }
            event.reason?.let { append(" reason=$it") }
        }
        log(level, TAG, line)
        if (event.status == 401) {
            lastUnauthorized = clock() to SessionEndInfo(
                source = "http_401",
                method = event.method,
                route = route,
                status = event.status,
                requestId = event.requestId,
                code = event.failureCode,
                reason = event.reason,
            )
        }
        if (event.status >= 500) runCatching { reporter.report(LogLevel.ERROR, "Server error ${event.status} $route", data) }
    }

    /**
     * The app ended a session. When [info] has no call details, the most recent 401 (if recent) fills them in.
     * Logs a warning and reports a warning-level event; the screen text stays the catalogue message.
     */
    fun sessionEnded(info: SessionEndInfo) {
        val recent = lastUnauthorized?.takeIf { clock() - it.first <= RECENT_401_MS }?.second
        val merged = if (info.route == null && recent != null) recent.copy(source = info.source) else info
        val tags = buildMap {
            put("source", merged.source)
            merged.method?.let { put("method", it) }
            merged.route?.let { put("route", Redactor.routeTemplate(it)) }
            merged.status?.let { put("status", it.toString()) }
            merged.requestId?.let { put("requestId", it) }
            merged.code?.let { put("code", Redactor.redact(it)) }
            merged.reason?.let { put("reason", Redactor.redact(it)) }
        }
        breadcrumb("session", "session ended (${merged.source})", LogLevel.WARN, tags)
        log(LogLevel.WARN, TAG, "session ended " + tags.entries.joinToString(" ") { "${it.key}=${it.value}" })
        runCatching { reporter.report(LogLevel.WARN, "Session ended", tags) }
    }

    companion object {
        private const val TAG = "RdAgent"
        private const val RECENT_401_MS = 10_000L

        /** Process-wide instance; the app replaces it at start-up. The default is silent. */
        @Volatile var shared: Diagnostics = Diagnostics()

        /** HTTP logger that always follows the current [shared] instance. */
        val sharedHttpLogger: KitLogger = KitLogger { shared.http(it) }
    }
}
