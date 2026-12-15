package com.application.rdagent

import android.content.Intent
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.ActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/** The app root owns the launcher for both AePS capture destinations. */
internal class RdActivityResultBridge {
    private var launchIntent: ((Intent) -> Unit)? = null
    private var pending: CompletableDeferred<ActivityResult?>? = null

    @Composable
    fun Bind(isRecreating: () -> Boolean) {
        val launcher = rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
            val waiting = pending
            pending = null
            waiting?.complete(result)
        }
        DisposableEffect(launcher) {
            val launch: (Intent) -> Unit = { launcher.launch(it) }
            launchIntent = launch
            onDispose {
                if (launchIntent === launch) {
                    launchIntent = null
                    if (!isRecreating()) {
                        pending?.complete(null)
                        pending = null
                    }
                }
            }
        }
    }

    suspend fun launch(intent: Intent): ActivityResult? = withContext(Dispatchers.Main.immediate) {
        val start = launchIntent ?: return@withContext null
        if (pending != null) return@withContext null

        val result = CompletableDeferred<ActivityResult?>()
        pending = result
        try {
            start(intent)
        } catch (error: RuntimeException) {
            pending = null
            throw error
        }
        // Keep this slot until Android delivers the result, even if the caller leaves the screen.
        result.await()
    }
}
