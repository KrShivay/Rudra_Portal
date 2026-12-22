package dev.rd.kit.location

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.Context
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Build
import android.os.Looper
import android.provider.Settings
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import androidx.core.location.LocationManagerCompat
import com.google.android.gms.common.ConnectionResult
import com.google.android.gms.common.GoogleApiAvailability
import com.google.android.gms.location.LocationCallback
import com.google.android.gms.location.LocationRequest as GmsLocationRequest
import com.google.android.gms.location.LocationResult as GmsLocationResult
import com.google.android.gms.location.LocationServices
import com.google.android.gms.location.Priority
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlin.coroutines.resume

enum class PermissionStatus {
    NONE,
    APPROXIMATE_ONLY,
    PRECISE,
}

data class FixCandidate(
    val lat: Double,
    val lon: Double,
    val accuracyM: Float,
    val fixTimeMs: Long,
    val provider: String,
    val isMock: Boolean,
    val precision: LocationPrecision,
) {
    override fun toString(): String = "FixCandidate(provider=$provider, isMock=$isMock, <redacted>)"
}

interface LocationProvider {
    fun isGmsAvailable(): Boolean
    fun hasPermission(): PermissionStatus
    fun isPermanentlyDenied(activity: Activity?, hasRequestedOnce: Boolean): Boolean
    fun isLocationEnabled(): Boolean
    fun isAirplaneMode(): Boolean
    suspend fun getLastKnownFix(): FixCandidate?
    fun locationUpdates(request: LocationRequest): Flow<FixCandidate>
}

class AndroidLocationProvider(
    private val context: Context,
) : LocationProvider {

    private val appContext = context.applicationContext

    override fun isGmsAvailable(): Boolean = runCatching {
        GoogleApiAvailability.getInstance().isGooglePlayServicesAvailable(appContext) == ConnectionResult.SUCCESS
    }.getOrDefault(false)

    override fun hasPermission(): PermissionStatus {
        val fine = ContextCompat.checkSelfPermission(
            appContext,
            Manifest.permission.ACCESS_FINE_LOCATION,
        ) == PackageManager.PERMISSION_GRANTED
        if (fine) return PermissionStatus.PRECISE
        val coarse = ContextCompat.checkSelfPermission(
            appContext,
            Manifest.permission.ACCESS_COARSE_LOCATION,
        ) == PackageManager.PERMISSION_GRANTED
        return if (coarse) PermissionStatus.APPROXIMATE_ONLY else PermissionStatus.NONE
    }

    override fun isPermanentlyDenied(activity: Activity?, hasRequestedOnce: Boolean): Boolean {
        if (hasPermission() != PermissionStatus.NONE) return false
        if (!hasRequestedOnce || activity == null) return false
        val showFine = ActivityCompat.shouldShowRequestPermissionRationale(
            activity,
            Manifest.permission.ACCESS_FINE_LOCATION,
        )
        val showCoarse = ActivityCompat.shouldShowRequestPermissionRationale(
            activity,
            Manifest.permission.ACCESS_COARSE_LOCATION,
        )
        return !showFine && !showCoarse
    }

    override fun isLocationEnabled(): Boolean {
        val lm = appContext.getSystemService(Context.LOCATION_SERVICE) as? LocationManager ?: return false
        return LocationManagerCompat.isLocationEnabled(lm)
    }

    override fun isAirplaneMode(): Boolean = runCatching {
        Settings.Global.getInt(appContext.contentResolver, Settings.Global.AIRPLANE_MODE_ON, 0) != 0
    }.getOrDefault(false)

    @SuppressLint("MissingPermission")
    override suspend fun getLastKnownFix(): FixCandidate? {
        val perm = hasPermission()
        if (perm == PermissionStatus.NONE) return null

        if (isGmsAvailable()) {
            val gmsLast = runCatching {
                suspendCancellableCoroutine<Location?> { cont ->
                    val client = LocationServices.getFusedLocationProviderClient(appContext)
                    client.lastLocation
                        .addOnSuccessListener { loc -> if (cont.isActive) cont.resume(loc) }
                        .addOnFailureListener { if (cont.isActive) cont.resume(null) }
                }
            }.getOrNull()
            if (gmsLast != null) return gmsLast.toCandidate(perm)
        }

        val lm = appContext.getSystemService(Context.LOCATION_SERVICE) as? LocationManager ?: return null
        val providers = buildList {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) add(LocationManager.FUSED_PROVIDER)
            add(LocationManager.GPS_PROVIDER)
            add(LocationManager.NETWORK_PROVIDER)
            add(LocationManager.PASSIVE_PROVIDER)
        }
        var best: Location? = null
        for (p in providers) {
            val loc = runCatching { lm.getLastKnownLocation(p) }.getOrNull() ?: continue
            if (best == null || loc.time > best.time) best = loc
        }
        return best?.toCandidate(perm)
    }

    @SuppressLint("MissingPermission")
    override fun locationUpdates(request: LocationRequest): Flow<FixCandidate> = callbackFlow {
        val perm = hasPermission()
        if (perm == PermissionStatus.NONE) {
            close()
            return@callbackFlow
        }

        if (isGmsAvailable()) {
            val client = LocationServices.getFusedLocationProviderClient(appContext)
            val priority = if (request.requirePrecise && perm == PermissionStatus.PRECISE) {
                Priority.PRIORITY_HIGH_ACCURACY
            } else {
                Priority.PRIORITY_BALANCED_POWER_ACCURACY
            }
            val gmsRequest = GmsLocationRequest.Builder(priority, 1_000L)
                .setMinUpdateIntervalMillis(500L)
                .build()
            val callback = object : LocationCallback() {
                override fun onLocationResult(result: GmsLocationResult) {
                    for (loc in result.locations) {
                        trySend(loc.toCandidate(perm))
                    }
                }
            }
            val reg = runCatching {
                client.requestLocationUpdates(gmsRequest, callback, Looper.getMainLooper())
            }
            if (reg.isSuccess) {
                awaitClose { runCatching { client.removeLocationUpdates(callback) } }
                return@callbackFlow
            }
        }

        val lm = appContext.getSystemService(Context.LOCATION_SERVICE) as? LocationManager
        if (lm == null) {
            close()
            return@callbackFlow
        }

        val listener = LocationListener { loc ->
            trySend(loc.toCandidate(perm))
        }
        val activeProviders = buildList {
            if (request.requirePrecise && lm.isProviderEnabled(LocationManager.GPS_PROVIDER)) {
                add(LocationManager.GPS_PROVIDER)
            }
            if (!isAirplaneMode() && lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER)) {
                add(LocationManager.NETWORK_PROVIDER)
            }
            if (isEmpty() && lm.isProviderEnabled(LocationManager.GPS_PROVIDER)) {
                add(LocationManager.GPS_PROVIDER)
            }
        }
        if (activeProviders.isEmpty()) {
            close()
            return@callbackFlow
        }
        for (p in activeProviders) {
            runCatching {
                lm.requestLocationUpdates(p, 1_000L, 0f, listener, Looper.getMainLooper())
            }
        }
        awaitClose { runCatching { lm.removeUpdates(listener) } }
    }

    private fun Location.toCandidate(perm: PermissionStatus): FixCandidate {
        val mock = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            isMock
        } else {
            @Suppress("DEPRECATION")
            isFromMockProvider
        }
        val precision = when (perm) {
            PermissionStatus.PRECISE -> LocationPrecision.PRECISE
            PermissionStatus.APPROXIMATE_ONLY -> LocationPrecision.APPROXIMATE
            PermissionStatus.NONE -> LocationPrecision.NONE
        }
        return FixCandidate(
            lat = latitude,
            lon = longitude,
            accuracyM = accuracy,
            fixTimeMs = time,
            provider = provider ?: "unknown",
            isMock = mock,
            precision = precision,
        )
    }
}
