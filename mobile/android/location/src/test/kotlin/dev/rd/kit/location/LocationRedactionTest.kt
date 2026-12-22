package dev.rd.kit.location

import dev.rd.kit.location.tracking.TrailBufferSnapshot
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class LocationRedactionTest {

    private fun assertNoLeak(text: String, vararg secrets: String) {
        secrets.forEach { assertFalse("toString leaked '$it': $text", text.contains(it)) }
        assertTrue(text.contains("redacted"))
    }

    @Test
    fun coordinatesNeverAppearInToString() {
        val fix = LocationResult.Fix(28.613912, 77.209021, 8f, 1L, "gps", false, LocationPrecision.PRECISE)
        assertNoLeak(fix.toString(), "28.613912", "77.209021")
        assertNoLeak(LocationResult.Timeout(fix).toString(), "28.613912", "77.209021")
        assertNoLeak(
            FixCandidate(28.613912, 77.209021, 8f, 1L, "gps", false, LocationPrecision.PRECISE).toString(),
            "28.613912",
            "77.209021",
        )
        assertNoLeak(
            TrackingPoint(3, 28.613912, 77.209021, 8f, 1L, "gps", false, "precise").toString(),
            "28.613912",
            "77.209021",
        )
        assertNoLeak(
            TrailBufferSnapshot(points = listOf(TrackingPoint(3, 28.613912, 77.209021, 8f, 1L, "gps", false, "precise")))
                .toString(),
            "28.613912",
            "77.209021",
        )
    }

    @Test
    fun addressNeverAppearsInToString() {
        val address = AddressResult(line = "12 Rose Lane", city = "Delhi", pincode = "110001", lat = 28.6, lon = 77.2)
        assertNoLeak(address.toString(), "Rose", "Delhi", "110001", "28.6")
        assertNoLeak(NearbyPlace(address, 10.0).toString(), "Rose", "110001")
        assertNoLeak(AddressResolution.Resolved(address).toString(), "Rose", "110001")
    }
}
