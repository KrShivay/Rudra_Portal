package dev.rd.kit.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class SimulatedAttendanceTest {
    private var now = 1_800_000_000_000L
    private val sim = SimulatedAttendance { now }
    private fun geo(at: Long = now - 1_000, flag: String = "real") = "19.076,72.8777,12,$at,precise,$flag"

    private fun upload() = Regex("\"fileRef\":\"([^\"]+)\"").find(sim.upload("image/jpeg", 4).body)!!.groupValues[1]
    private fun body(type: String = "check_in", ref: String = upload(), liveness: Boolean = true) =
        """{"eventType":"$type","selfieFileRef":"$ref","livenessPassed":$liveness,"requestFrom":"mobile","deviceType":"mobile"}"""

    @Test
    fun todayAdvancesCheckInCheckOutCompleted() {
        assertTrue(sim.today().body.contains("\"nextAction\":\"check_in\""))
        assertEquals(201, sim.event("k1", geo(), body()).status)
        assertTrue(sim.today().body.contains("\"nextAction\":\"check_out\""))
        assertEquals(201, sim.event("k2", geo(), body("check_out")).status)
        assertTrue(sim.today().body.contains("\"nextAction\":\"completed\""))
    }

    @Test
    fun sameKeyReplaysAndNewKeySameDayIsDuplicate() {
        assertEquals(201, sim.event("k1", geo(), body()).status)
        val replay = sim.event("k1", geo(), body())
        assertEquals(200, replay.status)
        assertTrue(replay.body.contains("\"duplicate\":true"))
        val other = sim.event("k2", geo(), body())
        assertEquals(200, other.status)
        assertTrue(other.body.contains("\"duplicate\":true"))
    }

    @Test
    fun locationRulesMatchTheServer() {
        assertEquals(428, sim.event("k", null, body()).status)
        val stale = sim.event("k", geo(at = now - 130_000), body())
        assertEquals(428, stale.status)
        assertTrue(stale.body.contains("LOCATION_STALE"))
        val mocked = sim.event("k", geo(flag = "mock"), body())
        assertEquals(403, mocked.status)
        assertTrue(mocked.body.contains("LOCATION_MOCKED"))
    }

    @Test
    fun scenariosAndLivenessMatchTheServer() {
        sim.scenario = SimulatedAttendance.Scenario.OUTSIDE
        val outside = sim.event("k", geo(), body())
        assertEquals(403, outside.status)
        assertTrue(outside.body.contains("ATTENDANCE_OUTSIDE_GEOFENCE"))
        sim.scenario = SimulatedAttendance.Scenario.NORMAL
        val live = sim.event("k", geo(), body(liveness = false))
        assertEquals(422, live.status)
        assertTrue(live.body.contains("SDK_ATTENDANCE_LIVENESS_REQUIRED"))
        assertEquals(422, sim.event("k", geo(), body(ref = "unknown")).status)
        sim.scenario = SimulatedAttendance.Scenario.BAD_SELFIE
        val bad = sim.upload("image/jpeg", 4)
        assertEquals(422, bad.status)
        assertTrue(bad.body.contains("SDK_FILE_INVALID"))
    }
}
