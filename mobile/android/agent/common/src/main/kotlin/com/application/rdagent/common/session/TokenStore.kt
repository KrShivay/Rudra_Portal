package com.application.rdagent.common.session

import dev.rd.kit.core.store.SecureStore
import java.util.UUID

class TokenStore(
    private val store: SecureStore,
    private val newInstallId: () -> String = { UUID.randomUUID().toString() },
) {
    val installId: String
        get() = synchronized(store) {
            store.getString(INSTALL_ID) ?: newInstallId().also { store.putString(INSTALL_ID, it) }
        }

    var deviceId: String?
        get() = store.getString(DEVICE_ID)
        set(value) = write(DEVICE_ID, value)

    var refreshToken: String?
        get() = store.getString(REFRESH_TOKEN)
        set(value) = write(REFRESH_TOKEN, value)

    var biometricEnabled: Boolean
        get() = store.getString(BIOMETRIC_ENABLED).toBoolean()
        set(value) = write(BIOMETRIC_ENABLED, if (value) "true" else null)

    private fun write(key: String, value: String?) {
        if (value == null) store.remove(key) else store.putString(key, value)
    }

    private companion object {
        const val INSTALL_ID = "agent.install-id"
        const val DEVICE_ID = "agent.device-id"
        const val REFRESH_TOKEN = "agent.refresh-token"
        const val BIOMETRIC_ENABLED = "agent.biometric-enabled"
    }
}

