package dev.rd.kit.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Check
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilledIconButton
import androidx.compose.material3.FilledTonalIconButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.IconButtonDefaults
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedIconButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import dev.rd.kit.ui.theme.KitTheme

enum class KitButtonVariant {
    Primary,
    Secondary,
    Tonal,
    Outline,
    Text,
    Danger,
}

enum class KitButtonSize(val minHeight: Dp, val horizontalPadding: Dp, val iconSize: Dp) {
    Sm(minHeight = 40.dp, horizontalPadding = 12.dp, iconSize = 16.dp),
    Md(minHeight = 48.dp, horizontalPadding = 16.dp, iconSize = 18.dp),
    Lg(minHeight = 52.dp, horizontalPadding = 20.dp, iconSize = 20.dp),
}

/**
 * Branded action button.
 * When [loading] is true, replaces [label] with [busyLabel] (if provided),
 * preserves the button's footprint, disables re-taps, and announces the busy state.
 */
@Composable
fun KitButton(
    label: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    variant: KitButtonVariant = KitButtonVariant.Primary,
    size: KitButtonSize = KitButtonSize.Md,
    enabled: Boolean = true,
    loading: Boolean = false,
    busyLabel: String? = null,
    leadingIcon: ImageVector? = null,
    trailingIcon: ImageVector? = null,
) {
    val colors = KitTheme.colors
    val shape = KitTheme.shapes.control
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    val effectiveEnabled = enabled && !loading
    val activeText = if (loading) (busyLabel ?: label) else label

    val containerColor: Color
    val contentColor: Color
    val borderStroke: BorderStroke?

    when (variant) {
        KitButtonVariant.Primary -> {
            containerColor = if (pressed) colors.primaryPressed else colors.primary
            contentColor = colors.onPrimary
            borderStroke = null
        }
        KitButtonVariant.Secondary -> {
            containerColor = colors.secondary
            contentColor = colors.onSecondary
            borderStroke = null
        }
        KitButtonVariant.Tonal -> {
            containerColor = colors.primarySubtle
            contentColor = colors.primary
            borderStroke = null
        }
        KitButtonVariant.Outline -> {
            containerColor = colors.surface
            contentColor = colors.textPrimary
            borderStroke = BorderStroke(
                1.dp,
                if (effectiveEnabled) colors.borderStrong else colors.border,
            )
        }
        KitButtonVariant.Text -> {
            containerColor = Color.Transparent
            contentColor = colors.primary
            borderStroke = null
        }
        KitButtonVariant.Danger -> {
            containerColor = colors.error
            contentColor = colors.onPrimary
            borderStroke = null
        }
    }

    val buttonSemantics = Modifier.semantics {
        if (loading) {
            liveRegion = LiveRegionMode.Polite
            stateDescription = activeText
        }
    }

    val contentPadding = PaddingValues(horizontal = size.horizontalPadding, vertical = 10.dp)
    val buttonColors = ButtonDefaults.buttonColors(
        containerColor = containerColor,
        contentColor = contentColor,
        disabledContainerColor = if (loading) containerColor else colors.disabledBg,
        disabledContentColor = if (loading) contentColor else colors.disabledText,
    )

    val innerContent: @Composable () -> Unit = {
        // Reserve width for both idle and busy labels so footprint never jumps on tap.
        Box(contentAlignment = Alignment.Center) {
            Row(
                modifier = Modifier.alpha(0f),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.Center,
            ) {
                if (leadingIcon != null || loading) {
                    Spacer(modifier = Modifier.size(size.iconSize))
                    Spacer(modifier = Modifier.width(8.dp))
                }
                Text(
                    text = if ((busyLabel?.length ?: 0) >= label.length) (busyLabel ?: label) else label,
                    style = KitTheme.type.button,
                    maxLines = 1,
                )
                if (trailingIcon != null) {
                    Spacer(modifier = Modifier.width(8.dp))
                    Spacer(modifier = Modifier.size(size.iconSize))
                }
            }

            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.Center,
            ) {
                if (loading) {
                    CircularProgressIndicator(
                        modifier = Modifier.size(size.iconSize),
                        color = contentColor,
                        strokeWidth = 2.dp,
                    )
                    Spacer(modifier = Modifier.width(8.dp))
                } else if (leadingIcon != null) {
                    Icon(
                        imageVector = leadingIcon,
                        contentDescription = null,
                        modifier = Modifier.size(size.iconSize),
                    )
                    Spacer(modifier = Modifier.width(8.dp))
                }
                Text(
                    text = activeText,
                    style = KitTheme.type.button,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                if (!loading && trailingIcon != null) {
                    Spacer(modifier = Modifier.width(8.dp))
                    Icon(
                        imageVector = trailingIcon,
                        contentDescription = null,
                        modifier = Modifier.size(size.iconSize),
                    )
                }
            }
        }
    }

    val baseModifier = modifier
        .defaultMinSize(minHeight = maxOf(size.minHeight, 48.dp))
        .then(buttonSemantics)

    when (variant) {
        KitButtonVariant.Outline -> OutlinedButton(
            onClick = { if (!loading) onClick() },
            modifier = baseModifier,
            enabled = effectiveEnabled,
            shape = shape,
            colors = ButtonDefaults.outlinedButtonColors(
                containerColor = containerColor,
                contentColor = contentColor,
                disabledContainerColor = if (loading) containerColor else colors.disabledBg,
                disabledContentColor = if (loading) contentColor else colors.disabledText,
            ),
            border = borderStroke,
            contentPadding = contentPadding,
            interactionSource = interactionSource,
        ) { innerContent() }

        KitButtonVariant.Text -> TextButton(
            onClick = { if (!loading) onClick() },
            modifier = baseModifier,
            enabled = effectiveEnabled,
            shape = shape,
            colors = ButtonDefaults.textButtonColors(
                contentColor = contentColor,
                disabledContentColor = if (loading) contentColor else colors.disabledText,
            ),
            contentPadding = contentPadding,
            interactionSource = interactionSource,
        ) { innerContent() }

        else -> Button(
            onClick = { if (!loading) onClick() },
            modifier = baseModifier,
            enabled = effectiveEnabled,
            shape = shape,
            colors = buttonColors,
            contentPadding = contentPadding,
            interactionSource = interactionSource,
        ) { innerContent() }
    }
}

enum class KitIconButtonVariant {
    Standard,
    Filled,
    Tonal,
    Outlined,
}

@Composable
fun KitIconButton(
    icon: ImageVector,
    contentDescription: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    variant: KitIconButtonVariant = KitIconButtonVariant.Standard,
    enabled: Boolean = true,
) {
    val colors = KitTheme.colors
    val sizedModifier = modifier.defaultMinSize(minWidth = 48.dp, minHeight = 48.dp)
    when (variant) {
        KitIconButtonVariant.Standard -> IconButton(
            onClick = onClick,
            modifier = sizedModifier,
            enabled = enabled,
            colors = IconButtonDefaults.iconButtonColors(
                contentColor = colors.textSecondary,
                disabledContentColor = colors.disabledText,
            ),
        ) {
            Icon(imageVector = icon, contentDescription = contentDescription)
        }

        KitIconButtonVariant.Filled -> FilledIconButton(
            onClick = onClick,
            modifier = sizedModifier,
            enabled = enabled,
            shape = KitTheme.shapes.control,
            colors = IconButtonDefaults.filledIconButtonColors(
                containerColor = colors.primary,
                contentColor = colors.onPrimary,
                disabledContainerColor = colors.disabledBg,
                disabledContentColor = colors.disabledText,
            ),
        ) {
            Icon(imageVector = icon, contentDescription = contentDescription)
        }

        KitIconButtonVariant.Tonal -> FilledTonalIconButton(
            onClick = onClick,
            modifier = sizedModifier,
            enabled = enabled,
            shape = KitTheme.shapes.control,
            colors = IconButtonDefaults.filledTonalIconButtonColors(
                containerColor = colors.primarySubtle,
                contentColor = colors.primary,
                disabledContainerColor = colors.disabledBg,
                disabledContentColor = colors.disabledText,
            ),
        ) {
            Icon(imageVector = icon, contentDescription = contentDescription)
        }

        KitIconButtonVariant.Outlined -> OutlinedIconButton(
            onClick = onClick,
            modifier = sizedModifier,
            enabled = enabled,
            shape = KitTheme.shapes.control,
            border = BorderStroke(1.dp, if (enabled) colors.borderStrong else colors.border),
            colors = IconButtonDefaults.outlinedIconButtonColors(
                contentColor = colors.textPrimary,
                disabledContentColor = colors.disabledText,
            ),
        ) {
            Icon(imageVector = icon, contentDescription = contentDescription)
        }
    }
}

@Preview(showBackground = true)
@Composable
private fun KitButtonsPreview() {
    KitTheme {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            KitButton(label = "Primary", onClick = {}, variant = KitButtonVariant.Primary)
            KitButton(
                label = "Submit",
                onClick = {},
                variant = KitButtonVariant.Primary,
                loading = true,
                busyLabel = "Submitting…",
            )
            KitButton(label = "Secondary", onClick = {}, variant = KitButtonVariant.Secondary)
            KitButton(label = "Tonal", onClick = {}, variant = KitButtonVariant.Tonal, leadingIcon = Icons.Filled.Add)
            KitButton(label = "Outline", onClick = {}, variant = KitButtonVariant.Outline)
            KitButton(label = "Text", onClick = {}, variant = KitButtonVariant.Text)
            KitButton(label = "Danger", onClick = {}, variant = KitButtonVariant.Danger)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                KitIconButton(icon = Icons.Filled.Check, contentDescription = "Confirm", onClick = {}, variant = KitIconButtonVariant.Standard)
                KitIconButton(icon = Icons.Filled.Check, contentDescription = "Confirm", onClick = {}, variant = KitIconButtonVariant.Filled)
                KitIconButton(icon = Icons.Filled.Check, contentDescription = "Confirm", onClick = {}, variant = KitIconButtonVariant.Tonal)
                KitIconButton(icon = Icons.Filled.Check, contentDescription = "Confirm", onClick = {}, variant = KitIconButtonVariant.Outlined)
            }
        }
    }
}
