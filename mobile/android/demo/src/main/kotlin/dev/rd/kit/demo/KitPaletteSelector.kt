package dev.rd.kit.demo

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material3.Icon
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import dev.rd.kit.ui.components.KitSegmentedTabs
import dev.rd.kit.ui.theme.KitChrome
import dev.rd.kit.ui.theme.KitColors
import dev.rd.kit.ui.theme.KitNavigationChrome
import dev.rd.kit.ui.theme.KitPalette
import dev.rd.kit.ui.theme.KitSurfaceChrome
import dev.rd.kit.ui.theme.KitTheme

/**
 * Dev-only chrome switcher for the `:demo` gallery and Developer settings.
 * In production SDKs, the tenant brand config sets chrome and users cannot switch it.
 */
@Composable
fun KitChromeSelector(
    chrome: KitChrome,
    onChange: (KitChrome) -> Unit,
    modifier: Modifier = Modifier,
) {
    Column(
        modifier = modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
    ) {
        Text(
            text = "Surfaces",
            style = KitTheme.type.small,
            color = KitTheme.colors.textSecondary,
        )
        KitSegmentedTabs(
            tabs = KitSurfaceChrome.entries,
            selected = chrome.surfaces,
            onSelect = { onChange(chrome.copy(surfaces = it)) },
            tabLabel = { it.name },
        )
        Text(
            text = "Navigation",
            style = KitTheme.type.small,
            color = KitTheme.colors.textSecondary,
        )
        KitSegmentedTabs(
            tabs = KitNavigationChrome.entries,
            selected = chrome.navigation,
            onSelect = { onChange(chrome.copy(navigation = it)) },
            tabLabel = { it.name },
        )
    }
}

/**
 * Dev-only palette switcher for the `:demo` gallery and Developer settings.
 * In production SDKs, the tenant brand config sets the palette and users cannot switch it.
 */
@Composable
fun KitPaletteSelector(
    selected: KitPalette,
    onSelect: (KitPalette) -> Unit,
    modifier: Modifier = Modifier,
    chrome: KitChrome = KitTheme.brand.chrome,
    previewActionLabel: String = "Continue",
    previewChipLabel: String = "Selected",
) {
    val activeColors = KitTheme.colors
    Column(
        modifier = modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
    ) {
        KitPalette.entries.forEach { palette ->
            val isSelected = palette == selected
            val paletteColors = KitColors.from(palette, dark = activeColors.isDark, chrome = chrome)
            Surface(
                modifier = Modifier
                    .fillMaxWidth()
                    .semantics { this.selected = isSelected }
                    .clickable { onSelect(palette) },
                shape = KitTheme.shapes.card,
                color = if (isSelected) activeColors.primarySubtle else activeColors.surface,
                border = BorderStroke(
                    width = if (isSelected) 1.5.dp else 1.dp,
                    color = if (isSelected) activeColors.primary else activeColors.border,
                ),
            ) {
                Column(
                    modifier = Modifier.padding(KitTheme.spacing.md),
                    verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            text = palette.displayName,
                            style = KitTheme.type.sectionTitle,
                            color = activeColors.textPrimary,
                        )
                        if (isSelected) {
                            Icon(
                                imageVector = Icons.Filled.CheckCircle,
                                contentDescription = null,
                                tint = activeColors.primary,
                                modifier = Modifier.size(20.dp),
                            )
                        }
                    }

                    Row(horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.xs)) {
                        listOf(
                            paletteColors.primary,
                            paletteColors.secondary,
                            paletteColors.accent,
                            paletteColors.background,
                        ).forEach { swatch ->
                            Surface(
                                modifier = Modifier.size(22.dp),
                                shape = KitTheme.shapes.small,
                                color = swatch,
                                border = BorderStroke(1.dp, activeColors.border),
                                content = {},
                            )
                        }
                    }

                    Surface(
                        shape = KitTheme.shapes.control,
                        color = paletteColors.background,
                        border = BorderStroke(1.dp, paletteColors.border),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column {
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(20.dp)
                                    .background(paletteColors.navigation)
                                    .padding(horizontal = 8.dp),
                                contentAlignment = Alignment.CenterStart,
                            ) {
                                Box(
                                    modifier = Modifier
                                        .size(width = 48.dp, height = 6.dp)
                                        .clip(KitTheme.shapes.pill)
                                        .background(paletteColors.navigationActive),
                                )
                            }
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(8.dp),
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Surface(
                                    shape = KitTheme.shapes.small,
                                    color = paletteColors.primary,
                                ) {
                                    Text(
                                        text = previewActionLabel,
                                        style = KitTheme.type.caption,
                                        color = paletteColors.onPrimary,
                                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                                    )
                                }
                                Surface(
                                    shape = KitTheme.shapes.pill,
                                    color = paletteColors.primarySubtle,
                                    border = BorderStroke(1.dp, paletteColors.primary),
                                ) {
                                    Text(
                                        text = previewChipLabel,
                                        style = KitTheme.type.caption,
                                        color = paletteColors.primary,
                                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp),
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}
