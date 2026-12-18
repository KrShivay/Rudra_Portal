package com.application.rdagent

import android.content.Context
import dev.rd.kit.core.log.Breadcrumb
import dev.rd.kit.core.log.DiagnosticsReporter
import dev.rd.kit.core.log.LogLevel
import dev.rd.kit.core.log.Redactor
import io.sentry.Sentry
import io.sentry.SentryEvent
import io.sentry.SentryLevel
import io.sentry.android.core.SentryAndroid
import java.util.Date

/** Opt-in crash and error reports. No DSN means [start] is never called and the SDK stays off. */
internal object SentryReporting {
    private const val MAX_BREADCRUMBS = 50

    fun isEnabled(dsn: String): Boolean = dsn.isNotBlank()

    fun start(context: Context, dsn: String, release: String, dist: String, environment: String): DiagnosticsReporter {
        SentryAndroid.init(context) { options ->
            options.dsn = dsn
            options.release = release
            options.dist = dist
            options.environment = environment
            options.isSendDefaultPii = false
            options.isAttachScreenshot = false
            options.isAttachViewHierarchy = false
            options.isEnableUserInteractionBreadcrumbs = false
            options.isEnableSystemEventBreadcrumbs = false
            options.isEnableNetworkEventBreadcrumbs = false
            options.isEnableAutoSessionTracking = false
            options.tracesSampleRate = null
            options.maxBreadcrumbs = MAX_BREADCRUMBS
            options.setBeforeSend { event, _ -> SentryScrubber.scrub(event) }
            options.setBeforeBreadcrumb { crumb, _ -> SentryScrubber.scrub(crumb) }
        }
        return SentryBridge
    }

    private object SentryBridge : DiagnosticsReporter {
        override fun breadcrumb(breadcrumb: Breadcrumb) {
            val crumb = io.sentry.Breadcrumb(Date(breadcrumb.timestampMs))
            crumb.category = breadcrumb.category
            crumb.message = breadcrumb.message
            crumb.level = breadcrumb.level.toSentry()
            breadcrumb.data.forEach { (k, v) -> crumb.setData(k, v) }
            Sentry.addBreadcrumb(crumb)
        }

        override fun report(level: LogLevel, message: String, tags: Map<String, String>) {
            Sentry.captureMessage(message, level.toSentry()) { scope ->
                tags.forEach { (k, v) -> scope.setTag(k, v) }
            }
        }

        private fun LogLevel.toSentry(): SentryLevel = when (this) {
            LogLevel.DEBUG -> SentryLevel.DEBUG
            LogLevel.INFO -> SentryLevel.INFO
            LogLevel.WARN -> SentryLevel.WARNING
            LogLevel.ERROR -> SentryLevel.ERROR
        }
    }
}

/** Strips personal data from everything Sentry is about to send, using the shared redaction rules. */
internal object SentryScrubber {
    fun scrub(event: SentryEvent): SentryEvent {
        event.user = null
        event.request = null
        event.serverName = null
        event.message?.let { m ->
            m.message = m.message?.let(Redactor::redact)
            m.formatted = m.formatted?.let(Redactor::redact)
            m.params = m.params?.map { Redactor.redact(it) }
        }
        event.exceptions?.forEach { ex -> ex.value = ex.value?.let(Redactor::redact) }
        event.breadcrumbs?.forEach { scrub(it) }
        event.tags = event.tags?.mapValues { (k, v) -> Redactor.redactValue(k, v) }
        event.extras?.keys?.toList()?.forEach { k ->
            event.setExtra(k, Redactor.redactValue(k, event.extras?.get(k)?.toString()))
        }
        return event
    }

    fun scrub(crumb: io.sentry.Breadcrumb): io.sentry.Breadcrumb {
        crumb.message = crumb.message?.let(Redactor::redact)
        crumb.data.keys.toList().forEach { k ->
            crumb.setData(k, Redactor.redactValue(k, crumb.data[k]?.toString()))
        }
        return crumb
    }
}
