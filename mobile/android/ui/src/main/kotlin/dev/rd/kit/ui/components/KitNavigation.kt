package dev.rd.kit.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import dev.rd.kit.ui.theme.KitTheme

@Composable
fun KitStepperHeader(
    stageLabel: String,
    currentStep: Int,
    totalSteps: Int,
    modifier: Modifier = Modifier,
    upNext: String? = null,
    stepCountLabel: String = "$currentStep of $totalSteps",
) {
    val colors = KitTheme.colors
    val progress = if (totalSteps > 0) (currentStep.toFloat() / totalSteps.toFloat()).coerceIn(0f, 1f) else 0f

    Column(
        modifier = modifier
            .fillMaxWidth()
            .padding(horizontal = KitTheme.spacing.lg, vertical = KitTheme.spacing.sm),
        verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.xs),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = stageLabel,
                style = KitTheme.type.sectionTitle,
                color = colors.textPrimary,
                modifier = Modifier
                    .weight(1f)
                    .semantics { heading() },
            )
            Text(
                text = stepCountLabel,
                style = KitTheme.type.small.copy(fontFeatureSettings = "\"tnum\", \"cv11\""),
                color = colors.textSecondary,
            )
        }
        // totalSteps <= 0: path length unknown (branching journeys), so no progress bar.
        if (totalSteps > 0) {
            LinearProgressIndicator(
                progress = { progress },
                modifier = Modifier
                    .fillMaxWidth()
                    .height(6.dp)
                    .clip(KitTheme.shapes.pill),
                color = colors.primary,
                trackColor = colors.border,
            )
        }
        if (!upNext.isNullOrBlank()) {
            Text(
                text = upNext,
                style = KitTheme.type.caption,
                color = colors.textSecondary,
            )
        }
    }
}

@Composable
fun <T> KitSegmentedTabs(
    tabs: List<T>,
    selected: T,
    onSelect: (T) -> Unit,
    tabLabel: (T) -> String,
    modifier: Modifier = Modifier,
    scrollable: Boolean = false,
    tabTestTag: ((T) -> String)? = null,
) {
    val colors = KitTheme.colors
    Surface(
        modifier = modifier.fillMaxWidth(),
        shape = KitTheme.shapes.control,
        color = colors.surfaceSubtle,
        border = BorderStroke(1.dp, colors.border),
    ) {
        val rowModifier = if (scrollable) {
            Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState())
                .padding(4.dp)
        } else {
            Modifier
                .fillMaxWidth()
                .padding(4.dp)
        }
        Row(
            modifier = rowModifier,
            horizontalArrangement = Arrangement.spacedBy(4.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            tabs.forEach { tab ->
                val isSelected = tab == selected
                Surface(
                    modifier = Modifier
                        .then(if (!scrollable) Modifier.weight(1f) else Modifier)
                        .then(tabTestTag?.invoke(tab)?.let { Modifier.testTag(it) } ?: Modifier)
                        .defaultMinSize(minHeight = 40.dp)
                        .semantics { this.selected = isSelected }
                        .clickable { onSelect(tab) },
                    shape = KitTheme.shapes.small,
                    color = if (isSelected) colors.primarySubtle else colors.surfaceSubtle,
                    border = if (isSelected) BorderStroke(1.5.dp, colors.primary) else null,
                ) {
                    Box(
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            text = tabLabel(tab),
                            style = KitTheme.type.small.copy(
                                fontWeight = if (isSelected) androidx.compose.ui.text.font.FontWeight.SemiBold else androidx.compose.ui.text.font.FontWeight.Normal,
                            ),
                            color = if (isSelected) colors.primary else colors.textSecondary,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }
            }
        }
    }
}

@Composable
fun KitTopAppBar(
    title: String,
    modifier: Modifier = Modifier,
    onBack: (() -> Unit)? = null,
    backContentDescription: String = LocalKitStrings.current.back,
    darkBand: Boolean = false,
    actions: @Composable RowScope.() -> Unit = {},
) {
    val colors = KitTheme.colors
    val containerColor = if (darkBand) colors.navigation else colors.surface
    val titleColor = if (darkBand) colors.navigationActiveText else colors.textPrimary
    val iconColor = if (darkBand) colors.navigationText else colors.textSecondary

    Surface(
        color = containerColor,
        modifier = modifier.fillMaxWidth(),
    ) {
        Column {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .statusBarsPadding()
                    .defaultMinSize(minHeight = 56.dp)
                    .padding(horizontal = KitTheme.spacing.sm, vertical = KitTheme.spacing.xs),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.xs),
            ) {
                if (onBack != null) {
                    androidx.compose.material3.IconButton(
                        onClick = onBack,
                        modifier = Modifier
                            .defaultMinSize(minWidth = 48.dp, minHeight = 48.dp)
                            .testTag("kit-top-bar-back"),
                    ) {
                        androidx.compose.material3.Icon(
                            imageVector = Icons.AutoMirrored.Filled.ArrowBack,
                            contentDescription = backContentDescription,
                            tint = iconColor,
                        )
                    }
                } else {
                    Box(modifier = Modifier.padding(start = KitTheme.spacing.sm))
                }
                Text(
                    text = title,
                    style = KitTheme.type.sectionTitle,
                    color = titleColor,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier
                        .weight(1f)
                        .semantics { heading() },
                )
                actions()
            }
            if (!darkBand) {
                KitDivider()
            }
        }
    }
}

@Composable
fun KitBandHeader(
    title: String,
    modifier: Modifier = Modifier,
    subtitle: String? = null,
    onBack: (() -> Unit)? = null,
    backContentDescription: String = LocalKitStrings.current.back,
    actions: @Composable RowScope.() -> Unit = {},
    content: (@Composable ColumnScope.() -> Unit)? = null,
) {
    val colors = KitTheme.colors
    Surface(
        color = colors.navigation,
        modifier = modifier.fillMaxWidth(),
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .statusBarsPadding()
                .padding(horizontal = KitTheme.spacing.lg, vertical = KitTheme.spacing.md),
            verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
            ) {
                if (onBack != null) {
                    androidx.compose.material3.IconButton(
                        onClick = onBack,
                        modifier = Modifier
                            .defaultMinSize(minWidth = 48.dp, minHeight = 48.dp)
                            .testTag("kit-band-header-back"),
                    ) {
                        androidx.compose.material3.Icon(
                            imageVector = Icons.AutoMirrored.Filled.ArrowBack,
                            contentDescription = backContentDescription,
                            tint = colors.navigationText,
                        )
                    }
                }
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = title,
                        style = KitTheme.type.sectionTitle,
                        color = colors.navigationActiveText,
                        modifier = Modifier.semantics { heading() },
                    )
                    if (!subtitle.isNullOrBlank()) {
                        Text(
                            text = subtitle,
                            style = KitTheme.type.small,
                            color = colors.navigationText,
                        )
                    }
                }
                actions()
            }
            if (content != null) {
                content()
            }
        }
    }
}

@Composable
fun KitStickyBottomBar(
    modifier: Modifier = Modifier,
    content: @Composable RowScope.() -> Unit,
) {
    val colors = KitTheme.colors
    Surface(
        color = colors.surface,
        border = BorderStroke(1.dp, colors.border),
        modifier = modifier
            .fillMaxWidth()
            .imePadding()
            .navigationBarsPadding(),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = KitTheme.spacing.lg, vertical = KitTheme.spacing.md),
            horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
            verticalAlignment = Alignment.CenterVertically,
            content = content,
        )
    }
}

@Preview(showBackground = true)
@Composable
private fun KitNavigationPreview() {
    KitTheme {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            KitBandHeader(title = "Field visit", subtitle = "Shop capture & details")
            KitStepperHeader(
                stageLabel = "Business and shop",
                currentStep = 2,
                totalSteps = 4,
                upNext = "Up next: Schedule visit",
            )
            Box(modifier = Modifier.padding(horizontal = 16.dp)) {
                KitSegmentedTabs(
                    tabs = listOf("All", "Pending", "Done"),
                    selected = "All",
                    onSelect = {},
                    tabLabel = { it },
                )
            }
            KitStickyBottomBar {
                KitButton(
                    label = "Continue",
                    onClick = {},
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        }
    }
}
