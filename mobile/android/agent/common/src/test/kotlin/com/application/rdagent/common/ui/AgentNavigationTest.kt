package com.application.rdagent.common.ui

import androidx.activity.ComponentActivity
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.lifecycle.LifecycleOwner
import androidx.navigation.NavController
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import com.application.rdagent.common.AgentBackGuards
import com.application.rdagent.common.AgentNavigator
import com.application.rdagent.common.completedMoneyServiceId
import com.application.rdagent.common.openCompletedMoneyRoute
import com.application.rdagent.common.restartCompletedMoneyRoute
import dev.rd.kit.ui.components.KitButton
import dev.rd.kit.ui.theme.KitTheme
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class AgentNavigationTest {
    @get:Rule val rule = createAndroidComposeRule<ComponentActivity>()

    @Test
    fun historicalBackReturnsToTheReportAndFreshBackSkipsTheMoneyBranch() {
        lateinit var nav: NavController
        rule.setContent {
            val controller = rememberNavController()
            nav = controller
            NavHost(controller, startDestination = "frame") {
                composable("frame") {}
                composable("dashboard/report") {}
                composable("dmt/home") {}
                composable("dmt/confirm") {}
                composable("dashboard/receipt/{id}") {}
            }
        }
        rule.runOnIdle {
            nav.navigate("dashboard/report")
            nav.navigate("dashboard/receipt/old")
            assertNull(nav.currentBackStackEntry?.completedMoneyServiceId)
            nav.popBackStack()
            assertEquals("dashboard/report", nav.currentDestination?.route)

            nav.navigate("dmt/home")
            nav.navigate("dmt/confirm")
            nav.openCompletedMoneyRoute("dmt", "dashboard/receipt/new")
            assertEquals("dmt", nav.currentBackStackEntry?.completedMoneyServiceId)
            nav.popBackStack()
            assertEquals("dashboard/report", nav.currentDestination?.route)

            nav.navigate("dmt/home")
            nav.navigate("dmt/confirm")
            nav.openCompletedMoneyRoute("dmt", "dashboard/receipt/newer")
            var resets = 0
            nav.restartCompletedMoneyRoute("dmt", "dmt/home") { resets++ }
            assertEquals(1, resets)
            assertEquals("dmt/home", nav.currentDestination?.route)
            nav.popBackStack()
            assertEquals("dashboard/report", nav.currentDestination?.route)
        }
    }

    @Test
    fun systemAndToolbarBackShareTheCurrentDestinationsLeavePolicy() {
        val guards = AgentBackGuards()
        var leaves = 0
        var policy by mutableStateOf<AgentLeavePolicy?>(AgentLeavePolicy.Block("Sending transfer."))
        val navigator = object : AgentNavigator {
            override fun openService(serviceId: String, route: String?) = Unit
            override fun back() = guards.requestBack(rule.activity) { leaves++ }
            override fun sessionExpired() = Unit
            override suspend fun signOut() = Unit
            override fun registerLeaveGuard(owner: LifecycleOwner, onBack: (() -> Unit) -> Unit) =
                guards.register(owner, onBack)
        }
        rule.setContent {
            KitTheme {
                AgentLeaveGuard(navigator, policy)
                KitButton(label = "Back", onClick = navigator::back)
            }
        }
        rule.runOnIdle { rule.activity.onBackPressedDispatcher.onBackPressed() }
        rule.onNodeWithText("Sending transfer.").assertIsDisplayed()
        rule.onNodeWithText(AgentStrings.outcomeClose).performClick()
        assertEquals(0, leaves)

        rule.runOnIdle { policy = AgentLeavePolicy.Confirm("The QR code is live.") }
        rule.onNodeWithText("Back").performClick()
        rule.onNodeWithText("The QR code is live.").assertIsDisplayed()
        rule.onNodeWithText(AgentStrings.stay).performClick()
        assertEquals(0, leaves)

        rule.onNodeWithText("Back").performClick()
        rule.onNodeWithText(AgentStrings.leave).performClick()
        assertEquals(1, leaves)
        rule.runOnIdle { policy = null }
        rule.onNodeWithText("Back").performClick()
        assertEquals(2, leaves)
    }

    @Test
    fun openServicePopUpToPopsIntermediateHostedAndConfirmRoutes() {
        lateinit var nav: NavController
        rule.setContent {
            val controller = rememberNavController()
            nav = controller
            NavHost(controller, startDestination = "frame") {
                composable("frame") {}
                composable("pg/home") {}
                composable("pg/confirm") {}
                composable("pg/hosted") {}
                composable("pg/status") {}
            }
        }
        val navigator = object : AgentNavigator {
            override fun openService(serviceId: String, route: String?) {
                nav.navigate(route ?: "$serviceId/home")
            }

            override fun openServicePopUpTo(
                serviceId: String,
                route: String,
                popUpToRoute: String,
                inclusive: Boolean,
            ) {
                nav.navigate(route) {
                    popUpTo(popUpToRoute) { this.inclusive = inclusive }
                }
            }

            override fun back() {
                nav.popBackStack()
            }

            override fun sessionExpired() = Unit
            override suspend fun signOut() = Unit
        }
        rule.runOnIdle {
            navigator.openService("pg", "pg/home")
            navigator.openService("pg", "pg/confirm")
            navigator.openService("pg", "pg/hosted")
            navigator.openServicePopUpTo("pg", "pg/status", "pg/home")
            assertEquals("pg/status", nav.currentDestination?.route)

            navigator.back()
            assertEquals("pg/home", nav.currentDestination?.route)
        }
    }

    @Test
    fun stepProgressFormatIsLocalizedInEnglishAndHindi() {
        assertEquals("1 of 4", AgentStrings.en.stepProgressFormat(1, 4))
        assertEquals("4 में से 1", AgentStrings.hi.stepProgressFormat(1, 4))
    }
}
