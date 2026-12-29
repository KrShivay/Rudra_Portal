package dev.rd.kit.location

import dev.rd.kit.core.http.ApiPaths
import dev.rd.kit.core.http.GeoFix
import kotlinx.serialization.Serializable

enum class LocationPrecision {
    PRECISE,
    APPROXIMATE,
    NONE,
}

data class LocationRequest(
    val requirePrecise: Boolean = true,
    val accuracyM: Float = 50f,
    val timeoutMs: Long = 15_000L,
    val maxAgeMs: Long = 10_000L,
    val blockMockLocation: Boolean = true,
)

sealed interface LocationResult {
    data class Fix(
        val lat: Double,
        val lon: Double,
        val accuracyM: Float,
        val fixTimeMs: Long,
        val provider: String,
        val isMock: Boolean,
        val precision: LocationPrecision,
        val isStale: Boolean = false,
    ) : LocationResult {
        override fun toString(): String =
            "Fix(accuracyM=$accuracyM, provider=$provider, isMock=$isMock, precision=$precision, <redacted>)"

        fun toGeoFix(): GeoFix = GeoFix(
            latitude = lat,
            longitude = lon,
            accuracyM = accuracyM.toInt().coerceAtLeast(0),
            fixAtEpochMs = fixTimeMs,
            precision = if (precision == LocationPrecision.PRECISE) "precise" else "approximate",
            mock = isMock,
        )
    }

    data class PermissionDenied(
        val permanent: Boolean,
        val approximateOnly: Boolean = false,
    ) : LocationResult

    data object ServicesOff : LocationResult

    data class Timeout(val bestFix: Fix? = null) : LocationResult

    data object MockBlocked : LocationResult

    data object Unavailable : LocationResult
}

data class LocationDisclosureConfig(
    val features: List<String> = listOf("shop visit geotag", "attendance", "daily route"),
    val titleOverride: String? = null,
    val bodyOverride: String? = null,
    val allowLabelOverride: String? = null,
    val dismissLabelOverride: String? = null,
    val dismissTestTag: String = "location-disclosure-dismiss",
)

enum class AddressSource {
    DEVICE,
    SERVER,
    MANUAL,
}

data class AddressResult(
    val line: String = "",
    val locality: String = "",
    val subDistrict: String = "",
    val district: String = "",
    val city: String = "",
    val state: String = "",
    val pincode: String = "",
    val source: AddressSource = AddressSource.DEVICE,
    val lat: Double? = null,
    val lon: Double? = null,
) {
    override fun toString(): String = "AddressResult(source=$source, <redacted>)"
}

sealed interface AddressResolution {
    data class Resolved(val address: AddressResult, val fromCache: Boolean = false) : AddressResolution
    data class ManualFallback(val reason: String, val isOffline: Boolean = false) : AddressResolution
}

@Serializable
data class PostOfficeEntry(
    val name: String,
    val city: String = "",
    val district: String = "",
    val state: String = "",
)

data class PincodeResult(
    val pincode: String,
    val postOffices: List<PostOfficeEntry>,
)

data class NearbyPlace(
    val address: AddressResult,
    val distanceMeters: Double,
)

@Serializable
data class TrackingConfig(
    val intervalMs: Long = 5 * 60 * 1000L,
    val windowStartHour: Int = 8,
    val windowStartMinute: Int = 0,
    val windowEndHour: Int = 20,
    val windowEndMinute: Int = 0,
    val uploadEndpoint: String = ApiPaths.LOCATION_TRAIL,
    val batchSize: Int = 20,
    val blockMockLocation: Boolean = true,
)

@Serializable
data class TrackingPoint(
    val sequence: Long,
    val lat: Double,
    val lon: Double,
    val accuracyM: Float,
    val fixAtEpochMs: Long,
    val provider: String,
    val isMock: Boolean,
    val precision: String,
    val address: String? = null,
    val ownerId: String? = null,
    val deviceBindingId: String? = null,
) {
    override fun toString(): String = "TrackingPoint(sequence=$sequence, <redacted>)"
}

enum class TrackingStatus {
    IDLE,
    ACTIVE,
    PAUSED_OUTSIDE_WINDOW,
    STOPPED,
}
