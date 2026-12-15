package com.application.rdagent

import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import dev.rd.kit.ui.components.KitButton
import dev.rd.kit.ui.components.KitButtonSize
import dev.rd.kit.ui.components.KitButtonVariant
import dev.rd.kit.ui.components.KitModalDialog
import dev.rd.kit.ui.components.KitRadioGroup
import dev.rd.kit.ui.components.KitSwitch

internal object DebugSettingsStrings {
    const val devSettingsTitle = "Developer settings"
    const val devBackendFake = "Fake backend"
    const val devBackendLocal = "Local deploy"
    const val devShortIdleLabel = "Short background lock (10 s)"
    const val devShortIdleDescription = "Locks the session after 10 seconds in the background instead of 5 minutes."
    const val devResetFakeLabel = "Reset fake data"
    const val devApplyLabel = "Apply"
    const val devCancelLabel = "Cancel"
    const val devActiveBadge = "Fake backend active"
    const val screenshotsLabel = "Allow screenshots"
    const val screenshotsDescription = "Debug builds only. Clears FLAG_SECURE for testing."
}

@Composable
internal fun DeveloperSettingsDialog(
    current: DebugBackendConfig,
    onApply: (DebugBackendConfig) -> Unit,
    onResetFake: () -> Unit,
    onDismiss: () -> Unit,
) {
    val context = LocalContext.current
    // Applies at once (not on "Apply") so sign-in, OTP and PIN screens can be captured.
    val allowScreenshots by DebugScreenshotSettings.flow(context).collectAsState()
    var mode by remember { mutableStateOf(current.mode) }
    var shortIdle by remember {
        mutableStateOf(current.unlockIdleSeconds <= SHORT_UNLOCK_IDLE_SECONDS)
    }

    KitModalDialog(
        title = DebugSettingsStrings.devSettingsTitle,
        onDismissRequest = onDismiss,
        confirmLabel = DebugSettingsStrings.devApplyLabel,
        onConfirm = {
            onApply(
                current.copy(
                    mode = mode,
                    unlockIdleSeconds = if (shortIdle) {
                        SHORT_UNLOCK_IDLE_SECONDS
                    } else {
                        DEFAULT_UNLOCK_IDLE_SECONDS
                    },
                ),
            )
        },
        dismissLabel = DebugSettingsStrings.devCancelLabel,
        onDismiss = onDismiss,
    ) {
        KitRadioGroup(
            options = listOf(BackendMode.FAKE, BackendMode.LOCAL_DEPLOY),
            selected = mode,
            onSelect = { mode = it },
            optionLabel = {
                when (it) {
                    BackendMode.FAKE -> DebugSettingsStrings.devBackendFake
                    BackendMode.LOCAL_DEPLOY -> DebugSettingsStrings.devBackendLocal
                }
            },
        )
        KitSwitch(
            checked = shortIdle,
            onCheckedChange = { shortIdle = it },
            label = DebugSettingsStrings.devShortIdleLabel,
            description = DebugSettingsStrings.devShortIdleDescription,
        )
        KitSwitch(
            checked = allowScreenshots,
            onCheckedChange = { DebugScreenshotSettings.setAllowed(context, it) },
            label = DebugSettingsStrings.screenshotsLabel,
            description = DebugSettingsStrings.screenshotsDescription,
            modifier = Modifier.testTag("signin-allow-screenshots-switch"),
        )
        if (mode == BackendMode.FAKE) {
            KitButton(
                label = DebugSettingsStrings.devResetFakeLabel,
                variant = KitButtonVariant.Outline,
                size = KitButtonSize.Sm,
                onClick = onResetFake,
                modifier = Modifier.fillMaxWidth(),
            )
        }
    }
}
