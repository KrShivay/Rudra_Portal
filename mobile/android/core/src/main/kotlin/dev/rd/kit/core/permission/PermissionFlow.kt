package dev.rd.kit.core.permission

import android.Manifest
import android.app.Activity
import android.content.Context
import android.content.ContextWrapper
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.provider.Settings
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import dev.rd.kit.core.FieldKit
import dev.rd.kit.core.i18n.KitStrings
import dev.rd.kit.ui.components.KitAlertBanner
import dev.rd.kit.ui.components.KitAlertSeverity
import dev.rd.kit.ui.components.KitButton
import dev.rd.kit.ui.components.KitButtonVariant
import dev.rd.kit.ui.components.KitCard
import dev.rd.kit.ui.theme.KitTheme

enum class LocationPrecision {
    Precise,
    Approximate,
    None,
}

sealed interface PermissionFlowState {
    data class Granted(val locationPrecision: LocationPrecision = LocationPrecision.None) : PermissionFlowState
    data class ApproximateOnly(val precision: LocationPrecision = LocationPrecision.Approximate) : PermissionFlowState
    data object Rationale : PermissionFlowState
    data object Denied : PermissionFlowState
    data object PermanentlyDenied : PermissionFlowState
}

/**
 * Guided permission flow:
 * rationale/disclosure -> system prompt -> denied (retry) -> permanently denied (app settings deep link),
 * re-checking automatically on `ON_RESUME`. Handles approximate-only location access.
 */
@Composable
fun PermissionFlow(
    permissions: List<String>,
    rationaleTitle: String,
    rationaleBody: String,
    modifier: Modifier = Modifier,
    allowApproximateLocation: Boolean = true,
    allowLabel: String? = null,
    retryLabel: String? = null,
    openSettingsLabel: String? = null,
    onCancel: (() -> Unit)? = null,
    onGranted: (PermissionFlowState) -> Unit = {},
    grantedContent: @Composable (PermissionFlowState) -> Unit = {},
) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val strings = if (FieldKit.isInitialized) FieldKit.strings else null

    var hasRequestedOnce by remember(permissions) { mutableStateOf(false) }
    var state by remember(permissions) {
        mutableStateOf(
            evaluatePermissions(
                context = context,
                permissions = permissions,
                allowApproximateLocation = allowApproximateLocation,
                hasRequestedOnce = false,
            ),
        )
    }

    val launcher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestMultiplePermissions(),
    ) {
        hasRequestedOnce = true
        state = evaluatePermissions(
            context = context,
            permissions = permissions,
            allowApproximateLocation = allowApproximateLocation,
            hasRequestedOnce = true,
        )
    }

    DisposableEffect(lifecycleOwner, permissions, allowApproximateLocation) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) {
                state = evaluatePermissions(
                    context = context,
                    permissions = permissions,
                    allowApproximateLocation = allowApproximateLocation,
                    hasRequestedOnce = hasRequestedOnce,
                )
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }

    LaunchedEffect(state) {
        if (state is PermissionFlowState.Granted || state is PermissionFlowState.ApproximateOnly) {
            onGranted(state)
        }
    }

    when (val current = state) {
        is PermissionFlowState.Granted,
        is PermissionFlowState.ApproximateOnly,
        -> grantedContent(current)

        PermissionFlowState.Rationale,
        PermissionFlowState.Denied,
        PermissionFlowState.PermanentlyDenied,
        -> {
            val colors = KitTheme.colors
            val isPermanent = current is PermissionFlowState.PermanentlyDenied
            val isDenied = current is PermissionFlowState.Denied
            val primaryLabel = when {
                isPermanent -> openSettingsLabel
                    ?: strings?.resolve("sdk.chrome.permission.openSettings", "Open settings", namespace = KitStrings.NAMESPACE_CHROME)
                    ?: "Open settings"
                isDenied -> retryLabel
                    ?: strings?.resolve("sdk.chrome.retry", "Try again", namespace = KitStrings.NAMESPACE_CHROME)
                    ?: "Try again"
                else -> allowLabel
                    ?: strings?.resolve("sdk.chrome.permission.allow", "Continue", namespace = KitStrings.NAMESPACE_CHROME)
                    ?: "Continue"
            }

            KitCard(modifier = modifier.fillMaxWidth()) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(KitTheme.spacing.lg),
                    verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
                ) {
                    Text(
                        text = rationaleTitle,
                        style = KitTheme.type.sectionTitle,
                        color = colors.textPrimary,
                    )
                    Text(
                        text = rationaleBody,
                        style = KitTheme.type.body,
                        color = colors.textSecondary,
                    )
                    if (isPermanent) {
                        KitAlertBanner(
                            severity = KitAlertSeverity.Warning,
                            title = strings?.resolve("sdk.chrome.permission.deniedTitle", "Permission required", namespace = KitStrings.NAMESPACE_CHROME)
                                ?: "Permission required",
                            message = strings?.resolve(
                                "sdk.chrome.permission.permanentlyDeniedBody",
                                "Permission was permanently denied. Enable it in app settings and return here.",
                                namespace = KitStrings.NAMESPACE_CHROME,
                            ) ?: "Permission was permanently denied. Enable it in app settings and return here.",
                        )
                    } else if (isDenied) {
                        KitAlertBanner(
                            severity = KitAlertSeverity.Info,
                            title = strings?.resolve("sdk.chrome.permission.deniedTitle", "Permission required", namespace = KitStrings.NAMESPACE_CHROME)
                                ?: "Permission required",
                            message = strings?.resolve(
                                "sdk.chrome.permission.deniedBody",
                                "Please allow the requested permission to continue.",
                                namespace = KitStrings.NAMESPACE_CHROME,
                            ) ?: "Please allow the requested permission to continue.",
                        )
                    }
                    KitButton(
                        label = primaryLabel,
                        onClick = {
                            if (isPermanent) {
                                openAppSettings(context)
                            } else {
                                launcher.launch(permissions.toTypedArray())
                            }
                        },
                        modifier = Modifier.fillMaxWidth(),
                    )
                    if (onCancel != null) {
                        KitButton(
                            label = strings?.resolve("sdk.chrome.cancel", "Cancel", namespace = KitStrings.NAMESPACE_CHROME) ?: "Cancel",
                            onClick = onCancel,
                            variant = KitButtonVariant.Text,
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                }
            }
        }
    }
}

internal fun evaluatePermissions(
    context: Context,
    permissions: List<String>,
    allowApproximateLocation: Boolean,
    hasRequestedOnce: Boolean,
): PermissionFlowState {
    if (permissions.isEmpty()) return PermissionFlowState.Granted()

    val isLocationRequest = Manifest.permission.ACCESS_FINE_LOCATION in permissions ||
        Manifest.permission.ACCESS_COARSE_LOCATION in permissions

    if (isLocationRequest) {
        val fineGranted = context.checkSelfPermission(
            Manifest.permission.ACCESS_FINE_LOCATION,
        ) == PackageManager.PERMISSION_GRANTED
        val coarseGranted = context.checkSelfPermission(
            Manifest.permission.ACCESS_COARSE_LOCATION,
        ) == PackageManager.PERMISSION_GRANTED

        if (fineGranted) {
            return PermissionFlowState.Granted(LocationPrecision.Precise)
        }
        if (coarseGranted) {
            return if (allowApproximateLocation) {
                PermissionFlowState.ApproximateOnly(LocationPrecision.Approximate)
            } else {
                classifyDeniedState(context, listOf(Manifest.permission.ACCESS_FINE_LOCATION), hasRequestedOnce)
            }
        }
        return classifyDeniedState(context, permissions, hasRequestedOnce)
    }

    val missing = permissions.filter {
        context.checkSelfPermission(it) != PackageManager.PERMISSION_GRANTED
    }
    return if (missing.isEmpty()) {
        PermissionFlowState.Granted()
    } else {
        classifyDeniedState(context, missing, hasRequestedOnce)
    }
}

private fun classifyDeniedState(
    context: Context,
    missingPermissions: List<String>,
    hasRequestedOnce: Boolean,
): PermissionFlowState {
    val activity = context.findActivity()
    val shouldShowRationale = activity != null && missingPermissions.any {
        activity.shouldShowRequestPermissionRationale(it)
    }
    return when {
        shouldShowRationale -> PermissionFlowState.Denied
        hasRequestedOnce -> PermissionFlowState.PermanentlyDenied
        else -> PermissionFlowState.Rationale
    }
}

internal fun openAppSettings(context: Context) {
    val intent = Intent(
        Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
        Uri.fromParts("package", context.packageName, null),
    ).apply {
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    }
    context.startActivity(intent)
}

private tailrec fun Context.findActivity(): Activity? = when (this) {
    is Activity -> this
    is ContextWrapper -> baseContext.findActivity()
    else -> null
}
