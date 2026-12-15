package com.application.rdagent.sandbox

import com.application.rdagent.common.money.TpinRequest
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.async
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class SandboxTpinControllerTest {

    @Test
    fun serialisesConcurrentPromptsAndDismissReturnsNull() = runTest {
        val controller = SandboxTpinController()
        val first = async { controller.requestTpin(TpinRequest("First", 500)) }
        advanceUntilIdle()
        val second = async { controller.requestTpin(TpinRequest("Second", 900)) }
        advanceUntilIdle()

        assertEquals("First", controller.current.value?.request?.title)
        controller.submit("123456")
        advanceUntilIdle()

        assertEquals("123456", first.await())
        assertEquals("Second", controller.current.value?.request?.title)
        controller.dismiss()
        assertNull(second.await())
        assertNull(controller.current.value)
    }
}
