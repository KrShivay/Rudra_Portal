package com.application.rdagent.common.money

import kotlinx.coroutines.delay
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

/** Create one poller per known pending ID. Use it from the destination's main scope. */
class PendingStatusPoller(
    private val initialDelayMillis: Long = 2_000L,
    private val maxDelayMillis: Long = 15_000L,
    private val maxAutomaticChecks: Int = 12,
) {
    init {
        require(initialDelayMillis > 0 && maxDelayMillis >= initialDelayMillis)
        require(maxAutomaticChecks > 0)
    }

    private val checkLock = Mutex()
    private var final = false
    private var automaticChecks = 0
    private var interval = initialDelayMillis

    /** Use this for the explicit Check status action, including after the automatic checks expire. */
    suspend fun checkNow(check: suspend () -> Boolean): Boolean = checkLock.withLock {
        if (!final) final = check()
        final
    }

    /**
     * Runs until terminal or the automatic limit. Run in a cancellable foreground scope.
     * The check returns true for a terminal result and false for pending or a recoverable read error.
     */
    suspend fun poll(check: suspend () -> Boolean) {
        while (!final && automaticChecks < maxAutomaticChecks) {
            delay(interval)
            if (checkNow(check)) return
            automaticChecks++
            interval += interval.coerceAtMost(maxDelayMillis - interval)
        }
    }
}
