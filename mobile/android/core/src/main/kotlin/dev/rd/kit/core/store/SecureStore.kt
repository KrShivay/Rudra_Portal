package dev.rd.kit.core.store

import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.io.OutputStream
import java.security.GeneralSecurityException
import java.security.KeyStore
import java.security.SecureRandom
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

interface StoreCipherEngine {
    fun encrypt(aad: ByteArray, plaintext: ByteArray): ByteArray
    fun decrypt(aad: ByteArray, payload: ByteArray): ByteArray
}

/**
 * Android Keystore AES-256-GCM engine. Prepends a 12-byte random IV to the ciphertext+tag.
 */
internal class AndroidKeyStoreCipherEngine(
    private val keyAlias: String = DEFAULT_KEY_ALIAS,
) : StoreCipherEngine {

    private fun getOrCreateKey(): SecretKey {
        val ks = KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }
        val existing = ks.getKey(keyAlias, null) as? SecretKey
        if (existing != null) return existing

        val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, ANDROID_KEYSTORE)
        val spec = KeyGenParameterSpec.Builder(
            keyAlias,
            KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT,
        )
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .build()
        generator.init(spec)
        return generator.generateKey()
    }

    override fun encrypt(aad: ByteArray, plaintext: ByteArray): ByteArray {
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.ENCRYPT_MODE, getOrCreateKey())
        cipher.updateAAD(aad)
        val iv = cipher.iv
        val ciphertext = cipher.doFinal(plaintext)
        return ByteArray(1 + iv.size + ciphertext.size).apply {
            this[0] = iv.size.toByte()
            System.arraycopy(iv, 0, this, 1, iv.size)
            System.arraycopy(ciphertext, 0, this, 1 + iv.size, ciphertext.size)
        }
    }

    override fun decrypt(aad: ByteArray, payload: ByteArray): ByteArray {
        if (payload.size < 2) throw GeneralSecurityException("Corrupt encrypted payload")
        val ivLen = payload[0].toInt() and 0xFF
        if (ivLen < 12 || payload.size <= 1 + ivLen) {
            throw GeneralSecurityException("Invalid IV length")
        }
        val iv = payload.copyOfRange(1, 1 + ivLen)
        val ciphertext = payload.copyOfRange(1 + ivLen, payload.size)
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.DECRYPT_MODE, getOrCreateKey(), GCMParameterSpec(TAG_BITS, iv))
        cipher.updateAAD(aad)
        return cipher.doFinal(ciphertext)
    }

    companion object {
        private const val ANDROID_KEYSTORE = "AndroidKeyStore"
        private const val DEFAULT_KEY_ALIAS = "dev.rd.kit.core.secure_store"
        private const val TRANSFORMATION = "AES/GCM/NoPadding"
        private const val TAG_BITS = 128
    }
}

/**
 * Pure JVM AES-256-GCM engine for unit tests where AndroidKeyStore is unavailable.
 */
internal class JvmAesGcmCipherEngine(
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
        if (payload.size < 2) throw GeneralSecurityException("Corrupt encrypted payload")
        val ivLen = payload[0].toInt() and 0xFF
        if (ivLen < 12 || payload.size <= 1 + ivLen) {
            throw GeneralSecurityException("Invalid IV length")
        }
        val iv = payload.copyOfRange(1, 1 + ivLen)
        val ciphertext = payload.copyOfRange(1 + ivLen, payload.size)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, iv))
        cipher.updateAAD(aad)
        return cipher.doFinal(ciphertext)
    }
}

class TamperDetectedException(message: String, cause: Throwable? = null) :
    GeneralSecurityException(message, cause)

/**
 * Encrypted file store backed by Android Keystore AES-256-GCM.
 *
 * `sensitive` values are never persisted: passing `sensitive = true` or including a key in
 * `sensitiveKeys` skips persistence and deletes any prior stored entry for that key.
 */
class SecureStore internal constructor(
    private val directory: File,
    private val cipherEngine: StoreCipherEngine,
    private val write: (OutputStream, ByteArray) -> Unit,
) {
    constructor(
        directory: File,
        cipherEngine: StoreCipherEngine = AndroidKeyStoreCipherEngine(),
    ) : this(directory, cipherEngine, { out, bytes -> out.write(bytes) })

    fun putString(key: String, value: String, sensitive: Boolean = false) {
        if (sensitive) {
            remove(key)
            return
        }
        directory.mkdirs()
        val file = fileFor(key)
        val encrypted = cipherEngine.encrypt(key.toByteArray(Charsets.UTF_8), value.toByteArray(Charsets.UTF_8))
        // Write beside the old file and rename over it, so an interrupted write keeps the old value.
        // Only `.enc` files are ever read, so a temp file left by a killed process is ignored.
        val temp = File.createTempFile("${file.name}.", ".tmp", directory)
        try {
            FileOutputStream(temp).use {
                write(it, encrypted)
                it.fd.sync()
            }
            if (!temp.renameTo(file)) throw IOException("Could not replace a stored entry")
        } finally {
            temp.delete()
        }
    }

    fun getString(key: String): String? {
        val file = fileFor(key)
        if (!file.isFile) return null
        val bytes = file.readBytes()
        return try {
            val plain = cipherEngine.decrypt(key.toByteArray(Charsets.UTF_8), bytes)
            String(plain, Charsets.UTF_8)
        } catch (e: GeneralSecurityException) {
            throw TamperDetectedException("Tamper or corruption detected for key '$key'", e)
        }
    }

    fun stripSensitive(values: Map<String, String>, sensitiveKeys: Set<String>): Map<String, String> =
        values.filterKeys { it !in sensitiveKeys }

    fun remove(key: String) {
        val file = fileFor(key)
        if (file.exists()) file.delete()
    }

    /** Renames a damaged entry: kept for support, never read as data again. */
    fun setAside(key: String) {
        val file = fileFor(key)
        if (file.isFile) file.renameTo(File(directory, "${file.name}$SET_ASIDE${System.currentTimeMillis()}"))
    }

    /** True while an entry set aside has not been reported through [markSetAsideSeen]. */
    fun hasSetAside(key: String): Boolean = setAsideFiles(key).isNotEmpty()

    fun markSetAsideSeen(key: String) {
        setAsideFiles(key).forEach { it.renameTo(File(directory, it.name.replace(SET_ASIDE, SEEN))) }
    }

    private fun setAsideFiles(key: String): List<File> {
        val prefix = fileFor(key).name + SET_ASIDE
        return directory.listFiles()?.filter { it.name.startsWith(prefix) }.orEmpty()
    }

    fun clear() {
        directory.listFiles()?.forEach { it.delete() }
    }

    private fun fileFor(key: String): File {
        val safeName = key.replace(Regex("[^a-zA-Z0-9._-]"), "_")
        return File(directory, "$safeName.enc")
    }

    private companion object {
        const val SET_ASIDE = ".damaged-"
        const val SEEN = ".seen-"
    }
}
