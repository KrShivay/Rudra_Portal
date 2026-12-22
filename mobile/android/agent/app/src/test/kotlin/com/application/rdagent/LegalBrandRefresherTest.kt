package com.application.rdagent

import com.application.rdagent.common.legal.LegalBrand
import com.application.rdagent.common.net.AppTransport
import dev.rd.kit.core.http.RawHttpResponse
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.runTest
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class LegalBrandRefresherTest {
    @Before
    fun resetBrand() {
        LegalBrand.resetToDefault()
    }

    @After
    fun restoreBrand() {
        LegalBrand.resetToDefault()
    }

    @Test
    fun refreshesAtStartThrottlesWithinTenMinutesAndIgnoresFailures() = runTest {
        var now = 1_000L
        var calls = 0
        var shouldThrow = false
        val transport = object : AppTransport {
            override suspend fun get(
                pathOrUrl: String,
                requiresAuth: Boolean,
                headers: Map<String, String>,
            ): RawHttpResponse {
                calls++
                if (shouldThrow) throw IllegalStateException("offline")
                return RawHttpResponse(
                    status = 200,
                    body = """{"app":{"appName":{"en":"Brand-$calls"}}}""".toByteArray(Charsets.UTF_8),
                    etag = null,
                    requestId = "req-$calls",
                    durationMs = 0,
                )
            }

            override suspend fun postJson(
                pathOrUrl: String,
                jsonBody: String,
                idempotencyKey: String?,
                requiresAuth: Boolean,
                headers: Map<String, String>,
            ): RawHttpResponse = error("unused")

            override suspend fun putJson(
                pathOrUrl: String,
                jsonBody: String,
                idempotencyKey: String?,
                requiresAuth: Boolean,
                headers: Map<String, String>,
            ): RawHttpResponse = error("unused")

            override suspend fun delete(
                pathOrUrl: String,
                idempotencyKey: String?,
                requiresAuth: Boolean,
                headers: Map<String, String>,
            ): RawHttpResponse = error("unused")
        }

        val dispatcher = StandardTestDispatcher(testScheduler)
        val refresher = LegalBrandRefresher(
            minIntervalMs = 10 * 60 * 1000L,
            clock = { now },
            dispatcher = dispatcher,
        )

        refresher.refreshIfDue(this) { transport }
        advanceUntilIdle()
        assertEquals(1, calls)
        assertEquals("Brand-1", LegalBrand.name)

        // 5 minutes later: throttled.
        now += 5 * 60 * 1000L
        refresher.refreshIfDue(this) { transport }
        advanceUntilIdle()
        assertEquals(1, calls)

        // 10 minutes after first call: due again, failure ignored.
        now += 5 * 60 * 1000L
        shouldThrow = true
        refresher.refreshIfDue(this) { transport }
        advanceUntilIdle()
        assertEquals(2, calls)
        assertEquals("Brand-1", LegalBrand.name)

        // 10 minutes later: succeeds again.
        now += 10 * 60 * 1000L
        shouldThrow = false
        refresher.refreshIfDue(this) { transport }
        advanceUntilIdle()
        assertEquals(3, calls)
        assertEquals("Brand-3", LegalBrand.name)
    }
}
