package dev.rd.kit.forms

import dev.rd.kit.core.config.FormStep
import dev.rd.kit.core.config.JourneyConfig
import dev.rd.kit.core.config.SdkConfigJson
import dev.rd.kit.core.store.SecureStore
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.JsonElement

@Serializable
data class JourneyDraft(
    val journeyId: String,
    val journeyVersion: Int,
    val currentStepId: String,
    val currentPageIndex: Int = 0,
    val values: Map<String, JsonElement>,
    val savedAtEpochMs: Long,
) {
    override fun toString(): String =
        "JourneyDraft(journeyId=$journeyId, currentStepId=$currentStepId, values=<redacted ${values.size}>)"
}

/**
 * Encrypted draft persistence backed by [SecureStore].
 * Fields marked `sensitive = true` are stripped and never written to disk.
 */
class DraftStore(
    private val secureStore: SecureStore,
    private val clock: () -> Long = System::currentTimeMillis,
) {
    fun saveDraft(
        journey: JourneyConfig,
        currentStepId: String,
        currentPageIndex: Int,
        values: Map<String, Any?>,
    ) {
        if (!journey.offline.drafts) return
        val sensitiveKeys = collectSensitiveKeys(journey)
        val filtered = values.filterKeys { it !in sensitiveKeys }
        val draft = JourneyDraft(
            journeyId = journey.id,
            journeyVersion = journey.version,
            currentStepId = currentStepId,
            currentPageIndex = currentPageIndex,
            values = filtered.mapValues { (_, v) -> JsonHelpers.anyToJsonElement(v) },
            savedAtEpochMs = clock(),
        )
        secureStore.putString(keyFor(journey.id), SdkConfigJson.encodeToString(draft))
    }

    fun loadDraft(journey: JourneyConfig): JourneyDraft? {
        if (!journey.offline.drafts) return null
        val key = keyFor(journey.id)
        val raw = runCatching { secureStore.getString(key) }.getOrNull() ?: return null
        val draft = runCatching { SdkConfigJson.decodeFromString<JourneyDraft>(raw) }.getOrNull() ?: run {
            secureStore.remove(key)
            return null
        }
        val maxAgeMs = journey.offline.maxAgeHours.coerceAtLeast(1) * 3_600_000L
        if (clock() - draft.savedAtEpochMs > maxAgeMs) {
            secureStore.remove(key)
            return null
        }
        if (draft.journeyVersion != journey.version) {
            secureStore.remove(key)
            return null
        }
        return draft
    }

    fun clearDraft(journeyId: String) {
        secureStore.remove(keyFor(journeyId))
    }

    private fun keyFor(journeyId: String): String =
        "forms_draft_${journeyId.replace(Regex("[^a-zA-Z0-9._-]"), "_")}"

    companion object {
        fun collectSensitiveKeys(journey: JourneyConfig): Set<String> = buildSet {
            for (step in journey.steps) {
                if (step is FormStep) {
                    for (page in step.pages) {
                        for (field in page.fields) {
                            if (field.sensitive == true) add(field.key)
                        }
                    }
                }
            }
        }
    }
}
