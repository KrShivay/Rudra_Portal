package com.application.rdagent.common.integrity

import android.content.Context
import android.content.pm.PackageManager
import com.google.android.gms.tasks.Tasks
import com.google.android.play.core.integrity.IntegrityManagerFactory
import com.google.android.play.core.integrity.StandardIntegrityException
import com.google.android.play.core.integrity.StandardIntegrityManager
import com.google.android.play.core.integrity.StandardIntegrityManager.PrepareIntegrityTokenRequest
import com.google.android.play.core.integrity.StandardIntegrityManager.StandardIntegrityTokenProvider
import com.google.android.play.core.integrity.StandardIntegrityManager.StandardIntegrityTokenRequest
import com.google.android.play.core.integrity.model.StandardIntegrityErrorCode
import dev.rd.kit.core.http.IntegrityTokenResult
import dev.rd.kit.core.http.IntegrityTokenSource
import java.util.concurrent.TimeUnit

internal interface PlayIntegrityAdapter {
    fun isPlayServicesAvailable(): Boolean
    fun prepareProvider(cloudProjectNumber: Long, timeoutMs: Long): PlayIntegrityTokenProvider
}

internal interface PlayIntegrityTokenProvider {
    fun requestToken(requestHash: String, timeoutMs: Long): String
}

class PlayIntegrityException(
    val errorCode: Int,
    cause: Throwable? = null,
) : Exception("Play Integrity error $errorCode", cause)

internal class AndroidPlayIntegrityAdapter(
    private val context: Context,
) : PlayIntegrityAdapter {
    private val manager: StandardIntegrityManager by lazy {
        IntegrityManagerFactory.createStandard(context.applicationContext)
    }

    override fun isPlayServicesAvailable(): Boolean = try {
        context.packageManager.getApplicationInfo("com.google.android.gms", 0).enabled
    } catch (_: PackageManager.NameNotFoundException) {
        false
    } catch (_: Exception) {
        false
    }

    override fun prepareProvider(cloudProjectNumber: Long, timeoutMs: Long): PlayIntegrityTokenProvider {
        val request = PrepareIntegrityTokenRequest.builder()
            .setCloudProjectNumber(cloudProjectNumber)
            .build()
        val provider = try {
            Tasks.await(manager.prepareIntegrityToken(request), timeoutMs, TimeUnit.MILLISECONDS)
        } catch (t: Throwable) {
            throw mapPlayException(t)
        }
        return object : PlayIntegrityTokenProvider {
            override fun requestToken(requestHash: String, timeoutMs: Long): String {
                val tokenRequest = StandardIntegrityTokenRequest.builder()
                    .setRequestHash(requestHash)
                    .build()
                val response = try {
                    Tasks.await(provider.request(tokenRequest), timeoutMs, TimeUnit.MILLISECONDS)
                } catch (t: Throwable) {
                    throw mapPlayException(t)
                }
                return response.token()
            }
        }
    }
}

private fun mapPlayException(throwable: Throwable): Throwable {
    val cause = throwable.cause ?: throwable
    if (cause is StandardIntegrityException) {
        return PlayIntegrityException(cause.errorCode, cause)
    }
    return throwable
}

/**
 * Google Play Integrity Standard API token source.
 *
 * - Prepares the token provider in the background (throttled to respect Google's 5/min cap).
 * - Retries transient errors with 5 s / 10 s / 20 s backoff.
 * - Re-prepares once on `INTEGRITY_TOKEN_PROVIDER_INVALID` (not counted as a retry).
 * - Returns `Unavailable(reason)` when cloud project number is absent, Play Services is missing,
 *   or retries are exhausted, so the BFF can record and allow per policy.
 */
class PlayIntegrityTokenSource internal constructor(
    private val cloudProjectNumber: Long,
    private val adapter: PlayIntegrityAdapter,
    private val clock: () -> Long = System::currentTimeMillis,
    private val sleeper: (Long) -> Unit = Thread::sleep,
) : IntegrityTokenSource {
    constructor(
        context: Context,
        cloudProjectNumber: Long,
    ) : this(
        cloudProjectNumber = cloudProjectNumber,
        adapter = AndroidPlayIntegrityAdapter(context.applicationContext),
    )

    private val prepareLock = Any()

    @Volatile
    private var provider: PlayIntegrityTokenProvider? = null

    @Volatile
    private var lastPrepareAttemptMs: Long = Long.MIN_VALUE

    @Volatile
    private var lastPrepareErrorReason: String? = null

    override fun prepare(force: Boolean) {
        if (cloudProjectNumber <= 0L) return
        if (!adapter.isPlayServicesAvailable()) {
            lastPrepareErrorReason = "PLAY_SERVICES_UNAVAILABLE"
            return
        }
        synchronized(prepareLock) {
            val now = clock()
            val minCooldownMs = if (force) FORCED_PREPARE_COOLDOWN_MS else NORMAL_PREPARE_COOLDOWN_MS
            if (provider != null && lastPrepareAttemptMs != Long.MIN_VALUE && (now - lastPrepareAttemptMs) < minCooldownMs) {
                return
            }
            if (force && lastPrepareAttemptMs != Long.MIN_VALUE && (now - lastPrepareAttemptMs) < FORCED_PREPARE_COOLDOWN_MS) {
                return
            }
            lastPrepareAttemptMs = now
            try {
                provider = adapter.prepareProvider(cloudProjectNumber, PREPARE_TIMEOUT_MS)
                lastPrepareErrorReason = null
            } catch (e: PlayIntegrityException) {
                provider = null
                lastPrepareErrorReason = errorReasonName(e.errorCode)
            } catch (_: Throwable) {
                provider = null
                lastPrepareErrorReason = "PREPARE_FAILED"
            }
        }
    }

    override fun token(requestHash: String): IntegrityTokenResult {
        if (cloudProjectNumber <= 0L) {
            return IntegrityTokenResult.Unavailable("NO_CLOUD_PROJECT")
        }
        if (!adapter.isPlayServicesAvailable()) {
            return IntegrityTokenResult.Unavailable("PLAY_SERVICES_UNAVAILABLE")
        }
        if (provider == null) {
            prepare(force = false)
        }
        var currentProvider = provider
            ?: return IntegrityTokenResult.Unavailable(lastPrepareErrorReason ?: "PROVIDER_NOT_READY")

        var rePreparedForInvalidProvider = false
        var retryIndex = 0
        while (true) {
            try {
                val tok = currentProvider.requestToken(requestHash, TOKEN_TIMEOUT_MS)
                return IntegrityTokenResult.Token(tok)
            } catch (e: PlayIntegrityException) {
                if (e.errorCode == StandardIntegrityErrorCode.INTEGRITY_TOKEN_PROVIDER_INVALID && !rePreparedForInvalidProvider) {
                    rePreparedForInvalidProvider = true
                    provider = null
                    prepare(force = true)
                    currentProvider = provider
                        ?: return IntegrityTokenResult.Unavailable(lastPrepareErrorReason ?: "INTEGRITY_TOKEN_PROVIDER_INVALID")
                    continue
                }
                if (isTransient(e.errorCode) && retryIndex < RETRY_DELAYS_MS.size) {
                    sleeper(RETRY_DELAYS_MS[retryIndex++])
                    continue
                }
                return IntegrityTokenResult.Unavailable(errorReasonName(e.errorCode))
            } catch (_: Throwable) {
                if (retryIndex < RETRY_DELAYS_MS.size) {
                    sleeper(RETRY_DELAYS_MS[retryIndex++])
                    continue
                }
                return IntegrityTokenResult.Unavailable("TOKEN_REQUEST_FAILED")
            }
        }
    }

    private fun isTransient(errorCode: Int): Boolean = when (errorCode) {
        StandardIntegrityErrorCode.NETWORK_ERROR,
        StandardIntegrityErrorCode.TOO_MANY_REQUESTS,
        StandardIntegrityErrorCode.GOOGLE_SERVER_UNAVAILABLE,
        StandardIntegrityErrorCode.CLIENT_TRANSIENT_ERROR,
        StandardIntegrityErrorCode.INTERNAL_ERROR,
        -> true
        else -> false
    }

    private fun errorReasonName(errorCode: Int): String = when (errorCode) {
        StandardIntegrityErrorCode.API_NOT_AVAILABLE -> "API_NOT_AVAILABLE"
        StandardIntegrityErrorCode.PLAY_STORE_NOT_FOUND -> "PLAY_STORE_NOT_FOUND"
        StandardIntegrityErrorCode.NETWORK_ERROR -> "NETWORK_ERROR"
        StandardIntegrityErrorCode.PLAY_SERVICES_NOT_FOUND -> "PLAY_SERVICES_NOT_FOUND"
        StandardIntegrityErrorCode.CANNOT_BIND_TO_SERVICE -> "CANNOT_BIND_TO_SERVICE"
        StandardIntegrityErrorCode.PLAY_STORE_VERSION_OUTDATED -> "PLAY_STORE_VERSION_OUTDATED"
        StandardIntegrityErrorCode.PLAY_SERVICES_VERSION_OUTDATED -> "PLAY_SERVICES_VERSION_OUTDATED"
        StandardIntegrityErrorCode.TOO_MANY_REQUESTS -> "TOO_MANY_REQUESTS"
        StandardIntegrityErrorCode.GOOGLE_SERVER_UNAVAILABLE -> "GOOGLE_SERVER_UNAVAILABLE"
        StandardIntegrityErrorCode.CLIENT_TRANSIENT_ERROR -> "CLIENT_TRANSIENT_ERROR"
        StandardIntegrityErrorCode.INTEGRITY_TOKEN_PROVIDER_INVALID -> "INTEGRITY_TOKEN_PROVIDER_INVALID"
        StandardIntegrityErrorCode.APP_NOT_INSTALLED -> "APP_NOT_INSTALLED"
        StandardIntegrityErrorCode.APP_UID_MISMATCH -> "APP_UID_MISMATCH"
        StandardIntegrityErrorCode.CLOUD_PROJECT_NUMBER_IS_INVALID -> "CLOUD_PROJECT_NUMBER_IS_INVALID"
        StandardIntegrityErrorCode.REQUEST_HASH_TOO_LONG -> "REQUEST_HASH_TOO_LONG"
        StandardIntegrityErrorCode.INTERNAL_ERROR -> "INTERNAL_ERROR"
        else -> "PLAY_ERROR_$errorCode"
    }

    companion object {
        internal val RETRY_DELAYS_MS = longArrayOf(5_000L, 10_000L, 20_000L)
        internal const val NORMAL_PREPARE_COOLDOWN_MS = 10 * 60_000L
        internal const val FORCED_PREPARE_COOLDOWN_MS = 15_000L
        private const val PREPARE_TIMEOUT_MS = 60_000L
        private const val TOKEN_TIMEOUT_MS = 30_000L
    }
}
