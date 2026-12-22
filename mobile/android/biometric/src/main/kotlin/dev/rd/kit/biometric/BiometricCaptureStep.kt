package dev.rd.kit.biometric

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalConfiguration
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
    locale: String? = null,
) {
    val colors = KitTheme.colors
    val busy = state is BiometricCaptureState.Checking || state is BiometricCaptureState.Capturing
    val effectiveLocale = locale ?: LocalConfiguration.current.locales[0]?.language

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
                    text = BiometricStrings.text(BiometricStrings.KEY_IDLE, locale = effectiveLocale),
                    style = KitTheme.type.body,
                    color = colors.textSecondary,
                )
            }
            BiometricCaptureState.Checking -> {
                KitStatusPill(
                    status = KitStatus.Info,
                    label = BiometricStrings.text(BiometricStrings.KEY_CHECKING, locale = effectiveLocale),
                )
            }
            is BiometricCaptureState.NoRdApp -> {
                KitStatusPill(
                    status = KitStatus.Pending,
                    label = BiometricStrings.text(BiometricStrings.KEY_NO_RD_STATUS, locale = effectiveLocale),
                )
                Text(
                    text = BiometricStrings.text(BiometricStrings.KEY_NO_RD_BODY, locale = effectiveLocale),
                    style = KitTheme.type.body,
                    color = colors.textSecondary,
                )
                val primarySuggestion = state.suggestions.firstOrNull()
                if (primarySuggestion != null && onInstallRd != null) {
                    KitButton(
                        label = BiometricStrings.text(
                            BiometricStrings.KEY_NO_RD_INSTALL,
                            args = mapOf("appName" to primarySuggestion.rdServiceAppName),
                            locale = effectiveLocale,
                        ),
                        variant = KitButtonVariant.Secondary,
                        onClick = { onInstallRd(primarySuggestion) },
                        modifier = Modifier.testTag("$testId-install"),
                    )
                }
            }
            is BiometricCaptureState.DeviceNotConnected -> {
                KitStatusPill(
                    status = KitStatus.Pending,
                    label = BiometricStrings.text(BiometricStrings.KEY_NOT_CONNECTED_STATUS, locale = effectiveLocale),
                )
                Text(
                    text = BiometricStrings.text(
                        BiometricStrings.KEY_NOT_CONNECTED_BODY,
                        args = mapOf("deviceName" to state.device.name),
                        locale = effectiveLocale,
                    ),
                    style = KitTheme.type.body,
                    color = colors.textSecondary,
                )
            }
            is BiometricCaptureState.NotReady -> {
                KitStatusPill(
                    status = KitStatus.Pending,
                    label = BiometricStrings.text(
                        BiometricStrings.KEY_NOT_READY,
                        args = mapOf("status" to state.status),
                        locale = effectiveLocale,
                    ),
                )
            }
            is BiometricCaptureState.Ready -> {
                KitStatusPill(
                    status = KitStatus.Info,
                    label = BiometricStrings.text(
                        BiometricStrings.KEY_READY,
                        args = mapOf("deviceName" to state.device.name),
                        locale = effectiveLocale,
                    ),
                )
            }
            is BiometricCaptureState.Capturing -> {
                KitStatusPill(
                    status = KitStatus.Info,
                    label = BiometricStrings.text(
                        BiometricStrings.KEY_CAPTURING,
                        args = mapOf("deviceName" to state.device.name),
                        locale = effectiveLocale,
                    ),
                )
            }
            is BiometricCaptureState.QualityTooLow -> {
                KitStatusPill(
                    status = KitStatus.Pending,
                    label = BiometricStrings.text(
                        BiometricStrings.KEY_QUALITY_TOO_LOW,
                        args = mapOf("qScore" to state.qScore, "minQuality" to state.minQuality),
                        locale = effectiveLocale,
                    ),
                )
            }
            is BiometricCaptureState.Captured -> {
                val score = state.result.qScore
                val label = if (score != null) {
                    BiometricStrings.text(
                        BiometricStrings.KEY_CAPTURED_WITH_SCORE,
                        args = mapOf("qScore" to score),
                        locale = effectiveLocale,
                    )
                } else {
                    BiometricStrings.text(BiometricStrings.KEY_CAPTURED, locale = effectiveLocale)
                }
                KitStatusPill(status = KitStatus.Success, label = label)
            }
            is BiometricCaptureState.Failed -> {
                KitStatusPill(status = KitStatus.Failed, label = state.message)
            }
            BiometricCaptureState.Cancelled -> {
                KitStatusPill(
                    status = KitStatus.Pending,
                    label = BiometricStrings.text(BiometricStrings.KEY_CANCELLED, locale = effectiveLocale),
                )
            }
        }

        KitButton(
            label = when (state) {
                is BiometricCaptureState.Captured -> BiometricStrings.text(
                    BiometricStrings.KEY_ACTION_CAPTURE_AGAIN,
                    locale = effectiveLocale,
                )
                is BiometricCaptureState.QualityTooLow,
                is BiometricCaptureState.Failed,
                BiometricCaptureState.Cancelled,
                -> BiometricStrings.text(BiometricStrings.KEY_ACTION_RETRY, locale = effectiveLocale)
                else -> BiometricStrings.text(BiometricStrings.KEY_ACTION_CAPTURE, locale = effectiveLocale)
            },
            enabled = !busy,
            onClick = onCapture,
            modifier = Modifier.testTag("$testId-capture"),
        )
    }
}
