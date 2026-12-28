package com.application.rdagent.recharge

import java.lang.reflect.Modifier
import org.junit.Assert.assertEquals
import org.junit.Test

class RechargeStringsHindiTest {
    @Test
    fun everyScreenTextHasHindi() {
        val fields = RechargeMessageSet::class.java.declaredFields
            .filter { it.type == String::class.java && !Modifier.isStatic(it.modifiers) }
            .onEach { it.isAccessible = true }
        // Protocol names and input formats stay as they are.
        val sameInBoth = setOf("emailPlaceholder")
        val missing = fields.filter { field ->
            val english = field.get(RechargeStrings.en) as String
            val hindi = field.get(RechargeStrings.hi) as String
            english.any { it.isLetter() } && hindi.none { it in '\u0900'..'\u097F' }
        }.map { it.name } - sameInBoth
        assertEquals(emptyList<String>(), missing)
    }
}
