package com.application.rdagent

import android.content.Intent
import android.os.Bundle
import android.view.WindowManager
import androidx.activity.compose.setContent
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.fragment.app.FragmentActivity
import com.application.rdagent.push.InAppDeepLinkRouter
import dev.rd.kit.ui.theme.KitTheme

class MainActivity : FragmentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        InAppDeepLinkRouter.extractTargetLink(intent)?.let(AppGraph::setPendingDeepLink)
        val backendFactory = createBackendFactory()
        // Always secure in release builds; debug builds may clear FLAG_SECURE only via Developer settings.
        applyFlagSecure(secure = true)

        setContent {
            val allowScreenshots by backendFactory.allowScreenshotsFlow(this).collectAsState()
            val appearance by AppGraph.appearance.collectAsState()
            LaunchedEffect(allowScreenshots, backendFactory.allowScreenshotsAvailable) {
                val shouldSecure = !backendFactory.allowScreenshotsAvailable || !allowScreenshots
                applyFlagSecure(secure = shouldSecure)
            }
            KitTheme(appearance = appearance) {
                AgentRoot(activity = this)
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        InAppDeepLinkRouter.extractTargetLink(intent)?.let(AppGraph::setPendingDeepLink)
    }

    private fun applyFlagSecure(secure: Boolean) {
        if (secure) {
            window.setFlags(
                WindowManager.LayoutParams.FLAG_SECURE,
                WindowManager.LayoutParams.FLAG_SECURE,
            )
        } else {
            window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
        }
    }
}
