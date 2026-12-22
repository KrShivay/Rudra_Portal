package dev.rd.kit.biometric

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import dev.rd.kit.ui.components.KitButton
import dev.rd.kit.ui.components.KitButtonVariant
import dev.rd.kit.ui.components.KitStatus
import dev.rd.kit.ui.components.KitStatusPill
import dev.rd.kit.ui.theme.KitTheme

@Composable
fun BiometricCaptureStep(
    state: BiometricCaptureState,
    onCapture: () -> Unit,
    onInstallRd: ((RdDeviceSpec) -> Unit)? = null,
    modifier: Modifier = Modifier,
    testId: String = "biometric-step",
) {
    val colors = KitTheme.colors
    val busy = state is BiometricCaptureState.Checking || state is BiometricCaptureState.Capturing

    Column(
        modifier = modifier
            .fillMaxWidth()
            .padding(vertical = KitTheme.spacing.sm)
            .testTag(testId),
        verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
    ) {
        when (state) {
            BiometricCaptureState.Idle -> {
                Text(
                    text = "Connect your fingerprint scanner and tap Capture.",
                    style = KitTheme.type.body,
                    color = colors.textSecondary,
                )
            }
            BiometricCaptureState.Checking -> {
                KitStatusPill(status = KitStatus.Info, label = "Checking RD service")
            }
            is BiometricCaptureState.NoRdApp -> {
                KitStatusPill(status = KitStatus.Pending, label = "RD service not installed")
                Text(
                    text = "Install a supported UIDAI RD Service app before capturing.",
                    style = KitTheme.type.body,
                    color = colors.textSecondary,
                )
                val primarySuggestion = state.suggestions.firstOrNull()
                if (primarySuggestion != null && onInstallRd != null) {
                    KitButton(
                        label = "Install ${primarySuggestion.rdServiceAppName}",
                        variant = KitButtonVariant.Secondary,
                        onClick = { onInstallRd(primarySuggestion) },
                        modifier = Modifier.testTag("$testId-install"),
                    )
                }
            }
            is BiometricCaptureState.DeviceNotConnected -> {
                KitStatusPill(status = KitStatus.Pending, label = "Scanner not connected")
                Text(
                    text = "Connect ${state.device.name} via USB OTG and enable OTG in device settings.",
                    style = KitTheme.type.body,
                    color = colors.textSecondary,
                )
            }
            is BiometricCaptureState.NotReady -> {
                KitStatusPill(status = KitStatus.Pending, label = "RD service not ready (${state.status})")
            }
            is BiometricCaptureState.Ready -> {
                KitStatusPill(status = KitStatus.Info, label = "Ready: ${state.device.name}")
            }
            is BiometricCaptureState.Capturing -> {
                KitStatusPill(status = KitStatus.Info, label = "Place finger on ${state.device.name}")
            }
            is BiometricCaptureState.QualityTooLow -> {
                KitStatusPill(
                    status = KitStatus.Pending,
                    label = "Low quality (${state.qScore}/${state.minQuality}). Reposition and retry.",
                )
            }
            is BiometricCaptureState.Captured -> {
                val scoreText = state.result.qScore?.let { " (Quality $it/100)" }.orEmpty()
                KitStatusPill(status = KitStatus.Success, label = "Captured$scoreText")
            }
            is BiometricCaptureState.Failed -> {
                KitStatusPill(status = KitStatus.Failed, label = state.message)
            }
            BiometricCaptureState.Cancelled -> {
                KitStatusPill(status = KitStatus.Pending, label = "Capture cancelled")
            }
        }

        KitButton(
            label = when (state) {
                is BiometricCaptureState.Captured -> "Capture again"
                is BiometricCaptureState.QualityTooLow,
                is BiometricCaptureState.Failed,
                BiometricCaptureState.Cancelled,
                -> "Retry capture"
                else -> "Capture fingerprint"
            },
            enabled = !busy,
            onClick = onCapture,
            modifier = Modifier.testTag("$testId-capture"),
        )
    }
}
