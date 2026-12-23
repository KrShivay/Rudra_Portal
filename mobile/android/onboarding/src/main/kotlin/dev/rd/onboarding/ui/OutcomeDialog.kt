package dev.rd.onboarding.ui

import android.content.Context
import androidx.compose.runtime.Composable
import androidx.compose.ui.platform.LocalContext
import dev.rd.kit.core.ui.KitOutcome
import dev.rd.kit.ui.components.KitOutcomeStatus
import dev.rd.onboarding.BuildConfig
import dev.rd.onboarding.R
import dev.rd.onboarding.flow.OutcomeDialogState
import dev.rd.onboarding.flow.OutcomeSeverity
import dev.rd.onboarding.flow.StepError

@Composable
internal fun OutcomeDialog(
    outcome: OutcomeDialogState,
    onDismiss: () -> Unit,
) {
    val context = LocalContext.current
    val message = outcome.message?.takeIf { it.isNotBlank() }
        ?: outcome.error?.let { context.getString(it.label) }
        ?: context.getString(StepError.REQUEST_FAILED.label)
    val (status, titleRes) = when (outcome.severity) {
        OutcomeSeverity.ERROR -> KitOutcomeStatus.Failed to R.string.rd_outcome_error_title
        OutcomeSeverity.PENDING -> KitOutcomeStatus.Pending to R.string.rd_outcome_pending_title
        OutcomeSeverity.SUCCESS -> KitOutcomeStatus.Success to R.string.rd_outcome_success_title
    }
    val supportRef = outcome.supportRef?.trim()?.takeIf { it.isNotEmpty() }?.let(::formatShortSupportRef)
        ?: outcome.requestId?.trim()?.takeIf { it.isNotEmpty() }

    KitOutcome(
        status = status,
        title = context.getString(titleRes),
        message = message,
        onClose = onDismiss,
        supportRef = supportRef,
        requestId = outcome.requestId?.trim()?.takeIf { it.isNotEmpty() },
        occurredAtMillis = outcome.occurredAtMillis,
        sdkVersion = BuildConfig.ONBOARDING_SDK_VERSION,
    )
}
