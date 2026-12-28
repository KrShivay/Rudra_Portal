package com.application.rdagent

import android.content.Context
import android.os.Build
import com.application.rdagent.common.REGISTRABLE_SERVICES
import com.application.rdagent.common.ServiceConfig
import com.application.rdagent.common.api.generated.AppGetHomeResponse
import com.application.rdagent.common.api.generated.AppGetHomeResponseTilesItemCode
import com.application.rdagent.common.api.generated.AppRoutes
import com.application.rdagent.common.api.generated.AppSessionResponseEntitlementsItem
import com.application.rdagent.common.money.MoneySubmitter
import com.application.rdagent.common.money.PendingMoneyStore
import com.application.rdagent.common.net.AppTransport
import com.application.rdagent.common.net.call
import com.application.rdagent.common.session.AgentSessionManager
import com.application.rdagent.common.session.AndroidKeystoreDeviceKeys
import com.application.rdagent.common.session.AppAuthApi
import com.application.rdagent.common.session.DeviceKeys
import com.application.rdagent.common.session.TokenStore
import com.application.rdagent.push.PushTokenProvider
import com.application.rdagent.push.PushTokenRegistrar
import com.application.rdagent.registration.RegistrationRedirects
import com.application.rdagent.signin.SimBindingProvider
import dev.rd.kit.core.config.BrandConfig
import dev.rd.kit.core.http.IntegrityTokenSource
import dev.rd.kit.core.repo.BundledBrand
import dev.rd.kit.core.store.SecureStore
import dev.rd.kit.ui.theme.KitAppearance
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlin.coroutines.cancellation.CancellationException
import java.io.File
import java.util.Locale

/**
 * Lightweight app-scoped dependency graph (no DI framework).
 */
object AppGraph {
    private const val UI_PREFS_NAME = "rdagent.ui.settings"
    private const val KEY_APPEARANCE = "appearance"
    private const val KEY_LANGUAGE = "language"

    lateinit var appContext: Context
        private set

    lateinit var backendFactory: AppBackendFactory
        private set

    private val mutableSessionGeneration = MutableStateFlow(0)
    val sessionGeneration: StateFlow<Int> = mutableSessionGeneration.asStateFlow()

    lateinit var secureStore: SecureStore
        private set

    lateinit var tokenStore: TokenStore
        private set

    lateinit var deviceKeys: DeviceKeys
        private set

    lateinit var transport: AppTransport
        private set

    lateinit var authApi: AppAuthApi
        private set

    lateinit var session: AgentSessionManager
        private set

    lateinit var pendingMoneyStore: PendingMoneyStore
        private set

    lateinit var tpinController: TpinController
        private set

    lateinit var moneySubmitter: MoneySubmitter
        private set

    lateinit var simBindingProvider: SimBindingProvider
        private set

    lateinit var pushTokenProvider: PushTokenProvider
        private set

    lateinit var pushTokenRegistrar: PushTokenRegistrar
        private set

    lateinit var integrityTokenSource: IntegrityTokenSource
        private set

    private val backgroundScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    private val mutablePendingDeepLink = MutableStateFlow<String?>(null)
    val pendingDeepLink: StateFlow<String?> = mutablePendingDeepLink.asStateFlow()

    fun setPendingDeepLink(link: String?) {
        if (!link.isNullOrBlank()) {
            mutablePendingDeepLink.value = link
        }
    }

    fun consumePendingDeepLink() {
        mutablePendingDeepLink.value = null
    }

    private val mutableSessionNotice = MutableStateFlow<String?>(null)
    val sessionNotice: StateFlow<String?> = mutableSessionNotice.asStateFlow()

    private val mutableTpinSetupRequired = MutableStateFlow(false)
    val tpinSetupRequired: StateFlow<Boolean> = mutableTpinSetupRequired.asStateFlow()

    private val mutableServices = MutableStateFlow(ServiceConfig())
    /** Modules the backend enables for this agent; empty until the session info loads. */
    val services: StateFlow<ServiceConfig> = mutableServices.asStateFlow()

    private val mutableMoneyBlockedUntil = MutableStateFlow<String?>(null)
    /** ISO time until which money submits are blocked (new device or factor change), else null. */
    val moneyBlockedUntil: StateFlow<String?> = mutableMoneyBlockedUntil.asStateFlow()

    private val mutableBrandConfig = MutableStateFlow<BrandConfig>(BundledBrand.default)
    val brandConfig: StateFlow<BrandConfig> = mutableBrandConfig.asStateFlow()

    private val mutableAppearance = MutableStateFlow(KitAppearance.System)
    val appearance: StateFlow<KitAppearance> = mutableAppearance.asStateFlow()

    private val mutableLanguage = MutableStateFlow(resolveInitialLanguage(persisted = null))
    val language: StateFlow<String> = mutableLanguage.asStateFlow()

    fun setAppearance(next: KitAppearance) {
        mutableAppearance.value = next
        if (::appContext.isInitialized) {
            appContext.getSharedPreferences(UI_PREFS_NAME, Context.MODE_PRIVATE)
                .edit()
                .putString(KEY_APPEARANCE, next.name)
                .apply()
        }
    }

    fun setLanguage(code: String) {
        val normalized = normalizeLanguage(code)
        mutableLanguage.value = normalized
        if (::appContext.isInitialized) {
            appContext.getSharedPreferences(UI_PREFS_NAME, Context.MODE_PRIVATE)
                .edit()
                .putString(KEY_LANGUAGE, normalized)
                .apply()
        }
    }

    val deviceModel: String
        get() = "${Build.MANUFACTURER} ${Build.MODEL}"
            .replace(Regex("[^\\x20-\\x7e]"), "")
            .trim()
            .ifBlank { "Android" }
            .take(200)

    val appVersion: String
        get() = BuildConfig.VERSION_NAME.take(64)

    fun init(context: Context) {
        if (::appContext.isInitialized) return
        appContext = context.applicationContext
        backendFactory = createBackendFactory()

        backendFactory.initialize(appContext)

        val uiPrefs = appContext.getSharedPreferences(UI_PREFS_NAME, Context.MODE_PRIVATE)
        uiPrefs.getString(KEY_APPEARANCE, null)?.let { name ->
            runCatching { KitAppearance.valueOf(name) }.getOrNull()?.let { mutableAppearance.value = it }
        }
        mutableLanguage.value = resolveInitialLanguage(uiPrefs.getString(KEY_LANGUAGE, null))

        secureStore = SecureStore(File(appContext.filesDir, "rdagent/session"))
        tokenStore = TokenStore(secureStore)
        // A new sign-in gets a new device id, so payments saved under the old one cannot be resumed.
        if (tokenStore.signedOutByDamage) pendingStores().forEach { it.setAsideSaved() }
        deviceKeys = AndroidKeystoreDeviceKeys()
        tpinController = TpinController()
        simBindingProvider = backendFactory.createSimBindingProvider()
        pushTokenProvider = backendFactory.createPushTokenProvider { tokenStore.installId }
        integrityTokenSource = backendFactory.createIntegrityTokenSource(appContext)
        backgroundScope.launch { integrityTokenSource.prepare() }

        rebuildSessionGraph()
    }

    /** Loads entitlements and the money block from `GET /app/auth/v1/session`. Call after unlock. */
    suspend fun refreshSessionInfo() {
        val headers = session.authHeaders() ?: return
        val info = authApi.session(headers)
        mutableServices.value = serviceConfigOf(info.entitlements)
        mutableMoneyBlockedUntil.value = info.moneyBlockedUntil
        // Only home tiles say that a service is switched off for everyone. Best effort: the server
        // still refuses it if this call fails.
        try {
            val tiles = agentHost.call(AppRoutes.appGetHome(), AppGetHomeResponse.serializer()).tiles
            mutableServices.value = serviceConfigOf(info.entitlements, tiles.map { it.code }.toSet())
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
        }
        // Server-controlled redirect (CORE-6f): only an allowed registration link, once per session.
        RegistrationRedirects.claim(info.redirect?.target)?.let { setPendingDeepLink(it.raw) }
    }

    /** The single module host; see [AppAgentHost]. */
    val agentHost: AppAgentHost by lazy { AppAgentHost(this) }

    fun clearSessionInfo() {
        mutableServices.value = ServiceConfig()
        mutableMoneyBlockedUntil.value = null
        allAgentModules.forEach { it.onSessionEnded() }
    }

    fun setSessionNotice(message: String?) {
        mutableSessionNotice.value = message
    }

    fun clearSessionNotice() {
        mutableSessionNotice.value = null
    }

    fun setTpinSetupRequired(required: Boolean) {
        mutableTpinSetupRequired.value = required
    }

    fun rebuildPendingStoreForDevice(deviceId: String?) {
        val scope = deviceId?.takeIf { it.isNotBlank() } ?: "unbound"
        val scopedStore = SecureStore(File(appContext.filesDir, "rdagent/pending-$scope"))
        pendingMoneyStore = PendingMoneyStore(scopedStore)
        moneySubmitter = MoneySubmitter(
            transport = transport,
            session = session,
            tpin = tpinController,
            pending = pendingMoneyStore,
            localeProvider = { Locale.forLanguageTag(language.value) },
            // Owner, 23 Dec 2026: server accepts the app's fix (location checks record-only), so no
            // pre-submit precise refresh; ensureFreshFixForMoney stays for when checks are enforced.
        )
    }

    private fun pendingStores(): List<PendingMoneyStore> =
        File(appContext.filesDir, "rdagent")
            .listFiles { file -> file.isDirectory && file.name.startsWith("pending-") }
            .orEmpty()
            .map { PendingMoneyStore(SecureStore(it)) }

    /** True when a saved payment on this phone could not be read and the agent has not been told. */
    fun hasUnreadablePayment(): Boolean {
        pendingMoneyStore.records() // Finds damage in the current store before looking for flags.
        return pendingStores().any { it.needsCheck() }
    }

    fun acknowledgeUnreadablePayment() {
        pendingStores().forEach { it.acknowledgeCheck() }
    }

    internal fun rebuildSessionGraph() {
        transport = backendFactory.createTransport(localeProvider = { language.value })
        authApi = AppAuthApi(transport)
        session = AgentSessionManager(
            api = authApi,
            tokens = tokenStore,
            keys = deviceKeys,
            unlockIdleSeconds = backendFactory.unlockIdleSeconds,
        )
        pushTokenRegistrar = PushTokenRegistrar(
            transport = transport,
            session = session,
            tokenProvider = pushTokenProvider,
        )
        rebuildPendingStoreForDevice(tokenStore.deviceId)
        mutableSessionGeneration.value += 1
    }
}

internal fun normalizeLanguage(code: String?): String {
    val trimmed = code?.trim()?.lowercase(Locale.ROOT) ?: return "en"
    return if (trimmed == "hi" || trimmed.startsWith("hi-") || trimmed.startsWith("hi_")) "hi" else "en"
}

internal fun resolveInitialLanguage(
    persisted: String?,
    deviceLocale: Locale = Locale.getDefault(),
): String = if (persisted != null) {
    normalizeLanguage(persisted)
} else if (deviceLocale.language.equals("hi", ignoreCase = true)) {
    "hi"
} else {
    "en"
}

/**
 * Backend service codes → module ids (as the web shell: `bc` is DMT; wallet top-up needs no
 * entitlement). [tileCodes] are the services switched on for everyone; null or empty when unknown.
 * A service switched off for this agent or for everyone keeps its report and support filters.
 */
internal fun serviceConfigOf(
    entitlements: List<AppSessionResponseEntitlementsItem>,
    tileCodes: Set<AppGetHomeResponseTilesItemCode>? = null,
): ServiceConfig {
    fun moduleId(code: String) = if (code == "bc") "dmt" else code
    val off = if (tileCodes.isNullOrEmpty()) {
        emptySet()
    } else {
        (AppGetHomeResponseTilesItemCode.entries.toSet() - tileCodes)
            .map { moduleId(it.name.lowercase(Locale.ROOT)) }
            .toSet()
    }
    val entitled = entitlements.filter { it.enabled }.map { moduleId(it.serviceCode) }.toSet()
    return ServiceConfig(
        enabledServices = entitled - off + "credit",
        registerServices = REGISTRABLE_SERVICES - entitled - off,
        switchedOffServices = entitlements.map { moduleId(it.serviceCode) }.toSet() - (entitled - off),
    )
}
