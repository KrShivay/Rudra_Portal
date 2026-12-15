package dev.rd.kit.ui.brand

import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.core.splashscreen.SplashScreen
import dev.rd.kit.ui.R
import dev.rd.kit.ui.components.KitButton
import dev.rd.kit.ui.components.KitButtonVariant
import dev.rd.kit.ui.theme.KitTheme
import kotlinx.coroutines.flow.StateFlow

/**
 * Brand mark rendered from `rd_kit_mark.xml`.
 * When [showTile] is true, draws the mark inside a [KitTheme.colors.primary] tile
 * with a [KitTheme.colors.onPrimary] stroke.
 */
@Composable
fun KitBrandMark(
    modifier: Modifier = Modifier,
    size: Dp = 56.dp,
    showTile: Boolean = true,
    contentDescription: String? = null,
) {
    val colors = KitTheme.colors
    if (showTile) {
        Surface(
            modifier = modifier.size(size),
            shape = KitTheme.shapes.tile,
            color = colors.primary,
        ) {
            Box(contentAlignment = Alignment.Center) {
                androidx.compose.foundation.Image(
                    painter = painterResource(R.drawable.rd_kit_mark),
                    contentDescription = contentDescription,
                    colorFilter = ColorFilter.tint(colors.onPrimary),
                    modifier = Modifier.fillMaxSize(0.82f),
                )
            }
        }
    } else {
        androidx.compose.foundation.Image(
            painter = painterResource(R.drawable.rd_kit_mark),
            contentDescription = contentDescription,
            colorFilter = ColorFilter.tint(colors.onPrimary),
            modifier = modifier.size(size),
        )
    }
}

/**
 * Compose continuation of the system splash screen on the dark navigation band.
 */
@Composable
fun KitSplash(
    descriptor: String,
    modifier: Modifier = Modifier,
) {
    val colors = KitTheme.colors
    Box(
        modifier = modifier
            .fillMaxSize()
            .background(colors.navigation)
            .padding(KitTheme.spacing.xl),
        contentAlignment = Alignment.Center,
    ) {
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.lg),
        ) {
            KitBrandMark(size = 72.dp, showTile = true)
            Text(
                text = descriptor,
                style = KitTheme.type.sectionTitle,
                color = colors.navigationActiveText,
                textAlign = TextAlign.Center,
            )
        }
    }
}

/**
 * Keeps an [androidx.core.splashscreen.SplashScreen] visible only while [isReady] is false,
 * releasing automatically after [maxHoldMillis] (default 400 ms extra) so startup never stalls.
 */
object KitSplashHold {
    fun attach(
        splashScreen: SplashScreen,
        isReady: StateFlow<Boolean>,
        maxHoldMillis: Long = 400L,
    ) {
        val startAt = SystemClock.uptimeMillis()
        var timedOut = false
        val handler = Handler(Looper.getMainLooper())
        handler.postDelayed({ timedOut = true }, maxHoldMillis.coerceAtLeast(0L))
        splashScreen.setKeepOnScreenCondition {
            !isReady.value && !timedOut && (SystemClock.uptimeMillis() - startAt) < maxHoldMillis
        }
    }
}

/**
 * Centered loading state with the brand mark, progress spinner, and neutral label
 * (for example "Preparing onboarding…").
 */
@Composable
fun KitLoadingScreen(
    label: String,
    modifier: Modifier = Modifier,
) {
    val colors = KitTheme.colors
    Box(
        modifier = modifier
            .fillMaxSize()
            .background(colors.background)
            .padding(KitTheme.spacing.xl),
        contentAlignment = Alignment.Center,
    ) {
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.lg),
        ) {
            KitBrandMark(size = 64.dp, showTile = true)
            CircularProgressIndicator(
                modifier = Modifier.size(28.dp),
                color = colors.primary,
                trackColor = colors.border,
                strokeWidth = 3.dp,
            )
            Text(
                text = label,
                style = KitTheme.type.bodyMedium,
                color = colors.textSecondary,
                textAlign = TextAlign.Center,
            )
        }
    }
}

/**
 * Welcome / entry screen pattern (batch 2):
 * dark navigation band header with mark + optional language toggle, purpose,
 * "What we'll ask for" group labels (never item-by-item lists), time estimate, and one primary CTA.
 */
@Composable
fun KitEntryScreen(
    title: String,
    purpose: String,
    groupsHeading: String,
    groups: List<String>,
    primaryLabel: String,
    onPrimary: () -> Unit,
    modifier: Modifier = Modifier,
    descriptor: String? = null,
    estimate: String? = null,
    languageToggle: (@Composable () -> Unit)? = null,
    primaryBusyLabel: String? = null,
    busy: Boolean = false,
) {
    val colors = KitTheme.colors
    val spacing = KitTheme.spacing
    Column(
        modifier = modifier
            .fillMaxSize()
            .background(colors.background),
    ) {
        // Dark navigation band header
        Surface(
            color = colors.navigation,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = spacing.lg, vertical = spacing.lg),
                verticalArrangement = Arrangement.spacedBy(spacing.md),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(spacing.sm),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        KitBrandMark(size = 40.dp, showTile = true)
                        if (!descriptor.isNullOrBlank()) {
                            Text(
                                text = descriptor,
                                style = KitTheme.type.small,
                                color = colors.navigationText,
                            )
                        }
                    }
                    if (languageToggle != null) {
                        languageToggle()
                    }
                }
                Text(
                    text = title,
                    style = KitTheme.type.pageTitle,
                    color = colors.navigationActiveText,
                    modifier = Modifier.semantics { heading() },
                )
                Text(
                    text = purpose,
                    style = KitTheme.type.body,
                    color = colors.navigationText,
                )
            }
        }

        Column(
            modifier = Modifier
                .weight(1f)
                .verticalScroll(rememberScrollState())
                .padding(spacing.lg),
            verticalArrangement = Arrangement.spacedBy(spacing.lg),
        ) {
            Surface(
                color = colors.surface,
                shape = KitTheme.shapes.card,
                border = BorderStroke(1.dp, colors.border),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(
                    modifier = Modifier.padding(spacing.lg),
                    verticalArrangement = Arrangement.spacedBy(spacing.md),
                ) {
                    Text(
                        text = groupsHeading,
                        style = KitTheme.type.sectionTitle,
                        color = colors.textPrimary,
                        modifier = Modifier.semantics { heading() },
                    )
                    groups.forEach { group ->
                        Row(
                            horizontalArrangement = Arrangement.spacedBy(spacing.sm),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Icon(
                                imageVector = Icons.Filled.CheckCircle,
                                contentDescription = null,
                                tint = colors.primary,
                                modifier = Modifier.size(18.dp),
                            )
                            Text(
                                text = group,
                                style = KitTheme.type.bodyMedium,
                                color = colors.textPrimary,
                            )
                        }
                    }
                    if (!estimate.isNullOrBlank()) {
                        Spacer(modifier = Modifier.height(spacing.xs))
                        Surface(
                            color = colors.primarySubtle,
                            shape = KitTheme.shapes.control,
                        ) {
                            Text(
                                text = estimate,
                                style = KitTheme.type.small,
                                color = colors.textPrimary,
                                modifier = Modifier.padding(
                                    horizontal = spacing.md,
                                    vertical = spacing.sm,
                                ),
                            )
                        }
                    }
                }
            }
        }

        Surface(
            color = colors.surface,
            border = BorderStroke(1.dp, colors.border),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = spacing.lg, vertical = spacing.md),
            ) {
                KitButton(
                    label = primaryLabel,
                    onClick = onPrimary,
                    variant = KitButtonVariant.Primary,
                    loading = busy,
                    busyLabel = primaryBusyLabel ?: primaryLabel,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        }
    }
}

@Preview(showBackground = true)
@Composable
private fun KitSplashPreview() {
    KitTheme {
        KitSplash(descriptor = "Field visit")
    }
}

@Preview(showBackground = true)
@Composable
private fun KitLoadingPreview() {
    KitTheme {
        KitLoadingScreen(label = "Preparing field visit…")
    }
}

@Preview(showBackground = true)
@Composable
private fun KitEntryScreenPreview() {
    KitTheme {
        KitEntryScreen(
            descriptor = "Agent onboarding",
            title = "Become a payment agent",
            purpose = "Verify your details and apply to offer payment services at your shop.",
            groupsHeading = "What we'll ask for",
            groups = listOf(
                "Personal details",
                "Business and shop",
                "Bank account",
                "Documents and photos",
            ),
            estimate = "About 10–15 minutes to apply",
            primaryLabel = "Start application",
            primaryBusyLabel = "Starting…",
            onPrimary = {},
        )
    }
}
