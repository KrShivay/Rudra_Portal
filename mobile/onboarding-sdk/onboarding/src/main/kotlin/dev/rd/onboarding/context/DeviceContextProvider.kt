package dev.rd.onboarding.context

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.location.Address as AndroidAddress
import android.location.Geocoder
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.Build
import android.os.Bundle
import android.os.CancellationSignal
import android.os.Looper
import android.provider.Settings
import android.telephony.TelephonyManager
import dev.rd.onboarding.BuildConfig
import java.util.Locale
import java.util.UUID
import kotlin.coroutines.resume
import kotlin.math.roundToInt
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull

internal interface DeviceContextProvider {
    suspend fun snapshot(forceFreshLocation: Boolean = false): DeviceSnapshot
}

internal interface LocationSource {
    fun lastKnownFix(): GeoFix?
    suspend fun requestFreshFix(): GeoFix?
}

internal interface ReverseGeocoder {
    suspend fun reverseGeocode(latitude: Double, longitude: Double): GeocodeInfoDto?
}

internal data class StaticDeviceMetadata(
    val androidId: String,
    val installId: String,
    val manufacturer: String,
    val model: String,
    val packageName: String,
    val versionName: String,
    val versionCode: Long,
    val sdkVersion: String,
    val osRelease: String,
    val apiLevel: Int,
)

internal class DefaultDeviceContextProvider(
    private val metadata: StaticDeviceMetadata,
    private val networkReader: () -> NetworkInfoDto,
    private val locationSource: LocationSource,
    private val reverseGeocoder: ReverseGeocoder,
    private val wallClockMillis: () -> Long = System::currentTimeMillis,
) : DeviceContextProvider {
    private val mutex = Mutex()
    private var cachedFix: GeoFix? = null
    private var cachedGeocodeLat: Double? = null
    private var cachedGeocodeLon: Double? = null
    private var cachedGeocode: GeocodeInfoDto? = null
    private var hasCachedGeocode = false

    override suspend fun snapshot(forceFreshLocation: Boolean): DeviceSnapshot = mutex.withLock {
        val fix = resolveFix(forceFreshLocation)
        val geocode = if (fix != null) resolveGeocode(fix.latitude, fix.longitude) else null
        val rawNetwork = networkReader()
        val network = rawNetwork.copy(
            carrier = DeviceContextFormatter.sanitizeContextText(rawNetwork.carrier, 200),
        )
        val device = DeviceInfoDto(
            androidId = metadata.androidId,
            installId = metadata.installId,
            manufacturer = metadata.manufacturer,
            model = metadata.model,
        )
        val app = AppInfoDto(
            packageName = metadata.packageName,
            version = "${metadata.versionName}+${metadata.versionCode}",
            sdkVersion = metadata.sdkVersion,
        )
        val os = OsInfoDto(
            name = "android",
            release = metadata.osRelease,
            apiLevel = metadata.apiLevel,
        )
        val geo = fix?.let {
            GeoInfoDto(
                latitude = it.latitude,
                longitude = it.longitude,
                accuracyM = it.accuracyM,
                fixAt = DeviceContextFormatter.formatFixAt(it.fixEpochMs),
                mock = it.mock,
                precision = it.precision,
            )
        }
        val contextDto = DeviceContextDto(
            device = device,
            app = app,
            os = os,
            network = network,
            geo = geo,
            geocode = geocode,
        )
        val headers = DeviceContextFormatter.buildHeaders(
            device = device,
            packageName = metadata.packageName,
            versionName = metadata.versionName,
            versionCode = metadata.versionCode,
            sdkVersion = metadata.sdkVersion,
            os = os,
            network = network,
            fix = fix,
            geocode = geocode,
        )
        DeviceSnapshot(
            context = contextDto,
            headers = headers,
            isMockLocation = fix?.mock == true,
        )
    }

    private suspend fun resolveFix(forceFreshLocation: Boolean): GeoFix? {
        val latestKnown = locationSource.lastKnownFix()
        val current = pickNewer(cachedFix, latestKnown)
        val isStale = current == null || (wallClockMillis() - current.fixEpochMs) > STALE_FIX_MILLIS
        val resolved = if (forceFreshLocation || isStale) {
            val fresh = withTimeoutOrNull(REFRESH_TIMEOUT_MILLIS) {
                locationSource.requestFreshFix()
            }
            pickNewer(current, fresh)
        } else {
            current
        }
        if (resolved != null) cachedFix = resolved
        return resolved
    }

    private suspend fun resolveGeocode(latitude: Double, longitude: Double): GeocodeInfoDto? {
        val prevLat = cachedGeocodeLat
        val prevLon = cachedGeocodeLon
        if (hasCachedGeocode && prevLat != null && prevLon != null) {
            val distance = DeviceContextFormatter.distanceMeters(prevLat, prevLon, latitude, longitude)
            if (distance <= GEOCODE_CACHE_RADIUS_METERS) {
                return cachedGeocode
            }
        }
        val result = runCatching {
            withTimeoutOrNull(GEOCODE_TIMEOUT_MILLIS) {
                reverseGeocoder.reverseGeocode(latitude, longitude)
            }
        }.getOrNull().let(DeviceContextFormatter::sanitizeGeocode)
        cachedGeocodeLat = latitude
        cachedGeocodeLon = longitude
        cachedGeocode = result
        hasCachedGeocode = true
        return result
    }

    private fun pickNewer(first: GeoFix?, second: GeoFix?): GeoFix? = when {
        first == null -> second
        second == null -> first
        second.fixEpochMs >= first.fixEpochMs -> second
        else -> first
    }

    internal companion object {
        const val STALE_FIX_MILLIS = 120_000L
        const val REFRESH_TIMEOUT_MILLIS = 5_000L
        const val GEOCODE_TIMEOUT_MILLIS = 3_000L
        const val GEOCODE_CACHE_RADIUS_METERS = 100.0

        fun create(context: Context): DeviceContextProvider {
            val appContext = context.applicationContext
            val metadata = readMetadata(appContext)
            return DefaultDeviceContextProvider(
                metadata = metadata,
                networkReader = { readNetwork(appContext) },
                locationSource = AndroidLocationSource(appContext),
                reverseGeocoder = AndroidReverseGeocoder(appContext),
            )
        }

        @SuppressLint("HardwareIds")
        private fun readMetadata(context: Context): StaticDeviceMetadata {
            val androidId = DeviceContextFormatter.sanitizeAndroidId(
                runCatching {
                    Settings.Secure.getString(context.contentResolver, Settings.Secure.ANDROID_ID)
                }.getOrNull(),
            )
            // installId is the single persisted SDK value, stored in SDK-private SharedPreferences.
            val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            val installId = prefs.getString(KEY_INSTALL_ID, null)?.takeIf { it.isNotBlank() }
                ?: UUID.randomUUID().toString().also { generated ->
                    prefs.edit().putString(KEY_INSTALL_ID, generated).apply()
                }
            val pkg = context.packageName.ifBlank { "unknown" }
            val pkgInfo = runCatching {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    context.packageManager.getPackageInfo(pkg, PackageManager.PackageInfoFlags.of(0))
                } else {
                    @Suppress("DEPRECATION")
                    context.packageManager.getPackageInfo(pkg, 0)
                }
            }.getOrNull()
            val versionName = pkgInfo?.versionName?.takeIf { it.isNotBlank() } ?: "0"
            val versionCode = if (pkgInfo != null) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) pkgInfo.longVersionCode
                else @Suppress("DEPRECATION") pkgInfo.versionCode.toLong()
            } else {
                0L
            }
            return StaticDeviceMetadata(
                androidId = androidId,
                installId = installId,
                manufacturer = Build.MANUFACTURER?.trim()?.ifEmpty { null } ?: "unknown",
                model = Build.MODEL?.trim()?.ifEmpty { null } ?: "unknown",
                packageName = pkg,
                versionName = versionName,
                versionCode = versionCode,
                sdkVersion = BuildConfig.ONBOARDING_SDK_VERSION,
                osRelease = Build.VERSION.RELEASE?.trim()?.ifEmpty { null } ?: Build.VERSION.SDK_INT.toString(),
                apiLevel = Build.VERSION.SDK_INT,
            )
        }

        @SuppressLint("MissingPermission")
        private fun readNetwork(context: Context): NetworkInfoDto {
            val type = runCatching {
                val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
                val caps = cm?.activeNetwork?.let(cm::getNetworkCapabilities)
                when {
                    caps == null -> "none"
                    caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) -> "wifi"
                    caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) -> "cellular"
                    else -> "other"
                }
            }.getOrDefault("none")
            val carrier = runCatching {
                val tm = context.getSystemService(Context.TELEPHONY_SERVICE) as? TelephonyManager
                tm?.networkOperatorName?.trim()?.takeIf { it.isNotEmpty() }
            }.getOrNull()
            return NetworkInfoDto(type = type, carrier = carrier)
        }

        private const val PREFS_NAME = "rd_onboarding_device"
        private const val KEY_INSTALL_ID = "install_id"
    }
}

private class AndroidLocationSource(
    private val context: Context,
) : LocationSource {
    private val locationManager: LocationManager?
        get() = context.getSystemService(Context.LOCATION_SERVICE) as? LocationManager

    private fun permissionState(): Pair<Boolean, Boolean> {
        val fine = context.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) ==
            PackageManager.PERMISSION_GRANTED
        val coarse = context.checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) ==
            PackageManager.PERMISSION_GRANTED
        return fine to coarse
    }

    @SuppressLint("MissingPermission")
    override fun lastKnownFix(): GeoFix? {
        val (fine, coarse) = permissionState()
        if (!fine && !coarse) return null
        val manager = locationManager ?: return null
        val precision = if (fine) "precise" else "approximate"
        val providers = buildList {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) add(LocationManager.FUSED_PROVIDER)
            if (fine) add(LocationManager.GPS_PROVIDER)
            add(LocationManager.NETWORK_PROVIDER)
            add(LocationManager.PASSIVE_PROVIDER)
        }
        val best = providers.mapNotNull { provider ->
            runCatching { manager.getLastKnownLocation(provider) }.getOrNull()
        }.maxByOrNull { it.time }
        return best?.toGeoFix(precision)
    }

    @SuppressLint("MissingPermission")
    override suspend fun requestFreshFix(): GeoFix? {
        val (fine, coarse) = permissionState()
        if (!fine && !coarse) return null
        val manager = locationManager ?: return null
        val precision = if (fine) "precise" else "approximate"
        val provider = selectProvider(manager, fine) ?: return lastKnownFix()
        val location = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            requestCurrentApi30(manager, provider)
        } else {
            requestSingleLegacy(manager, provider)
        }
        return location?.toGeoFix(precision)
    }

    private fun selectProvider(manager: LocationManager, fine: Boolean): String? {
        val candidates = buildList {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) add(LocationManager.FUSED_PROVIDER)
            if (fine) add(LocationManager.GPS_PROVIDER)
            add(LocationManager.NETWORK_PROVIDER)
        }
        return candidates.firstOrNull { provider ->
            runCatching { manager.isProviderEnabled(provider) }.getOrDefault(false)
        }
    }

    @SuppressLint("MissingPermission")
    private suspend fun requestCurrentApi30(manager: LocationManager, provider: String): Location? {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return null
        return suspendCancellableCoroutine { continuation ->
            val signal = CancellationSignal()
            continuation.invokeOnCancellation { signal.cancel() }
            runCatching {
                manager.getCurrentLocation(provider, signal, context.mainExecutor) { location ->
                    if (continuation.isActive) continuation.resume(location)
                }
            }.onFailure {
                if (continuation.isActive) continuation.resume(null)
            }
        }
    }

    @SuppressLint("MissingPermission")
    @Suppress("DEPRECATION")
    private suspend fun requestSingleLegacy(manager: LocationManager, provider: String): Location? =
        withContext(Dispatchers.Main.immediate) {
            suspendCancellableCoroutine { continuation ->
                val listener = object : LocationListener {
                    override fun onLocationChanged(location: Location) {
                        manager.removeUpdates(this)
                        if (continuation.isActive) continuation.resume(location)
                    }

                    @Deprecated("Deprecated in Java")
                    override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) = Unit

                    override fun onProviderEnabled(provider: String) = Unit

                    override fun onProviderDisabled(provider: String) = Unit
                }
                continuation.invokeOnCancellation {
                    runCatching { manager.removeUpdates(listener) }
                }
                runCatching {
                    manager.requestSingleUpdate(provider, listener, Looper.getMainLooper())
                }.onFailure {
                    runCatching { manager.removeUpdates(listener) }
                    if (continuation.isActive) continuation.resume(null)
                }
            }
        }

    private fun Location.toGeoFix(precision: String): GeoFix {
        val mock = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            isMock
        } else {
            @Suppress("DEPRECATION")
            isFromMockProvider
        }
        val fixTime = if (time > 0L) time else System.currentTimeMillis()
        return GeoFix(
            latitude = DeviceContextFormatter.roundCoord6(latitude),
            longitude = DeviceContextFormatter.roundCoord6(longitude),
            accuracyM = accuracy.roundToInt().coerceAtLeast(0),
            fixEpochMs = fixTime,
            mock = mock,
            precision = precision,
        )
    }
}

private class AndroidReverseGeocoder(
    private val context: Context,
) : ReverseGeocoder {
    override suspend fun reverseGeocode(latitude: Double, longitude: Double): GeocodeInfoDto? {
        if (!Geocoder.isPresent()) return null
        val geocoder = Geocoder(context, Locale("en", "IN"))
        val address = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            suspendCancellableCoroutine { continuation ->
                runCatching {
                    geocoder.getFromLocation(latitude, longitude, 1) { addresses ->
                        if (continuation.isActive) continuation.resume(addresses.firstOrNull())
                    }
                }.onFailure {
                    if (continuation.isActive) continuation.resume(null)
                }
            }
        } else {
            withContext(Dispatchers.IO) {
                runCatching {
                    @Suppress("DEPRECATION")
                    geocoder.getFromLocation(latitude, longitude, 1)?.firstOrNull()
                }.getOrNull()
            }
        }
        return address?.toGeocodeInfoDto()
    }

    private fun AndroidAddress.toGeocodeInfoDto(): GeocodeInfoDto? {
        val raw = GeocodeInfoDto(
            line = runCatching { getAddressLine(0) }.getOrNull(),
            subLocality = subLocality,
            locality = locality,
            district = subAdminArea,
            state = adminArea,
            pincode = postalCode,
            country = countryName,
        )
        return DeviceContextFormatter.sanitizeGeocode(raw)
    }
}
