package com.application.rdsales

import dev.rd.kit.core.store.SecureStore
import java.io.File
import java.util.Base64
import java.util.UUID

/**
 * Stores captured selfies and shop photos encrypted at rest inside [SecureStore]
 * (AES-GCM per key) so plain image files never sit on disk waiting for retry or upload.
 * Keys are scoped to the employee ID so one employee can never read or delete another's media.
 */
class SalesEncryptedMediaStore(
    private val secureStore: SecureStore,
    private val encodeBase64: (ByteArray) -> String = { Base64.getEncoder().encodeToString(it) },
    private val decodeBase64: (String) -> ByteArray = { Base64.getDecoder().decode(it) },
    private val newId: () -> String = { UUID.randomUUID().toString() },
) {
    /**
     * Encrypts [bytes] under a fresh per-employee key and returns that key.
     */
    fun putBytes(employeeId: String, bytes: ByteArray): String {
        val key = keyFor(employeeId, newId())
        secureStore.putString(key, encodeBase64(bytes))
        return key
    }

    /**
     * Reads [sourcePath], encrypts its bytes into [SecureStore], and always deletes [sourcePath]
     * afterwards (whether reading succeeds or not). Returns null if the file was missing/empty.
     */
    fun ingestAndDeleteFile(
        employeeId: String,
        sourcePath: String,
        readFile: (String) -> ByteArray? = { path ->
            runCatching { File(path).takeIf { it.isFile }?.readBytes() }.getOrNull()
        },
        deleteFile: (String) -> Unit = { path ->
            runCatching { File(path).takeIf { it.exists() }?.delete() }
        },
    ): String? {
        return try {
            val bytes = readFile(sourcePath) ?: return null
            if (bytes.isEmpty()) return null
            putBytes(employeeId, bytes)
        } finally {
            deleteFile(sourcePath)
        }
    }

    fun getBytes(employeeId: String, mediaKey: String): ByteArray? {
        if (employeeId.isBlank() || mediaKey.isBlank()) return null
        if (!belongsToEmployee(employeeId, mediaKey)) return null
        val encoded = runCatching { secureStore.getString(mediaKey) }.getOrNull() ?: return null
        return runCatching { decodeBase64(encoded) }.getOrNull()
    }

    fun delete(employeeId: String, mediaKey: String?) {
        if (employeeId.isBlank() || mediaKey.isNullOrBlank()) return
        if (!belongsToEmployee(employeeId, mediaKey)) return
        secureStore.remove(mediaKey)
    }

    private fun belongsToEmployee(employeeId: String, mediaKey: String): Boolean =
        mediaKey.startsWith(prefixFor(employeeId))

    private fun prefixFor(employeeId: String): String =
        "sales_media_${employeeId.replace(Regex("[^a-zA-Z0-9._-]"), "_")}_"

    private fun keyFor(employeeId: String, id: String): String = prefixFor(employeeId) + id
}
