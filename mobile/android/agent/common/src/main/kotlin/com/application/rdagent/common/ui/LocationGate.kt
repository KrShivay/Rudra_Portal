package com.application.rdagent.common.ui

import android.content.Context
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import dev.rd.kit.core.http.GeoFix
import dev.rd.kit.location.LocationGateStrings
import dev.rd.kit.ui.components.KitAlertBanner
import dev.rd.kit.ui.components.KitAlertSeverity
import dev.rd.kit.ui.components.KitModalDialog
import dev.rd.kit.ui.theme.KitTheme

typealias LocationGateStatus = dev.rd.kit.location.LocationGateStatus

val LOCATION_PERMISSIONS: Array<String>
    get() = dev.rd.kit.location.LOCATION_PERMISSIONS

fun hasLocationPermission(context: Context): Boolean =
    dev.rd.kit.location.hasLocationPermission(context)

fun isDeviceLocationEnabled(context: Context): Boolean =
    dev.rd.kit.location.isDeviceLocationEnabled(context)

fun evaluateLocationGate(context: Context): LocationGateStatus =
    dev.rd.kit.location.evaluateLocationGate(context)

fun openLocationSourceSettings(context: Context) =
    dev.rd.kit.location.openLocationSourceSettings(context)

fun openAppPermissionSettings(context: Context) =
    dev.rd.kit.location.openAppPermissionSettings(context)

fun lastKnownGeoFix(
    context: Context,
    maxAgeMs: Long = Long.MAX_VALUE,
    clock: () -> Long = System::currentTimeMillis,
): GeoFix? = dev.rd.kit.location.lastKnownGeoFix(context, maxAgeMs, clock)

@Composable
fun AppLocationGate(
    strings: AgentMessageSet = rememberAgentStrings(),
    statusProvider: ((Context) -> LocationGateStatus)? = null,
    coordinator: LocationFixCoordinator = LocationFixCoordinator.shared,
    content: @Composable () -> Unit,
) {
    dev.rd.kit.location.KitLocationGate(
        strings = LocationGateStrings(
            permissionTitle = strings.locationGateTitle,
            permissionBody = strings.locationGatePermissionBody,
            gpsTitle = strings.locationGpsTitle,
            gpsBody = strings.locationGateGpsBody,
            acquiringTitle = strings.locationAcquiringTitle,
            acquiringBody = strings.locationAcquiringBody,
            unavailableTitle = strings.locationUnavailableTitle,
            unavailableBody = strings.locationUnavailableBody,
            retryLabel = strings.locationRetry,
            allowLabel = strings.locationRetry,
            openSettingsLabel = strings.locationOpenSettings,
        ),
        statusProvider = statusProvider,
        coordinator = coordinator,
        content = content,
    )
}

/**
 * Gates a money submit action on location permission AND device location services being enabled.
 */
@Composable
fun rememberLocationSubmitGate(
    strings: AgentMessageSet = rememberAgentStrings(),
    statusProvider: (Context) -> LocationGateStatus = ::evaluateLocationGate,
    onProceed: () -> Unit,
): () -> Unit {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val currentProceed by rememberUpdatedState(onProceed)
    val currentStatusProvider by rememberUpdatedState(statusProvider)

    var dialogStatus by remember { mutableStateOf<LocationGateStatus?>(null) }
    var deniedOnce by remember { mutableStateOf(false) }

    val launcher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestMultiplePermissions(),
    ) {
        val next = currentStatusProvider(context)
        if (next == LocationGateStatus.READY) {
            dialogStatus = null
            deniedOnce = false
            currentProceed()
        } else {
            deniedOnce = true
            dialogStatus = next
        }
    }

    DisposableEffect(lifecycleOwner, context) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME && dialogStatus != null) {
                val next = currentStatusProvider(context)
                if (next == LocationGateStatus.READY) {
                    dialogStatus = null
                    deniedOnce = false
                    currentProceed()
                } else {
                    dialogStatus = next
                }
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }

    val status = dialogStatus
    if (status != null) {
        val isPermissionMissing = status == LocationGateStatus.PERMISSION_REQUIRED
        val title = if (isPermissionMissing) {
            strings.locationSubmitPermissionTitle
        } else {
            strings.locationGpsTitle
        }
        val body = if (isPermissionMissing) {
            strings.locationSubmitPermissionBody
        } else {
            strings.locationGpsBody
        }
        val confirmLabel = when {
            isPermissionMissing && deniedOnce -> strings.locationRetry
            isPermissionMissing -> strings.locationAllow
            else -> strings.locationOpenSettings
        }

        KitModalDialog(
            title = title,
            onDismissRequest = { dialogStatus = null },
            confirmLabel = confirmLabel,
            onConfirm = {
                if (isPermissionMissing) {
                    launcher.launch(LOCATION_PERMISSIONS)
                } else {
                    openLocationSourceSettings(context)
                }
            },
            dismissLabel = strings.locationCancel,
            onDismiss = { dialogStatus = null },
            dismissible = false,
            modifier = Modifier.testTag("location-gate-dialog"),
        ) {
            Text(
                text = body,
                style = KitTheme.type.body,
                color = KitTheme.colors.textSecondary,
            )
            if (isPermissionMissing && deniedOnce) {
                KitAlertBanner(
                    severity = KitAlertSeverity.Warning,
                    message = strings.locationSubmitDeniedBody,
                    modifier = Modifier.testTag("location-gate-denied-banner"),
                )
            }
        }
    }

    return {
        val current = currentStatusProvider(context)
        if (current == LocationGateStatus.READY) {
            dialogStatus = null
            currentProceed()
        } else {
            dialogStatus = current
        }
    }
}
