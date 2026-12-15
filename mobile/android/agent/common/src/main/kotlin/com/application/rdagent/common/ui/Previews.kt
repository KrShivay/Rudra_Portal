package com.application.rdagent.common.ui

import androidx.compose.runtime.Composable
import androidx.compose.ui.tooling.preview.Preview
import dev.rd.kit.ui.theme.KitTheme

private const val PREVIEW_TIME_MILLIS = 1765432200000L

private val previewReceipt = ReceiptModel(
    title = "Recharge receipt",
    status = ReceiptStatus.SUCCESS,
    amountPaise = 29900L,
    rows = listOf(
        ReceiptRow("operator", "Operator", "Airtel"),
        ReceiptRow("mobile", "Mobile number", "9876543210"),
        ReceiptRow("aadhaar_masked", "Aadhaar", "XXXX XXXX 1234"),
    ),
    reference = "OPR-982144",
    occurredAtMillis = PREVIEW_TIME_MILLIS,
    message = "Recharge successful.",
)

private val previewReportRows = listOf(
    ReportRow(
        id = "txn-1",
        title = "Airtel Prepaid Recharge",
        subtitle = "9876543210",
        amountPaise = 29900L,
        status = ReceiptStatus.SUCCESS,
        occurredAtMillis = PREVIEW_TIME_MILLIS,
        reference = "OPR-982144",
    ),
    ReportRow(
        id = "txn-2",
        title = "Electricity Bill",
        subtitle = "Consumer 1002938475",
        amountPaise = 124550L,
        status = ReceiptStatus.PENDING,
        occurredAtMillis = PREVIEW_TIME_MILLIS - 3_600_000L,
        reference = "BBPS-442100",
    ),
)

@Preview(showBackground = true)
@Composable
private fun TpinSheetPreview() {
    KitTheme {
        TpinSheet(
            title = AgentStrings.tpinTitle,
            amountPaise = 12345650L,
            error = null,
            attemptsLeft = 3,
            busy = false,
            onSubmit = {},
            onDismiss = {},
        )
    }
}

@Preview(showBackground = true)
@Composable
private fun ReceiptScreenPreview() {
    KitTheme {
        ReceiptScreen(
            receipt = previewReceipt,
            onShare = {},
            onInvoice = {},
            onDone = {},
        )
    }
}

@Preview(showBackground = true)
@Composable
private fun ReportListPreview() {
    KitTheme {
        ReportList(
            rows = previewReportRows,
            loading = false,
            error = null,
            endReached = false,
            onRetry = {},
            onLoadMore = {},
            onRowClick = {},
            onInvoice = {},
        )
    }
}

@Preview(showBackground = true)
@Composable
private fun AgentOutcomeSuccessPreview() {
    KitTheme {
        AgentOutcomeDialog(
            status = ReceiptStatus.SUCCESS,
            title = "Payment completed",
            message = "Your recharge of ₹299.00 succeeded.",
            onClose = {},
        )
    }
}

@Preview(showBackground = true)
@Composable
private fun AgentOutcomeFailedPreview() {
    KitTheme {
        AgentOutcomeDialog(
            status = ReceiptStatus.FAILED,
            title = "Payment failed",
            message = "Operator declined the request. No amount was deducted.",
            onClose = {},
            support = SupportDetails(
                agentCode = "AG-1042",
                requestId = "req_01J9XYZ",
                occurredAtMillis = PREVIEW_TIME_MILLIS,
                appVersionLabel = "App 1.0.0 (1)",
            ),
        )
    }
}
