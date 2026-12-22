package dev.rd.kit.ui

import dev.rd.kit.ui.components.KitFieldErrorMapper
import dev.rd.kit.ui.components.KitFormFocusState
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class KitFormErrorsTest {
    @Test
    fun firstErrorFieldFollowsVisualFieldOrder() {
        val state = KitFormFocusState(listOf("mobile", "amount", "remarks"))
        val errors = mapOf(
            "remarks" to "Too long",
            "amount" to "Enter amount",
            "mobile" to null,
        )
        assertEquals("amount", state.firstErrorField(errors))
    }

    @Test
    fun firstErrorFieldReturnsNullWhenNoErrors() {
        val state = KitFormFocusState(listOf("mobile", "amount"))
        assertNull(state.firstErrorField(mapOf("mobile" to null, "amount" to "")))
    }

    @Test
    fun mapServerErrorsMapsAliasesInOrder() {
        val server = mapOf(
            "otp.code" to listOf("Invalid OTP"),
            "accountNumber" to listOf("Invalid account"),
        )
        val mapped = KitFieldErrorMapper.mapServerErrors(
            server,
            "accountNumber" to listOf("accountNumber", "account"),
            "otp" to listOf("otp", "otp.code", "code"),
            "ifsc" to listOf("ifsc"),
        )
        assertEquals(
            mapOf("accountNumber" to "Invalid account", "otp" to "Invalid OTP"),
            mapped,
        )
    }
}
