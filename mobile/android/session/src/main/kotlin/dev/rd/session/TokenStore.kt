package dev.rd.session

import dev.rd.kit.core.log.Diagnostics
import dev.rd.kit.core.log.LogLevel
import dev.rd.kit.core.store.SecureStore
import dev.rd.kit.core.store.TamperDetectedException
import java.util.UUID

class TokenStore(
    private val store: SecureStore,
    keyPrefix: String = "agent",
    private val newInstallId: () -> String = { UUID.randomUUID().toString() },
) {
    private val installIdKey = "$keyPrefix.install-id"
    private val deviceIdKey = "$keyPrefix.device-id"
    private val refreshTokenKey = "$keyPrefix.refresh-token"
    private val biometricEnabledKey = "$keyPrefix.biometric-enabled"

    /** True when a damaged entry signed this phone out. */
    var signedOutByDamage = false
        private set

    // Before anything reads the session: a damaged entry means signed out, never a crash.
    init {
        listOf(installIdKey, deviceIdKey, refreshTokenKey, biometricEnabledKey).forEach(::read)
    }

    val installId: String
        get() = synchronized(store) {
            read(installIdKey) ?: newInstallId().also { store.putString(installIdKey, it) }
        }

    var deviceId: String?
        get() = read(deviceIdKey)
        set(value) = write(deviceIdKey, value)

    var refreshToken: String?
        get() = read(refreshTokenKey)
        set(value) = write(refreshTokenKey, value)

    var biometricEnabled: Boolean
        get() = read(biometricEnabledKey).toBoolean()
        set(value) = write(biometricEnabledKey, if (value) "true" else null)

    private fun read(key: String): String? = try {
        store.getString(key)
    } catch (_: TamperDetectedException) {
        // Set aside, not deleted. Without the device binding the app opens at sign-in.
        signedOutByDamage = true
        store.setAside(key)
        store.setAside(deviceIdKey)
        // The key is a fixed name; no stored value is logged.
        Diagnostics.shared.log(LogLevel.WARN, "TokenStore", "damaged session entry set aside: $key")
        Diagnostics.shared.breadcrumb("session", "damaged session entry set aside: $key", LogLevel.WARN)
        null
    }

    private fun write(key: String, value: String?) {
        if (value == null) store.remove(key) else store.putString(key, value)
    }
}
