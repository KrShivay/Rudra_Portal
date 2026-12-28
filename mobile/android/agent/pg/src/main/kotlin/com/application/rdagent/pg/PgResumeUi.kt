package com.application.rdagent.pg

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import com.application.rdagent.common.money.PendingMoneyRecord
import com.application.rdagent.common.ui.formatIstDateTime
import com.application.rdagent.common.ui.formatRupees
import dev.rd.kit.ui.components.KitAlertBanner
import dev.rd.kit.ui.components.KitAlertSeverity
import dev.rd.kit.ui.components.KitButton
import dev.rd.kit.ui.components.KitCard
import dev.rd.kit.ui.theme.KitTheme

/** The unfinished-payment notice of the current PG screen. */
val LocalPgPendingBanner = compositionLocalOf<@Composable () -> Unit> { {} }

@Composable
internal fun PgPendingTopBar(topBar: @Composable () -> Unit) {
    Column {
        topBar()
        LocalPgPendingBanner.current()
    }
}

private fun PgMessageSet.describe(entry: PgPendingEntry): String = listOfNotNull(
    entry.kind?.let { kindLabel(it) } ?: pendingOtherLabel,
    entry.amountPaise?.let { formatRupees(it) },
    formatIstDateTime(entry.record.createdAt),
).joinToString(" · ")

/** Home: every unfinished payment, each with its own Resume. */
@Composable
fun PgPendingList(state: PgResumeUiState, onResume: (PendingMoneyRecord) -> Unit) {
    if (state.entries.isEmpty()) return
    val strings = rememberPgStrings()
    Column(
        modifier = Modifier.fillMaxWidth().padding(bottom = KitTheme.spacing.sm).testTag("pg-pending-list"),
        verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
    ) {
        KitAlertBanner(severity = KitAlertSeverity.Warning, title = strings.pendingTitle, message = strings.pendingMessage)
        state.entries.forEachIndexed { index, entry ->
            KitCard(modifier = Modifier.fillMaxWidth().testTag("pg-pending-record-$index")) {
                Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm)) {
                    Text(strings.describe(entry), style = KitTheme.type.body, color = KitTheme.colors.textPrimary)
                    KitButton(
                        label = strings.resumeAction,
                        onClick = { onResume(entry.record) },
                        enabled = !state.resuming,
                        modifier = Modifier.fillMaxWidth().testTag("pg-pending-resume-$index"),
                    )
                }
            }
        }
    }
}

/** A payment screen: warns about unfinished payments of its own type, without blocking. */
@Composable
fun PgPendingWarning(
    state: PgResumeUiState,
    kinds: Set<PgPendingKind>,
    onResume: (PendingMoneyRecord) -> Unit,
    onViewAll: () -> Unit,
) {
    val matching = state.entries.filter { it.kind in kinds }
    val first = matching.firstOrNull() ?: return
    val strings = rememberPgStrings()
    val single = matching.size == 1
    KitAlertBanner(
        severity = KitAlertSeverity.Warning,
        title = strings.pendingTitle,
        message = if (single) "${strings.describe(first)}\n${strings.pendingMessage}" else strings.pendingMessage,
        actionLabel = if (single) strings.resumeAction else strings.pendingViewAll,
        onAction = { if (!single) onViewAll() else if (!state.resuming) onResume(first.record) },
        modifier = Modifier.padding(KitTheme.spacing.sm).testTag("pg-pending-banner"),
    )
}
