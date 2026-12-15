package dev.rd.kit.ui

import androidx.compose.ui.graphics.Color
import dev.rd.kit.ui.theme.KitBrand
import dev.rd.kit.ui.theme.KitChrome
import dev.rd.kit.ui.theme.KitColors
import dev.rd.kit.ui.theme.KitNavigationChrome
import dev.rd.kit.ui.theme.KitPalette
import dev.rd.kit.ui.theme.KitSurfaceChrome
import dev.rd.kit.ui.tokens.KitPalettes
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.math.pow

class KitContrastTest {

    private fun linearize(channel: Float): Double {
        return if (channel <= 0.03928f) {
            channel / 12.92
        } else {
            ((channel + 0.055) / 1.055).pow(2.4)
        }
    }

    private fun relativeLuminance(c: Color): Double =
        0.2126 * linearize(c.red) + 0.7152 * linearize(c.green) + 0.0722 * linearize(c.blue)

    private fun contrastRatio(fg: Color, bg: Color): Double {
        val l1 = relativeLuminance(fg)
        val l2 = relativeLuminance(bg)
        val lighter = maxOf(l1, l2)
        val darker = minOf(l1, l2)
        return (lighter + 0.05) / (darker + 0.05)
    }

    @Test
    fun allPalettesAndChromesMeetWcagAaForCoreAndStatusPairs() {
        for (palette in KitPalette.entries) {
            for (surfaces in KitSurfaceChrome.entries) {
                for (navigation in KitNavigationChrome.entries) {
                    val chrome = KitChrome(surfaces = surfaces, navigation = navigation)
                    for (dark in listOf(false, true)) {
                        val c = KitColors.from(palette, dark = dark, chrome = chrome)
                        val mode = if (dark) "dark" else "light"
                        val requiredPairs = listOf(
                            "onPrimary/primary" to (c.onPrimary to c.primary),
                            "onSecondary/secondary" to (c.onSecondary to c.secondary),
                            "navigationText/navigation" to (c.navigationText to c.navigation),
                            "navigationActiveText/navigationActive" to (c.navigationActiveText to c.navigationActive),
                            "textPrimary/background" to (c.textPrimary to c.background),
                            "textPrimary/surface" to (c.textPrimary to c.surface),
                            "textPrimary/surfaceSubtle" to (c.textPrimary to c.surfaceSubtle),
                            "textPrimary/primarySubtle" to (c.textPrimary to c.primarySubtle),
                            "textSecondary/background" to (c.textSecondary to c.background),
                            "textSecondary/surface" to (c.textSecondary to c.surface),
                            "textSecondary/surfaceSubtle" to (c.textSecondary to c.surfaceSubtle),
                            "textSecondary/primarySubtle" to (c.textSecondary to c.primarySubtle),
                            "textMuted/background" to (c.textMuted to c.background),
                            "textMuted/surface" to (c.textMuted to c.surface),
                            "textMuted/surfaceSubtle" to (c.textMuted to c.surfaceSubtle),
                            "success/successBg" to (c.success to c.successBg),
                            "warning/warningBg" to (c.warning to c.warningBg),
                            "error/errorBg" to (c.error to c.errorBg),
                            "info/infoBg" to (c.info to c.infoBg),
                        )

                        requiredPairs.forEach { (name, pair) ->
                            val ratio = contrastRatio(pair.first, pair.second)
                            assertTrue(
                                "$palette ($mode, $chrome) $name contrast $ratio < 4.5",
                                ratio >= 4.5,
                            )
                        }

                        val borderRatio = contrastRatio(c.borderStrong, c.surface)
                        assertTrue(
                            "$palette ($mode, $chrome) borderStrong/surface contrast $borderRatio < 3.0",
                            borderRatio >= 3.0,
                        )
                    }
                }
            }
        }
    }

    @Test
    fun brandChromeResolvesNeutralByDefaultAndAppliesOverridesLast() {
        val defaultEmerald = KitBrand.from(KitPalette.EmeraldGreen)
        assertEquals(KitPalettes.Neutral.Light.background, defaultEmerald.light.background)
        assertEquals(KitPalettes.Neutral.Light.surface, defaultEmerald.light.surface)
        assertEquals(KitPalettes.Neutral.Light.navigation, defaultEmerald.light.navigation)
        assertEquals(KitPalettes.Neutral.Light.navigationText, defaultEmerald.light.navigationText)
        assertEquals(KitPalettes.EmeraldGreen.Light.primary, defaultEmerald.light.primary)
        assertEquals(KitPalettes.EmeraldGreen.Light.navigationActive, defaultEmerald.light.navigationActive)

        val tintedBrand = KitBrand.from(
            palette = KitPalette.EmeraldGreen,
            chrome = KitChrome(surfaces = KitSurfaceChrome.Tinted, navigation = KitNavigationChrome.Brand),
        )
        assertEquals(KitPalettes.EmeraldGreen.Light.background, tintedBrand.light.background)
        assertEquals(KitPalettes.EmeraldGreen.Light.navigation, tintedBrand.light.navigation)

        val overridden = KitBrand.from(
            palette = KitPalette.EmeraldGreen,
            lightOverrides = { it.copy(surface = Color.Red) },
        )
        assertEquals(Color.Red, overridden.light.surface)
    }
}
