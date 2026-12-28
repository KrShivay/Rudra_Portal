package com.application.rdagent.common.session

import com.application.rdagent.common.AgentSession
import com.application.rdagent.common.SessionState
import com.application.rdagent.common.api.generated.AppBiometricUnlockRequest
import com.application.rdagent.common.api.generated.AppNonceRequest
import com.application.rdagent.common.api.generated.AppNonceRequestPurpose
import com.application.rdagent.common.api.generated.AppNonceRequestPurpose.BIOMETRIC
import com.application.rdagent.common.api.generated.AppNonceRequestPurpose.REFRESH
import com.application.rdagent.common.api.generated.AppNonceRequestPurpose.UNLOCK
import com.application.rdagent.common.api.generated.AppNonceResponse
import com.application.rdagent.common.api.generated.AppRefreshRequest
import com.application.rdagent.common.api.generated.AppRegisterBiometricRequest
import com.application.rdagent.common.api.generated.AppSetupPinResponse
import com.application.rdagent.common.api.generated.AppUnlockRequest
import dev.rd.kit.core.log.Diagnostics
import dev.rd.kit.core.log.LogLevel
import dev.rd.kit.core.log.SessionEndInfo
import dev.rd.session.DeviceBinding
import dev.rd.session.NonceChallenge
import dev.rd.session.RefreshedSessionTokens
import dev.rd.session.SessionAuthException
import dev.rd.session.SignedNonceRefresher
import dev.rd.session.SignedNonceSigner
import java.security.Signature
import java.util.Locale
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.sync.withLock

class AgentSessionManager(
    private val api: AppAuthApi,
    private val tokens: TokenStore,
    private val keys: DeviceKeys,
    private val unlockIdleSeconds: Long = 300,
    private val clock: () -> Long = System::currentTimeMillis,
) : AgentSession {
    private val refresher = SignedNonceRefresher(tokens, keys, clock)
    private val operations get() = refresher.operations
    private val localState get() = refresher.localState
    private var backgroundedAt: Long? = null
    private val mutableState = MutableStateFlow(lockedState())
    override val state = mutableState.asStateFlow()

    init {
        require(unlockIdleSeconds >= 0)
    }

    override suspend fun authHeaders(): Map<String, String>? =
        operations.withLock { activeHeaders() }

    private suspend fun activeHeaders(): Map<String, String>? = try {
        refresher.activeHeaders(
            isActive = { mutableState.value is SessionState.Active },
            onMissingCredentials = { missingBinding ->
                lockLocal(if (missingBinding) "no_device_binding" else "no_refresh_token")
            },
            requestNonce = { binding ->
                try {
                    val n = deviceNonce(binding, REFRESH)
                    NonceChallenge(n.nonceId, n.nonce)
                } catch (error: AppAuthException) {
                    throw error.toSessionAuthException()
                }
            },
            performRefresh = { nonceId, proof, refreshToken ->
                try {
                    val res = api.refresh(AppRefreshRequest(nonceId, proof, refreshToken))
                    RefreshedSessionTokens(res.accessToken, res.refreshToken, res.expiresIn, res.agentCode)
                } catch (error: AppAuthException) {
                    throw error.toSessionAuthException()
                }
            },
            onRefreshFailed = { cause, error ->
                lockLocal(cause, error.requestId)
                if (error.isSessionExpired) {
                    Diagnostics.shared.sessionEnded(error.toSessionEnd("refresh_401"))
                }
            },
            onRefreshCancelled = { lockLocal("refresh_cancelled") },
            onRefreshed = { refreshed ->
                mutableState.value = SessionState.Active(refreshed.subjectCode)
            },
        )
    } catch (error: SessionAuthException) {
        throw error.toAppAuthException()
    }

    suspend fun unlockWithPin(pin: String) = operations.withLock {
        val bound = requireBinding()
        val nonce = deviceNonce(bound, UNLOCK)
        val proof = SignedNonceSigner.signWithDeviceKey(keys, nonce.nonce, bound.deviceId, UNLOCK.name)
        val response = forDevice(bound) {
            api.unlock(AppUnlockRequest(nonce.nonceId, proof, bound.deviceId, pin))
        }
        synchronized(localState) {
            ensureCurrent(bound)
            activate(response.accessToken, response.refreshToken, response.expiresIn, response.agentCode)
        }
    }

    suspend fun unlockWithBiometric(signature: Signature) = operations.withLock {
        val bound = requireBinding()
        val nonce = deviceNonce(bound, UNLOCK)
        signature.update(nonce.message(bound, UNLOCK))
        val proof = SignedNonceSigner.encodeProof(signature.sign())
        val response = forDevice(bound) {
            api.unlockBiometric(AppBiometricUnlockRequest(nonce.nonceId, proof, bound.deviceId))
        }
        synchronized(localState) {
            ensureCurrent(bound)
            activate(response.accessToken, response.refreshToken, response.expiresIn, response.agentCode)
        }
    }

    /** Persist the binding's device id in [TokenStore] before handing over the PIN setup response. */
    suspend fun completePinSetup(tokens: AppSetupPinResponse) = operations.withLock {
        synchronized(localState) {
            check(binding() != null) { "PIN setup requires a bound device" }
            this.tokens.biometricEnabled = false
            activate(tokens.accessToken, tokens.refreshToken, tokens.expiresIn, tokens.agentCode)
        }
    }

    override fun updateTokens(accessToken: String, refreshToken: String, expiresIn: Long, agentCode: String) {
        synchronized(localState) {
            activate(accessToken, refreshToken, expiresIn, agentCode)
        }
    }

    override fun markSessionReplaced() {
        synchronized(localState) {
            refresher.lastSessionReplaced = true
        }
    }

    override fun consumeSessionReplaced(): Boolean = refresher.consumeSessionReplaced()

    suspend fun registerBiometric() = operations.withLock {
        val headers = activeHeaders() ?: throw expired()
        val bound = requireBinding()
        val nonce = deviceNonce(bound, BIOMETRIC)
        val proof = SignedNonceSigner.signWithDeviceKey(keys, nonce.nonce, bound.deviceId, BIOMETRIC.name)
        val publicKey = keys.biometricPublicKeySpki()
        synchronized(localState) { ensureCurrent(bound) }
        api.registerBiometric(AppRegisterBiometricRequest(nonce.nonceId, proof, publicKey), headers)
        synchronized(localState) {
            ensureCurrent(bound)
            tokens.biometricEnabled = true
        }
    }

    suspend fun disableBiometric() = operations.withLock {
        val headers = activeHeaders() ?: throw expired()
        val bound = requireBinding()
        api.disableBiometric(headers)
        synchronized(localState) {
            ensureCurrent(bound)
            tokens.biometricEnabled = false
            keys.deleteBiometricKey()
        }
    }

    suspend fun logout() = operations.withLock {
        try {
            activeHeaders()?.let { api.logout(it) }
        } catch (_: AppAuthException) {
            // The local lock also applies when logout cannot reach the server.
        } finally {
            synchronized(localState) { lockLocal("logout") }
        }
    }

    suspend fun forgetDevice() = operations.withLock {
        synchronized(localState) { clearBinding("forget_device") }
    }

    fun onBackground(nowMillis: Long = clock()) = synchronized(localState) {
        if (backgroundedAt == null) backgroundedAt = nowMillis
    }

    fun onForeground(nowMillis: Long = clock()) = synchronized(localState) {
        val startedAt = backgroundedAt
        backgroundedAt = null
        if (startedAt != null && nowMillis - startedAt >= unlockIdleSeconds * 1_000) {
            lockLocal("idle_timeout")
        }
    }

    private suspend fun deviceNonce(binding: DeviceBinding, purpose: AppNonceRequestPurpose): AppNonceResponse =
        forDevice(binding) { api.nonce(AppNonceRequest(binding.deviceId, purpose)) }

    private suspend inline fun <T> forDevice(binding: DeviceBinding, request: () -> T): T {
        synchronized(localState) { ensureCurrent(binding) }
        try {
            return request()
        } catch (error: AppAuthException) {
            if (error.isSessionExpired) {
                synchronized(localState) {
                    if (refresher.isCurrent(binding)) {
                        if (error.isSessionReplaced) refresher.lastSessionReplaced = true
                        clearBinding("session_lost:${error.code}:${error.status ?: "none"}", error.requestId)
                        Diagnostics.shared.sessionEnded(error.toSessionEnd("session_lost_401"))
                    }
                }
            }
            throw error
        }
    }

    private fun requireBinding(): DeviceBinding = synchronized(localState) { binding() ?: throw expired() }
    private fun binding(): DeviceBinding? = refresher.currentBinding()
    private fun ensureCurrent(binding: DeviceBinding) {
        if (!refresher.isCurrent(binding)) throw expired()
    }

    private fun activate(accessToken: String, refreshToken: String, expiresIn: Long, agentCode: String) {
        refresher.setAccess(accessToken, refreshToken, expiresIn)
        mutableState.value = SessionState.Active(agentCode)
    }

    private fun lockedState(): SessionState =
        if (tokens.deviceId == null) SessionState.SignedOut else SessionState.Locked

    private fun lockLocal(cause: String, requestId: String? = null) {
        Diagnostics.shared.breadcrumb(
            "session",
            "session locked ($cause)",
            LogLevel.INFO,
            buildMap { requestId?.let { put("requestId", it) } },
        )
        refresher.clearAccessAndBumpGeneration()
        mutableState.value = lockedState()
    }

    private fun clearBinding(cause: String, requestId: String? = null) {
        tokens.deviceId = null
        lockLocal(cause, requestId)
        tokens.biometricEnabled = false
        keys.deleteBiometricKey()
    }

    private fun AppNonceResponse.message(binding: DeviceBinding, purpose: AppNonceRequestPurpose): ByteArray =
        SignedNonceSigner.nonceMessage(nonce, binding.deviceId, purpose.name.lowercase(Locale.ROOT))

    private fun expired() = AppAuthException("SESSION_EXPIRED", "Session expired", status = 401)
}

private fun AppAuthException.toSessionAuthException() = SessionAuthException(
    code = code,
    message = message,
    attemptsLeft = attemptsLeft,
    requestId = requestId,
    status = status,
    method = method,
    route = route,
    reason = reason,
    updateRequired = updateRequired,
)

private fun SessionAuthException.toAppAuthException() = AppAuthException(
    code = code,
    message = message,
    attemptsLeft = attemptsLeft,
    requestId = requestId,
    status = status,
    method = method,
    route = route,
    reason = reason,
    updateRequired = updateRequired,
)

private fun AppAuthException.toSessionEnd(source: String) = SessionEndInfo(
    source = source,
    method = method,
    route = route,
    status = status,
    requestId = requestId,
    code = code,
    reason = reason,
)

private fun SessionAuthException.toSessionEnd(source: String) = SessionEndInfo(
    source = source,
    method = method,
    route = route,
    status = status,
    requestId = requestId,
    code = code,
    reason = reason,
)
