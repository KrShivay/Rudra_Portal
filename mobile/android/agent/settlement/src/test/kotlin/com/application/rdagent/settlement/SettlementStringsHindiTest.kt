package com.application.rdagent.settlement

import java.lang.reflect.Modifier
import org.junit.Assert.assertEquals
import org.junit.Test

class SettlementStringsHindiTest {
    @Test
    fun everyScreenTextHasHindi() {
        // Protocol words stay in Latin letters in both languages.
        val protocol = setOf("IFSC", "UTR", "GST", "SMS OTP")
        val fields = SettlementMessageSet::class.java.declaredFields
            .filter { it.type == String::class.java && !Modifier.isStatic(it.modifiers) }
            .onEach { it.isAccessible = true }
        val missing = fields.filter { field ->
            val english = field.get(SettlementStrings.en) as String
            val hindi = field.get(SettlementStrings.hi) as String
            english !in protocol && english.any { it.isLetter() } && hindi.none { it in '\u0900'..'\u097F' }
        }.map { it.name }
        assertEquals(emptyList<String>(), missing)
    }
}
