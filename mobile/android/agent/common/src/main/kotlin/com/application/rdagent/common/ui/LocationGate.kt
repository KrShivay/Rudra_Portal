package com.application.rdagent.common.ui

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.systemBarsPadding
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
import androidx.core.content.ContextCompat
import androidx.core.location.LocationManagerCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import dev.rd.kit.core.http.GeoFix
import dev.rd.kit.ui.components.KitAlertBanner
import dev.rd.kit.ui.components.KitAlertSeverity
import dev.rd.kit.ui.components.KitButton
import dev.rd.kit.ui.components.KitButtonVariant
import dev.rd.kit.ui.components.KitModalDialog
import dev.rd.kit.ui.theme.KitTheme
import kotlin.math.roundToInt
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch

enum class LocationGateStatus {
    READY,
    PERMISSION_REQUIRED,
    GPS_DISABLED,
    ACQUIRING_FIX,
    FIX_UNAVAILABLE,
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

@SuppressLint("MissingPermission")
fun lastKnownGeoFix(
    context: Context,
    maxAgeMs: Long = Long.MAX_VALUE,
    clock: () -> Long = System::currentTimeMillis,
): GeoFix? {
    if (!hasLocationPermission(context) || !isDeviceLocationEnabled(context)) return null
    val locationManager = context.getSystemService(Context.LOCATION_SERVICE) as? LocationManager
        ?: return null
    val fine = ContextCompat.checkSelfPermission(
        context,
        Manifest.permission.ACCESS_FINE_LOCATION,
    ) == PackageManager.PERMISSION_GRANTED
    val providers = buildList {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) add(LocationManager.FUSED_PROVIDER)
        add(LocationManager.GPS_PROVIDER)
        add(LocationManager.NETWORK_PROVIDER)
        add(LocationManager.PASSIVE_PROVIDER)
    }
    var best: Location? = null
    for (provider in providers) {
        val loc = runCatching { locationManager.getLastKnownLocation(provider) }.getOrNull() ?: continue
        if (best == null || loc.time > best.time) best = loc
    }
    val fix = best ?: return null
    if (maxAgeMs < Long.MAX_VALUE) {
        val ageMs = (clock() - fix.time).coerceAtLeast(0L)
        if (ageMs > maxAgeMs) return null
    }
    val isMock = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        fix.isMock
    } else {
        @Suppress("DEPRECATION")
        fix.isFromMockProvider
    }
    return GeoFix(
        latitude = fix.latitude,
        longitude = fix.longitude,
        accuracyM = fix.accuracy.roundToInt().coerceAtLeast(0),
        fixAtEpochMs = fix.time,
        precision = if (fine) "precise" else "approximate",
        mock = isMock,
    )
}

/**
 * App-wide blocking location gate for signed-in screens.
 * Requires permission, enabled location services, AND a fresh age-checked location fix.
 * Actively acquires a fix on cold start/resume and keeps refreshing while in the foreground.
 */
@Composable
fun AppLocationGate(
    strings: AgentMessageSet = rememberAgentStrings(),
    statusProvider: ((Context) -> LocationGateStatus)? = null,
    coordinator: LocationFixCoordinator = LocationFixCoordinator.shared,
    content: @Composable () -> Unit,
) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val scope = rememberCoroutineScope()

    if (statusProvider != null) {
        val currentStatusProvider by rememberUpdatedState(statusProvider)
        var status by remember { mutableStateOf(currentStatusProvider(context)) }
        val launcher = rememberLauncherForActivityResult(
            contract = ActivityResultContracts.RequestMultiplePermissions(),
        ) {
            status = currentStatusProvider(context)
        }
        DisposableEffect(lifecycleOwner, context) {
            val observer = LifecycleEventObserver { _, event ->
                if (event == Lifecycle.Event.ON_RESUME) {
                    status = currentStatusProvider(context)
                }
            }
            lifecycleOwner.lifecycle.addObserver(observer)
            onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
        }
        if (status == LocationGateStatus.READY) {
            content()
            return
        }
        LocationGateBlockingContent(
            status = status,
            strings = strings,
            onRetry = {
                if (status == LocationGateStatus.PERMISSION_REQUIRED) {
                    launcher.launch(LOCATION_PERMISSIONS)
                } else {
                    status = currentStatusProvider(context)
                }
            },
            onOpenSettings = {
                if (status == LocationGateStatus.PERMISSION_REQUIRED) {
                    openAppPermissionSettings(context)
                } else {
                    openLocationSourceSettings(context)
                }
            },
        )
        return
    }

    val gateState by coordinator.state.collectAsState()
    var resumeTick by remember { mutableIntStateOf(0) }

    val launcher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestMultiplePermissions(),
    ) {
        scope.launch { coordinator.ensureFreshFix(context) }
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
        coordinator.ensureFreshFix(context)
        val pollMs = coordinator.refreshIntervalMs.coerceAtLeast(1_000L)
        while (isActive) {
            delay(pollMs)
            coordinator.refreshIfNeeded(context)
        }
    }

    val status = gateState.status
    if (status == LocationGateStatus.READY && gateState.fix != null && coordinator.isFixFresh(gateState.fix!!)) {
        content()
        return
    }

    val effectiveStatus = if (status == LocationGateStatus.READY) {
        LocationGateStatus.ACQUIRING_FIX
    } else {
        status
    }
    LocationGateBlockingContent(
        status = effectiveStatus,
        strings = strings,
        onRetry = {
            if (effectiveStatus == LocationGateStatus.PERMISSION_REQUIRED) {
                launcher.launch(LOCATION_PERMISSIONS)
            } else {
                scope.launch { coordinator.ensureFreshFix(context, forceRefresh = true) }
            }
        },
        onOpenSettings = {
            if (effectiveStatus == LocationGateStatus.PERMISSION_REQUIRED) {
                openAppPermissionSettings(context)
            } else {
                openLocationSourceSettings(context)
            }
        },
    )
}

@Composable
private fun LocationGateBlockingContent(
    status: LocationGateStatus,
    strings: AgentMessageSet,
    onRetry: () -> Unit,
    onOpenSettings: () -> Unit,
) {
    val colors = KitTheme.colors
    val spacing = KitTheme.spacing
    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.background)
            .systemBarsPadding()
            .padding(spacing.lg)
            .testTag("location-gate"),
        verticalArrangement = Arrangement.spacedBy(spacing.md),
    ) {
        val title = when (status) {
            LocationGateStatus.PERMISSION_REQUIRED -> strings.locationGateTitle
            LocationGateStatus.GPS_DISABLED -> strings.locationGpsTitle
            LocationGateStatus.ACQUIRING_FIX -> strings.locationAcquiringTitle
            LocationGateStatus.FIX_UNAVAILABLE -> strings.locationUnavailableTitle
            LocationGateStatus.READY -> strings.locationAcquiringTitle
        }
        val body = when (status) {
            LocationGateStatus.PERMISSION_REQUIRED -> strings.locationGatePermissionBody
            LocationGateStatus.GPS_DISABLED -> strings.locationGateGpsBody
            LocationGateStatus.ACQUIRING_FIX -> strings.locationAcquiringBody
            LocationGateStatus.FIX_UNAVAILABLE -> strings.locationUnavailableBody
            LocationGateStatus.READY -> strings.locationAcquiringBody
        }
        Text(
            text = title,
            style = KitTheme.type.sectionTitle,
            color = colors.textPrimary,
        )
        KitAlertBanner(
            severity = if (status == LocationGateStatus.ACQUIRING_FIX) {
                KitAlertSeverity.Info
            } else {
                KitAlertSeverity.Warning
            },
            message = body,
        )
        if (status == LocationGateStatus.ACQUIRING_FIX) {
            CircularProgressIndicator(
                modifier = Modifier.testTag("location-gate-acquiring"),
                color = colors.primary,
            )
        } else {
            KitButton(
                label = strings.locationRetry,
                onClick = onRetry,
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("location-gate-retry"),
            )
            KitButton(
                label = strings.locationOpenSettings,
                onClick = onOpenSettings,
                variant = KitButtonVariant.Outline,
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("location-gate-settings"),
            )
        }
    }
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
