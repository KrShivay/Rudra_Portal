package com.application.rdagent.frame

import androidx.compose.material3.DrawerValue
import androidx.compose.material3.ModalNavigationDrawer
import androidx.compose.material3.rememberDrawerState
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import com.application.rdagent.AppStrings
import com.application.rdagent.dashboard.DashboardRoutes
import com.application.rdagent.signin.SignInFlowScreen
import com.application.rdagent.signin.SignInStep
import com.application.rdagent.signin.SignInUiState
import dev.rd.kit.ui.theme.KitAppearance
import dev.rd.kit.ui.theme.KitTheme
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class AppFrameTest {
    @get:Rule
    val rule = createComposeRule()

    @Test
    fun drawerItemsRenderAndTriggerActions() {
        val navigated = mutableListOf<String>()
        var aboutOpened = false
        var registrationOpened = false
        var signOutRequested = false
        var selectedAppearance: KitAppearance? = null
        var selectedLanguage: String? = null

        rule.setContent {
            KitTheme {
                AppNavigationDrawerBody(
                    logoUrl = "https://example.com/logo.png",
                    agentCode = "10000001",
                    appearance = KitAppearance.System,
                    onSelectAppearance = { selectedAppearance = it },
                    language = "en",
                    onSelectLanguage = { selectedLanguage = it },
                    onNavigateSubPage = { navigated.add(it) },
                    onOpenAbout = { aboutOpened = true },
                    onOpenRegistration = { registrationOpened = true },
                    onRequestSignOut = { signOutRequested = true },
                )
            }
        }

        rule.onNodeWithTag("brand-logo").assertIsDisplayed()
        rule.onNodeWithTag("drawer-appearance-tabs").assertIsDisplayed()
        rule.onNodeWithTag("drawer-language-tabs").assertIsDisplayed()

        rule.onNodeWithText(AppStrings.drawerAppearanceDark).performScrollTo().performClick()
        rule.onNodeWithText(AppStrings.drawerLanguageHi).performScrollTo().performClick()
        rule.onNodeWithText(AppStrings.drawerRegistration).performScrollTo().performClick()
        rule.onNodeWithText(AppStrings.drawerSecurity).performScrollTo().performClick()
        rule.onNodeWithText(AppStrings.drawerDevices).performScrollTo().performClick()
        rule.onNodeWithText(AppStrings.drawerSupport).performScrollTo().performClick()
        rule.onNodeWithText(AppStrings.drawerTerms).performScrollTo().performClick()
        rule.onNodeWithText(AppStrings.drawerPrivacy).performScrollTo().performClick()
        rule.onNodeWithText(AppStrings.drawerPermissions).performScrollTo().performClick()
        rule.onNodeWithText(AppStrings.drawerAbout).performScrollTo().performClick()
        rule.onNodeWithText(AppStrings.drawerSignOut).performScrollTo().performClick()

        assertEquals(KitAppearance.Dark, selectedAppearance)
        assertEquals("hi", selectedLanguage)
        assertEquals(
            listOf(
                DashboardRoutes.PROFILE_SECURITY,
                DashboardRoutes.PROFILE_DEVICES,
                DashboardRoutes.PROFILE_SUPPORT,
                DashboardRoutes.PROFILE_TERMS,
                DashboardRoutes.PROFILE_PRIVACY,
                DashboardRoutes.PROFILE_PERMISSIONS,
            ),
            navigated,
        )
        assertTrue(registrationOpened)
        rule.onNodeWithTag("drawer-item-registration").performScrollTo().assertIsDisplayed()
        assertTrue(aboutOpened)
        assertTrue(signOutRequested)
    }

    @Test
    fun signInAndSplashRenderBrandLogoAndPreLoginPoster() {
        rule.setContent {
            KitTheme {
                SignInFlowScreen(
                    state = SignInUiState(step = SignInStep.SIGN_IN, captchaId = "c1"),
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
                    logoUrl = "https://example.com/logo.png",
                )
            }
        }

        rule.onNodeWithTag("brand-logo").assertIsDisplayed()
        rule.onNodeWithTag("signin-intro-poster").performScrollTo().assertIsDisplayed()
    }
}
