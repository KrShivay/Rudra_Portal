package com.application.rdagent.common

import androidx.navigation.NavController
import androidx.navigation.NavBackStackEntry

private const val completedServiceKey = "agent.completedService"

/** Pops the contiguous service branch in the flat app graph, preserving the underlying destination. */
fun NavController.openCompletedMoneyRoute(serviceId: String, route: String) {
    val current = currentBackStackEntry ?: return
    if (current.completedMoneyServiceId != null || current.destination.route?.startsWith("$serviceId/") != true) {
        return
    }
    while (previousBackStackEntry?.destination?.route?.startsWith("$serviceId/") == true) {
        if (!popBackStack()) break
    }
    val branchStart = currentDestination ?: return
    navigate(route) {
        popUpTo(branchStart.id) { inclusive = true }
    }
    currentBackStackEntry?.savedStateHandle?.set(completedServiceKey, serviceId)
}

/** Persisted on the completion entry, including when the receipt belongs to another module. */
val NavBackStackEntry.completedMoneyServiceId: String?
    get() = savedStateHandle[completedServiceKey]

fun NavController.restartCompletedMoneyRoute(serviceId: String, startRoute: String, reset: () -> Unit) {
    val current = currentBackStackEntry ?: return
    if (current.completedMoneyServiceId != serviceId) return
    reset()
    navigate(startRoute) {
        popUpTo(current.destination.id) { inclusive = true }
    }
}
