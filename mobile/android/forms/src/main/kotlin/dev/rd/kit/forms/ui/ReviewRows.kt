package dev.rd.kit.forms.ui

import dev.rd.kit.core.config.CaptureStep
import dev.rd.kit.core.config.ChoiceStep
import dev.rd.kit.core.config.FieldOptions
import dev.rd.kit.core.config.FieldType
import dev.rd.kit.core.config.FormField
import dev.rd.kit.core.config.FormStep
import dev.rd.kit.core.config.JourneyConfig
import dev.rd.kit.core.config.ScheduleStep
import dev.rd.kit.forms.FormsStrings
import kotlin.math.roundToInt

internal data class ReviewRow(val label: String, val value: String)

/**
 * Review list built from the journey config, in step/field order. Only keys the config labels are
 * listed; values are shown as option labels or short summaries. Never exposes file paths, raw
 * coordinates or internal keys (`#flags`, prefill-only values).
 */
internal fun buildReviewRows(
    journey: JourneyConfig,
    values: Map<String, Any?>,
    sensitiveKeys: Set<String>,
): List<ReviewRow> {
    val rows = mutableListOf<ReviewRow>()
    val seen = mutableSetOf<String>()

    fun add(key: String, label: String, value: String?) {
        if (value.isNullOrBlank() || !seen.add(key)) return
        rows += ReviewRow(label, if (key in sensitiveKeys) "••••" else value)
    }

    for (step in journey.steps) {
        when (step) {
            is FormStep -> step.pages.flatMap { it.fields }.forEach { f ->
                val label = f.label?.let { FormsStrings.text(it) }
                if (f.type == FieldType.ADDRESS_BLOCK) {
                    f.addressConfig?.parts?.let { p ->
                        listOfNotNull(p.line, p.pincode, p.city, p.subDistrict, p.district, p.state).forEach { part ->
                            add(part.payloadKey, FormsStrings.text(part.label), values[part.payloadKey]?.toString())
                        }
                    }
                } else if (label != null) {
                    add(f.key, label, formatValue(f, values[f.key]))
                }
            }
            is CaptureStep -> {
                val key = step.outputKey ?: step.id
                add(key, FormsStrings.text(step.title), captureSummary(values[key]))
            }
            is ChoiceStep -> {
                val key = step.outputKey ?: step.id
                val v = values[key]?.toString()
                val shown = step.options.firstOrNull { it.value == v }?.label?.let { FormsStrings.text(it) } ?: v
                add(key, FormsStrings.text(step.title), shown)
            }
            is ScheduleStep -> {
                add(step.dateKey ?: "schedule", FormsStrings.chrome("sdk.forms.schedule.date", "Date"), values[step.dateKey ?: "schedule"]?.toString())
                add(step.startTimeKey ?: "startTime", FormsStrings.chrome("sdk.forms.schedule.startTime", "Start time"), values[step.startTimeKey ?: "startTime"]?.toString())
                add(step.endTimeKey ?: "endTime", FormsStrings.chrome("sdk.forms.schedule.endTime", "End time"), values[step.endTimeKey ?: "endTime"]?.toString())
                add("details", FormsStrings.chrome("sdk.forms.schedule.details", "Details"), values["details"]?.toString())
                add("remarks", FormsStrings.chrome("sdk.forms.schedule.remarks", "Remarks"), values["remarks"]?.toString())
            }
            else -> Unit
        }
    }
    return rows
}

private fun formatValue(f: FormField, v: Any?): String? {
    if (v == null) return null
    return when (f.type) {
        FieldType.SECTION_HEADER, FieldType.INFO_BANNER, FieldType.DIVIDER, FieldType.UNSUPPORTED -> null
        FieldType.LOCATION_STAMP -> locationSummary(v)
        FieldType.PHOTO, FieldType.DOCUMENT -> captureSummary(v)
        FieldType.CHECKBOX, FieldType.CONSENT, FieldType.TOGGLE -> when (v) {
            is Boolean -> FormsStrings.chrome(if (v) "sdk.forms.review.yes" else "sdk.forms.review.no", if (v) "Yes" else "No")
            else -> v.toString()
        }
        else -> when (v) {
            is Map<*, *> -> null
            is Iterable<*> -> v.mapNotNull { optionLabel(f, it?.toString()) }.joinToString(", ")
            else -> optionLabel(f, v.toString())
        }
    }
}

private fun optionLabel(f: FormField, value: String?): String? {
    if (value == null) return null
    val opts = (f.options as? FieldOptions.Static)?.items ?: return value
    return opts.firstOrNull { it.value == value }?.label?.let { FormsStrings.text(it) } ?: value
}

private fun locationSummary(v: Any?): String? {
    val m = v as? Map<*, *> ?: return null
    val acc = (m["accuracyM"] as? Number)?.toDouble()?.roundToInt()
    return if (acc != null) {
        FormsStrings.chrome("sdk.forms.review.locationAcc", "Location captured (±{acc} m)", mapOf("acc" to acc))
    } else {
        FormsStrings.chrome("sdk.forms.review.location", "Location captured")
    }
}

private fun captureSummary(v: Any?): String? {
    val n = (v as? List<*>)?.count { it is Map<*, *> } ?: return null
    if (n == 0) return null
    return if (n == 1) {
        FormsStrings.chrome("sdk.forms.review.photo1", "1 photo")
    } else {
        FormsStrings.chrome("sdk.forms.review.photos", "{count} photos", mapOf("count" to n))
    }
}
