package com.application.rdagent.signin

import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsNode
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import com.application.rdagent.AppStrings
import com.application.rdagent.DebugSettingsStrings
import com.application.rdagent.createBackendFactory
import dev.rd.kit.ui.theme.KitTheme
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

private const val TEST_CAPTCHA_IMAGE =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class SignInScreensTest {
    @get:Rule
    val composeRule = createComposeRule()

    @Test
    fun signInFormShowsValidationErrors() {
        composeRule.setContent {
            KitTheme {
                SignInFlowScreen(
                    state = SignInUiState(
                        step = SignInStep.SIGN_IN,
                        captchaId = "c1",
                        captchaImage = TEST_CAPTCHA_IMAGE,
                        mobileError = AppStrings.mobileErrorInvalid,
                        passwordError = AppStrings.passwordErrorEmpty,
                    ),
                    developerPanel = createBackendFactory().developerPanel,
                    appVersionLabel = "v0.1.0",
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
        composeRule.onNodeWithText(AppStrings.mobileErrorInvalid).assertIsDisplayed()
        composeRule.onNodeWithText(AppStrings.passwordErrorEmpty).assertIsDisplayed()
    }

    @Test
    fun signInFormOpensLegalPagesBeforeSignIn() {
        composeRule.setContent {
            KitTheme {
                SignInFlowScreen(
                    state = SignInUiState(step = SignInStep.SIGN_IN, captchaId = "c1", captchaImage = TEST_CAPTCHA_IMAGE),
                    appVersionLabel = "v0.1.0",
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
        composeRule.onNodeWithTag("signin-legal-privacy", useUnmergedTree = true).performScrollTo().performClick()
        composeRule.onNodeWithTag("legal-screen-privacy").assertExists()
        composeRule.onNodeWithTag("signin-submit").assertDoesNotExist()
    }

    @Test
    fun otpScreenShowsResendCountdown() {
        composeRule.setContent {
            KitTheme {
                SignInFlowScreen(
                    state = SignInUiState(
                        step = SignInStep.OTP,
                        maskedMobile = "XXXXXX3210",
                        resendInSeconds = 25,
                        sendsLeft = 2,
                    ),
                    appVersionLabel = "v0.1.0",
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
        composeRule.onNodeWithTag("kit-resend-countdown").assertIsDisplayed()
    }

    @Test
    fun pinSetupShowsMismatchError() {
        composeRule.setContent {
            KitTheme {
                SignInFlowScreen(
                    state = SignInUiState(
                        step = SignInStep.PIN_SETUP,
                        confirmPinError = AppStrings.pinErrorMismatch,
                    ),
                    appVersionLabel = "v0.1.0",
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
        composeRule.onNodeWithText(AppStrings.pinErrorMismatch).assertIsDisplayed()
    }

    @Test
    fun unlockShowsAttemptsLeftAndDevTriggerHiddenInReleaseMode() {
        composeRule.setContent {
            KitTheme {
                SignInFlowScreen(
                    state = SignInUiState(
                        step = SignInStep.UNLOCK,
                        unlockError = "Incorrect app PIN.",
                        attemptsLeft = 2,
                    ),
                    appVersionLabel = "v0.1.0",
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
        composeRule.onNodeWithText("Incorrect app PIN. 2 attempts left.").assertIsDisplayed()
        composeRule.onNodeWithTag("brand-mark-dev-trigger").assertDoesNotExist()
    }

    @Test
    fun signInHidesDevTriggerWhenDeveloperSettingsDisabled() {
        composeRule.setContent {
            KitTheme {
                SignInFlowScreen(
                    state = SignInUiState(step = SignInStep.SIGN_IN, captchaImage = TEST_CAPTCHA_IMAGE),
                    appVersionLabel = "v0.1.0",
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
        composeRule.onNodeWithTag("brand-mark-dev-trigger").assertDoesNotExist()
        composeRule.onNodeWithText(DebugSettingsStrings.devActiveBadge).assertDoesNotExist()
    }

    @Test
    fun allClickableNodesHaveTestTags() {
        composeRule.setContent {
            KitTheme {
                SignInFlowScreen(
                    state = SignInUiState(
                        step = SignInStep.SIGN_IN,
                        captchaId = "c-1",
                        captchaImage = TEST_CAPTCHA_IMAGE,
                    ),
                    developerPanel = null,
                    appVersionLabel = "v1.0.0",
                    agentCode = null,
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
        assertNoUntaggedClickableNodes()
    }

    @Test
    fun captchaImageDisplaysRefreshesAndAutoRefreshesBeforeExpiry() {
        var refreshes = 0
        val currentState = androidx.compose.runtime.mutableStateOf(
            SignInUiState(
                step = SignInStep.SIGN_IN,
                captchaId = "c-1",
                captchaImage = TEST_CAPTCHA_IMAGE,
                captchaLength = 5,
                captchaExpiresInSeconds = 10,
            ),
        )
        composeRule.setContent {
            KitTheme {
                SignInFlowScreen(
                    state = currentState.value,
                    appVersionLabel = "v1.0.0",
                    onSubmitLogin = { _, _, _ -> },
                    onRefreshCaptcha = { refreshes += 1 },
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
        composeRule.onNodeWithTag("signin-captcha-image").assertIsDisplayed()
        composeRule.onNodeWithContentDescription(AppStrings.captchaImageAlt).assertIsDisplayed()
        composeRule.onNodeWithTag("signin-captcha-refresh").performClick()
        assert(refreshes == 1)
        composeRule.mainClock.advanceTimeBy(5_100L)
        composeRule.waitForIdle()
        assert(refreshes >= 2)
    }

    @Test
    fun recoveryScreensHaveTestTagsAndShowProofAttemptsLeft() {
        val steps = listOf(
            SignInUiState(
                step = SignInStep.SIM_BINDING_DISCLOSURE,
                simBindingDestination = "+919999999999",
                simBindingPayload = "RDA 123456",
            ),
            SignInUiState(
                step = SignInStep.SIM_BINDING_SIM_SELECT,
                simSlots = listOf(
                    SimSlotInfo(1, 0, "SIM 1", "Airtel"),
                    SimSlotInfo(2, 1, "SIM 2", "Jio"),
                ),
                selectedSimSubscriptionId = 1,
            ),
            SignInUiState(
                step = SignInStep.SIM_BINDING_POLLING,
                loading = false,
                simBindingError = "Verification confirmation timed out.",
            ),
            SignInUiState(step = SignInStep.FORGOT_PASSWORD_MOBILE, captchaId = "c-1", captchaImage = TEST_CAPTCHA_IMAGE),
            SignInUiState(step = SignInStep.FORGOT_PASSWORD_OTP, maskedMobile = "XXXXXX3210", resendInSeconds = 20, sendsLeft = 2),
            SignInUiState(step = SignInStep.FORGOT_PASSWORD_RESEND, captchaId = "c-2", captchaImage = TEST_CAPTCHA_IMAGE),
            SignInUiState(
                step = SignInStep.FORGOT_PASSWORD_RESET,
                recoveryProofError = "PAN did not match.",
                attemptsLeft = 2L,
            ),
            SignInUiState(step = SignInStep.FORGOT_PASSWORD_SUCCESS),
        )
        val currentState = androidx.compose.runtime.mutableStateOf(steps.first())
        composeRule.setContent {
            KitTheme {
                SignInFlowScreen(
                    state = currentState.value,
                    developerPanel = null,
                    appVersionLabel = "v1.0.0",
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
        for (uiState in steps) {
            currentState.value = uiState
            composeRule.waitForIdle()
            if (uiState.step == SignInStep.FORGOT_PASSWORD_RESET) {
                composeRule.onNodeWithText("PAN did not match. 2 attempts left.").performScrollTo().assertIsDisplayed()
            }
            assertNoUntaggedClickableNodes()
        }
    }

    private fun assertNoUntaggedClickableNodes() {
        val untagged = composeRule.onAllNodes(hasClickAction()).fetchSemanticsNodes().filter { node ->
            SemanticsProperties.TestTag !in node.config &&
                !(SemanticsActions.SetText in node.config && hasTaggedAncestor(node))
        }
        assertTrue(
            "Untagged clickable nodes: ${untagged.map { it.config.getOrNull(SemanticsProperties.Text) ?: it.config.getOrNull(SemanticsProperties.ContentDescription) }}",
            untagged.isEmpty(),
        )
    }

    private fun hasTaggedAncestor(node: SemanticsNode): Boolean {
        var cur = node.parent
        while (cur != null) {
            if (SemanticsProperties.TestTag in cur.config) return true
            cur = cur.parent
        }
        return false
    }
}
