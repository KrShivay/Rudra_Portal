package com.application.rdsales

import android.content.Context
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.dp
import dev.rd.kit.core.http.KitHttpClient
import dev.rd.kit.core.log.Diagnostics
import dev.rd.kit.location.LocationFixCoordinator
import dev.rd.kit.ui.components.KitModalDialog
import dev.rd.kit.ui.components.KitStatus
import dev.rd.kit.ui.components.KitStatusPill
import dev.rd.kit.ui.components.KitSwitch
import dev.rd.kit.ui.theme.KitTheme
import dev.rd.session.KitSessionTransport
import dev.rd.session.SessionTransport
import dev.rd.session.appVersionHeaders
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

internal fun createSalesBackendFactory(): SalesBackendFactory = DebugSalesBackendFactory

internal enum class SalesBackendMode { FAKE, LOCAL_DEPLOY }

private object DebugSalesBackendFactory : SalesBackendFactory, SalesDeveloperPanel {
    private const val PREFS_NAME = "rdsales.dev.settings"
    private const val KEY_MODE = "backend_mode"
    private const val KEY_ALLOW_SCREENSHOTS = "allow_screenshots"

    private val fakeTransport = FakeFieldTransport(
        geoProvider = { LocationFixCoordinator.shared.currentFreshFix(SalesGraph.appContext) },
        onLocationRequired = { LocationFixCoordinator.shared.onLocationRequiredFromServer(SalesGraph.appContext) },
    )
    private val mutableAllowScreenshots = MutableStateFlow(false)
    private var mode by mutableStateOf(SalesBackendMode.FAKE)

    override val developerPanel: SalesDeveloperPanel = this
    override val title: String = "Developer settings"
    override val allowScreenshotsAvailable: Boolean = true

    override fun initialize(context: Context) {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        mode = prefs.getString(KEY_MODE, null)?.let { name ->
            runCatching { SalesBackendMode.valueOf(name) }.getOrNull()
        } ?: SalesBackendMode.FAKE
        mutableAllowScreenshots.value = prefs.getBoolean(KEY_ALLOW_SCREENSHOTS, false)
    }

    override fun allowScreenshotsFlow(context: Context): StateFlow<Boolean> =
        mutableAllowScreenshots.asStateFlow()

    override val onboardingDebugHostAddress: String?
        get() = if (mode == SalesBackendMode.LOCAL_DEPLOY) BuildConfig.DEBUG_HOST_ADDRESS else null

    override fun setAllowScreenshots(context: Context, allowed: Boolean) {
        mutableAllowScreenshots.value = allowed
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit().putBoolean(KEY_ALLOW_SCREENSHOTS, allowed).apply()
    }

    override fun createTransport(localeProvider: () -> String): SessionTransport = when (mode) {
        SalesBackendMode.FAKE -> fakeTransport
        SalesBackendMode.LOCAL_DEPLOY -> KitSessionTransport(
            client = KitHttpClient(
                baseUrl = BuildConfig.DEFAULT_BASE_URL,
                authProvider = { null },
                localeProvider = localeProvider,
                debugHostAddress = BuildConfig.DEBUG_HOST_ADDRESS,
                logger = Diagnostics.sharedHttpLogger,
                geoProvider = { LocationFixCoordinator.shared.currentFreshFix(SalesGraph.appContext) },
                defaultHeaders = appVersionHeaders(BuildConfig.VERSION_CODE),
            ),
            onLocationProblem = { LocationFixCoordinator.shared.onLocationRequiredFromServer(SalesGraph.appContext) },
        )
    }

    private val activeBadge: @Composable () -> Unit = {
        KitStatusPill(status = KitStatus.Info, label = "FAKE")
    }
    override val badge: (@Composable () -> Unit)?
        get() = activeBadge.takeIf { mode == SalesBackendMode.FAKE }

    @OptIn(ExperimentalFoundationApi::class)
    @Composable
    override fun Trigger(onOpen: () -> Unit, content: @Composable () -> Unit) {
        Box(
            modifier = Modifier
                .combinedClickable(onLongClick = onOpen, onClick = {})
                .testTag("sales-dev-trigger"),
        ) {
            content()
        }
    }

    @Composable
    override fun Content(onDismiss: () -> Unit) {
        val context = LocalContext.current
        val allowScreenshots by allowScreenshotsFlow(context).collectAsState()
        KitModalDialog(
            title = title,
            onDismissRequest = onDismiss,
            confirmLabel = "Done",
            onConfirm = onDismiss,
            dismissible = true,
        ) {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text("Use fake backend", style = KitTheme.type.body)
                    KitSwitch(
                        checked = mode == SalesBackendMode.FAKE,
                        onCheckedChange = { useFake ->
                            mode = if (useFake) SalesBackendMode.FAKE else SalesBackendMode.LOCAL_DEPLOY
                            context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                                .edit().putString(KEY_MODE, mode.name).apply()
                            SalesGraph.refreshTransport()
                        },
                        label = "Use fake backend",
                    )
                }
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text("Allow screenshots", style = KitTheme.type.body)
                    KitSwitch(
                        checked = allowScreenshots,
                        onCheckedChange = { setAllowScreenshots(context, it) },
                        label = "Allow screenshots",
                    )
                }
            }
        }
    }

    @Composable
    override fun FrameContent(onDismiss: () -> Unit) = Content(onDismiss)
}
