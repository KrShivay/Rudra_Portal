package dev.rd.kit.core.http

import kotlinx.coroutines.test.runTest
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

class KitHttpClientMultipartTest {
    private lateinit var server: MockWebServer

    @Before
    fun setUp() {
        server = MockWebServer().apply { start() }
    }

    @After
    fun tearDown() {
        server.shutdown()
    }

    @Test
    fun sendMultipartIncludesFieldsFilesAndIdempotencyKey() = runTest {
        server.enqueue(MockResponse().setResponseCode(200).setBody("""{"fileRef":"f_123"}"""))
        val client = KitHttpClient(
            baseUrl = server.url("/").toString(),
            authProvider = { mapOf("Authorization" to "Bearer tok-1") },
            allowInsecureForTests = true,
        )

        val resp = client.sendMultipart(
            method = "POST",
            pathOrUrl = ApiPaths.FILES_UPLOAD,
            fields = mapOf("tag" to "shop"),
            files = listOf(
                KitHttpClient.MultipartFilePart(
                    fieldName = "file",
                    fileName = "shop.jpg",
                    bytes = byteArrayOf(1, 2, 3, 4),
                    contentType = "image/jpeg",
                ),
            ),
            idempotencyKey = "idem-mp-1",
        )

        assertEquals(200, resp.status)
        val recorded = server.takeRequest()
        assertEquals("POST", recorded.method)
        assertEquals("/sdk/files/v1", recorded.path)
        assertEquals("idem-mp-1", recorded.getHeader("Idempotency-Key"))
        assertNotNull(recorded.getHeader("X-Request-ID"))
        assertEquals("Bearer tok-1", recorded.getHeader("Authorization"))
        val contentType = recorded.getHeader("Content-Type") ?: ""
        assertTrue(contentType.startsWith("multipart/form-data"))
        val body = recorded.body.readUtf8()
        assertTrue(body.contains("name=\"tag\""))
        assertTrue(body.contains("shop"))
        assertTrue(body.contains("filename=\"shop.jpg\""))
    }
}
