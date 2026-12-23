package dev.rd.kit.core.http

import java.io.File
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

class IntegrityInterceptorTest {
    private lateinit var server: MockWebServer

    @Before
    fun setUp() {
        server = MockWebServer().apply { start() }
    }

    @After
    fun tearDown() {
        server.shutdown()
    }

    @Serializable
    private data class VectorFile(val version: Int, val vectors: List<HashVector>)

    @Serializable
    private data class HashVector(
        val id: String,
        val method: String,
        val path: String,
        val idempotencyKey: String,
        val bodyUtf8: String,
        val xGeo: String,
        val bodySha256Hex: String,
        val canonical: String,
        val requestHash: String,
    )

    @Test
    fun requestHashMatchesSharedVectors() {
        val dir = System.getProperty("integrityVectorsDir")
            ?.let(::File)
            ?: File("../../packages/biometric/vectors")
        val file = File(dir, "integrity-request-hash-vectors.json")
        assertTrue("Missing shared vector file: ${file.absolutePath}", file.isFile)
        val parsed = Json { ignoreUnknownKeys = true }.decodeFromString(VectorFile.serializer(), file.readText())
        assertTrue(parsed.vectors.isNotEmpty())
        for (vec in parsed.vectors) {
            val bodyBytes = vec.bodyUtf8.toByteArray(Charsets.UTF_8)
            assertEquals("${vec.id} bodySha256Hex", vec.bodySha256Hex, sha256Hex(bodyBytes))
            assertEquals(
                "${vec.id} requestHash",
                vec.requestHash,
                computeIntegrityRequestHash(
                    method = vec.method,
                    pathWithoutQuery = vec.path,
                    idempotencyKey = vec.idempotencyKey,
                    bodyBytes = bodyBytes,
                    xGeo = vec.xGeo,
                ),
            )
        }
    }

    @Test
    fun interceptorAttachesXIntegrityOnlyWhenRequiredAndUsesFinalGeoAndIdempotencyHeaders() = runTest {
        server.enqueue(MockResponse().setResponseCode(200).setBody("{}"))
        server.enqueue(MockResponse().setResponseCode(200).setBody("{}"))
        server.enqueue(MockResponse().setResponseCode(200).setBody("{}"))

        val seenHashes = mutableListOf<String>()
        var nextResult: IntegrityTokenResult = IntegrityTokenResult.Token("tok-123")
        val source = object : IntegrityTokenSource {
            override fun token(requestHash: String): IntegrityTokenResult {
                seenHashes.add(requestHash)
                return nextResult
            }
        }
        val fix = GeoFix(19.076, 72.8777, 12, 1800000000000L, "precise", mock = false)
        val client = KitHttpClient(
            baseUrl = server.url("/").toString(),
            authProvider = { mapOf("Authorization" to "Bearer tok") },
            allowInsecureForTests = true,
            geoProvider = { fix },
            integrityTokenSource = source,
        )

        // 1. Non-integrity POST omits X-Integrity.
        client.postJson("/app/auth/v1/pin", """{"pin":"123456"}""", idempotencyKey = "k-0", requiresIntegrity = false)
        val req0 = server.takeRequest()
        assertNull(req0.getHeader("X-Integrity"))
        assertTrue(seenHashes.isEmpty())

        // 2. Integrity POST hashes method, path (without query), idempotency key, body, and X-Geo.
        val body = """{"amountPaise":50000,"vpa":"agent@upi","tpin":"123456"}"""
        val key = "11111111-1111-4111-8111-111111111111"
        client.postJson("/app/upi/v1/collections?foo=bar", body, idempotencyKey = key, requiresIntegrity = true)
        val req1 = server.takeRequest()
        assertEquals("tok-123", req1.getHeader("X-Integrity"))
        assertEquals("Jicq97ZnqfQbj5qgUWiJBBskDU2DaNJ4DQN2Ec_hD7Y", seenHashes.single())

        // 3. Unavailable result formats unavailable;<reason>.
        nextResult = IntegrityTokenResult.Unavailable("PLAY_SERVICES_NOT_FOUND")
        client.postJson("/app/upi/v1/collections", body, idempotencyKey = key, requiresIntegrity = true)
        val req2 = server.takeRequest()
        assertEquals("unavailable;PLAY_SERVICES_NOT_FOUND", req2.getHeader("X-Integrity"))
    }
}
