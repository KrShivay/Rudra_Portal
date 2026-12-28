package com.application.rdagent.common.session

import com.application.rdagent.common.SessionState
import com.application.rdagent.common.net.FakeAppTransport
import dev.rd.kit.core.store.SecureStore
import dev.rd.kit.core.store.StoreCipherEngine
import java.io.File
import java.security.Signature
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

/**
 * Verifies that after extracting :session, an installed agent app with existing
 * `agent.*` encrypted session files stays bound/signed-in across the update.
 */
class AgentSessionUpgradeTest {
    @get:Rule
    val folder = TemporaryFolder()

    @Test
    fun readsLegacyAgentSessionFilesAndStaysBound() {
        val dir = folder.newFolder("agent-session")
        val legacyStore = SecureStore(dir, UpgradeAesGcm)
        // Write files using the exact pre-extraction key names.
        legacyStore.putString("agent.install-id", "legacy-install-123")
        legacyStore.putString("agent.device-id", "legacy-device-456")
        legacyStore.putString("agent.refresh-token", "legacy-refresh-789")
        legacyStore.putString("agent.biometric-enabled", "true")

        assertTrue(File(dir, "agent.install-id.enc").exists())
        assertTrue(File(dir, "agent.device-id.enc").exists())
        assertTrue(File(dir, "agent.refresh-token.enc").exists())
        assertTrue(File(dir, "agent.biometric-enabled.enc").exists())

        val tokens = TokenStore(SecureStore(dir, UpgradeAesGcm))
        assertFalse(tokens.signedOutByDamage)
        assertEquals("legacy-install-123", tokens.installId)
        assertEquals("legacy-device-456", tokens.deviceId)
        assertEquals("legacy-refresh-789", tokens.refreshToken)
        assertTrue(tokens.biometricEnabled)

        val manager = AgentSessionManager(
            api = AppAuthApi(FakeAppTransport { error("unused") }),
            tokens = tokens,
            keys = NoopDeviceKeys,
        )
        assertEquals(SessionState.Locked, manager.state.value)
    }
}

private object UpgradeAesGcm : StoreCipherEngine {
    private val key = SecretKeySpec(ByteArray(32) { 9 }, "AES")

    override fun encrypt(aad: ByteArray, plaintext: ByteArray): ByteArray {
        val iv = ByteArray(12) { 3 }
        val c = Cipher.getInstance("AES/GCM/NoPadding").apply {
            init(Cipher.ENCRYPT_MODE, key, GCMParameterSpec(128, iv))
            updateAAD(aad)
        }
        return iv + c.doFinal(plaintext)
    }

    override fun decrypt(aad: ByteArray, payload: ByteArray): ByteArray {
        val iv = payload.copyOfRange(0, 12)
        val c = Cipher.getInstance("AES/GCM/NoPadding").apply {
            init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, iv))
            updateAAD(aad)
        }
        return c.doFinal(payload.copyOfRange(12, payload.size))
    }
}

private object NoopDeviceKeys : DeviceKeys {
    override fun devicePublicKeySpki(): String = "pub"
    override fun signWithDeviceKey(data: ByteArray): ByteArray = byteArrayOf(1, 2, 3)
    override fun biometricPublicKeySpki(): String = "bio"
    override fun biometricSignature(): Signature = Signature.getInstance("SHA256withECDSA")
    override fun deleteBiometricKey() {}
    override fun resetDeviceKey() {}
}
