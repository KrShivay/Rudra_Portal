package dev.rd.kit.core.config

import androidx.compose.ui.graphics.Color
import dev.rd.kit.ui.theme.KitChrome
import dev.rd.kit.ui.theme.KitColors
import dev.rd.kit.ui.theme.KitNavigationChrome
import dev.rd.kit.ui.theme.KitPalette
import dev.rd.kit.ui.theme.KitSurfaceChrome
import dev.rd.kit.ui.tokens.KitTokens
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.roundToLong

enum class ContrastSeverity { ERROR, WARNING }

data class ContrastIssue(
    val mode: String,
    val backgroundRole: String,
    val foregroundRole: String,
    val ratio: Double,
    val required: Double,
    val severity: ContrastSeverity,
)

object BrandResolver {
    private fun Color.toHex6(): String {
        val r = (red * 255f + 0.5f).toInt().coerceIn(0, 255)
        val g = (green * 255f + 0.5f).toInt().coerceIn(0, 255)
        val b = (blue * 255f + 0.5f).toInt().coerceIn(0, 255)
        return String.format("#%02X%02X%02X", r, g, b)
    }

    private fun Color.toHex8(): String {
        val r = (red * 255f + 0.5f).toInt().coerceIn(0, 255)
        val g = (green * 255f + 0.5f).toInt().coerceIn(0, 255)
        val b = (blue * 255f + 0.5f).toInt().coerceIn(0, 255)
        val a = (alpha * 255f + 0.5f).toInt().coerceIn(0, 255)
        return String.format("#%02X%02X%02X%02X", r, g, b, a)
    }

    private fun parseHexColor(hex: String): Color {
        val clean = hex.removePrefix("#")
        return when (clean.length) {
            6 -> {
                val rgb = clean.toLong(16)
                Color(0xFF000000L or rgb)
            }
            8 -> {
                val r = clean.substring(0, 2).toInt(16)
                val g = clean.substring(2, 4).toInt(16)
                val b = clean.substring(4, 6).toInt(16)
                val a = clean.substring(6, 8).toInt(16)
                Color(red = r, green = g, blue = b, alpha = a)
            }
            else -> throw IllegalArgumentException("Invalid hex color: $hex")
        }
    }

    private fun BrandChrome.toKitChrome(): KitChrome = KitChrome(
        surfaces = when (surfaces) {
            ChromeSurfaces.NEUTRAL -> KitSurfaceChrome.Neutral
            ChromeSurfaces.TINTED -> KitSurfaceChrome.Tinted
        },
        navigation = when (navigation) {
            ChromeNavigation.NEUTRAL -> KitNavigationChrome.Neutral
            ChromeNavigation.BRAND -> KitNavigationChrome.Brand
        },
    )

    private fun kitPaletteFor(paletteId: String): KitPalette = when (paletteId) {
        "graphite-emerald" -> KitPalette.GraphiteEmerald
        "emerald-green" -> KitPalette.EmeraldGreen
        "petrol-teal" -> KitPalette.PetrolTeal
        else -> throw IllegalArgumentException("Unknown palette: $paletteId")
    }

    private fun BrandColorRoles.toKitColors(dark: Boolean): KitColors = KitColors(
        primary = parseHexColor(primary),
        primaryHover = parseHexColor(primaryHover),
        primaryPressed = parseHexColor(primaryPressed),
        onPrimary = parseHexColor(onPrimary),
        primarySubtle = parseHexColor(primarySubtle),
        secondary = parseHexColor(secondary),
        onSecondary = parseHexColor(onSecondary),
        accent = parseHexColor(accent),
        background = parseHexColor(background),
        surface = parseHexColor(surface),
        surfaceElevated = parseHexColor(surfaceElevated),
        surfaceSubtle = parseHexColor(surfaceSubtle),
        navigation = parseHexColor(navigation),
        navigationText = parseHexColor(navigationText),
        navigationActive = parseHexColor(navigationActive),
        navigationActiveText = parseHexColor(navigationActiveText),
        textPrimary = parseHexColor(textPrimary),
        textSecondary = parseHexColor(textSecondary),
        textMuted = parseHexColor(textMuted),
        border = parseHexColor(border),
        borderStrong = parseHexColor(borderStrong),
        focusRing = parseHexColor(focusRing),
        success = parseHexColor(success),
        successBg = parseHexColor(successBg),
        warning = parseHexColor(warning),
        warningBg = parseHexColor(warningBg),
        error = parseHexColor(error),
        errorBg = parseHexColor(errorBg),
        info = parseHexColor(info),
        infoBg = parseHexColor(infoBg),
        reversed = if (dark) KitTokens.Dark.statusReversedFg else KitTokens.Light.statusReversedFg,
        reversedBg = if (dark) KitTokens.Dark.statusReversedBg else KitTokens.Light.statusReversedBg,
        disabledText = parseHexColor(disabledText),
        disabledBg = parseHexColor(disabledBg),
        overlay = parseHexColor(overlay),
        isDark = dark,
    )

    private fun KitColors.applyOverrides(ov: BrandColorOverrides?): KitColors {
        if (ov == null) return this
        return copy(
            primary = ov.primary?.let(::parseHexColor) ?: primary,
            primaryHover = ov.primaryHover?.let(::parseHexColor) ?: primaryHover,
            primaryPressed = ov.primaryPressed?.let(::parseHexColor) ?: primaryPressed,
            onPrimary = ov.onPrimary?.let(::parseHexColor) ?: onPrimary,
            primarySubtle = ov.primarySubtle?.let(::parseHexColor) ?: primarySubtle,
            secondary = ov.secondary?.let(::parseHexColor) ?: secondary,
            onSecondary = ov.onSecondary?.let(::parseHexColor) ?: onSecondary,
            accent = ov.accent?.let(::parseHexColor) ?: accent,
            background = ov.background?.let(::parseHexColor) ?: background,
            surface = ov.surface?.let(::parseHexColor) ?: surface,
            surfaceElevated = ov.surfaceElevated?.let(::parseHexColor) ?: surfaceElevated,
            surfaceSubtle = ov.surfaceSubtle?.let(::parseHexColor) ?: surfaceSubtle,
            navigation = ov.navigation?.let(::parseHexColor) ?: navigation,
            navigationText = ov.navigationText?.let(::parseHexColor) ?: navigationText,
            navigationActive = ov.navigationActive?.let(::parseHexColor) ?: navigationActive,
            navigationActiveText = ov.navigationActiveText?.let(::parseHexColor) ?: navigationActiveText,
            textPrimary = ov.textPrimary?.let(::parseHexColor) ?: textPrimary,
            textSecondary = ov.textSecondary?.let(::parseHexColor) ?: textSecondary,
            textMuted = ov.textMuted?.let(::parseHexColor) ?: textMuted,
            border = ov.border?.let(::parseHexColor) ?: border,
            borderStrong = ov.borderStrong?.let(::parseHexColor) ?: borderStrong,
            focusRing = ov.focusRing?.let(::parseHexColor) ?: focusRing,
            success = ov.success?.let(::parseHexColor) ?: success,
            successBg = ov.successBg?.let(::parseHexColor) ?: successBg,
            warning = ov.warning?.let(::parseHexColor) ?: warning,
            warningBg = ov.warningBg?.let(::parseHexColor) ?: warningBg,
            error = ov.error?.let(::parseHexColor) ?: error,
            errorBg = ov.errorBg?.let(::parseHexColor) ?: errorBg,
            info = ov.info?.let(::parseHexColor) ?: info,
            infoBg = ov.infoBg?.let(::parseHexColor) ?: infoBg,
            disabledText = ov.disabledText?.let(::parseHexColor) ?: disabledText,
            disabledBg = ov.disabledBg?.let(::parseHexColor) ?: disabledBg,
            overlay = ov.overlay?.let(::parseHexColor) ?: overlay,
        )
    }

    fun resolveBrandColors(brand: BrandConfig, dark: Boolean): KitColors {
        if (brand.palette == "custom") {
            val colors = brand.colors ?: throw IllegalArgumentException("Custom palette requires colors")
            val roles = if (dark) colors.dark else colors.light
            return roles.toKitColors(dark)
        }
        val base = KitColors.from(
            palette = kitPaletteFor(brand.palette),
            dark = dark,
            chrome = brand.chrome.toKitChrome(),
        )
        val overrides = if (dark) brand.overrides?.dark else brand.overrides?.light
        return base.applyOverrides(overrides)
    }

    fun resolveBrandColorRoles(brand: BrandConfig, dark: Boolean): BrandColorRoles {
        val c = resolveBrandColors(brand, dark)
        return BrandColorRoles(
            primary = c.primary.toHex6(),
            primaryHover = c.primaryHover.toHex6(),
            primaryPressed = c.primaryPressed.toHex6(),
            onPrimary = c.onPrimary.toHex6(),
            primarySubtle = c.primarySubtle.toHex6(),
            secondary = c.secondary.toHex6(),
            onSecondary = c.onSecondary.toHex6(),
            accent = c.accent.toHex6(),
            background = c.background.toHex6(),
            surface = c.surface.toHex6(),
            surfaceElevated = c.surfaceElevated.toHex6(),
            surfaceSubtle = c.surfaceSubtle.toHex6(),
            navigation = c.navigation.toHex6(),
            navigationText = c.navigationText.toHex6(),
            navigationActive = c.navigationActive.toHex6(),
            navigationActiveText = c.navigationActiveText.toHex6(),
            textPrimary = c.textPrimary.toHex6(),
            textSecondary = c.textSecondary.toHex6(),
            textMuted = c.textMuted.toHex6(),
            border = c.border.toHex6(),
            borderStrong = c.borderStrong.toHex6(),
            focusRing = c.focusRing.toHex6(),
            success = c.success.toHex6(),
            successBg = c.successBg.toHex6(),
            warning = c.warning.toHex6(),
            warningBg = c.warningBg.toHex6(),
            error = c.error.toHex6(),
            errorBg = c.errorBg.toHex6(),
            info = c.info.toHex6(),
            infoBg = c.infoBg.toHex6(),
            disabledText = c.disabledText.toHex6(),
            disabledBg = c.disabledBg.toHex6(),
            overlay = c.overlay.toHex8(),
        )
    }

    private fun relativeLuminance(hex: String): Double {
        val r = hex.substring(1, 3).toInt(16) / 255.0
        val g = hex.substring(3, 5).toInt(16) / 255.0
        val b = hex.substring(5, 7).toInt(16) / 255.0
        fun lin(c: Double) = if (c <= 0.03928) c / 12.92 else ((c + 0.055) / 1.055).pow(2.4)
        return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
    }

    private fun contrastRatio(bgHex: String, fgHex: String): Double {
        val l1 = relativeLuminance(bgHex)
        val l2 = relativeLuminance(fgHex)
        val lighter = max(l1, l2)
        val darker = min(l1, l2)
        return (lighter + 0.05) / (darker + 0.05)
    }

    private data class ContrastCheck(
        val bg: String,
        val fg: String,
        val required: Double,
        val severity: ContrastSeverity,
    )

    private val CONTRAST_CHECKS = listOf(
        ContrastCheck("primary", "onPrimary", 4.5, ContrastSeverity.ERROR),
        ContrastCheck("secondary", "onSecondary", 4.5, ContrastSeverity.ERROR),
        ContrastCheck("navigation", "navigationText", 4.5, ContrastSeverity.ERROR),
        ContrastCheck("navigationActive", "navigationActiveText", 4.5, ContrastSeverity.ERROR),
        ContrastCheck("background", "textPrimary", 4.5, ContrastSeverity.ERROR),
        ContrastCheck("surface", "textPrimary", 4.5, ContrastSeverity.ERROR),
        ContrastCheck("surfaceSubtle", "textPrimary", 4.5, ContrastSeverity.ERROR),
        ContrastCheck("background", "textSecondary", 4.5, ContrastSeverity.ERROR),
        ContrastCheck("surface", "textSecondary", 4.5, ContrastSeverity.ERROR),
        ContrastCheck("surfaceSubtle", "textSecondary", 4.5, ContrastSeverity.ERROR),
        ContrastCheck("primarySubtle", "textPrimary", 4.5, ContrastSeverity.ERROR),
        ContrastCheck("primarySubtle", "textSecondary", 4.5, ContrastSeverity.ERROR),
        ContrastCheck("successBg", "success", 4.5, ContrastSeverity.ERROR),
        ContrastCheck("warningBg", "warning", 4.5, ContrastSeverity.ERROR),
        ContrastCheck("errorBg", "error", 4.5, ContrastSeverity.ERROR),
        ContrastCheck("infoBg", "info", 4.5, ContrastSeverity.ERROR),
        ContrastCheck("surface", "borderStrong", 3.0, ContrastSeverity.ERROR),
        ContrastCheck("background", "textMuted", 4.5, ContrastSeverity.ERROR),
        ContrastCheck("surface", "textMuted", 4.5, ContrastSeverity.ERROR),
        ContrastCheck("surfaceSubtle", "textMuted", 4.5, ContrastSeverity.ERROR),
    )

    internal fun BrandColorRoles.roleHex(name: String): String = when (name) {
        "primary" -> primary
        "primaryHover" -> primaryHover
        "primaryPressed" -> primaryPressed
        "onPrimary" -> onPrimary
        "primarySubtle" -> primarySubtle
        "secondary" -> secondary
        "onSecondary" -> onSecondary
        "accent" -> accent
        "background" -> background
        "surface" -> surface
        "surfaceElevated" -> surfaceElevated
        "surfaceSubtle" -> surfaceSubtle
        "navigation" -> navigation
        "navigationText" -> navigationText
        "navigationActive" -> navigationActive
        "navigationActiveText" -> navigationActiveText
        "textPrimary" -> textPrimary
        "textSecondary" -> textSecondary
        "textMuted" -> textMuted
        "border" -> border
        "borderStrong" -> borderStrong
        "focusRing" -> focusRing
        "success" -> success
        "successBg" -> successBg
        "warning" -> warning
        "warningBg" -> warningBg
        "error" -> error
        "errorBg" -> errorBg
        "info" -> info
        "infoBg" -> infoBg
        "disabledText" -> disabledText
        "disabledBg" -> disabledBg
        "overlay" -> overlay
        else -> throw IllegalArgumentException("Unknown color role: $name")
    }

    fun contrastIssues(brand: BrandConfig): List<ContrastIssue> {
        val issues = mutableListOf<ContrastIssue>()
        for ((mode, dark) in listOf("light" to false, "dark" to true)) {
            val roles = resolveBrandColorRoles(brand, dark)
            for (check in CONTRAST_CHECKS) {
                val raw = contrastRatio(roles.roleHex(check.bg), roles.roleHex(check.fg))
                val ratio = (raw * 100.0).roundToLong() / 100.0
                if (ratio < check.required) {
                    issues.add(
                        ContrastIssue(
                            mode = mode,
                            backgroundRole = check.bg,
                            foregroundRole = check.fg,
                            ratio = ratio,
                            required = check.required,
                            severity = check.severity,
                        ),
                    )
                }
            }
        }
        return issues
    }
}
