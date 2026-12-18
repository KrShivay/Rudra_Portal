package dev.rd.kit.core.log

import dev.rd.kit.core.http.KitLogEvent
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class DiagnosticsTest {
    private class Recorder : DiagnosticsReporter {
        val crumbs = mutableListOf<Breadcrumb>()
        val reports = mutableListOf<Triple<LogLevel, String, Map<String, String>>>()
        override fun breadcrumb(breadcrumb: Breadcrumb) { crumbs.add(breadcrumb) }
        override fun report(level: LogLevel, message: String, tags: Map<String, String>) {
            reports.add(Triple(level, message, tags))
        }
    }

    private val lines = mutableListOf<String>()
    private val recorder = Recorder()
    private var now = 1_000L
    private fun diagnostics(min: LogLevel = LogLevel.DEBUG) = Diagnostics(
        sink = { _, _, m -> lines.add(m) },
        minLevel = min,
        reporter = recorder,
        clock = { now },
    )

    private fun event(status: Int, route: String = "/app/otp/123456/verify", reason: String? = null) = KitLogEvent(
        method = "POST", routeTemplate = route, status = status, durationMs = 5, requestId = "req-1",
        failureCode = if (status >= 400) "SESSION_EXPIRED" else null, reason = reason,
    )

    @Test
    fun httpWritesRedactedBreadcrumb() {
        val d = diagnostics()
        d.http(event(401, reason = "token for 9876543210"))
        val crumb = d.breadcrumbs.snapshot().single()
        assertEquals("/app/otp/:id/verify", crumb.data["route"])
        assertFalse(crumb.data.values.any { it.contains("9876543210") })
        assertFalse(lines.any { it.contains("9876543210") || it.contains("123456") })
        assertEquals(1, recorder.crumbs.size)
    }

    @Test
    fun serverErrorIsReported() {
        diagnostics().http(event(500))
        assertEquals(LogLevel.ERROR, recorder.reports.single().first)
    }

    @Test
    fun sessionEndedUsesRecent401WhenNoCallDetails() {
        val d = diagnostics()
        d.http(event(401, "/app/session", reason = "REVOKED"))
        now += 2_000
        d.sessionEnded(SessionEndInfo(source = "module_call"))
        val tags = recorder.reports.single().third
        assertEquals("module_call", tags["source"])
        assertEquals("/app/session", tags["route"])
        assertEquals("REVOKED", tags["reason"])
        assertEquals("POST", tags["method"])
    }

    @Test
    fun sessionEndedIgnoresOld401() {
        val d = diagnostics()
        d.http(event(401, "/app/session"))
        now += 11_000
        d.sessionEnded(SessionEndInfo(source = "module_call"))
        assertFalse(recorder.reports.single().third.containsKey("route"))
    }

    @Test
    fun sessionEndedRedactsAndKeepsOwnCallDetails() {
        val d = diagnostics()
        d.sessionEnded(SessionEndInfo(source = "x", route = "/app/u/9876543210", reason = "pin=1234", requestId = "r9"))
        val crumb = d.breadcrumbs.snapshot().last()
        assertEquals("session", crumb.category)
        assertFalse(crumb.data.values.any { it.contains("9876543210") || it.contains("1234") })
        assertTrue(lines.single().contains("session ended"))
        assertFalse(lines.single().contains("9876543210"))
    }

    @Test
    fun logRespectsMinLevelButRedacts() {
        val d = diagnostics(LogLevel.WARN)
        d.log(LogLevel.DEBUG, "t", "quiet")
        d.log(LogLevel.WARN, "t", "otp=998877")
        assertEquals(1, lines.size)
        assertFalse(lines.single().contains("998877"))
    }
}
