package dev.rd.kit.core.config

import kotlinx.serialization.ExperimentalSerializationApi
import kotlinx.serialization.descriptors.SerialDescriptor
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

@OptIn(ExperimentalSerializationApi::class)
class SchemaContractTest {
    private val schema: JsonObject by lazy {
        val file = File(ContractTestSupport.contractsDir(), "schema.json")
        SdkConfigJson.parseToJsonElement(file.readText()).jsonObject
    }

    private fun resolve(node: JsonObject): JsonObject {
        val ref = (node["\$ref"] as? JsonPrimitive)?.contentOrNull ?: return node
        var target: JsonObject = schema
        ref.removePrefix("#/").split("/").forEach { target = target[it]!!.jsonObject }
        return resolve(target)
    }

    private fun variants(raw: JsonObject): List<JsonObject> {
        val node = resolve(raw)
        return listOf(node) + listOf("oneOf", "anyOf", "allOf").flatMap { key ->
            (node[key] as? JsonArray).orEmpty().flatMap { variants(it.jsonObject) }
        }
    }

    private fun propertiesOf(node: JsonObject): Map<String, JsonObject> =
        variants(node)
            .flatMap { (it["properties"] as? JsonObject)?.entries.orEmpty() }
            .associate { it.key to resolve(it.value.jsonObject) }

    private fun requiredOf(node: JsonObject): Set<String> =
        (resolve(node)["required"] as? JsonArray).orEmpty()
            .mapNotNull { (it as? JsonPrimitive)?.contentOrNull }
            .toSet()

    private fun descriptorNames(descriptor: SerialDescriptor): Set<String> =
        (0 until descriptor.elementsCount).map { descriptor.getElementName(it) }.toSet()

    private fun topVariant(kind: String): JsonObject =
        schema["oneOf"]!!.jsonArray
            .map { resolve(it.jsonObject) }
            .first {
                it["properties"]?.jsonObject?.get("kind")?.jsonObject?.get("const")?.let { c ->
                    (c as? JsonPrimitive)?.contentOrNull == kind
                } == true
            }

    @Test
    fun allSampleConfigsParse() {
        val sampleFiles = ContractTestSupport.samplesDir().listFiles { f -> f.extension == "json" }.orEmpty()
        assertTrue("Expected sample files", sampleFiles.isNotEmpty())
        for (file in sampleFiles) {
            val parsed = SdkConfigJson.decodeFromString(SdkConfig.serializer(), file.readText())
            assertTrue("Sample ${file.name} should parse", parsed.schemaVersion == 1)
        }
    }

    @Test
    fun brandModelMatchesSchema() {
        val brandSchema = topVariant("brand")
        val kotlinProps = descriptorNames(BrandConfig.serializer().descriptor)
        val required = requiredOf(brandSchema)
        val schemaProps = propertiesOf(brandSchema).keys

        val missingRequired = required - kotlinProps
        assertTrue("BrandConfig missing required schema properties: $missingRequired", missingRequired.isEmpty())

        val extraKotlin = kotlinProps - schemaProps
        assertTrue("BrandConfig has properties not in schema: $extraKotlin", extraKotlin.isEmpty())
    }

    @Test
    fun journeyModelMatchesSchema() {
        val journeySchema = topVariant("journey")
        val kotlinProps = descriptorNames(JourneyConfig.serializer().descriptor)
        val required = requiredOf(journeySchema)
        val schemaProps = propertiesOf(journeySchema).keys

        val missingRequired = required - kotlinProps
        assertTrue("JourneyConfig missing required schema properties: $missingRequired", missingRequired.isEmpty())

        val extraKotlin = kotlinProps - schemaProps
        assertTrue("JourneyConfig has properties not in schema: $extraKotlin", extraKotlin.isEmpty())
    }

    @Test
    fun stepModelsMatchSchema() {
        val journeySchema = topVariant("journey")
        val stepsProp = propertiesOf(journeySchema)["steps"]!!
        val stepItems = resolve(stepsProp["items"]!!.jsonObject)
        val stepVariants = variants(stepItems).filter { it["properties"] != null }

        val stepDescriptors = mapOf(
            "capture" to CaptureStep.serializer().descriptor,
            "choice" to ChoiceStep.serializer().descriptor,
            "form" to FormStep.serializer().descriptor,
            "schedule" to ScheduleStep.serializer().descriptor,
            "review" to ReviewStep.serializer().descriptor,
            "submit" to SubmitStep.serializer().descriptor,
            "result" to ResultStep.serializer().descriptor,
            "hostAction" to HostActionStep.serializer().descriptor,
        )

        for (variant in stepVariants) {
            val kind = variant["properties"]!!.jsonObject["kind"]!!.jsonObject["const"]!!.let {
                (it as JsonPrimitive).content
            }
            val desc = stepDescriptors[kind]
                ?: error("Schema has step kind '$kind' missing from Kotlin JourneyStep")
            val kotlinProps = descriptorNames(desc)
            val missingRequired = requiredOf(variant) - kotlinProps
            assertTrue("Step '$kind' missing required properties: $missingRequired", missingRequired.isEmpty())
            val extra = kotlinProps - propertiesOf(variant).keys
            assertTrue("Step '$kind' has properties not in schema: $extra", extra.isEmpty())
        }
    }

    @Test
    fun fieldModelAndFieldTypesMatchSchema() {
        val journeySchema = topVariant("journey")
        val stepsProp = propertiesOf(journeySchema)["steps"]!!
        val stepItems = resolve(stepsProp["items"]!!.jsonObject)
        val formVariant = variants(stepItems).first {
            it["properties"]?.jsonObject?.get("kind")?.jsonObject?.get("const")?.let { c ->
                (c as? JsonPrimitive)?.contentOrNull == "form"
            } == true
        }
        val pagesProp = propertiesOf(formVariant)["pages"]!!
        val pageItems = resolve(pagesProp["items"]!!.jsonObject)
        val fieldsProp = propertiesOf(pageItems)["fields"]!!
        val fieldSchema = resolve(fieldsProp["items"]!!.jsonObject)

        val kotlinProps = descriptorNames(FormField.serializer().descriptor)
        val missingRequired = requiredOf(fieldSchema) - kotlinProps
        assertTrue("FormField missing required properties: $missingRequired", missingRequired.isEmpty())
        val extra = kotlinProps - propertiesOf(fieldSchema).keys
        assertTrue("FormField has properties not in schema: $extra", extra.isEmpty())

        val schemaFieldTypes = propertiesOf(fieldSchema)["type"]!!["enum"]!!.jsonArray
            .map { (it as JsonPrimitive).content }
            .toSet()
        val kotlinFieldTypes = FieldType.entries
            .filter { it != FieldType.UNSUPPORTED }
            .map { it.wireName }
            .toSet()
        assertTrue("Missing FieldTypes: ${schemaFieldTypes - kotlinFieldTypes}", (schemaFieldTypes - kotlinFieldTypes).isEmpty())
        assertTrue("Extra FieldTypes: ${kotlinFieldTypes - schemaFieldTypes}", (kotlinFieldTypes - schemaFieldTypes).isEmpty())
    }
}
