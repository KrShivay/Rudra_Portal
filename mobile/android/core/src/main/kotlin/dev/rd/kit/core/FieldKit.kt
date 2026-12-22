package dev.rd.kit.core

import android.content.Context
import dev.rd.kit.core.brand.BrandProvider
import dev.rd.kit.core.brand.FontLoader
import dev.rd.kit.core.brand.KitAppearanceStore
import dev.rd.kit.core.http.AndroidDeviceContextProvider
import dev.rd.kit.core.http.DeviceContextProvider
import dev.rd.kit.core.http.KitHttpClient
import dev.rd.kit.core.http.KitLogger
import dev.rd.kit.core.i18n.KitStrings
import dev.rd.kit.core.net.NetworkMonitor
import dev.rd.kit.core.repo.BundledBrand
import dev.rd.kit.core.store.SecureStore
import java.io.File
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.emptyFlow

/**
 * Shared runtime entry point for all P9 FieldKit SDK modules.
 * Hosts call [FieldKit.init] once in `Application.onCreate`.
 */
object FieldKit {
    @Volatile
    private var state: RuntimeState? = null

    val isInitialized: Boolean get() = state != null

    val config: KitConfig
        get() = requireState().config

    val httpClient: KitHttpClient
        get() = requireState().httpClient

    val brandProvider: BrandProvider
        get() = requireState().brandProvider

    val appearanceStore: KitAppearanceStore
        get() = requireState().appearanceStore

    val strings: KitStrings
        get() = requireState().strings

    val secureStore: SecureStore
        get() = requireState().secureStore

    val networkMonitor: NetworkMonitor
        get() = requireState().networkMonitor

    val deviceContextProvider: DeviceContextProvider
        get() = requireState().deviceContextProvider

    @Synchronized
    fun init(
        context: Context,
        config: KitConfig,
        logger: KitLogger = KitLogger.None,
    ) {
        val appContext = context.applicationContext
        if (config.allowInsecureForTests) {
            ensureInsecureAllowedInBuild()
        }
        val simulated = if (config.environment == KitEnvironment.SIMULATED) {
            createSimulatedBackend()
        } else {
            null
        }

        val rootDir = File(appContext.filesDir, "rd-kit")
        val configCacheDir = File(rootDir, "config")
        val fontCacheDir = File(rootDir, "fonts")
        val i18nCacheDir = File(rootDir, "i18n")
        val storeDir = File(rootDir, "secure")

        val deviceProvider = AndroidDeviceContextProvider.create(appContext, config.sdkVersion)
        val effectiveStrings = KitStrings(
            cacheDir = i18nCacheDir,
            initialBrandLocales = config.brandOverride?.locales ?: BundledBrand.default.locales,
        )
        config.localeProvider()?.let { effectiveStrings.setLocale(it) }

        val client = KitHttpClient(
            baseUrl = config.baseUrl,
            authProvider = config.authProvider,
            allowedOrigins = config.allowedOrigins,
            localeProvider = { config.localeProvider() ?: effectiveStrings.currentLocale.value },
            deviceContextProvider = deviceProvider,
            logger = logger,
            debugHostAddress = config.debugHostAddress,
            allowInsecureForTests = config.allowInsecureForTests,
        )

        val fontLoader = FontLoader(
            cacheDir = fontCacheDir,
            httpClient = client,
            logger = logger,
        )
        val brandProvider = BrandProvider(
            cacheDir = configCacheDir,
            brandOverride = config.brandOverride,
            fontLoader = fontLoader,
            currentSdkVersion = config.sdkVersion,
            logger = logger,
        )

        val appearanceStore = KitAppearanceStore(appContext)
        val secureStore = SecureStore(storeDir)
        val networkMonitor = NetworkMonitor(appContext).apply { start() }

        simulated?.seedInto(effectiveStrings)

        state = RuntimeState(
            config = config,
            httpClient = client,
            brandProvider = brandProvider,
            appearanceStore = appearanceStore,
            strings = effectiveStrings,
            secureStore = secureStore,
            networkMonitor = networkMonitor,
            deviceContextProvider = deviceProvider,
        )
    }

    private val pendingSubmissionsFlow = MutableStateFlow<List<PendingSubmission>>(emptyList())

    fun isSecureScreensEnabled(): Boolean = state?.config?.secureScreens ?: true

    fun pendingSubmissions(): Flow<List<PendingSubmission>> = pendingSubmissionsFlow.asStateFlow()

    /** Called by `:forms` queue to publish pending submission updates to hosts. */
    fun publishPendingSubmissions(items: List<PendingSubmission>) {
        pendingSubmissionsFlow.value = items
    }

    fun trackingState(): Flow<TrackingState> = emptyFlow()

    private fun requireState(): RuntimeState =
        state ?: throw IllegalStateException("FieldKit.init(context, config) must be called before using FieldKit.")

    internal fun resetForTests() {
        state?.networkMonitor?.stop()
        state = null
    }

    private class RuntimeState(
        val config: KitConfig,
        val httpClient: KitHttpClient,
        val brandProvider: BrandProvider,
        val appearanceStore: KitAppearanceStore,
        val strings: KitStrings,
        val secureStore: SecureStore,
        val networkMonitor: NetworkMonitor,
        val deviceContextProvider: DeviceContextProvider,
    )
}

internal interface SimulatedBackendHandle {
    fun seedInto(strings: KitStrings)
}
