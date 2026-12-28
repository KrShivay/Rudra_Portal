package com.application.rdagent.frame

import android.content.ComponentName
import androidx.activity.ComponentActivity
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import com.application.rdagent.common.ServiceConfig
import dev.rd.kit.ui.theme.KitTheme
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.rules.RuleChain
import org.junit.rules.TestRule
import org.junit.runners.model.Statement
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class ServiceOffScreenTest {
    /** The release unit-test manifest has no Compose host activity, so register it here. */
    private val hostActivity = TestRule { base, _ ->
        object : Statement() {
            override fun evaluate() {
                val app = RuntimeEnvironment.getApplication()
                shadowOf(app.packageManager)
                    .addActivityIfNotPresent(ComponentName(app, ComponentActivity::class.java))
                base.evaluate()
            }
        }
    }
    private val rule = createComposeRule()

    @get:Rule
    val rules: RuleChain = RuleChain.outerRule(hostActivity).around(rule)

    private val clicks = mutableListOf<String>()

    private fun show(register: Boolean) = rule.setContent {
        KitTheme {
            ServiceOffScreen(
                serviceId = "dmt",
                title = "Money transfer",
                register = register,
                onBack = { clicks += "back" },
                onRegister = { clicks += "register" },
                onContactSupport = { clicks += "support" },
                onViewReports = { clicks += "reports" },
            )
        }
    }

    @Test
    fun registerOffersTheRegistrationScreen() {
        show(register = true)
        rule.onNodeWithTag("dmt-access-unavailable").assertIsDisplayed()
        rule.onNodeWithTag("dmt-access-unavailable-register").performClick()
        assertEquals(listOf("register"), clicks)
    }

    @Test
    fun unavailableKeepsSupportAndReportsOpen() {
        show(register = false)
        rule.onNodeWithTag("service-unavailable").assertIsDisplayed()
        rule.onNodeWithTag("service-unavailable-support").performClick()
        rule.onNodeWithTag("service-unavailable-reports").performClick()
        assertEquals(listOf("support", "reports"), clicks)
    }

    @Test
    fun servicesTabKeepsAnUnfinishedPaymentReachableAndSaysWhy() {
        rule.setContent {
            KitTheme {
                ServicesTabContent(
                    services = ServiceConfig(setOf("bbps"), registerServices = setOf("dmt")),
                    hasUnfinished = { it == "pg" },
                    language = "en",
                    onOpenModule = {},
                )
            }
        }
        rule.onNodeWithTag("service-unavailable-notice").assertIsDisplayed()
        rule.onNodeWithTag("service-tile-pg").assertIsDisplayed()
        rule.onNodeWithTag("service-tile-dmt").assertIsDisplayed()
        rule.onNodeWithTag("service-tile-upi").assertDoesNotExist()
    }
}
