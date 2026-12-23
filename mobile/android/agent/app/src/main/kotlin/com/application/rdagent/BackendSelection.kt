package com.application.rdagent

import android.content.Context
import android.content.Intent
import androidx.activity.result.ActivityResult
import androidx.compose.runtime.Composable
import com.application.rdagent.common.aeps.RdCaptureProvider
import com.application.rdagent.common.net.AppTransport
import com.application.rdagent.push.PushTokenProvider
import com.application.rdagent.signin.SimBindingProvider
import dev.rd.kit.biometric.BiometricClient
import dev.rd.kit.core.http.IntegrityTokenSource
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow

internal const val DEFAULT_UNLOCK_IDLE_SECONDS = 300L

interface DeveloperPanel {
    val title: String
    val badge: (@Composable () -> Unit)?

    @Composable
    fun Trigger(onOpen: () -> Unit, content: @Composable () -> Unit)

    @Composable
    fun Content(onDismiss: () -> Unit)

    /** Debug-only settings opened from the signed-in app frame (e.g. the screenshot switch). */
    @Composable
    fun FrameContent(onDismiss: () -> Unit)
}

interface AppBackendFactory {
    val developerPanel: DeveloperPanel? get() = null
    val unlockIdleSeconds: Long get() = DEFAULT_UNLOCK_IDLE_SECONDS
    val allowScreenshotsAvailable: Boolean get() = false
    fun allowScreenshotsFlow(context: Context): StateFlow<Boolean> = ALWAYS_FALSE
    fun setAllowScreenshots(context: Context, allowed: Boolean) {}
    fun initialize(context: Context) {}
    fun createTransport(localeProvider: () -> String = { "en" }): AppTransport
    fun createBiometricClient(launch: suspend (Intent) -> ActivityResult?): BiometricClient
    fun createRdCaptureProvider(launch: suspend (Intent) -> ActivityResult?): RdCaptureProvider
    fun createSimBindingProvider(): SimBindingProvider
    fun createPushTokenProvider(installIdProvider: () -> String): PushTokenProvider
    fun createIntegrityTokenSource(context: Context): IntegrityTokenSource

    companion object {
        private val ALWAYS_FALSE: StateFlow<Boolean> = MutableStateFlow(false)
    }
}
