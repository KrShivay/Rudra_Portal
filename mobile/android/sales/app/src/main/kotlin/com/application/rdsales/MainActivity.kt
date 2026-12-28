package com.application.rdsales

import android.os.Bundle
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import dev.rd.kit.ui.theme.KitBrand
import dev.rd.kit.ui.theme.KitTheme

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val backendFactory = SalesGraph.backendFactory
        // Always secure in release builds; debug builds may clear FLAG_SECURE only via Developer settings.
        applyFlagSecure(secure = true)

        setContent {
            val allowScreenshots by backendFactory.allowScreenshotsFlow(this).collectAsState()
            val appearance by SalesGraph.appearance.collectAsState()
            val palette by SalesGraph.palette.collectAsState()
            LaunchedEffect(allowScreenshots, backendFactory.allowScreenshotsAvailable) {
                val shouldSecure = !backendFactory.allowScreenshotsAvailable || !allowScreenshots
                applyFlagSecure(secure = shouldSecure)
            }
            KitTheme(
                brand = KitBrand.from(palette),
                appearance = appearance,
            ) {
                SalesRoot()
            }
        }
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
