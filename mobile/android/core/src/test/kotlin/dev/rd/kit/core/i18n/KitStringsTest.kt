package dev.rd.kit.core.i18n

import androidx.compose.ui.unit.LayoutDirection
import dev.rd.kit.core.config.BrandLocales
import dev.rd.kit.core.config.TextRef
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class KitStringsTest {

    @Test
    fun fallbackChainAndIcuPluralsAndRuntimeSwitch() {
        val strings = KitStrings(
            cacheDir = null,
            initialBrandLocales = BrandLocales(default = "en", enabled = listOf("en", "hi", "mr", "ur")),
        )
        strings.registerLocales(
            listOf(
                LocaleDescriptor("en", "English", "English", direction = "ltr"),
                LocaleDescriptor("hi", "Hindi", "हिन्दी", direction = "ltr", fallbackChain = listOf("en")),
                LocaleDescriptor("mr", "Marathi", "मराठी", direction = "ltr", fallbackChain = listOf("hi", "en")),
                LocaleDescriptor("ur", "Urdu", "اردو", direction = "rtl", fallbackChain = listOf("hi", "en")),
            ),
        )
        strings.registerPack(
            MessagePack(
                namespace = KitStrings.NAMESPACE_JOURNEYS,
                locale = "hi",
                messages = mapOf(
                    "visit.onlyHi" to "हिन्दी लेबल",
                    "visit.count" to "{count, plural, one {# विज़िट} other {# विज़िट}}",
                ),
            ),
        )
        strings.registerPack(
            MessagePack(
                namespace = KitStrings.NAMESPACE_JOURNEYS,
                locale = "mr",
                messages = mapOf(
                    "visit.mrOnly" to "मराठी लेबल",
                ),
            ),
        )
        strings.registerPack(
            MessagePack(
                namespace = KitStrings.NAMESPACE_JOURNEYS,
                locale = "en",
                messages = mapOf(
                    "visit.enCount" to "{count, plural, one {# visit} other {# visits}}",
                ),
            ),
        )

        // ICU plurals in EN
        assertEquals(
            "1 visit",
            strings.resolve(
                key = "visit.enCount",
                defaultEn = "visits",
                args = mapOf("count" to 1),
                namespace = KitStrings.NAMESPACE_JOURNEYS,
            ),
        )
        assertEquals(
            "3 visits",
            strings.resolve(
                key = "visit.enCount",
                defaultEn = "visits",
                args = mapOf("count" to 3),
                namespace = KitStrings.NAMESPACE_JOURNEYS,
            ),
        )

        // Switch to mr -> mrOnly comes from mr, onlyHi falls back to hi, missing falls back to TextRef.en
        assertTrue(strings.setLocale("mr"))
        assertEquals(LayoutDirection.Ltr, strings.layoutDirection.value)
        assertEquals(
            "मराठी लेबल",
            strings.resolve(TextRef("visit.mrOnly", "MR fallback"), namespace = KitStrings.NAMESPACE_JOURNEYS),
        )
        assertEquals(
            "हिन्दी लेबल",
            strings.resolve(TextRef("visit.onlyHi", "HI fallback"), namespace = KitStrings.NAMESPACE_JOURNEYS),
        )
        assertEquals(
            "Default EN",
            strings.resolve(TextRef("visit.missing", "Default EN"), namespace = KitStrings.NAMESPACE_JOURNEYS),
        )

        // Switch to ur -> RTL layout direction
        assertTrue(strings.setLocale("ur"))
        assertEquals(LayoutDirection.Rtl, strings.layoutDirection.value)

        // Disallowed locale rejected
        assertFalse(strings.setLocale("ta"))
    }
}
