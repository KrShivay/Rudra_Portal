package com.application.rdagent.common.session

import com.application.rdagent.common.money.PendingMoneyRecord
import com.application.rdagent.common.money.PendingMoneyStore
import com.application.rdagent.common.net.AppJson
import dev.rd.kit.core.store.SecureStore
import dev.rd.kit.core.store.StoreCipherEngine
import java.io.File
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec
import kotlinx.serialization.encodeToString
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

/** APP-20: what the session and pending-payment stores do with damaged files. */
class DamagedStoreTest {
    @get:Rule
    val folder = TemporaryFolder()

    private val session by lazy { folder.newFolder("session") }
    private val pendingDir by lazy { folder.newFolder("pending-dev-1") }

    private fun store(dir: File) = SecureStore(dir, AesGcm)

    private fun signedIn() {
        TokenStore(store(session)) { "install-1" }.apply {
            installId
            deviceId = "dev-1"
            refreshToken = "refresh-1"
            biometricEnabled = true
        }
    }

    private fun savePayment() {
        val record = PendingMoneyRecord("recharge", "key-1", "/app/transactions/v1/transactions", "{}", System.currentTimeMillis())
        store(pendingDir).putString("agent.pending-money", AppJson.encodeToString(listOf(record)))
    }

    private fun truncate(file: File) = file.writeBytes(ByteArray(0))

    private fun change(file: File) {
        val bytes = file.readBytes()
        bytes[bytes.lastIndex] = (bytes.last().toInt() xor 0x01).toByte()
        file.writeBytes(bytes)
    }

    @Test
    fun aTempFileLeftByAnInterruptedWriteChangesNothing() {
        signedIn()
        savePayment()
        File(session, "agent.device-id.enc.42.tmp").writeBytes(ByteArray(0))
        File(pendingDir, "agent.pending-money.enc.42.tmp").writeBytes(ByteArray(0))

        val tokens = TokenStore(store(session))
        val pending = PendingMoneyStore(store(pendingDir))

        assertEquals("dev-1", tokens.deviceId)
        assertFalse(tokens.signedOutByDamage)
        assertEquals(listOf("key-1"), pending.records().map { it.idempotencyKey })
        assertFalse(pending.needsCheck())
    }

    @Test
    fun anEmptyOrChangedSessionFileSignsOutAndKeepsTheFile() {
        for (damage in listOf(::truncate, ::change)) {
            for (name in listOf("agent.device-id", "agent.refresh-token", "agent.biometric-enabled", "agent.install-id")) {
                session.listFiles()?.forEach { it.delete() }
                signedIn()
                damage(File(session, "$name.enc"))

                val tokens = TokenStore(store(session)) { "install-2" }

                assertTrue(name, tokens.signedOutByDamage)
                assertNull(name, tokens.deviceId)
                assertTrue(name, session.list()!!.any { it.startsWith("$name.enc.damaged-") })
                assertEquals(name, if (name == "agent.install-id") "install-2" else "install-1", tokens.installId)
            }
        }
    }

    @Test
    fun anEmptyOrChangedPendingFileIsFlaggedUntilAcknowledged() {
        for (damage in listOf(::truncate, ::change)) {
            pendingDir.listFiles()?.forEach { it.delete() }
            savePayment()
            damage(File(pendingDir, "agent.pending-money.enc"))
            val pending = PendingMoneyStore(store(pendingDir))

            assertTrue(pending.records().isEmpty())
            assertTrue(pending.needsCheck())
            // Still flagged after a restart, and the damaged file is kept.
            assertTrue(PendingMoneyStore(store(pendingDir)).needsCheck())
            pending.acknowledgeCheck()
            assertFalse(pending.needsCheck())
            assertEquals(1, pendingDir.list()!!.size)
        }
    }

    @Test
    fun paymentsSavedUnderALostBindingAreKeptAndFlagged() {
        savePayment()
        val pending = PendingMoneyStore(store(pendingDir))

        pending.setAsideSaved()

        assertTrue(pending.records().isEmpty())
        assertTrue(pending.needsCheck())
    }
}

private object AesGcm : StoreCipherEngine {
    private val key = SecretKeySpec(ByteArray(32) { 7 }, "AES")

    private fun cipher(mode: Int, iv: ByteArray, aad: ByteArray) = Cipher.getInstance("AES/GCM/NoPadding").apply {
        init(mode, key, GCMParameterSpec(128, iv))
        updateAAD(aad)
    }

    override fun encrypt(aad: ByteArray, plaintext: ByteArray): ByteArray {
        val iv = java.util.UUID.randomUUID().toString().toByteArray().copyOf(12)
        return iv + cipher(Cipher.ENCRYPT_MODE, iv, aad).doFinal(plaintext)
    }

    override fun decrypt(aad: ByteArray, payload: ByteArray): ByteArray {
        if (payload.size <= 12) throw java.security.GeneralSecurityException("Corrupt encrypted payload")
        return cipher(Cipher.DECRYPT_MODE, payload.copyOf(12), aad).doFinal(payload.copyOfRange(12, payload.size))
    }
}
