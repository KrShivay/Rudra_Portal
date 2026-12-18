package com.application.rdagent

import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.LifecycleOwner
import com.application.rdagent.common.AgentBiometric
import com.application.rdagent.common.BiometricResult
import com.application.rdagent.common.BiometricState
import com.application.rdagent.common.SessionState
import com.application.rdagent.common.session.AgentSessionManager
import com.application.rdagent.common.session.AppAuthException
import com.application.rdagent.common.session.DeviceKeys
import com.application.rdagent.common.session.TokenStore
import com.application.rdagent.signin.BiometricHelper
import kotlin.coroutines.resume
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.withContext

internal class AppAgentBiometric(
    private val session: () -> AgentSessionManager,
    private val keys: DeviceKeys,
    private val tokens: TokenStore,
) : AgentBiometric, DefaultLifecycleObserver {
    private var activity: FragmentActivity? = null
    private val update = Mutex()
    private val mutableState = MutableStateFlow(BiometricState(available = false, enabled = false))
    override val state = mutableState.asStateFlow()

    fun attach(activity: FragmentActivity?) {
        this.activity?.lifecycle?.removeObserver(this)
        this.activity = activity
        activity?.lifecycle?.addObserver(this)
        refreshState()
    }

    override fun onResume(owner: LifecycleOwner) = refreshState()

    fun refreshState() {
        val active = activity != null && session().state.value is SessionState.Active
        mutableState.value = BiometricState(
            available = active && activity?.let { BiometricHelper.canAuthenticateStrong(it) } == true,
            enabled = active && tokens.biometricEnabled,
        )
    }

    override suspend fun enable(): BiometricResult = runUpdate(
        AppStrings.forLang(AppGraph.language.value).biometricUnavailableError,
    ) {
        val currentSession = session()
        val active = currentSession.state.value
        if (active !is SessionState.Active) return@runUpdate BiometricResult.Cancelled
        if (tokens.biometricEnabled) return@runUpdate BiometricResult.Success

        val confirmation = confirmEnrollment()
        if (confirmation != BiometricResult.Success) return@runUpdate confirmation
        if (session() !== currentSession || currentSession.state.value !== active) {
            return@runUpdate BiometricResult.Cancelled
        }

        // Complete the server and device update if the Profile screen goes away.
        withContext(NonCancellable) { currentSession.registerBiometric() }
        BiometricResult.Success
    }

    override suspend fun disable(): BiometricResult = runUpdate("Could not disable biometric unlock.") {
        val currentSession = session()
        // The session manager calls the server before clearing the local flag and key.
        withContext(NonCancellable) { currentSession.disableBiometric() }
        BiometricResult.Success
    }

    private suspend fun confirmEnrollment(): BiometricResult {
        val strings = AppStrings.forLang(AppGraph.language.value)
        val activity = activity?.takeIf { BiometricHelper.canAuthenticateStrong(it) }
            ?: return BiometricResult.Failed(strings.biometricUnavailableError)
        return suspendCancellableCoroutine { continuation ->
            val prompt = BiometricHelper.launchEnrollmentPrompt(
                activity = activity,
                keys = keys,
                negativeButtonText = strings.biometricSkipLabel,
                onAuthenticated = { continuation.resume(BiometricResult.Success) },
                onError = { continuation.resume(BiometricResult.Failed(it)) },
                onCancelled = { continuation.resume(BiometricResult.Cancelled) },
                lang = AppGraph.language.value,
            )
            val executor = ContextCompat.getMainExecutor(activity)
            continuation.invokeOnCancellation { executor.execute { prompt.cancelAuthentication() } }
        }
    }

    private suspend fun runUpdate(
        fallbackMessage: String,
        action: suspend () -> BiometricResult,
    ): BiometricResult {
        if (!update.tryLock()) return BiometricResult.Cancelled
        return try {
            action()
        } catch (error: CancellationException) {
            throw error
        } catch (error: AppAuthException) {
            BiometricResult.Failed(error.message, error.requestId)
        } catch (_: Exception) {
            BiometricResult.Failed(fallbackMessage)
        } finally {
            update.unlock()
            refreshState()
        }
    }
}
