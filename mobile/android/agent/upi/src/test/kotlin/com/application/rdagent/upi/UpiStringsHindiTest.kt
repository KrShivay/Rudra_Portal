package com.application.rdagent.upi

import java.lang.reflect.Modifier
import org.junit.Assert.assertEquals
import org.junit.Test

class UpiStringsHindiTest {
    @Test
    fun everyScreenTextHasHindi() {
        val fields = UpiMessageSet::class.java.declaredFields
            .filter { it.type == String::class.java && !Modifier.isStatic(it.modifiers) }
            .onEach { it.isAccessible = true }
        // Protocol names and input formats stay as they are.
        val sameInBoth = setOf("screenTitle", "qrScreenTitle")
        val missing = fields.filter { field ->
            val english = field.get(UpiStrings.en) as String
            val hindi = field.get(UpiStrings.hi) as String
            english.any { it.isLetter() } && hindi.none { it in '\u0900'..'\u097F' }
        }.map { it.name } - sameInBoth
        assertEquals(emptyList<String>(), missing)
    }
}
