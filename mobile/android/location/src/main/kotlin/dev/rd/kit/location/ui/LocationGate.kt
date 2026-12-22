package dev.rd.kit.location.ui

import android.Manifest
import android.app.Activity
import android.content.Context
import android.content.ContextWrapper
import android.content.Intent
import android.net.Uri
import android.provider.Settings
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.IntentSenderRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.google.android.gms.common.api.ResolvableApiException
import com.google.android.gms.location.LocationRequest as GmsLocationRequest
import com.google.android.gms.location.LocationServices
import com.google.android.gms.location.LocationSettingsRequest
import com.google.android.gms.location.Priority
import dev.rd.kit.location.AndroidLocationProvider
import dev.rd.kit.location.LocationDisclosureConfig
import dev.rd.kit.location.LocationKit
import dev.rd.kit.location.LocationProvider
import dev.rd.kit.location.LocationRequest
import dev.rd.kit.location.LocationResult
import dev.rd.kit.location.LocationStrings
import dev.rd.kit.location.PermissionStatus
import dev.rd.kit.ui.components.KitAlertBanner
import dev.rd.kit.ui.components.KitAlertSeverity
import dev.rd.kit.ui.components.KitButton
import dev.rd.kit.ui.components.KitButtonSize
import dev.rd.kit.ui.components.KitButtonVariant
import dev.rd.kit.ui.components.KitErrorState
import dev.rd.kit.ui.theme.KitTheme

internal sealed interface LocationGateUiState {
    data object Disclosure : LocationGateUiState
    data class PermissionRequired(val permanent: Boolean, val deniedOnce: Boolean) : LocationGateUiState
    data object ApproximateOnly : LocationGateUiState
    data object ServicesOff : LocationGateUiState
    data object Acquiring : LocationGateUiState
    data object MockBlocked : LocationGateUiState
    data class Failed(val result: LocationResult) : LocationGateUiState
    data class Ready(val fix: LocationResult.Fix) : LocationGateUiState
}

@Composable
fun LocationGate(
    request: LocationRequest = LocationRequest(),
    disclosureConfig: LocationDisclosureConfig = LocationDisclosureConfig(),
    providerFactory: (Context) -> LocationProvider = {
        LocationKit.providerFactory?.invoke(it) ?: AndroidLocationProvider(it)
    },
    onExit: () -> Unit = {},
    modifier: Modifier = Modifier,
    content: @Composable (LocationResult.Fix) -> Unit,
) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val provider = remember(context, providerFactory) { providerFactory(context) }

    var disclosureAccepted by rememberSaveable { mutableStateOf(false) }
    var hasRequestedOnce by rememberSaveable { mutableStateOf(false) }
    var refreshTick by remember { mutableIntStateOf(0) }
    var uiState by remember { mutableStateOf<LocationGateUiState>(LocationGateUiState.Disclosure) }

    val permissionLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestMultiplePermissions(),
    ) {
        hasRequestedOnce = true
        refreshTick++
    }

    val settingsResolutionLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.StartIntentSenderForResult(),
    ) {
        refreshTick++
    }

    DisposableEffect(lifecycleOwner) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) {
                refreshTick++
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }

    LaunchedEffect(disclosureAccepted, hasRequestedOnce, refreshTick, request) {
        val perm = provider.hasPermission()
        if (perm == PermissionStatus.NONE && !disclosureAccepted) {
            uiState = LocationGateUiState.Disclosure
            return@LaunchedEffect
        }
        if (perm == PermissionStatus.NONE) {
            val activity = context.findActivity()
            val permanent = provider.isPermanentlyDenied(activity, hasRequestedOnce)
            uiState = LocationGateUiState.PermissionRequired(permanent = permanent, deniedOnce = hasRequestedOnce)
            return@LaunchedEffect
        }
        if (request.requirePrecise && perm == PermissionStatus.APPROXIMATE_ONLY) {
            uiState = LocationGateUiState.ApproximateOnly
            return@LaunchedEffect
        }
        if (!provider.isLocationEnabled()) {
            uiState = LocationGateUiState.ServicesOff
            return@LaunchedEffect
        }

        uiState = LocationGateUiState.Acquiring
        when (val result = LocationKit.currentWithProvider(provider, request, context.findActivity(), hasRequestedOnce)) {
            is LocationResult.Fix -> uiState = LocationGateUiState.Ready(result)
            is LocationResult.PermissionDenied -> {
                uiState = if (result.approximateOnly) {
                    LocationGateUiState.ApproximateOnly
                } else {
                    LocationGateUiState.PermissionRequired(permanent = result.permanent, deniedOnce = hasRequestedOnce)
                }
            }
            LocationResult.ServicesOff -> uiState = LocationGateUiState.ServicesOff
            LocationResult.MockBlocked -> uiState = LocationGateUiState.MockBlocked
            is LocationResult.Timeout -> {
                val best = result.bestFix
                if (best != null && !best.isStale) {
                    uiState = LocationGateUiState.Ready(best)
                } else {
                    uiState = LocationGateUiState.Failed(result)
                }
            }
            LocationResult.Unavailable -> uiState = LocationGateUiState.Failed(result)
        }
    }

    Box(modifier = modifier.fillMaxSize().testTag("location-gate-root")) {
        when (val current = uiState) {
            is LocationGateUiState.Ready -> content(current.fix)

            LocationGateUiState.Disclosure -> LocationDisclosureScreen(
                config = disclosureConfig,
                onAllow = {
                    disclosureAccepted = true
                    permissionLauncher.launch(
                        arrayOf(
                            Manifest.permission.ACCESS_FINE_LOCATION,
                            Manifest.permission.ACCESS_COARSE_LOCATION,
                        ),
                    )
                },
                onDismiss = onExit,
            )

            is LocationGateUiState.PermissionRequired -> GateMessageScreen(
                testTag = "location-permission-screen",
                title = LocationStrings.text("sdk.location.permission.title", "Allow location permission"),
                body = if (current.permanent) {
                    LocationStrings.text(
                        "sdk.location.permission.permanentBody",
                        "Location permission was permanently denied. Enable it in app settings and return here.",
                    )
                } else {
                    LocationStrings.text(
                        "sdk.location.permission.deniedBody",
                        "Location permission was denied. Allow access to continue.",
                    )
                },
                severity = if (current.permanent) KitAlertSeverity.Error else KitAlertSeverity.Warning,
                primaryLabel = if (current.permanent) {
                    LocationStrings.text("sdk.chrome.permission.openSettings", "Open settings")
                } else {
                    LocationStrings.text("sdk.chrome.retry", "Try again")
                },
                primaryTestTag = "location-permission-action",
                onPrimaryClick = {
                    if (current.permanent) {
                        openAppSettings(context)
                    } else {
                        permissionLauncher.launch(
                            arrayOf(
                                Manifest.permission.ACCESS_FINE_LOCATION,
                                Manifest.permission.ACCESS_COARSE_LOCATION,
                            ),
                        )
                    }
                },
                secondaryLabel = LocationStrings.text("sdk.chrome.cancel", "Cancel"),
                onSecondaryClick = onExit,
            )

            LocationGateUiState.ApproximateOnly -> GateMessageScreen(
                testTag = "location-approximate-only",
                title = LocationStrings.text("sdk.location.approximate.title", "Precise location required"),
                body = LocationStrings.text(
                    "sdk.location.approximate.body",
                    "Approximate location is enabled, but this step requires precise GPS location. Update location accuracy in app settings.",
                ),
                severity = KitAlertSeverity.Warning,
                primaryLabel = LocationStrings.text("sdk.chrome.permission.openSettings", "Open settings"),
                primaryTestTag = "location-approximate-settings",
                onPrimaryClick = { openAppSettings(context) },
                secondaryLabel = LocationStrings.text("sdk.chrome.retry", "Try again"),
                onSecondaryClick = { refreshTick++ },
            )

            LocationGateUiState.ServicesOff -> GateMessageScreen(
                testTag = "location-services-off",
                title = LocationStrings.text("sdk.location.servicesOff.title", "Turn on location services"),
                body = LocationStrings.text(
                    "sdk.location.servicesOff.body",
                    "Device location (GPS) is turned off. Enable location services to continue.",
                ),
                severity = KitAlertSeverity.Warning,
                primaryLabel = LocationStrings.text("sdk.location.servicesOff.action", "Open location settings"),
                primaryTestTag = "location-services-settings",
                onPrimaryClick = {
                    if (provider.isGmsAvailable()) {
                        resolveGmsLocationSettings(
                            context = context,
                            onResolvable = { sender ->
                                settingsResolutionLauncher.launch(IntentSenderRequest.Builder(sender).build())
                            },
                            onFallback = { openLocationSettings(context) },
                        )
                    } else {
                        openLocationSettings(context)
                    }
                },
                secondaryLabel = LocationStrings.text("sdk.chrome.retry", "Try again"),
                onSecondaryClick = { refreshTick++ },
            )

            LocationGateUiState.Acquiring -> Surface(
                modifier = Modifier.fillMaxSize().testTag("location-acquiring"),
                color = KitTheme.colors.background,
            ) {
                Column(
                    modifier = Modifier.fillMaxSize().padding(KitTheme.spacing.lg),
                    verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md, Alignment.CenterVertically),
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    CircularProgressIndicator(color = KitTheme.colors.primary)
                    Text(
                        text = LocationStrings.text("sdk.location.acquiring", "Acquiring location..."),
                        style = KitTheme.type.bodyMedium,
                        color = KitTheme.colors.textSecondary,
                    )
                }
            }

            LocationGateUiState.MockBlocked -> {
                BackHandler(enabled = true) {}
                GateMessageScreen(
                    testTag = "location-mock-blocked",
                    title = LocationStrings.text("sdk.location.mock.title", "Mock location detected"),
                    body = LocationStrings.text(
                        "sdk.location.mock.body",
                        "Turn off mock location / GPS spoofing apps and check again to continue.",
                    ),
                    severity = KitAlertSeverity.Error,
                    primaryLabel = LocationStrings.text("sdk.location.mock.recheck", "Check again"),
                    primaryTestTag = "location-mock-recheck",
                    onPrimaryClick = { refreshTick++ },
                    secondaryLabel = LocationStrings.text("sdk.location.mock.exit", "Exit"),
                    onSecondaryClick = onExit,
                )
            }

            is LocationGateUiState.Failed -> Surface(
                modifier = Modifier.fillMaxSize().padding(KitTheme.spacing.lg),
                color = KitTheme.colors.background,
            ) {
                Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    KitErrorState(
                        title = LocationStrings.text("sdk.location.unavailable.title", "Location unavailable"),
                        message = LocationStrings.text(
                            "sdk.location.unavailable.body",
                            "Could not get a location fix in time. Check GPS signal and try again.",
                        ),
                        retryLabel = LocationStrings.text("sdk.chrome.retry", "Try again"),
                        onRetry = { refreshTick++ },
                        modifier = Modifier.testTag("location-error-retry"),
                    )
                }
            }
        }
    }
}

@Composable
private fun GateMessageScreen(
    testTag: String,
    title: String,
    body: String,
    severity: KitAlertSeverity,
    primaryLabel: String,
    primaryTestTag: String,
    onPrimaryClick: () -> Unit,
    secondaryLabel: String,
    onSecondaryClick: () -> Unit,
) {
    val colors = KitTheme.colors
    val spacing = KitTheme.spacing
    Surface(
        modifier = Modifier.fillMaxSize().testTag(testTag),
        color = colors.background,
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .safeDrawingPadding()
                .padding(spacing.lg),
            verticalArrangement = Arrangement.SpaceBetween,
        ) {
            Column(verticalArrangement = Arrangement.spacedBy(spacing.md)) {
                KitAlertBanner(
                    title = title,
                    message = body,
                    severity = severity,
                )
            }
            Column(verticalArrangement = Arrangement.spacedBy(spacing.sm)) {
                KitButton(
                    label = primaryLabel,
                    onClick = onPrimaryClick,
                    variant = KitButtonVariant.Primary,
                    size = KitButtonSize.Lg,
                    modifier = Modifier.fillMaxWidth().testTag(primaryTestTag),
                )
                KitButton(
                    label = secondaryLabel,
                    onClick = onSecondaryClick,
                    variant = KitButtonVariant.Outline,
                    size = KitButtonSize.Lg,
                    modifier = Modifier.fillMaxWidth().testTag("$testTag-secondary"),
                )
            }
        }
    }
}

private fun resolveGmsLocationSettings(
    context: Context,
    onResolvable: (android.content.IntentSender) -> Unit,
    onFallback: () -> Unit,
) {
    val req = LocationSettingsRequest.Builder()
        .addLocationRequest(GmsLocationRequest.Builder(Priority.PRIORITY_HIGH_ACCURACY, 1_000L).build())
        .setAlwaysShow(true)
        .build()
    LocationServices.getSettingsClient(context)
        .checkLocationSettings(req)
        .addOnFailureListener { ex ->
            if (ex is ResolvableApiException) {
                runCatching { onResolvable(ex.resolution.intentSender) }.onFailure { onFallback() }
            } else {
                onFallback()
            }
        }
}

private fun openLocationSettings(context: Context) {
    val intent = Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS).apply {
        if (context !is Activity) addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    }
    runCatching { context.startActivity(intent) }
}

private fun openAppSettings(context: Context) {
    val intent = Intent(
        Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
        Uri.fromParts("package", context.packageName, null),
    ).apply {
        if (context !is Activity) addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    }
    runCatching { context.startActivity(intent) }
}

private tailrec fun Context.findActivity(): Activity? = when (this) {
    is Activity -> this
    is ContextWrapper -> baseContext.findActivity()
    else -> null
}
