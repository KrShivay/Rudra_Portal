package dev.rd.kit.core.config

import kotlinx.serialization.KSerializer
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.descriptors.PrimitiveKind
import kotlinx.serialization.descriptors.PrimitiveSerialDescriptor
import kotlinx.serialization.descriptors.SerialDescriptor
import kotlinx.serialization.descriptors.buildClassSerialDescriptor
import kotlinx.serialization.encoding.Decoder
import kotlinx.serialization.encoding.Encoder
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonDecoder
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonEncoder
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

@Serializable(with = FieldTypeSerializer::class)
enum class FieldType(val wireName: String) {
    TEXT("text"),
    MULTILINE("multiline"),
    NUMBER("number"),
    AMOUNT("amount"),
    MOBILE("mobile"),
    EMAIL("email"),
    PAN("pan"),
    AADHAAR("aadhaar"),
    PINCODE("pincode"),
    IFSC("ifsc"),
    SELECT("select"),
    SEARCHABLE_SELECT("searchableSelect"),
    MULTISELECT("multiselect"),
    RADIO("radio"),
    CHECKBOX("checkbox"),
    CONSENT("consent"),
    TOGGLE("toggle"),
    DATE("date"),
    TIME("time"),
    ADDRESS_BLOCK("addressBlock"),
    PHOTO("photo"),
    DOCUMENT("document"),
    BARCODE("barcode"),
    OCR("ocr"),
    LOCATION_STAMP("locationStamp"),
    SECTION_HEADER("sectionHeader"),
    INFO_BANNER("infoBanner"),
    DIVIDER("divider"),
    UNSUPPORTED("unsupported");

    companion object {
        private val byWire = entries.filter { it != UNSUPPORTED }.associateBy { it.wireName }
        fun fromWire(value: String): FieldType = byWire[value] ?: UNSUPPORTED
    }
}

internal object FieldTypeSerializer : KSerializer<FieldType> {
    override val descriptor: SerialDescriptor =
        PrimitiveSerialDescriptor("FieldType", PrimitiveKind.STRING)

    override fun deserialize(decoder: Decoder): FieldType =
        FieldType.fromWire(decoder.decodeString())

    override fun serialize(encoder: Encoder, value: FieldType) {
        encoder.encodeString(value.wireName)
    }
}

@Serializable
data class FieldLayout(
    val row: Int? = null,
    val weight: Double? = null,
)

/** Values-map suffix under which the selected option flags of a field are published (`<key>#flags`). */
const val OPTION_FLAGS_SUFFIX = "#flags"

@Serializable
data class StaticOption(
    val value: String,
    val label: TextRef,
    val flags: List<String>? = null,
)

@Serializable
data class DynamicOptions(
    val source: String,
    val parentField: String? = null,
    val searchable: Boolean? = null,
)

@Serializable(with = FieldOptionsSerializer::class)
sealed interface FieldOptions {
    data class Static(val items: List<StaticOption>) : FieldOptions
    data class Dynamic(val config: DynamicOptions) : FieldOptions
}

internal object FieldOptionsSerializer : KSerializer<FieldOptions> {
    override val descriptor: SerialDescriptor = buildClassSerialDescriptor("FieldOptions")

    override fun deserialize(decoder: Decoder): FieldOptions {
        val jsonDecoder = decoder as? JsonDecoder ?: error("JSON only")
        val elem = jsonDecoder.decodeJsonElement()
        return when (elem) {
            is JsonArray -> FieldOptions.Static(
                jsonDecoder.json.decodeFromJsonElement(ListSerializer(StaticOption.serializer()), elem),
            )
            is JsonObject -> FieldOptions.Dynamic(
                jsonDecoder.json.decodeFromJsonElement(DynamicOptions.serializer(), elem),
            )
            else -> error("Invalid FieldOptions: $elem")
        }
    }

    override fun serialize(encoder: Encoder, value: FieldOptions) {
        val jsonEncoder = encoder as? JsonEncoder ?: error("JSON only")
        when (value) {
            is FieldOptions.Static ->
                jsonEncoder.encodeSerializableValue(ListSerializer(StaticOption.serializer()), value.items)
            is FieldOptions.Dynamic ->
                jsonEncoder.encodeSerializableValue(DynamicOptions.serializer(), value.config)
        }
    }
}

@Serializable
data class AddressPart(
    val payloadKey: String,
    val label: TextRef,
    val required: Boolean,
    val requiredIf: Condition? = null,
    val rules: List<ValidationRule>? = null,
)

@Serializable
data class AddressParts(
    val line: AddressPart? = null,
    val pincode: AddressPart? = null,
    val city: AddressPart? = null,
    val subDistrict: AddressPart? = null,
    val district: AddressPart? = null,
    val state: AddressPart? = null,
)

@Serializable
data class AddressConfig(
    val allowNearbyPlaces: Boolean? = null,
    val allowPincodeLookup: Boolean? = null,
    val allowManual: Boolean? = null,
    val nearbySource: String? = null,
    val sourcePayloadKey: String? = null,
    val parts: AddressParts? = null,
)

@Serializable
data class LocationConfig(
    val blockMock: Boolean? = null,
    val requirePrecise: Boolean? = null,
    val maxAgeMs: Int? = null,
    val timeoutMs: Int? = null,
    val disclosure: TextRef? = null,
)

@Serializable
data class FormField(
    val key: String,
    val type: FieldType,
    val label: TextRef? = null,
    val placeholder: TextRef? = null,
    val help: TextRef? = null,
    val default: JsonElement? = null,
    val prefill: String? = null,
    val required: Boolean? = null,
    val disabled: Boolean? = null,
    val visibleIf: Condition? = null,
    val enabledIf: Condition? = null,
    val requiredIf: Condition? = null,
    val rules: List<ValidationRule>? = null,
    val layout: FieldLayout? = null,
    val options: FieldOptions? = null,
    val payloadKey: String? = null,
    val sensitive: Boolean? = null,
    val capture: CaptureRequest? = null,
    val addressConfig: AddressConfig? = null,
    val locationConfig: LocationConfig? = null,
)

// --- Conditions ---

@Serializable
enum class ConditionOp {
    @SerialName("eq") EQ,
    @SerialName("ne") NE,
    @SerialName("in") IN,
    @SerialName("notIn") NOT_IN,
    @SerialName("empty") EMPTY,
    @SerialName("notEmpty") NOT_EMPTY,
    @SerialName("gt") GT,
    @SerialName("lt") LT,
    /** True when a selected option of `field` carries the flag in `value` (`<field>#flags` in the values). */
    @SerialName("hasFlag") HAS_FLAG,
}

@Serializable(with = ConditionSerializer::class)
sealed interface Condition {
    @Serializable
    data class All(val all: List<Condition>) : Condition

    @Serializable
    data class Any(val any: List<Condition>) : Condition

    @Serializable
    data class Leaf(
        val field: String,
        val op: ConditionOp,
        val value: JsonElement? = null,
    ) : Condition
}

internal object ConditionSerializer : KSerializer<Condition> {
    override val descriptor: SerialDescriptor = buildClassSerialDescriptor("Condition")

    override fun deserialize(decoder: Decoder): Condition {
        val jsonDecoder = decoder as? JsonDecoder ?: error("JSON only")
        val obj = jsonDecoder.decodeJsonElement().jsonObject
        return when {
            "all" in obj -> jsonDecoder.json.decodeFromJsonElement(Condition.All.serializer(), obj)
            "any" in obj -> jsonDecoder.json.decodeFromJsonElement(Condition.Any.serializer(), obj)
            else -> jsonDecoder.json.decodeFromJsonElement(Condition.Leaf.serializer(), obj)
        }
    }

    override fun serialize(encoder: Encoder, value: Condition) {
        val jsonEncoder = encoder as? JsonEncoder ?: error("JSON only")
        when (value) {
            is Condition.All -> jsonEncoder.encodeSerializableValue(Condition.All.serializer(), value)
            is Condition.Any -> jsonEncoder.encodeSerializableValue(Condition.Any.serializer(), value)
            is Condition.Leaf -> jsonEncoder.encodeSerializableValue(Condition.Leaf.serializer(), value)
        }
    }
}

// --- ValidationRule ---

@Serializable(with = ValidationRuleSerializer::class)
sealed interface ValidationRule {
    val message: TextRef

    @Serializable
    data class Required(override val message: TextRef) : ValidationRule

    @Serializable
    data class MinLength(val min: Int, override val message: TextRef) : ValidationRule

    @Serializable
    data class MaxLength(val max: Int, override val message: TextRef) : ValidationRule

    @Serializable
    data class Pattern(val pattern: String, override val message: TextRef) : ValidationRule

    @Serializable
    data class Min(val min: Double, override val message: TextRef) : ValidationRule

    @Serializable
    data class Max(val max: Double, override val message: TextRef) : ValidationRule

    @Serializable
    data class DateMin(val date: String, override val message: TextRef) : ValidationRule

    @Serializable
    data class DateMax(val date: String, override val message: TextRef) : ValidationRule

    @Serializable
    data class TimeNotPastIfToday(val dateField: String, override val message: TextRef) : ValidationRule

    @Serializable
    data class TimeNotFutureIfToday(val dateField: String, override val message: TextRef) : ValidationRule

    @Serializable
    data class MobileIn(override val message: TextRef) : ValidationRule

    @Serializable
    data class Email(override val message: TextRef) : ValidationRule

    @Serializable
    data class Pincode(override val message: TextRef) : ValidationRule

    @Serializable
    data class Pan(override val message: TextRef) : ValidationRule

    @Serializable
    data class Aadhaar(override val message: TextRef) : ValidationRule

    @Serializable
    data class Ifsc(override val message: TextRef) : ValidationRule

    @Serializable
    data class LatinOnly(override val message: TextRef) : ValidationRule

    @Serializable
    data class EqualsField(val field: String, override val message: TextRef) : ValidationRule

    @Serializable
    data class FileCount(val min: Int? = null, val max: Int? = null, override val message: TextRef) : ValidationRule

    @Serializable
    data class FileSize(val maxBytes: Long, override val message: TextRef) : ValidationRule

    @Serializable
    data class FileMime(val mimeTypes: List<String>, override val message: TextRef) : ValidationRule

    @Serializable
    data class FaceRequired(
        val minFaces: Int? = null,
        val maxFaces: Int? = null,
        override val message: TextRef,
    ) : ValidationRule

    @Serializable
    data class LivenessRequired(override val message: TextRef) : ValidationRule

    @Serializable
    data class Unsupported(
        val type: String,
        override val message: TextRef = TextRef("sdk.validation.unsupported", "Unsupported rule"),
    ) : ValidationRule
}

internal object ValidationRuleSerializer : KSerializer<ValidationRule> {
    override val descriptor: SerialDescriptor = buildClassSerialDescriptor("ValidationRule")

    override fun deserialize(decoder: Decoder): ValidationRule {
        val jsonDecoder = decoder as? JsonDecoder ?: error("JSON only")
        val obj = jsonDecoder.decodeJsonElement().jsonObject
        val type = obj["type"]?.jsonPrimitive?.contentOrNull ?: "unknown"
        return when (type) {
            "required" -> jsonDecoder.json.decodeFromJsonElement(ValidationRule.Required.serializer(), obj)
            "minLength" -> jsonDecoder.json.decodeFromJsonElement(ValidationRule.MinLength.serializer(), obj)
            "maxLength" -> jsonDecoder.json.decodeFromJsonElement(ValidationRule.MaxLength.serializer(), obj)
            "pattern" -> jsonDecoder.json.decodeFromJsonElement(ValidationRule.Pattern.serializer(), obj)
            "min" -> jsonDecoder.json.decodeFromJsonElement(ValidationRule.Min.serializer(), obj)
            "max" -> jsonDecoder.json.decodeFromJsonElement(ValidationRule.Max.serializer(), obj)
            "dateMin" -> jsonDecoder.json.decodeFromJsonElement(ValidationRule.DateMin.serializer(), obj)
            "dateMax" -> jsonDecoder.json.decodeFromJsonElement(ValidationRule.DateMax.serializer(), obj)
            "timeNotPastIfToday" -> jsonDecoder.json.decodeFromJsonElement(ValidationRule.TimeNotPastIfToday.serializer(), obj)
            "timeNotFutureIfToday" -> jsonDecoder.json.decodeFromJsonElement(ValidationRule.TimeNotFutureIfToday.serializer(), obj)
            "mobileIN" -> jsonDecoder.json.decodeFromJsonElement(ValidationRule.MobileIn.serializer(), obj)
            "email" -> jsonDecoder.json.decodeFromJsonElement(ValidationRule.Email.serializer(), obj)
            "pincode" -> jsonDecoder.json.decodeFromJsonElement(ValidationRule.Pincode.serializer(), obj)
            "pan" -> jsonDecoder.json.decodeFromJsonElement(ValidationRule.Pan.serializer(), obj)
            "aadhaar" -> jsonDecoder.json.decodeFromJsonElement(ValidationRule.Aadhaar.serializer(), obj)
            "ifsc" -> jsonDecoder.json.decodeFromJsonElement(ValidationRule.Ifsc.serializer(), obj)
            "latinOnly" -> jsonDecoder.json.decodeFromJsonElement(ValidationRule.LatinOnly.serializer(), obj)
            "equalsField" -> jsonDecoder.json.decodeFromJsonElement(ValidationRule.EqualsField.serializer(), obj)
            "fileCount" -> jsonDecoder.json.decodeFromJsonElement(ValidationRule.FileCount.serializer(), obj)
            "fileSize" -> jsonDecoder.json.decodeFromJsonElement(ValidationRule.FileSize.serializer(), obj)
            "fileMime" -> jsonDecoder.json.decodeFromJsonElement(ValidationRule.FileMime.serializer(), obj)
            "faceRequired" -> jsonDecoder.json.decodeFromJsonElement(ValidationRule.FaceRequired.serializer(), obj)
            "livenessRequired" -> jsonDecoder.json.decodeFromJsonElement(ValidationRule.LivenessRequired.serializer(), obj)
            else -> ValidationRule.Unsupported(
                type = type,
                message = obj["message"]?.let {
                    jsonDecoder.json.decodeFromJsonElement(TextRef.serializer(), it)
                } ?: TextRef("sdk.validation.unsupported", "Unsupported rule"),
            )
        }
    }

    override fun serialize(encoder: Encoder, value: ValidationRule) {
        when (value) {
            is ValidationRule.Required -> encodeWithDiscriminator(encoder, "type", "required") {
                it.json.encodeToJsonElement(ValidationRule.Required.serializer(), value).jsonObject
            }
            is ValidationRule.MinLength -> encodeWithDiscriminator(encoder, "type", "minLength") {
                it.json.encodeToJsonElement(ValidationRule.MinLength.serializer(), value).jsonObject
            }
            is ValidationRule.MaxLength -> encodeWithDiscriminator(encoder, "type", "maxLength") {
                it.json.encodeToJsonElement(ValidationRule.MaxLength.serializer(), value).jsonObject
            }
            is ValidationRule.Pattern -> encodeWithDiscriminator(encoder, "type", "pattern") {
                it.json.encodeToJsonElement(ValidationRule.Pattern.serializer(), value).jsonObject
            }
            is ValidationRule.Min -> encodeWithDiscriminator(encoder, "type", "min") {
                it.json.encodeToJsonElement(ValidationRule.Min.serializer(), value).jsonObject
            }
            is ValidationRule.Max -> encodeWithDiscriminator(encoder, "type", "max") {
                it.json.encodeToJsonElement(ValidationRule.Max.serializer(), value).jsonObject
            }
            is ValidationRule.DateMin -> encodeWithDiscriminator(encoder, "type", "dateMin") {
                it.json.encodeToJsonElement(ValidationRule.DateMin.serializer(), value).jsonObject
            }
            is ValidationRule.DateMax -> encodeWithDiscriminator(encoder, "type", "dateMax") {
                it.json.encodeToJsonElement(ValidationRule.DateMax.serializer(), value).jsonObject
            }
            is ValidationRule.TimeNotPastIfToday -> encodeWithDiscriminator(encoder, "type", "timeNotPastIfToday") {
                it.json.encodeToJsonElement(ValidationRule.TimeNotPastIfToday.serializer(), value).jsonObject
            }
            is ValidationRule.TimeNotFutureIfToday -> encodeWithDiscriminator(encoder, "type", "timeNotFutureIfToday") {
                it.json.encodeToJsonElement(ValidationRule.TimeNotFutureIfToday.serializer(), value).jsonObject
            }
            is ValidationRule.MobileIn -> encodeWithDiscriminator(encoder, "type", "mobileIN") {
                it.json.encodeToJsonElement(ValidationRule.MobileIn.serializer(), value).jsonObject
            }
            is ValidationRule.Email -> encodeWithDiscriminator(encoder, "type", "email") {
                it.json.encodeToJsonElement(ValidationRule.Email.serializer(), value).jsonObject
            }
            is ValidationRule.Pincode -> encodeWithDiscriminator(encoder, "type", "pincode") {
                it.json.encodeToJsonElement(ValidationRule.Pincode.serializer(), value).jsonObject
            }
            is ValidationRule.Pan -> encodeWithDiscriminator(encoder, "type", "pan") {
                it.json.encodeToJsonElement(ValidationRule.Pan.serializer(), value).jsonObject
            }
            is ValidationRule.Aadhaar -> encodeWithDiscriminator(encoder, "type", "aadhaar") {
                it.json.encodeToJsonElement(ValidationRule.Aadhaar.serializer(), value).jsonObject
            }
            is ValidationRule.Ifsc -> encodeWithDiscriminator(encoder, "type", "ifsc") {
                it.json.encodeToJsonElement(ValidationRule.Ifsc.serializer(), value).jsonObject
            }
            is ValidationRule.LatinOnly -> encodeWithDiscriminator(encoder, "type", "latinOnly") {
                it.json.encodeToJsonElement(ValidationRule.LatinOnly.serializer(), value).jsonObject
            }
            is ValidationRule.EqualsField -> encodeWithDiscriminator(encoder, "type", "equalsField") {
                it.json.encodeToJsonElement(ValidationRule.EqualsField.serializer(), value).jsonObject
            }
            is ValidationRule.FileCount -> encodeWithDiscriminator(encoder, "type", "fileCount") {
                it.json.encodeToJsonElement(ValidationRule.FileCount.serializer(), value).jsonObject
            }
            is ValidationRule.FileSize -> encodeWithDiscriminator(encoder, "type", "fileSize") {
                it.json.encodeToJsonElement(ValidationRule.FileSize.serializer(), value).jsonObject
            }
            is ValidationRule.FileMime -> encodeWithDiscriminator(encoder, "type", "fileMime") {
                it.json.encodeToJsonElement(ValidationRule.FileMime.serializer(), value).jsonObject
            }
            is ValidationRule.FaceRequired -> encodeWithDiscriminator(encoder, "type", "faceRequired") {
                it.json.encodeToJsonElement(ValidationRule.FaceRequired.serializer(), value).jsonObject
            }
            is ValidationRule.LivenessRequired -> encodeWithDiscriminator(encoder, "type", "livenessRequired") {
                it.json.encodeToJsonElement(ValidationRule.LivenessRequired.serializer(), value).jsonObject
            }
            is ValidationRule.Unsupported -> encodeWithDiscriminator(encoder, "type", value.type) {
                it.json.encodeToJsonElement(ValidationRule.Unsupported.serializer(), value).jsonObject
            }
        }
    }
}

// --- FieldTransform ---

@Serializable(with = FieldTransformSerializer::class)
sealed interface FieldTransform {
    @Serializable
    data object WrapArray : FieldTransform

    @Serializable
    data class Join(val sep: String) : FieldTransform

    @Serializable
    data class Split(val sep: String) : FieldTransform

    @Serializable
    data object ToNumber : FieldTransform

    @Serializable
    data object ToString : FieldTransform

    @Serializable
    data object Trim : FieldTransform

    @Serializable
    data object Upper : FieldTransform

    @Serializable
    data object Lower : FieldTransform

    @Serializable
    data class DateFormat(val pattern: String) : FieldTransform

    @Serializable
    data class Constant(val value: JsonPrimitive) : FieldTransform
}

internal object FieldTransformSerializer : KSerializer<FieldTransform> {
    override val descriptor: SerialDescriptor = buildClassSerialDescriptor("FieldTransform")

    override fun deserialize(decoder: Decoder): FieldTransform {
        val jsonDecoder = decoder as? JsonDecoder ?: error("JSON only")
        val obj = jsonDecoder.decodeJsonElement().jsonObject
        val type = obj["type"]?.jsonPrimitive?.contentOrNull
        return when (type) {
            "wrapArray" -> FieldTransform.WrapArray
            "join" -> jsonDecoder.json.decodeFromJsonElement(FieldTransform.Join.serializer(), obj)
            "split" -> jsonDecoder.json.decodeFromJsonElement(FieldTransform.Split.serializer(), obj)
            "toNumber" -> FieldTransform.ToNumber
            "toString" -> FieldTransform.ToString
            "trim" -> FieldTransform.Trim
            "upper" -> FieldTransform.Upper
            "lower" -> FieldTransform.Lower
            "dateFormat" -> jsonDecoder.json.decodeFromJsonElement(FieldTransform.DateFormat.serializer(), obj)
            "constant" -> jsonDecoder.json.decodeFromJsonElement(FieldTransform.Constant.serializer(), obj)
            else -> error("Unknown FieldTransform type: $type")
        }
    }

    override fun serialize(encoder: Encoder, value: FieldTransform) {
        when (value) {
            FieldTransform.WrapArray -> encodeWithDiscriminator(encoder, "type", "wrapArray") { JsonObject(emptyMap()) }
            is FieldTransform.Join -> encodeWithDiscriminator(encoder, "type", "join") {
                it.json.encodeToJsonElement(FieldTransform.Join.serializer(), value).jsonObject
            }
            is FieldTransform.Split -> encodeWithDiscriminator(encoder, "type", "split") {
                it.json.encodeToJsonElement(FieldTransform.Split.serializer(), value).jsonObject
            }
            FieldTransform.ToNumber -> encodeWithDiscriminator(encoder, "type", "toNumber") { JsonObject(emptyMap()) }
            FieldTransform.ToString -> encodeWithDiscriminator(encoder, "type", "toString") { JsonObject(emptyMap()) }
            FieldTransform.Trim -> encodeWithDiscriminator(encoder, "type", "trim") { JsonObject(emptyMap()) }
            FieldTransform.Upper -> encodeWithDiscriminator(encoder, "type", "upper") { JsonObject(emptyMap()) }
            FieldTransform.Lower -> encodeWithDiscriminator(encoder, "type", "lower") { JsonObject(emptyMap()) }
            is FieldTransform.DateFormat -> encodeWithDiscriminator(encoder, "type", "dateFormat") {
                it.json.encodeToJsonElement(FieldTransform.DateFormat.serializer(), value).jsonObject
            }
            is FieldTransform.Constant -> encodeWithDiscriminator(encoder, "type", "constant") {
                it.json.encodeToJsonElement(FieldTransform.Constant.serializer(), value).jsonObject
            }
        }
    }
}
