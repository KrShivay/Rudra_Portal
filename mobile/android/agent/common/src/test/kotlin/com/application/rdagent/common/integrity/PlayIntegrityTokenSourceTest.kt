package com.application.rdagent.common.integrity

import com.google.android.play.core.integrity.model.StandardIntegrityErrorCode
import dev.rd.kit.core.http.IntegrityTokenResult
import org.junit.Assert.assertEquals
import org.junit.Test

class PlayIntegrityTokenSourceTest {
    @Test
    fun missingCloudProjectReturnsUnavailable() {
        var prepared = false
        val source = PlayIntegrityTokenSource(
            cloudProjectNumber = 0L,
            adapter = object : PlayIntegrityAdapter {
                override fun isPlayServicesAvailable() = true
                override fun prepareProvider(cloudProjectNumber: Long, timeoutMs: Long): PlayIntegrityTokenProvider {
                    prepared = true
                    error("Should not prepare")
                }
            },
        )
        source.prepare()
        assertEquals(false, prepared)
        assertEquals(IntegrityTokenResult.Unavailable("NO_CLOUD_PROJECT"), source.token("hash-1"))
    }

    @Test
    fun missingPlayServicesReturnsUnavailable() {
        val source = PlayIntegrityTokenSource(
            cloudProjectNumber = 123456L,
            adapter = object : PlayIntegrityAdapter {
                override fun isPlayServicesAvailable() = false
                override fun prepareProvider(cloudProjectNumber: Long, timeoutMs: Long): PlayIntegrityTokenProvider =
                    error("Should not prepare")
            },
        )
        assertEquals(IntegrityTokenResult.Unavailable("PLAY_SERVICES_UNAVAILABLE"), source.token("hash-1"))
    }

    @Test
    fun prepareIsThrottledWithinTenMinutes() {
        var now = 1_000_000L
        var prepareCalls = 0
        val source = PlayIntegrityTokenSource(
            cloudProjectNumber = 123456L,
            adapter = object : PlayIntegrityAdapter {
                override fun isPlayServicesAvailable() = true
                override fun prepareProvider(cloudProjectNumber: Long, timeoutMs: Long): PlayIntegrityTokenProvider {
                    prepareCalls++
                    return object : PlayIntegrityTokenProvider {
                        override fun requestToken(requestHash: String, timeoutMs: Long) = "tok-$prepareCalls"
                    }
                }
            },
            clock = { now },
        )

        source.prepare()
        assertEquals(1, prepareCalls)

        now += 5 * 60_000L
        source.prepare()
        assertEquals(1, prepareCalls)

        now += 6 * 60_000L
        source.prepare()
        assertEquals(2, prepareCalls)
    }

    @Test
    fun transientErrorsRetry5s10s20sThenReturnUnavailable() {
        val sleeps = mutableListOf<Long>()
        var attempts = 0
        val source = PlayIntegrityTokenSource(
            cloudProjectNumber = 123456L,
            adapter = object : PlayIntegrityAdapter {
                override fun isPlayServicesAvailable() = true
                override fun prepareProvider(cloudProjectNumber: Long, timeoutMs: Long) = object : PlayIntegrityTokenProvider {
                    override fun requestToken(requestHash: String, timeoutMs: Long): String {
                        attempts++
                        throw PlayIntegrityException(StandardIntegrityErrorCode.GOOGLE_SERVER_UNAVAILABLE)
                    }
                }
            },
            sleeper = { sleeps.add(it) },
        )

        val result = source.token("hash-1")
        assertEquals(IntegrityTokenResult.Unavailable("GOOGLE_SERVER_UNAVAILABLE"), result)
        assertEquals(4, attempts)
        assertEquals(listOf(5_000L, 10_000L, 20_000L), sleeps)
    }

    @Test
    fun transientErrorSucceedsOnRetry() {
        val sleeps = mutableListOf<Long>()
        var attempts = 0
        val source = PlayIntegrityTokenSource(
            cloudProjectNumber = 123456L,
            adapter = object : PlayIntegrityAdapter {
                override fun isPlayServicesAvailable() = true
                override fun prepareProvider(cloudProjectNumber: Long, timeoutMs: Long) = object : PlayIntegrityTokenProvider {
                    override fun requestToken(requestHash: String, timeoutMs: Long): String {
                        attempts++
                        if (attempts < 3) {
                            throw PlayIntegrityException(StandardIntegrityErrorCode.NETWORK_ERROR)
                        }
                        return "tok-recovered"
                    }
                }
            },
            sleeper = { sleeps.add(it) },
        )

        assertEquals(IntegrityTokenResult.Token("tok-recovered"), source.token("hash-1"))
        assertEquals(listOf(5_000L, 10_000L), sleeps)
    }

    @Test
    fun providerInvalidRePreparesOnceWithoutConsumingRetry() {
        var now = 1_000_000L
        val sleeps = mutableListOf<Long>()
        var prepareCalls = 0
        val source = PlayIntegrityTokenSource(
            cloudProjectNumber = 123456L,
            adapter = object : PlayIntegrityAdapter {
                override fun isPlayServicesAvailable() = true
                override fun prepareProvider(cloudProjectNumber: Long, timeoutMs: Long): PlayIntegrityTokenProvider {
                    val generation = ++prepareCalls
                    return object : PlayIntegrityTokenProvider {
                        override fun requestToken(requestHash: String, timeoutMs: Long): String {
                            if (generation == 1) {
                                throw PlayIntegrityException(StandardIntegrityErrorCode.INTEGRITY_TOKEN_PROVIDER_INVALID)
                            }
                            return "tok-gen-$generation"
                        }
                    }
                }
            },
            clock = { now },
            sleeper = { sleeps.add(it) },
        )

        source.prepare()
        now += 20_000L
        assertEquals(IntegrityTokenResult.Token("tok-gen-2"), source.token("hash-1"))
        assertEquals(2, prepareCalls)
        assertEquals(emptyList<Long>(), sleeps)
    }

    @Test
    fun nonRetryableErrorDoesNotSleep() {
        val sleeps = mutableListOf<Long>()
        val source = PlayIntegrityTokenSource(
            cloudProjectNumber = 123456L,
            adapter = object : PlayIntegrityAdapter {
                override fun isPlayServicesAvailable() = true
                override fun prepareProvider(cloudProjectNumber: Long, timeoutMs: Long) = object : PlayIntegrityTokenProvider {
                    override fun requestToken(requestHash: String, timeoutMs: Long): String {
                        throw PlayIntegrityException(StandardIntegrityErrorCode.PLAY_SERVICES_NOT_FOUND)
                    }
                }
            },
            sleeper = { sleeps.add(it) },
        )

        assertEquals(IntegrityTokenResult.Unavailable("PLAY_SERVICES_NOT_FOUND"), source.token("hash-1"))
        assertEquals(emptyList<Long>(), sleeps)
    }
}
