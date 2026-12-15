package dev.rd.kit.core.config

import dev.rd.kit.core.config.BrandResolver.roleHex
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.time.Instant
import java.time.ZoneId

class VectorsTest {
    private fun toJsonElement(value: Any?): JsonElement = when (value) {
        null -> JsonNull
        is JsonElement -> value
        is Boolean -> JsonPrimitive(value)
        is Number -> {
            val d = value.toDouble()
            if (d % 1.0 == 0.0 && d >= Long.MIN_VALUE && d <= Long.MAX_VALUE) {
                JsonPrimitive(d.toLong())
            } else {
                JsonPrimitive(d)
            }
        }
        is String -> JsonPrimitive(value)
        is List<*> -> JsonArray(value.map { toJsonElement(it) })
        is Map<*, *> -> JsonObject(value.entries.associate { it.key.toString() to toJsonElement(it.value) })
        else -> JsonPrimitive(value.toString())
    }

    private fun normalizeJson(el: JsonElement): JsonElement = when (el) {
        is JsonPrimitive -> {
            if (!el.isString && el.contentOrNull != null) {
                val d = el.contentOrNull!!.toDoubleOrNull()
                if (d != null && d % 1.0 == 0.0 && d >= Long.MIN_VALUE && d <= Long.MAX_VALUE) {
                    JsonPrimitive(d.toLong())
                } else {
                    el
                }
            } else {
                el
            }
        }
        is JsonArray -> JsonArray(el.map { normalizeJson(it) })
        is JsonObject -> JsonObject(el.mapValues { normalizeJson(it.value) })
    }

    private fun evalContext(input: JsonObject): SdkEvalContext {
        val nowStr = input["now"]?.jsonPrimitive?.contentOrNull ?: "2026-06-15T10:00:00Z"
        val tzStr = input["timeZone"]?.jsonPrimitive?.contentOrNull ?: "Asia/Kolkata"
        val valuesObj = input["values"] as? JsonObject
        val values = valuesObj?.mapValues { SdkEvaluator.unwrap(it.value) } ?: emptyMap()
        return SdkEvalContext(
            now = Instant.parse(nowStr),
            timeZone = ZoneId.of(tzStr),
            values = values,
        )
    }

    @Test
    fun allValidationVectorsPass() {
        val file = File(ContractTestSupport.contractsDir(), "validation-vectors.json")
        val doc = SdkConfigJson.parseToJsonElement(file.readText()).jsonObject
        val cases = doc["cases"]!!.jsonArray
        assertTrue("Expected non-empty validation vectors", cases.isNotEmpty())

        var passed = 0
        for (rawCase in cases) {
            val c = rawCase.jsonObject
            val id = c["id"]!!.jsonPrimitive.content
            val kind = c["kind"]!!.jsonPrimitive.content
            val input = c["input"]!!.jsonObject
            val expected = c["expected"]!!

            when (kind) {
                "condition" -> {
                    val cond = SdkConfigJson.decodeFromJsonElement(Condition.serializer(), input["condition"]!!)
                    val values = input["values"]!!.jsonObject.mapValues { SdkEvaluator.unwrap(it.value) }
                    val actual = SdkEvaluator.evaluateCondition(cond, values)
                    assertEquals("Vector $id (condition)", expected.jsonPrimitive.boolean, actual)
                }
                "rule" -> {
                    val rule = SdkConfigJson.decodeFromJsonElement(ValidationRule.serializer(), input["rule"]!!)
                    val field = FormField(
                        key = "v",
                        type = FieldType.TEXT,
                        label = TextRef("v.l", "V"),
                        required = rule is ValidationRule.Required,
                        rules = listOf(rule),
                    )
                    val ctx = evalContext(input)
                    val actual = SdkEvaluator.validateField(field, input["value"], ctx)
                    val exp = expected.jsonArray.map { it.jsonPrimitive.content }
                    assertEquals("Vector $id (rule)", exp, actual)
                }
                "field" -> {
                    val field = SdkConfigJson.decodeFromJsonElement(FormField.serializer(), input["field"]!!)
                    val ctx = evalContext(input)
                    val actual = SdkEvaluator.validateField(field, input["value"], ctx)
                    val exp = expected.jsonArray.map { it.jsonPrimitive.content }
                    assertEquals("Vector $id (field)", exp, actual)
                }
                "step" -> {
                    val step = SdkConfigJson.decodeFromJsonElement(JourneyStep.serializer(), input["step"]!!)
                    val ctx = evalContext(input)
                    val values = input["values"]!!.jsonObject.mapValues { SdkEvaluator.unwrap(it.value) }
                    val actual = SdkEvaluator.validateStep(step, values, ctx)
                    val exp = expected.jsonObject.mapValues { e -> e.value.jsonArray.map { it.jsonPrimitive.content } }
                    assertEquals("Vector $id (step)", exp, actual)
                }
                "transform" -> {
                    val transforms = input["transforms"]!!.jsonArray.map {
                        SdkConfigJson.decodeFromJsonElement(FieldTransform.serializer(), it)
                    }
                    val ctx = evalContext(input)
                    val actual = normalizeJson(toJsonElement(SdkEvaluator.applyTransforms(input["value"], transforms, ctx)))
                    assertEquals("Vector $id (transform)", normalizeJson(expected), actual)
                }
                "payload" -> {
                    val journey = SdkConfigJson.decodeFromJsonElement(JourneyConfig.serializer(), input["journey"]!!)
                    val targetId = input["targetId"]!!.jsonPrimitive.content
                    val ctx = evalContext(input)
                    val values = input["values"]!!.jsonObject.mapValues { SdkEvaluator.unwrap(it.value) }
                    val actual = normalizeJson(toJsonElement(SdkEvaluator.buildPayload(journey, targetId, values, ctx)))
                    assertEquals("Vector $id (payload)", normalizeJson(expected), actual)
                }
                "navigation" -> {
                    val step = SdkConfigJson.decodeFromJsonElement(JourneyStep.serializer(), input["step"]!!)
                    val values = input["values"]!!.jsonObject.mapValues { SdkEvaluator.unwrap(it.value) }
                    val actual = SdkEvaluator.resolveNext(step, values)
                    val exp = if (expected is JsonNull) null else expected.jsonPrimitive.content
                    assertEquals("Vector $id (navigation)", exp, actual)
                }
                "success" -> {
                    val target = SdkConfigJson.decodeFromJsonElement(SubmitTarget.serializer(), input["target"]!!)
                    val status = input["httpStatus"]!!.jsonPrimitive.int
                    val actual = SdkEvaluator.evaluateSuccess(target, status, input["body"])
                    val expObj = expected.jsonObject
                    val exp = SuccessEvaluation(
                        ok = expObj["ok"]!!.jsonPrimitive.boolean,
                        sessionExpired = expObj["sessionExpired"]!!.jsonPrimitive.boolean,
                        message = expObj["message"]?.let { if (it is JsonNull) null else it.jsonPrimitive.content },
                        reference = expObj["reference"]?.let { if (it is JsonNull) null else it.jsonPrimitive.content },
                        nextStep = expObj["nextStep"]?.let { if (it is JsonNull) null else it.jsonPrimitive.content },
                    )
                    assertEquals("Vector $id (success)", exp, actual)
                }
                "path" -> {
                    val path = input["path"]!!.jsonPrimitive.content
                    val actual = normalizeJson(toJsonElement(SdkEvaluator.readPath(input["obj"], path)))
                    assertEquals("Vector $id (path)", normalizeJson(expected), actual)
                }
                "brandResolve" -> {
                    val brand = SdkConfigJson.decodeFromJsonElement(BrandConfig.serializer(), input["brand"]!!)
                    val mode = input["mode"]!!.jsonPrimitive.content
                    val role = input["role"]!!.jsonPrimitive.content
                    val roles = BrandResolver.resolveBrandColorRoles(brand, dark = mode == "dark")
                    assertEquals(
                        "Vector $id (brandResolve)",
                        expected.jsonPrimitive.content.uppercase(),
                        roles.roleHex(role).uppercase(),
                    )
                }
                "brandContrast" -> {
                    val brand = SdkConfigJson.decodeFromJsonElement(BrandConfig.serializer(), input["brand"]!!)
                    val issues = BrandResolver.contrastIssues(brand)
                    val errorCount = issues.count { it.severity == ContrastSeverity.ERROR }
                    assertEquals(
                        "Vector $id (brandContrast)",
                        expected.jsonObject["errorCount"]!!.jsonPrimitive.int,
                        errorCount,
                    )
                }
                "portableRegex" -> {
                    val pattern = input["pattern"]!!.jsonPrimitive.content
                    val valid = SdkEvaluator.portableRegexProblem(pattern) == null
                    assertEquals(
                        "Vector $id (portableRegex)",
                        expected.jsonObject["valid"]!!.jsonPrimitive.boolean,
                        valid,
                    )
                }
                else -> error("Unknown vector kind: $kind (id=$id)")
            }
            passed += 1
        }
        assertEquals(cases.size, passed)
        println("VectorsTest: $passed/${cases.size} passed (100%)")
    }
}
