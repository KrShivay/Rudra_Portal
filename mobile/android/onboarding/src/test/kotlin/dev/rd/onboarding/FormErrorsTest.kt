package dev.rd.onboarding

import dev.rd.onboarding.ui.SdkFieldErrorMapper
import dev.rd.onboarding.ui.SdkFormFocusState
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class FormErrorsTest {
    @Test
    fun firstErrorFieldFollowsVisualOrder() {
        val state = SdkFormFocusState(listOf("mobile", "pan", "email"))
        val errors = mapOf(
            "email" to "Enter a valid email address",
            "pan" to "Enter a valid PAN",
            "mobile" to null,
        )
        assertEquals("pan", state.firstErrorField(errors))
    }

    @Test
    fun firstErrorFieldReturnsNullWhenAllBlank() {
        val state = SdkFormFocusState(listOf("mobile", "pan"))
        assertNull(state.firstErrorField(mapOf("mobile" to null, "pan" to "")))
    }

    @Test
    fun mapServerErrorsMapsAliasesInOrder() {
        val server = mapOf(
            "data.email" to "INVALID_EMAIL",
            "personal.name" to "Enter name matching PAN",
        )
        val mapped = SdkFieldErrorMapper.mapServerErrors(
            server,
            "personal.name" to listOf("data.name", "personal.name", "name"),
            "personal.email" to listOf("data.email", "personal.email", "email"),
            "personal.dob" to listOf("data.dob", "personal.dob", "dob"),
        )
        assertEquals(
            mapOf(
                "personal.name" to "Enter name matching PAN",
                "personal.email" to "INVALID_EMAIL",
            ),
            mapped,
        )
    }

    @Test
    fun messageResForCodeResolvesKnownCodesAndIgnoresLocalizedMessages() {
        assertEquals(R.string.rd_field_required, SdkFieldErrorMapper.messageResForCode("REQUIRED"))
        assertEquals(R.string.rd_invalid_email, SdkFieldErrorMapper.messageResForCode("INVALID_EMAIL"))
        assertEquals(R.string.rd_invalid_pan, SdkFieldErrorMapper.messageResForCode("INVALID_PAN"))
        assertEquals(R.string.rd_invalid_ifsc, SdkFieldErrorMapper.messageResForCode("INVALID_IFSC"))
        assertNull(SdkFieldErrorMapper.messageResForCode("Enter name matching PAN"))
    }
}
