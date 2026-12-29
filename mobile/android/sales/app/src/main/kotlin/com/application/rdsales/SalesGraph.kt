package com.application.rdsales

import android.content.Context
import android.os.Build
import androidx.work.ExistingWorkPolicy
import dev.rd.kit.core.FieldKit
import dev.rd.kit.core.KitConfig
import dev.rd.kit.core.store.SecureStore
import dev.rd.kit.location.AddressResolver
import dev.rd.kit.location.LocationFixCoordinator
import dev.rd.kit.ui.theme.KitAppearance
import dev.rd.kit.ui.theme.KitPalette
import dev.rd.onboarding.OnboardingAssistSession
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

    lateinit var tracking: SalesTrackingController
        private set

    lateinit var sdkSessions: SalesSdkSessionManager
        private set

    lateinit var activeEmployeeStore: ActiveEmployeeStore
        private set

    lateinit var mediaStore: SalesEncryptedMediaStore
        private set

    lateinit var pendingPunchStore: PendingPunchStore
        private set

    lateinit var disclosureStore: TrackingDisclosureStore
        private set

    lateinit var consentStore: EmployeeConsentStore
        private set

    lateinit var attendanceApi: SalesAttendanceApi
        private set

    lateinit var leadsApi: SalesLeadsApi
        private set

    lateinit var leadDraftStore: SalesLeadDraftStore
        private set

    lateinit var leadQueueStore: SalesLeadQueueStore
        private set

    lateinit var leadQueueSender: SalesLeadQueueSender
        private set

    lateinit var joinersApi: SalesJoinersApi
        private set

    lateinit var visitsApi: SalesVisitsApi
        private set

    lateinit var visitQueueStore: SalesVisitQueueStore
        private set

    lateinit var visitQueueSender: SalesVisitQueueSender
        private set

    lateinit var visitOptionsCache: SalesVisitOptionsCache
        private set

    lateinit var overdueApi: SalesOverdueApi
        private set

    lateinit var dsrApi: SalesDsrApi
        private set

    lateinit var reportsApi: SalesReportsApi
        private set

    lateinit var overdueOptionsCache: SalesOverdueOptionsCache
        private set

    val isInitialized: Boolean
        get() = ::appContext.isInitialized && ::secureStore.isInitialized && ::transport.isInitialized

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
        if (!FieldKit.isInitialized) {
            FieldKit.init(
                context = app,
                config = KitConfig(
                    baseUrl = BuildConfig.DEFAULT_BASE_URL,
                    localeProvider = { language.value },
                    secureScreens = !backendFactory.allowScreenshotsAvailable || !backendFactory.allowScreenshotsFlow(app).value,
                    debugHostAddress = backendFactory.onboardingDebugHostAddress,
                ),
            )
            FieldKit.strings.registerPack(salesCameraStringsHi)
        }
        secureStore = SecureStore(File(app.filesDir, "sales-session"))
        tokenStore = TokenStore(secureStore, keyPrefix = "sales")
        deviceKeys = AndroidKeystoreDeviceKeys(aliasPrefix = "rdsales")
        refreshTransport()
    }

    fun refreshTransport() {
        transport = backendFactory.createTransport(localeProvider = { language.value })
        authApi = SalesAuthApi(transport)
        session = SalesSessionManager(
            api = authApi,
            tokens = tokenStore,
            keys = deviceKeys,
            onSessionEnded = { replaced ->
                OnboardingAssistSession.terminateAll()
                if (::tracking.isInitialized) {
                    if (replaced) tracking.onSessionReplaced() else tracking.onSignOut()
                }
            },
        )
        if (::appContext.isInitialized) {
            activeEmployeeStore = ActiveEmployeeStore(secureStore) { tokenStore.deviceId }
            val attendanceGateway = DefaultSalesAttendanceGateway(
                transportProvider = { transport },
                authHeadersProvider = { session.authHeaders() },
            )
            sdkSessions = SalesSdkSessionManager(
                mintSession = { attendanceGateway.mintSdkSession() },
            )
            mediaStore = SalesEncryptedMediaStore(secureStore)
            pendingPunchStore = PendingPunchStore(secureStore, mediaStore)
            disclosureStore = TrackingDisclosureStore(secureStore)
            consentStore = EmployeeConsentStore(secureStore)
            attendanceApi = DefaultSalesAttendanceApi(transportProvider = { transport })
            leadsApi = DefaultSalesLeadsApi(transportProvider = { transport })
            leadDraftStore = SalesLeadDraftStore(secureStore)
            leadQueueStore = SalesLeadQueueStore(secureStore, mediaStore)
            leadQueueSender = SalesLeadQueueSender(
                queueStore = leadQueueStore,
                mediaStore = mediaStore,
                api = leadsApi,
                activeEmployeeId = { activeEmployeeStore.get() },
                authHeadersProvider = { session.authHeaders() },
                sdkSessions = sdkSessions,
                stringsProvider = { SalesStrings.forLang(language.value).leads },
            )
            joinersApi = DefaultSalesJoinersApi(transportProvider = { transport })
            visitsApi = DefaultSalesVisitsApi(transportProvider = { transport })
            visitQueueStore = SalesVisitQueueStore(secureStore, mediaStore)
            visitOptionsCache = SalesVisitOptionsCache(secureStore)
            overdueApi = DefaultSalesOverdueApi(transportProvider = { transport })
            dsrApi = DefaultSalesDsrApi(transportProvider = { transport })
            reportsApi = DefaultSalesReportsApi(transportProvider = { transport })
        overdueOptionsCache = SalesOverdueOptionsCache(secureStore)
            visitQueueSender = SalesVisitQueueSender(
                queueStore = visitQueueStore,
                mediaStore = mediaStore,
                visitsApi = visitsApi,
                photoUploader = { token, bytes, mime -> leadsApi.uploadPhoto(token, bytes, mime) },
                activeEmployeeId = { activeEmployeeStore.get() },
                authHeadersProvider = { session.authHeaders() },
                sdkSessions = sdkSessions,
                stringsProvider = { SalesStrings.forLang(language.value).visits },
                overdueApi = overdueApi,
                overdueStringsProvider = { overdueRecordStrings(language.value, SalesStrings.forLang(language.value).visits) },
            )
            tracking = SalesTrackingController.create(
                context = appContext,
                transportProvider = { transport },
                authHeadersProvider = { session.authHeaders() },
                deviceBindingIdProvider = { tokenStore.deviceId },
                activeEmployee = activeEmployeeStore,
                languageProvider = { language.value },
                sdkSessions = sdkSessions,
            )
            dev.rd.kit.location.tracking.TrackingController.setUploader(tracking.createTrailUploader())
        }
    }

    fun resumePendingLeadUploads(employeeId: String) {
        if (::appContext.isInitialized && employeeId.isNotBlank()) {
            val leadsWaiting = ::leadQueueStore.isInitialized && run {
                leadQueueStore.pruneOldSent(employeeId)
                leadQueueStore.hasWaiting(employeeId)
            }
            val visitsWaiting = ::visitQueueStore.isInitialized && run {
                visitQueueStore.pruneOldSent(employeeId)
                visitQueueStore.hasWaiting(employeeId)
            }
            if (leadsWaiting || visitsWaiting) {
                SalesLeadUploadWorker.enqueue(appContext, employeeId, ExistingWorkPolicy.REPLACE)
            }
        }
    }

    suspend fun resolveAddressForGeo(fix: dev.rd.kit.core.http.GeoFix) =
        AddressResolver.resolve(
            lat = fix.latitude,
            lon = fix.longitude,
            backend = dev.rd.kit.location.AndroidGeocoderBackend(appContext),
        )

    fun currentGeoFix(): dev.rd.kit.core.http.GeoFix? =
        if (::appContext.isInitialized) LocationFixCoordinator.shared.currentFreshFix(appContext) else null

    fun setLanguage(lang: String) {
        val normalized = normalizeLanguage(lang)
        mutableLanguage.value = normalized
        if (FieldKit.isInitialized) {
            FieldKit.strings.setLocale(normalized)
        }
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
