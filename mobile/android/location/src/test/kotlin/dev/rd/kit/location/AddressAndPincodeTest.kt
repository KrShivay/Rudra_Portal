package dev.rd.kit.location

import kotlinx.coroutines.delay
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

private class FakeGeocoderBackend(
    var present: Boolean = true,
    var networkAvailable: Boolean = true,
    var delayMs: Long = 0L,
    var handler: (Double, Double) -> List<AddressResult> = { _, _ -> emptyList() },
) : GeocoderBackend {
    var callCount = 0
    override fun isPresent(): Boolean = present
    override fun isNetworkAvailable(): Boolean = networkAvailable
    override suspend fun getFromLocation(lat: Double, lon: Double, maxResults: Int): List<AddressResult> {
        callCount++
        if (delayMs > 0) delay(delayMs)
        return handler(lat, lon).take(maxResults)
    }
}

class AddressAndPincodeTest {

    @Before
    fun resetCache() {
        AddressResolver.clearCache()
    }

    @Test
    fun indianStatesNormalizesAliases() {
        assertEquals("Odisha", IndianStates.normalize("Orissa"))
        assertEquals("Puducherry", IndianStates.normalize("pondicherry"))
        assertEquals("Delhi", IndianStates.normalize("NCT of Delhi"))
        assertEquals(36, IndianStates.all.size)
    }

    @Test
    fun resolveUses100mCacheAndNormalizesState() = runTest {
        val backend = FakeGeocoderBackend { lat, lon ->
            listOf(
                AddressResult(
                    line = "Connaught Place, New Delhi",
                    city = "New Delhi",
                    state = IndianStates.normalize("NCT of Delhi"),
                    pincode = "110001",
                    lat = lat,
                    lon = lon,
                ),
            )
        }
        val first = AddressResolver.resolve(28.6315, 77.2167, backend)
        assertTrue(first is AddressResolution.Resolved)
        assertFalse((first as AddressResolution.Resolved).fromCache)
        assertEquals("Delhi", first.address.state)

        // ~10m away should hit cache without calling backend again
        val second = AddressResolver.resolve(28.63155, 77.21675, backend)
        assertTrue(second is AddressResolution.Resolved)
        assertTrue((second as AddressResolution.Resolved).fromCache)
        assertEquals(1, backend.callCount)
    }

    @Test
    fun offlineOrMissingGeocoderReturnsManualFallback() = runTest {
        val offline = AddressResolver.resolve(28.63, 77.21, FakeGeocoderBackend(networkAvailable = false))
        assertTrue(offline is AddressResolution.ManualFallback)
        assertTrue((offline as AddressResolution.ManualFallback).isOffline)

        val noGeocoder = AddressResolver.resolve(28.63, 77.21, FakeGeocoderBackend(present = false))
        assertTrue(noGeocoder is AddressResolution.ManualFallback)
        assertFalse((noGeocoder as AddressResolution.ManualFallback).isOffline)
    }

    @Test
    fun nearbyPlacesDeduplicatesAndSortsByDistance() = runTest {
        val backend = FakeGeocoderBackend { lat, lon ->
            listOf(
                AddressResult(line = "Far Shop", city = "Delhi", lat = lat + 0.002, lon = lon),
                AddressResult(line = "Near Shop", city = "Delhi", lat = 28.6315, lon = 77.2167),
            )
        }
        val places = AddressResolver.nearbyPlaces(
            lat = 28.6315,
            lon = 77.2167,
            backend = backend,
        ).getOrThrow()
        assertEquals(2, places.size)
        assertEquals("Near Shop", places.first().address.line)
    }

    @Test
    fun pincodeLookupParsesPostOffices() {
        val parsed = PincodeLookup.parseResponse(
            "110001",
            """{"postOffices":[{"name":"Connaught Place SO","city":"New Delhi","district":"New Delhi","state":"NCT of Delhi"}]}""",
        )
        assertEquals("110001", parsed.pincode)
        assertEquals(1, parsed.postOffices.size)
        assertEquals("Delhi", parsed.postOffices.first().state)
    }
}
