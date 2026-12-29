package com.application.rdagent.common.ui

import androidx.activity.compose.BackHandler
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.application.rdagent.common.AgentNavigator
import dev.rd.kit.ui.components.KitButtonVariant
import dev.rd.kit.ui.components.KitModalDialog
import dev.rd.kit.ui.theme.KitTheme

sealed interface AgentLeavePolicy {
    val explanation: String

    data class Block(override val explanation: String) : AgentLeavePolicy
    data class Confirm(override val explanation: String) : AgentLeavePolicy
}

/** Mount once in a destination and route toolbar Back through [AgentNavigator.back]. */
@Composable
fun AgentLeaveGuard(navigator: AgentNavigator, policy: AgentLeavePolicy?) {
    val owner = LocalLifecycleOwner.current
    val strings = rememberAgentStrings()
    var prompt by remember(owner, policy) { mutableStateOf<(() -> Unit)?>(null) }

    if (policy != null) {
        DisposableEffect(owner, navigator, policy) {
            val unregister = navigator.registerLeaveGuard(owner) { leave -> prompt = leave }
            onDispose(unregister)
        }
    }
    BackHandler(enabled = policy != null) { navigator.back() }

    val leave = prompt
    if (policy != null && leave != null) {
        val confirm = policy is AgentLeavePolicy.Confirm
        val dismiss = { prompt = null }
        KitModalDialog(
            title = if (confirm) strings.leaveTitle else strings.leaveWaitTitle,
            onDismissRequest = dismiss,
            confirmLabel = if (confirm) strings.leave else strings.outcomeClose,
            onConfirm = {
                dismiss()
                if (confirm) leave()
            },
            dismissLabel = if (confirm) strings.stay else null,
            confirmVariant = if (confirm) KitButtonVariant.Danger else KitButtonVariant.Primary,
            dismissVariant = KitButtonVariant.Primary,
        ) {
            Text(text = policy.explanation, style = KitTheme.type.body, color = KitTheme.colors.textPrimary)
        }
    }
}
