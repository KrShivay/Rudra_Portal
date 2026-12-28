package dev.rd.session

import java.util.Base64
import java.util.Locale

data class NonceChallenge(
    val nonceId: String,
    val nonce: String,
)

data class RefreshedSessionTokens(
    val accessToken: String,
    val refreshToken: String,
    val expiresIn: Long,
    val subjectCode: String,
)

class SessionAuthException(
    val code: String,
    override val message: String,
    val attemptsLeft: Long? = null,
    val requestId: String? = null,
    val status: Int? = null,
    val method: String? = null,
    val route: String? = null,
    val reason: String? = null,
    val updateRequired: Boolean = false,
    val retryAfterSeconds: Int? = null,
) : Exception(message) {
    val isSessionExpired: Boolean
        get() = code in SESSION_LOST_CODES || (status == 401 && code.startsWith("HTTP_"))
    val isSessionReplaced: Boolean
        get() = code == "SESSION_REPLACED" || reason == "SESSION_REPLACED"
}

private val SESSION_LOST_CODES = setOf(
    "SESSION_EXPIRED",
    "SESSION_REPLACED",
    "APP_DEVICE_PROOF_INVALID",
    "FIELD_DEVICE_PROOF_INVALID",
)

/**
 * Shared signed-nonce helper used by both Agent and Sales session managers so device proof
 * signing and bearer header formatting stay identical across apps.
 */
object SignedNonceSigner {
    fun nonceMessage(nonce: String, deviceId: String, purpose: String): ByteArray =
        "$nonce.$deviceId.${purpose.lowercase(Locale.ROOT)}".toByteArray(Charsets.UTF_8)

    fun signWithDeviceKey(keys: DeviceKeys, nonce: String, deviceId: String, purpose: String): String =
        encodeProof(keys.signWithDeviceKey(nonceMessage(nonce, deviceId, purpose)))

    fun encodeProof(signature: ByteArray): String =
        Base64.getEncoder().encodeToString(signature)

    fun bearerHeaders(accessToken: String): Map<String, String> =
        mapOf("Authorization" to "Bearer $accessToken")
}

data class DeviceBinding(val deviceId: String, val generation: Long)

/**
 * Coordinates access-token caching and single-flight signed-nonce refresh under [operations].
 * Both Agent (PIN/biometric lock on refresh failure) and Sales (sign-out on refresh failure)
 * delegate their token refresh loop here.
 */
class SignedNonceRefresher(
    private val tokens: TokenStore,
    private val keys: DeviceKeys,
    private val clock: () -> Long = System::currentTimeMillis,
) {
    private class Access(val token: String, val expiresAt: Long)

    val operations = kotlinx.coroutines.sync.Mutex()
    val localState = Any()
    var generation: Long = 0L
        private set
    private var access: Access? = null
    var lastSessionReplaced: Boolean = false

    fun currentBinding(): DeviceBinding? = tokens.deviceId?.let { DeviceBinding(it, generation) }

    fun isCurrent(binding: DeviceBinding): Boolean = binding == currentBinding()

    fun setAccess(accessToken: String, refreshToken: String, expiresIn: Long) {
        lastSessionReplaced = false
        tokens.refreshToken = refreshToken
        access = Access(accessToken, clock() + expiresIn * 1_000)
    }

    fun clearAccessAndBumpGeneration() {
        generation += 1
        access = null
        tokens.refreshToken = null
    }

    fun consumeSessionReplaced(): Boolean = synchronized(localState) {
        val replaced = lastSessionReplaced
        lastSessionReplaced = false
        replaced
    }

    suspend fun activeHeaders(
        isActive: () -> Boolean,
        onMissingCredentials: (missingBinding: Boolean) -> Unit,
        requestNonce: suspend (DeviceBinding) -> NonceChallenge,
        performRefresh: suspend (nonceId: String, proof: String, refreshToken: String) -> RefreshedSessionTokens,
        onRefreshFailed: (cause: String, error: SessionAuthException) -> Unit,
        onRefreshCancelled: () -> Unit,
        onRefreshed: (RefreshedSessionTokens) -> Unit,
    ): Map<String, String>? {
        val (binding, refreshToken) = synchronized(localState) {
            if (!isActive()) return null
            val current = access
            if (current != null && current.expiresAt - clock() > REFRESH_SKEW_MS) {
                return SignedNonceSigner.bearerHeaders(current.token)
            }
            val bound = currentBinding()
            val refresh = tokens.refreshToken
            if (bound == null || refresh == null) {
                onMissingCredentials(bound == null)
                return null
            }
            bound to refresh
        }

        val nonce = try {
            requestNonce(binding)
        } catch (error: SessionAuthException) {
            if (error.isSessionExpired) return null
            throw error
        }
        val proof = SignedNonceSigner.signWithDeviceKey(keys, nonce.nonce, binding.deviceId, "refresh")
        if (!synchronized(localState) { isCurrent(binding) }) return null

        val response = try {
            performRefresh(nonce.nonceId, proof, refreshToken)
        } catch (error: SessionAuthException) {
            synchronized(localState) {
                if (isCurrent(binding) && (
                        error.isSessionExpired || error.status == null ||
                            error.status >= 500 || error.code == "INVALID_RESPONSE"
                    )
                ) {
                    if (error.isSessionReplaced) lastSessionReplaced = true
                    onRefreshFailed("refresh_failed:${error.code}:${error.status ?: "none"}", error)
                }
            }
            if (error.isSessionExpired) return null
            throw error
        } catch (error: kotlinx.coroutines.CancellationException) {
            synchronized(localState) {
                if (isCurrent(binding)) onRefreshCancelled()
            }
            throw error
        }

        return synchronized(localState) {
            if (!isCurrent(binding)) return null
            setAccess(response.accessToken, response.refreshToken, response.expiresIn)
            onRefreshed(response)
            SignedNonceSigner.bearerHeaders(response.accessToken)
        }
    }

    private companion object {
        const val REFRESH_SKEW_MS = 30_000L
    }
}
