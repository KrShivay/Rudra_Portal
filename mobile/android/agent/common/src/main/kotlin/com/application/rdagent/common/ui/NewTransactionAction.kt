package com.application.rdagent.common.ui

import androidx.compose.runtime.Composable
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.navigation.NavBackStackEntry
import com.application.rdagent.common.AgentNavigator
import com.application.rdagent.common.completedMoneyServiceId

/** Pass the returned action to [ReceiptScreen]. Historical receipts get the normal Done action. */
@Composable
fun newTransactionAction(navigator: AgentNavigator, reset: (serviceId: String) -> Unit): (() -> Unit)? {
    val entry = LocalLifecycleOwner.current as? NavBackStackEntry
    val serviceId = entry?.completedMoneyServiceId ?: return null
    return { navigator.newTransaction(serviceId) { reset(serviceId) } }
}
