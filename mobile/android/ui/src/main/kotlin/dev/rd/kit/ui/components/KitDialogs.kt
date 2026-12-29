package dev.rd.kit.ui.components

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.KeyboardArrowDown
import androidx.compose.material.icons.filled.KeyboardArrowUp
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.Icon
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.testTagsAsResourceId
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.compose.ui.window.DialogWindowProvider
import dev.rd.kit.ui.theme.KitTheme
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone

@Composable
fun KitModalDialog(
    title: String,
    onDismissRequest: () -> Unit,
    confirmLabel: String,
    onConfirm: () -> Unit,
    modifier: Modifier = Modifier,
    dismissLabel: String? = null,
    onDismiss: (() -> Unit)? = null,
    dismissible: Boolean = false,
    scrollableContent: Boolean = false,
    confirmVariant: KitButtonVariant = KitButtonVariant.Primary,
    dismissVariant: KitButtonVariant = KitButtonVariant.Text,
    content: @Composable ColumnScope.() -> Unit,
) {
    val colors = KitTheme.colors
    KitScrimDialog(
        onDismissRequest = { if (dismissible) onDismissRequest() },
        properties = DialogProperties(
            dismissOnBackPress = dismissible,
            dismissOnClickOutside = dismissible,
        ),
    ) {
        Surface(
            modifier = modifier.fillMaxWidth(),
            shape = KitTheme.shapes.card,
            color = colors.surfaceElevated,
            border = BorderStroke(1.dp, colors.border),
        ) {
            Column(modifier = Modifier.fillMaxWidth()) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .then(if (scrollableContent) Modifier.weight(1f, fill = false).verticalScroll(rememberScrollState()) else Modifier)
                        .padding(KitTheme.spacing.lg),
                    verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
                ) {
                    Text(
                        text = title,
                        style = KitTheme.type.sectionTitle,
                        color = colors.textPrimary,
                        modifier = Modifier.semantics { heading() },
                    )
                    content()
                }
                KitDivider()
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = KitTheme.spacing.lg, vertical = KitTheme.spacing.md),
                    horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm, Alignment.End),
                ) {
                    if (!dismissLabel.isNullOrBlank()) {
                        KitButton(
                            label = dismissLabel,
                            onClick = onDismiss ?: onDismissRequest,
                            variant = dismissVariant,
                            size = KitButtonSize.Sm,
                            modifier = Modifier.testTag("kit-modal-dismiss"),
                        )
                    }
                    KitButton(
                        label = confirmLabel,
                        onClick = onConfirm,
                        variant = confirmVariant,
                        size = KitButtonSize.Sm,
                        modifier = Modifier.testTag("kit-modal-confirm"),
                    )
                }
            }
        }
    }
}

enum class KitOutcomeStatus {
    Success,
    Pending,
    Failed,
    Reversed,
}

@Deprecated("Agent screens should use the IST display formatter in :agent:common.")
fun formatIstDateTime(occurredAtMillis: Long): String {
    val formatter = SimpleDateFormat("dd MMM yyyy, HH:mm:ss", Locale.ENGLISH).apply {
        timeZone = TimeZone.getTimeZone("Asia/Kolkata")
    }
    return "${formatter.format(Date(occurredAtMillis))} IST"
}

@Composable
fun KitOutcomeDialog(
    status: KitOutcomeStatus,
    title: String,
    message: String,
    closeLabel: String,
    onClose: () -> Unit,
    modifier: Modifier = Modifier,
    supportRef: String? = null,
    requestId: String? = null,
    occurredAtMillis: Long = System.currentTimeMillis(),
    appVersionLabel: String? = null,
    sdkVersionLabel: String? = null,
    copyLabel: String = LocalKitStrings.current.copy,
    copiedLabel: String = LocalKitStrings.current.copied,
    onCopy: ((String) -> Unit)? = null,
    occurredAtLabel: String? = null,
    detailsLabel: String = LocalKitStrings.current.details,
    raiseComplaintLabel: String? = null,
    onRaiseComplaint: (() -> Unit)? = null,
    actions: (@Composable ColumnScope.() -> Unit)? = null,
) {
    val colors = KitTheme.colors
    val context = LocalContext.current
    val (icon, tint) = when (status) {
        KitOutcomeStatus.Success -> Icons.Filled.CheckCircle to colors.success
        KitOutcomeStatus.Pending -> Icons.Filled.Warning to colors.warning
        KitOutcomeStatus.Failed -> Icons.Filled.Warning to colors.error
        KitOutcomeStatus.Reversed -> Icons.Filled.Refresh to colors.reversed
    }

    val footerLines = remember(supportRef, requestId, occurredAtMillis, appVersionLabel, sdkVersionLabel, occurredAtLabel) {
        @Suppress("DEPRECATION")
        val timestamp = occurredAtLabel ?: formatIstDateTime(occurredAtMillis)
        buildList {
            supportRef?.trim()?.takeIf { it.isNotEmpty() }?.let { add("Ref $it") }
            add(timestamp)
            val versionLine = listOfNotNull(
                appVersionLabel?.takeIf { it.isNotBlank() },
                sdkVersionLabel?.takeIf { it.isNotBlank() },
            ).joinToString(" · ")
            if (versionLine.isNotEmpty()) add(versionLine)
            requestId?.trim()?.takeIf { it.isNotEmpty() }?.let { add("Request $it") }
        }
    }
    val summaryText = remember(supportRef, requestId, footerLines) {
        val compact = listOfNotNull(
            supportRef?.trim()?.takeIf { it.isNotEmpty() }?.let { "Ref $it" },
            requestId?.trim()?.takeIf { it.isNotEmpty() }?.take(8),
        ).joinToString(" · ")
        compact.ifEmpty { footerLines.firstOrNull().orEmpty() }
    }
    val copyText = remember(footerLines) { footerLines.joinToString("\n") }
    var copied by remember(copyText) { mutableStateOf(false) }
    var detailsExpanded by remember(copyText) { mutableStateOf(false) }

    KitScrimDialog(
        onDismissRequest = {},
        properties = DialogProperties(
            dismissOnBackPress = false,
            dismissOnClickOutside = false,
        ),
    ) {
        Surface(
            modifier = modifier
                .fillMaxWidth()
                .testTag("kit-outcome-dialog"),
            shape = KitTheme.shapes.card,
            color = colors.surfaceElevated,
            border = BorderStroke(1.dp, colors.border),
        ) {
            Column(modifier = Modifier.fillMaxWidth()) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .weight(1f, fill = false)
                        .verticalScroll(rememberScrollState())
                        .padding(KitTheme.spacing.lg),
                    verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
                ) {
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Icon(
                            imageVector = icon,
                            contentDescription = null,
                            tint = tint,
                            modifier = Modifier.size(24.dp),
                        )
                        Text(
                            text = title,
                            style = KitTheme.type.sectionTitle,
                            color = colors.textPrimary,
                            modifier = Modifier
                                .testTag("kit-outcome-title")
                                .semantics { heading() },
                        )
                    }
                    Text(
                        text = message,
                        style = KitTheme.type.body,
                        color = colors.textPrimary,
                        modifier = Modifier
                            .testTag("kit-outcome-message")
                            .semantics { liveRegion = LiveRegionMode.Polite },
                    )
                }

                KitDivider()

                Surface(
                    color = colors.surfaceSubtle,
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("kit-outcome-support-footer"),
                ) {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = KitTheme.spacing.lg, vertical = KitTheme.spacing.sm),
                        verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.xs),
                    ) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .testTag("kit-outcome-support-row"),
                            horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.xs),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                text = summaryText,
                                style = KitTheme.type.caption,
                                color = colors.textSecondary,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                modifier = Modifier.weight(1f),
                            )
                            TextButton(
                                onClick = {
                                    val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
                                    clipboard?.setPrimaryClip(ClipData.newPlainText(copyLabel, copyText))
                                    copied = true
                                    onCopy?.invoke(copyText)
                                },
                                contentPadding = PaddingValues(horizontal = 8.dp, vertical = 4.dp),
                                modifier = Modifier
                                    .defaultMinSize(minWidth = 48.dp, minHeight = 40.dp)
                                    .testTag("kit-outcome-copy"),
                            ) {
                                Text(
                                    text = if (copied) copiedLabel else copyLabel,
                                    style = KitTheme.type.button,
                                    color = colors.primary,
                                    maxLines = 1,
                                )
                            }
                            TextButton(
                                onClick = { detailsExpanded = !detailsExpanded },
                                contentPadding = PaddingValues(horizontal = 8.dp, vertical = 4.dp),
                                modifier = Modifier
                                    .defaultMinSize(minWidth = 48.dp, minHeight = 40.dp)
                                    .testTag("kit-outcome-details-toggle"),
                            ) {
                                Text(
                                    text = detailsLabel,
                                    style = KitTheme.type.button,
                                    color = colors.textSecondary,
                                    maxLines = 1,
                                )
                                Icon(
                                    imageVector = if (detailsExpanded) Icons.Filled.KeyboardArrowUp else Icons.Filled.KeyboardArrowDown,
                                    contentDescription = null,
                                    tint = colors.textSecondary,
                                    modifier = Modifier.size(16.dp),
                                )
                            }
                        }

                        if (detailsExpanded) {
                            SelectionContainer(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .testTag("kit-outcome-details"),
                            ) {
                                Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                    footerLines.forEach { line ->
                                        Text(
                                            text = line,
                                            style = KitTheme.type.caption,
                                            color = colors.textSecondary,
                                        )
                                    }
                                }
                            }
                        }

                        if (onRaiseComplaint != null && !raiseComplaintLabel.isNullOrBlank()) {
                            TextButton(
                                onClick = onRaiseComplaint,
                                contentPadding = PaddingValues(horizontal = 8.dp, vertical = 4.dp),
                                modifier = Modifier
                                    .defaultMinSize(minWidth = 48.dp, minHeight = 40.dp)
                                    .testTag("kit-outcome-raise-complaint"),
                            ) {
                                Text(
                                    text = raiseComplaintLabel,
                                    style = KitTheme.type.button,
                                    color = colors.primary,
                                    maxLines = 1,
                                )
                            }
                        }
                    }
                }

                KitDivider()

                if (actions != null) {
                    Column(
                        modifier = Modifier.fillMaxWidth().padding(horizontal = KitTheme.spacing.lg),
                        verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
                        content = actions,
                    )
                }
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = KitTheme.spacing.lg, vertical = KitTheme.spacing.md),
                    horizontalArrangement = Arrangement.End,
                ) {
                    KitButton(
                        label = closeLabel,
                        onClick = onClose,
                        variant = KitButtonVariant.Primary,
                        size = KitButtonSize.Sm,
                        modifier = Modifier.testTag("kit-outcome-close"),
                    )
                }
            }
        }
    }
}

@OptIn(ExperimentalComposeUiApi::class)
@Composable
private fun KitScrimDialog(
    onDismissRequest: () -> Unit,
    properties: DialogProperties,
    content: @Composable () -> Unit,
) {
    val scrimAlpha = KitTheme.colors.overlay.alpha
    Dialog(onDismissRequest = onDismissRequest, properties = properties) {
        val window = (LocalView.current.parent as? DialogWindowProvider)?.window
        SideEffect { window?.setDimAmount(scrimAlpha) }
        Box(modifier = Modifier.semantics { testTagsAsResourceId = true }) {
            content()
        }
    }
}

@Preview(showBackground = true)
@Composable
private fun KitOutcomeDialogPreview() {
    KitTheme {
        KitOutcomeDialog(
            status = KitOutcomeStatus.Failed,
            title = "Submission failed",
            message = "Unable to reach the server. Please check your connection and try again.",
            closeLabel = "Close",
            onClose = {},
            supportRef = "RD-98214",
            requestId = "req_01J9XYZ",
            appVersionLabel = "App 1.2.0 (12)",
            sdkVersionLabel = "SDK 0.1.0",
        )
    }
}
