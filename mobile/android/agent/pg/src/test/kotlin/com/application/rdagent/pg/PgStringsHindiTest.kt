package com.application.rdagent.pg

import java.lang.reflect.Modifier
import org.junit.Assert.assertEquals
import org.junit.Test

class PgStringsHindiTest {
    @Test
    fun textAddedForTheScreensHasHindi() {
        val added = listOf(
            "leaveSubmitting", "leaveFetching", "leaveOtp", "referenceLabel", "requestIdLabel", "noReceiptTitle",
            "noReceiptDescription", "quoteMissingDescription", "todayTitle", "todayEmpty", "todayErrorTitle",
            "todayReceipt", "pgWalletDestination", "dateTimeLabel",
        )
        val fields = PgMessageSet::class.java.declaredFields
            .filter { it.name in added && !Modifier.isStatic(it.modifiers) }
            .onEach { it.isAccessible = true }
        assertEquals(added.size, fields.size)
        val missing = fields.filter { field ->
            (field.get(PgStrings.hi) as String).none { it in '\u0900'..'\u097F' }
        }.map { it.name }
        assertEquals(emptyList<String>(), missing)
    }

    @Test
    fun englishTransferTextHasNoHindi() {
        val wrong = PgTransferMessageSet::class.java.declaredFields
            .filter { it.type == String::class.java && !Modifier.isStatic(it.modifiers) }
            .onEach { it.isAccessible = true }
            .filter { field -> (field.get(PgTransferStrings.en) as String).any { it in '\u0900'..'\u097F' } }
            .map { it.name }
        assertEquals(emptyList<String>(), wrong)
    }
}
