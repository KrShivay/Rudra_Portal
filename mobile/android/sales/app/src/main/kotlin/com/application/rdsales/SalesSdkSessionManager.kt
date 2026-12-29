package com.application.rdsales

import dev.rd.kit.location.tracking.ServerClock
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

/**
 * Shared SDK session token cache and refresh coordinator for employee-scoped `/sdk/...` calls
 * (location trail uploads, attendance selfies & events, lead shop photos, pincode lookups).
 * Extracted from [SalesTrackingController] so every feature shares one token lifecycle.
 */
class SalesSdkSessionManager(
    private val mintSession: suspend () -> FieldSdkSessionDto?,
    private val clock: () -> Long = System::currentTimeMillis,
) {
    private val mutex = Mutex()

    @Volatile
    private var cachedSession: FieldSdkSessionDto? = null

    @Volatile
    private var cachedOwnerId: String? = null

    @Volatile
    private var cachedExpiresAtMs: Long = 0L

    suspend fun getOrMintSession(ownerId: String, forceRefresh: Boolean = false): FieldSdkSessionDto? =
        mutex.withLock {
            val now = clock()
            val current = cachedSession
            val stillValid = !forceRefresh &&
                current != null &&
                cachedOwnerId == ownerId &&
                now < cachedExpiresAtMs - TOKEN_REFRESH_SKEW_MS
            if (stillValid) return@withLock current

            val minted = mintSession() ?: return@withLock null
            val expiresAtMs = ServerClock.parseIsoInstantMs(minted.expiresAt)
                ?: (now + (minted.expiresIn.coerceAtLeast(60L) * 1000L))
            cachedSession = minted
            cachedOwnerId = ownerId
            cachedExpiresAtMs = expiresAtMs
            minted
        }

    suspend fun getOrMintToken(ownerId: String, forceRefresh: Boolean = false): String? =
        getOrMintSession(ownerId, forceRefresh)?.token

    fun clear() {
        cachedSession = null
        cachedOwnerId = null
        cachedExpiresAtMs = 0L
    }

    companion object {
        const val TOKEN_REFRESH_SKEW_MS = 60_000L
    }
}
