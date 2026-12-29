package com.application.rdsales

import com.application.rdsales.api.generated.FieldAuthNonceRequest
import com.application.rdsales.api.generated.FieldAuthRefreshRequest
import dev.rd.kit.core.log.Diagnostics
import dev.rd.kit.core.log.LogLevel
import dev.rd.kit.core.log.SessionEndInfo
import dev.rd.session.DeviceKeys
import dev.rd.session.NonceChallenge
import dev.rd.session.RefreshedSessionTokens
import dev.rd.session.SessionAuthException
import dev.rd.session.SignedNonceRefresher
import dev.rd.session.TokenStore
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext

sealed interface SalesSessionState {
    data object SignedOut : SalesSessionState
    data class Active(val employeeCode: String) : SalesSessionState
}

/**
 * Sales app session manager. Uses the shared [SignedNonceRefresher], [TokenStore], and [DeviceKeys]
 * without PIN or biometric lock: any lost session returns to sign-in.
 */
class SalesSessionManager(
    private val api: SalesAuthApi,
    private val tokens: TokenStore,
    private val keys: DeviceKeys,
    private val clock: () -> Long = System::currentTimeMillis,
    private val onSessionEnded: (replaced: Boolean) -> Unit = {},
) {
    private val refresher = SignedNonceRefresher(tokens, keys, clock)
    private val mutableState = MutableStateFlow<SalesSessionState>(
        if (tokens.deviceId != null && tokens.refreshToken != null) {
            SalesSessionState.Active("")
        } else {
            SalesSessionState.SignedOut
        },
    )
    val state: StateFlow<SalesSessionState> = mutableState.asStateFlow()

    /**
     * Runs nonce + refresh under [NonCancellable] so closing a screen while a refresh is in flight
     * does not cancel the rotation or sign the employee out.
     */
    suspend fun authHeaders(): Map<String, String>? = withContext(NonCancellable) {
        refresher.operations.withLock {
            refresher.activeHeaders(
                isActive = { mutableState.value is SalesSessionState.Active },
                onMissingCredentials = { clearBinding("missing_credentials") },
                requestNonce = { binding ->
                    try {
                        val res = api.nonce(FieldAuthNonceRequest(binding.deviceId, "refresh"))
                        NonceChallenge(res.nonceId, res.nonce)
                    } catch (error: SessionAuthException) {
                        if (error.isSessionExpired) {
                            synchronized(refresher.localState) {
                                if (refresher.isCurrent(binding)) {
                                    if (error.isSessionReplaced) refresher.lastSessionReplaced = true
                                    clearBinding("nonce_lost:${error.code}:${error.status ?: "none"}", error.requestId)
                                    Diagnostics.shared.sessionEnded(error.toSessionEnd("sales_nonce_401"))
                                }
                            }
                        }
                        throw error
                    }
                },
                performRefresh = { nonceId, proof, refreshToken ->
                    val res = api.refresh(FieldAuthRefreshRequest(nonceId, proof, refreshToken))
                    RefreshedSessionTokens(res.accessToken, res.refreshToken, res.expiresIn, res.employeeCode)
                },
                onRefreshFailed = { cause, error ->
                    when {
                        error.isSessionExpired -> {
                            clearBinding(cause, error.requestId)
                            Diagnostics.shared.sessionEnded(error.toSessionEnd("sales_refresh_401"))
                        }
                        // Network drop or server fault: keep the employee signed in so Retry works
                        // and tracking goes on.
                        error.status == null || error.status!! >= 500 -> Unit
                        else -> clearAccessKeepBinding(cause, error.requestId)
                    }
                },
                onRefreshCancelled = {},
                onRefreshed = { refreshed ->
                    mutableState.value = SalesSessionState.Active(refreshed.subjectCode)
                },
            )
        }
    }

    fun activateBoundSession(
        deviceId: String,
        accessToken: String,
        refreshToken: String,
        expiresIn: Long,
        employeeCode: String,
    ) {
        synchronized(refresher.localState) {
            tokens.deviceId = deviceId
            refresher.setAccess(accessToken, refreshToken, expiresIn)
            mutableState.value = SalesSessionState.Active(employeeCode)
        }
    }

    fun markSessionReplaced() {
        synchronized(refresher.localState) {
            refresher.lastSessionReplaced = true
        }
    }

    fun consumeSessionReplaced(): Boolean = refresher.consumeSessionReplaced()

    fun handleUnauthorized(error: SessionAuthException? = null) {
        synchronized(refresher.localState) {
            if (error?.isSessionReplaced == true) refresher.lastSessionReplaced = true
            clearBinding("unauthorized:${error?.code ?: "unknown"}", error?.requestId)
        }
    }

    suspend fun logout() = refresher.operations.withLock {
        try {
            val headers = refresher.activeHeaders(
                isActive = { mutableState.value is SalesSessionState.Active },
                onMissingCredentials = {},
                requestNonce = { binding ->
                    val res = api.nonce(FieldAuthNonceRequest(binding.deviceId, "refresh"))
                    NonceChallenge(res.nonceId, res.nonce)
                },
                performRefresh = { nonceId, proof, refreshToken ->
                    val res = api.refresh(FieldAuthRefreshRequest(nonceId, proof, refreshToken))
                    RefreshedSessionTokens(res.accessToken, res.refreshToken, res.expiresIn, res.employeeCode)
                },
                onRefreshFailed = { _, _ -> },
                onRefreshCancelled = {},
                onRefreshed = {},
            )
            if (headers != null) api.logout(headers)
        } catch (_: SessionAuthException) {
            // Sign out locally even if the network call fails.
        } finally {
            synchronized(refresher.localState) { clearBinding("logout") }
        }
    }

    private fun clearAccessKeepBinding(cause: String, requestId: String? = null) {
        Diagnostics.shared.breadcrumb(
            "sales_session",
            "session ended ($cause)",
            LogLevel.INFO,
            buildMap { requestId?.let { put("requestId", it) } },
        )
        val replaced = refresher.lastSessionReplaced
        refresher.clearAccessAndBumpGeneration()
        mutableState.value = SalesSessionState.SignedOut
        onSessionEnded(replaced)
    }

    private fun clearBinding(cause: String, requestId: String? = null) {
        tokens.deviceId = null
        clearAccessKeepBinding(cause, requestId)
    }

    private fun SessionAuthException.toSessionEnd(source: String) = SessionEndInfo(
        source = source,
        method = method,
        route = route,
        status = status,
        requestId = requestId,
        code = code,
        reason = reason,
    )
}
