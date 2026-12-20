package dev.rd.kit.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Info
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.BottomSheetDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.ModalBottomSheetProperties
import androidx.compose.material3.SheetState
import androidx.compose.material3.SheetValue
import androidx.compose.material3.Snackbar
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.testTagsAsResourceId
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import dev.rd.kit.ui.theme.KitTheme

enum class KitAlertSeverity {
    Info,
    Success,
    Warning,
    Error,
}

@Composable
fun KitAlertBanner(
    severity: KitAlertSeverity,
    message: String,
    modifier: Modifier = Modifier,
    title: String? = null,
    actionLabel: String? = null,
    onAction: (() -> Unit)? = null,
) {
    val colors = KitTheme.colors
    val fg: Color
    val bg: Color
    val icon: ImageVector

    when (severity) {
        KitAlertSeverity.Info -> {
            fg = colors.info
            bg = colors.infoBg
            icon = Icons.Filled.Info
        }
        KitAlertSeverity.Success -> {
            fg = colors.success
            bg = colors.successBg
            icon = Icons.Filled.CheckCircle
        }
        KitAlertSeverity.Warning -> {
            fg = colors.warning
            bg = colors.warningBg
            icon = Icons.Filled.Warning
        }
        KitAlertSeverity.Error -> {
            fg = colors.error
            bg = colors.errorBg
            icon = Icons.Filled.Warning
        }
    }

    Surface(
        modifier = modifier
            .fillMaxWidth()
            .semantics {
                if (severity == KitAlertSeverity.Error || severity == KitAlertSeverity.Warning) {
                    liveRegion = LiveRegionMode.Polite
                }
            },
        shape = KitTheme.shapes.control,
        color = bg,
        border = BorderStroke(1.dp, fg.copy(alpha = 0.35f)),
    ) {
        Row(
            modifier = Modifier.padding(horizontal = KitTheme.spacing.md, vertical = KitTheme.spacing.md),
            horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
            verticalAlignment = Alignment.Top,
        ) {
            Icon(
                imageVector = icon,
                contentDescription = null,
                tint = fg,
                modifier = Modifier
                    .padding(top = 2.dp)
                    .size(18.dp),
            )
            Column(
                modifier = Modifier.weight(1f),
                verticalArrangement = Arrangement.spacedBy(2.dp),
            ) {
                if (!title.isNullOrBlank()) {
                    Text(
                        text = title,
                        style = KitTheme.type.bodyMedium,
                        color = fg,
                    )
                }
                Text(
                    text = message,
                    style = KitTheme.type.small,
                    color = fg,
                )
            }
            if (!actionLabel.isNullOrBlank() && onAction != null) {
                TextButton(onClick = onAction) {
                    Text(
                        text = actionLabel,
                        style = KitTheme.type.button,
                        color = fg,
                    )
                }
            }
        }
    }
}

@Composable
fun KitSnackbarHost(
    hostState: SnackbarHostState,
    modifier: Modifier = Modifier,
) {
    val colors = KitTheme.colors
    SnackbarHost(
        hostState = hostState,
        modifier = modifier,
    ) { data ->
        Snackbar(
            snackbarData = data,
            shape = KitTheme.shapes.control,
            containerColor = colors.navigation,
            contentColor = colors.navigationActiveText,
            actionColor = colors.accent,
        )
    }
}

/** An explicit-dismiss sheet stays visible until its owner removes it from composition. */
@OptIn(ExperimentalMaterial3Api::class, ExperimentalComposeUiApi::class)
@Composable
fun KitBottomSheet(
    onDismissRequest: () -> Unit,
    modifier: Modifier = Modifier,
    sheetState: SheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
    title: String? = null,
    dismissible: Boolean = true,
    content: @Composable ColumnScope.() -> Unit,
) {
    val colors = KitTheme.colors
    val state = if (dismissible) sheetState else rememberModalBottomSheetState(
        skipPartiallyExpanded = true,
        confirmValueChange = { it != SheetValue.Hidden },
    )
    ModalBottomSheet(
        onDismissRequest = { if (dismissible) onDismissRequest() },
        sheetState = state,
        properties = ModalBottomSheetProperties(shouldDismissOnBackPress = dismissible),
        dragHandle = if (dismissible) {
            { BottomSheetDefaults.DragHandle() }
        } else {
            null
        },
        modifier = modifier,
        containerColor = colors.surfaceElevated,
        contentColor = colors.textPrimary,
        scrimColor = colors.overlay,
        shape = KitTheme.shapes.extraLarge,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = KitTheme.spacing.lg)
                .padding(top = if (dismissible) 0.dp else KitTheme.spacing.lg, bottom = KitTheme.spacing.xl),
            verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
        ) {
            if (!title.isNullOrBlank()) {
                Text(
                    text = title,
                    style = KitTheme.type.sectionTitle,
                    color = colors.textPrimary,
                )
            }
            content()
        }
    }
}

@Preview(showBackground = true)
@Composable
private fun KitFeedbackPreview() {
    KitTheme {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            KitAlertBanner(KitAlertSeverity.Info, "Offline drafts are enabled for this journey.")
            KitAlertBanner(KitAlertSeverity.Success, "Bank account verified.", title = "Verified")
            KitAlertBanner(KitAlertSeverity.Warning, "GPS accuracy is low (45 m).")
            KitAlertBanner(KitAlertSeverity.Error, "PAN format is invalid.", actionLabel = "Fix", onAction = {})
        }
    }
}
