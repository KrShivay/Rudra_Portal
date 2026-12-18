package com.application.rdagent

import io.sentry.Breadcrumb
import io.sentry.SentryEvent
import io.sentry.protocol.Message
import io.sentry.protocol.User
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class SentryReportingTest {
    @Test
    fun sentryIsOffWithoutDsn() {
        assertFalse(SentryReporting.isEnabled(""))
        assertFalse(SentryReporting.isEnabled("   "))
        assertTrue(SentryReporting.isEnabled("https://key@example.invalid/1"))
    }

    @Test
    fun defaultBuildHasNoDsn() {
        assertEquals("", BuildConfig.SENTRY_DSN)
        assertFalse(SentryReporting.isEnabled(BuildConfig.SENTRY_DSN))
    }

    @Test
    fun scrubberStripsPersonalData() {
        val event = SentryEvent().apply {
            user = User().apply { id = "agent-1"; email = "a@b.co" }
            message = Message().apply { message = "failed for 9876543210 pin=1234" }
            setTag("pin", "1234")
            setTag("route", "/app/session")
            setExtra("otp", "998877")
            addBreadcrumb(Breadcrumb("called a@example.com").apply { setData("token", "abc") })
        }
        val out = SentryScrubber.scrub(event)
        assertNull(out.user)
        assertFalse(out.message!!.message!!.contains("9876543210"))
        assertFalse(out.message!!.message!!.contains("1234"))
        assertEquals("<redacted>", out.tags!!["pin"])
        assertEquals("/app/session", out.tags!!["route"])
        assertEquals("<redacted>", out.extras!!["otp"])
        val crumb = out.breadcrumbs!!.single()
        assertFalse(crumb.message!!.contains("a@example.com"))
        assertEquals("<redacted>", crumb.data["token"])
    }
}
