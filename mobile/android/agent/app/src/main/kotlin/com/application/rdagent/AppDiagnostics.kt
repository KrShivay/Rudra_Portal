package com.application.rdagent

import android.content.Context
import android.util.Log
import dev.rd.kit.core.log.BreadcrumbBuffer
import dev.rd.kit.core.log.Diagnostics
import dev.rd.kit.core.log.DiagnosticsReporter
import dev.rd.kit.core.log.LogLevel
import dev.rd.kit.core.log.LogSink

/**
 * Sets up the redacted logger once per process. Debug builds log everything to logcat; release logs
 * warnings and errors only. Error reports go out only when a Sentry DSN was configured at build time.
 */
internal object AppDiagnostics {
    private val logcat = LogSink { level, tag, message ->
        when (level) {
            LogLevel.DEBUG -> Log.d(tag, message)
            LogLevel.INFO -> Log.i(tag, message)
            LogLevel.WARN -> Log.w(tag, message)
            LogLevel.ERROR -> Log.e(tag, message)
        }
    }

    fun init(context: Context) {
        val reporter: DiagnosticsReporter =
            if (SentryReporting.isEnabled(BuildConfig.SENTRY_DSN)) {
                SentryReporting.start(
                    context = context,
                    dsn = BuildConfig.SENTRY_DSN,
                    release = BuildConfig.VERSION_NAME,
                    dist = BuildConfig.VERSION_CODE.toString(),
                    environment = BuildConfig.SENTRY_ENVIRONMENT,
                )
            } else {
                DiagnosticsReporter.None
            }
        Diagnostics.shared = Diagnostics(
            sink = logcat,
            minLevel = if (BuildConfig.DEBUG) LogLevel.DEBUG else LogLevel.WARN,
            breadcrumbs = BreadcrumbBuffer(),
            reporter = reporter,
        )
    }
}
