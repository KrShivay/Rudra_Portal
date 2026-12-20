package dev.rd.onboarding.ui

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.testTagsAsResourceId
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import dev.rd.onboarding.BuildConfig
import dev.rd.onboarding.R
import dev.rd.onboarding.flow.OutcomeDialogState
import dev.rd.onboarding.flow.OutcomeSeverity
import dev.rd.onboarding.flow.StepError
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone

internal data class HostAppVersion(val versionName: String, val versionCode: Long)

internal fun resolveHostAppVersion(context: Context): HostAppVersion {
    val pkg = runCatching {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            context.packageManager.getPackageInfo(context.packageName, PackageManager.PackageInfoFlags.of(0))
        } else {
            @Suppress("DEPRECATION")
            context.packageManager.getPackageInfo(context.packageName, 0)
        }
    }.getOrNull()
    val versionName = pkg?.versionName?.takeIf { it.isNotBlank() } ?: "0"
    val versionCode = if (pkg != null) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) pkg.longVersionCode
        else @Suppress("DEPRECATION") pkg.versionCode.toLong()
    } else {
        0L
    }
    return HostAppVersion(versionName, versionCode)
}

internal fun formatIstDateTime(occurredAtMillis: Long): String {
    val formatter = SimpleDateFormat("dd MMM yyyy, HH:mm:ss", Locale.ENGLISH).apply {
        timeZone = TimeZone.getTimeZone("Asia/Kolkata")
    }
    return "${formatter.format(Date(occurredAtMillis))} IST"
}

internal fun formatSupportFooterLines(
    context: Context,
    outcome: OutcomeDialogState,
    hostVersion: HostAppVersion = resolveHostAppVersion(context),
    sdkVersion: String = BuildConfig.ONBOARDING_SDK_VERSION,
): List<String> {
    val applicantRef = outcome.supportRef?.trim()?.takeIf { it.isNotEmpty() }?.let(::formatShortSupportRef)
        ?: outcome.requestId?.trim()?.takeIf { it.isNotEmpty() }
    return buildList {
        if (applicantRef != null) {
            add(context.getString(R.string.rd_outcome_support_ref, applicantRef))
        }
        add(formatIstDateTime(outcome.occurredAtMillis))
        add(context.getString(R.string.rd_outcome_app_sdk, hostVersion.versionName, hostVersion.versionCode, sdkVersion))
        outcome.requestId?.trim()?.takeIf { it.isNotEmpty() }?.let { ref ->
            add(context.getString(R.string.rd_outcome_request_ref, ref))
        }
    }
}

@OptIn(ExperimentalComposeUiApi::class)
@Composable
internal fun OutcomeDialog(
    outcome: OutcomeDialogState,
    onDismiss: () -> Unit,
) {
    val context = LocalContext.current
    val message = outcome.message?.takeIf { it.isNotBlank() }
        ?: outcome.error?.let { context.getString(it.label) }
        ?: context.getString(StepError.REQUEST_FAILED.label)
    val (titleRes, iconRes, iconTint) = when (outcome.severity) {
        OutcomeSeverity.ERROR -> Triple(
            R.string.rd_outcome_error_title,
            R.drawable.rd_ic_error_circle,
            MaterialTheme.colorScheme.error,
        )
        OutcomeSeverity.PENDING -> Triple(
            R.string.rd_outcome_pending_title,
            R.drawable.rd_ic_clock,
            MaterialTheme.colorScheme.secondary,
        )
        OutcomeSeverity.SUCCESS -> Triple(
            R.string.rd_outcome_success_title,
            R.drawable.rd_ic_check_circle,
            MaterialTheme.colorScheme.primary,
        )
    }
    val footerLines = remember(outcome, context) { formatSupportFooterLines(context, outcome) }
    val copyText = remember(footerLines) { footerLines.joinToString("\n") }
    var copied by remember(outcome) { mutableStateOf(false) }

    Dialog(
        onDismissRequest = {},
        properties = DialogProperties(
            dismissOnBackPress = false,
            dismissOnClickOutside = false,
        ),
    ) {
        Surface(
            modifier = Modifier.fillMaxWidth().semantics { testTagsAsResourceId = true }.testTag("outcome-dialog"),
            shape = CardShape,
            color = MaterialTheme.colorScheme.surface,
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
        ) {
            Column(modifier = Modifier.fillMaxWidth().heightIn(max = 520.dp)) {
                Column(
                    modifier = Modifier
                        .weight(1f, fill = false)
                        .verticalScroll(rememberScrollState())
                        .padding(20.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Icon(
                            painter = painterResource(iconRes),
                            contentDescription = null,
                            tint = iconTint,
                            modifier = Modifier.size(22.dp),
                        )
                        Text(
                            text = context.getString(titleRes),
                            style = MaterialTheme.typography.titleLarge,
                            color = MaterialTheme.colorScheme.onSurface,
                            modifier = Modifier.testTag("outcome-title").semantics { heading() },
                        )
                    }
                    Text(
                        text = message,
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurface,
                        modifier = Modifier.testTag("outcome-message").semantics {
                            liveRegion = LiveRegionMode.Polite
                        },
                    )
                }

                HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)

                Surface(
                    color = MaterialTheme.colorScheme.background,
                    modifier = Modifier.fillMaxWidth().testTag("outcome-support-footer"),
                ) {
                    Column(
                        modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 10.dp),
                        verticalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        SelectionContainer {
                            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                footerLines.forEach { line ->
                                    Text(
                                        text = line,
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                }
                            }
                        }
                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                            TextButton(
                                onClick = {
                                    val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                                    clipboard.setPrimaryClip(
                                        ClipData.newPlainText(context.getString(R.string.rd_outcome_copy_details), copyText),
                                    )
                                    copied = true
                                },
                                contentPadding = PaddingValues(horizontal = 12.dp, vertical = 8.dp),
                                modifier = Modifier.defaultMinSize(minWidth = 48.dp, minHeight = 48.dp).testTag("outcome-copy"),
                            ) {
                                Text(
                                    text = context.getString(
                                        if (copied) R.string.rd_outcome_copied else R.string.rd_copy_reference,
                                    ),
                                    maxLines = 1,
                                )
                            }
                        }
                    }
                }

                HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)

                Row(
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 12.dp),
                    horizontalArrangement = Arrangement.End,
                ) {
                    Button(
                        onClick = onDismiss,
                        shape = FieldShape,
                        modifier = Modifier.height(42.dp).testTag("outcome-close"),
                    ) {
                        Text(context.getString(R.string.rd_close))
                    }
                }
            }
        }
    }
}
