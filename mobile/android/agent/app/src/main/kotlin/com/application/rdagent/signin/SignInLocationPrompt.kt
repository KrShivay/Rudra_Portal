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
import com.application.rdagent.common.ui.hasLocationPermission
import com.application.rdagent.common.ui.rememberAgentStrings
import dev.rd.kit.ui.components.KitAlertBanner
import dev.rd.kit.ui.components.KitAlertSeverity
import dev.rd.kit.ui.components.KitModalDialog
import dev.rd.kit.ui.theme.KitTheme

/**
 * Prompts for location permission on sign-in with an explanation.
 * If refused, explains why location is used and allows retry, without blocking sign-in.
 */
@Composable
fun SignInLocationPrompt(
    strings: AgentMessageSet = rememberAgentStrings(),
    permissionChecker: (Context) -> Boolean = ::hasLocationPermission,
    onDismissed: () -> Unit = {},
) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val currentChecker by rememberUpdatedState(permissionChecker)

    var dismissed by remember { mutableStateOf(false) }
    var refused by remember { mutableStateOf(false) }
    var granted by remember { mutableStateOf(currentChecker(context)) }

    val launcher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestMultiplePermissions(),
    ) {
        if (currentChecker(context)) {
            granted = true
            dismissed = true
            onDismissed()
        } else {
            refused = true
        }
    }

    DisposableEffect(lifecycleOwner, context) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) {
                if (currentChecker(context)) {
                    granted = true
                    dismissed = true
                }
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }

    if (granted || dismissed) return

    KitModalDialog(
        title = if (refused) strings.signInLocationRefusedTitle else strings.signInLocationTitle,
        onDismissRequest = {
            dismissed = true
            onDismissed()
        },
        confirmLabel = if (refused) strings.locationRetry else strings.locationAllow,
        onConfirm = { launcher.launch(LOCATION_PERMISSIONS) },
        dismissLabel = if (refused) strings.signInLocationContinue else strings.signInLocationNotNow,
        onDismiss = {
            dismissed = true
            onDismissed()
        },
        dismissible = true,
        modifier = Modifier.testTag("signin-location-dialog"),
    ) {
        Text(
            text = strings.signInLocationBody,
            style = KitTheme.type.body,
            color = KitTheme.colors.textSecondary,
        )
        if (refused) {
            KitAlertBanner(
                severity = KitAlertSeverity.Info,
                message = strings.signInLocationRefusedBody,
                modifier = Modifier.testTag("signin-location-refused-banner"),
            )
        }
    }
}
