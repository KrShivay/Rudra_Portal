package com.application.rdagent.common.session

import com.application.rdagent.common.SessionState
import com.application.rdagent.common.api.generated.AppBiometricUnlockRequest
import com.application.rdagent.common.api.generated.AppNonceRequest
import com.application.rdagent.common.api.generated.AppRefreshRequest
import com.application.rdagent.common.api.generated.AppRegisterBiometricRequest
import com.application.rdagent.common.api.generated.AppSetupPinResponse
import com.application.rdagent.common.api.generated.AppUnlockRequest
import com.application.rdagent.common.net.AppJson
import com.application.rdagent.common.net.FakeAppTransport
import com.application.rdagent.common.net.response
import com.application.rdagent.common.net.testStore
import dev.rd.kit.core.KitError
import java.security.KeyPair
import java.security.KeyPairGenerator
import java.security.Signature
import java.security.spec.ECGenParameterSpec
import java.util.Base64
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.delay
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.currentTime
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

@OptIn(ExperimentalCoroutinesApi::class)
class AgentSessionManagerTest {
    @get:Rule val folder = TemporaryFolder()

    @Test
    fun refreshesOnceForTenConcurrentCallersAtTheSkewBoundary() = runTest {
        val keys = JvmKeys()
        val transport = FakeAppTransport { request ->
            when {
                request.path.endsWith("/nonce") -> nonce(request, "refresh")
                request.path.endsWith("/refresh") -> {
                    val body = AppJson.decodeFromString(AppRefreshRequest.serializer(), requireNotNull(request.body))
                    assertTrue(body.refreshToken == "old-refresh")
                    assertTrue(keys.verify("proof.device-1.refresh", body.signature))
                    delay(100)
                    tokensResponse()
                }
                else -> error("Unexpected auth path")
            }
        }
        var now = 0L
        val tokens = boundStore()
        val manager = manager(transport, tokens, keys, clock = { now })
        manager.completePinSetup(initialTokens)

        now = 69_999
        assertTrue(manager.authHeaders() == mapOf("Authorization" to "Bearer old-access"))
        assertEquals(0, transport.calls.size)

        now = 70_000
        val callers = List(10) { async { manager.authHeaders() } }
        assertTrue(callers.awaitAll().all { it == mapOf("Authorization" to "Bearer new-access") })
        assertEquals(1, transport.calls.count { it.path.endsWith("/refresh") })
        assertEquals(1, transport.calls.count { it.path.endsWith("/nonce") })
        assertTrue(tokens.refreshToken == "new-refresh")
    }

    @Test
    fun expiredRefreshLocksAndRetainsBinding() = runTest {
        val transport = FakeAppTransport {
            if (it.path.endsWith("/nonce")) nonce(it, "refresh") else throw KitError.SessionExpired()
        }
        val tokens = boundStore()
        val manager = manager(transport, tokens)
        manager.completePinSetup(initialTokens)
        assertNull(authAtExpiry(manager))
        assertEquals(SessionState.Locked, manager.state.value)
        assertEquals("device-1", tokens.deviceId)
        assertNull(tokens.refreshToken)
    }

    @Test
    fun revokedDeviceOnNonceSignsOutAndClearsBinding() = runTest {
        val transport = FakeAppTransport {
            response("""{"code":"SESSION_EXPIRED","detail":"Revoked"}""", 401)
        }
        val tokens = boundStore().apply { biometricEnabled = true }
        val manager = manager(transport, tokens)
        manager.completePinSetup(initialTokens)
        assertNull(authAtExpiry(manager))
        assertEquals(SessionState.SignedOut, manager.state.value)
        assertNull(tokens.deviceId)
        assertNull(tokens.refreshToken)
        assertFalse(tokens.biometricEnabled)
    }

    @Test
    fun revokedDeviceDuringUnlockSignsOut() = runTest {
        val transport = FakeAppTransport {
            if (it.path.endsWith("/nonce")) nonce(it, "unlock") else throw KitError.SessionExpired()
        }
        val tokens = boundStore()
        val manager = manager(transport, tokens)
        val error = authFailure { manager.unlockWithPin("123456") }
        assertEquals("SESSION_EXPIRED", error.code)
        assertEquals(SessionState.SignedOut, manager.state.value)
        assertNull(tokens.deviceId)
    }

    @Test
    fun boundColdStartRequiresUnlockEvenWithAPersistedRefreshToken() = runTest {
        val tokens = boundStore().apply { refreshToken = "persisted" }
        val transport = FakeAppTransport { error("Cold start must wait for unlock") }
        val manager = manager(transport, tokens)
        assertEquals(SessionState.Locked, manager.state.value)
        assertNull(manager.authHeaders())
        assertTrue(transport.calls.isEmpty())
    }

    @Test
    fun idleLockAppliesAtTheThreshold() = runTest {
        val tokens = boundStore()
        val manager = manager(FakeAppTransport { error("Unexpected auth call") }, tokens)
        manager.completePinSetup(initialTokens)
        manager.onBackground(10L)
        manager.onForeground(300_009L)
        assertEquals(SessionState.Active("agent"), manager.state.value)
        manager.onBackground(400_000L)
        manager.onForeground(700_000L)
        assertEquals(SessionState.Locked, manager.state.value)
        assertNull(manager.authHeaders())
        assertNull(tokens.refreshToken)
    }

    @Test
    fun idleLockPreventsAnInFlightRefreshFromReopeningTheSession() = runTest {
        val tokens = boundStore()
        val transport = FakeAppTransport {
            if (it.path.endsWith("/nonce")) nonce(it, "refresh") else {
                delay(1_000)
                tokensResponse()
            }
        }
        val manager = manager(transport, tokens)
        manager.completePinSetup(initialTokens)
        val refresh = async { authAtExpiry(manager) }
        runCurrent()
        assertEquals(2, transport.calls.size)
        manager.onBackground(0)
        manager.onForeground(300_000)
        assertNull(refresh.await())
        assertEquals(SessionState.Locked, manager.state.value)
        assertNull(tokens.refreshToken)
    }

    @Test
    fun pinUnlockSignsTheExactBffMessageAndEntersActive() = runTest {
        val keys = JvmKeys()
        val transport = FakeAppTransport {
            if (it.path.endsWith("/nonce")) nonce(it, "unlock") else {
                val body = AppJson.decodeFromString(AppUnlockRequest.serializer(), requireNotNull(it.body))
                assertEquals("device-1", body.deviceId)
                assertEquals("nonce-id", body.nonceId)
                assertTrue(body.pin == "123456")
                assertTrue(keys.verify("proof.device-1.unlock", body.signature))
                tokensResponse()
            }
        }
        val manager = manager(transport, keys = keys)
        manager.unlockWithPin("123456")
        assertEquals(SessionState.Active("agent"), manager.state.value)
        assertTrue(manager.authHeaders() == mapOf("Authorization" to "Bearer new-access"))
    }

    @Test
    fun pinInvalidReportsAttemptsAndKeepsDeviceLocked() = runTest {
        val transport = FakeAppTransport {
            if (it.path.endsWith("/nonce")) nonce(it, "unlock") else {
                response(
                    """{"code":"APP_PIN_INVALID","detail":"Try again","attemptsLeft":2,"requestId":"problem-ref"}""",
                    422,
                )
            }
        }
        val manager = manager(transport)
        val error = authFailure { manager.unlockWithPin("123456") }
        assertEquals("APP_PIN_INVALID", error.code)
        assertEquals("Try again", error.message)
        assertEquals(2L, error.attemptsLeft)
        assertEquals("problem-ref", error.requestId)
        assertEquals(422, error.status)
        assertEquals(SessionState.Locked, manager.state.value)
    }

    @Test
    fun registersBiometricWithDeviceProofAndUnlocksWithBiometricProof() = runTest {
        val keys = JvmKeys()
        val tokens = boundStore()
        val transport = FakeAppTransport {
            when {
                it.path.endsWith("/nonce") -> {
                    val purpose = if (tokens.biometricEnabled) "unlock" else "biometric"
                    nonce(it, purpose)
                }
                it.path.endsWith("/unlock/biometric") -> {
                    val body = AppJson.decodeFromString(AppBiometricUnlockRequest.serializer(), requireNotNull(it.body))
                    assertTrue(keys.verify("proof.device-1.unlock", body.signature, useBiometric = true))
                    tokensResponse()
                }
                it.path.endsWith("/biometric") -> {
                    val body = AppJson.decodeFromString(AppRegisterBiometricRequest.serializer(), requireNotNull(it.body))
                    assertEquals(keys.biometricPublicKeySpki(), body.publicKey)
                    assertTrue(keys.verify("proof.device-1.biometric", body.signature))
                    assertTrue(it.requiresAuth)
                    assertTrue(it.headers["Authorization"] == "Bearer old-access")
                    response("""{"status":"ok"}""")
                }
                else -> error("Unexpected auth path")
            }
        }
        val manager = manager(transport, tokens, keys)
        manager.completePinSetup(initialTokens)
        manager.registerBiometric()
        assertTrue(tokens.biometricEnabled)

        manager.onBackground(0)
        manager.onForeground(300_000)
        manager.unlockWithBiometric(keys.biometricSignature())
        assertEquals(SessionState.Active("agent"), manager.state.value)
    }

    @Test
    fun logoutLocksLocallyEvenWhenServerIsUnreachable() = runTest {
        val tokens = boundStore()
        val transport = FakeAppTransport {
            assertTrue(it.path.endsWith("/logout"))
            assertTrue(it.headers["Authorization"] == "Bearer old-access")
            throw KitError.Network()
        }
        val manager = manager(transport, tokens)
        manager.completePinSetup(initialTokens)
        manager.logout()
        assertEquals(SessionState.Locked, manager.state.value)
        assertNull(tokens.refreshToken)
        assertEquals("device-1", tokens.deviceId)
    }

    @Test
    fun installIdIsGeneratedOnlyOnceAndSurvivesRecreation() {
        val dir = folder.newFolder()
        val first = TokenStore(testStore(dir), newInstallId = { "test-install" })
        assertEquals("test-install", first.installId)
        val recreated = TokenStore(testStore(dir), newInstallId = { error("Install id changed") })
        assertEquals("test-install", recreated.installId)
    }

    private suspend fun authFailure(block: suspend () -> Unit): AppAuthException {
        try {
            block()
            error("Expected app auth failure")
        } catch (error: AppAuthException) {
            return error
        }
    }

    private suspend fun TestScope.authAtExpiry(manager: AgentSessionManager): Map<String, String>? {
        testScheduler.advanceTimeBy(70_000)
        return manager.authHeaders()
    }

    private fun boundStore() = TokenStore(testStore(folder.newFolder())).apply { deviceId = "device-1" }

    private fun TestScope.manager(
        transport: FakeAppTransport,
        tokens: TokenStore = boundStore(),
        keys: JvmKeys = JvmKeys(),
        clock: () -> Long = { currentTime },
    ) = AgentSessionManager(AppAuthApi(transport), tokens, keys, clock = clock)

    private fun nonce(request: FakeAppTransport.Request, purpose: String): dev.rd.kit.core.http.RawHttpResponse {
        val body = AppJson.decodeFromString(AppNonceRequest.serializer(), requireNotNull(request.body))
        assertEquals("device-1", body.deviceId)
        assertEquals(purpose, body.purpose.name.lowercase())
        assertFalse(request.requiresAuth)
        return response("""{"nonceId":"nonce-id","nonce":"proof","expiresIn":60}""")
    }

    private class JvmKeys : DeviceKeys {
        private var device = generate()
        private val biometric = generate()

        override fun devicePublicKeySpki(): String = Base64.getEncoder().encodeToString(device.public.encoded)
        override fun signWithDeviceKey(data: ByteArray): ByteArray =
            signer(device).apply { update(data) }.sign()

        override fun biometricPublicKeySpki(): String = Base64.getEncoder().encodeToString(biometric.public.encoded)
        override fun biometricSignature(): Signature = signer(biometric)
        override fun deleteBiometricKey() = Unit
        override fun resetDeviceKey() { device = generate() }

        fun verify(message: String, proof: String, useBiometric: Boolean = false): Boolean =
            Signature.getInstance("SHA256withECDSA").run {
                initVerify(if (useBiometric) biometric.public else device.public)
                update(message.toByteArray(Charsets.UTF_8))
                verify(Base64.getDecoder().decode(proof))
            }

        private fun signer(keys: KeyPair): Signature =
            Signature.getInstance("SHA256withECDSA").apply { initSign(keys.private) }

        private fun generate() = KeyPairGenerator.getInstance("EC").run {
            initialize(ECGenParameterSpec("secp256r1"))
            generateKeyPair()
        }
    }

    private companion object {
        val initialTokens = AppSetupPinResponse("old-access", "old-refresh", 100, "agent", false)

        fun tokensResponse() = response(
            """{"accessToken":"new-access","refreshToken":"new-refresh","expiresIn":100,"agentCode":"agent","biometricOffer":false}""",
        )
    }

    @Test
    fun authHeadersThrowsAppAuthExceptionOnNonceAndRefreshFailures() = runTest {
        for (stage in listOf("nonce", "refresh")) {
            for (kind in listOf("network", "500")) {
                val transport = FakeAppTransport { req ->
                    val failHere = (stage == "nonce" && req.path.endsWith("/nonce")) ||
                        (stage == "refresh" && req.path.endsWith("/refresh"))
                    if (!failHere) {
                        nonce(req, "refresh")
                    } else if (kind == "network") {
                        throw KitError.Network("offline")
                    } else {
                        response("""{"status":500,"code":"SERVER_ERROR","detail":"Down","requestId":"r-500"}""", 500)
                    }
                }
                val tokens = boundStore()
                val manager = manager(transport, tokens)
                manager.completePinSetup(initialTokens)
                val thrown = try {
                    authAtExpiry(manager)
                    null
                } catch (e: AppAuthException) {
                    e
                }
                assertNotNull("Expected AppAuthException for $stage/$kind", thrown)
                if (kind == "500") {
                    assertEquals("SERVER_ERROR", thrown!!.code)
                    assertEquals(500, thrown.status)
                    assertEquals("r-500", thrown.requestId)
                } else {
                    assertEquals("NETWORK_ERROR", thrown!!.code)
                }
            }
        }
    }
}

