package dev.rd.kit.location.tracking

import android.content.Context
import dev.rd.kit.core.FieldKit
import dev.rd.kit.core.store.SecureStore
import dev.rd.kit.core.store.TamperDetectedException
import dev.rd.kit.location.TrackingPoint
import java.io.File
import kotlinx.serialization.Serializable
import kotlinx.serialization.SerializationException
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json

@Serializable
internal data class TrailBufferSnapshot(
    val nextSequence: Long = 1L,
    val points: List<TrackingPoint> = emptyList(),
)

/**
 * Encrypted offline buffer for tracking points using `:core` [SecureStore].
 *
 * Damaged buffer or counter files are moved aside with [SecureStore.setAside] instead of crashing
 * or halting tracking. Sequences for a given `deviceBindingId` are persisted independently so they
 * never restart on [clear] or buffer recovery.
 */
class LocationTrailStore internal constructor(
    internal val store: SecureStore,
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
        address: String? = null,
        ownerId: String? = null,
        deviceBindingId: String? = null,
    ): TrackingPoint {
        val current = loadSnapshot()
        val seq = nextSequenceFor(deviceBindingId, current.nextSequence)
        val sanitizedAddress = sanitizeAddress(address)
        val point = TrackingPoint(
            sequence = seq,
            lat = lat,
            lon = lon,
            accuracyM = accuracyM,
            fixAtEpochMs = fixAtEpochMs,
            provider = provider,
            isMock = isMock,
            precision = precision,
            address = sanitizedAddress,
            ownerId = ownerId,
            deviceBindingId = deviceBindingId,
        )
        persistSequenceFor(deviceBindingId, seq + 1L)
        val updated = current.copy(
            nextSequence = maxOf(current.nextSequence, seq + 1L),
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
    fun peekBatchForOwner(limit: Int, ownerId: String?): List<TrackingPoint> {
        if (limit <= 0) return emptyList()
        return loadSnapshot().points
            .asSequence()
            .filter { it.ownerId == ownerId }
            .take(limit)
            .toList()
    }

    @Synchronized
    fun acknowledgeUpTo(maxSequence: Long) {
        val current = loadSnapshot()
        val remaining = current.points.filter { it.sequence > maxSequence }
        saveSnapshot(current.copy(points = remaining))
    }

    @Synchronized
    fun removeSequences(sequences: Set<Long>, ownerId: String? = null) {
        if (sequences.isEmpty()) return
        val current = loadSnapshot()
        val remaining = current.points.filterNot { point ->
            point.ownerId == ownerId && point.sequence in sequences
        }
        if (remaining.size != current.points.size) {
            saveSnapshot(current.copy(points = remaining))
        }
    }

    @Synchronized
    fun size(): Int = loadSnapshot().points.size

    @Synchronized
    fun sizeForOwner(ownerId: String?): Int =
        loadSnapshot().points.count { it.ownerId == ownerId }

    @Synchronized
    fun pendingOwners(): Set<String?> =
        loadSnapshot().points.mapTo(linkedSetOf()) { it.ownerId }

    @Synchronized
    fun hasSetAside(): Boolean = store.hasSetAside(STORE_KEY)

    @Synchronized
    fun clear() {
        store.remove(STORE_KEY)
    }

    private fun nextSequenceFor(deviceBindingId: String?, snapshotNextSeq: Long): Long {
        if (deviceBindingId.isNullOrBlank()) return snapshotNextSeq.coerceAtLeast(1L)
        val key = sequenceKey(deviceBindingId)
        val storedNext = try {
            store.getString(key)?.toLongOrNull()
        } catch (_: TamperDetectedException) {
            store.setAside(key)
            null
        }
        return maxOf(storedNext ?: 1L, snapshotNextSeq.coerceAtLeast(1L))
    }

    private fun persistSequenceFor(deviceBindingId: String?, nextSeq: Long) {
        if (deviceBindingId.isNullOrBlank()) return
        store.putString(sequenceKey(deviceBindingId), nextSeq.toString())
    }

    private fun loadSnapshot(): TrailBufferSnapshot {
        val raw = try {
            store.getString(STORE_KEY) ?: return TrailBufferSnapshot()
        } catch (_: Exception) {
            store.setAside(STORE_KEY)
            return TrailBufferSnapshot()
        }
        return try {
            json.decodeFromString<TrailBufferSnapshot>(raw)
        } catch (_: SerializationException) {
            store.setAside(STORE_KEY)
            TrailBufferSnapshot()
        } catch (_: IllegalArgumentException) {
            store.setAside(STORE_KEY)
            TrailBufferSnapshot()
        }
    }

    private fun saveSnapshot(snapshot: TrailBufferSnapshot) {
        store.putString(STORE_KEY, json.encodeToString(snapshot))
    }

    private fun sanitizeAddress(raw: String?): String? {
        if (raw == null) return null
        val cleaned = buildString(raw.length) {
            for (ch in raw) {
                val code = ch.code
                if (code > 0x1f && code !in 0x7f..0x9f) append(ch)
            }
        }.trim()
        return cleaned.take(MAX_ADDRESS_LENGTH).ifEmpty { null }
    }

    private fun sequenceKey(deviceBindingId: String): String {
        val safe = deviceBindingId.replace(Regex("[^a-zA-Z0-9._-]"), "_")
        return "$SEQ_KEY_PREFIX$safe"
    }

    internal companion object {
        const val STORE_KEY = "location_trail_buffer"
        const val SEQ_KEY_PREFIX = "location_trail_seq_"
        const val MAX_ADDRESS_LENGTH = 300
    }
}
