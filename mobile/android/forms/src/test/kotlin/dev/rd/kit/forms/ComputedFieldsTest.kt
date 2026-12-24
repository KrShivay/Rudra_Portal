package dev.rd.kit.forms

import dev.rd.kit.core.config.ConditionOp
import dev.rd.kit.core.config.JourneyConfig
import dev.rd.kit.core.config.SdkConfigJson
import dev.rd.kit.core.config.SdkEvaluator
import dev.rd.kit.core.config.Condition
import dev.rd.kit.forms.submit.AddressLookup
import dev.rd.kit.forms.submit.ComputedFields
import java.io.File
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ComputedFieldsTest {
    private val visit: JourneyConfig by lazy {
        val raw = File(System.getProperty("sdkContractsDir")!!, "samples/journey-loan-visit.json").readText()
        SdkConfigJson.decodeFromString(raw)
    }

    @Test
    fun distanceMatchesSfrtaHaversineToThreeDecimals() {
        // Delhi -> Mumbai is about 1148 km great-circle.
        val d = ComputedFields.distanceKm(28.6139, 77.2090, 19.0760, 72.8777)
        assertTrue(d.toString(), d in 1140.0..1160.0)
        assertEquals(0.0, ComputedFields.distanceKm(1.0, 2.0, 1.0, 2.0), 0.0)
        assertEquals(d, Math.round(d * 1000) / 1000.0, 0.0)
    }

    @Test
    fun pointReadsStampsAndLatLngStringsOnly() {
        assertEquals(28.6 to 77.2, ComputedFields.point(mapOf("lat" to 28.6, "lon" to 77.2)))
        assertEquals(28.62 to 77.21, ComputedFields.point("28.62, 77.21"))
        assertNull(ComputedFields.point("28.62"))
        assertNull(ComputedFields.point("abc,def"))
        assertNull(ComputedFields.point("91,10"))
        assertNull(ComputedFields.point(null))
    }

    @Test
    fun appliesDistanceAddressAndJoinWithFallbacks() = runBlocking {
        val target = visit.submitTargets["visit"]!!
        val values = mapOf(
            "visit.locationStamp" to mapOf("lat" to 28.6139, "lon" to 77.2090),
            "businessLatLong" to "28.6200,77.2100",
            "visit.callOutcomeRemarks" to "Not reachable",
            "visit.reasonForNonPayment" to "Other",
            "visit.reasonText" to "Shop shut",
            "visit.reasonText#flags" to emptyList<String>(),
            "visit.reasonForNonPayment#flags" to listOf("textRequired"),
        )
        val payload = mutableMapOf<String, Any?>()
        var asked = 0
        ComputedFields.apply(visit, target, values, payload, AddressLookup { _, _ -> "Somewhere, Delhi".also { asked++ } })
        assertEquals("Other:Shop shut", payload["nonPaymentReason"])
        assertTrue((payload["distance"] as Double) in 0.5..1.0)
        assertEquals("Somewhere, Delhi", payload["address"])
        assertEquals("Somewhere, Delhi", payload["businessLocationAddress"])
        assertEquals(2, asked)

        // No geocoder, no business point: fallbacks.
        val bare = mutableMapOf<String, Any?>()
        ComputedFields.apply(
            visit, target,
            mapOf(
                "visit.locationStamp" to mapOf("lat" to 1.0, "lon" to 2.0),
                "visit.callOutcomeRemarks" to "Not reachable",
                "visit.reasonForNonPayment" to "Busy",
            ),
            bare, null,
        )
        assertEquals("Busy", bare["nonPaymentReason"])
        assertEquals("N/A", bare["distance"])
        assertEquals("", bare["address"])
        assertEquals("", bare["businessLocationAddress"])
    }

    @Test
    fun hiddenFollowUpTextIsNotJoined() = runBlocking {
        // reasonText is visible only with the flag; a stale value from an earlier choice must not be sent.
        val payload = mutableMapOf<String, Any?>()
        ComputedFields.apply(
            visit, visit.submitTargets["visit"]!!,
            mapOf("visit.callOutcomeRemarks" to "Not reachable", "visit.reasonForNonPayment" to "Busy", "visit.reasonText" to "stale"),
            payload, null,
        )
        assertEquals("Busy", payload["nonPaymentReason"])
    }

    @Test
    fun hasFlagReadsPublishedFlagsOnly() {
        val cond = Condition.Leaf("r", ConditionOp.HAS_FLAG, JsonPrimitive("textRequired"))
        assertTrue(SdkEvaluator.evaluateCondition(cond, mapOf("r" to "x", "r#flags" to listOf("textRequired"))))
        assertEquals(false, SdkEvaluator.evaluateCondition(cond, mapOf("r" to "x", "r#flags" to listOf("other"))))
        assertEquals(false, SdkEvaluator.evaluateCondition(cond, mapOf("r" to "x")))
    }

    @Test
    fun optionFlagsParseFromFlagsArrayAndSfrtaBooleans() {
        val items = OptionsRepository.parseOptionsJson(
            """[{"value":"a","label":"A","isTextRequired":true,"isDateRequired":false},{"value":"b","label":"B","flags":["x","y"]},{"value":"c","label":"C"}]""",
        )
        assertEquals(listOf("textRequired"), items[0].flags)
        assertEquals(listOf("x", "y"), items[1].flags)
        assertEquals(emptyList<String>(), items[2].flags)
    }

    @Test
    fun viewModelPublishesAndClearsOptionFlags() {
        val vm = JourneyViewModel(journey = visit)
        vm.updateOptionFlags("visit.reasonForNonPayment", listOf("textRequired"))
        assertEquals(listOf("textRequired"), vm.state.value.values["visit.reasonForNonPayment#flags"])
        vm.updateOptionFlags("visit.reasonForNonPayment", emptyList())
        assertTrue(!vm.state.value.values.containsKey("visit.reasonForNonPayment#flags"))
    }
}
