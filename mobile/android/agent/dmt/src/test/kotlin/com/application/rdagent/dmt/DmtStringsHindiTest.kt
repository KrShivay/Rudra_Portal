package com.application.rdagent.dmt

import java.lang.reflect.Modifier
import org.junit.Assert.assertEquals
import org.junit.Test

class DmtStringsHindiTest {
    @Test
    fun everyScreenTextHasHindi() {
        val fields = DmtMessageSet::class.java.declaredFields
            .filter { it.type == String::class.java && !Modifier.isStatic(it.modifiers) }
            .onEach { it.isAccessible = true }
        // Protocol names and input formats stay as they are.
        val sameInBoth = setOf("receiptIfsc", "ifscLabel", "dobPlaceholder")
        val missing = fields.filter { field ->
            val english = field.get(DmtStrings.en) as String
            val hindi = field.get(DmtStrings.hi) as String
            english.any { it.isLetter() } && hindi.none { it in '\u0900'..'\u097F' }
        }.map { it.name } - sameInBoth
        assertEquals(emptyList<String>(), missing)
    }
}
