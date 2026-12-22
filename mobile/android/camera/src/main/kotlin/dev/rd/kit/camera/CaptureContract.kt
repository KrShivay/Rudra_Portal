package dev.rd.kit.camera

import android.app.Activity
import android.content.Context
import android.content.Intent
import androidx.activity.result.contract.ActivityResultContract
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json

class CaptureContract : ActivityResultContract<CaptureRequest, CaptureResult>() {
    private val json = Json { ignoreUnknownKeys = true }

    override fun createIntent(context: Context, input: CaptureRequest): Intent =
        Intent(context, CaptureActivity::class.java).apply {
            putExtra(EXTRA_REQUEST_JSON, json.encodeToString(input))
        }

    override fun parseResult(resultCode: Int, intent: Intent?): CaptureResult {
        if (resultCode != Activity.RESULT_OK || intent == null) {
            return CaptureResult.Cancelled
        }
        val raw = intent.getStringExtra(EXTRA_RESULT_JSON) ?: return CaptureResult.Cancelled
        return runCatching { json.decodeFromString<CaptureResult>(raw) }
            .getOrElse { CaptureResult.Failed("RESULT_PARSE_ERROR", it.message ?: "Unable to parse capture result") }
    }

    internal companion object {
        const val EXTRA_REQUEST_JSON = "dev.rd.kit.camera.REQUEST_JSON"
        const val EXTRA_RESULT_JSON = "dev.rd.kit.camera.RESULT_JSON"
    }
}
