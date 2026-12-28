package dev.rd.kit.core.http

import dev.rd.kit.core.KitError
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.test.runTest
import okhttp3.OkHttpClient
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.SocketPolicy
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Before
import org.junit.Test

class KitHttpClientTest {
    private lateinit var serverA: MockWebServer
    private lateinit var serverB: MockWebServer

    @Before
    fun setUp() {
        serverA = MockWebServer().apply { start() }
        serverB = MockWebServer().apply { start() }
    }

    @After
    fun tearDown() {
        serverA.shutdown()
        serverB.shutdown()
    }

    @Test
    fun session401CarriesMethodRouteAndReason() = runTest {
        serverA.enqueue(
            MockResponse().setResponseCode(401).setBody("""{"code":"SESSION_EXPIRED","reason":"REVOKED"}"""),
        )
        val client = KitHttpClient(
            baseUrl = serverA.url("/").toString(),
            authProvider = { mapOf("Authorization" to "Bearer t") },
            allowInsecureForTests = true,
        )
        try {
            client.postJson("/app/otp/123456/verify", "{}")
            fail("Expected SessionExpired")
        } catch (e: KitError.SessionExpired) {
            assertEquals("POST", e.method)
            assertEquals("/app/otp/:id/verify", e.route)
            assertEquals("REVOKED", e.reason)
        }
    }

    @Test
    fun sendsRequiredHeadersAndRedactsLogs() = runTest {
        serverA.enqueue(
            MockResponse()
                .setResponseCode(200)
                .setHeader("X-Request-ID", "srv-req-1")
                .setBody("""{"ok":true,"secretField":"SENSITIVE_VALUE_123"}"""),
        )
        val logs = mutableListOf<KitLogEvent>()
        val client = KitHttpClient(
            baseUrl = serverA.url("/").toString(),
            authProvider = { mapOf("Authorization" to "Bearer secret-token-xyz") },
            localeProvider = { "hi" },
            deviceContextProvider = object : DeviceContextProvider {
                override fun headers(): Map<String, String> =
                    mapOf("X-Device-Id" to "dev-1", "X-Install-Id" to "inst-1")
            },
            logger = { logs.add(it) },
            allowInsecureForTests = true,
        )

        val response = client.postJson(
            pathOrUrl = ApiPaths.formSubmit("shop_visit"),
            jsonBody = """{"pan":"ABCDE1234F"}""",
        )
        assertEquals(200, response.status)

        val recorded = serverA.takeRequest()
        assertEquals("POST", recorded.method)
        assertEquals("/sdk/forms/v1/submissions/shop_visit", recorded.path)
        assertEquals("Bearer secret-token-xyz", recorded.getHeader("Authorization"))
        assertEquals("hi", recorded.getHeader("Accept-Language"))
        assertEquals("dev-1", recorded.getHeader("X-Device-Id"))
        assertEquals("inst-1", recorded.getHeader("X-Install-Id"))
        assertNotNull(recorded.getHeader("X-Request-ID"))
        assertNotNull(recorded.getHeader("Idempotency-Key"))

        assertEquals(1, logs.size)
        val logStr = logs.single().toString()
        assertFalse(logStr.contains("ABCDE1234F"))
        assertFalse(logStr.contains("SENSITIVE_VALUE_123"))
        assertFalse(logStr.contains("secret-token-xyz"))
        assertEquals(ApiPaths.FORM_SUBMIT, logs.single().routeTemplate)
    }

    @Test
    fun sendsDefaultHeadersOnReadsAndWrites() = runTest {
        repeat(2) { serverA.enqueue(MockResponse().setBody("{}")) }
        val client = KitHttpClient(
            baseUrl = serverA.url("/").toString(),
            allowInsecureForTests = true,
            defaultHeaders = mapOf("X-App-Version-Code" to "7"),
        )

        client.get("/app/read", requiresAuth = false)
        client.postJson("/app/write", "{}", requiresAuth = false)

        repeat(2) { assertEquals("7", serverA.takeRequest().getHeader("X-App-Version-Code")) }
    }

    @Test
    fun refusesHttpWhenAllowInsecureIsFalse() = runTest {
        val client = KitHttpClient(
            baseUrl = "https://sdk.example.invalid",
            allowInsecureForTests = false,
        )
        try {
            client.get("http://sdk.example.invalid/sdk/config/v1/brand", requiresAuth = false)
            fail("Expected OriginNotAllowed for HTTP URL")
        } catch (e: KitError.OriginNotAllowed) {
            assertEquals("ORIGIN_NOT_ALLOWED", e.code)
        }
    }

    @Test
    fun refusesRedirects() = runTest {
        serverA.enqueue(
            MockResponse()
                .setResponseCode(302)
                .setHeader("Location", "https://evil.example/steal"),
        )
        val client = KitHttpClient(
            baseUrl = serverA.url("/").toString(),
            allowInsecureForTests = true,
        )
        try {
            client.get(ApiPaths.CONFIG_BRAND, requiresAuth = false)
            fail("Expected Server error for 302 redirect")
        } catch (e: KitError.Server) {
            assertEquals("REDIRECT_NOT_ALLOWED", e.code)
            assertEquals(302, e.status)
        }
    }

    @Test
    fun enforcesOriginAllowlistAndPerOriginAuth() = runTest {
        serverA.enqueue(MockResponse().setResponseCode(200).setBody("{}"))
        serverB.enqueue(MockResponse().setResponseCode(200).setBody("{}"))

        val originA = KitHttpClient.originOf(serverA.url("/"))
        val originB = KitHttpClient.originOf(serverB.url("/"))

        val client = KitHttpClient(
            baseUrl = serverA.url("/").toString(),
            allowedOrigins = setOf(originA, originB),
            authProvider = { origin ->
                when (origin) {
                    originA -> mapOf("Authorization" to "Bearer token-A")
                    originB -> mapOf("X-Sfrta-Auth" to "token-B")
                    else -> null
                }
            },
            allowInsecureForTests = true,
        )

        client.get(ApiPaths.CONFIG_JOURNEYS)
        assertEquals("Bearer token-A", serverA.takeRequest().getHeader("Authorization"))

        client.get("${serverB.url("/custom/submit")}")
        assertEquals("token-B", serverB.takeRequest().getHeader("X-Sfrta-Auth"))

        try {
            client.get("https://not-allowed.example/api")
            fail("Expected OriginNotAllowed")
        } catch (e: KitError.OriginNotAllowed) {
            assertEquals("https://not-allowed.example", e.origin)
        }
    }

    @Test
    fun nullAuthReturnsWaitingState() = runTest {
        val client = KitHttpClient(
            baseUrl = serverA.url("/").toString(),
            authProvider = { null },
            allowInsecureForTests = true,
        )
        try {
            client.get(ApiPaths.CONFIG_JOURNEYS, requiresAuth = true)
            fail("Expected SessionExpired(waitingForAuth = true)")
        } catch (e: KitError.SessionExpired) {
            assertTrue(e.waitingForAuth)
            assertEquals("WAITING_FOR_SIGN_IN", e.code)
        }
    }

    @Test
    fun mapsAllKitErrorTypes() = runTest {
        val shortTimeoutOkHttp = OkHttpClient.Builder()
            .readTimeout(200, TimeUnit.MILLISECONDS)
            .followRedirects(false)
            .followSslRedirects(false)
            .build()

        val client = KitHttpClient(
            baseUrl = serverA.url("/").toString(),
            authProvider = { mapOf("Authorization" to "Bearer t") },
            allowInsecureForTests = true,
            httpClient = shortTimeoutOkHttp,
        )

        // 401 -> SessionExpired
        serverA.enqueue(MockResponse().setResponseCode(401).setBody("""{"code":"UNAUTHORIZED"}"""))
        try {
            client.get(ApiPaths.CONFIG_JOURNEYS)
            fail("Expected SessionExpired")
        } catch (e: KitError.SessionExpired) {
            assertFalse(e.waitingForAuth)
        }

        // 422 -> Validation
        serverA.enqueue(
            MockResponse().setResponseCode(422).setBody(
                """{"code":"VALIDATION_ERROR","detail":"Fix fields","fields":{"mobile":["Invalid mobile"]}}""",
            ),
        )
        try {
            client.postJson(ApiPaths.formSubmit("visit"), "{}")
            fail("Expected Validation")
        } catch (e: KitError.Validation) {
            assertEquals(listOf("Invalid mobile"), e.fields["mobile"])
        }

        // 429 -> RateLimited
        serverA.enqueue(
            MockResponse().setResponseCode(429).setHeader("Retry-After", "45").setBody("""{"code":"RATE_LIMITED"}"""),
        )
        try {
            client.get(ApiPaths.CONFIG_JOURNEYS)
            fail("Expected RateLimited")
        } catch (e: KitError.RateLimited) {
            assertEquals(45, e.retryAfterSeconds)
        }

        // 503 -> Server
        serverA.enqueue(
            MockResponse().setResponseCode(503).setBody(
                """{"code":"CORE_DOWN","detail":"Service busy","requestId":"req-503"}""",
            ),
        )
        try {
            client.get(ApiPaths.CONFIG_JOURNEYS)
            fail("Expected Server")
        } catch (e: KitError.Server) {
            assertEquals("CORE_DOWN", e.code)
            assertEquals("Service busy", e.message)
            assertEquals("req-503", e.requestId)
            assertEquals(503, e.status)
        }

        // Timeout
        serverA.enqueue(MockResponse().setSocketPolicy(SocketPolicy.NO_RESPONSE))
        try {
            client.get(ApiPaths.CONFIG_JOURNEYS)
            fail("Expected Timeout")
        } catch (_: KitError.Timeout) {
            // expected
        }

        // Network disconnect
        serverA.enqueue(MockResponse().setSocketPolicy(SocketPolicy.DISCONNECT_AT_START))
        try {
            client.get(ApiPaths.CONFIG_JOURNEYS)
            fail("Expected Network")
        } catch (_: KitError.Network) {
            // expected
        }
    }

    @Test
    fun acceptLanguageFollowsLocaleProviderChanges() = runTest {
        var currentLanguage = "en"
        serverA.enqueue(MockResponse().setResponseCode(200).setBody("""{"ok":true}"""))
        serverA.enqueue(MockResponse().setResponseCode(200).setBody("""{"ok":true}"""))
        val client = KitHttpClient(
            baseUrl = serverA.url("/").toString(),
            authProvider = { mapOf("Authorization" to "Bearer test-token") },
            localeProvider = { currentLanguage },
            allowInsecureForTests = true,
        )

        client.get(ApiPaths.CONFIG_JOURNEYS)
        assertEquals("en", serverA.takeRequest().getHeader("Accept-Language"))

        currentLanguage = "hi"
        client.get(ApiPaths.CONFIG_JOURNEYS)
        assertEquals("hi", serverA.takeRequest().getHeader("Accept-Language"))
    }
}
