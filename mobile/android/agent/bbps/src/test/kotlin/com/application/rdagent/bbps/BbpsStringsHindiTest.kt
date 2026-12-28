package com.application.rdagent.bbps

import java.lang.reflect.Modifier
import org.junit.Assert.assertEquals
import org.junit.Test

class BbpsStringsHindiTest {
    @Test
    fun everyScreenTextHasHindi() {
        val fields = BbpsMessageSet::class.java.declaredFields
            .filter { it.type == String::class.java && !Modifier.isStatic(it.modifiers) }
            .onEach { it.isAccessible = true }
        val missing = fields.filter { field ->
            val english = field.get(BbpsStrings.en) as String
            val hindi = field.get(BbpsStrings.hi) as String
            english.any { it.isLetter() } && hindi.none { it in '\u0900'..'\u097F' }
        }.map { it.name }
        assertEquals(emptyList<String>(), missing)
    }
}
