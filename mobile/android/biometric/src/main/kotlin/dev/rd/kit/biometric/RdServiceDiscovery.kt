package dev.rd.kit.biometric

import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build

object RdServiceDiscovery {
    const val ACTION_INFO = "in.gov.uidai.rdservice.fp.INFO"
    const val ACTION_CAPTURE = "in.gov.uidai.rdservice.fp.CAPTURE"

    fun installedRdServices(context: Context): List<RdDeviceSpec> {
        val pm = context.packageManager
        val intent = Intent(ACTION_INFO)
        val resolved = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            pm.queryIntentActivities(intent, PackageManager.ResolveInfoFlags.of(0L))
        } else {
            @Suppress("DEPRECATION")
            pm.queryIntentActivities(intent, 0)
        }
        val matchedFromIntent = resolved
            .mapNotNull { it.activityInfo?.packageName }
            .mapNotNull(RdDeviceRegistry::byPackage)
            .distinctBy { it.packageName }

        if (matchedFromIntent.isNotEmpty()) return matchedFromIntent

        return RdDeviceRegistry.devices.filter { spec -> isPackageInstalled(pm, spec.packageName) }
    }

    private fun isPackageInstalled(pm: PackageManager, packageName: String): Boolean = try {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            pm.getPackageInfo(packageName, PackageManager.PackageInfoFlags.of(0L))
        } else {
            @Suppress("DEPRECATION")
            pm.getPackageInfo(packageName, 0)
        }
        true
    } catch (_: PackageManager.NameNotFoundException) {
        false
    }
}
