package dev.rd.kit.core.config

import kotlinx.serialization.KSerializer
import kotlinx.serialization.Serializable
import kotlinx.serialization.descriptors.SerialDescriptor
import kotlinx.serialization.descriptors.buildClassSerialDescriptor
import kotlinx.serialization.encoding.Decoder
import kotlinx.serialization.encoding.Encoder
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonDecoder
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonEncoder
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put

/** Shared JSON instance for SDK config parsing (tolerant of unknown keys). */
val SdkConfigJson: Json = Json {
    ignoreUnknownKeys = true
    explicitNulls = false
    encodeDefaults = true
}

@Serializable
data class TextRef(
    val key: String,
    val en: String,
)

@Serializable(with = SdkConfigSerializer::class)
sealed interface SdkConfig {
    val kind: String
    val schemaVersion: Int
}

internal object SdkConfigSerializer : KSerializer<SdkConfig> {
    override val descriptor: SerialDescriptor = buildClassSerialDescriptor("SdkConfig")

    override fun deserialize(decoder: Decoder): SdkConfig {
        val jsonDecoder = decoder as? JsonDecoder
            ?: error("SdkConfigSerializer only supports JSON")
        val obj = jsonDecoder.decodeJsonElement().jsonObject
        val kind = obj["kind"]?.jsonPrimitive?.contentOrNull
        return when (kind) {
            "brand" -> jsonDecoder.json.decodeFromJsonElement(BrandConfig.serializer(), obj)
            "journey" -> jsonDecoder.json.decodeFromJsonElement(JourneyConfig.serializer(), obj)
            else -> error("Unknown SdkConfig kind: $kind")
        }
    }

    override fun serialize(encoder: Encoder, value: SdkConfig) {
        val jsonEncoder = encoder as? JsonEncoder
            ?: error("SdkConfigSerializer only supports JSON")
        when (value) {
            is BrandConfig -> jsonEncoder.encodeSerializableValue(BrandConfig.serializer(), value)
            is JourneyConfig -> jsonEncoder.encodeSerializableValue(JourneyConfig.serializer(), value)
        }
    }
}

@Serializable
data class BrandConfig(
    override val kind: String = "brand",
    override val schemaVersion: Int = 1,
    val key: String,
    val palette: String = "graphite-emerald",
    val colors: BrandColorsPair? = null,
    val overrides: BrandOverridesPair? = null,
    val appName: TextRef,
    val logoUrl: String,
    val radii: BrandRadii,
    val typography: BrandTypography,
    val locales: BrandLocales,
    val chrome: BrandChrome = BrandChrome(),
) : SdkConfig

@Serializable
data class BrandColorsPair(
    val light: BrandColorRoles,
    val dark: BrandColorRoles,
)

@Serializable
data class BrandOverridesPair(
    val light: BrandColorOverrides? = null,
    val dark: BrandColorOverrides? = null,
)

@Serializable
data class BrandColorRoles(
    val primary: String,
    val primaryHover: String,
    val primaryPressed: String,
    val onPrimary: String,
    val primarySubtle: String,
    val secondary: String,
    val onSecondary: String,
    val accent: String,
    val background: String,
    val surface: String,
    val surfaceElevated: String,
    val surfaceSubtle: String,
    val navigation: String,
    val navigationText: String,
    val navigationActive: String,
    val navigationActiveText: String,
    val textPrimary: String,
    val textSecondary: String,
    val textMuted: String,
    val border: String,
    val borderStrong: String,
    val focusRing: String,
    val success: String,
    val successBg: String,
    val warning: String,
    val warningBg: String,
    val error: String,
    val errorBg: String,
    val info: String,
    val infoBg: String,
    val disabledText: String,
    val disabledBg: String,
    val overlay: String,
)

@Serializable
data class BrandColorOverrides(
    val primary: String? = null,
    val primaryHover: String? = null,
    val primaryPressed: String? = null,
    val onPrimary: String? = null,
    val primarySubtle: String? = null,
    val secondary: String? = null,
    val onSecondary: String? = null,
    val accent: String? = null,
    val background: String? = null,
    val surface: String? = null,
    val surfaceElevated: String? = null,
    val surfaceSubtle: String? = null,
    val navigation: String? = null,
    val navigationText: String? = null,
    val navigationActive: String? = null,
    val navigationActiveText: String? = null,
    val textPrimary: String? = null,
    val textSecondary: String? = null,
    val textMuted: String? = null,
    val border: String? = null,
    val borderStrong: String? = null,
    val focusRing: String? = null,
    val success: String? = null,
    val successBg: String? = null,
    val warning: String? = null,
    val warningBg: String? = null,
    val error: String? = null,
    val errorBg: String? = null,
    val info: String? = null,
    val infoBg: String? = null,
    val disabledText: String? = null,
    val disabledBg: String? = null,
    val overlay: String? = null,
)

@Serializable
data class BrandRadii(
    val xs: Double,
    val sm: Double,
    val md: Double,
    val lg: Double,
    val xl: Double,
    val pill: Double,
)

@Serializable
data class BrandTypography(
    val font: FontConfig,
    val pageTitle: Double,
    val sectionTitle: Double,
    val body: Double,
    val small: Double,
    val caption: Double,
)

@Serializable
enum class FontPreset {
    @kotlinx.serialization.SerialName("inter") INTER,
    @kotlinx.serialization.SerialName("ibm-plex-sans") IBM_PLEX_SANS,
    @kotlinx.serialization.SerialName("noto-sans") NOTO_SANS,
    @kotlinx.serialization.SerialName("system") SYSTEM,
}

@Serializable
data class CustomFontFile(
    val weight: Int,
    val style: FontStyle,
    val url: String,
    val sha256: String,
)

@Serializable
enum class FontStyle {
    @kotlinx.serialization.SerialName("normal") NORMAL,
    @kotlinx.serialization.SerialName("italic") ITALIC,
}

@Serializable
data class CustomFont(
    val family: String,
    val files: List<CustomFontFile>,
)

@Serializable(with = FontConfigSerializer::class)
sealed interface FontConfig {
    @Serializable
    data class Preset(val preset: FontPreset) : FontConfig

    @Serializable
    data class Custom(val custom: CustomFont) : FontConfig
}

internal object FontConfigSerializer : KSerializer<FontConfig> {
    override val descriptor: SerialDescriptor = buildClassSerialDescriptor("FontConfig")

    override fun deserialize(decoder: Decoder): FontConfig {
        val jsonDecoder = decoder as? JsonDecoder ?: error("JSON only")
        val obj = jsonDecoder.decodeJsonElement().jsonObject
        return when {
            "preset" in obj -> jsonDecoder.json.decodeFromJsonElement(FontConfig.Preset.serializer(), obj)
            "custom" in obj -> jsonDecoder.json.decodeFromJsonElement(FontConfig.Custom.serializer(), obj)
            else -> error("Invalid FontConfig: $obj")
        }
    }

    override fun serialize(encoder: Encoder, value: FontConfig) {
        val jsonEncoder = encoder as? JsonEncoder ?: error("JSON only")
        when (value) {
            is FontConfig.Preset -> jsonEncoder.encodeSerializableValue(FontConfig.Preset.serializer(), value)
            is FontConfig.Custom -> jsonEncoder.encodeSerializableValue(FontConfig.Custom.serializer(), value)
        }
    }
}

@Serializable
data class BrandLocales(
    val default: String,
    val enabled: List<String>,
)

@Serializable
data class BrandChrome(
    val surfaces: ChromeSurfaces = ChromeSurfaces.NEUTRAL,
    val navigation: ChromeNavigation = ChromeNavigation.NEUTRAL,
)

@Serializable
enum class ChromeSurfaces {
    @kotlinx.serialization.SerialName("neutral") NEUTRAL,
    @kotlinx.serialization.SerialName("tinted") TINTED,
}

@Serializable
enum class ChromeNavigation {
    @kotlinx.serialization.SerialName("neutral") NEUTRAL,
    @kotlinx.serialization.SerialName("brand") BRAND,
}

@Serializable
data class JourneyConfig(
    override val kind: String = "journey",
    override val schemaVersion: Int = 1,
    val id: String,
    val version: Int,
    val minSdkVersion: String,
    val title: TextRef,
    val entry: JourneyEntry,
    val allowedOrigins: List<String>,
    val offline: OfflineConfig,
    val prefill: Map<String, String>? = null,
    val submitTargets: Map<String, SubmitTarget>,
    val steps: List<JourneyStep>,
    val startStep: String,
) : SdkConfig

@Serializable
data class JourneyEntry(
    val title: TextRef,
    val purpose: TextRef,
    val estimate: TextRef? = null,
)

@Serializable
data class OfflineConfig(
    val drafts: Boolean,
    val queue: Boolean,
    val maxAgeHours: Int,
)

internal fun encodeWithDiscriminator(
    encoder: Encoder,
    key: String,
    value: String,
    encodeBody: (JsonEncoder) -> JsonObject,
) {
    val jsonEncoder = encoder as? JsonEncoder ?: error("JSON only")
    val body = encodeBody(jsonEncoder)
    val merged = buildJsonObject {
        put(key, value)
        for ((k, v) in body) {
            if (k != key) put(k, v)
        }
    }
    jsonEncoder.encodeJsonElement(merged)
}
