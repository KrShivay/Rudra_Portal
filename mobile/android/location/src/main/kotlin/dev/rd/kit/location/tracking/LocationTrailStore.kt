package dev.rd.kit.location.tracking

import android.content.Context
import dev.rd.kit.core.FieldKit
import dev.rd.kit.core.store.SecureStore
import dev.rd.kit.location.TrackingPoint
import java.io.File
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json

@Serializable
internal data class TrailBufferSnapshot(
    val nextSequence: Long = 1L,
    val points: List<TrackingPoint> = emptyList(),
)

/**
 * Encrypted offline buffer for tracking points using `:core` [SecureStore].
 */
class LocationTrailStore internal constructor(
    private val store: SecureStore,
) {
    constructor(context: Context) : this(
        if (FieldKit.isInitialized) {
            FieldKit.secureStore
        } else {
            SecureStore(File(context.applicationContext.filesDir, "rd-kit/secure"))
        },
    )

    private val json = Json { ignoreUnknownKeys = true }

    @Synchronized
    fun append(
        lat: Double,
        lon: Double,
        accuracyM: Float,
        fixAtEpochMs: Long,
        provider: String,
        isMock: Boolean,
        precision: String,
    ): TrackingPoint {
        val current = loadSnapshot()
        val point = TrackingPoint(
            sequence = current.nextSequence,
            lat = lat,
            lon = lon,
            accuracyM = accuracyM,
            fixAtEpochMs = fixAtEpochMs,
            provider = provider,
            isMock = isMock,
            precision = precision,
        )
        val updated = current.copy(
            nextSequence = current.nextSequence + 1L,
            points = current.points + point,
        )
        saveSnapshot(updated)
        return point
    }

    @Synchronized
    fun peekBatch(limit: Int): List<TrackingPoint> {
        if (limit <= 0) return emptyList()
        return loadSnapshot().points.take(limit)
    }

    @Synchronized
    fun acknowledgeUpTo(maxSequence: Long) {
        val current = loadSnapshot()
        val remaining = current.points.filter { it.sequence > maxSequence }
        saveSnapshot(current.copy(points = remaining))
    }

    @Synchronized
    fun size(): Int = loadSnapshot().points.size

    @Synchronized
    fun clear() {
        store.remove(STORE_KEY)
    }

    private fun loadSnapshot(): TrailBufferSnapshot {
        val raw = store.getString(STORE_KEY) ?: return TrailBufferSnapshot()
        return runCatching { json.decodeFromString<TrailBufferSnapshot>(raw) }
            .getOrDefault(TrailBufferSnapshot())
    }

    private fun saveSnapshot(snapshot: TrailBufferSnapshot) {
        store.putString(STORE_KEY, json.encodeToString(snapshot))
    }

    private companion object {
        const val STORE_KEY = "location_trail_buffer"
    }
}
