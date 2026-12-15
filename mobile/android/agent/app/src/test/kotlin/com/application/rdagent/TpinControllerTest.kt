package com.application.rdagent

import com.application.rdagent.common.money.TpinRequest
import kotlinx.coroutines.async
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class TpinControllerTest {

    @Test
    fun submitReturnsDigitsAndClearsPrompt() = runTest {
        val controller = TpinController()
        val deferred = async { controller.requestTpin(TpinRequest("Pay bill", 10_000)) }
        advanceUntilIdle()

        assertEquals("Pay bill", controller.current.value?.request?.title)
        controller.submit("482910")
        assertEquals("482910", deferred.await())
        assertNull(controller.current.value)
    }

    @Test
    fun dismissReturnsNullAndClearsPrompt() = runTest {
        val controller = TpinController()
        val deferred = async { controller.requestTpin(TpinRequest("Recharge", 5_000)) }
        advanceUntilIdle()

        assertNotNull(controller.current.value)
        controller.dismiss()
        assertNull(deferred.await())
        assertNull(controller.current.value)
    }

    @Test
    fun concurrentRequestsAreSerialised() = runTest {
        val controller = TpinController()
        val first = async { controller.requestTpin(TpinRequest("First", 1_000)) }
        advanceUntilIdle()
        val second = async { controller.requestTpin(TpinRequest("Second", 2_000)) }
        advanceUntilIdle()

        assertEquals("First", controller.current.value?.request?.title)
        controller.submit("112233")
        advanceUntilIdle()

        assertEquals("112233", first.await())
        assertEquals("Second", controller.current.value?.request?.title)

        controller.dismiss()
        assertNull(second.await())
        assertNull(controller.current.value)
    }
}
