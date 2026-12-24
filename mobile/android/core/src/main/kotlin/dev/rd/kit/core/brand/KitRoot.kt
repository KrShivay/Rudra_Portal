package dev.rd.kit.core.brand

import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.unit.LayoutDirection
import dev.rd.kit.core.FieldKit
import dev.rd.kit.ui.components.LocalKitStrings
import dev.rd.kit.ui.theme.KitAppearance
import dev.rd.kit.ui.theme.KitBrand
import dev.rd.kit.ui.theme.KitTheme

/**
 * Root theme wrapper for FieldKit SDK screens.
 * Applies the resolved tenant [KitBrand], user [KitAppearance], locale [LayoutDirection] and
 * localized `:ui` kit labels.
 */
@Composable
fun KitRoot(
    brand: KitBrand? = null,
    appearance: KitAppearance? = null,
    layoutDirection: LayoutDirection? = null,
    content: @Composable () -> Unit,
) {
    val resolvedBrand = brand ?: FieldKit.brandProvider.kitBrand.collectAsState().value
    val resolvedAppearance = appearance ?: FieldKit.appearanceStore.appearance.collectAsState().value
    val resolvedDirection = layoutDirection ?: FieldKit.strings.layoutDirection.collectAsState().value
    val strings = if (FieldKit.isInitialized) FieldKit.strings else null
    val locale = strings?.currentLocale?.collectAsState()?.value
    val uiStrings = remember(strings, locale) { strings?.let(::kitUiStringSet) }

    CompositionLocalProvider(
        LocalLayoutDirection provides resolvedDirection,
        LocalKitStrings provides (uiStrings ?: LocalKitStrings.current),
    ) {
        KitTheme(
            brand = resolvedBrand,
            appearance = resolvedAppearance,
            content = content,
        )
    }
}
