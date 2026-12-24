package dev.rd.kit.core.http

import kotlinx.coroutines.test.runTest
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Before
import org.junit.Test

class GeoHeaderInterceptorTest {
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
    fun formatGeoHeaderFormatsCoordinatesAccuracyAndMockFlag() {
        assertEquals(
            "12.9716,77.594601,19,1700000000123,precise,real",
            formatGeoHeader(
                GeoFix(
                    latitude = 12.9716004,
                    longitude = 77.5946009,
                    accuracyM = 19,
                    fixAtEpochMs = 1700000000123L,
                    precision = "precise",
                    mock = false,
                ),
            ),
        )
        assertEquals(
            "0,77.5,0,1700000000000,approximate,mock",
            formatGeoHeader(
                GeoFix(
                    latitude = -0.0,
                    longitude = 77.5,
                    accuracyM = -4,
                    fixAtEpochMs = 1700000000000L,
                    precision = "approximate",
                    mock = true,
                ),
            ),
        )
    }

    @Test
    fun interceptorAttachesXGeoWhenFixExistsAndOmitsWhenNullWithoutLogging() = runTest {
        server.enqueue(MockResponse().setResponseCode(200).setBody("{}"))
        server.enqueue(MockResponse().setResponseCode(200).setBody("{}"))

        var currentFix: GeoFix? = null
        val logs = mutableListOf<KitLogEvent>()
        val client = KitHttpClient(
            baseUrl = server.url("/").toString(),
            authProvider = { mapOf("Authorization" to "Bearer tok") },
            logger = { logs.add(it) },
            allowInsecureForTests = true,
            geoProvider = { currentFix },
        )

        client.get("/portal/auth/v1/me")
        assertNull(server.takeRequest().getHeader("X-Geo"))

        currentFix = GeoFix(12.9716, 77.5946, 15, 1700000000000L, "precise", mock = true)
        client.get("/portal/auth/v1/me")
        assertEquals(
            "12.9716,77.5946,15,1700000000000,precise,mock",
            server.takeRequest().getHeader("X-Geo"),
        )
        assertFalse(logs.joinToString("\n").contains("12.9716"))
    }
}
