package com.application.rdagent.upi

import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test

class UpiQrTest {
    @Test
    fun encodesUpiPayload() {
        val matrix = encodeUpiQr("upi://pay?pa=agent@bank&pn=Demo&am=1005.00&cu=INR&tr=TXN123")
        assertNotNull(matrix)
        assertTrue(matrix!!.width >= 21 && matrix.width == matrix.height)
    }
}
