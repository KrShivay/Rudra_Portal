package dev.rd.kit.biometric

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import dev.rd.kit.ui.theme.KitTheme
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class BiometricCaptureStepStringsTest {

    @get:Rule
    val rule = createComposeRule()

    private val device = RdDeviceRegistry.devices.first()

    @Test
    fun rendersEnglishStringsAndPreservesTestTags() {
        rule.setContent {
            KitTheme {
                BiometricCaptureStep(
                    state = BiometricCaptureState.NoRdApp(listOf(device)),
                    onCapture = {},
                    onInstallRd = {},
                    locale = "en",
                )
            }
        }

        rule.onNodeWithTag("biometric-step").assertIsDisplayed()
        rule.onNodeWithTag("biometric-step-install").assertIsDisplayed()
        rule.onNodeWithTag("biometric-step-capture").assertIsDisplayed()
        rule.onNodeWithText("RD service not installed").assertIsDisplayed()
        rule.onNodeWithText("Install ${device.rdServiceAppName}").assertIsDisplayed()
        rule.onNodeWithText("Capture fingerprint").assertIsDisplayed()
    }

    @Test
    fun rendersHindiStringsWhenLocaleIsHi() {
        rule.setContent {
            KitTheme {
                BiometricCaptureStep(
                    state = BiometricCaptureState.QualityTooLow(device = device, qScore = 42, minQuality = 60),
                    onCapture = {},
                    locale = "hi",
                )
            }
        }

        rule.onNodeWithTag("biometric-step").assertIsDisplayed()
        rule.onNodeWithTag("biometric-step-capture").assertIsDisplayed()
        rule.onNodeWithText(
            BiometricStrings.text(
                BiometricStrings.KEY_QUALITY_TOO_LOW,
                args = mapOf("qScore" to 42, "minQuality" to 60),
                locale = "hi",
            ),
        ).assertIsDisplayed()
        rule.onNodeWithText(
            BiometricStrings.text(BiometricStrings.KEY_ACTION_RETRY, locale = "hi"),
        ).assertIsDisplayed()
    }
}
