package com.application.rdagent.signin

import android.content.Context
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.application.rdagent.common.ui.AgentMessageSet
import com.application.rdagent.common.ui.LOCATION_PERMISSIONS
import com.application.rdagent.common.ui.LocationFixCoordinator
import com.application.rdagent.common.ui.LocationGateStatus
import com.application.rdagent.common.ui.openAppPermissionSettings
import com.application.rdagent.common.ui.openLocationSourceSettings
import com.application.rdagent.common.ui.rememberAgentStrings
import dev.rd.kit.ui.components.KitAlertBanner
import dev.rd.kit.ui.components.KitAlertSeverity
import dev.rd.kit.ui.components.KitModalDialog
import dev.rd.kit.ui.theme.KitTheme
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch

/**
 * Blocking location gate on sign-in: requires location permission, enabled device location
 * services, AND a fresh age-checked fix before the user can sign in.
 */
@Composable
fun SignInLocationPrompt(
    strings: AgentMessageSet = rememberAgentStrings(),
    statusProvider: ((Context) -> LocationGateStatus)? = null,
    coordinator: LocationFixCoordinator = LocationFixCoordinator.shared,
) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val scope = rememberCoroutineScope()

    var refused by remember { mutableStateOf(false) }

    val status: LocationGateStatus
    val onRetryAction: () -> Unit
    val onSettingsAction: () -> Unit

    if (statusProvider != null) {
        val currentStatusProvider by rememberUpdatedState(statusProvider)
        var legacyStatus by remember { mutableStateOf(currentStatusProvider(context)) }
        val launcher = rememberLauncherForActivityResult(
            contract = ActivityResultContracts.RequestMultiplePermissions(),
        ) {
            val next = currentStatusProvider(context)
            legacyStatus = next
            refused = next == LocationGateStatus.PERMISSION_REQUIRED
        }
        DisposableEffect(lifecycleOwner, context) {
            val observer = LifecycleEventObserver { _, event ->
                if (event == Lifecycle.Event.ON_RESUME) {
                    val next = currentStatusProvider(context)
                    legacyStatus = next
                    if (next != LocationGateStatus.PERMISSION_REQUIRED) refused = false
                }
            }
            lifecycleOwner.lifecycle.addObserver(observer)
            onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
        }
        status = legacyStatus
        onRetryAction = {
            if (legacyStatus == LocationGateStatus.PERMISSION_REQUIRED) {
                launcher.launch(LOCATION_PERMISSIONS)
            } else {
                legacyStatus = currentStatusProvider(context)
            }
        }
        onSettingsAction = {
            if (legacyStatus == LocationGateStatus.PERMISSION_REQUIRED) {
                openAppPermissionSettings(context)
            } else {
                openLocationSourceSettings(context)
            }
        }
    } else {
        val gateState by coordinator.state.collectAsState()
        var resumeTick by remember { mutableIntStateOf(0) }
        val launcher = rememberLauncherForActivityResult(
            contract = ActivityResultContracts.RequestMultiplePermissions(),
        ) {
            scope.launch {
                val next = coordinator.ensureFreshFix(context)
                refused = next.status == LocationGateStatus.PERMISSION_REQUIRED
            }
        }
        DisposableEffect(lifecycleOwner, context, coordinator) {
            val observer = LifecycleEventObserver { _, event ->
                if (event == Lifecycle.Event.ON_RESUME) {
                    resumeTick++
                }
            }
            lifecycleOwner.lifecycle.addObserver(observer)
            onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
        }
        LaunchedEffect(context, coordinator, resumeTick) {
            val initial = coordinator.ensureFreshFix(context)
            if (initial.status != LocationGateStatus.PERMISSION_REQUIRED) refused = false
            val pollMs = coordinator.refreshIntervalMs.coerceAtLeast(1_000L)
            while (isActive) {
                delay(pollMs)
                coordinator.refreshIfNeeded(context)
            }
        }
        val currentFix = gateState.fix
        status = if (gateState.status == LocationGateStatus.READY && currentFix != null && coordinator.isFixFresh(currentFix)) {
            LocationGateStatus.READY
        } else if (gateState.status == LocationGateStatus.READY) {
            LocationGateStatus.ACQUIRING_FIX
        } else {
            gateState.status
        }
        onRetryAction = {
            if (status == LocationGateStatus.PERMISSION_REQUIRED) {
                launcher.launch(LOCATION_PERMISSIONS)
            } else {
                scope.launch { coordinator.ensureFreshFix(context, forceRefresh = true) }
            }
        }
        onSettingsAction = {
            if (status == LocationGateStatus.PERMISSION_REQUIRED) {
                openAppPermissionSettings(context)
            } else {
                openLocationSourceSettings(context)
            }
        }
    }

    if (status == LocationGateStatus.READY) return

    val isPermissionMissing = status == LocationGateStatus.PERMISSION_REQUIRED
    val isAcquiring = status == LocationGateStatus.ACQUIRING_FIX
    val title = when (status) {
        LocationGateStatus.PERMISSION_REQUIRED -> if (refused) strings.signInLocationRefusedTitle else strings.signInLocationTitle
        LocationGateStatus.GPS_DISABLED -> strings.locationGpsTitle
        LocationGateStatus.ACQUIRING_FIX -> strings.locationAcquiringTitle
        LocationGateStatus.FIX_UNAVAILABLE -> strings.locationUnavailableTitle
        LocationGateStatus.READY -> strings.locationAcquiringTitle
    }
    val body = when (status) {
        LocationGateStatus.PERMISSION_REQUIRED -> strings.signInLocationBody
        LocationGateStatus.GPS_DISABLED -> strings.locationGpsBody
        LocationGateStatus.ACQUIRING_FIX -> strings.locationAcquiringBody
        LocationGateStatus.FIX_UNAVAILABLE -> strings.locationUnavailableBody
        LocationGateStatus.READY -> strings.locationAcquiringBody
    }

    KitModalDialog(
        title = title,
        onDismissRequest = {},
        confirmLabel = when {
            isAcquiring -> strings.locationRetry
            isPermissionMissing && !refused -> strings.locationAllow
            isPermissionMissing -> strings.locationRetry
            status == LocationGateStatus.FIX_UNAVAILABLE -> strings.locationRetry
            else -> strings.locationOpenSettings
        },
        onConfirm = {
            if (status == LocationGateStatus.GPS_DISABLED) {
                onSettingsAction()
            } else {
                onRetryAction()
            }
        },
        dismissLabel = when {
            isAcquiring -> null
            status == LocationGateStatus.GPS_DISABLED -> strings.locationRetry
            status == LocationGateStatus.FIX_UNAVAILABLE -> strings.locationOpenSettings
            isPermissionMissing && refused -> strings.locationOpenSettings
            else -> null
        },
        onDismiss = when {
            isAcquiring -> null
            status == LocationGateStatus.GPS_DISABLED -> onRetryAction
            status == LocationGateStatus.FIX_UNAVAILABLE -> onSettingsAction
            isPermissionMissing && refused -> onSettingsAction
            else -> null
        },
        dismissible = false,
        modifier = Modifier.testTag("signin-location-dialog"),
    ) {
        Text(
            text = body,
            style = KitTheme.type.body,
            color = KitTheme.colors.textSecondary,
        )
        if (isAcquiring) {
            CircularProgressIndicator(
                modifier = Modifier.testTag("signin-location-acquiring"),
                color = KitTheme.colors.primary,
            )
        }
        if (isPermissionMissing && refused) {
            KitAlertBanner(
                severity = KitAlertSeverity.Warning,
                message = strings.signInLocationRefusedBody,
                modifier = Modifier.testTag("signin-location-refused-banner"),
            )
        }
    }
}
