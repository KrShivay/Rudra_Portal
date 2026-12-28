package com.application.rdagent

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import com.application.rdagent.common.ui.AgentOutcomeDialog
import com.application.rdagent.common.ui.ReceiptStatus

/** APP-20: tells the agent once that a saved payment could not be read. Nothing is resent. */
@Composable
internal fun UnreadablePaymentNotice(isNeeded: () -> Boolean, onAcknowledge: () -> Unit) {
    var visible by remember { mutableStateOf(isNeeded()) }
    if (!visible) return
    val strings = rememberAppStrings()
    AgentOutcomeDialog(
        status = ReceiptStatus.PENDING,
        title = strings.unreadablePaymentTitle,
        message = strings.unreadablePaymentBody,
        onClose = {
            onAcknowledge()
            visible = false
        },
    )
}
