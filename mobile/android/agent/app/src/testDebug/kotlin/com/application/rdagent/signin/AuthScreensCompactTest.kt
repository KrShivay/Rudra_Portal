package com.application.rdagent.signin

import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.unit.Density
import dev.rd.kit.ui.theme.KitTheme
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "w360dp-h640dp")
class AuthScreensCompactTest {
    @get:Rule
    val rule = createComposeRule()

    private fun renderAtLargeFont(state: SignInUiState) {
        rule.setContent {
            val base = LocalDensity.current
            CompositionLocalProvider(LocalDensity provides Density(base.density, fontScale = 1.3f)) {
                KitTheme {
                    SignInFlowScreen(
                        state = state,
                        appVersionLabel = "v0.1.0",
                        agentCode = "10000001",
                        logoUrl = "https://example.com/logo.png",
                        onSubmitLogin = { _, _, _ -> },
                        onRefreshCaptcha = {},
                        onSubmitOtp = {},
                        onResendOtp = {},
                        onBackToSignIn = {},
                        onSubmitPinSetup = { _, _ -> },
                        onEnableBiometric = {},
                        onSkipBiometric = {},
                        onSubmitUnlockPin = {},
                        onUnlockWithBiometric = {},
                        onForgotPin = {},
                        onDismissOutcome = {},
                    )
                }
            }
        }
    }

    @Test
    fun splashRendersAt360x640FontScale13WithoutClipping() {
        renderAtLargeFont(SignInUiState(step = SignInStep.SPLASH))
        rule.onNodeWithTag("agent-splash").assertIsDisplayed()
        rule.onNodeWithTag("brand-logo").assertIsDisplayed()
        rule.onNodeWithTag("splash-trust-strip").assertIsDisplayed()
    }

    @Test
    fun signInRendersHeroFormPostersAndFooterAt360x640FontScale13() {
        renderAtLargeFont(SignInUiState(step = SignInStep.SIGN_IN, captchaId = "c1"))
        rule.onNodeWithTag("brand-logo").assertIsDisplayed()
        rule.onNodeWithTag("signin-mobile").performScrollTo().assertIsDisplayed()
        rule.onNodeWithTag("signin-submit").performScrollTo().assertIsDisplayed()
        rule.onNodeWithTag("signin-intro-poster").performScrollTo().assertIsDisplayed()
        rule.onNodeWithTag("auth-trust-footer").performScrollTo().assertIsDisplayed()
    }

    @Test
    fun unlockRendersGreetingPinAndFooterWithoutPostersAt360x640FontScale13() {
        renderAtLargeFont(
            SignInUiState(
                step = SignInStep.UNLOCK,
                maskedMobile = "XXXXXX3210",
                biometricEnabled = true,
                biometricHardwareAvailable = true,
            ),
        )
        rule.onNodeWithTag("brand-logo").assertIsDisplayed()
        rule.onNodeWithTag("unlock-greeting-badge").assertIsDisplayed()
        rule.onNodeWithTag("unlock-pin-input").performScrollTo().assertIsDisplayed()
        rule.onNodeWithTag("unlock-submit").performScrollTo().assertIsDisplayed()
        rule.onNodeWithTag("auth-trust-footer").performScrollTo().assertIsDisplayed()
        rule.onNodeWithTag("poster-carousel").assertDoesNotExist()
    }

    @Test
    fun pinSetupRendersInputsAndFooterWithoutPostersAt360x640FontScale13() {
        renderAtLargeFont(SignInUiState(step = SignInStep.PIN_SETUP))
        rule.onNodeWithTag("brand-logo").assertIsDisplayed()
        rule.onNodeWithTag("pin-setup-input").performScrollTo().assertIsDisplayed()
        rule.onNodeWithTag("pin-setup-confirm").performScrollTo().assertIsDisplayed()
        rule.onNodeWithTag("pin-setup-submit").performScrollTo().assertIsDisplayed()
        rule.onNodeWithTag("auth-trust-footer").performScrollTo().assertIsDisplayed()
        rule.onNodeWithTag("poster-carousel").assertDoesNotExist()
    }
}
