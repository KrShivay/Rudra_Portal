package dev.rd.kit.core.log

import org.junit.Assert.assertEquals
import org.junit.Test

class BreadcrumbBufferTest {
    private fun crumb(i: Int) = Breadcrumb(i.toLong(), "t", "m$i")

    @Test
    fun keepsOrderBelowCapacity() {
        val buffer = BreadcrumbBuffer()
        (1..3).forEach { buffer.add(crumb(it)) }
        assertEquals(listOf("m1", "m2", "m3"), buffer.snapshot().map { it.message })
    }

    @Test
    fun dropsOldestBeyondFifty() {
        val buffer = BreadcrumbBuffer()
        assertEquals(50, buffer.capacity)
        (1..60).forEach { buffer.add(crumb(it)) }
        val items = buffer.snapshot()
        assertEquals(50, items.size)
        assertEquals("m11", items.first().message)
        assertEquals("m60", items.last().message)
    }

    @Test
    fun clearEmptiesBuffer() {
        val buffer = BreadcrumbBuffer(2)
        buffer.add(crumb(1))
        buffer.clear()
        assertEquals(0, buffer.snapshot().size)
    }
}
