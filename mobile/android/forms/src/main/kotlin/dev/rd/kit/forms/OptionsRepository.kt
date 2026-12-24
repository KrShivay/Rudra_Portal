package dev.rd.kit.forms

import dev.rd.kit.core.FieldKit
import dev.rd.kit.core.KitEnvironment
import dev.rd.kit.core.config.DynamicOptions
import dev.rd.kit.core.config.FieldOptions
import dev.rd.kit.core.config.SdkConfigJson
import dev.rd.kit.core.config.StaticOption
import dev.rd.kit.core.config.TextRef
import dev.rd.kit.core.http.ApiPaths
import dev.rd.kit.core.http.KitHttpClient
import java.io.File
import java.util.concurrent.ConcurrentHashMap
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

@Serializable
data class OptionItem(
    val value: String,
    val label: TextRef,
    /** Server or config flags of this option (e.g. `textRequired`); drives `hasFlag` conditions. */
    val flags: List<String> = emptyList(),
)

sealed interface OptionsState {
    data object Loading : OptionsState
    data class Ready(val items: List<OptionItem>, val fromCache: Boolean = false) : OptionsState
    data class Error(val message: String, val cached: List<OptionItem> = emptyList()) : OptionsState
}

/**
 * Resolves static and dynamic option lists with stale-while-revalidate disk caching
 * so forms can still render previously cached options when offline.
 */
class OptionsRepository(
    private val cacheDir: File? = null,
    private val httpClient: KitHttpClient? = null,
    private val simulated: Boolean = false,
) {
    private val memoryCache = ConcurrentHashMap<String, List<OptionItem>>()

    suspend fun load(
        options: FieldOptions?,
        query: String? = null,
        parentValue: String? = null,
    ): OptionsState {
        return when (options) {
            null -> OptionsState.Ready(emptyList())
            is FieldOptions.Static -> {
                val mapped = options.items.map { OptionItem(it.value, it.label, it.flags.orEmpty()) }
                OptionsState.Ready(filterLocal(mapped, query))
            }
            is FieldOptions.Dynamic -> loadDynamic(options.config, query, parentValue)
        }
    }

    private suspend fun loadDynamic(
        config: DynamicOptions,
        query: String?,
        parentValue: String?,
    ): OptionsState {
        val cacheKey = cacheKeyFor(config.source, parentValue)
        val cached = memoryCache[cacheKey] ?: readDiskCache(cacheKey)?.also { memoryCache[cacheKey] = it }

        if (simulated) {
            val sim = simulatedOptions(config.source)
            memoryCache[cacheKey] = sim
            return OptionsState.Ready(filterLocal(sim, query))
        }

        val client = httpClient ?: if (FieldKit.isInitialized) FieldKit.httpClient else null
        if (client == null) {
            return if (cached != null) {
                OptionsState.Ready(filterLocal(cached, query), fromCache = true)
            } else {
                OptionsState.Error("Options unavailable offline")
            }
        }

        return try {
            val path = ApiPaths.optionsBySource(
                sourceId = config.source,
                query = query?.takeIf { it.isNotBlank() },
                parent = parentValue?.takeIf { it.isNotBlank() },
            )
            val response = client.get(path, requiresAuth = true)
            val parsed = parseOptionsJson(response.bodyText)
            if (query.isNullOrBlank()) {
                memoryCache[cacheKey] = parsed
                writeDiskCache(cacheKey, parsed)
            }
            OptionsState.Ready(parsed, fromCache = false)
        } catch (e: Exception) {
            if (cached != null) {
                OptionsState.Ready(filterLocal(cached, query), fromCache = true)
            } else {
                OptionsState.Error(e.message ?: "Failed to load options")
            }
        }
    }

    private fun filterLocal(items: List<OptionItem>, query: String?): List<OptionItem> {
        val q = query?.trim()?.takeIf { it.isNotEmpty() } ?: return items
        return items.filter {
            it.label.en.contains(q, ignoreCase = true) || it.value.contains(q, ignoreCase = true)
        }
    }

    private fun cacheKeyFor(source: String, parent: String?): String {
        val safeSource = source.replace(Regex("[^a-zA-Z0-9._-]"), "_")
        val safeParent = parent?.takeIf { it.isNotBlank() }?.replace(Regex("[^a-zA-Z0-9._-]"), "_")
        return if (safeParent != null) "${safeSource}__$safeParent" else safeSource
    }

    private suspend fun readDiskCache(key: String): List<OptionItem>? {
        val dir = cacheDir ?: return null
        val file = File(dir, "$key.json")
        if (!file.isFile) return null
        return withContext(Dispatchers.IO) {
            runCatching {
                SdkConfigJson.decodeFromString(ListSerializer(OptionItem.serializer()), file.readText(Charsets.UTF_8))
            }.getOrNull()
        }
    }

    private suspend fun writeDiskCache(key: String, items: List<OptionItem>) {
        val dir = cacheDir ?: return
        withContext(Dispatchers.IO) {
            runCatching {
                dir.mkdirs()
                File(dir, "$key.json").writeText(
                    SdkConfigJson.encodeToString(ListSerializer(OptionItem.serializer()), items),
                    Charsets.UTF_8,
                )
            }
        }
    }

    companion object {
        fun fromFieldKit(cacheRoot: File?): OptionsRepository {
            val isSim = FieldKit.isInitialized && FieldKit.config.environment == KitEnvironment.SIMULATED
            val client = if (FieldKit.isInitialized) FieldKit.httpClient else null
            val dir = cacheRoot?.let { File(it, "rd-kit/forms/options") }
            return OptionsRepository(cacheDir = dir, httpClient = client, simulated = isSim)
        }

        internal fun parseOptionsJson(raw: String): List<OptionItem> {
            val elem = SdkConfigJson.parseToJsonElement(raw)
            val arr: JsonArray = when (elem) {
                is JsonArray -> elem
                is JsonObject -> elem["items"]?.jsonArray
                    ?: elem["data"]?.jsonArray
                    ?: elem["options"]?.jsonArray
                    ?: JsonArray(emptyList())
                else -> JsonArray(emptyList())
            }
            return arr.mapNotNull { item ->
                val obj = item as? JsonObject ?: return@mapNotNull null
                val value = obj["value"]?.jsonPrimitive?.contentOrNull
                    ?: obj["id"]?.jsonPrimitive?.contentOrNull
                    ?: obj["code"]?.jsonPrimitive?.contentOrNull
                    ?: return@mapNotNull null
                val labelElem = obj["label"]
                val label = when {
                    labelElem is JsonObject -> SdkConfigJson.decodeFromJsonElement(TextRef.serializer(), labelElem)
                    labelElem != null -> {
                        val text = labelElem.jsonPrimitive.contentOrNull ?: value
                        TextRef(key = "option.$value", en = text)
                    }
                    else -> {
                        val name = obj["name"]?.jsonPrimitive?.contentOrNull ?: value
                        TextRef(key = "option.$value", en = name)
                    }
                }
                OptionItem(value = value, label = label, flags = parseFlags(obj))
            }
        }

        /** `flags: [..]`, plus sfrta-style booleans: `isTextRequired: true` becomes the flag `textRequired`. */
        internal fun parseFlags(obj: JsonObject): List<String> {
            val out = linkedSetOf<String>()
            (obj["flags"] as? JsonArray)?.forEach { f ->
                f.jsonPrimitive.contentOrNull?.takeIf { it.isNotBlank() }?.let(out::add)
            }
            for ((k, v) in obj) {
                if (k.length > 2 && k.startsWith("is") && k[2].isUpperCase() &&
                    v is JsonPrimitive && v.booleanOrNull == true
                ) {
                    out += k[2].lowercaseChar() + k.substring(3)
                }
            }
            return out.toList()
        }

        internal fun simulatedOptions(source: String): List<OptionItem> = when (source) {
            "business_type", "businessTypeData" -> listOf(
                OptionItem("kirana", TextRef("opt.businessType.kirana", "Kirana / Grocery Store")),
                OptionItem("pharmacy", TextRef("opt.businessType.pharmacy", "Pharmacy / Medical")),
                OptionItem("mobile_shop", TextRef("opt.businessType.mobile", "Mobile & Recharge Shop")),
                OptionItem("hardware", TextRef("opt.businessType.hardware", "Hardware & Electricals")),
            )
            "business_potential", "businessPotentialData" -> listOf(
                OptionItem("high", TextRef("opt.potential.high", "High (> ₹1L/month)")),
                OptionItem("medium", TextRef("opt.potential.medium", "Medium (₹25k–1L/month)")),
                OptionItem("low", TextRef("opt.potential.low", "Low (< ₹25k/month)")),
            )
            "business_upselling", "businessUpsellingData" -> listOf(
                OptionItem("aeps", TextRef("opt.upsell.aeps", "AePS")),
                OptionItem("dmt", TextRef("opt.upsell.dmt", "DMT")),
                OptionItem("bbps", TextRef("opt.upsell.bbps", "BBPS")),
                OptionItem("cms", TextRef("opt.upsell.cms", "CMS")),
                OptionItem("soundbox", TextRef("opt.upsell.soundbox", "Soundbox")),
            )
            "competitor_service" -> listOf(
                OptionItem("yes", TextRef("opt.common.yes", "Yes")),
                OptionItem("no", TextRef("opt.common.no", "No")),
            )
            else -> listOf(
                OptionItem("opt_1", TextRef("opt.$source.1", "Option 1")),
                OptionItem("opt_2", TextRef("opt.$source.2", "Option 2")),
            )
        }
    }
}
