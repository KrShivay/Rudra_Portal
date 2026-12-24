package dev.rd.kit.core.ui

import dev.rd.kit.core.KIT_SDK_VERSION

import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import dev.rd.kit.core.FieldKit
import dev.rd.kit.core.i18n.KitStrings
import dev.rd.kit.ui.components.KitOutcomeDialog
import dev.rd.kit.ui.components.KitOutcomeStatus

/**
 * Core wrapper around `:ui` [KitOutcomeDialog] that populates support strip metadata
 * (host app version, SDK version, IST timestamp, reference and request id).
 */
@Composable
fun KitOutcome(
    status: KitOutcomeStatus,
    message: String,
    onClose: () -> Unit,
    modifier: Modifier = Modifier,
    title: String? = null,
    supportRef: String? = null,
    requestId: String? = null,
    occurredAtMillis: Long = System.currentTimeMillis(),
    sdkVersion: String = if (FieldKit.isInitialized) FieldKit.config.sdkVersion else KIT_SDK_VERSION,
    onCopy: ((String) -> Unit)? = null,
) {
    val context = LocalContext.current
    val strings = if (FieldKit.isInitialized) FieldKit.strings else null

    val appVersionLabel = remember(context) { resolveHostAppVersionLabel(context) }
    val resolvedTitle = title ?: when (status) {
        KitOutcomeStatus.Success -> strings?.resolve("sdk.chrome.outcome.successTitle", "Completed", namespace = KitStrings.NAMESPACE_CHROME)
            ?: "Completed"
        KitOutcomeStatus.Pending -> strings?.resolve("sdk.chrome.outcome.pendingTitle", "Pending", namespace = KitStrings.NAMESPACE_CHROME)
            ?: "Pending"
        KitOutcomeStatus.Failed -> strings?.resolve("sdk.chrome.outcome.failedTitle", "Request failed", namespace = KitStrings.NAMESPACE_CHROME)
            ?: "Request failed"
        KitOutcomeStatus.Reversed -> strings?.resolve("sdk.chrome.outcome.reversedTitle", "Reversed", namespace = KitStrings.NAMESPACE_CHROME)
            ?: "Reversed"
    }
    val closeLabel = strings?.resolve("sdk.chrome.close", "Close", namespace = KitStrings.NAMESPACE_CHROME) ?: "Close"
    val copyLabel = strings?.resolve("sdk.chrome.copy", "Copy", namespace = KitStrings.NAMESPACE_CHROME) ?: "Copy"
    val copiedLabel = strings?.resolve("sdk.chrome.copied", "Copied", namespace = KitStrings.NAMESPACE_CHROME) ?: "Copied"

    KitOutcomeDialog(
        status = status,
        title = resolvedTitle,
        message = message,
        closeLabel = closeLabel,
        onClose = onClose,
        modifier = modifier,
        supportRef = supportRef,
        requestId = requestId,
        occurredAtMillis = occurredAtMillis,
        appVersionLabel = appVersionLabel,
        sdkVersionLabel = "SDK $sdkVersion",
        copyLabel = copyLabel,
        copiedLabel = copiedLabel,
        onCopy = onCopy,
    )
}

internal fun resolveHostAppVersionLabel(context: Context): String {
    val pkg = runCatching {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            context.packageManager.getPackageInfo(
                context.packageName,
                PackageManager.PackageInfoFlags.of(0),
            )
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
    return "App $versionName ($versionCode)"
}
