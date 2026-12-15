package com.application.rdagent.common.money

import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.currentTime
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class PendingStatusPollerTest {
    @Test
    fun automaticChecksBackOffAndStopAtTheCapWhileManualCheckRemainsAvailable() = runTest {
        val poller = PendingStatusPoller(100, 250, 4)
        val checkedAt = mutableListOf<Long>()
        poller.poll {
            checkedAt += currentTime
            false
        }
        assertEquals(listOf(100L, 300L, 550L, 800L), checkedAt)
        assertTrue(poller.checkNow { true })
        poller.poll { error("Terminal status must stop polling") }
    }

    @Test
    fun cancellationStopsAnInFlightReadAndResumeStopsAfterFinalStatus() = runTest {
        val poller = PendingStatusPoller(100, 250)
        var canceled = false
        var checks = 0
        val first = launch {
            poller.poll {
                checks++
                try {
                    delay(20_000)
                    false
                } finally {
                    canceled = true
                }
            }
        }
        advanceTimeBy(150)
        first.cancelAndJoin()
        advanceUntilIdle()
        assertTrue(canceled)
        assertEquals(1, checks)

        poller.poll {
            checks++
            true
        }
        assertEquals(2, checks)
    }
}
