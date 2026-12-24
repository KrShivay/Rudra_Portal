package dev.rd.kit.forms.submit

import android.content.Context
import dev.rd.kit.core.config.ComputedKind
import dev.rd.kit.core.config.FormField
import dev.rd.kit.core.config.FormStep
import dev.rd.kit.core.config.JourneyConfig
import dev.rd.kit.core.config.SdkEvaluator
import dev.rd.kit.core.config.SubmitTarget
import dev.rd.kit.forms.JsonHelpers
import dev.rd.kit.location.AddressResolution
import dev.rd.kit.location.AddressResolver
import dev.rd.kit.location.AndroidGeocoderBackend
import kotlinx.serialization.json.JsonElement
import kotlin.math.asin
import kotlin.math.cos
import kotlin.math.pow
import kotlin.math.roundToLong
import kotlin.math.sin
import kotlin.math.sqrt

/** Reverse geocoder for [ComputedFields]: address line for a point, or null when none can be had. */
fun interface AddressLookup {
    suspend fun lookup(lat: Double, lon: Double): String?
}

/**
 * Client-computed wire values of a submit target (`computed`): distance between two points, the
 * reverse-geocoded address of a point, and visible field values joined into one. Coordinates and
 * addresses are never logged.
 */
internal object ComputedFields {
    /** On-device geocoder through `:location`; null when the geocoder is missing or offline. */
    fun deviceAddressLookup(context: Context): AddressLookup {
        val app = context.applicationContext
        return AddressLookup { lat, lon ->
            val res = AddressResolver.resolve(lat, lon, AndroidGeocoderBackend(app))
            (res as? AddressResolution.Resolved)?.address?.line?.takeIf { it.isNotBlank() }
        }
    }

    suspend fun apply(
        journey: JourneyConfig,
        target: SubmitTarget,
        values: Map<String, Any?>,
        payload: MutableMap<String, Any?>,
        lookup: AddressLookup?,
    ) {
        val computed = target.computed ?: return
        for (c in computed) {
            val value: Any? = when (c.kind) {
                ComputedKind.DISTANCE_KM -> {
                    val a = point(values[c.from])
                    val b = point(values[c.to])
                    if (a != null && b != null) distanceKm(a.first, a.second, b.first, b.second) else null
                }
                ComputedKind.ADDRESS -> point(values[c.from])?.let { lookup?.lookup(it.first, it.second) }
                ComputedKind.JOIN_FIELDS -> join(journey, c.fields.orEmpty(), c.sep.orEmpty(), values)
            }
            val out = value ?: c.fallback
            if (out != null) payload[c.payloadKey] = out
        }
    }

    /** A point from a location-stamp map (`lat`, `lon`) or a `"lat,lng"` string; null when unusable. */
    internal fun point(raw: Any?): Pair<Double, Double>? {
        val v = if (raw is JsonElement) JsonHelpers.jsonElementToAny(raw) else raw
        val (lat, lon) = when (v) {
            is Map<*, *> -> toDouble(v["lat"]) to toDouble(v["lon"])
            is String -> {
                val parts = v.split(',')
                if (parts.size != 2) return null
                toDouble(parts[0].trim()) to toDouble(parts[1].trim())
            }
            else -> return null
        }
        if (lat == null || lon == null || lat !in -90.0..90.0 || lon !in -180.0..180.0) return null
        return lat to lon
    }

    /** Great-circle distance in km rounded to 3 decimals (sfrta `getDistanceFromLatLonInKm`). */
    internal fun distanceKm(lat1: Double, lon1: Double, lat2: Double, lon2: Double): Double {
        val dLat = Math.toRadians(lat2 - lat1)
        val dLon = Math.toRadians(lon2 - lon1)
        val a = sin(dLat / 2).pow(2) +
            cos(Math.toRadians(lat1)) * cos(Math.toRadians(lat2)) * sin(dLon / 2).pow(2)
        val km = 2 * 6371.0 * asin(sqrt(a))
        return (km * 1000).roundToLong() / 1000.0
    }

    private fun join(journey: JourneyConfig, keys: List<String>, sep: String, values: Map<String, Any?>): String? {
        val byKey = journey.steps.filterIsInstance<FormStep>()
            .flatMap { s -> s.pages.flatMap { it.fields } }
            .associateBy(FormField::key)
        val parts = keys.mapNotNull { key ->
            val field = byKey[key]
            if (field?.visibleIf != null && !SdkEvaluator.evaluateCondition(field.visibleIf!!, values)) return@mapNotNull null
            val v = values[key].let { if (it is JsonElement) JsonHelpers.jsonElementToAny(it) else it }
            (v as? String)?.trim()?.takeIf { it.isNotEmpty() }
        }
        return parts.takeIf { it.isNotEmpty() }?.joinToString(sep)
    }

    private fun toDouble(v: Any?): Double? = when (v) {
        is Number -> v.toDouble()
        is String -> v.toDoubleOrNull()
        else -> null
    }
}
