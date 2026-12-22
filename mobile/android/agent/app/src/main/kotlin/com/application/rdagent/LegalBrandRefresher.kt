package com.application.rdagent

import com.application.rdagent.common.legal.LegalBrand
import com.application.rdagent.common.net.AppTransport
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch

/**
 * Refreshes [LegalBrand] from `/portal/config/v1/brand` non-blockingly at app start
 * and on foreground resume at most once every [minIntervalMs].
 */
internal class LegalBrandRefresher(
    private val minIntervalMs: Long = TEN_MINUTES_MS,
    private val clock: () -> Long = System::currentTimeMillis,
    private val dispatcher: CoroutineDispatcher = Dispatchers.IO,
) {
    private val lock = Any()
    private var lastAttemptMs: Long? = null

    fun refreshIfDue(scope: CoroutineScope, transportProvider: () -> AppTransport) {
        val now = clock()
        synchronized(lock) {
            val previous = lastAttemptMs
            if (previous != null && now - previous < minIntervalMs) {
                return
            }
            lastAttemptMs = now
        }
        scope.launch(dispatcher) {
            try {
                LegalBrand.refresh(transportProvider())
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Throwable) {
                // Ignore failures; LegalBrand retains its current or bundled default config.
            }
        }
    }

    companion object {
        const val TEN_MINUTES_MS: Long = 10 * 60 * 1000L
    }
}
