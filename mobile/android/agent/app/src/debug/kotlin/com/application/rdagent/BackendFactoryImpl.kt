package com.application.rdagent

import android.content.Context
import android.content.Intent
import androidx.activity.result.ActivityResult
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Box
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import com.application.rdagent.aeps.SimulatedRdCaptureProvider
import com.application.rdagent.common.aeps.RdCaptureProvider
import com.application.rdagent.common.net.AppTransport
import com.application.rdagent.common.net.KitAppTransport
import com.application.rdagent.common.net.appVersionHeaders
import com.application.rdagent.common.ui.LocationFixCoordinator
import com.application.rdagent.push.PushTokenProvider
import com.application.rdagent.signin.SimBindingProvider
import dev.rd.kit.biometric.BiometricClient
import dev.rd.kit.biometric.SimulatedBiometricClient
import dev.rd.kit.core.http.IntegrityTokenSource
import dev.rd.kit.core.http.KitHttpClient
import dev.rd.kit.core.log.Diagnostics
import dev.rd.kit.ui.components.KitModalDialog
import dev.rd.kit.ui.components.KitStatus
import dev.rd.kit.ui.components.KitStatusPill
import dev.rd.kit.ui.components.KitSwitch
import kotlinx.coroutines.flow.StateFlow

internal fun createBackendFactory(): AppBackendFactory = DebugBackendFactory

internal const val SHORT_UNLOCK_IDLE_SECONDS = 10L

internal enum class BackendMode { FAKE, LOCAL_DEPLOY }

internal data class DebugBackendConfig(
    val mode: BackendMode = BackendMode.FAKE,
    val unlockIdleSeconds: Long = DEFAULT_UNLOCK_IDLE_SECONDS,
)

private object DebugBackendFactory : AppBackendFactory, DeveloperPanel {
    private const val PREFS_NAME = "rdagent.dev.settings"
    private const val KEY_MODE = "backend_mode"
    private const val KEY_SHORT_IDLE = "short_idle"
    private val fakeTransport = FakeAppTransport()
    private var config by mutableStateOf(DebugBackendConfig())

    override val developerPanel: DeveloperPanel = this
    override val title: String get() = DebugSettingsStrings.devSettingsTitle
    override val unlockIdleSeconds: Long get() = config.unlockIdleSeconds
    override val allowScreenshotsAvailable: Boolean = true

    override fun initialize(context: Context) {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val mode = prefs.getString(KEY_MODE, null)?.let { name ->
            runCatching { BackendMode.valueOf(name) }.getOrNull()
        } ?: BackendMode.FAKE
        val idleSeconds = if (prefs.getBoolean(KEY_SHORT_IDLE, false)) {
            SHORT_UNLOCK_IDLE_SECONDS
        } else {
            DEFAULT_UNLOCK_IDLE_SECONDS
        }
        config = DebugBackendConfig(mode, idleSeconds)
    }

    override fun allowScreenshotsFlow(context: Context): StateFlow<Boolean> =
        DebugScreenshotSettings.flow(context)

    override fun setAllowScreenshots(context: Context, allowed: Boolean) {
        DebugScreenshotSettings.setAllowed(context, allowed)
    }

    override fun createTransport(localeProvider: () -> String): AppTransport = when (config.mode) {
        BackendMode.FAKE -> fakeTransport
        BackendMode.LOCAL_DEPLOY -> KitAppTransport(
            client = KitHttpClient(
                baseUrl = BuildConfig.DEFAULT_BASE_URL,
                authProvider = { null },
                localeProvider = localeProvider,
                debugHostAddress = BuildConfig.DEBUG_HOST_ADDRESS,
                logger = Diagnostics.sharedHttpLogger,
                geoProvider = { LocationFixCoordinator.shared.currentFreshFix(AppGraph.appContext) },
                integrityTokenSource = AppGraph.integrityTokenSource,
                defaultHeaders = appVersionHeaders(BuildConfig.VERSION_CODE),
            ),
            onLocationProblem = { LocationFixCoordinator.shared.onLocationRequiredFromServer(AppGraph.appContext) },
        )
    }

    override fun createBiometricClient(launch: suspend (Intent) -> ActivityResult?): BiometricClient =
        SimulatedBiometricClient()

    override fun createRdCaptureProvider(launch: suspend (Intent) -> ActivityResult?): RdCaptureProvider =
        SimulatedRdCaptureProvider()

    override fun createSimBindingProvider(): SimBindingProvider =
        SimulatedSimBindingProvider { challengeId -> fakeTransport.simulateBindingSmsSent(challengeId) }

    override fun createPushTokenProvider(installIdProvider: () -> String): PushTokenProvider =
        SimulatedPushTokenProvider(installIdProvider)

    override fun createIntegrityTokenSource(context: Context): IntegrityTokenSource =
        SimulatedIntegrityTokenSource(
            simKey = BuildConfig.INTEGRITY_SIM_KEY,
            packageName = BuildConfig.APPLICATION_ID,
            versionCode = BuildConfig.VERSION_CODE.toString(),
        )

    private val activeBadge: @Composable () -> Unit = {
        KitStatusPill(status = KitStatus.Info, label = DebugSettingsStrings.devActiveBadge)
    }
    override val badge: (@Composable () -> Unit)?
        get() = activeBadge.takeIf { config.mode == BackendMode.FAKE }

    @OptIn(ExperimentalFoundationApi::class)
    @Composable
    override fun Trigger(onOpen: () -> Unit, content: @Composable () -> Unit) {
        Box(
            modifier = Modifier
                .combinedClickable(onClick = {}, onLongClick = onOpen)
                .testTag("brand-mark-dev-trigger"),
        ) { content() }
    }

    @Composable
    override fun FrameContent(onDismiss: () -> Unit) {
        val context = LocalContext.current
        val allowScreenshots by allowScreenshotsFlow(context).collectAsState()
        KitModalDialog(
            title = DebugSettingsStrings.devSettingsTitle,
            onDismissRequest = onDismiss,
            confirmLabel = "Done",
            onConfirm = onDismiss,
            modifier = Modifier.testTag("frame-dev-settings-dialog"),
        ) {
            KitSwitch(
                checked = allowScreenshots,
                onCheckedChange = { enabled -> setAllowScreenshots(context, enabled) },
                label = "Allow screenshots",
                description = "Debug builds only. Clears FLAG_SECURE for testing.",
                modifier = Modifier.testTag("dev-allow-screenshots-switch"),
            )
        }
    }

    @Composable
    override fun Content(onDismiss: () -> Unit) {
        DeveloperSettingsDialog(
            current = config,
            onApply = { next ->
                onDismiss()
                if (config != next) {
                    AppGraph.appContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                        .edit()
                        .putString(KEY_MODE, next.mode.name)
                        .putBoolean(KEY_SHORT_IDLE, next.unlockIdleSeconds == SHORT_UNLOCK_IDLE_SECONDS)
                        .apply()
                    config = next
                    AppGraph.rebuildSessionGraph()
                }
            },
            onResetFake = {
                onDismiss()
                fakeTransport.reset()
                AppGraph.tokenStore.deviceId = null
                AppGraph.tokenStore.refreshToken = null
                AppGraph.tokenStore.biometricEnabled = false
                AppGraph.setTpinSetupRequired(false)
                AppGraph.clearSessionNotice()
                AppGraph.rebuildSessionGraph()
            },
            onDismiss = onDismiss,
        )
    }
}
