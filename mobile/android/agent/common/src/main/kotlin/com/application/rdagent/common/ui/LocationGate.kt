package com.application.rdagent.common.ui

import android.Manifest
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.location.LocationManager
import android.net.Uri
import android.provider.Settings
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
import androidx.core.content.ContextCompat
import androidx.core.location.LocationManagerCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import dev.rd.kit.ui.components.KitAlertBanner
import dev.rd.kit.ui.components.KitAlertSeverity
import dev.rd.kit.ui.components.KitModalDialog
import dev.rd.kit.ui.theme.KitTheme

enum class LocationGateStatus {
    READY,
    PERMISSION_REQUIRED,
    GPS_DISABLED,
}

val LOCATION_PERMISSIONS: Array<String> = arrayOf(
    Manifest.permission.ACCESS_FINE_LOCATION,
    Manifest.permission.ACCESS_COARSE_LOCATION,
)

fun hasLocationPermission(context: Context): Boolean {
    val fine = ContextCompat.checkSelfPermission(
        context,
        Manifest.permission.ACCESS_FINE_LOCATION,
    ) == PackageManager.PERMISSION_GRANTED
    val coarse = ContextCompat.checkSelfPermission(
        context,
        Manifest.permission.ACCESS_COARSE_LOCATION,
    ) == PackageManager.PERMISSION_GRANTED
    return fine || coarse
}

fun isDeviceLocationEnabled(context: Context): Boolean {
    val locationManager = context.getSystemService(Context.LOCATION_SERVICE) as? LocationManager
        ?: return false
    return LocationManagerCompat.isLocationEnabled(locationManager)
}

fun evaluateLocationGate(context: Context): LocationGateStatus = when {
    !hasLocationPermission(context) -> LocationGateStatus.PERMISSION_REQUIRED
    !isDeviceLocationEnabled(context) -> LocationGateStatus.GPS_DISABLED
    else -> LocationGateStatus.READY
}

fun openLocationSourceSettings(context: Context) {
    val intent = Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS).apply {
        if (context !is Activity) addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    }
    context.startActivity(intent)
}

fun openAppPermissionSettings(context: Context) {
    val intent = Intent(
        Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
        Uri.fromParts("package", context.packageName, null),
    ).apply {
        if (context !is Activity) addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    }
    context.startActivity(intent)
}

/**
 * Gates a money submit action on location permission AND device location services being enabled.
 *
 * Does not block browsing; only checks when the returned callback is invoked. If either requirement
 * is missing, displays an explanatory [KitModalDialog] with "Allow" (runtime permission) or
 * "Open settings" (location source settings) and blocks [onProceed] until satisfied.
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
