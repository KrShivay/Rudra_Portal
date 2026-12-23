package dev.rd.kit.core.http

import java.util.Locale
import kotlin.math.roundToInt
import okhttp3.Interceptor
import okhttp3.Response

data class GeoFix(
    val latitude: Double,
    val longitude: Double,
    val accuracyM: Int,
    val fixAtEpochMs: Long,
    val precision: String,
    val mock: Boolean = false,
)

private fun formatCoord(value: Double): String {
    val trimmed = String.format(Locale.US, "%.6f", value).trimEnd('0').trimEnd('.')
    return if (trimmed == "-0") "0" else trimmed
}

fun formatGeoHeader(fix: GeoFix): String {
    val mockFlag = if (fix.mock) "mock" else "real"
    return "${formatCoord(fix.latitude)},${formatCoord(fix.longitude)},${fix.accuracyM.coerceAtLeast(0)},${fix.fixAtEpochMs},${fix.precision},$mockFlag"
}

class GeoHeaderInterceptor(
    private val geoProvider: () -> GeoFix?,
) : Interceptor {
    override fun intercept(chain: Interceptor.Chain): Response {
        val original = chain.request()
        if (original.header("X-Geo") != null) return chain.proceed(original)
        val fix = geoProvider() ?: return chain.proceed(original)
        return chain.proceed(
            original.newBuilder()
                .header("X-Geo", formatGeoHeader(fix))
                .build(),
        )
    }
}
