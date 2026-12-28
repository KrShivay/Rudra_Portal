package com.application.rdagent

import android.content.Context
import android.content.Intent
import androidx.compose.material3.Text
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.test.core.app.ApplicationProvider
import com.application.rdagent.common.legal.LegalBrand
import com.application.rdagent.common.ui.AgentStrings
import com.application.rdagent.common.ui.rememberAgentStrings
import com.application.rdagent.upi.UpiStrings
import com.application.rdagent.upi.rememberUpiStrings
import dev.rd.kit.ui.components.KitOutcomeDialog
import dev.rd.kit.ui.components.KitOutcomeStatus
import dev.rd.kit.ui.components.LocalKitStrings
import dev.rd.kit.ui.theme.KitTheme
import java.util.Locale
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class AppLanguageTest {
    @get:Rule
    val rule = createComposeRule()

    @Test
    fun initialLanguageUsesDeviceHindiOrDefaultsToEnglish() {
        assertEquals("en", resolveInitialLanguage(persisted = null, deviceLocale = Locale.ENGLISH))
        assertEquals("hi", resolveInitialLanguage(persisted = null, deviceLocale = Locale.forLanguageTag("hi")))
        assertEquals("hi", resolveInitialLanguage(persisted = null, deviceLocale = Locale.forLanguageTag("hi-IN")))
        assertEquals("en", resolveInitialLanguage(persisted = "en", deviceLocale = Locale.forLanguageTag("hi")))
        assertEquals("hi", resolveInitialLanguage(persisted = "hi", deviceLocale = Locale.ENGLISH))
        assertEquals("en", resolveInitialLanguage(persisted = "fr", deviceLocale = Locale.forLanguageTag("hi")))
    }

    @Test
    fun setLanguagePersistsAndNormalizesInvalidValues() {
        val context = ApplicationProvider.getApplicationContext<Context>()
        AppGraph.init(context)

        AppGraph.setLanguage("hi")
        assertEquals("hi", AppGraph.language.value)
        val prefs = AppGraph.appContext.getSharedPreferences("rdagent.ui.settings", Context.MODE_PRIVATE)
        assertEquals("hi", prefs.getString("language", null))

        AppGraph.setLanguage("fr")
        assertEquals("en", AppGraph.language.value)
        assertEquals("en", prefs.getString("language", null))
    }

    @Test
    fun switchingLanguageUpdatesModuleStringsInCompose() {
        var currentLang by mutableStateOf("en")

        rule.setContent {
            ProvideAppLanguage(language = currentLang) {
                val appStrings = rememberAppStrings()
                val agentStrings = rememberAgentStrings()
                val upiStrings = rememberUpiStrings()
                Text(appStrings.signInTitle)
                Text(agentStrings.signInLocationTitle)
                Text(upiStrings.newCollection)
            }
        }

        rule.onNodeWithText(AppStrings.en.signInTitle).assertIsDisplayed()
        rule.onNodeWithText(AgentStrings.en.signInLocationTitle).assertIsDisplayed()
        rule.onNodeWithText(UpiStrings.en.newCollection).assertIsDisplayed()

        rule.runOnUiThread { currentLang = "hi" }
        rule.waitForIdle()

        rule.onNodeWithText(AppStrings.hi.signInTitle).assertIsDisplayed()
        rule.onNodeWithText(AgentStrings.hi.signInLocationTitle).assertIsDisplayed()
        rule.onNodeWithText(UpiStrings.hi.newCollection).assertIsDisplayed()

        rule.runOnUiThread { currentLang = "en" }
        rule.waitForIdle()

        rule.onNodeWithText(AppStrings.en.signInTitle).assertIsDisplayed()
        rule.onNodeWithText(AgentStrings.en.signInLocationTitle).assertIsDisplayed()
        rule.onNodeWithText(UpiStrings.en.newCollection).assertIsDisplayed()
    }

    @Test
    fun switchingLanguageUpdatesKitOutcomeDialogChromeInCompose() {
        var currentLang by mutableStateOf("en")

        rule.setContent {
            KitTheme {
                ProvideAppLanguage(language = currentLang) {
                    val agentStrings = rememberAgentStrings()
                    KitOutcomeDialog(
                        status = KitOutcomeStatus.Failed,
                        title = "Error",
                        message = "Failed",
                        closeLabel = agentStrings.outcomeClose,
                        onClose = {},
                        supportRef = "10000001",
                        requestId = "req-1",
                    )
                }
            }
        }

        rule.onNodeWithText("Details").assertIsDisplayed()

        rule.runOnUiThread { currentLang = "hi" }
        rule.waitForIdle()

        rule.onNodeWithText(AgentStrings.hi.outcomeDetails).assertIsDisplayed()
    }

    @Test
    fun signedOutFooterSwitchesLanguageAndDialsTheHelpline() {
        var currentLang by mutableStateOf("en")
        val context = ApplicationProvider.getApplicationContext<android.app.Application>()

        rule.setContent {
            KitTheme {
                ProvideAppLanguage(language = currentLang) {
                    CompositionLocalProvider(LocalPreAuthLanguage provides { currentLang = it }) {
                        AuthTrustFooter(appVersionLabel = "v1")
                    }
                }
            }
        }

        rule.onNodeWithText("Helpline: ${LegalBrand.phone}").assertIsDisplayed()
        rule.onNodeWithTag("auth-language-hi").performClick()
        rule.onNodeWithText("हेल्पलाइन: ${LegalBrand.phone}").assertIsDisplayed().performClick()
        rule.runOnIdle {
            assertEquals("hi", currentLang)
            val dial = shadowOf(context).nextStartedActivity
            assertEquals(Intent.ACTION_DIAL, dial.action)
            assertEquals("tel:${LegalBrand.phone}", dial.dataString)
        }
    }

    @Test
    fun moduleLocalizedTitlesReturnHindiWhenHi() {
        val expected = mapOf(
            "dashboard" to "होम",
            "recharge" to "रीचार्ज",
            "bbps" to "बिल भुगतान",
            "credit" to "क्रेडिट",
            "settlement" to "सेटलमेंट",
            "dmt" to "मनी ट्रांसफर",
            "pg" to "कार्ड भुगतान",
            "cms" to "नकद कलेक्शन",
            "network" to "मेरा नेटवर्क",
        )
        expected.forEach { (id, hiTitle) ->
            val module = allAgentModules.first { it.id == id }
            assertEquals(module.defaultTitle, module.localizedTitle("en"))
            assertEquals(hiTitle, module.localizedTitle("hi"))
        }
    }

    @Test
    fun provideAppLanguageUpdatesKitBackAndCloseSheetChrome() {
        var currentLang by mutableStateOf("en")

        rule.setContent {
            ProvideAppLanguage(language = currentLang) {
                val kitStrings = LocalKitStrings.current
                Text("${kitStrings.back}|${kitStrings.closeSheet}")
            }
        }

        rule.onNodeWithText("Back|Close sheet").assertIsDisplayed()

        rule.runOnUiThread { currentLang = "hi" }
        rule.waitForIdle()

        rule.onNodeWithText("वापस|शीट बंद करें").assertIsDisplayed()
    }
}
