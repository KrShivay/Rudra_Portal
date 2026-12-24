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
import java.security.Signature
import java.util.Base64
import java.util.Locale
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

class AgentSessionManager(
    private val api: AppAuthApi,
    private val tokens: TokenStore,
    private val keys: DeviceKeys,
    private val unlockIdleSeconds: Long = 300,
    private val clock: () -> Long = System::currentTimeMillis,
) : AgentSession {
    private class Access(val token: String, val expiresAt: Long)
    private data class Binding(val deviceId: String, val generation: Long)

    private val operations = Mutex()
    // Lifecycle locks are synchronous. A response started before a lock cannot reopen the session.
    private val localState = Any()
    private var generation = 0L
    private var access: Access? = null
    private var backgroundedAt: Long? = null
    private var lastSessionReplaced = false
    private val mutableState = MutableStateFlow(lockedState())
    override val state = mutableState.asStateFlow()

    init {
        require(unlockIdleSeconds >= 0)
    }

    override suspend fun authHeaders(): Map<String, String>? =
        operations.withLock { activeHeaders() }

    private suspend fun activeHeaders(): Map<String, String>? {
        val (binding, refreshToken) = synchronized(localState) {
            if (mutableState.value !is SessionState.Active) return null
            val current = access
            if (current != null && current.expiresAt - clock() > REFRESH_SKEW_MS) {
                return bearer(current.token)
            }
            val bound = binding()
            val refresh = tokens.refreshToken
            if (bound == null || refresh == null) {
                lockLocal(if (bound == null) "no_device_binding" else "no_refresh_token")
                return null
            }
            bound to refresh
        }

        val nonce = try {
            deviceNonce(binding, REFRESH)
        } catch (error: AppAuthException) {
            if (error.isSessionExpired) return null
            throw error
        }
        val proof = encodeProof(keys.signWithDeviceKey(nonce.message(binding, REFRESH)))
        if (!synchronized(localState) { isCurrent(binding) }) return null
        val response = try {
            api.refresh(AppRefreshRequest(nonce.nonceId, proof, refreshToken))
        } catch (error: AppAuthException) {
            // A lost refresh response may have rotated the token. Reusing it revokes the family.
            synchronized(localState) {
                if (isCurrent(binding) && (
                        error.isSessionExpired || error.status == null ||
                            error.status >= 500 || error.code == "INVALID_RESPONSE"
                    )
                ) {
                    lockLocal("refresh_failed:${error.code}:${error.status ?: "none"}", error.requestId)
                    if (error.isSessionReplaced) lastSessionReplaced = true
                    if (error.isSessionExpired) Diagnostics.shared.sessionEnded(error.toSessionEnd("refresh_401"))
                }
            }
            if (error.isSessionExpired) return null
            throw error
        } catch (error: CancellationException) {
            synchronized(localState) { if (isCurrent(binding)) lockLocal("refresh_cancelled") }
            throw error
        }
        return synchronized(localState) {
            if (!isCurrent(binding)) return null
            activate(response.accessToken, response.refreshToken, response.expiresIn, response.agentCode)
            bearer(response.accessToken)
        }
    }

    suspend fun unlockWithPin(pin: String) = operations.withLock {
        val bound = requireBinding()
        val nonce = deviceNonce(bound, UNLOCK)
        val proof = encodeProof(keys.signWithDeviceKey(nonce.message(bound, UNLOCK)))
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
        val proof = encodeProof(signature.sign())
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
            lastSessionReplaced = true
        }
    }

    override fun consumeSessionReplaced(): Boolean = synchronized(localState) {
        val replaced = lastSessionReplaced
        lastSessionReplaced = false
        replaced
    }

    suspend fun registerBiometric() = operations.withLock {
        val headers = activeHeaders() ?: throw expired()
        val bound = requireBinding()
        val nonce = deviceNonce(bound, BIOMETRIC)
        val proof = encodeProof(keys.signWithDeviceKey(nonce.message(bound, BIOMETRIC)))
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

    private suspend fun deviceNonce(binding: Binding, purpose: AppNonceRequestPurpose): AppNonceResponse =
        forDevice(binding) { api.nonce(AppNonceRequest(binding.deviceId, purpose)) }

    private suspend inline fun <T> forDevice(binding: Binding, request: () -> T): T {
        synchronized(localState) { ensureCurrent(binding) }
        try {
            return request()
        } catch (error: AppAuthException) {
            if (error.isSessionExpired) {
                synchronized(localState) {
                    if (isCurrent(binding)) {
                        if (error.isSessionReplaced) lastSessionReplaced = true
                        clearBinding("session_lost:${error.code}:${error.status ?: "none"}", error.requestId)
                        Diagnostics.shared.sessionEnded(error.toSessionEnd("session_lost_401"))
                    }
                }
            }
            throw error
        }
    }

    private fun requireBinding(): Binding = synchronized(localState) { binding() ?: throw expired() }
    private fun binding(): Binding? = tokens.deviceId?.let { Binding(it, generation) }
    private fun isCurrent(binding: Binding): Boolean = binding == binding()
    private fun ensureCurrent(binding: Binding) {
        if (!isCurrent(binding)) throw expired()
    }

    private fun activate(accessToken: String, refreshToken: String, expiresIn: Long, agentCode: String) {
        lastSessionReplaced = false
        tokens.refreshToken = refreshToken
        access = Access(accessToken, clock() + expiresIn * 1_000)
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
        generation += 1
        access = null
        mutableState.value = lockedState()
        tokens.refreshToken = null
    }

    private fun clearBinding(cause: String, requestId: String? = null) {
        tokens.deviceId = null
        lockLocal(cause, requestId)
        tokens.biometricEnabled = false
        keys.deleteBiometricKey()
    }

    private fun AppNonceResponse.message(binding: Binding, purpose: AppNonceRequestPurpose): ByteArray =
        "$nonce.${binding.deviceId}.${purpose.name.lowercase(Locale.ROOT)}".toByteArray(Charsets.UTF_8)

    private fun expired() = AppAuthException("SESSION_EXPIRED", "Session expired", status = 401)
    private fun bearer(token: String) = mapOf("Authorization" to "Bearer $token")
    private fun encodeProof(signature: ByteArray) = Base64.getEncoder().encodeToString(signature)

    private companion object {
        const val REFRESH_SKEW_MS = 30_000L
    }
}


private fun AppAuthException.toSessionEnd(source: String) = SessionEndInfo(
    source = source,
    method = method,
    route = route,
    status = status,
    requestId = requestId,
    code = code,
    reason = reason,
)
