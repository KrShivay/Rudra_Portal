package dev.rd.kit.ui.components

import android.provider.Settings
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.detectTransformGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Info
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.Icon
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.painter.Painter
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.platform.LocalInspectionMode
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import dev.rd.kit.ui.theme.KitTheme

@Composable
fun KitEmptyState(
    title: String,
    modifier: Modifier = Modifier,
    description: String? = null,
    icon: ImageVector = Icons.Filled.Info,
    actionLabel: String? = null,
    onAction: (() -> Unit)? = null,
    action: (@Composable () -> Unit)? = null,
) {
    val colors = KitTheme.colors
    Column(
        modifier = modifier
            .fillMaxWidth()
            .padding(KitTheme.spacing.xl),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
    ) {
        Surface(
            modifier = Modifier.size(48.dp),
            shape = KitTheme.shapes.pill,
            color = colors.surfaceSubtle,
        ) {
            Box(contentAlignment = Alignment.Center) {
                Icon(
                    imageVector = icon,
                    contentDescription = null,
                    tint = colors.textSecondary,
                    modifier = Modifier.size(24.dp),
                )
            }
        }
        Text(
            text = title,
            style = KitTheme.type.sectionTitle,
            color = colors.textPrimary,
            textAlign = TextAlign.Center,
        )
        if (!description.isNullOrBlank()) {
            Text(
                text = description,
                style = KitTheme.type.small,
                color = colors.textSecondary,
                modifier = Modifier.fillMaxWidth(),
                textAlign = TextAlign.Start,
            )
        }
        if (action != null) {
            action()
        } else if (!actionLabel.isNullOrBlank() && onAction != null) {
            KitButton(
                label = actionLabel,
                onClick = onAction,
                variant = KitButtonVariant.Outline,
                size = KitButtonSize.Sm,
                modifier = Modifier
                    .padding(top = KitTheme.spacing.xs)
                    .testTag("kit-empty-action"),
            )
        }
    }
}

@Composable
fun KitErrorState(
    title: String,
    message: String,
    retryLabel: String? = null,
    onRetry: (() -> Unit)? = null,
    modifier: Modifier = Modifier,
    action: (@Composable () -> Unit)? = null,
) {
    val colors = KitTheme.colors
    Surface(
        modifier = modifier.fillMaxWidth(),
        shape = KitTheme.shapes.card,
        color = colors.surface,
        border = BorderStroke(1.dp, colors.border),
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(KitTheme.spacing.xl),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
        ) {
            Surface(
                modifier = Modifier.size(48.dp),
                shape = KitTheme.shapes.pill,
                color = colors.errorBg,
            ) {
                Box(contentAlignment = Alignment.Center) {
                    Icon(
                        imageVector = Icons.Filled.Warning,
                        contentDescription = null,
                        tint = colors.error,
                        modifier = Modifier.size(24.dp),
                    )
                }
            }
            Text(
                text = title,
                style = KitTheme.type.sectionTitle,
                color = colors.textPrimary,
                textAlign = TextAlign.Center,
            )
            if (message.isNotBlank()) {
                Text(
                    text = message,
                    style = KitTheme.type.small,
                    color = colors.textSecondary,
                    modifier = Modifier.fillMaxWidth(),
                    textAlign = TextAlign.Start,
                )
            }
            if (action != null) {
                action()
            } else if (!retryLabel.isNullOrBlank() && onRetry != null) {
                KitButton(
                    label = retryLabel,
                    onClick = onRetry,
                    variant = KitButtonVariant.Primary,
                    size = KitButtonSize.Sm,
                    modifier = Modifier
                        .padding(top = KitTheme.spacing.xs)
                        .testTag("kit-error-retry"),
                )
            }
        }
    }
}

@Composable
fun rememberReducedMotion(): Boolean {
    val context = LocalContext.current
    val inPreview = LocalInspectionMode.current
    return remember(context, inPreview) {
        if (inPreview) {
            true
        } else {
            val scale = runCatching {
                Settings.Global.getFloat(
                    context.contentResolver,
                    Settings.Global.ANIMATOR_DURATION_SCALE,
                    1f,
                )
            }.getOrDefault(1f)
            scale == 0f
        }
    }
}

@Composable
fun KitSkeletonBox(
    modifier: Modifier = Modifier,
    height: Dp = 16.dp,
    reducedMotion: Boolean = rememberReducedMotion(),
) {
    val colors = KitTheme.colors
    val baseColor = colors.surfaceSubtle
    val highlightColor = colors.border

    val brush = if (reducedMotion) {
        Brush.linearGradient(listOf(baseColor, baseColor))
    } else {
        val transition = rememberInfiniteTransition(label = "kit-skeleton")
        val shift by transition.animateFloat(
            initialValue = 0f,
            targetValue = 600f,
            animationSpec = infiniteRepeatable(
                animation = tween(durationMillis = 1200, easing = LinearEasing),
                repeatMode = RepeatMode.Restart,
            ),
            label = "kit-skeleton-shift",
        )
        Brush.linearGradient(
            colors = listOf(baseColor, highlightColor, baseColor),
            start = Offset(shift - 200f, 0f),
            end = Offset(shift, 0f),
        )
    }

    Box(
        modifier = modifier
            .height(height)
            .clip(KitTheme.shapes.small)
            .background(brush)
            .testTag(if (reducedMotion) "kit-skeleton-static" else "kit-skeleton-animated"),
    )
}

@Composable
fun KitSkeletonLine(
    modifier: Modifier = Modifier,
    height: Dp = 14.dp,
    reducedMotion: Boolean = rememberReducedMotion(),
) {
    KitSkeletonBox(
        modifier = modifier.fillMaxWidth(),
        height = height,
        reducedMotion = reducedMotion,
    )
}

@Composable
fun KitSkeletonCard(
    modifier: Modifier = Modifier,
    reducedMotion: Boolean = rememberReducedMotion(),
) {
    KitCard(modifier = modifier) {
        KitSkeletonBox(
            modifier = Modifier.fillMaxWidth(0.45f),
            height = 16.dp,
            reducedMotion = reducedMotion,
        )
        KitSkeletonLine(height = 12.dp, reducedMotion = reducedMotion)
        KitSkeletonBox(
            modifier = Modifier.fillMaxWidth(0.7f),
            height = 12.dp,
            reducedMotion = reducedMotion,
        )
    }
}

@Composable
fun KitImagePreview(
    painter: Painter,
    contentDescription: String?,
    modifier: Modifier = Modifier,
    minScale: Float = 1f,
    maxScale: Float = 4f,
) {
    var scale by remember { mutableFloatStateOf(1f) }
    var offset by remember { mutableStateOf(Offset.Zero) }
    val colors = KitTheme.colors

    Box(
        modifier = modifier
            .clip(KitTheme.shapes.card)
            .background(colors.surfaceSubtle)
            .pointerInput(Unit) {
                detectTapGestures(
                    onDoubleTap = {
                        scale = 1f
                        offset = Offset.Zero
                    },
                )
            }
            .pointerInput(minScale, maxScale) {
                detectTransformGestures { _, pan, zoom, _ ->
                    val nextScale = (scale * zoom).coerceIn(minScale, maxScale)
                    scale = nextScale
                    offset = if (nextScale > 1f) offset + pan else Offset.Zero
                }
            },
        contentAlignment = Alignment.Center,
    ) {
        Image(
            painter = painter,
            contentDescription = contentDescription,
            contentScale = ContentScale.Fit,
            modifier = Modifier
                .fillMaxSize()
                .graphicsLayer(
                    scaleX = scale,
                    scaleY = scale,
                    translationX = offset.x,
                    translationY = offset.y,
                ),
        )
    }
}

@Preview(showBackground = true)
@Composable
private fun KitStatesPreview() {
    KitTheme {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            KitEmptyState(
                title = "No visits yet",
                description = "Tap below to start a new shop visit.",
                actionLabel = "Start visit",
                onAction = {},
            )
            KitErrorState(
                title = "Couldn't load options",
                message = "Check your internet connection and retry.",
                retryLabel = "Retry",
                onRetry = {},
            )
            KitSkeletonCard(reducedMotion = true)
        }
    }
}
