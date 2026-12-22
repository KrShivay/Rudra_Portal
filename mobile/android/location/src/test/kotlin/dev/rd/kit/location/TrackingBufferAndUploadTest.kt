package dev.rd.kit.location

import dev.rd.kit.core.store.SecureStore
import dev.rd.kit.core.store.StoreCipherEngine
import dev.rd.kit.location.tracking.LocationTrailStore
import dev.rd.kit.location.tracking.LocationTrailUploader
import dev.rd.kit.location.tracking.TrackingController
import dev.rd.kit.location.tracking.UploadOutcome
import dev.rd.kit.location.tracking.drainTrailBuffer
import java.io.File
import java.nio.file.Files
import java.security.SecureRandom
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

private class TestAesGcmCipherEngine(
    keyBytes: ByteArray = ByteArray(32).also { SecureRandom().nextBytes(it) },
) : StoreCipherEngine {
    private val key = SecretKeySpec(keyBytes, "AES")
    private val random = SecureRandom()

    override fun encrypt(aad: ByteArray, plaintext: ByteArray): ByteArray {
        val iv = ByteArray(12).also { random.nextBytes(it) }
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, key, GCMParameterSpec(128, iv))
        cipher.updateAAD(aad)
        val ciphertext = cipher.doFinal(plaintext)
        return ByteArray(1 + iv.size + ciphertext.size).apply {
            this[0] = iv.size.toByte()
            System.arraycopy(iv, 0, this, 1, iv.size)
            System.arraycopy(ciphertext, 0, this, 1 + iv.size, ciphertext.size)
        }
    }

    override fun decrypt(aad: ByteArray, payload: ByteArray): ByteArray {
        val ivLen = payload[0].toInt() and 0xFF
        val iv = payload.copyOfRange(1, 1 + ivLen)
        val ciphertext = payload.copyOfRange(1 + ivLen, payload.size)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, iv))
        cipher.updateAAD(aad)
        return cipher.doFinal(ciphertext)
    }
}

private class FakeTrailUploader(
    var nextOutcome: (List<TrackingPoint>) -> UploadOutcome = { UploadOutcome.Success },
) : LocationTrailUploader {
    val uploadedBatches = mutableListOf<List<TrackingPoint>>()

    override suspend fun upload(endpoint: String, points: List<TrackingPoint>): UploadOutcome {
        uploadedBatches.add(points)
        return nextOutcome(points)
    }
}

class TrackingBufferAndUploadTest {

    private val sharedEngine = TestAesGcmCipherEngine()

    private fun newStore(dir: File = Files.createTempDirectory("trail-store").toFile()): LocationTrailStore {
        return LocationTrailStore(SecureStore(dir, sharedEngine))
    }

    @Test
    fun trailStoreBuffersEncryptedPointsWithMonotonicSequence() {
        val dir = Files.createTempDirectory("trail-persist").toFile()
        val store1 = newStore(dir)
        val p1 = store1.append(28.61, 77.20, 12f, 1000L, "gps", false, "precise")
        val p2 = store1.append(28.62, 77.21, 14f, 2000L, "gps", false, "precise")
        assertEquals(1L, p1.sequence)
        assertEquals(2L, p2.sequence)

        // New store instance reading same encrypted directory
        val store2 = newStore(dir)
        assertEquals(2, store2.size())
        store2.acknowledgeUpTo(1L)
        assertEquals(1, store2.size())
        assertEquals(2L, store2.peekBatch(10).single().sequence)
    }

    @Test
    fun drainTrailBufferUploadsBatchesAndPreservesOnRetryableFailure() = runTest {
        val store = newStore()
        repeat(3) { idx ->
            store.append(28.6 + idx * 0.01, 77.2, 10f, 1000L + idx, "gps", false, "precise")
        }

        var calls = 0
        val uploader = FakeTrailUploader {
            calls++
            if (calls == 1) UploadOutcome.Success else UploadOutcome.RetryableFailure("offline")
        }

        val r1 = drainTrailBuffer(store, uploader, "/sdk/location/v1/trail", batchSize = 2)
        assertEquals(androidx.work.ListenableWorker.Result.retry(), r1)
        assertEquals(1, store.size())

        uploader.nextOutcome = { UploadOutcome.Success }
        val r2 = drainTrailBuffer(store, uploader, "/sdk/location/v1/trail", batchSize = 2)
        assertEquals(androidx.work.ListenableWorker.Result.success(), r2)
        assertEquals(0, store.size())
    }

    @Test
    fun workingWindowCheckRespectsConfiguredHours() {
        val config = TrackingConfig(windowStartHour = 8, windowStartMinute = 0, windowEndHour = 20, windowEndMinute = 0)
        assertTrue(TrackingController.isWithinWindow(config, 8, 0))
        assertTrue(TrackingController.isWithinWindow(config, 14, 30))
        assertTrue(TrackingController.isWithinWindow(config, 20, 0))
        assertFalse(TrackingController.isWithinWindow(config, 7, 59))
        assertFalse(TrackingController.isWithinWindow(config, 20, 1))
    }
}
