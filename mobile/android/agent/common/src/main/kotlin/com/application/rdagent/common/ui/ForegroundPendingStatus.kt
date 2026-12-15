package com.application.rdagent.common.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.rememberUpdatedState
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import com.application.rdagent.common.money.PendingStatusPoller

/** Mount for the visible pending destination and share [poller] with its manual Check status action. */
@Composable
fun ForegroundPendingStatus(
    poller: PendingStatusPoller,
    enabled: Boolean = true,
    check: suspend () -> Boolean,
) {
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    val latestCheck = rememberUpdatedState(check)
    LaunchedEffect(lifecycle, poller, enabled) {
        if (enabled) {
            lifecycle.repeatOnLifecycle(Lifecycle.State.RESUMED) {
                poller.poll { latestCheck.value() }
            }
        }
    }
}
