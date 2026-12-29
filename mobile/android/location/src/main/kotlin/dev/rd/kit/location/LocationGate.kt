package dev.rd.kit.location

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
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.systemBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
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
import androidx.compose.ui.unit.dp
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

data class LocationGateStrings(
    val permissionTitle: String,
    val permissionBody: String,
    val gpsTitle: String,
    val gpsBody: String,
    val acquiringTitle: String,
    val acquiringBody: String,
    val unavailableTitle: String,
    val unavailableBody: String,
    val retryLabel: String,
    val allowLabel: String,
    val openSettingsLabel: String,
)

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
 * Shared blocking location gate: requires permission, enabled location services, AND a fresh
 * age-checked location fix before rendering [content].
 */
@Composable
fun KitLocationGate(
    strings: LocationGateStrings,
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
        // Several tries fit between the renewal age and the maximum age.
        val pollMs = (coordinator.refreshIntervalMs / 4).coerceAtLeast(1_000L)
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
fun LocationGateBlockingContent(
    status: LocationGateStatus,
    strings: LocationGateStrings,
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
            .verticalScroll(rememberScrollState())
            .padding(spacing.lg)
            .testTag("location-gate"),
        verticalArrangement = Arrangement.spacedBy(spacing.md),
    ) {
        val title = when (status) {
            LocationGateStatus.PERMISSION_REQUIRED -> strings.permissionTitle
            LocationGateStatus.GPS_DISABLED -> strings.gpsTitle
            LocationGateStatus.ACQUIRING_FIX -> strings.acquiringTitle
            LocationGateStatus.FIX_UNAVAILABLE -> strings.unavailableTitle
            LocationGateStatus.READY -> strings.acquiringTitle
        }
        val body = when (status) {
            LocationGateStatus.PERMISSION_REQUIRED -> strings.permissionBody
            LocationGateStatus.GPS_DISABLED -> strings.gpsBody
            LocationGateStatus.ACQUIRING_FIX -> strings.acquiringBody
            LocationGateStatus.FIX_UNAVAILABLE -> strings.unavailableBody
            LocationGateStatus.READY -> strings.acquiringBody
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
            val primaryLabel = if (status == LocationGateStatus.PERMISSION_REQUIRED) {
                strings.allowLabel
            } else {
                strings.retryLabel
            }
            KitButton(
                label = primaryLabel,
                onClick = onRetry,
                modifier = Modifier
                    .fillMaxWidth()
                    .defaultMinSize(minHeight = 48.dp)
                    .testTag("location-gate-retry"),
            )
            KitButton(
                label = strings.openSettingsLabel,
                onClick = onOpenSettings,
                variant = KitButtonVariant.Outline,
                modifier = Modifier
                    .fillMaxWidth()
                    .defaultMinSize(minHeight = 48.dp)
                    .testTag("location-gate-settings"),
            )
        }
    }
}
