package dev.rd.kit.forms

import dev.rd.kit.core.config.FieldType
import dev.rd.kit.core.config.FormField
import dev.rd.kit.core.config.FormPage
import dev.rd.kit.core.config.FormStep
import dev.rd.kit.core.config.JourneyConfig
import dev.rd.kit.core.config.JourneyEntry
import dev.rd.kit.core.config.NextTarget
import dev.rd.kit.core.config.OfflineConfig
import dev.rd.kit.core.config.TextRef
import dev.rd.kit.core.store.SecureStore
import dev.rd.kit.core.store.StoreCipherEngine
import java.nio.file.Files
import java.security.SecureRandom
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Test

internal class TestAesGcmCipherEngine : StoreCipherEngine {
    private val key = SecretKeySpec(ByteArray(32).also { SecureRandom().nextBytes(it) }, "AES")
    private val random = SecureRandom()

    override fun encrypt(aad: ByteArray, plaintext: ByteArray): ByteArray {
        val iv = ByteArray(12).also { random.nextBytes(it) }
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, key, GCMParameterSpec(128, iv))
        cipher.updateAAD(aad)
        val ct = cipher.doFinal(plaintext)
        return ByteArray(1 + iv.size + ct.size).apply {
            this[0] = iv.size.toByte()
            System.arraycopy(iv, 0, this, 1, iv.size)
            System.arraycopy(ct, 0, this, 1 + iv.size, ct.size)
        }
    }

    override fun decrypt(aad: ByteArray, payload: ByteArray): ByteArray {
        val ivLen = payload[0].toInt() and 0xFF
        val iv = payload.copyOfRange(1, 1 + ivLen)
        val ct = payload.copyOfRange(1 + ivLen, payload.size)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, iv))
        cipher.updateAAD(aad)
        return cipher.doFinal(ct)
    }
}

class DraftStoreTest {
    private fun journey(drafts: Boolean = true, maxAgeHours: Int = 24, version: Int = 1) = JourneyConfig(
        id = "shop-visit",
        version = version,
        minSdkVersion = "0.1.0",
        title = TextRef("t", "Shop Visit"),
        entry = JourneyEntry(TextRef("et", "E"), TextRef("ep", "P")),
        allowedOrigins = emptyList(),
        offline = OfflineConfig(drafts = drafts, queue = true, maxAgeHours = maxAgeHours),
        submitTargets = emptyMap(),
        steps = listOf(
            FormStep(
                id = "s1",
                title = TextRef("st", "Details"),
                pages = listOf(
                    FormPage(
                        id = "p1",
                        fields = listOf(
                            FormField(key = "customerName", type = FieldType.TEXT),
                            FormField(key = "aadhaar", type = FieldType.AADHAAR, sensitive = true),
                        ),
                    ),
                ),
                next = NextTarget.Direct("s1"),
            ),
        ),
        startStep = "s1",
    )

    @Test
    fun savesEncryptedDraftStrippingSensitiveFieldsAndRespectsExpiry() {
        val dir = Files.createTempDirectory("forms-draft-test").toFile()
        try {
            var nowMs = 1_000_000L
            val store = SecureStore(dir, TestAesGcmCipherEngine())
            val drafts = DraftStore(store, clock = { nowMs })
            val j = journey(drafts = true, maxAgeHours = 2)

            drafts.saveDraft(
                journey = j,
                currentStepId = "s1",
                currentPageIndex = 0,
                values = mapOf("customerName" to "Ramesh", "aadhaar" to "234567890124"),
            )

            val loaded = drafts.loadDraft(j)
            assertNotNull(loaded)
            assertEquals("s1", loaded!!.currentStepId)
            assertEquals("Ramesh", JsonHelpers.jsonElementToAny(loaded.values["customerName"]))
            assertFalse("aadhaar" in loaded.values)

            // Advance clock past maxAgeHours (2h = 7_200_000ms)
            nowMs += 7_200_001L
            assertNull(drafts.loadDraft(j))
        } finally {
            dir.deleteRecursively()
        }
    }

    @Test
    fun versionMismatchInvalidatesDraft() {
        val dir = Files.createTempDirectory("forms-draft-ver").toFile()
        try {
            val store = SecureStore(dir, TestAesGcmCipherEngine())
            val drafts = DraftStore(store, clock = { 1_000_000L })

            drafts.saveDraft(journey(version = 1), "s1", 0, mapOf("customerName" to "Ramesh"))
            assertNull(drafts.loadDraft(journey(version = 2)))
        } finally {
            dir.deleteRecursively()
        }
    }
}
