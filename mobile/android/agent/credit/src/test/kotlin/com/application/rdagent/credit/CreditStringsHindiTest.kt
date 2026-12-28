package com.application.rdagent.credit

import java.lang.reflect.Modifier
import org.junit.Assert.assertEquals
import org.junit.Test

class CreditStringsHindiTest {
    @Test
    fun everyScreenTextHasHindi() {
        val fields = CreditMessageSet::class.java.declaredFields
            .filter { it.type == String::class.java && !Modifier.isStatic(it.modifiers) }
            .onEach { it.isAccessible = true }
        val missing = fields.filter { field ->
            val english = field.get(CreditStrings.en) as String
            val hindi = field.get(CreditStrings.hi) as String
            field.name != "depositDatePlaceholder" && english.any { it.isLetter() } && hindi.none { it in '\u0900'..'\u097F' }
        }.map { it.name }
        assertEquals(emptyList<String>(), missing)
    }
}
