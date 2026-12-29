package dev.rd.kit.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Info
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import dev.rd.kit.ui.theme.KitTheme

enum class KitStatus {
    Success,
    Pending,
    Failed,
    Reversed,
    Info,
    Neutral,
}

@Composable
fun KitStatusPill(
    status: KitStatus,
    label: String,
    modifier: Modifier = Modifier,
) {
    val colors = KitTheme.colors
    val fg: Color
    val bg: Color
    val border: Color
    val icon: ImageVector

    when (status) {
        KitStatus.Success -> {
            fg = colors.success
            bg = colors.successBg
            border = colors.success.copy(alpha = 0.3f)
            icon = Icons.Filled.CheckCircle
        }
        KitStatus.Pending -> {
            fg = colors.warning
            bg = colors.warningBg
            border = colors.warning.copy(alpha = 0.35f)
            icon = Icons.Filled.Warning
        }
        KitStatus.Failed -> {
            fg = colors.error
            bg = colors.errorBg
            border = colors.error.copy(alpha = 0.35f)
            icon = Icons.Filled.Warning
        }
        KitStatus.Reversed -> {
            fg = colors.reversed
            bg = colors.reversedBg
            border = colors.reversed.copy(alpha = 0.35f)
            icon = Icons.Filled.Refresh
        }
        KitStatus.Info -> {
            fg = colors.info
            bg = colors.infoBg
            border = colors.info.copy(alpha = 0.35f)
            icon = Icons.Filled.Info
        }
        KitStatus.Neutral -> {
            fg = colors.textSecondary
            bg = colors.surfaceSubtle
            border = colors.border
            icon = Icons.Filled.Info
        }
    }

    Surface(
        modifier = modifier,
        shape = KitTheme.shapes.pill,
        color = bg,
        border = BorderStroke(1.dp, border),
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 9.dp, vertical = 4.dp),
            horizontalArrangement = Arrangement.spacedBy(5.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Icon(
                imageVector = icon,
                contentDescription = null,
                tint = fg,
                modifier = Modifier.size(13.dp),
            )
            Text(
                text = label,
                style = KitTheme.type.caption,
                color = fg,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

@Composable
fun KitAvatar(
    initials: String,
    modifier: Modifier = Modifier,
    size: Dp = 40.dp,
    contentDescription: String? = null,
) {
    val colors = KitTheme.colors
    Surface(
        modifier = modifier.size(size),
        shape = KitTheme.shapes.pill,
        color = colors.primarySubtle,
        border = BorderStroke(1.dp, colors.primary.copy(alpha = 0.25f)),
    ) {
        Box(contentAlignment = Alignment.Center) {
            Text(
                text = initials.take(2).uppercase(),
                style = KitTheme.type.bodyMedium,
                color = colors.primary,
            )
        }
    }
}

@Composable
fun KitListItem(
    title: String,
    modifier: Modifier = Modifier,
    subtitle: String? = null,
    leading: (@Composable () -> Unit)? = null,
    trailing: (@Composable () -> Unit)? = null,
    onClick: (() -> Unit)? = null,
) {
    val colors = KitTheme.colors
    Row(
        modifier = modifier
            .fillMaxWidth()
            .defaultMinSize(minHeight = 56.dp)
            .then(if (onClick != null) Modifier.clickable(onClick = onClick) else Modifier)
            .padding(horizontal = KitTheme.spacing.lg, vertical = KitTheme.spacing.md),
        horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (leading != null) {
            leading()
        }
        Column(
            modifier = Modifier.weight(1f),
            verticalArrangement = Arrangement.spacedBy(2.dp),
        ) {
            Text(
                text = title,
                style = KitTheme.type.bodyMedium,
                color = colors.textPrimary,
            )
            if (!subtitle.isNullOrBlank()) {
                Text(
                    text = subtitle,
                    style = KitTheme.type.small,
                    color = colors.textSecondary,
                )
            }
        }
        if (trailing != null) {
            trailing()
        }
    }
}

data class KitKeyValueRow(
    val label: String,
    val value: String,
    val isMono: Boolean = false,
    val isAmount: Boolean = false,
    val isTotal: Boolean = false,
    val fullWidthValue: Boolean = false,
)

@Composable
fun KitKeyValueList(
    rows: List<KitKeyValueRow>,
    modifier: Modifier = Modifier,
) {
    val colors = KitTheme.colors
    val fontScale = LocalDensity.current.fontScale
    BoxWithConstraints(modifier = modifier.fillMaxWidth()) {
        val narrowOrScaled = fontScale >= 1.5f || maxWidth < 280.dp
        Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm)) {
            rows.forEach { row ->
                val stackVertically = narrowOrScaled || row.fullWidthValue
                val valueStyle = KitTheme.type.body.copy(
                    fontFamily = if (row.isMono) androidx.compose.ui.text.font.FontFamily.Monospace else KitTheme.type.body.fontFamily,
                    fontFeatureSettings = if (row.isAmount) "tnum" else null,
                    fontWeight = if (row.isTotal) FontWeight.Bold else FontWeight.Normal,
                )
                val labelStyle = KitTheme.type.body.copy(
                    fontWeight = if (row.isTotal) FontWeight.Bold else FontWeight.SemiBold,
                )
                val labelColor = if (row.isTotal) colors.textPrimary else colors.textSecondary
                if (row.isTotal) {
                    KitDivider()
                }
                if (stackVertically) {
                    Column(
                        modifier = Modifier.fillMaxWidth(),
                        verticalArrangement = Arrangement.spacedBy(2.dp),
                    ) {
                        Text(
                            text = row.label,
                            style = labelStyle,
                            color = labelColor,
                        )
                        Text(
                            text = row.value,
                            style = valueStyle,
                            color = colors.textPrimary,
                        )
                    }
                } else {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.Top,
                    ) {
                        Text(
                            text = row.label,
                            style = labelStyle,
                            color = labelColor,
                            modifier = Modifier.weight(0.45f),
                        )
                        Text(
                            text = row.value,
                            style = valueStyle.copy(
                                textAlign = if (row.isAmount) androidx.compose.ui.text.style.TextAlign.End else androidx.compose.ui.text.style.TextAlign.Start,
                            ),
                            color = colors.textPrimary,
                            modifier = Modifier.weight(0.55f),
                        )
                    }
                }
            }
        }
    }
}

@Composable
fun KitDivider(modifier: Modifier = Modifier) {
    HorizontalDivider(
        modifier = modifier,
        thickness = 1.dp,
        color = KitTheme.colors.border,
    )
}

@Preview(showBackground = true)
@Composable
private fun KitDisplayPreview() {
    KitTheme {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                KitStatusPill(KitStatus.Success, "Success")
                KitStatusPill(KitStatus.Pending, "Pending")
                KitStatusPill(KitStatus.Failed, "Failed")
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                KitStatusPill(KitStatus.Reversed, "Reversed")
                KitStatusPill(KitStatus.Info, "Info")
                KitStatusPill(KitStatus.Neutral, "Neutral")
            }
            KitDivider()
            KitListItem(
                title = "Ravi Kumar",
                subtitle = "Shop visit • Gurugram",
                leading = { KitAvatar("RK") },
                trailing = { KitStatusPill(KitStatus.Success, "Verified") },
            )
            KitDivider()
            KitKeyValueList(
                rows = listOf(
                    KitKeyValueRow("Reference", "RD-2026-8912"),
                    KitKeyValueRow("Amount", "₹12,500.00"),
                ),
            )
        }
    }
}
