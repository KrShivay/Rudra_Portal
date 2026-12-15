package dev.rd.kit.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Person
import androidx.compose.material3.Icon
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import dev.rd.kit.ui.theme.KitTheme
import dev.rd.kit.ui.tokens.KitTokens

enum class KitCardVariant {
    Plain,
    Outlined,
}

@Composable
fun KitCard(
    modifier: Modifier = Modifier,
    variant: KitCardVariant = KitCardVariant.Outlined,
    onClick: (() -> Unit)? = null,
    content: @Composable ColumnScope.() -> Unit,
) {
    val colors = KitTheme.colors
    val cardModifier = modifier
        .fillMaxWidth()
        .then(if (onClick != null) Modifier.clickable(onClick = onClick) else Modifier)
    Surface(
        modifier = cardModifier,
        shape = KitTheme.shapes.card,
        color = colors.surface,
        border = if (variant == KitCardVariant.Outlined) BorderStroke(1.dp, colors.border) else null,
        tonalElevation = 0.dp,
        shadowElevation = if (variant == KitCardVariant.Plain && !colors.isDark) KitTokens.Elevation.fxXsLight else 0.dp,
    ) {
        Column(
            modifier = Modifier.padding(KitTheme.spacing.lg),
            verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
            content = content,
        )
    }
}

@Composable
fun KitSelectableTile(
    title: String,
    selected: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    subtitle: String? = null,
    icon: ImageVector? = null,
    enabled: Boolean = true,
) {
    val colors = KitTheme.colors
    val bgColor = when {
        !enabled -> colors.disabledBg
        selected -> colors.primarySubtle
        else -> colors.surface
    }
    val borderColor = when {
        !enabled -> colors.border
        selected -> colors.primary
        else -> colors.border
    }
    Surface(
        modifier = modifier
            .fillMaxWidth()
            .defaultMinSize(minHeight = 72.dp)
            .semantics { this.selected = selected }
            .clickable(enabled = enabled, onClick = onClick),
        shape = KitTheme.shapes.tile,
        color = bgColor,
        border = BorderStroke(if (selected) 1.5.dp else 1.dp, borderColor),
    ) {
        Row(
            modifier = Modifier.padding(KitTheme.spacing.md),
            horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (icon != null) {
                Surface(
                    modifier = Modifier.size(40.dp),
                    shape = KitTheme.shapes.control,
                    color = if (selected) colors.primary else colors.surfaceSubtle,
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        Icon(
                            imageVector = icon,
                            contentDescription = null,
                            tint = if (selected) colors.onPrimary else colors.textSecondary,
                            modifier = Modifier.size(20.dp),
                        )
                    }
                }
            }
            Column(
                modifier = Modifier.weight(1f),
                verticalArrangement = Arrangement.spacedBy(2.dp),
            ) {
                Text(
                    text = title,
                    style = KitTheme.type.bodyMedium,
                    color = if (enabled) colors.textPrimary else colors.disabledText,
                )
                if (!subtitle.isNullOrBlank()) {
                    Text(
                        text = subtitle,
                        style = KitTheme.type.small,
                        color = if (enabled) colors.textSecondary else colors.disabledText,
                    )
                }
            }
            if (selected) {
                Icon(
                    imageVector = Icons.Filled.CheckCircle,
                    contentDescription = null,
                    tint = colors.primary,
                    modifier = Modifier.size(20.dp),
                )
            }
        }
    }
}

enum class KitKpiTone {
    Surface,
    Band,
}

@Composable
fun KitKpiCard(
    label: String,
    value: String,
    modifier: Modifier = Modifier,
    delta: String? = null,
    deltaPositive: Boolean? = null,
    tone: KitKpiTone = KitKpiTone.Surface,
) {
    val colors = KitTheme.colors
    val isBand = tone == KitKpiTone.Band
    val containerColor = if (isBand) colors.navigation else colors.surface
    val borderColor = if (isBand) colors.navigationActive else colors.border
    val labelColor = if (isBand) colors.navigationText else colors.textSecondary
    val valueColor = if (isBand) colors.navigationActiveText else colors.textPrimary
    val deltaColor = when {
        deltaPositive == true -> colors.success
        deltaPositive == false -> colors.error
        isBand -> colors.navigationText
        else -> colors.textSecondary
    }

    Surface(
        modifier = modifier.fillMaxWidth(),
        shape = KitTheme.shapes.card,
        color = containerColor,
        border = BorderStroke(1.dp, borderColor),
    ) {
        Column(
            modifier = Modifier.padding(horizontal = KitTheme.spacing.lg, vertical = KitTheme.spacing.md),
            verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.xs),
        ) {
            Text(
                text = label,
                style = KitTheme.type.small,
                color = labelColor,
            )
            Text(
                text = value,
                style = KitTheme.type.numeric,
                color = valueColor,
            )
            if (!delta.isNullOrBlank()) {
                Text(
                    text = delta,
                    style = KitTheme.type.caption,
                    color = deltaColor,
                )
            }
        }
    }
}

@Preview(showBackground = true)
@Composable
private fun KitCardsPreview() {
    KitTheme {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            KitCard {
                Text("Outlined card", style = KitTheme.type.sectionTitle)
                Text("Calm fintech container", style = KitTheme.type.body, color = KitTheme.colors.textSecondary)
            }
            KitSelectableTile(
                title = "Prospect",
                subtitle = "New merchant visit",
                icon = Icons.Filled.Person,
                selected = true,
                onClick = {},
            )
            KitSelectableTile(
                title = "Existing agent",
                subtitle = "Follow-up or collection",
                icon = Icons.Filled.Person,
                selected = false,
                onClick = {},
            )
            KitKpiCard(
                label = "Today's visits",
                value = "14",
                delta = "+3 vs yesterday",
                deltaPositive = true,
            )
            KitKpiCard(
                label = "Monthly volume",
                value = "₹1,42,500",
                delta = "On track",
                tone = KitKpiTone.Band,
            )
        }
    }
}
