package dev.rd.kit.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.ColorScheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.text.font.FontFamily

@Immutable
data class KitBrand(
    val light: KitColors,
    val dark: KitColors,
    val shapes: KitShapes = KitShapes.Default,
    val spacing: KitSpacing = KitSpacing.Default,
    val fontFamily: FontFamily = KitInterFontFamily,
    val typeScale: KitTypeScale = KitTypeScale.fromFontFamily(fontFamily),
    val appName: String? = null,
    val palette: KitPalette = KitPalette.GraphiteEmerald,
    val chrome: KitChrome = KitChrome(),
) {
    companion object {
        fun from(
            palette: KitPalette,
            chrome: KitChrome = KitChrome(),
            appName: String? = null,
            fontFamily: FontFamily = KitInterFontFamily,
            lightOverrides: (KitColors) -> KitColors = { it },
            darkOverrides: (KitColors) -> KitColors = { it },
        ): KitBrand = KitBrand(
            light = lightOverrides(KitColors.from(palette, dark = false, chrome = chrome)),
            dark = darkOverrides(KitColors.from(palette, dark = true, chrome = chrome)),
            fontFamily = fontFamily,
            typeScale = KitTypeScale.fromFontFamily(fontFamily),
            appName = appName,
            palette = palette,
            chrome = chrome,
        )

        val Default: KitBrand = from(KitPalette.GraphiteEmerald)
    }
}

private val LocalKitColors = staticCompositionLocalOf { KitColors.GraphiteEmeraldLight }
private val LocalKitShapes = staticCompositionLocalOf { KitShapes.Default }
private val LocalKitType = staticCompositionLocalOf { KitTypeScale.fromFontFamily() }
private val LocalKitSpacing = staticCompositionLocalOf { KitSpacing.Default }
private val LocalKitBrand = staticCompositionLocalOf { KitBrand.Default }

object KitTheme {
    val colors: KitColors
        @Composable @ReadOnlyComposable get() = LocalKitColors.current

    val shapes: KitShapes
        @Composable @ReadOnlyComposable get() = LocalKitShapes.current

    val type: KitTypeScale
        @Composable @ReadOnlyComposable get() = LocalKitType.current

    val spacing: KitSpacing
        @Composable @ReadOnlyComposable get() = LocalKitSpacing.current

    val brand: KitBrand
        @Composable @ReadOnlyComposable get() = LocalKitBrand.current
}

private fun KitColors.toMaterialColorScheme(): ColorScheme =
    if (isDark) {
        darkColorScheme(
            primary = primary,
            onPrimary = onPrimary,
            primaryContainer = primarySubtle,
            onPrimaryContainer = textPrimary,
            secondary = secondary,
            onSecondary = onSecondary,
            secondaryContainer = surfaceSubtle,
            onSecondaryContainer = textPrimary,
            tertiary = accent,
            background = background,
            onBackground = textPrimary,
            surface = surface,
            onSurface = textPrimary,
            surfaceVariant = surfaceSubtle,
            onSurfaceVariant = textSecondary,
            surfaceContainerLowest = background,
            surfaceContainerLow = surface,
            surfaceContainer = surface,
            surfaceContainerHigh = surfaceElevated,
            surfaceContainerHighest = surfaceSubtle,
            outline = borderStrong,
            outlineVariant = border,
            error = error,
            onError = onPrimary,
            errorContainer = errorBg,
            onErrorContainer = error,
            scrim = overlay,
        )
    } else {
        lightColorScheme(
            primary = primary,
            onPrimary = onPrimary,
            primaryContainer = primarySubtle,
            onPrimaryContainer = textPrimary,
            secondary = secondary,
            onSecondary = onSecondary,
            secondaryContainer = surfaceSubtle,
            onSecondaryContainer = textPrimary,
            tertiary = accent,
            background = background,
            onBackground = textPrimary,
            surface = surface,
            onSurface = textPrimary,
            surfaceVariant = surfaceSubtle,
            onSurfaceVariant = textSecondary,
            surfaceContainerLowest = surface,
            surfaceContainerLow = surfaceSubtle,
            surfaceContainer = surface,
            surfaceContainerHigh = surfaceElevated,
            surfaceContainerHighest = surfaceSubtle,
            outline = borderStrong,
            outlineVariant = border,
            error = error,
            onError = onPrimary,
            errorContainer = errorBg,
            onErrorContainer = error,
            scrim = overlay,
        )
    }

@Composable
fun KitTheme(
    brand: KitBrand = KitBrand.Default,
    appearance: KitAppearance = KitAppearance.System,
    content: @Composable () -> Unit,
) {
    val isDark = when (appearance) {
        KitAppearance.Light -> false
        KitAppearance.Dark -> true
        KitAppearance.System -> isSystemInDarkTheme()
    }
    val colors = if (isDark) brand.dark else brand.light
    CompositionLocalProvider(
        LocalKitColors provides colors,
        LocalKitShapes provides brand.shapes,
        LocalKitType provides brand.typeScale,
        LocalKitSpacing provides brand.spacing,
        LocalKitBrand provides brand,
    ) {
        MaterialTheme(
            colorScheme = colors.toMaterialColorScheme(),
            shapes = brand.shapes.toMaterialShapes(),
            typography = brand.typeScale.toMaterialTypography(brand.fontFamily),
            content = content,
        )
    }
}
