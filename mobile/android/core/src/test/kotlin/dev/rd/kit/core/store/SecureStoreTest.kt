package dev.rd.kit.core.store

import java.io.File
import java.io.IOException
import java.nio.file.Files
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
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

    @Test
    fun interruptedWriteKeepsTheOldValueAndLeavesNothingToRead() {
        val dir = Files.createTempDirectory("kit-secure-store").toFile()
        try {
            val cipher = JvmAesGcmCipherEngine()
            SecureStore(dir, cipher).putString("session", "old")
            val failing = SecureStore(dir, cipher) { out, bytes ->
                out.write(bytes, 0, bytes.size / 2)
                throw IOException("disk full")
            }

            try {
                failing.putString("session", "new")
                fail("Expected IOException")
            } catch (_: IOException) {
                // expected
            }

            assertEquals("old", SecureStore(dir, cipher).getString("session"))
            assertEquals(listOf("session.enc"), dir.list()!!.toList())

            // A killed process leaves its temp file behind; it is never read as data.
            File(dir, "other.enc.123.tmp").writeBytes(byteArrayOf(1, 2, 3))
            assertNull(SecureStore(dir, cipher).getString("other"))
        } finally {
            dir.deleteRecursively()
        }
    }

    @Test
    fun emptyFileIsTamperAndASetAsideEntryIsKeptAndNotRead() {
        val dir = Files.createTempDirectory("kit-secure-store").toFile()
        try {
            val store = SecureStore(dir, JvmAesGcmCipherEngine())
            File(dir, "session.enc").writeBytes(ByteArray(0))
            try {
                store.getString("session")
                fail("Expected TamperDetectedException")
            } catch (_: TamperDetectedException) {
                // expected
            }

            store.setAside("session")

            assertNull(store.getString("session"))
            assertTrue(store.hasSetAside("session"))
            store.markSetAsideSeen("session")
            assertFalse(store.hasSetAside("session"))
            assertEquals(1, dir.list()!!.size)
        } finally {
            dir.deleteRecursively()
        }
    }
}
