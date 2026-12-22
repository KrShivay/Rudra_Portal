package com.application.rdagent.signin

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
import com.application.rdagent.common.ui.AgentMessageSet
import com.application.rdagent.common.ui.LOCATION_PERMISSIONS
import com.application.rdagent.common.ui.LocationGateStatus
import com.application.rdagent.common.ui.evaluateLocationGate
import com.application.rdagent.common.ui.openAppPermissionSettings
import com.application.rdagent.common.ui.openLocationSourceSettings
import com.application.rdagent.common.ui.rememberAgentStrings
import dev.rd.kit.ui.components.KitAlertBanner
import dev.rd.kit.ui.components.KitAlertSeverity
import dev.rd.kit.ui.components.KitModalDialog
import dev.rd.kit.ui.theme.KitTheme

/**
 * Blocking location gate on sign-in: requires both location permission and enabled
 * device location services before the user can sign in.
 */
@Composable
fun SignInLocationPrompt(
    strings: AgentMessageSet = rememberAgentStrings(),
    statusProvider: (Context) -> LocationGateStatus = ::evaluateLocationGate,
) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val currentStatusProvider by rememberUpdatedState(statusProvider)

    var refused by remember { mutableStateOf(false) }
    var status by remember { mutableStateOf(currentStatusProvider(context)) }

    val launcher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestMultiplePermissions(),
    ) {
        val next = currentStatusProvider(context)
        status = next
        refused = next == LocationGateStatus.PERMISSION_REQUIRED
    }

    DisposableEffect(lifecycleOwner, context) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) {
                val next = currentStatusProvider(context)
                status = next
                if (next != LocationGateStatus.PERMISSION_REQUIRED) refused = false
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }

    if (status == LocationGateStatus.READY) return

    val isPermissionMissing = status == LocationGateStatus.PERMISSION_REQUIRED
    val title = when {
        !isPermissionMissing -> strings.locationGpsTitle
        refused -> strings.signInLocationRefusedTitle
        else -> strings.signInLocationTitle
    }
    val body = if (isPermissionMissing) strings.signInLocationBody else strings.locationGpsBody

    KitModalDialog(
        title = title,
        onDismissRequest = {},
        confirmLabel = when {
            !isPermissionMissing -> strings.locationOpenSettings
            refused -> strings.locationRetry
            else -> strings.locationAllow
        },
        onConfirm = {
            if (isPermissionMissing) {
                launcher.launch(LOCATION_PERMISSIONS)
            } else {
                openLocationSourceSettings(context)
            }
        },
        dismissLabel = when {
            !isPermissionMissing -> strings.locationRetry
            refused -> strings.locationOpenSettings
            else -> null
        },
        onDismiss = when {
            !isPermissionMissing -> {
                { status = currentStatusProvider(context) }
            }
            refused -> {
                { openAppPermissionSettings(context) }
            }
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
        if (isPermissionMissing && refused) {
            KitAlertBanner(
                severity = KitAlertSeverity.Warning,
                message = strings.signInLocationRefusedBody,
                modifier = Modifier.testTag("signin-location-refused-banner"),
            )
        }
    }
}
