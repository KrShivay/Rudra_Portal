package com.application.rdagent.signin

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.assertIsFocused
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performImeAction
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.test.performTextInput
import androidx.test.core.app.ApplicationProvider
import com.application.rdagent.AppStrings
import dev.rd.kit.ui.theme.KitTheme
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

private const val LONG_PASSWORD = "Existing#Password2026-30-chars"

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class PasswordFieldsTest {
    @get:Rule
    val composeRule = createComposeRule()

    private var submittedPassword: String? = null

    private fun render(step: SignInStep) {
        val context = ApplicationProvider.getApplicationContext<Context>()
        (context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager)
            .setPrimaryClip(ClipData.newPlainText("test", "Pasted123"))
        composeRule.setContent {
            KitTheme {
                SignInFlowScreen(
                    state = SignInUiState(step = step, captchaId = "c1"),
                    appVersionLabel = "v0.1.0",
                    onSubmitLogin = { _, password, _ -> submittedPassword = password },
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

    private fun input(tag: String) = composeRule.onNode(hasSetTextAction() and hasAnyAncestor(hasTestTag(tag)))

    private fun text(tag: String) =
        input(tag).fetchSemanticsNode().config[androidx.compose.ui.semantics.SemanticsProperties.EditableText].text

    private fun assertPasteBlocked(tag: String, hint: String) {
        input(tag).performScrollTo().performSemanticsAction(SemanticsActions.RequestFocus)
        input(tag).performSemanticsAction(SemanticsActions.PasteText)
        composeRule.waitForIdle()
        assertEquals("", text(tag))
        composeRule.onNodeWithText(hint).assertExists()
    }

    @Test
    fun signInPasswordHasRevealButtonAndBlocksPaste() {
        render(SignInStep.SIGN_IN)
        composeRule.onNodeWithTag("kit-reveal-button", useUnmergedTree = true).assertExists()
        assertPasteBlocked("signin-password", AppStrings.passwordPasteBlocked)
    }

    @Test
    @Config(qualifiers = "hi")
    fun signInPasteHintIsHindi() {
        render(SignInStep.SIGN_IN)
        assertPasteBlocked("signin-password", AppStrings.hi.passwordPasteBlocked)
    }

    @Test
    fun signInKeepsImeOrderAndAcceptsALongExistingPassword() {
        render(SignInStep.SIGN_IN)
        input("signin-password").performScrollTo().performTextInput(LONG_PASSWORD)
        input("signin-password").performImeAction()
        input("signin-captcha").assertIsFocused()
        input("signin-captcha").performImeAction()
        composeRule.waitForIdle()
        assertEquals(30, LONG_PASSWORD.length)
        assertEquals(LONG_PASSWORD, submittedPassword)
    }

    @Test
    fun recoveryPasswordBlocksPasteShowsHintAndStopsAtTwenty() {
        render(SignInStep.FORGOT_PASSWORD_RESET)
        composeRule.onNodeWithText(AppStrings.recoveryPasswordHint).assertExists()
        assertPasteBlocked("recovery-new-password", AppStrings.passwordPasteBlocked)
        input("recovery-new-password").performTextInput("a".repeat(20))
        input("recovery-new-password").performSemanticsAction(SemanticsActions.SetSelection) { it(20, 20, false) }
        input("recovery-new-password").performTextInput("1")
        composeRule.waitForIdle()
        assertEquals(20, text("recovery-new-password").length)
    }

    @Test
    @Config(qualifiers = "hi")
    fun recoveryHintAndPasteMessageAreHindi() {
        render(SignInStep.FORGOT_PASSWORD_RESET)
        composeRule.onNodeWithText(AppStrings.hi.recoveryPasswordHint).assertExists()
        assertPasteBlocked("recovery-new-password", AppStrings.hi.passwordPasteBlocked)
    }
}
