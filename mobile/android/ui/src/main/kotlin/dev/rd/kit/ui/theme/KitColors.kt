package dev.rd.kit.ui.theme

import androidx.compose.runtime.Immutable
import androidx.compose.ui.graphics.Color
import dev.rd.kit.ui.tokens.KitPalettes
import dev.rd.kit.ui.tokens.KitTokens

enum class KitPalette(val displayName: String) {
    GraphiteEmerald(KitPalettes.GraphiteEmerald.displayName),
    EmeraldGreen(KitPalettes.EmeraldGreen.displayName),
    PetrolTeal(KitPalettes.PetrolTeal.displayName),
}

enum class KitAppearance {
    Light,
    Dark,
    System,
}

enum class KitSurfaceChrome {
    Neutral,
    Tinted,
}

enum class KitNavigationChrome {
    Neutral,
    Brand,
}

@Immutable
data class KitChrome(
    val surfaces: KitSurfaceChrome = KitSurfaceChrome.Neutral,
    val navigation: KitNavigationChrome = KitNavigationChrome.Neutral,
)

@Immutable
data class KitColors(
    val primary: Color,
    val primaryHover: Color,
    val primaryPressed: Color,
    val onPrimary: Color,
    val primarySubtle: Color,
    val secondary: Color,
    val onSecondary: Color,
    val accent: Color,
    val background: Color,
    val surface: Color,
    val surfaceElevated: Color,
    val surfaceSubtle: Color,
    val navigation: Color,
    val navigationText: Color,
    val navigationActive: Color,
    val navigationActiveText: Color,
    val textPrimary: Color,
    val textSecondary: Color,
    val textMuted: Color,
    val border: Color,
    val borderStrong: Color,
    val focusRing: Color,
    val success: Color,
    val successBg: Color,
    val warning: Color,
    val warningBg: Color,
    val error: Color,
    val errorBg: Color,
    val info: Color,
    val infoBg: Color,
    val reversed: Color,
    val reversedBg: Color,
    val disabledText: Color,
    val disabledBg: Color,
    val overlay: Color,
    val isDark: Boolean,
) {
    fun applyChrome(chrome: KitChrome): KitColors {
        if (chrome.surfaces == KitSurfaceChrome.Tinted && chrome.navigation == KitNavigationChrome.Brand) {
            return this
        }
        val withSurfaces = if (chrome.surfaces == KitSurfaceChrome.Neutral) {
            if (isDark) {
                copy(
                    background = KitPalettes.Neutral.Dark.background,
                    surface = KitPalettes.Neutral.Dark.surface,
                    surfaceElevated = KitPalettes.Neutral.Dark.surfaceElevated,
                    surfaceSubtle = KitPalettes.Neutral.Dark.surfaceSubtle,
                    textPrimary = KitPalettes.Neutral.Dark.textPrimary,
                    textSecondary = KitPalettes.Neutral.Dark.textSecondary,
                    textMuted = KitPalettes.Neutral.Dark.textMuted,
                    border = KitPalettes.Neutral.Dark.border,
                    borderStrong = KitPalettes.Neutral.Dark.borderStrong,
                )
            } else {
                copy(
                    background = KitPalettes.Neutral.Light.background,
                    surface = KitPalettes.Neutral.Light.surface,
                    surfaceElevated = KitPalettes.Neutral.Light.surfaceElevated,
                    surfaceSubtle = KitPalettes.Neutral.Light.surfaceSubtle,
                    textPrimary = KitPalettes.Neutral.Light.textPrimary,
                    textSecondary = KitPalettes.Neutral.Light.textSecondary,
                    textMuted = KitPalettes.Neutral.Light.textMuted,
                    border = KitPalettes.Neutral.Light.border,
                    borderStrong = KitPalettes.Neutral.Light.borderStrong,
                )
            }
        } else {
            this
        }
        return if (chrome.navigation == KitNavigationChrome.Neutral) {
            if (isDark) {
                withSurfaces.copy(
                    navigation = KitPalettes.Neutral.Dark.navigation,
                    navigationText = KitPalettes.Neutral.Dark.navigationText,
                )
            } else {
                withSurfaces.copy(
                    navigation = KitPalettes.Neutral.Light.navigation,
                    navigationText = KitPalettes.Neutral.Light.navigationText,
                )
            }
        } else {
            withSurfaces
        }
    }

    companion object {
        fun from(
            palette: KitPalette,
            dark: Boolean,
            chrome: KitChrome = KitChrome(),
        ): KitColors {
            val base = when (palette) {
                KitPalette.GraphiteEmerald -> if (dark) GraphiteEmeraldDark else GraphiteEmeraldLight
                KitPalette.EmeraldGreen -> if (dark) EmeraldGreenDark else EmeraldGreenLight
                KitPalette.PetrolTeal -> if (dark) PetrolTealDark else PetrolTealLight
            }
            return base.applyChrome(chrome)
        }

        val GraphiteEmeraldLight = KitColors(
            primary = KitPalettes.GraphiteEmerald.Light.primary,
            primaryHover = KitPalettes.GraphiteEmerald.Light.primaryHover,
            primaryPressed = KitPalettes.GraphiteEmerald.Light.primaryPressed,
            onPrimary = KitPalettes.GraphiteEmerald.Light.onPrimary,
            primarySubtle = KitPalettes.GraphiteEmerald.Light.primarySubtle,
            secondary = KitPalettes.GraphiteEmerald.Light.secondary,
            onSecondary = KitPalettes.GraphiteEmerald.Light.onSecondary,
            accent = KitPalettes.GraphiteEmerald.Light.accent,
            background = KitPalettes.GraphiteEmerald.Light.background,
            surface = KitPalettes.GraphiteEmerald.Light.surface,
            surfaceElevated = KitPalettes.GraphiteEmerald.Light.surfaceElevated,
            surfaceSubtle = KitPalettes.GraphiteEmerald.Light.surfaceSubtle,
            navigation = KitPalettes.GraphiteEmerald.Light.navigation,
            navigationText = KitPalettes.GraphiteEmerald.Light.navigationText,
            navigationActive = KitPalettes.GraphiteEmerald.Light.navigationActive,
            navigationActiveText = KitPalettes.GraphiteEmerald.Light.navigationActiveText,
            textPrimary = KitPalettes.GraphiteEmerald.Light.textPrimary,
            textSecondary = KitPalettes.GraphiteEmerald.Light.textSecondary,
            textMuted = KitPalettes.GraphiteEmerald.Light.textMuted,
            border = KitPalettes.GraphiteEmerald.Light.border,
            borderStrong = KitPalettes.GraphiteEmerald.Light.borderStrong,
            focusRing = KitPalettes.GraphiteEmerald.Light.focusRing,
            success = KitPalettes.Semantic.Light.success,
            successBg = KitPalettes.Semantic.Light.successBg,
            warning = KitPalettes.Semantic.Light.warning,
            warningBg = KitPalettes.Semantic.Light.warningBg,
            error = KitPalettes.Semantic.Light.error,
            errorBg = KitPalettes.Semantic.Light.errorBg,
            info = KitPalettes.Semantic.Light.info,
            infoBg = KitPalettes.Semantic.Light.infoBg,
            reversed = KitTokens.Light.statusReversedFg,
            reversedBg = KitTokens.Light.statusReversedBg,
            disabledText = KitPalettes.Semantic.Light.disabledText,
            disabledBg = KitPalettes.Semantic.Light.disabledBg,
            overlay = KitPalettes.Semantic.Light.overlay,
            isDark = false,
        )

        val GraphiteEmeraldDark = KitColors(
            primary = KitPalettes.GraphiteEmerald.Dark.primary,
            primaryHover = KitPalettes.GraphiteEmerald.Dark.primaryHover,
            primaryPressed = KitPalettes.GraphiteEmerald.Dark.primaryPressed,
            onPrimary = KitPalettes.GraphiteEmerald.Dark.onPrimary,
            primarySubtle = KitPalettes.GraphiteEmerald.Dark.primarySubtle,
            secondary = KitPalettes.GraphiteEmerald.Dark.secondary,
            onSecondary = KitPalettes.GraphiteEmerald.Dark.onSecondary,
            accent = KitPalettes.GraphiteEmerald.Dark.accent,
            background = KitPalettes.GraphiteEmerald.Dark.background,
            surface = KitPalettes.GraphiteEmerald.Dark.surface,
            surfaceElevated = KitPalettes.GraphiteEmerald.Dark.surfaceElevated,
            surfaceSubtle = KitPalettes.GraphiteEmerald.Dark.surfaceSubtle,
            navigation = KitPalettes.GraphiteEmerald.Dark.navigation,
            navigationText = KitPalettes.GraphiteEmerald.Dark.navigationText,
            navigationActive = KitPalettes.GraphiteEmerald.Dark.navigationActive,
            navigationActiveText = KitPalettes.GraphiteEmerald.Dark.navigationActiveText,
            textPrimary = KitPalettes.GraphiteEmerald.Dark.textPrimary,
            textSecondary = KitPalettes.GraphiteEmerald.Dark.textSecondary,
            textMuted = KitPalettes.GraphiteEmerald.Dark.textMuted,
            border = KitPalettes.GraphiteEmerald.Dark.border,
            borderStrong = KitPalettes.GraphiteEmerald.Dark.borderStrong,
            focusRing = KitPalettes.GraphiteEmerald.Dark.focusRing,
            success = KitPalettes.Semantic.Dark.success,
            successBg = KitPalettes.Semantic.Dark.successBg,
            warning = KitPalettes.Semantic.Dark.warning,
            warningBg = KitPalettes.Semantic.Dark.warningBg,
            error = KitPalettes.Semantic.Dark.error,
            errorBg = KitPalettes.Semantic.Dark.errorBg,
            info = KitPalettes.Semantic.Dark.info,
            infoBg = KitPalettes.Semantic.Dark.infoBg,
            reversed = KitTokens.Dark.statusReversedFg,
            reversedBg = KitTokens.Dark.statusReversedBg,
            disabledText = KitPalettes.Semantic.Dark.disabledText,
            disabledBg = KitPalettes.Semantic.Dark.disabledBg,
            overlay = KitPalettes.Semantic.Dark.overlay,
            isDark = true,
        )

        val EmeraldGreenLight = KitColors(
            primary = KitPalettes.EmeraldGreen.Light.primary,
            primaryHover = KitPalettes.EmeraldGreen.Light.primaryHover,
            primaryPressed = KitPalettes.EmeraldGreen.Light.primaryPressed,
            onPrimary = KitPalettes.EmeraldGreen.Light.onPrimary,
            primarySubtle = KitPalettes.EmeraldGreen.Light.primarySubtle,
            secondary = KitPalettes.EmeraldGreen.Light.secondary,
            onSecondary = KitPalettes.EmeraldGreen.Light.onSecondary,
            accent = KitPalettes.EmeraldGreen.Light.accent,
            background = KitPalettes.EmeraldGreen.Light.background,
            surface = KitPalettes.EmeraldGreen.Light.surface,
            surfaceElevated = KitPalettes.EmeraldGreen.Light.surfaceElevated,
            surfaceSubtle = KitPalettes.EmeraldGreen.Light.surfaceSubtle,
            navigation = KitPalettes.EmeraldGreen.Light.navigation,
            navigationText = KitPalettes.EmeraldGreen.Light.navigationText,
            navigationActive = KitPalettes.EmeraldGreen.Light.navigationActive,
            navigationActiveText = KitPalettes.EmeraldGreen.Light.navigationActiveText,
            textPrimary = KitPalettes.EmeraldGreen.Light.textPrimary,
            textSecondary = KitPalettes.EmeraldGreen.Light.textSecondary,
            textMuted = KitPalettes.EmeraldGreen.Light.textMuted,
            border = KitPalettes.EmeraldGreen.Light.border,
            borderStrong = KitPalettes.EmeraldGreen.Light.borderStrong,
            focusRing = KitPalettes.EmeraldGreen.Light.focusRing,
            success = KitPalettes.Semantic.Light.success,
            successBg = KitPalettes.Semantic.Light.successBg,
            warning = KitPalettes.Semantic.Light.warning,
            warningBg = KitPalettes.Semantic.Light.warningBg,
            error = KitPalettes.Semantic.Light.error,
            errorBg = KitPalettes.Semantic.Light.errorBg,
            info = KitPalettes.Semantic.Light.info,
            infoBg = KitPalettes.Semantic.Light.infoBg,
            reversed = KitTokens.Light.statusReversedFg,
            reversedBg = KitTokens.Light.statusReversedBg,
            disabledText = KitPalettes.Semantic.Light.disabledText,
            disabledBg = KitPalettes.Semantic.Light.disabledBg,
            overlay = KitPalettes.Semantic.Light.overlay,
            isDark = false,
        )

        val EmeraldGreenDark = KitColors(
            primary = KitPalettes.EmeraldGreen.Dark.primary,
            primaryHover = KitPalettes.EmeraldGreen.Dark.primaryHover,
            primaryPressed = KitPalettes.EmeraldGreen.Dark.primaryPressed,
            onPrimary = KitPalettes.EmeraldGreen.Dark.onPrimary,
            primarySubtle = KitPalettes.EmeraldGreen.Dark.primarySubtle,
            secondary = KitPalettes.EmeraldGreen.Dark.secondary,
            onSecondary = KitPalettes.EmeraldGreen.Dark.onSecondary,
            accent = KitPalettes.EmeraldGreen.Dark.accent,
            background = KitPalettes.EmeraldGreen.Dark.background,
            surface = KitPalettes.EmeraldGreen.Dark.surface,
            surfaceElevated = KitPalettes.EmeraldGreen.Dark.surfaceElevated,
            surfaceSubtle = KitPalettes.EmeraldGreen.Dark.surfaceSubtle,
            navigation = KitPalettes.EmeraldGreen.Dark.navigation,
            navigationText = KitPalettes.EmeraldGreen.Dark.navigationText,
            navigationActive = KitPalettes.EmeraldGreen.Dark.navigationActive,
            navigationActiveText = KitPalettes.EmeraldGreen.Dark.navigationActiveText,
            textPrimary = KitPalettes.EmeraldGreen.Dark.textPrimary,
            textSecondary = KitPalettes.EmeraldGreen.Dark.textSecondary,
            textMuted = KitPalettes.EmeraldGreen.Dark.textMuted,
            border = KitPalettes.EmeraldGreen.Dark.border,
            borderStrong = KitPalettes.EmeraldGreen.Dark.borderStrong,
            focusRing = KitPalettes.EmeraldGreen.Dark.focusRing,
            success = KitPalettes.Semantic.Dark.success,
            successBg = KitPalettes.Semantic.Dark.successBg,
            warning = KitPalettes.Semantic.Dark.warning,
            warningBg = KitPalettes.Semantic.Dark.warningBg,
            error = KitPalettes.Semantic.Dark.error,
            errorBg = KitPalettes.Semantic.Dark.errorBg,
            info = KitPalettes.Semantic.Dark.info,
            infoBg = KitPalettes.Semantic.Dark.infoBg,
            reversed = KitTokens.Dark.statusReversedFg,
            reversedBg = KitTokens.Dark.statusReversedBg,
            disabledText = KitPalettes.Semantic.Dark.disabledText,
            disabledBg = KitPalettes.Semantic.Dark.disabledBg,
            overlay = KitPalettes.Semantic.Dark.overlay,
            isDark = true,
        )

        val PetrolTealLight = KitColors(
            primary = KitPalettes.PetrolTeal.Light.primary,
            primaryHover = KitPalettes.PetrolTeal.Light.primaryHover,
            primaryPressed = KitPalettes.PetrolTeal.Light.primaryPressed,
            onPrimary = KitPalettes.PetrolTeal.Light.onPrimary,
            primarySubtle = KitPalettes.PetrolTeal.Light.primarySubtle,
            secondary = KitPalettes.PetrolTeal.Light.secondary,
            onSecondary = KitPalettes.PetrolTeal.Light.onSecondary,
            accent = KitPalettes.PetrolTeal.Light.accent,
            background = KitPalettes.PetrolTeal.Light.background,
            surface = KitPalettes.PetrolTeal.Light.surface,
            surfaceElevated = KitPalettes.PetrolTeal.Light.surfaceElevated,
            surfaceSubtle = KitPalettes.PetrolTeal.Light.surfaceSubtle,
            navigation = KitPalettes.PetrolTeal.Light.navigation,
            navigationText = KitPalettes.PetrolTeal.Light.navigationText,
            navigationActive = KitPalettes.PetrolTeal.Light.navigationActive,
            navigationActiveText = KitPalettes.PetrolTeal.Light.navigationActiveText,
            textPrimary = KitPalettes.PetrolTeal.Light.textPrimary,
            textSecondary = KitPalettes.PetrolTeal.Light.textSecondary,
            textMuted = KitPalettes.PetrolTeal.Light.textMuted,
            border = KitPalettes.PetrolTeal.Light.border,
            borderStrong = KitPalettes.PetrolTeal.Light.borderStrong,
            focusRing = KitPalettes.PetrolTeal.Light.focusRing,
            success = KitPalettes.Semantic.Light.success,
            successBg = KitPalettes.Semantic.Light.successBg,
            warning = KitPalettes.Semantic.Light.warning,
            warningBg = KitPalettes.Semantic.Light.warningBg,
            error = KitPalettes.Semantic.Light.error,
            errorBg = KitPalettes.Semantic.Light.errorBg,
            info = KitPalettes.Semantic.Light.info,
            infoBg = KitPalettes.Semantic.Light.infoBg,
            reversed = KitTokens.Light.statusReversedFg,
            reversedBg = KitTokens.Light.statusReversedBg,
            disabledText = KitPalettes.Semantic.Light.disabledText,
            disabledBg = KitPalettes.Semantic.Light.disabledBg,
            overlay = KitPalettes.Semantic.Light.overlay,
            isDark = false,
        )

        val PetrolTealDark = KitColors(
            primary = KitPalettes.PetrolTeal.Dark.primary,
            primaryHover = KitPalettes.PetrolTeal.Dark.primaryHover,
            primaryPressed = KitPalettes.PetrolTeal.Dark.primaryPressed,
            onPrimary = KitPalettes.PetrolTeal.Dark.onPrimary,
            primarySubtle = KitPalettes.PetrolTeal.Dark.primarySubtle,
            secondary = KitPalettes.PetrolTeal.Dark.secondary,
            onSecondary = KitPalettes.PetrolTeal.Dark.onSecondary,
            accent = KitPalettes.PetrolTeal.Dark.accent,
            background = KitPalettes.PetrolTeal.Dark.background,
            surface = KitPalettes.PetrolTeal.Dark.surface,
            surfaceElevated = KitPalettes.PetrolTeal.Dark.surfaceElevated,
            surfaceSubtle = KitPalettes.PetrolTeal.Dark.surfaceSubtle,
            navigation = KitPalettes.PetrolTeal.Dark.navigation,
            navigationText = KitPalettes.PetrolTeal.Dark.navigationText,
            navigationActive = KitPalettes.PetrolTeal.Dark.navigationActive,
            navigationActiveText = KitPalettes.PetrolTeal.Dark.navigationActiveText,
            textPrimary = KitPalettes.PetrolTeal.Dark.textPrimary,
            textSecondary = KitPalettes.PetrolTeal.Dark.textSecondary,
            textMuted = KitPalettes.PetrolTeal.Dark.textMuted,
            border = KitPalettes.PetrolTeal.Dark.border,
            borderStrong = KitPalettes.PetrolTeal.Dark.borderStrong,
            focusRing = KitPalettes.PetrolTeal.Dark.focusRing,
            success = KitPalettes.Semantic.Dark.success,
            successBg = KitPalettes.Semantic.Dark.successBg,
            warning = KitPalettes.Semantic.Dark.warning,
            warningBg = KitPalettes.Semantic.Dark.warningBg,
            error = KitPalettes.Semantic.Dark.error,
            errorBg = KitPalettes.Semantic.Dark.errorBg,
            info = KitPalettes.Semantic.Dark.info,
            infoBg = KitPalettes.Semantic.Dark.infoBg,
            reversed = KitTokens.Dark.statusReversedFg,
            reversedBg = KitTokens.Dark.statusReversedBg,
            disabledText = KitPalettes.Semantic.Dark.disabledText,
            disabledBg = KitPalettes.Semantic.Dark.disabledBg,
            overlay = KitPalettes.Semantic.Dark.overlay,
            isDark = true,
        )
    }
}
