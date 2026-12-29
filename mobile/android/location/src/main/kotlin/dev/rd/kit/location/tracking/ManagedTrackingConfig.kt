package dev.rd.kit.location.tracking

import dev.rd.kit.core.http.ApiPaths
import dev.rd.kit.core.store.SecureStore
import dev.rd.kit.core.store.TamperDetectedException
import dev.rd.kit.location.TrackingConfig
import kotlinx.serialization.Serializable
import kotlinx.serialization.SerializationException
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json

const val MAX_SERVER_TRAIL_BATCH_SIZE = 200

/**
 * Server-issued configuration for host-controlled tracking (e.g., Sales employee attendance).
 * Interval and end time always come from the server — never defaulted here.
 */
@Serializable
data class ManagedTrackingConfig(
    val employeeId: String,
    val deviceBindingId: String,
    val eventDate: String,
    val trackingIntervalMinutes: Int,
    val trackingEndsAtEpochMs: Long,
    val serverClockOffsetMs: Long = 0L,
    val uploadEndpoint: String = ApiPaths.LOCATION_TRAIL,
    val batchSize: Int = 50,
    val blockMockLocation: Boolean = true,
    val language: String = "en",
    val resolveAddress: Boolean = true,
    /** Server time and `elapsedRealtime` taken together, so later phone clock changes do not matter. */
    val anchorServerMs: Long? = null,
    val anchorElapsedMs: Long? = null,
    val anchorBootCount: Int? = null,
) {
    init {
        require(employeeId.isNotBlank()) { "employeeId must not be blank" }
        require(deviceBindingId.isNotBlank()) { "deviceBindingId must not be blank" }
        require(eventDate.isNotBlank()) { "eventDate must not be blank" }
        require(trackingIntervalMinutes in 1..60) { "trackingIntervalMinutes must be 1..60" }
        require(trackingEndsAtEpochMs > 0L) { "trackingEndsAtEpochMs must be positive" }
    }

    val intervalMs: Long
        get() = trackingIntervalMinutes * 60_000L

    val safeBatchSize: Int
        get() = batchSize.coerceIn(1, MAX_SERVER_TRAIL_BATCH_SIZE)

    /** Same employee, day and settings: a running loop can go on instead of starting again. */
    internal fun isSameSession(other: ManagedTrackingConfig): Boolean =
        employeeId == other.employeeId &&
            deviceBindingId == other.deviceBindingId &&
            eventDate == other.eventDate &&
            trackingIntervalMinutes == other.trackingIntervalMinutes &&
            trackingEndsAtEpochMs == other.trackingEndsAtEpochMs

    override fun toString(): String =
        "ManagedTrackingConfig(eventDate=$eventDate, intervalMin=$trackingIntervalMinutes, language=$language, <redacted>)"
}

/**
 * Persists active tracking state in encrypted [SecureStore] so a system restart (`START_STICKY`
 * with null intent) resumes with the exact server-issued settings or stops instead of falling back
 * to defaults.
 */
class TrackingSessionStore(
    private val store: SecureStore,
) {
    private val json = Json { ignoreUnknownKeys = true }

    @Synchronized
    fun saveManaged(config: ManagedTrackingConfig) {
        store.remove(KEY_LEGACY_CONFIG)
        store.putString(KEY_MANAGED_CONFIG, json.encodeToString(config))
    }

    @Synchronized
    fun loadManaged(): ManagedTrackingConfig? {
        val raw = readOrSetAside(KEY_MANAGED_CONFIG) ?: return null
        return try {
            json.decodeFromString<ManagedTrackingConfig>(raw)
        } catch (_: SerializationException) {
            store.setAside(KEY_MANAGED_CONFIG)
            null
        } catch (_: IllegalArgumentException) {
            store.setAside(KEY_MANAGED_CONFIG)
            null
        }
    }

    @Synchronized
    fun saveLegacy(config: TrackingConfig) {
        store.remove(KEY_MANAGED_CONFIG)
        store.putString(KEY_LEGACY_CONFIG, json.encodeToString(config))
    }

    @Synchronized
    fun loadLegacy(): TrackingConfig? {
        val raw = readOrSetAside(KEY_LEGACY_CONFIG) ?: return null
        return try {
            json.decodeFromString<TrackingConfig>(raw)
        } catch (_: SerializationException) {
            store.setAside(KEY_LEGACY_CONFIG)
            null
        }
    }

    @Synchronized
    fun clear() {
        store.remove(KEY_MANAGED_CONFIG)
        store.remove(KEY_LEGACY_CONFIG)
    }

    private fun readOrSetAside(key: String): String? = try {
        store.getString(key)
    } catch (_: Exception) {
        store.setAside(key)
        null
    }

    internal companion object {
        const val KEY_MANAGED_CONFIG = "location_tracking_managed_config"
        const val KEY_LEGACY_CONFIG = "location_tracking_legacy_config"
    }
}
