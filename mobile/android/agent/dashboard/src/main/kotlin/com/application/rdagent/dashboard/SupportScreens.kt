package com.application.rdagent.dashboard

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Info
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.application.rdagent.common.api.generated.AppGetSupportTicketResponse
import com.application.rdagent.common.api.generated.AppGetSupportTicketResponseRemarksItemAuthorKind
import com.application.rdagent.common.api.generated.AppGetSupportTicketResponseStatus
import com.application.rdagent.common.api.generated.AppListSupportTicketsResponseItemsItem
import com.application.rdagent.common.ui.formatIstDateTime
import com.application.rdagent.common.ui.formatRupees
import com.application.rdagent.dashboard.SupportMapping.transactionSnapshot
import dev.rd.kit.ui.components.KitAlertBanner
import dev.rd.kit.ui.components.KitAlertSeverity
import dev.rd.kit.ui.components.KitButton
import dev.rd.kit.ui.components.KitButtonSize
import dev.rd.kit.ui.components.KitButtonVariant
import dev.rd.kit.ui.components.KitCard
import dev.rd.kit.ui.components.KitDivider
import dev.rd.kit.ui.components.KitEmptyState
import dev.rd.kit.ui.components.KitErrorState
import dev.rd.kit.ui.components.KitKeyValueList
import dev.rd.kit.ui.components.KitKeyValueRow
import dev.rd.kit.ui.components.KitSearchSelect
import dev.rd.kit.ui.components.KitSkeletonCard
import dev.rd.kit.ui.components.KitStatusPill
import dev.rd.kit.ui.components.KitTextField
import dev.rd.kit.ui.components.KitTopAppBar
import dev.rd.kit.ui.components.KitScrollToFirstErrorEffect
import dev.rd.kit.ui.components.kitFormField
import dev.rd.kit.ui.components.rememberKitFormFocusState
import dev.rd.kit.ui.theme.KitTheme
import kotlinx.coroutines.launch
import java.time.Instant
import java.util.Locale

private fun copyToClipboard(context: Context, label: String, text: String) {
    val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager ?: return
    cm.setPrimaryClip(ClipData.newPlainText(label, text))
}

private fun formatIsoTimestamp(iso: String): String =
    runCatching { formatIstDateTime(Instant.parse(iso).toEpochMilli()) }.getOrDefault(iso)

@Composable
fun SupportScreen(
    agentCode: String?,
    state: SupportUiState,
    onBack: () -> Unit,
    onSelectService: (String?) -> Unit,
    onTransactionRefChange: (String) -> Unit,
    onLookupTransaction: () -> Unit,
    onSubjectChange: (String) -> Unit,
    onDescriptionChange: (String) -> Unit,
    onSubmitTicket: () -> Unit,
    onRetryList: () -> Unit,
    onPrevPage: () -> Unit,
    onNextPage: () -> Unit,
    onToggleTicket: (String) -> Unit,
    onRetryDetail: (String) -> Unit,
    onRemarkTextChange: (String) -> Unit,
    onSubmitRemark: () -> Unit,
    onOpenGrievance: () -> Unit = {},
) {
    val colors = KitTheme.colors
    val spacing = KitTheme.spacing
    val dashStrings = rememberDashboardStrings()
    val strings = rememberSupportStrings()
    val lang = LocalConfiguration.current.locales[0]?.language ?: "en"
    val context = LocalContext.current
    val listState = rememberLazyListState()
    val scope = rememberCoroutineScope()

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.background)
            .testTag("profile-support-screen"),
    ) {
        KitTopAppBar(
            title = dashStrings.supportTitle,
            onBack = onBack,
            backContentDescription = dashStrings.backLabel,
        )
        LazyColumn(
            state = listState,
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth()
                .testTag("support-list"),
            contentPadding = PaddingValues(spacing.lg),
            verticalArrangement = Arrangement.spacedBy(spacing.lg),
        ) {
            item(key = "raise-ticket-form") {
                RaiseComplaintCard(
                    state = state,
                    strings = strings,
                    lang = lang,
                    onSelectService = onSelectService,
                    onTransactionRefChange = onTransactionRefChange,
                    onLookupTransaction = onLookupTransaction,
                    onSubjectChange = onSubjectChange,
                    onDescriptionChange = onDescriptionChange,
                    onSubmitTicket = onSubmitTicket,
                    onCopyReference = { ref -> copyToClipboard(context, strings.copyReference, ref) },
                )
            }

            item(key = "my-complaints-header") {
                Text(
                    text = strings.myComplaints,
                    style = KitTheme.type.sectionTitle,
                    color = colors.textPrimary,
                    modifier = Modifier
                        .semantics { heading() }
                        .testTag("support-tickets-section"),
                )
            }

            when {
                state.listError != null -> {
                    item(key = "tickets-error") {
                        KitErrorState(
                            title = strings.unavailable,
                            message = state.listError,
                            retryLabel = strings.retry,
                            onRetry = onRetryList,
                            modifier = Modifier.testTag("support-tickets-error"),
                        )
                    }
                }
                state.loadingList && state.tickets.isEmpty() -> {
                    item(key = "tickets-loading") {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .testTag("support-tickets-loading"),
                            verticalArrangement = Arrangement.spacedBy(spacing.sm),
                        ) {
                            KitSkeletonCard()
                            KitSkeletonCard()
                        }
                    }
                }
                state.tickets.isEmpty() -> {
                    item(key = "tickets-empty") {
                        KitEmptyState(
                            title = strings.empty,
                            description = strings.emptyHelp,
                            actionLabel = strings.write,
                            onAction = { scope.launch { listState.animateScrollToItem(0) } },
                            modifier = Modifier.testTag("support-tickets-empty"),
                        )
                    }
                }
                else -> {
                    items(
                        items = state.tickets,
                        key = { it.reference },
                    ) { ticket ->
                        val expanded = state.selectedTicketId == ticket.reference
                        SupportTicketRowCard(
                            ticket = ticket,
                            expanded = expanded,
                            state = state,
                            strings = strings,
                            lang = lang,
                            onCopyReference = { copyToClipboard(context, strings.copyReference, ticket.reference) },
                            onToggle = { onToggleTicket(ticket.reference) },
                            onRetryDetail = { onRetryDetail(ticket.reference) },
                            onRemarkTextChange = onRemarkTextChange,
                            onSubmitRemark = onSubmitRemark,
                            onOpenGrievance = onOpenGrievance,
                        )
                    }

                    if (state.page > 1 || state.hasMore) {
                        item(key = "tickets-pagination") {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .testTag("support-pagination"),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                KitButton(
                                    label = strings.previousPage,
                                    onClick = onPrevPage,
                                    enabled = state.page > 1 && !state.loadingList,
                                    variant = KitButtonVariant.Outline,
                                    size = KitButtonSize.Sm,
                                    modifier = Modifier.testTag("support-page-prev"),
                                )
                                Text(
                                    text = String.format(Locale.US, strings.pageFormat, state.page),
                                    style = KitTheme.type.caption,
                                    color = colors.textSecondary,
                                )
                                KitButton(
                                    label = strings.nextPage,
                                    onClick = onNextPage,
                                    enabled = state.hasMore && !state.loadingList,
                                    variant = KitButtonVariant.Outline,
                                    size = KitButtonSize.Sm,
                                    modifier = Modifier.testTag("support-page-next"),
                                )
                            }
                        }
                    }
                }
            }

            item(key = "support-contact-card") {
                SupportContactCard(
                    agentCode = agentCode,
                    dashStrings = dashStrings,
                    onCopyAgentCode = { code -> copyToClipboard(context, "support", code) },
                )
            }
        }
    }
}

@Composable
private fun RaiseComplaintCard(
    state: SupportUiState,
    strings: SupportMessageSet,
    lang: String,
    onSelectService: (String?) -> Unit,
    onTransactionRefChange: (String) -> Unit,
    onLookupTransaction: () -> Unit,
    onSubjectChange: (String) -> Unit,
    onDescriptionChange: (String) -> Unit,
    onSubmitTicket: () -> Unit,
    onCopyReference: (String) -> Unit,
) {
    val colors = KitTheme.colors
    val spacing = KitTheme.spacing
    val busy = state.lookingUp || state.submitting
    val serviceOptions: List<String?> = listOf(null) + state.availableServices
    val formFocus = rememberKitFormFocusState("serviceCode", "transactionRef", "subject", "description")
    val errorMap = remember(state.fieldErrors) {
        mapOf(
            "serviceCode" to state.fieldErrors.serviceCode,
            "transactionRef" to state.fieldErrors.transactionRef,
            "subject" to state.fieldErrors.subject,
            "description" to state.fieldErrors.description,
        )
    }
    KitScrollToFirstErrorEffect(errors = errorMap, formState = formFocus)

    KitCard(
        modifier = Modifier
            .fillMaxWidth()
            .testTag("support-ticket-form"),
    ) {
        Text(
            text = strings.raise,
            style = KitTheme.type.sectionTitle,
            color = colors.textPrimary,
            modifier = Modifier.semantics { heading() },
        )

        KitSearchSelect(
            label = strings.service,
            options = serviceOptions,
            selected = state.selectedService,
            onSelect = onSelectService,
            optionLabel = { code ->
                if (code == null) strings.generalComplaint else DashboardServiceLabels.label(code, lang)
            },
            placeholder = strings.generalComplaint,
            emptyText = strings.noServices,
            error = state.fieldErrors.serviceCode,
            helperText = strings.chooseService,
            enabled = !busy,
            searchable = false,
            modifier = Modifier.kitFormField(formFocus, "serviceCode", focusable = false).testTag("support-service-select"),
        )

        if (state.selectedService != null) {
            KitTextField(
                value = state.transactionRef,
                onValueChange = onTransactionRefChange,
                label = strings.transactionId,
                error = state.fieldErrors.transactionRef,
                enabled = !busy,
                singleLine = true,
                modifier = Modifier.kitFormField(formFocus, "transactionRef").testTag("support-transaction-id-input"),
            )

            KitButton(
                label = if (state.lookingUp) strings.lookingUp else strings.lookup,
                onClick = onLookupTransaction,
                enabled = !busy,
                loading = state.lookingUp,
                variant = KitButtonVariant.Outline,
                size = KitButtonSize.Sm,
                modifier = Modifier.testTag("support-transaction-lookup"),
            )

            state.lookedUpTransaction?.let { snap ->
                TransactionSnapshotSection(
                    snapshot = snap,
                    strings = strings,
                    lang = lang,
                )
            }
        }

        KitTextField(
            value = state.subject,
            onValueChange = onSubjectChange,
            label = strings.subject,
            error = state.fieldErrors.subject,
            enabled = !busy,
            singleLine = true,
            modifier = Modifier.kitFormField(formFocus, "subject").testTag("support-subject-input"),
        )

        KitTextField(
            value = state.description,
            onValueChange = onDescriptionChange,
            label = strings.description,
            error = state.fieldErrors.description,
            enabled = !busy,
            singleLine = false,
            minLines = 3,
            maxLines = 6,
            modifier = Modifier.kitFormField(formFocus, "description").testTag("support-description-input"),
        )

        KitButton(
            label = if (state.submitting) strings.submitting else strings.submit,
            onClick = onSubmitTicket,
            enabled = !busy,
            loading = state.submitting,
            variant = KitButtonVariant.Primary,
            modifier = Modifier
                .fillMaxWidth()
                .testTag("support-ticket-submit"),
        )

        state.createdReference?.let { ref ->
            KitAlertBanner(
                severity = KitAlertSeverity.Success,
                message = "${strings.submitted} $ref.",
                actionLabel = strings.copyReference,
                onAction = { onCopyReference(ref) },
                modifier = Modifier.testTag("support-ticket-created"),
            )
        }

        state.formError?.let { err ->
            KitAlertBanner(
                severity = KitAlertSeverity.Error,
                message = err,
                modifier = Modifier.testTag("support-ticket-error"),
            )
        }
    }
}

@Composable
private fun TransactionSnapshotSection(
    snapshot: SupportTransactionSnapshot,
    strings: SupportMessageSet,
    lang: String,
) {
    val colors = KitTheme.colors
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .testTag("support-transaction-summary"),
        verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.xs),
    ) {
        Text(
            text = strings.transaction,
            style = KitTheme.type.caption,
            color = colors.textSecondary,
        )
        KitKeyValueList(
            rows = listOf(
                KitKeyValueRow(strings.service, DashboardServiceLabels.label(snapshot.serviceCode, lang)),
                KitKeyValueRow(strings.transactionId, snapshot.transactionRef),
                KitKeyValueRow(strings.amount, formatRupees(snapshot.amountPaise)),
                KitKeyValueRow(strings.status, SupportMapping.txnStatusLabel(snapshot.statusCode, strings)),
                KitKeyValueRow(strings.date, formatIsoTimestamp(snapshot.createdAtIso)),
            ),
        )
    }
}

@Composable
private fun SupportTicketRowCard(
    ticket: AppListSupportTicketsResponseItemsItem,
    expanded: Boolean,
    state: SupportUiState,
    strings: SupportMessageSet,
    lang: String,
    onCopyReference: () -> Unit,
    onToggle: () -> Unit,
    onRetryDetail: () -> Unit,
    onRemarkTextChange: (String) -> Unit,
    onSubmitRemark: () -> Unit,
    onOpenGrievance: () -> Unit,
) {
    val colors = KitTheme.colors
    val spacing = KitTheme.spacing
    val svcCode = SupportMapping.serviceCode(ticket.serviceCode)

    KitCard(
        modifier = Modifier
            .fillMaxWidth()
            .testTag("support-ticket-row-${ticket.reference}"),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.Top,
        ) {
            Text(
                text = ticket.subject,
                style = KitTheme.type.body,
                fontWeight = FontWeight.SemiBold,
                color = colors.textPrimary,
                modifier = Modifier
                    .weight(1f)
                    .padding(end = spacing.sm),
            )
            KitStatusPill(
                status = SupportMapping.ticketKitStatus(ticket.status),
                label = SupportMapping.ticketStatusLabel(ticket.status, strings),
            )
        }

        if (svcCode != null && !ticket.transactionRef.isNullOrBlank()) {
            Text(
                text = "${DashboardServiceLabels.label(svcCode, lang)} · ${ticket.transactionRef}",
                style = KitTheme.type.small,
                color = colors.textPrimary,
            )
        }

        Text(
            text = "${strings.reference} ${ticket.reference}",
            style = KitTheme.type.caption,
            color = colors.textSecondary,
        )

        Text(
            text = "${strings.updated} ${formatIsoTimestamp(ticket.updatedAt)}",
            style = KitTheme.type.caption,
            color = colors.textSecondary,
        )

        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(spacing.sm),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            KitButton(
                label = if (expanded) strings.hide else strings.view,
                onClick = onToggle,
                variant = KitButtonVariant.Outline,
                size = KitButtonSize.Sm,
                modifier = Modifier.testTag("support-ticket-view-${ticket.reference}"),
            )
            KitButton(
                label = strings.copyReference,
                onClick = onCopyReference,
                variant = KitButtonVariant.Text,
                size = KitButtonSize.Sm,
                modifier = Modifier.testTag("support-copy-reference-${ticket.reference}"),
            )
        }

        KitButton(
            label = strings.escalate,
            onClick = onOpenGrievance,
            variant = KitButtonVariant.Text,
            size = KitButtonSize.Sm,
            modifier = Modifier.testTag("support-ticket-escalate-${ticket.reference}"),
        )

        if (expanded) {
            KitDivider()
            TicketDetailSection(
                state = state,
                detail = state.detail?.takeIf { it.reference == ticket.reference },
                strings = strings,
                lang = lang,
                onRetry = onRetryDetail,
                onRemarkTextChange = onRemarkTextChange,
                onSubmitRemark = onSubmitRemark,
            )
        }
    }
}

@Composable
private fun TicketDetailSection(
    state: SupportUiState,
    detail: AppGetSupportTicketResponse?,
    strings: SupportMessageSet,
    lang: String,
    onRetry: () -> Unit,
    onRemarkTextChange: (String) -> Unit,
    onSubmitRemark: () -> Unit,
) {
    val colors = KitTheme.colors
    val spacing = KitTheme.spacing

    when {
        state.detailError != null -> {
            KitErrorState(
                title = strings.unavailable,
                message = state.detailError,
                retryLabel = strings.retry,
                onRetry = onRetry,
                modifier = Modifier.testTag("support-detail-error"),
            )
        }
        state.loadingDetail || detail == null -> {
            Box(modifier = Modifier.testTag("support-detail-loading")) {
                KitSkeletonCard()
            }
        }
        else -> {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("support-ticket-detail"),
                verticalArrangement = Arrangement.spacedBy(spacing.md),
            ) {
                Text(
                    text = detail.description,
                    style = KitTheme.type.body,
                    color = colors.textPrimary,
                )

                detail.transactionSnapshot()?.let { snap ->
                    TransactionSnapshotSection(snapshot = snap, strings = strings, lang = lang)
                }

                Text(
                    text = strings.remarks,
                    style = KitTheme.type.body,
                    fontWeight = FontWeight.SemiBold,
                    color = colors.textPrimary,
                )

                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("support-remarks-thread"),
                    verticalArrangement = Arrangement.spacedBy(spacing.sm),
                ) {
                    if (detail.remarks.isEmpty()) {
                        Text(
                            text = strings.noRemarks,
                            style = KitTheme.type.small,
                            color = colors.textSecondary,
                        )
                    } else {
                        detail.remarks.forEach { remark ->
                            val author = when (remark.authorKind) {
                                AppGetSupportTicketResponseRemarksItemAuthorKind.AGENT -> strings.agent
                                AppGetSupportTicketResponseRemarksItemAuthorKind.STAFF ->
                                    remark.staffName?.takeIf(String::isNotBlank) ?: strings.staff
                            }
                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .testTag("support-remark-${remark.id}"),
                                verticalArrangement = Arrangement.spacedBy(2.dp),
                            ) {
                                Text(
                                    text = "$author · ${formatIsoTimestamp(remark.createdAt)}",
                                    style = KitTheme.type.caption,
                                    color = colors.textSecondary,
                                )
                                Text(
                                    text = remark.text,
                                    style = KitTheme.type.body,
                                    color = colors.textPrimary,
                                )
                            }
                        }
                    }
                }

                if (detail.status != AppGetSupportTicketResponseStatus.RESOLVED) {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("support-remark-form"),
                        verticalArrangement = Arrangement.spacedBy(spacing.sm),
                    ) {
                        KitTextField(
                            value = state.remarkText,
                            onValueChange = onRemarkTextChange,
                            label = strings.remark,
                            error = state.remarkFieldError,
                            enabled = !state.addingRemark,
                            singleLine = false,
                            minLines = 2,
                            maxLines = 4,
                            modifier = Modifier.testTag("support-remark-input"),
                        )
                        KitButton(
                            label = if (state.addingRemark) strings.addingRemark else strings.addRemark,
                            onClick = onSubmitRemark,
                            enabled = !state.addingRemark,
                            loading = state.addingRemark,
                            variant = KitButtonVariant.Primary,
                            size = KitButtonSize.Sm,
                            modifier = Modifier.testTag("support-remark-submit"),
                        )
                    }
                }

                state.remarkError?.let { err ->
                    KitAlertBanner(
                        severity = KitAlertSeverity.Error,
                        message = err,
                        modifier = Modifier.testTag("support-remark-error"),
                    )
                }
            }
        }
    }
}

@Composable
private fun SupportContactCard(
    agentCode: String?,
    dashStrings: DashboardMessageSet,
    onCopyAgentCode: (String) -> Unit,
) {
    val colors = KitTheme.colors
    val spacing = KitTheme.spacing
    KitCard(
        modifier = Modifier
            .fillMaxWidth()
            .testTag("support-contact-card"),
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(spacing.xs),
        ) {
            Icon(
                imageVector = Icons.Filled.Info,
                contentDescription = null,
                tint = colors.primary,
                modifier = Modifier.size(18.dp),
            )
            Text(
                text = dashStrings.supportTitle,
                style = KitTheme.type.sectionTitle,
                color = colors.textPrimary,
                modifier = Modifier.semantics { heading() },
            )
        }
        KitDivider()
        KitKeyValueList(
            rows = buildList {
                agentCode?.let { add(KitKeyValueRow(dashStrings.agentCodeLabel, it)) }
                add(KitKeyValueRow(dashStrings.supportHoursLabel, dashStrings.supportHoursValue))
            },
        )
        Text(
            text = dashStrings.supportTip,
            style = KitTheme.type.caption,
            color = colors.textSecondary,
        )
        Text(
            text = dashStrings.supportClosureNote,
            style = KitTheme.type.caption,
            color = colors.textSecondary,
            modifier = Modifier.testTag("support-closure-note"),
        )
        if (!agentCode.isNullOrBlank()) {
            KitButton(
                label = dashStrings.copyAgentCode,
                onClick = { onCopyAgentCode(agentCode) },
                variant = KitButtonVariant.Outline,
                size = KitButtonSize.Sm,
                modifier = Modifier.testTag("support-copy-agent-code"),
            )
        }
    }
}
