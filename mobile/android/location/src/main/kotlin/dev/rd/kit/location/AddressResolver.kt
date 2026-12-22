package dev.rd.kit.location

import android.content.Context
import android.location.Address
import android.location.Geocoder
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.Build
import android.provider.Settings
import java.util.Locale
import java.util.concurrent.ConcurrentHashMap
import kotlin.coroutines.resume
import kotlin.math.asin
import kotlin.math.cos
import kotlin.math.pow
import kotlin.math.sin
import kotlin.math.sqrt
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull

interface GeocoderBackend {
    fun isPresent(): Boolean
    fun isNetworkAvailable(): Boolean
    suspend fun getFromLocation(lat: Double, lon: Double, maxResults: Int): List<AddressResult>
}

class AndroidGeocoderBackend(
    private val context: Context,
) : GeocoderBackend {
    private val appContext = context.applicationContext
    private val locale = Locale("en", "IN")

    override fun isPresent(): Boolean = runCatching { Geocoder.isPresent() }.getOrDefault(false)

    override fun isNetworkAvailable(): Boolean {
        val airplane = runCatching {
            Settings.Global.getInt(appContext.contentResolver, Settings.Global.AIRPLANE_MODE_ON, 0) != 0
        }.getOrDefault(false)
        if (airplane) return false
        val cm = appContext.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager ?: return false
        val active = cm.activeNetwork ?: return false
        val caps = cm.getNetworkCapabilities(active) ?: return false
        return caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
    }

    override suspend fun getFromLocation(
        lat: Double,
        lon: Double,
        maxResults: Int,
    ): List<AddressResult> {
        if (!isPresent()) return emptyList()
        val geocoder = Geocoder(appContext, locale)
        val raw = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            suspendCancellableCoroutine<List<Address>> { cont ->
                geocoder.getFromLocation(
                    lat,
                    lon,
                    maxResults,
                    object : Geocoder.GeocodeListener {
                        override fun onGeocode(addresses: MutableList<Address>) {
                            if (cont.isActive) cont.resume(addresses)
                        }

                        override fun onError(errorMessage: String?) {
                            if (cont.isActive) cont.resume(emptyList())
                        }
                    },
                )
            }
        } else {
            withContext(Dispatchers.IO) {
                runCatching {
                    @Suppress("DEPRECATION")
                    geocoder.getFromLocation(lat, lon, maxResults).orEmpty()
                }.getOrDefault(emptyList())
            }
        }
        return raw.map { it.toAddressResult(lat, lon) }
    }

    private fun Address.toAddressResult(fallbackLat: Double, fallbackLon: Double): AddressResult {
        val lineParts = buildList {
            for (i in 0..maxAddressLineIndex) {
                getAddressLine(i)?.trim()?.takeIf { it.isNotEmpty() }?.let(::add)
            }
        }
        val fullLine = lineParts.joinToString(", ").ifEmpty {
            listOfNotNull(featureName, thoroughfare, subLocality, locality).joinToString(", ")
        }
        return AddressResult(
            line = fullLine,
            locality = subLocality?.trim().orEmpty(),
            subDistrict = subAdminArea?.trim().orEmpty(),
            district = subAdminArea?.trim().orEmpty().ifEmpty { locality?.trim().orEmpty() },
            city = locality?.trim().orEmpty(),
            state = IndianStates.normalize(adminArea),
            pincode = postalCode?.trim().orEmpty(),
            source = AddressSource.DEVICE,
            lat = if (hasLatitude()) latitude else fallbackLat,
            lon = if (hasLongitude()) longitude else fallbackLon,
        )
    }
}

object AddressResolver {
    private const val GEOCODE_TIMEOUT_MS = 5_000L
    private const val CACHE_RADIUS_METERS = 100.0
    private const val OFFSET_50M_DEG = 0.00045

    private data class CacheEntry(
        val lat: Double,
        val lon: Double,
        val address: AddressResult,
    )

    private val cache = ConcurrentHashMap<String, CacheEntry>()

    internal fun clearCache() {
        cache.clear()
    }

    suspend fun resolve(
        context: Context,
        fix: LocationResult.Fix,
        backend: GeocoderBackend = AndroidGeocoderBackend(context),
    ): AddressResolution = resolve(fix.lat, fix.lon, backend)

    suspend fun resolve(
        lat: Double,
        lon: Double,
        backend: GeocoderBackend,
    ): AddressResolution {
        val cached = cache.values.firstOrNull { haversineMeters(lat, lon, it.lat, it.lon) <= CACHE_RADIUS_METERS }
        if (cached != null) {
            return AddressResolution.Resolved(cached.address, fromCache = true)
        }
        if (!backend.isNetworkAvailable()) {
            return AddressResolution.ManualFallback(
                reason = "Network unavailable",
                isOffline = true,
            )
        }
        if (!backend.isPresent()) {
            return AddressResolution.ManualFallback(
                reason = "Geocoder unavailable on device",
                isOffline = false,
            )
        }

        val results = withTimeoutOrNull(GEOCODE_TIMEOUT_MS) {
            runCatching { backend.getFromLocation(lat, lon, 1) }.getOrNull()
        } ?: return AddressResolution.ManualFallback(
            reason = "Geocoder timed out",
            isOffline = false,
        )

        val first = results.firstOrNull()
            ?: return AddressResolution.ManualFallback(
                reason = "No address found for coordinates",
                isOffline = false,
            )

        val key = "${(lat * 1000).toInt()}_${(lon * 1000).toInt()}"
        cache[key] = CacheEntry(lat, lon, first)
        return AddressResolution.Resolved(first, fromCache = false)
    }

    suspend fun nearbyPlaces(
        context: Context,
        lat: Double,
        lon: Double,
        backend: GeocoderBackend = AndroidGeocoderBackend(context),
    ): Result<List<NearbyPlace>> = nearbyPlaces(lat, lon, backend)

    suspend fun nearbyPlaces(
        lat: Double,
        lon: Double,
        backend: GeocoderBackend,
    ): Result<List<NearbyPlace>> {
        if (!backend.isNetworkAvailable()) {
            return Result.failure(IllegalStateException("offline"))
        }
        if (!backend.isPresent()) {
            return Result.failure(IllegalStateException("geocoder_unavailable"))
        }
        val points = listOf(
            lat to lon,
            (lat + OFFSET_50M_DEG) to lon,
            (lat - OFFSET_50M_DEG) to lon,
            lat to (lon + OFFSET_50M_DEG),
            lat to (lon - OFFSET_50M_DEG),
        )
        val collected = withTimeoutOrNull(GEOCODE_TIMEOUT_MS) {
            val all = mutableListOf<AddressResult>()
            for ((pLat, pLon) in points) {
                val batch = runCatching { backend.getFromLocation(pLat, pLon, 6) }.getOrDefault(emptyList())
                all.addAll(batch)
            }
            all
        } ?: return Result.failure(IllegalStateException("timeout"))

        val deduplicated = linkedMapOf<String, NearbyPlace>()
        for (addr in collected) {
            val key = addr.line.trim().lowercase(Locale.US)
            if (key.isEmpty()) continue
            val dist = haversineMeters(lat, lon, addr.lat ?: lat, addr.lon ?: lon)
            val existing = deduplicated[key]
            if (existing == null || dist < existing.distanceMeters) {
                deduplicated[key] = NearbyPlace(address = addr, distanceMeters = dist)
            }
        }
        return Result.success(deduplicated.values.sortedBy { it.distanceMeters })
    }

    internal fun haversineMeters(lat1: Double, lon1: Double, lat2: Double, lon2: Double): Double {
        val r = 6_371_000.0
        val dLat = Math.toRadians(lat2 - lat1)
        val dLon = Math.toRadians(lon2 - lon1)
        val a = sin(dLat / 2).pow(2) +
            cos(Math.toRadians(lat1)) * cos(Math.toRadians(lat2)) * sin(dLon / 2).pow(2)
        return 2 * r * asin(sqrt(a))
    }
}
