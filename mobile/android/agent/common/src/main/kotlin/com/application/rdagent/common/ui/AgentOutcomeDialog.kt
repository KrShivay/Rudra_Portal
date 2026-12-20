package com.application.rdagent.common.ui

import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import dev.rd.kit.ui.components.KitOutcomeDialog
import dev.rd.kit.ui.components.KitOutcomeStatus

data class SupportDetails(
    val agentCode: String? = null,
    val requestId: String? = null,
    val occurredAtMillis: Long = System.currentTimeMillis(),
    val appVersionLabel: String? = null,
    val sdkVersionLabel: String? = null,
)

/** Shows the BFF message and copyable support details for every significant outcome. */
@Composable
fun AgentOutcomeDialog(
    status: ReceiptStatus,
    title: String,
    message: String,
    onClose: () -> Unit,
    modifier: Modifier = Modifier,
    strings: AgentMessageSet = rememberAgentStrings(),
    closeLabel: String = strings.outcomeClose,
    support: SupportDetails? = null,
    copyLabel: String = strings.copy,
    copiedLabel: String = strings.copied,
    detailsLabel: String = strings.outcomeDetails,
    onCopySupport: ((String) -> Unit)? = null,
    raiseComplaintLabel: String = strings.raiseComplaint,
    onRaiseComplaint: (() -> Unit)? = null,
    actions: (@Composable ColumnScope.() -> Unit)? = null,
) {
    val context = LocalContext.current
    val appVersion = remember(context) {
        @Suppress("DEPRECATION")
        context.packageManager.getPackageInfo(context.packageName, 0).versionName
            ?.takeIf(String::isNotBlank)?.let(AgentStrings::appVersion)
    }
    val occurredAt = support?.occurredAtMillis ?: remember { System.currentTimeMillis() }
    KitOutcomeDialog(
        status = when (status) {
            ReceiptStatus.SUCCESS -> KitOutcomeStatus.Success
            ReceiptStatus.PENDING -> KitOutcomeStatus.Pending
            ReceiptStatus.FAILED -> KitOutcomeStatus.Failed
        },
        title = title,
        message = message,
        closeLabel = closeLabel,
        onClose = onClose,
        modifier = modifier,
        supportRef = support?.agentCode,
        requestId = support?.requestId,
        occurredAtMillis = occurredAt,
        occurredAtLabel = AgentStrings.supportTime(formatIstDateTime(occurredAt)),
        appVersionLabel = support?.appVersionLabel ?: appVersion,
        sdkVersionLabel = support?.sdkVersionLabel,
        copyLabel = copyLabel,
        copiedLabel = copiedLabel,
        onCopy = onCopySupport,
        detailsLabel = detailsLabel,
        raiseComplaintLabel = raiseComplaintLabel,
        onRaiseComplaint = onRaiseComplaint,
        actions = actions,
    )
}
