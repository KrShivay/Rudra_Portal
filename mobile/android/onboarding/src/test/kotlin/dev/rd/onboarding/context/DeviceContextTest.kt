package dev.rd.onboarding.context

import dev.rd.onboarding.OnboardingLogEvent
import dev.rd.onboarding.OnboardingLogger
import dev.rd.onboarding.bff.BffClient
import dev.rd.onboarding.bff.BffException
import dev.rd.onboarding.bff.BffFailure
import dev.rd.onboarding.bff.ChallengeDto
import dev.rd.onboarding.bff.EmailBody
import dev.rd.onboarding.bff.MobileChallengeDto
import dev.rd.onboarding.bff.ApiLocale
import dev.rd.onboarding.bff.StartBody
import dev.rd.onboarding.bff.bffJson
import java.util.concurrent.atomic.AtomicInteger
import kotlinx.coroutines.delay
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.double
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class DeviceContextTest {
    private val metadata = StaticDeviceMetadata(
        androidId = "abc_123-XYZ",
        installId = "11111111-2222-3333-4444-555555555555",
        manufacturer = "Samsung Electronics",
        model = "SM-A536E (5G)",
        packageName = "dev.rd.onboarding.demo",
        versionName = "1.0.0",
        versionCode = 1L,
        sdkVersion = "0.1.0",
        osRelease = "14",
        apiLevel = 34,
    )

    @Test
    fun headerFormattingAndPercentEncodingFollowContract() {
        val fix = GeoFix(
            latitude = 28.6139391,
            longitude = 77.2090234,
            accuracyM = 12,
            fixEpochMs = 1_764_675_600_000L,
            mock = false,
            precision = "precise",
        )
        val headers = DeviceContextFormatter.buildHeaders(
            device = DeviceInfoDto(metadata.androidId, metadata.installId, metadata.manufacturer, metadata.model),
            packageName = metadata.packageName,
            versionName = metadata.versionName,
            versionCode = metadata.versionCode,
            sdkVersion = metadata.sdkVersion,
            os = OsInfoDto("android", metadata.osRelease, metadata.apiLevel),
            network = NetworkInfoDto("wifi", "Jio 4G"),
            fix = fix,
            geocode = GeocodeInfoDto(line = "12 MG Road, New Delhi"),
        )

        assertEquals("abc_123-XYZ", headers[DeviceContextHeaders.DEVICE_ID])
        assertEquals("11111111-2222-3333-4444-555555555555", headers[DeviceContextHeaders.INSTALL_ID])
        assertEquals("dev.rd.onboarding.demo@1.0.0+1;sdk=0.1.0", headers[DeviceContextHeaders.APP])
        assertEquals("Samsung%20Electronics;SM-A536E%20%285G%29", headers[DeviceContextHeaders.DEVICE])
        assertEquals("android;14;34", headers[DeviceContextHeaders.OS])
        assertEquals("wifi;Jio%204G", headers[DeviceContextHeaders.NETWORK])
        assertEquals("28.613939;77.209023;12;1764675600000;0;precise", headers[DeviceContextHeaders.GEO])
        assertEquals("12%20MG%20Road%2C%20New%20Delhi", headers[DeviceContextHeaders.GEO_ADDRESS])
    }

    @Test
    fun deviceHeaderTruncatesTo200WithoutSplittingPercentEscape() {
        val longManufacturer = "A".repeat(120) + " "
        val longModel = "B".repeat(120) + " "
        val formatted = DeviceContextFormatter.formatDeviceHeader(longManufacturer, longModel)
        assertTrue(formatted.length <= 200)
        assertFalse(formatted.endsWith("%"))
        assertFalse(formatted.substringBefore(';').endsWith("%"))
        assertFalse(formatted.substringBefore(';').endsWith("%2"))
    }

    @Test
    fun geoAddressHeaderOmitsNullAndCapsDecodedLengthAt500() {
        assertNull(DeviceContextFormatter.formatGeoAddressHeader(null))
        assertNull(DeviceContextFormatter.formatGeoAddressHeader("   "))
        val encoded = DeviceContextFormatter.formatGeoAddressHeader("x".repeat(600))
        assertEquals(500, encoded?.length)
    }

    @Test
    fun staleFixRefreshesAfterTwoMinutesAndFallsBackToLastFixOnNull() = runTest {
        var clock = 1_000_000L
        val oldFix = GeoFix(28.6, 77.2, 20, clock - 60_000L, mock = false, precision = "approximate")
        val freshFix = GeoFix(28.7, 77.3, 10, clock + 130_000L, mock = true, precision = "precise")
        var returnFresh: GeoFix? = freshFix
        val refreshCalls = AtomicInteger(0)

        val provider = DefaultDeviceContextProvider(
            metadata = metadata,
            networkReader = { NetworkInfoDto("cellular", null) },
            locationSource = object : LocationSource {
                override suspend fun lastKnownFix() = oldFix
                override suspend fun requestFreshFix(): GeoFix? {
                    refreshCalls.incrementAndGet()
                    return returnFresh
                }
            },
            reverseGeocoder = object : ReverseGeocoder {
                override suspend fun reverseGeocode(latitude: Double, longitude: Double) = null
            },
            wallClockMillis = { clock },
        )

        // Not stale (60s <= 120s): uses oldFix without refreshing.
        val first = provider.snapshot()
        assertEquals(0, refreshCalls.get())
        assertFalse(first.isMockLocation)
        assertEquals("approximate", first.context.geo?.precision)

        // Stale (> 120s): refreshes and gets freshFix (mock = true).
        clock += 130_000L
        val second = provider.snapshot()
        assertEquals(1, refreshCalls.get())
        assertTrue(second.isMockLocation)
        assertEquals("precise", second.context.geo?.precision)
        assertTrue(second.headers[DeviceContextHeaders.GEO]!!.contains(";1;precise"))

        // If fresh returns null later, falls back to cached fix.
        clock += 200_000L
        returnFresh = null
        val third = provider.snapshot()
        assertEquals(2, refreshCalls.get())
        assertNotNull(third.context.geo)
        assertEquals(28.7, third.context.geo!!.latitude, 0.000001)

        // The next requests do not wait again right away; they send the same last fix.
        clock += 10_000L
        val fourth = provider.snapshot()
        assertEquals(2, refreshCalls.get())
        assertEquals(third.context.geo, fourth.context.geo)

        // A step that needs a fresh location still asks for one, and so does any request after the pause.
        provider.snapshot(forceFreshLocation = true)
        assertEquals(3, refreshCalls.get())
        clock += 30_000L
        provider.snapshot()
        assertEquals(4, refreshCalls.get())
    }

    @Test
    fun staleFixTimeoutFallsBackToLastKnownFix() = runTest {
        val clock = 500_000L
        val oldFix = GeoFix(28.6, 77.2, 15, clock - 150_000L, mock = false, precision = "precise")
        val provider = DefaultDeviceContextProvider(
            metadata = metadata,
            networkReader = { NetworkInfoDto("wifi", "Jio") },
            locationSource = object : LocationSource {
                override suspend fun lastKnownFix() = oldFix
                override suspend fun requestFreshFix(): GeoFix? {
                    delay(10_000L)
                    return null
                }
            },
            reverseGeocoder = object : ReverseGeocoder {
                override suspend fun reverseGeocode(latitude: Double, longitude: Double) = null
            },
            wallClockMillis = { clock },
        )
        val snap = provider.snapshot()
        assertEquals(28.6, snap.context.geo?.latitude ?: 0.0, 0.000001)
    }

    @Test
    fun geocodeCachesWithin100MetersAndHandlesUnavailableFallback() = runTest {
        var fix = GeoFix(28.613939, 77.209023, 10, 1_000_000L, mock = false, precision = "precise")
        val geocodeCalls = AtomicInteger(0)
        var geocodeResult: GeocodeInfoDto? = GeocodeInfoDto(
            line = "12 MG Road, New Delhi",
            locality = "New Delhi",
            state = "Delhi",
            pincode = "110001",
            country = "India",
        )
        val provider = DefaultDeviceContextProvider(
            metadata = metadata,
            networkReader = { NetworkInfoDto("wifi", "Jio") },
            locationSource = object : LocationSource {
                override suspend fun lastKnownFix() = fix
                override suspend fun requestFreshFix() = fix
            },
            reverseGeocoder = object : ReverseGeocoder {
                override suspend fun reverseGeocode(latitude: Double, longitude: Double): GeocodeInfoDto? {
                    geocodeCalls.incrementAndGet()
                    return geocodeResult
                }
            },
            wallClockMillis = { 1_000_000L },
        )

        val first = provider.snapshot()
        assertEquals(1, geocodeCalls.get())
        assertEquals("12 MG Road, New Delhi", first.context.geocode?.line)

        // Move ~11m (< 100m): should reuse cached geocode.
        fix = fix.copy(latitude = 28.614039)
        val second = provider.snapshot()
        assertEquals(1, geocodeCalls.get())
        assertEquals("12 MG Road, New Delhi", second.context.geocode?.line)

        // Move ~1.1km (> 100m) and Geocoder unavailable -> geocode null, X-Geo-Address omitted.
        fix = fix.copy(latitude = 28.624039)
        geocodeResult = null
        val third = provider.snapshot()
        assertEquals(2, geocodeCalls.get())
        assertNull(third.context.geocode)
        assertNull(third.headers[DeviceContextHeaders.GEO_ADDRESS])
    }

    @Test
    fun bffClientSendsHeadersOnAllRequestsAndContextOnlyOnJsonBodies() = runTest {
        val server = MockWebServer()
        server.start()
        try {
            val provider = fixedProvider(mock = false)
            val logs = mutableListOf<OnboardingLogEvent>()
            val client = BffClient(
                baseUrl = server.url("/").toString(),
                nowMillis = { 1_000L },
                allowInsecureForTests = true,
                logger = OnboardingLogger { logs += it },
                contextProvider = provider,
            )
            client.setToken("oa_test", 900)

            // 1. JSON POST -> gets headers AND body.context + parses policy.blockMockLocation = false
            server.enqueue(
                MockResponse().setBody(
                    """{"sessionId":"s1","challengeId":"c1","expiresIn":300,"sendsLeft":3,"policy":{"blockMockLocation":false}}""",
                ),
            )
            client.post(
                "sdk/onboarding/v1/sessions",
                StartBody.serializer(),
                StartBody("9876543210", "ABCDE1234F", ApiLocale.EN),
                MobileChallengeDto.serializer(),
                authorized = false,
            )
            assertFalse(client.blockMockLocation)
            val postReq = server.takeRequest()
            assertEquals("abc_123-XYZ", postReq.getHeader(DeviceContextHeaders.DEVICE_ID))
            assertEquals("11111111-2222-3333-4444-555555555555", postReq.getHeader(DeviceContextHeaders.INSTALL_ID))
            assertNotNull(postReq.getHeader(DeviceContextHeaders.GEO))
            val bodyJson = bffJson.parseToJsonElement(postReq.body.readUtf8()).jsonObject
            val ctx = bodyJson["context"]!!.jsonObject
            assertEquals("dev.rd.onboarding.demo", ctx["app"]!!.jsonObject["package"]!!.jsonPrimitive.content)
            assertEquals(34, ctx["os"]!!.jsonObject["apiLevel"]!!.jsonPrimitive.int)
            assertEquals(28.613939, ctx["geo"]!!.jsonObject["latitude"]!!.jsonPrimitive.double, 0.000001)
            assertFalse(ctx["geo"]!!.jsonObject["mock"]!!.jsonPrimitive.boolean)

            // 2. GET -> headers only, empty body
            server.enqueue(MockResponse().setBody("""{"challengeId":"c2","expiresIn":300,"sendsLeft":3}"""))
            client.get("sdk/onboarding/v1/application/status", ChallengeDto.serializer())
            val getReq = server.takeRequest()
            assertEquals("abc_123-XYZ", getReq.getHeader(DeviceContextHeaders.DEVICE_ID))
            assertEquals(0L, getReq.bodySize)

            // 3. Raw upload -> headers only, raw JPEG bytes untouched
            server.enqueue(MockResponse().setBody("""{"challengeId":"c3","expiresIn":300,"sendsLeft":3}"""))
            val rawBytes = byteArrayOf(0xFF.toByte(), 0xD8.toByte(), 0xFF.toByte())
            client.upload(
                "sdk/onboarding/v1/application/documents",
                mapOf("type" to "PAN", "expectedVersion" to "1"),
                "image/jpeg",
                rawBytes,
                ChallengeDto.serializer(),
            )
            val uploadReq = server.takeRequest()
            assertEquals("abc_123-XYZ", uploadReq.getHeader(DeviceContextHeaders.DEVICE_ID))
            assertTrue(rawBytes.contentEquals(uploadReq.body.readByteArray()))

            // 4. 403 MOCK_LOCATION_BLOCKED -> BffFailure.MOCK_LOCATION_BLOCKED
            server.enqueue(
                MockResponse().setResponseCode(403)
                    .setBody("""{"status":403,"code":"MOCK_LOCATION_BLOCKED","detail":"Mock location"}"""),
            )
            val err = runCatching {
                client.post(
                    "sdk/onboarding/v1/application/email-otp",
                    EmailBody.serializer(),
                    EmailBody("a@b.test"),
                    ChallengeDto.serializer(),
                )
            }.exceptionOrNull() as BffException
            assertEquals(BffFailure.MOCK_LOCATION_BLOCKED, err.failure)

            // Verify logger never receives context headers or PII
            assertTrue(logs.isNotEmpty())
            assertTrue(logs.none { it.toString().contains("abc_123") || it.toString().contains("28.613") })
        } finally {
            server.shutdown()
        }
    }

    @Test
    fun geocodeDropsNonLatinFieldsAndBuildsLineFromKeptFields() = runTest {
        val fix = GeoFix(28.613939, 77.209023, 12, 1_764_675_600_000L, mock = false, precision = "precise")
        val provider = DefaultDeviceContextProvider(
            metadata = metadata,
            networkReader = { NetworkInfoDto("wifi", "Jio") },
            locationSource = object : LocationSource {
                override suspend fun lastKnownFix() = fix
                override suspend fun requestFreshFix() = fix
            },
            reverseGeocoder = object : ReverseGeocoder {
                override suspend fun reverseGeocode(latitude: Double, longitude: Double) = GeocodeInfoDto(
                    line = "नई दिल्ली, 110001",
                    subLocality = "Connaught Place",
                    locality = "नई दिल्ली",
                    district = "New Delhi",
                    state = "Delhi",
                    pincode = "110001",
                    country = "India",
                )
            },
            wallClockMillis = { 1_764_675_600_000L },
        )

        val snap = provider.snapshot()
        val geo = snap.context.geocode
        assertNotNull(geo)
        assertNull(geo!!.locality)
        assertEquals("Connaught Place", geo.subLocality)
        assertEquals("New Delhi", geo.district)
        assertEquals("Delhi", geo.state)
        assertEquals("110001", geo.pincode)
        assertEquals("India", geo.country)
        assertEquals("Connaught Place, New Delhi, Delhi, 110001, India", geo.line)
        assertEquals(
            "Connaught%20Place%2C%20New%20Delhi%2C%20Delhi%2C%20110001%2C%20India",
            snap.headers[DeviceContextHeaders.GEO_ADDRESS],
        )
    }

    @Test
    fun allNonLatinGeocodeBecomesNullAndOmitsHeader() = runTest {
        val fix = GeoFix(28.613939, 77.209023, 12, 1_764_675_600_000L, mock = false, precision = "precise")
        val provider = DefaultDeviceContextProvider(
            metadata = metadata,
            networkReader = { NetworkInfoDto("wifi", "Jio") },
            locationSource = object : LocationSource {
                override suspend fun lastKnownFix() = fix
                override suspend fun requestFreshFix() = fix
            },
            reverseGeocoder = object : ReverseGeocoder {
                override suspend fun reverseGeocode(latitude: Double, longitude: Double) = GeocodeInfoDto(
                    line = "कनॉट प्लेस, नई दिल्ली",
                    locality = "नई दिल्ली",
                    state = "दिल्ली",
                )
            },
            wallClockMillis = { 1_764_675_600_000L },
        )

        val snap = provider.snapshot()
        assertNull(snap.context.geocode)
        assertNull(snap.headers[DeviceContextHeaders.GEO_ADDRESS])
    }

    @Test
    fun carrierDropsNonLatinAndControlCharsAndCapsAt200() = runTest {
        var currentCarrier: String? = "जियो"
        val provider = DefaultDeviceContextProvider(
            metadata = metadata,
            networkReader = { NetworkInfoDto("cellular", currentCarrier) },
            locationSource = object : LocationSource {
                override suspend fun lastKnownFix() = null
                override suspend fun requestFreshFix() = null
            },
            reverseGeocoder = object : ReverseGeocoder {
                override suspend fun reverseGeocode(latitude: Double, longitude: Double) = null
            },
            wallClockMillis = { 1_764_675_600_000L },
        )

        val nonLatinSnap = provider.snapshot()
        assertNull(nonLatinSnap.context.network.carrier)
        assertEquals("cellular;", nonLatinSnap.headers[DeviceContextHeaders.NETWORK])

        currentCarrier = "Jio\n4G"
        val controlSnap = provider.snapshot()
        assertNull(controlSnap.context.network.carrier)
        assertEquals("cellular;", controlSnap.headers[DeviceContextHeaders.NETWORK])

        currentCarrier = "A".repeat(250)
        val longSnap = provider.snapshot()
        assertEquals("A".repeat(200), longSnap.context.network.carrier)
        assertEquals("cellular;" + "A".repeat(200), longSnap.headers[DeviceContextHeaders.NETWORK])
    }

    private fun fixedProvider(mock: Boolean): DeviceContextProvider {
        val fix = GeoFix(28.613939, 77.209023, 12, 1_764_675_600_000L, mock = mock, precision = "precise")
        return DefaultDeviceContextProvider(
            metadata = metadata,
            networkReader = { NetworkInfoDto("wifi", "Jio") },
            locationSource = object : LocationSource {
                override suspend fun lastKnownFix() = fix
                override suspend fun requestFreshFix() = fix
            },
            reverseGeocoder = object : ReverseGeocoder {
                override suspend fun reverseGeocode(latitude: Double, longitude: Double) =
                    GeocodeInfoDto(line = "12 MG Road, New Delhi", country = "India")
            },
            wallClockMillis = { 1_764_675_600_000L },
        )
    }
}
