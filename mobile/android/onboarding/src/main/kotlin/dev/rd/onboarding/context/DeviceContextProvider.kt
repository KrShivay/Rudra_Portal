package dev.rd.onboarding.context

import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.Build
import android.provider.Settings
import android.telephony.TelephonyManager
import dev.rd.kit.location.AddressResolution
import dev.rd.kit.location.AddressResolver
import dev.rd.kit.location.AndroidGeocoderBackend
import dev.rd.kit.location.AndroidLocationProvider
import dev.rd.kit.location.LocationKit
import dev.rd.kit.location.LocationPrecision
import dev.rd.kit.location.LocationRequest
import dev.rd.kit.location.LocationResult
import dev.rd.kit.location.PermissionStatus
import dev.rd.onboarding.BuildConfig
import java.util.UUID
import kotlin.math.roundToInt
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withTimeoutOrNull

internal interface DeviceContextProvider {
    suspend fun snapshot(forceFreshLocation: Boolean = false): DeviceSnapshot
}

internal interface LocationSource {
    suspend fun lastKnownFix(): GeoFix?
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
    private var lastFailedRefreshAt: Long? = null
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
        // Every request asks for a snapshot: with weak GPS each one would wait for the full timeout
        // and then send the same old fix.
        val failedRecently = current != null &&
            lastFailedRefreshAt?.let { wallClockMillis() - it in 0 until REFRESH_RETRY_MILLIS } == true
        val resolved = if (forceFreshLocation || (isStale && !failedRecently)) {
            val fresh = withTimeoutOrNull(REFRESH_TIMEOUT_MILLIS) {
                locationSource.requestFreshFix()
            }
            pickNewer(current, fresh).also { newest ->
                val renewed = newest != null && wallClockMillis() - newest.fixEpochMs <= STALE_FIX_MILLIS
                lastFailedRefreshAt = if (renewed) null else wallClockMillis()
            }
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
        const val REFRESH_RETRY_MILLIS = 30_000L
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
    private val provider = AndroidLocationProvider(context)

    override suspend fun lastKnownFix(): GeoFix? {
        if (provider.hasPermission() == PermissionStatus.NONE) return null
        val fix = provider.getLastKnownFix() ?: return null
        return GeoFix(
            latitude = DeviceContextFormatter.roundCoord6(fix.lat),
            longitude = DeviceContextFormatter.roundCoord6(fix.lon),
            accuracyM = fix.accuracyM.roundToInt().coerceAtLeast(0),
            fixEpochMs = fix.fixTimeMs,
            mock = fix.isMock,
            precision = if (fix.precision == LocationPrecision.PRECISE) "precise" else "approximate",
        )
    }

    override suspend fun requestFreshFix(): GeoFix? {
        val result = LocationKit.current(
            context = context,
            request = LocationRequest(
                requirePrecise = false,
                timeoutMs = 5_000L,
                maxAgeMs = 120_000L,
                blockMockLocation = false,
            ),
        )
        val fix = when (result) {
            is LocationResult.Fix -> result
            is LocationResult.Timeout -> result.bestFix
            else -> null
        } ?: return lastKnownFix()
        return GeoFix(
            latitude = DeviceContextFormatter.roundCoord6(fix.lat),
            longitude = DeviceContextFormatter.roundCoord6(fix.lon),
            accuracyM = fix.accuracyM.roundToInt().coerceAtLeast(0),
            fixEpochMs = fix.fixTimeMs,
            mock = fix.isMock,
            precision = if (fix.precision == LocationPrecision.PRECISE) "precise" else "approximate",
        )
    }
}

private class AndroidReverseGeocoder(
    private val context: Context,
) : ReverseGeocoder {
    private val backend = AndroidGeocoderBackend(context)

    override suspend fun reverseGeocode(latitude: Double, longitude: Double): GeocodeInfoDto? {
        return when (val resolution = AddressResolver.resolve(latitude, longitude, backend)) {
            is AddressResolution.Resolved -> {
                val addr = resolution.address
                val raw = GeocodeInfoDto(
                    line = addr.line.takeIf { it.isNotBlank() },
                    subLocality = addr.locality.takeIf { it.isNotBlank() },
                    locality = addr.city.takeIf { it.isNotBlank() } ?: addr.locality.takeIf { it.isNotBlank() },
                    district = addr.district.takeIf { it.isNotBlank() },
                    state = addr.state.takeIf { it.isNotBlank() },
                    pincode = addr.pincode.takeIf { it.isNotBlank() },
                    country = null,
                )
                DeviceContextFormatter.sanitizeGeocode(raw)
            }
            is AddressResolution.ManualFallback -> null
        }
    }
}
