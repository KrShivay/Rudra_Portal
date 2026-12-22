package dev.rd.kit.camera

import android.app.Activity
import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import dev.rd.kit.core.FieldKit
import dev.rd.kit.core.applyKitFlagSecure
import dev.rd.kit.core.brand.KitRoot
import dev.rd.kit.camera.ui.CaptureScreen
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json

object CameraKit {
    const val MODULE = "camera"
}

class CaptureActivity : ComponentActivity() {
    private val json = Json { ignoreUnknownKeys = true }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (FieldKit.isInitialized) {
            applyKitFlagSecure(FieldKit.isSecureScreensEnabled())
        }
        val request = intent.getStringExtra(CaptureContract.EXTRA_REQUEST_JSON)?.let { raw ->
            runCatching { json.decodeFromString<CaptureRequest>(raw) }.getOrNull()
        } ?: CaptureRequest()

        setContent {
            KitRoot {
                CaptureScreen(
                    request = request,
                    onResult = ::finishWithResult,
                )
            }
        }
    }

    private fun finishWithResult(result: CaptureResult) {
        val data = Intent().putExtra(CaptureContract.EXTRA_RESULT_JSON, json.encodeToString(result))
        setResult(if (result is CaptureResult.Cancelled) Activity.RESULT_CANCELED else Activity.RESULT_OK, data)
        finish()
    }
}
