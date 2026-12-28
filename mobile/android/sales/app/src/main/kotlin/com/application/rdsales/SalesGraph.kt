package com.application.rdsales

import android.content.Context
import android.os.Build
import dev.rd.kit.core.store.SecureStore
import dev.rd.kit.ui.theme.KitAppearance
import dev.rd.kit.ui.theme.KitPalette
import dev.rd.session.AndroidKeystoreDeviceKeys
import dev.rd.session.DeviceKeys
import dev.rd.session.SessionTransport
import dev.rd.session.TokenStore
import java.io.File
import java.util.Locale
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

object SalesGraph {
    private const val UI_PREFS_NAME = "rdsales.ui.settings"
    private const val KEY_APPEARANCE = "appearance"
    private const val KEY_LANGUAGE = "language"

    lateinit var appContext: Context
        private set

    lateinit var backendFactory: SalesBackendFactory
        private set

    lateinit var secureStore: SecureStore
        private set

    lateinit var tokenStore: TokenStore
        private set

    lateinit var deviceKeys: DeviceKeys
        private set

    lateinit var transport: SessionTransport
        private set

    lateinit var authApi: SalesAuthApi
        private set

    lateinit var session: SalesSessionManager
        private set

    private val mutableAppearance = MutableStateFlow(KitAppearance.System)
    val appearance: StateFlow<KitAppearance> = mutableAppearance.asStateFlow()

    private val mutableLanguage = MutableStateFlow("en")
    val language: StateFlow<String> = mutableLanguage.asStateFlow()

    private val mutablePalette = MutableStateFlow(KitPalette.PetrolTeal)
    val palette: StateFlow<KitPalette> = mutablePalette.asStateFlow()

    val deviceModel: String
        get() = listOfNotNull(
            Build.MANUFACTURER?.takeIf { it.isNotBlank() },
            Build.MODEL?.takeIf { it.isNotBlank() },
        ).joinToString(" ").ifBlank { "Android" }

    val appVersion: String = BuildConfig.VERSION_NAME

    fun init(context: Context) {
        val app = context.applicationContext
        appContext = app
        backendFactory = createSalesBackendFactory().also { it.initialize(app) }
        val prefs = app.getSharedPreferences(UI_PREFS_NAME, Context.MODE_PRIVATE)
        mutableAppearance.value = prefs.getString(KEY_APPEARANCE, null)
            ?.let { runCatching { KitAppearance.valueOf(it) }.getOrNull() }
            ?: KitAppearance.System
        mutableLanguage.value = normalizeLanguage(prefs.getString(KEY_LANGUAGE, null))
        secureStore = SecureStore(File(app.filesDir, "sales-session"))
        tokenStore = TokenStore(secureStore, keyPrefix = "sales")
        deviceKeys = AndroidKeystoreDeviceKeys(aliasPrefix = "rdsales")
        refreshTransport()
    }

    fun refreshTransport() {
        transport = backendFactory.createTransport(localeProvider = { language.value })
        authApi = SalesAuthApi(transport)
        session = SalesSessionManager(authApi, tokenStore, deviceKeys)
    }

    fun setLanguage(lang: String) {
        val normalized = normalizeLanguage(lang)
        mutableLanguage.value = normalized
        if (::appContext.isInitialized) {
            appContext.getSharedPreferences(UI_PREFS_NAME, Context.MODE_PRIVATE)
                .edit().putString(KEY_LANGUAGE, normalized).apply()
        }
    }

    fun setAppearance(appearance: KitAppearance) {
        mutableAppearance.value = appearance
        if (::appContext.isInitialized) {
            appContext.getSharedPreferences(UI_PREFS_NAME, Context.MODE_PRIVATE)
                .edit().putString(KEY_APPEARANCE, appearance.name).apply()
        }
    }

    private fun normalizeLanguage(lang: String?): String = when {
        lang == "hi" -> "hi"
        lang == "en" -> "en"
        Locale.getDefault().language == "hi" -> "hi"
        else -> "en"
    }
}
