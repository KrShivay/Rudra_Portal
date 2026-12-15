package dev.rd.kit.core.i18n

import androidx.compose.ui.unit.LayoutDirection
import dev.rd.kit.core.config.BrandLocales
import dev.rd.kit.core.config.ContractTestSupport
import dev.rd.kit.core.config.SdkConfigJson
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.io.File

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class I18nVectorsTest {

    private fun unwrapPrimitive(el: JsonPrimitive): Any? = when {
        el.isString -> el.content
        el.content == "true" -> true
        el.content == "false" -> false
        else -> {
            val l = el.content.toLongOrNull()
            if (l != null) {
                l
            } else {
                el.content.toDoubleOrNull() ?: el.content
            }
        }
    }

    private fun unwrapElement(el: JsonElement): Any? = when (el) {
        is JsonNull -> null
        is JsonPrimitive -> unwrapPrimitive(el)
        is JsonArray -> el.map { unwrapElement(it) }
        is JsonObject -> el.mapValues { unwrapElement(it.value) }
    }

    @Test
    fun allI18nVectorsPass() {
        val file = File(ContractTestSupport.contractsDir(), "i18n-vectors.json")
        val doc = SdkConfigJson.parseToJsonElement(file.readText(Charsets.UTF_8)).jsonObject
        val locales = SdkConfigJson.decodeFromJsonElement(
            kotlinx.serialization.builtins.ListSerializer(LocaleDescriptor.serializer()),
            doc["locales"]!!,
        )
        val packsObj = doc["packs"]!!.jsonObject
        val cases = doc["cases"]!!.jsonArray
        assertEquals("Expected 45 i18n vectors", 45, cases.size)

        val allCaseLocales = cases.map { it.jsonObject["locale"]!!.jsonPrimitive.content }.distinct()
        val enabledLocales = (locales.map { it.tag } + allCaseLocales).distinct()

        val strings = KitStrings(
            cacheDir = null,
            initialBrandLocales = BrandLocales(default = "en", enabled = enabledLocales),
        )
        strings.registerLocales(locales)

        for ((localeTag, packElement) in packsObj) {
            val messages = packElement.jsonObject.mapValues { it.value.jsonPrimitive.content }
            strings.registerPack(
                MessagePack(
                    namespace = KitStrings.NAMESPACE_JOURNEYS,
                    locale = localeTag,
                    messages = messages,
                ),
            )
        }

        var passed = 0
        for (rawCase in cases) {
            val c = rawCase.jsonObject
            val id = c["id"]!!.jsonPrimitive.content
            val locale = c["locale"]!!.jsonPrimitive.content
            val key = c["key"]!!.jsonPrimitive.content
            val englishDefault = c["englishDefault"]?.jsonPrimitive?.contentOrNull ?: key
            val expected = c["expected"]!!.jsonPrimitive.content
            val expectedDirection = c["expectedDirection"]!!.jsonPrimitive.content
            val valuesObj = c["values"]?.jsonObject
            val args = buildMap<String, Any> {
                valuesObj?.forEach { (k, v) ->
                    val unwrapped = unwrapElement(v)
                    if (unwrapped != null) {
                        put(k, unwrapped)
                    }
                }
            }

            assertTrue("Vector $id: setLocale($locale) failed", strings.setLocale(locale))

            val expectedLayoutDir = if (expectedDirection == "rtl") LayoutDirection.Rtl else LayoutDirection.Ltr
            assertEquals("Vector $id direction", expectedLayoutDir, strings.layoutDirection.value)

            val actual = strings.resolve(
                key = key,
                defaultEn = englishDefault,
                args = args,
                namespace = KitStrings.NAMESPACE_JOURNEYS,
            )
            assertEquals("Vector $id formatted output", expected, actual)
            passed++
        }

        assertEquals(cases.size, passed)
    }
}
