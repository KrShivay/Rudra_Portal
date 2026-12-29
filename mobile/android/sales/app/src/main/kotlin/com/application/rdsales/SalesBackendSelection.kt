package com.application.rdsales

import android.content.Context
import androidx.compose.runtime.Composable
import dev.rd.session.SessionTransport
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow

interface SalesDeveloperPanel {
    val title: String
    val badge: (@Composable () -> Unit)?

    @Composable
    fun Trigger(onOpen: () -> Unit, content: @Composable () -> Unit)

    @Composable
    fun Content(onDismiss: () -> Unit)

    @Composable
    fun FrameContent(onDismiss: () -> Unit)
}

interface SalesBackendFactory {
    val developerPanel: SalesDeveloperPanel? get() = null
    val allowScreenshotsAvailable: Boolean get() = false
    val onboardingBaseUrl: String get() = BuildConfig.DEFAULT_BASE_URL
    val onboardingDebugHostAddress: String? get() = null
    fun allowScreenshotsFlow(context: Context): StateFlow<Boolean> = ALWAYS_FALSE
    fun setAllowScreenshots(context: Context, allowed: Boolean) {}
    fun initialize(context: Context) {}
    fun createTransport(localeProvider: () -> String = { "en" }): SessionTransport

    companion object {
        private val ALWAYS_FALSE: StateFlow<Boolean> = MutableStateFlow(false)
    }
}
