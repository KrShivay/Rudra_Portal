package com.application.rdagent.dashboard

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.application.rdagent.common.api.generated.AppGetDeviceBookingResponse
import com.application.rdagent.common.api.generated.AppGetDeviceBookingResponseStatus
import com.application.rdagent.common.ui.MaskedBalance
import com.application.rdagent.common.ui.formatRupees
import dev.rd.kit.ui.components.KitAlertBanner
import dev.rd.kit.ui.components.KitAlertSeverity
import dev.rd.kit.ui.components.KitButton
import dev.rd.kit.ui.components.KitButtonVariant
import dev.rd.kit.ui.components.KitDivider
import dev.rd.kit.ui.components.KitErrorState
import dev.rd.kit.ui.components.KitKeyValueList
import dev.rd.kit.ui.components.KitKeyValueRow
import dev.rd.kit.ui.components.KitModalDialog
import dev.rd.kit.ui.components.KitSkeletonCard
import dev.rd.kit.ui.components.KitStatus
import dev.rd.kit.ui.components.KitStatusPill
import dev.rd.kit.ui.components.KitTextField
import dev.rd.kit.ui.theme.KitTheme

@Composable
fun DeviceBookingDialog(
    draft: DeviceBookingDraft,
    errors: DeviceBookingFieldErrors,
    problem: String?,
    submitting: Boolean,
    hasPendingKey: Boolean,
    walletAvailablePaise: Long?,
    walletLoading: Boolean,
    sessionLocked: Boolean,
    onRefreshWallet: () -> Unit,
    onQuantityChange: (Int) -> Unit,
    onFieldChange: (String, String) -> Unit,
    onSubmit: () -> Unit,
    onDismiss: () -> Unit,
) {
    val colors = KitTheme.colors
    val spacing = KitTheme.spacing
    val strings = rememberDeviceBookingStrings()

    KitModalDialog(
        title = strings.dialogTitleFormat.format(draft.model.name),
        onDismissRequest = { if (!submitting) onDismiss() },
        confirmLabel = if (submitting) {
            strings.submittingLabel
        } else if (hasPendingKey) {
            strings.retryWithTpinLabel
        } else {
            strings.continueToTpinLabel
        },
        onConfirm = { if (!submitting) onSubmit() },
        dismissLabel = strings.cancelLabel,
        onDismiss = if (submitting) null else onDismiss,
        scrollableContent = true,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .testTag("device-booking-dialog"),
            verticalArrangement = Arrangement.spacedBy(spacing.sm),
        ) {
            problem?.let { err ->
                KitAlertBanner(
                    severity = KitAlertSeverity.Error,
                    message = err,
                    modifier = Modifier.testTag("device-booking-problem"),
                )
            }

            Text(
                text = strings.quantityLabel,
                style = KitTheme.type.caption,
                color = colors.textSecondary,
            )
            LazyRow(
                horizontalArrangement = Arrangement.spacedBy(spacing.xs),
                modifier = Modifier.testTag("device-booking-quantity"),
            ) {
                items((1..10).toList(), key = { it }) { qty ->
                    KitButton(
                        label = qty.toString(),
                        onClick = { onQuantityChange(qty) },
                        variant = if (draft.quantity == qty) KitButtonVariant.Primary else KitButtonVariant.Outline,
                        enabled = !submitting,
                        modifier = Modifier
                            .heightIn(min = 48.dp)
                            .testTag("device-booking-qty-$qty"),
                    )
                }
            }

            KitDivider()
            Text(
                text = strings.deliveryAddressTitle,
                style = KitTheme.type.sectionTitle,
                color = colors.textPrimary,
                modifier = Modifier.semantics { heading() },
            )
            KitTextField(
                value = draft.recipient,
                onValueChange = { onFieldChange("recipient", it) },
                label = strings.recipientLabel,
                singleLine = true,
                error = errors.recipient,
                enabled = !submitting,
                modifier = Modifier.fillMaxWidth().testTag("device-booking-field-recipient"),
            )
            KitTextField(
                value = draft.line1,
                onValueChange = { onFieldChange("line1", it) },
                label = strings.line1Label,
                singleLine = true,
                error = errors.line1,
                enabled = !submitting,
                modifier = Modifier.fillMaxWidth().testTag("device-booking-field-line1"),
            )
            KitTextField(
                value = draft.line2,
                onValueChange = { onFieldChange("line2", it) },
                label = strings.line2Label,
                singleLine = true,
                enabled = !submitting,
                modifier = Modifier.fillMaxWidth().testTag("device-booking-field-line2"),
            )
            KitTextField(
                value = draft.city,
                onValueChange = { onFieldChange("city", it) },
                label = strings.cityLabel,
                singleLine = true,
                error = errors.city,
                enabled = !submitting,
                modifier = Modifier.fillMaxWidth().testTag("device-booking-field-city"),
            )
            KitTextField(
                value = draft.state,
                onValueChange = { onFieldChange("state", it) },
                label = strings.stateLabel,
                singleLine = true,
                error = errors.state,
                enabled = !submitting,
                modifier = Modifier.fillMaxWidth().testTag("device-booking-field-state"),
            )
            KitTextField(
                value = draft.postalCode,
                onValueChange = { value ->
                    onFieldChange("postalCode", value.filter { it.isDigit() }.take(6))
                },
                label = strings.postalCodeLabel,
                singleLine = true,
                error = errors.postalCode,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                enabled = !submitting,
                modifier = Modifier.fillMaxWidth().testTag("device-booking-field-postal-code"),
            )

            KitDivider()
            KitKeyValueList(
                rows = buildList {
                    add(KitKeyValueRow(strings.priceLabel, formatRupees(draft.model.price)))
                    if (draft.model.deposit > 0L) {
                        add(KitKeyValueRow(strings.depositLabel, formatRupees(draft.model.deposit)))
                    }
                    draft.model.subscription?.let { sub ->
                        add(KitKeyValueRow("${sub.name} (${sub.durationMonths}m)", formatRupees(sub.price)))
                    }
                    add(KitKeyValueRow(strings.gstLabel, formatRupees(draft.model.gst)))
                    add(KitKeyValueRow(strings.totalToPayLabel, formatRupees(draft.totalPaise)))
                },
            )
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = strings.walletBalanceLabel,
                    style = KitTheme.type.small,
                    color = colors.textSecondary,
                )
                MaskedBalance(
                    amountPaise = walletAvailablePaise,
                    onRefresh = onRefreshWallet,
                    loading = walletLoading,
                    sessionLocked = sessionLocked,
                    textStyle = KitTheme.type.bodyMedium,
                    modifier = Modifier.testTag("device-booking-wallet-balance"),
                )
            }
        }
    }
}

@Composable
fun DeviceBookingResultDialog(
    result: DeviceBookingResult,
    onCheckStatus: () -> Unit,
    onRetry: () -> Unit,
    onDismiss: () -> Unit,
) {
    val spacing = KitTheme.spacing
    val strings = rememberDeviceBookingStrings()
    val title = when (result.kind) {
        DeviceBookingOutcomeKind.SUCCESS -> strings.resultSuccessTitle
        DeviceBookingOutcomeKind.PENDING -> strings.resultPendingTitle
        DeviceBookingOutcomeKind.FAILED -> strings.resultFailedTitle
    }
    val severity = when (result.kind) {
        DeviceBookingOutcomeKind.SUCCESS -> KitAlertSeverity.Success
        DeviceBookingOutcomeKind.PENDING -> KitAlertSeverity.Warning
        DeviceBookingOutcomeKind.FAILED -> KitAlertSeverity.Error
    }

    KitModalDialog(
        title = title,
        onDismissRequest = onDismiss,
        confirmLabel = strings.closeLabel,
        onConfirm = onDismiss,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .testTag("device-booking-result"),
            verticalArrangement = Arrangement.spacedBy(spacing.sm),
        ) {
            val message = result.message ?: when (result.kind) {
                DeviceBookingOutcomeKind.SUCCESS -> result.booking?.let { "${it.quantity} × ${it.model.name}" } ?: title
                DeviceBookingOutcomeKind.PENDING -> strings.pendingBannerMessage
                DeviceBookingOutcomeKind.FAILED -> title
            }
            KitAlertBanner(severity = severity, message = message)
            result.booking?.let { booking ->
                KitKeyValueList(
                    rows = listOf(
                        KitKeyValueRow(strings.bookingIdLabel, booking.id),
                        KitKeyValueRow(strings.deviceLabel, "${booking.quantity} × ${booking.model.name}"),
                        KitKeyValueRow(strings.totalPaidLabel, formatRupees(booking.total)),
                        KitKeyValueRow(strings.statusLabel, deviceBookingStatusLabel(booking.status.name, strings)),
                    ),
                )
            }
            result.requestId?.let { reqId ->
                Text(
                    text = "Ref: $reqId",
                    style = KitTheme.type.caption,
                    color = KitTheme.colors.textSecondary,
                )
            }
            if (result.kind == DeviceBookingOutcomeKind.PENDING) {
                KitButton(
                    label = strings.pendingCheckStatusLabel,
                    onClick = onCheckStatus,
                    variant = KitButtonVariant.Outline,
                    modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp).testTag("device-booking-result-check"),
                )
                KitButton(
                    label = strings.retryWithTpinLabel,
                    onClick = onRetry,
                    variant = KitButtonVariant.Outline,
                    modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp).testTag("device-booking-result-retry"),
                )
            }
        }
    }
}

@Composable
fun DeviceBookingDetailDialog(
    bookingId: String,
    loading: Boolean,
    detail: AppGetDeviceBookingResponse?,
    error: UiError?,
    onRetry: () -> Unit,
    onDismiss: () -> Unit,
) {
    val colors = KitTheme.colors
    val spacing = KitTheme.spacing
    val strings = rememberDeviceBookingStrings()

    KitModalDialog(
        title = strings.detailsTitle,
        onDismissRequest = onDismiss,
        confirmLabel = strings.closeLabel,
        onConfirm = onDismiss,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .testTag("device-booking-detail"),
            verticalArrangement = Arrangement.spacedBy(spacing.sm),
        ) {
            when {
                error != null -> {
                    KitErrorState(
                        title = strings.detailsUnavailableTitle,
                        message = error.message,
                        retryLabel = strings.retryLabel,
                        onRetry = onRetry,
                        modifier = Modifier.testTag("device-booking-detail-error"),
                    )
                }
                loading || detail == null -> {
                    KitSkeletonCard()
                }
                else -> {
                    val statusTone = when (detail.status) {
                        AppGetDeviceBookingResponseStatus.DELIVERED,
                        AppGetDeviceBookingResponseStatus.BOOKED,
                        AppGetDeviceBookingResponseStatus.DISPATCHED,
                        -> KitStatus.Success
                        AppGetDeviceBookingResponseStatus.PENDING -> KitStatus.Pending
                        AppGetDeviceBookingResponseStatus.FAILED,
                        AppGetDeviceBookingResponseStatus.CANCELLED,
                        -> KitStatus.Failed
                        AppGetDeviceBookingResponseStatus.REFUNDED -> KitStatus.Neutral
                    }
                    KitStatusPill(
                        status = statusTone,
                        label = deviceBookingStatusLabel(detail.status.name, strings),
                    )
                    detail.payment.reason?.code?.let { reasonCode ->
                        KitAlertBanner(
                            severity = KitAlertSeverity.Error,
                            message = reasonCode.name,
                        )
                    }
                    val addressText = listOfNotNull(
                        detail.address.recipient,
                        detail.address.line1,
                        detail.address.line2?.takeIf { it.isNotBlank() },
                        "${detail.address.city}, ${detail.address.state} ${detail.address.postalCode}",
                    ).joinToString(", ")
                    KitKeyValueList(
                        rows = listOf(
                            KitKeyValueRow(strings.deviceLabel, "${detail.quantity} × ${detail.model.name}"),
                            KitKeyValueRow(strings.totalPaidLabel, formatRupees(detail.total)),
                            KitKeyValueRow(strings.bookingIdLabel, detail.id),
                            KitKeyValueRow(strings.courierLabel, detail.courier ?: "—"),
                            KitKeyValueRow(strings.trackingNumberLabel, detail.trackingNumber ?: "—"),
                            KitKeyValueRow(strings.deliveryAddressTitle, addressText),
                        ),
                    )
                    if (detail.events.isNotEmpty()) {
                        KitDivider()
                        Text(
                            text = strings.historyTitle,
                            style = KitTheme.type.sectionTitle,
                            color = colors.textPrimary,
                            modifier = Modifier.semantics { heading() },
                        )
                        detail.events.forEach { ev ->
                            Text(
                                text = "${deviceBookingStatusLabel(ev.status.name, strings)} · ${formatIstDateTimeSafe(ev.at)}",
                                style = KitTheme.type.caption,
                                color = colors.textSecondary,
                            )
                        }
                    }
                }
            }
        }
    }
}
