package com.application.rdagent.signin

import android.Manifest
import android.app.Application
import androidx.activity.result.ActivityResultRegistry
import androidx.activity.result.ActivityResultRegistryOwner
import androidx.activity.result.contract.ActivityResultContract
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.core.app.ActivityOptionsCompat
import androidx.activity.compose.LocalActivityResultRegistryOwner
import com.application.rdagent.common.ui.AgentStrings
import dev.rd.kit.ui.theme.KitTheme
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class SignInLocationPromptTest {

    @get:Rule
    val rule = createComposeRule()

    private fun app(): Application = RuntimeEnvironment.getApplication()

    private fun deniedPermissionRegistryOwner(): ActivityResultRegistryOwner =
        object : ActivityResultRegistryOwner {
            override val activityResultRegistry: ActivityResultRegistry = object : ActivityResultRegistry() {
                override fun <I, O> onLaunch(
                    requestCode: Int,
                    contract: ActivityResultContract<I, O>,
                    input: I,
                    options: ActivityOptionsCompat?,
                ) {
                    @Suppress("UNCHECKED_CAST")
                    dispatchResult(
                        requestCode,
                        mapOf(
                            Manifest.permission.ACCESS_FINE_LOCATION to false,
                            Manifest.permission.ACCESS_COARSE_LOCATION to false,
                        ) as O,
                    )
                }
            }
        }

    @Test
    fun showsExplanationPromptWhenPermissionMissingAndAllowsSkip() {
        shadowOf(app()).denyPermissions(
            Manifest.permission.ACCESS_FINE_LOCATION,
            Manifest.permission.ACCESS_COARSE_LOCATION,
        )
        var dismissed = false

        rule.setContent {
            KitTheme {
                SignInLocationPrompt(onDismissed = { dismissed = true })
            }
        }

        rule.onNodeWithTag("signin-location-dialog").assertIsDisplayed()
        rule.onNodeWithText(AgentStrings.en.signInLocationTitle).assertIsDisplayed()
        rule.onNodeWithText(AgentStrings.en.locationAllow).assertIsDisplayed()
        rule.onNodeWithText(AgentStrings.en.signInLocationNotNow).performClick()

        assertTrue(dismissed)
        rule.onNodeWithTag("signin-location-dialog").assertDoesNotExist()
    }

    @Test
    fun refusedPermissionExplainsAndAllowsRetryWithoutBlocking() {
        shadowOf(app()).denyPermissions(
            Manifest.permission.ACCESS_FINE_LOCATION,
            Manifest.permission.ACCESS_COARSE_LOCATION,
        )

        rule.setContent {
            CompositionLocalProvider(LocalActivityResultRegistryOwner provides deniedPermissionRegistryOwner()) {
                KitTheme {
                    SignInLocationPrompt()
                }
            }
        }

        rule.onNodeWithText(AgentStrings.en.locationAllow).performClick()
        rule.onNodeWithTag("signin-location-refused-banner").assertIsDisplayed()
        rule.onNodeWithText(AgentStrings.en.locationRetry).assertIsDisplayed()
        rule.onNodeWithText(AgentStrings.en.signInLocationContinue).performClick()
        rule.onNodeWithTag("signin-location-dialog").assertDoesNotExist()
    }

    @Test
    fun doesNotShowPromptWhenPermissionAlreadyGranted() {
        shadowOf(app()).grantPermissions(
            Manifest.permission.ACCESS_FINE_LOCATION,
            Manifest.permission.ACCESS_COARSE_LOCATION,
        )

        rule.setContent {
            KitTheme {
                SignInLocationPrompt()
            }
        }

        rule.onNodeWithTag("signin-location-dialog").assertDoesNotExist()
    }
}
