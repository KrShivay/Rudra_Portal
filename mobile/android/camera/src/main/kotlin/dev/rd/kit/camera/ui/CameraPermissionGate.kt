package dev.rd.kit.camera.ui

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
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import dev.rd.kit.camera.CameraStrings
import dev.rd.kit.ui.components.KitAlertBanner
import dev.rd.kit.ui.components.KitAlertSeverity
import dev.rd.kit.ui.components.KitButton
import dev.rd.kit.ui.components.KitButtonSize
import dev.rd.kit.ui.components.KitButtonVariant
import dev.rd.kit.ui.theme.KitTheme

enum class CameraPermissionStatus {
    GRANTED,
    RATIONALE,
    DENIED,
    PERMANENTLY_DENIED,
}

@Composable
fun CameraPermissionGate(
    onCancel: () -> Unit,
    permissionEvaluator: (Context, Boolean) -> CameraPermissionStatus = ::evaluateCameraPermission,
    modifier: Modifier = Modifier,
    grantedContent: @Composable () -> Unit,
) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    var hasRequestedOnce by rememberSaveable { mutableStateOf(false) }
    var refreshTick by remember { mutableIntStateOf(0) }

    @Suppress("UNUSED_VARIABLE")
    val tick = refreshTick
    val status = permissionEvaluator(context, hasRequestedOnce)

    val launcher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestPermission(),
    ) {
        hasRequestedOnce = true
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

    if (status == CameraPermissionStatus.GRANTED) {
        grantedContent()
        return
    }

    val isPermanent = status == CameraPermissionStatus.PERMANENTLY_DENIED
    val colors = KitTheme.colors
    val spacing = KitTheme.spacing
    Surface(
        modifier = modifier
            .fillMaxSize()
            .testTag("camera-permission-screen"),
        color = colors.background,
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .safeDrawingPadding()
                .padding(spacing.lg),
            verticalArrangement = Arrangement.SpaceBetween,
        ) {
            KitAlertBanner(
                title = CameraStrings.text("sdk.camera.permission.title", "Camera permission required"),
                message = if (isPermanent) {
                    CameraStrings.text(
                        "sdk.camera.permission.permanentBody",
                        "Camera permission was permanently denied. Enable it in app settings and return here.",
                    )
                } else {
                    CameraStrings.text(
                        "sdk.camera.permission.body",
                        "Allow camera access to capture photos, documents, or scan codes.",
                    )
                },
                severity = if (isPermanent) KitAlertSeverity.Error else KitAlertSeverity.Warning,
            )

            Column(verticalArrangement = Arrangement.spacedBy(spacing.sm)) {
                KitButton(
                    label = if (isPermanent) {
                        CameraStrings.text("sdk.chrome.permission.openSettings", "Open settings")
                    } else if (status == CameraPermissionStatus.DENIED) {
                        CameraStrings.text("sdk.chrome.retry", "Try again")
                    } else {
                        CameraStrings.text("sdk.chrome.permission.allow", "Continue")
                    },
                    onClick = {
                        if (isPermanent) {
                            openCameraAppSettings(context)
                        } else {
                            launcher.launch(Manifest.permission.CAMERA)
                        }
                    },
                    variant = KitButtonVariant.Primary,
                    size = KitButtonSize.Lg,
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("camera-permission-action"),
                )
                KitButton(
                    label = CameraStrings.text("sdk.chrome.cancel", "Cancel"),
                    onClick = onCancel,
                    variant = KitButtonVariant.Outline,
                    size = KitButtonSize.Lg,
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("camera-permission-cancel"),
                )
            }
        }
    }
}

internal fun evaluateCameraPermission(context: Context, hasRequestedOnce: Boolean): CameraPermissionStatus {
    val granted = ContextCompat.checkSelfPermission(
        context,
        Manifest.permission.CAMERA,
    ) == PackageManager.PERMISSION_GRANTED
    if (granted) return CameraPermissionStatus.GRANTED
    if (!hasRequestedOnce) return CameraPermissionStatus.RATIONALE
    val activity = context.findActivity()
    val showRationale = activity != null &&
        ActivityCompat.shouldShowRequestPermissionRationale(activity, Manifest.permission.CAMERA)
    return if (showRationale) CameraPermissionStatus.DENIED else CameraPermissionStatus.PERMANENTLY_DENIED
}

private fun openCameraAppSettings(context: Context) {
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
