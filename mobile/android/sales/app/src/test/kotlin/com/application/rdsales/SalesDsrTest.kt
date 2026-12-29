package com.application.rdsales

import dev.rd.kit.core.http.RawHttpResponse
import java.io.IOException
import java.time.LocalDate
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class SalesDsrTest {
    // 2026-12-29 23:50 IST, so UTC is still on the day before midnight in India.
    private var now = java.time.Instant.parse("2026-12-29T18:20:00Z").toEpochMilli()

    @Before
    fun setup() = Dispatchers.setMain(StandardTestDispatcher())

    @After
    fun tearDown() = Dispatchers.resetMain()

    private fun totals(leads: Int = 0) =
        """{"daysPresent":1,"firstInAt":"2026-12-29T04:00:00.000Z","lastOutAt":null,"leadsCreated":$leads,"leadsMovedToOnboarding":0,"kycSubmitted":0,"approved":0,"rejected":0,"leadVisits":1,"agentVisits":2,"overdueCalls":3,"overdueVisits":4,"customerReportedPaymentCount":1,"customerReportedPaymentPaise":125050}"""

    private fun person(id: String) = """"employeeId":"$id","employeeCode":"C-$id","name":"Name $id","status":"active","totals":${totals(2)}"""

    private fun activity(name: String) =
        """{"time":"2026-12-29T04:00:00.123456Z","kind":"lead_visit","label":"Lead visit","outcomeLabel":"Interested","subjectHidden":false,"subjectId":"s","subjectName":"$name","distanceM":41.6}"""

    private inner class Rig(
        permissions: List<String> = listOf("sales.dsr.read", "sales.team.read"),
        var respond: suspend (RecordingFieldTransport.RecordedCall) -> RawHttpResponse? = { null },
    ) {
        val transport = RecordingFieldTransport { call ->
            respond(call) ?: when {
                call.path.contains("/activities") && call.path.contains("cursor=") ->
                    okResponse("""{"date":"2026-12-29","items":[${activity("second")}],"nextCursor":null}""")
                call.path.contains("/activities") -> okResponse("""{"date":"2026-12-29","items":[${activity("first")}],"nextCursor":"a+b"}""")
                call.path.contains("/v1/?") && call.path.contains("cursor=") ->
                    okResponse("""{"fromDate":"2026-12-29","toDate":"2026-12-29","items":[{${person("p2")}}],"nextCursor":null}""")
                call.path.contains("/v1/?") -> okResponse("""{"fromDate":"2026-12-29","toDate":"2026-12-29","items":[{${person("p1")}}],"nextCursor":"p1"}""")
                else -> okResponse(
                    """{${person(call.path.substringAfter("/v1/").substringBefore('?'))},"fromDate":"2026-12-29","toDate":"2026-12-29","days":[{"date":"2026-12-29","totals":${totals(2)}}]}""",
                )
            }
        }
        var expired = 0
        val vm = SalesDsrViewModel(
            employeeId = "me",
            permissions = permissions,
            api = DefaultSalesDsrApi { transport },
            authHeadersProvider = { mapOf("Authorization" to "Bearer t") },
            onSessionExpired = { expired++ },
            clock = { now },
        )
        val state get() = vm.state.value
        val paths get() = transport.calls.map { it.path }
    }

    @Test
    fun rangesFollowTheServerRules() {
        val today = LocalDate.parse("2026-12-29")
        assertEquals(DsrRange(LocalDate.parse("2026-12-23"), today), DsrPreset.LAST_7_DAYS.range(today))
        assertEquals(DsrRange(LocalDate.parse("2026-12-01"), today), DsrPreset.THIS_MONTH.range(today))
        assertNotNull(DsrRange.parse(" 2026-10-01 ", "2026-10-31", today))
        listOf(
            "2026-10-01" to "2026-11-01", // 32 days
            "2026-12-02" to "2026-12-01",
            "2026-12-29" to "2026-12-30",
            "2026-02-30" to "2026-03-01",
            "" to "2026-12-01",
        ).forEach { (from, to) -> assertNull("$from..$to", DsrRange.parse(from, to, today)) }
    }

    @Test
    fun opensOnMyOwnTodayInIndianTime() = runTest {
        val rig = Rig()
        rig.vm.start()
        advanceUntilIdle()
        assertEquals(
            setOf("/field/dsr/v1/me?fromDate=2026-12-29&toDate=2026-12-29", "/field/dsr/v1/me/activities?date=2026-12-29&limit=20"),
            rig.paths.toSet(),
        )
        assertEquals(7L, rig.state.report!!.person.totals.visits)
        assertEquals(125050L, rig.state.report!!.person.totals.reportedPaymentPaise)
        rig.vm.moreActivities()
        advanceUntilIdle()
        assertTrue(rig.paths.last().contains("cursor=a%2Bb"))
        assertEquals(listOf("first", "second"), rig.state.activities.items.map { it.subjectName })
        assertNull(rig.state.activities.nextCursor)
    }

    @Test
    fun refreshAfterMidnightMovesToTheNewDay() = runTest {
        val rig = Rig()
        rig.vm.start()
        advanceUntilIdle()
        now += 20 * 60_000L
        rig.vm.refresh()
        advanceUntilIdle()
        assertTrue(rig.paths.contains("/field/dsr/v1/me?fromDate=2026-12-30&toDate=2026-12-30"))
        assertEquals("2026-12-30", rig.state.activities.date)
    }

    @Test
    fun theTeamListPagesAndOpensAPerson() = runTest {
        val rig = Rig()
        rig.vm.start()
        rig.vm.showTeam(true)
        advanceUntilIdle()
        rig.vm.loadTeam(more = true)
        advanceUntilIdle()
        assertEquals(listOf("p1", "p2"), rig.state.team.map { it.employeeId })
        // The own report that was still loading must not show up under the team.
        assertNull(rig.state.report)
        rig.vm.openPerson("p2")
        advanceUntilIdle()
        assertEquals("p2", rig.state.report!!.person.employeeId)
        assertTrue(rig.paths.contains("/field/dsr/v1/p2/activities?date=2026-12-29&limit=20"))
        val before = rig.paths.size
        assertTrue(rig.vm.back())
        advanceUntilIdle()
        assertEquals("the list is kept", before, rig.paths.size)
        assertTrue(rig.state.showsTeamList)
        assertFalse(rig.vm.back())
    }

    @Test
    fun datesChangedOnAPersonAlsoApplyToTheTeam() = runTest {
        val rig = Rig()
        rig.vm.start()
        rig.vm.showTeam(true)
        advanceUntilIdle()
        rig.vm.openPerson("p1")
        rig.vm.choosePreset(DsrPreset.LAST_7_DAYS)
        advanceUntilIdle()
        assertNull("a longer range waits for a day", rig.state.activities.date)
        rig.vm.back()
        advanceUntilIdle()
        assertEquals("/field/dsr/v1/?fromDate=2026-12-23&toDate=2026-12-29&limit=20", rig.paths.last())
    }

    @Test
    fun withoutTeamPermissionTheTeamIsNeverAsked() = runTest {
        val rig = Rig(permissions = listOf("sales.dsr.read"))
        rig.vm.start()
        rig.vm.showTeam(true)
        advanceUntilIdle()
        assertFalse(rig.vm.canReadTeam)
        assertFalse(rig.state.showTeam)
        assertTrue(rig.paths.none { it.contains("/v1/?") })
    }

    @Test
    fun ownDatesAreCheckedBeforeTheyAreSent() = runTest {
        val rig = Rig()
        rig.vm.start()
        advanceUntilIdle()
        val before = rig.paths.size
        rig.vm.choosePreset(DsrPreset.CUSTOM)
        rig.vm.updateDates("2026-10-01", "2026-12-01")
        rig.vm.applyDates()
        advanceUntilIdle()
        assertEquals(before, rig.paths.size)
        assertNotNull(rig.state.rangeError)
        rig.vm.updateDates("2026-11-01", "2026-12-01")
        rig.vm.applyDates()
        advanceUntilIdle()
        assertNull(rig.state.rangeError)
        assertEquals("/field/dsr/v1/me?fromDate=2026-11-01&toDate=2026-12-01", rig.paths.last())
    }

    @Test
    fun aLateAnswerForAnotherDayIsDropped() = runTest {
        val slow = CompletableDeferred<Unit>()
        val rig = Rig { call ->
            if (call.path.contains("activities?date=2026-12-24")) {
                slow.await()
                okResponse("""{"date":"2026-12-24","items":[${activity("old")}],"nextCursor":null}""")
            } else {
                null
            }
        }
        rig.vm.start()
        rig.vm.choosePreset(DsrPreset.LAST_7_DAYS)
        rig.vm.selectDay("2026-12-24")
        advanceUntilIdle()
        rig.vm.selectDay("2026-12-25")
        advanceUntilIdle()
        slow.complete(Unit)
        advanceUntilIdle()
        assertEquals("2026-12-25", rig.state.activities.date)
        assertEquals(listOf("first"), rig.state.activities.items.map { it.subjectName })
    }

    @Test
    fun failuresShowTheServerTextOrTheNetworkText() = runTest {
        var fail: () -> RawHttpResponse = { throw IOException("no network") }
        val rig = Rig { fail() }
        rig.vm.start()
        advanceUntilIdle()
        val en = SalesStrings.forLang("en")
        assertEquals(en.noNetworkMessage, rig.state.reportError)
        assertEquals(en.noNetworkMessage, rig.state.activities.error)
        fail = { problemResponse(404, "SALES_DSR_NOT_FOUND", "Employee not found.") }
        rig.vm.refresh()
        advanceUntilIdle()
        assertEquals("Employee not found.", rig.state.reportError)
        assertFalse(rig.state.isReportLoading)
        assertEquals(0, rig.expired)
    }

    @Test
    fun aFailedNextPageKeepsTheRowsAndCanBeRetried() = runTest {
        var fail = true
        val rig = Rig { call -> if (fail && call.path.contains("cursor=")) throw IOException("no network") else null }
        rig.vm.start()
        advanceUntilIdle()
        rig.vm.moreActivities()
        advanceUntilIdle()
        assertEquals(1, rig.state.activities.items.size)
        assertNotNull(rig.state.activities.error)
        fail = false
        rig.vm.retryActivities()
        advanceUntilIdle()
        assertEquals(listOf("first", "second"), rig.state.activities.items.map { it.subjectName })
        assertNull(rig.state.activities.error)
    }
}
