package dev.rd.kit.core.brand

import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.unit.LayoutDirection
import dev.rd.kit.core.FieldKit
import dev.rd.kit.ui.theme.KitAppearance
import dev.rd.kit.ui.theme.KitBrand
import dev.rd.kit.ui.theme.KitTheme

/**
 * Root theme wrapper for FieldKit SDK screens.
 * Applies the resolved tenant [KitBrand], user [KitAppearance], and locale [LayoutDirection].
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

    CompositionLocalProvider(LocalLayoutDirection provides resolvedDirection) {
        KitTheme(
            brand = resolvedBrand,
            appearance = resolvedAppearance,
            content = content,
        )
    }
}
