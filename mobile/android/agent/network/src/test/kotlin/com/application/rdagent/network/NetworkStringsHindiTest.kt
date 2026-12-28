package com.application.rdagent.network

import java.lang.reflect.Modifier
import org.junit.Assert.assertEquals
import org.junit.Test

class NetworkStringsHindiTest {
    @Test
    fun everyScreenTextHasHindi() {
        val fields = NetworkMessageSet::class.java.declaredFields
            .filter { it.type == String::class.java && !Modifier.isStatic(it.modifiers) }
            .onEach { it.isAccessible = true }
        val missing = fields.filter { field ->
            val english = field.get(NetworkStrings.en) as String
            val hindi = field.get(NetworkStrings.hi) as String
            english.any { it.isLetter() } && hindi.none { it in '\u0900'..'\u097F' }
        }.map { it.name }
        assertEquals(emptyList<String>(), missing)
    }
}
