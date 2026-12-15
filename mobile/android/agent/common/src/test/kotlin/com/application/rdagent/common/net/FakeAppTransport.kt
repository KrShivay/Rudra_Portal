package com.application.rdagent.common.net

import dev.rd.kit.core.http.RawHttpResponse
import dev.rd.kit.core.store.SecureStore
import dev.rd.kit.core.store.StoreCipherEngine
import java.io.File

internal class FakeAppTransport(
    private val reply: suspend (Request) -> RawHttpResponse,
) : AppTransport {
    class Request(
        val method: String,
        val path: String,
        val body: String?,
        val key: String?,
        val requiresAuth: Boolean,
        val headers: Map<String, String>,
    )

    val calls = mutableListOf<Request>()

    override suspend fun get(pathOrUrl: String, requiresAuth: Boolean, headers: Map<String, String>) =
        send(Request("GET", pathOrUrl, null, null, requiresAuth, headers))

    override suspend fun postJson(
        pathOrUrl: String,
        jsonBody: String,
        idempotencyKey: String?,
        requiresAuth: Boolean,
        headers: Map<String, String>,
    ) = send(Request("POST", pathOrUrl, jsonBody, idempotencyKey, requiresAuth, headers))

    override suspend fun putJson(
        pathOrUrl: String,
        jsonBody: String,
        idempotencyKey: String?,
        requiresAuth: Boolean,
        headers: Map<String, String>,
    ) = send(Request("PUT", pathOrUrl, jsonBody, idempotencyKey, requiresAuth, headers))

    override suspend fun delete(
        pathOrUrl: String,
        idempotencyKey: String?,
        requiresAuth: Boolean,
        headers: Map<String, String>,
    ) = send(Request("DELETE", pathOrUrl, null, idempotencyKey, requiresAuth, headers))

    override suspend fun deleteJson(
        pathOrUrl: String,
        jsonBody: String,
        idempotencyKey: String?,
        requiresAuth: Boolean,
        headers: Map<String, String>,
    ) = send(Request("DELETE", pathOrUrl, jsonBody, idempotencyKey, requiresAuth, headers))

    private suspend fun send(request: Request): RawHttpResponse {
        calls += request
        return reply(request)
    }
}

internal fun response(body: String, status: Int = 200, requestId: String = "http-ref") =
    RawHttpResponse(status, body.toByteArray(Charsets.UTF_8), null, requestId, 0)

internal fun testStore(path: File) = SecureStore(path, object : StoreCipherEngine {
    override fun encrypt(aad: ByteArray, plaintext: ByteArray): ByteArray = plaintext.copyOf()
    override fun decrypt(aad: ByteArray, payload: ByteArray): ByteArray = payload.copyOf()
})

