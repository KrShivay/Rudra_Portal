package dev.rd.onboarding.context

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable
internal data class DeviceInfoDto(
    val androidId: String,
    val installId: String,
    val manufacturer: String,
    val model: String,
) {
    override fun toString() = "DeviceInfoDto"
}

@Serializable
internal data class AppInfoDto(
    @SerialName("package") val packageName: String,
    val version: String,
    val sdkVersion: String,
)

@Serializable
internal data class OsInfoDto(
    val name: String,
    val release: String,
    val apiLevel: Int,
)

@Serializable
internal data class NetworkInfoDto(
    val type: String,
    val carrier: String? = null,
)

@Serializable
internal data class GeoInfoDto(
    val latitude: Double,
    val longitude: Double,
    val accuracyM: Int,
    val fixAt: String,
    val mock: Boolean,
    val precision: String,
) {
    override fun toString() = "GeoInfoDto(mock=$mock, precision=$precision)"
}

@Serializable
internal data class GeocodeInfoDto(
    val line: String? = null,
    val subLocality: String? = null,
    val locality: String? = null,
    val district: String? = null,
    val state: String? = null,
    val pincode: String? = null,
    val country: String? = null,
) {
    override fun toString() = "GeocodeInfoDto"
}

@Serializable
internal data class DeviceContextDto(
    val device: DeviceInfoDto,
    val app: AppInfoDto,
    val os: OsInfoDto,
    val network: NetworkInfoDto,
    val geo: GeoInfoDto? = null,
    val geocode: GeocodeInfoDto? = null,
) {
    override fun toString() = "DeviceContextDto"
}

internal data class GeoFix(
    val latitude: Double,
    val longitude: Double,
    val accuracyM: Int,
    val fixEpochMs: Long,
    val mock: Boolean,
    val precision: String,
) {
    override fun toString() = "GeoFix(mock=$mock, precision=$precision)"
}

internal data class DeviceSnapshot(
    val context: DeviceContextDto,
    val headers: Map<String, String>,
    val isMockLocation: Boolean,
) {
    override fun toString() = "DeviceSnapshot(isMockLocation=$isMockLocation)"
}

internal object DeviceContextHeaders {
    const val DEVICE_ID = "X-Device-Id"
    const val INSTALL_ID = "X-Install-Id"
    const val APP = "X-App"
    const val DEVICE = "X-Device"
    const val OS = "X-OS"
    const val NETWORK = "X-Network"
    const val GEO = "X-Geo"
    const val GEO_ADDRESS = "X-Geo-Address"

    val ALL = setOf(DEVICE_ID, INSTALL_ID, APP, DEVICE, OS, NETWORK, GEO, GEO_ADDRESS)
}
