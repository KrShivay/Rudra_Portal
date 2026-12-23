package dev.rd.kit.location.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.LocationOn
import androidx.compose.material3.Icon
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import dev.rd.kit.location.LocationDisclosureConfig
import dev.rd.kit.location.LocationStrings
import dev.rd.kit.ui.components.KitButton
import dev.rd.kit.ui.components.KitButtonSize
import dev.rd.kit.ui.components.KitButtonVariant
import dev.rd.kit.ui.theme.KitTheme

/**
 * Full-screen prominent disclosure shown before the runtime location permission prompt
 * (Play User Data policy). Dismissing or pressing Back does not count as consent.
 */
@Composable
fun LocationDisclosureScreen(
    config: LocationDisclosureConfig = LocationDisclosureConfig(),
    onAllow: () -> Unit,
    onDismiss: () -> Unit,
    modifier: Modifier = Modifier,
) {
    BackHandler(onBack = onDismiss)
    val colors = KitTheme.colors
    val spacing = KitTheme.spacing
    val featuresText = config.features.joinToString(", ")
    val title = config.titleOverride ?: LocationStrings.text(
        key = "sdk.location.disclosure.title",
        defaultEn = "Location access required",
    )
    val body = config.bodyOverride ?: LocationStrings.text(
        key = "sdk.location.disclosure.body",
        defaultEn = "This app collects your precise device location while in use for: {features}. Your coordinates are sent with requests for verification and audit. Background location is never collected unless you explicitly start day tracking.",
        args = mapOf("features" to featuresText),
    )

    Surface(
        modifier = modifier
            .fillMaxSize()
            .testTag("location-disclosure-screen"),
        color = colors.background,
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .safeDrawingPadding()
                .padding(spacing.lg)
                .verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.SpaceBetween,
        ) {
            Column(verticalArrangement = Arrangement.spacedBy(spacing.md)) {
                Spacer(Modifier.height(spacing.md))
                Icon(
                    imageVector = Icons.Filled.LocationOn,
                    contentDescription = null,
                    tint = colors.primary,
                    modifier = Modifier.size(40.dp),
                )
                Text(
                    text = title,
                    style = KitTheme.type.pageTitle,
                    color = colors.textPrimary,
                    modifier = Modifier
                        .semantics { heading() }
                        .testTag("location-disclosure-title"),
                )
                Text(
                    text = body,
                    style = KitTheme.type.bodyMedium,
                    color = colors.textSecondary,
                    modifier = Modifier.testTag("location-disclosure-body"),
                )
            }

            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(top = spacing.lg),
                verticalArrangement = Arrangement.spacedBy(spacing.sm),
            ) {
                KitButton(
                    label = config.allowLabelOverride ?: LocationStrings.text("sdk.location.disclosure.allow", "Continue"),
                    onClick = onAllow,
                    variant = KitButtonVariant.Primary,
                    size = KitButtonSize.Lg,
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("location-disclosure-allow"),
                )
                KitButton(
                    label = config.dismissLabelOverride ?: LocationStrings.text("sdk.location.disclosure.dismiss", "Not now"),
                    onClick = onDismiss,
                    variant = KitButtonVariant.Outline,
                    size = KitButtonSize.Lg,
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag(config.dismissTestTag),
                )
            }
        }
    }
}
