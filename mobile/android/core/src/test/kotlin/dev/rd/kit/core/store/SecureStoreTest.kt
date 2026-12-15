package dev.rd.kit.core.store

import java.io.File
import java.nio.file.Files
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.fail
import org.junit.Test

class SecureStoreTest {

    @Test
    fun roundTripAndTamperDetectionAndSensitiveExclusion() {
        val dir = Files.createTempDirectory("kit-secure-store").toFile()
        try {
            val store = SecureStore(dir, JvmAesGcmCipherEngine())
            store.putString("draft_shop", """{"name":"Ramesh"}""")
            assertEquals("""{"name":"Ramesh"}""", store.getString("draft_shop"))

            // Sensitive values are never persisted
            store.putString("aadhaar", "234567890124", sensitive = true)
            assertNull(store.getString("aadhaar"))
            val stripped = store.stripSensitive(
                values = mapOf("name" to "Ramesh", "aadhaar" to "234567890124"),
                sensitiveKeys = setOf("aadhaar"),
            )
            assertFalse("aadhaar" in stripped)

            // Tampering with encrypted file triggers TamperDetectedException
            val encFile = File(dir, "draft_shop.enc")
            val bytes = encFile.readBytes()
            bytes[bytes.size - 1] = (bytes[bytes.size - 1].toInt() xor 0xFF).toByte()
            encFile.writeBytes(bytes)

            try {
                store.getString("draft_shop")
                fail("Expected TamperDetectedException")
            } catch (_: TamperDetectedException) {
                // expected
            }
        } finally {
            dir.deleteRecursively()
        }
    }
}
