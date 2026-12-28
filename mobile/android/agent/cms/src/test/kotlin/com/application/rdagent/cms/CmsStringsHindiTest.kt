package com.application.rdagent.cms

import java.lang.reflect.Modifier
import org.junit.Assert.assertEquals
import org.junit.Test

class CmsStringsHindiTest {
    @Test
    fun everyScreenTextHasHindi() {
        val fields = CmsMessageSet::class.java.declaredFields
            .filter { it.type == String::class.java && !Modifier.isStatic(it.modifiers) }
            .onEach { it.isAccessible = true }
        val missing = fields.filter { field ->
            val english = field.get(CmsStrings.en) as String
            val hindi = field.get(CmsStrings.hi) as String
            english.any { it.isLetter() } && hindi.none { it in '\u0900'..'\u097F' }
        }.map { it.name }
        assertEquals(emptyList<String>(), missing)
    }
}
