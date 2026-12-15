package dev.rd.kit.core.http

import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.Build
import android.provider.Settings
import android.telephony.TelephonyManager
import java.net.URLEncoder
import java.util.UUID

/**
 * Supplies non-PII device context headers on every SDK HTTP request.
 * Values are never printed to logs.
 */
interface DeviceContextProvider {
    fun headers(): Map<String, String>
}

internal data class StaticDeviceInfo(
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

internal class AndroidDeviceContextProvider(
    private val info: StaticDeviceInfo,
    private val networkHeaderReader: () -> String,
) : DeviceContextProvider {

    override fun headers(): Map<String, String> = buildMap {
        put("X-Device-Id", info.androidId)
        put("X-Install-Id", info.installId)
        put("X-App", "${info.packageName}@${info.versionName}+${info.versionCode};sdk=${info.sdkVersion}")
        put("X-Device", "${encodeHeaderValue(info.manufacturer)};${encodeHeaderValue(info.model)}")
        put("X-OS", "android;${encodeHeaderValue(info.osRelease)};${info.apiLevel}")
        put("X-Network", networkHeaderReader())
    }

    companion object {
        private const val PREFS_NAME = "rd_kit_device"
        private const val KEY_INSTALL_ID = "install_id"

        @SuppressLint("HardwareIds")
        fun create(context: Context, sdkVersion: String): AndroidDeviceContextProvider {
            val appContext = context.applicationContext
            val prefs = appContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            val installId = prefs.getString(KEY_INSTALL_ID, null)?.takeIf { it.isNotBlank() }
                ?: UUID.randomUUID().toString().also { prefs.edit().putString(KEY_INSTALL_ID, it).apply() }

            val androidId = runCatching {
                Settings.Secure.getString(appContext.contentResolver, Settings.Secure.ANDROID_ID)
            }.getOrNull()?.takeIf { it.isNotBlank() } ?: "unknown"

            val pkg = runCatching {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    appContext.packageManager.getPackageInfo(
                        appContext.packageName,
                        PackageManager.PackageInfoFlags.of(0),
                    )
                } else {
                    @Suppress("DEPRECATION")
                    appContext.packageManager.getPackageInfo(appContext.packageName, 0)
                }
            }.getOrNull()

            val versionName = pkg?.versionName?.takeIf { it.isNotBlank() } ?: "0"
            val versionCode = if (pkg != null) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) pkg.longVersionCode
                else @Suppress("DEPRECATION") pkg.versionCode.toLong()
            } else {
                0L
            }

            val info = StaticDeviceInfo(
                androidId = androidId,
                installId = installId,
                manufacturer = Build.MANUFACTURER.orEmpty().ifBlank { "unknown" },
                model = Build.MODEL.orEmpty().ifBlank { "unknown" },
                packageName = appContext.packageName,
                versionName = versionName,
                versionCode = versionCode,
                sdkVersion = sdkVersion,
                osRelease = Build.VERSION.RELEASE.orEmpty().ifBlank { "unknown" },
                apiLevel = Build.VERSION.SDK_INT,
            )

            return AndroidDeviceContextProvider(info) {
                readNetworkHeader(appContext)
            }
        }

        private fun readNetworkHeader(context: Context): String {
            val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
            val caps = cm?.let { manager ->
                manager.activeNetwork?.let { manager.getNetworkCapabilities(it) }
            }
            val transport = when {
                caps == null -> "none"
                caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) -> "wifi"
                caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) -> "cellular"
                caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET) ||
                    caps.hasTransport(NetworkCapabilities.TRANSPORT_VPN) -> "other"
                else -> "none"
            }
            val tm = context.getSystemService(Context.TELEPHONY_SERVICE) as? TelephonyManager
            val carrier = runCatching { tm?.networkOperatorName }.getOrNull().orEmpty().trim().take(100)
            return if (carrier.isEmpty()) transport else "$transport;${encodeHeaderValue(carrier)}"
        }

        private fun encodeHeaderValue(value: String): String =
            URLEncoder.encode(value.take(200), Charsets.UTF_8.name()).replace("+", "%20")
    }
}
