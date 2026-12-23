package dev.rd.onboarding

import android.app.Activity
import android.content.Context
import android.content.Intent
import androidx.activity.result.contract.ActivityResultContract
import java.lang.ref.WeakReference
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.Json

class OnboardingContract : ActivityResultContract<OnboardingRequest, OnboardingResult>() {
    override fun createIntent(context: Context, input: OnboardingRequest): Intent {
        val intent = Intent(context, OnboardingActivity::class.java)
            .putExtra(REQUEST, Json.encodeToString(OnboardingRequest.serializer(), input))
        input.logger?.let { logger ->
            val key = UUID.randomUUID().toString()
            loggers[key] = WeakReference(logger)
            pruneLoggers()
            intent.putExtra(LOGGER_ID, key)
        }
        return intent
    }

    override fun parseResult(resultCode: Int, intent: Intent?): OnboardingResult = when (resultCode) {
        Activity.RESULT_CANCELED -> OnboardingResult.Cancelled
        Activity.RESULT_OK -> decodePayload {
            intent?.getStringExtra(RESULT)?.let {
                Json.decodeFromString(OnboardingResult.serializer(), it)
            }
        } ?: OnboardingResult.Failed("INVALID_RESULT")
        else -> OnboardingResult.Failed("INVALID_RESULT_CODE")
    }

    internal companion object {
        private const val REQUEST = "dev.rd.onboarding.REQUEST"
        private const val RESULT = "dev.rd.onboarding.RESULT"
        private const val LOGGER_ID = "dev.rd.onboarding.LOGGER_ID"
        private val loggers = ConcurrentHashMap<String, WeakReference<OnboardingLogger>>()

        fun readRequest(intent: Intent): OnboardingRequest? = decodePayload {
            intent.getStringExtra(REQUEST)?.let {
                Json.decodeFromString(OnboardingRequest.serializer(), it)
            }
        }

        fun takeLogger(intent: Intent): OnboardingLogger? =
            intent.getStringExtra(LOGGER_ID)?.let { key ->
                intent.removeExtra(LOGGER_ID)
                loggers.remove(key)?.get()
            }

        private fun pruneLoggers() {
            if (loggers.size <= 32) return
            loggers.entries.removeIf { it.value.get() == null }
        }

        fun clearRequest(intent: Intent) {
            intent.removeExtra(REQUEST)
        }

        fun resultIntent(result: OnboardingResult): Intent =
            Intent().putExtra(RESULT, Json.encodeToString(OnboardingResult.serializer(), result))

        private inline fun <T> decodePayload(block: () -> T?): T? = try {
            block()
        } catch (_: SerializationException) {
            null
        } catch (_: IllegalArgumentException) {
            null
        }
    }
}
