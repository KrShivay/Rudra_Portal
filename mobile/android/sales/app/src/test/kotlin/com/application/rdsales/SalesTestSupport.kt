package com.application.rdsales

import dev.rd.kit.core.http.RawHttpResponse
import dev.rd.kit.core.store.SecureStore
import dev.rd.kit.core.store.StoreCipherEngine
import dev.rd.session.DeviceKeys
import dev.rd.session.SessionTransport
import java.io.File
import java.security.KeyPair
import java.security.KeyPairGenerator
import java.security.Signature
import java.security.spec.ECGenParameterSpec
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

internal class RecordingFieldTransport(
    private val handler: suspend (RecordedCall) -> RawHttpResponse,
) : SessionTransport {
    data class RecordedCall(
        val method: String,
        val path: String,
        val body: String? = null,
        val headers: Map<String, String> = emptyMap(),
    )

    val calls = mutableListOf<RecordedCall>()

    override suspend fun get(pathOrUrl: String, requiresAuth: Boolean, headers: Map<String, String>): RawHttpResponse {
        val call = RecordedCall("GET", pathOrUrl, null, headers)
        calls += call
        return handler(call)
    }

    override suspend fun postJson(
        pathOrUrl: String,
        jsonBody: String,
        idempotencyKey: String?,
        requiresAuth: Boolean,
        headers: Map<String, String>,
    ): RawHttpResponse {
        val call = RecordedCall("POST", pathOrUrl, jsonBody, headers)
        calls += call
        return handler(call)
    }

    override suspend fun putJson(
        pathOrUrl: String,
        jsonBody: String,
        idempotencyKey: String?,
        requiresAuth: Boolean,
        headers: Map<String, String>,
    ): RawHttpResponse {
        val call = RecordedCall("PUT", pathOrUrl, jsonBody, headers)
        calls += call
        return handler(call)
    }

    override suspend fun delete(
        pathOrUrl: String,
        idempotencyKey: String?,
        requiresAuth: Boolean,
        headers: Map<String, String>,
    ): RawHttpResponse {
        val call = RecordedCall("DELETE", pathOrUrl, null, headers)
        calls += call
        return handler(call)
    }
}

internal fun okResponse(body: String, requestId: String = "req-1") = RawHttpResponse(
    status = 200,
    body = body.toByteArray(Charsets.UTF_8),
    etag = null,
    requestId = requestId,
    durationMs = 0L,
)

internal fun problemResponse(status: Int, code: String, detail: String, requestId: String = "req-err") = RawHttpResponse(
    status = status,
    body = """{"status":$status,"code":"$code","detail":"$detail","requestId":"$requestId"}""".toByteArray(Charsets.UTF_8),
    etag = null,
    requestId = requestId,
    durationMs = 0L,
)

internal class JvmSalesKeys : DeviceKeys {
    private val keyPair: KeyPair = KeyPairGenerator.getInstance("EC").apply {
        initialize(ECGenParameterSpec("secp256r1"))
    }.generateKeyPair()

    override fun devicePublicKeySpki(): String = Base64.getEncoder().encodeToString(keyPair.public.encoded)

    override fun signWithDeviceKey(data: ByteArray): ByteArray =
        Signature.getInstance("SHA256withECDSA").run {
            initSign(keyPair.private)
            update(data)
            sign()
        }

    fun verify(message: String, signatureBase64: String): Boolean =
        Signature.getInstance("SHA256withECDSA").run {
            initVerify(keyPair.public)
            update(message.toByteArray(Charsets.UTF_8))
            verify(Base64.getDecoder().decode(signatureBase64))
        }

    override fun biometricPublicKeySpki(): String = ""
    override fun biometricSignature(): Signature = error("No biometric in sales")
    override fun deleteBiometricKey() {}
    override fun resetDeviceKey() {}
}

internal fun testSecureStore(dir: File): SecureStore = SecureStore(dir, TestAesGcm)

private object TestAesGcm : StoreCipherEngine {
    private val key = SecretKeySpec(ByteArray(32) { 5 }, "AES")

    override fun encrypt(aad: ByteArray, plaintext: ByteArray): ByteArray {
        val iv = ByteArray(12) { 2 }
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
