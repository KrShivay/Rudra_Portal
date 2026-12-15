package com.application.rdagent.sandbox

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import com.application.rdagent.common.ui.TpinSheet
import dev.rd.kit.ui.components.KitListItem
import dev.rd.kit.ui.components.KitTopAppBar
import dev.rd.kit.ui.theme.KitTheme

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            KitTheme {
                val navController = rememberNavController()
                val tpinController = remember { SandboxTpinController() }
                val host = remember(navController, tpinController) {
                    SandboxAgentHost(navController, tpinController)
                }
                val tpinPrompt by tpinController.current.collectAsState()

                Box(modifier = Modifier.fillMaxSize()) {
                    NavHost(navController = navController, startDestination = "services") {
                        composable("services") {
                            Column {
                                KitTopAppBar("Agent sandbox")
                                LazyColumn {
                                    items(sandboxModules) { module ->
                                        KitListItem(
                                            title = module.defaultTitle,
                                            subtitle = module.id,
                                            onClick = { navController.navigate(module.startRoute) },
                                        )
                                    }
                                }
                            }
                        }
                        sandboxModules.forEach { it.register(this, host) }
                    }

                    val activePrompt = tpinPrompt
                    if (activePrompt != null) {
                        TpinSheet(
                            title = activePrompt.request.title,
                            amountPaise = activePrompt.request.amountPaise,
                            error = activePrompt.request.errorCode,
                            attemptsLeft = activePrompt.request.attemptsLeft,
                            busy = activePrompt.busy,
                            onSubmit = { digits -> tpinController.submit(digits) },
                            onDismiss = { tpinController.dismiss() },
                        )
                    }
                }
            }
        }
    }
}
