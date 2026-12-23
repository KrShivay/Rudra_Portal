package dev.rd.kit.forms

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContract
import dev.rd.kit.core.FieldKit
import dev.rd.kit.core.applyKitFlagSecure
import dev.rd.kit.core.brand.KitRoot
import dev.rd.kit.core.config.JourneyConfig
import dev.rd.kit.core.config.SdkConfigJson
import dev.rd.kit.forms.ui.JourneyHost
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement

@Serializable
data class FormRequest(
    val journeyId: String,
    val journeyJson: String? = null,
    val prefill: Map<String, String> = emptyMap(),
    val locale: String? = null,
    val allowDraftResume: Boolean = true,
) {
    override fun toString(): String =
        "FormRequest(journeyId=$journeyId, prefill=<redacted ${prefill.size}>)"
}

@Serializable
sealed interface FormResult {
    @Serializable
    data class Completed(
        val journeyId: String,
        val submissionRef: String? = null,
        val message: String = "",
        /** Attendance: the server already had this event (HTTP 200, `duplicate: true`). */
        val duplicate: Boolean = false,
        /** Attendance: ISO instant the event was recorded. */
        val recordedAt: String? = null,
    ) : FormResult

    @Serializable
    data class Queued(
        val localId: String,
        val journeyId: String = "",
        val message: String = "",
    ) : FormResult

    @Serializable
    data class HostAction(
        val actionId: String,
        val values: Map<String, JsonElement> = emptyMap(),
    ) : FormResult {
        override fun toString(): String = "HostAction(actionId=$actionId, values=<redacted ${values.size}>)"
    }

    @Serializable
    data class Cancelled(
        val stepId: String? = null,
    ) : FormResult

    @Serializable
    data class PermissionDenied(
        val kind: String,
    ) : FormResult

    @Serializable
    data class Failed(
        val code: String,
        val message: String,
    ) : FormResult
}

class FormContract : ActivityResultContract<FormRequest, FormResult>() {
    private val json = Json { ignoreUnknownKeys = true }

    override fun createIntent(context: Context, input: FormRequest): Intent =
        Intent(context, FormActivity::class.java).apply {
            putExtra(EXTRA_REQUEST_JSON, json.encodeToString(input))
        }

    override fun parseResult(resultCode: Int, intent: Intent?): FormResult {
        if (resultCode != Activity.RESULT_OK || intent == null) {
            val stepId = intent?.getStringExtra(EXTRA_CANCELLED_STEP_ID)
            return FormResult.Cancelled(stepId)
        }
        val raw = intent.getStringExtra(EXTRA_RESULT_JSON) ?: return FormResult.Cancelled()
        return runCatching { json.decodeFromString<FormResult>(raw) }
            .getOrElse { FormResult.Failed("RESULT_PARSE_ERROR", it.message ?: "Unable to parse form result") }
    }

    internal companion object {
        const val EXTRA_REQUEST_JSON = "dev.rd.kit.forms.REQUEST_JSON"
        const val EXTRA_RESULT_JSON = "dev.rd.kit.forms.RESULT_JSON"
        const val EXTRA_CANCELLED_STEP_ID = "dev.rd.kit.forms.CANCELLED_STEP_ID"
    }
}

class FormActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (FieldKit.isInitialized) {
            applyKitFlagSecure(FieldKit.isSecureScreensEnabled())
        }
        val request = intent.getStringExtra(FormContract.EXTRA_REQUEST_JSON)?.let { raw ->
            runCatching { SdkConfigJson.decodeFromString<FormRequest>(raw) }.getOrNull()
        }
        if (request == null) {
            finishWithResult(FormResult.Failed("INVALID_REQUEST", "Missing form request"))
            return
        }
        request.locale?.let { locale ->
            if (FieldKit.isInitialized) {
                FieldKit.strings.setLocale(locale)
            }
        }
        val inlineJourney: JourneyConfig? = request.journeyJson?.let { raw ->
            runCatching { SdkConfigJson.decodeFromString<JourneyConfig>(raw) }.getOrNull()
        }

        setContent {
            KitRoot {
                JourneyHost(
                    journeyId = request.journeyId,
                    initialJourney = inlineJourney,
                    prefill = request.prefill,
                    allowDraftResume = request.allowDraftResume,
                    onResult = ::finishWithResult,
                )
            }
        }
    }

    private fun finishWithResult(result: FormResult) {
        val data = Intent().apply {
            putExtra(FormContract.EXTRA_RESULT_JSON, SdkConfigJson.encodeToString(result))
            if (result is FormResult.Cancelled && result.stepId != null) {
                putExtra(FormContract.EXTRA_CANCELLED_STEP_ID, result.stepId)
            }
        }
        setResult(if (result is FormResult.Cancelled) Activity.RESULT_CANCELED else Activity.RESULT_OK, data)
        finish()
    }
}
