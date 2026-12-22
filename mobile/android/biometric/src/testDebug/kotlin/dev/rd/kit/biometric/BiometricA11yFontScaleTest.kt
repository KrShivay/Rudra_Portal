package dev.rd.kit.biometric

import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertHasClickAction
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.unit.Density
import dev.rd.kit.ui.theme.KitTheme
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class BiometricA11yFontScaleTest {

    @get:Rule
    val rule = createComposeRule()

    private val isButton = SemanticsMatcher.expectValue(SemanticsProperties.Role, Role.Button)

    private fun show(state: BiometricCaptureState) {
        rule.setContent {
            val base = LocalDensity.current
            CompositionLocalProvider(LocalDensity provides Density(base.density, fontScale = 2f)) {
                KitTheme {
                    BiometricCaptureStep(state = state, onCapture = {}, onInstallRd = {})
                }
            }
        }
    }

    @Test
    fun idleAtFontScale200ShowsCaptureButton() {
        show(BiometricCaptureState.Idle)
        rule.onNodeWithTag("biometric-step").assertIsDisplayed()
        rule.onNodeWithTag("biometric-step-capture").assertIsDisplayed().assertHasClickAction().assert(isButton)
    }

    @Test
    fun missingRdAppShowsInstallActionAtFontScale200() {
        show(BiometricCaptureState.NoRdApp(RdDeviceRegistry.devices.take(1)))
        rule.onNodeWithTag("biometric-step-install").assertIsDisplayed().assertHasClickAction().assert(isButton)
    }

    @Test
    fun capturingDisablesCaptureButton() {
        show(BiometricCaptureState.Capturing(RdDeviceRegistry.devices.first()))
        rule.onNodeWithTag("biometric-step-capture").assertIsNotEnabled()
    }
}
