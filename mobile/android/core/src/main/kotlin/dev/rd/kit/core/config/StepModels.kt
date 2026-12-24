package dev.rd.kit.core.config

import kotlinx.serialization.KSerializer
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.builtins.serializer
import kotlinx.serialization.descriptors.SerialDescriptor
import kotlinx.serialization.descriptors.buildClassSerialDescriptor
import kotlinx.serialization.encoding.Decoder
import kotlinx.serialization.encoding.Encoder
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonDecoder
import kotlinx.serialization.json.JsonEncoder
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

// --- CaptureRequest ---

@Serializable
enum class CaptureMode { PHOTO, SELFIE, LIVENESS, BARCODE, OCR, DOCUMENT }

@Serializable
enum class CameraLens { BACK, FRONT }

@Serializable
enum class CaptureOverlay { NONE, RECT, ID_CARD, A4, OVAL }

@Serializable
enum class FlashMode { AUTO, ON, OFF }

@Serializable
enum class LivenessChallenge { BLINK, SMILE, TURN_LEFT, TURN_RIGHT }

@Serializable
enum class BarcodeFormat {
    QR, AZTEC, CODE_128, CODE_39, EAN_13, EAN_8, PDF_417, DATA_MATRIX, ALL
}

@Serializable
enum class ScanParser {
    @SerialName("raw") RAW,
    @SerialName("panQr") PAN_QR,
    @SerialName("upiQr") UPI_QR,
}

@Serializable
enum class OcrExtractor {
    @SerialName("pan") PAN,
    @SerialName("regex") REGEX,
}

@Serializable
data class CaptureCount(val min: Int, val max: Int)

@Serializable
data class CaptureCompression(
    val maxDimension: Int,
    val quality: Int,
    val maxBytes: Int,
)

@Serializable
data class CaptureStamp(
    val dateTime: Boolean? = null,
    val latLong: Boolean? = null,
    val address: Boolean? = null,
)

@Serializable
data class CaptureFaceConfig(
    val minSizeRatio: Double? = null,
    val maxSizeRatio: Double? = null,
    val maxEulerY: Double? = null,
    val maxEulerZ: Double? = null,
    val minEyeOpenProb: Double? = null,
    val minBrightness: Double? = null,
    val maxBrightness: Double? = null,
    val minLaplacianVariance: Double? = null,
    val stableHoldMs: Int? = null,
)

@Serializable
data class CaptureLivenessConfig(
    val challenges: List<LivenessChallenge>? = null,
    val challengeCount: Int? = null,
    val smileThreshold: Double? = null,
    val yawThreshold: Double? = null,
    val timeoutMs: Int? = null,
    val maxAttempts: Int? = null,
)

@Serializable
data class CaptureScanConfig(
    val formats: List<BarcodeFormat>? = null,
    val parser: ScanParser? = null,
    val continuous: Boolean? = null,
)

@Serializable
data class CaptureOcrConfig(
    val extractor: OcrExtractor? = null,
    val pattern: String? = null,
    val live: Boolean? = null,
)

@Serializable
data class CaptureDocumentConfig(
    val allowMlKitScanner: Boolean? = null,
)

@Serializable
data class CaptureRequest(
    val mode: CaptureMode,
    val lens: CameraLens? = null,
    val overlay: CaptureOverlay? = null,
    val instructions: TextRef? = null,
    val sampleImageUrl: String? = null,
    val allowGallery: Boolean? = null,
    val count: CaptureCount? = null,
    val flash: FlashMode? = null,
    val compression: CaptureCompression? = null,
    val stamp: CaptureStamp? = null,
    val face: CaptureFaceConfig? = null,
    val liveness: CaptureLivenessConfig? = null,
    val scan: CaptureScanConfig? = null,
    val ocr: CaptureOcrConfig? = null,
    val document: CaptureDocumentConfig? = null,
)

// --- SubmitTarget ---

@Serializable
enum class SubmitMethod { POST, PUT }

@Serializable
enum class SubmitBodyFormat {
    @SerialName("json") JSON,
    @SerialName("multipart") MULTIPART,
}

@Serializable
enum class FileUploadMode {
    @SerialName("uploadFirst") UPLOAD_FIRST,
    @SerialName("inline") INLINE,
}

@Serializable
data class SubmitFilesConfig(
    val mode: FileUploadMode,
    val uploadEndpoint: String? = null,
    val fileField: String,
    val resultPath: String? = null,
    val fileNamePattern: String? = null,
)

@Serializable(with = HttpStatusMatcherSerializer::class)
sealed interface HttpStatusMatcher {
    data object TwoXx : HttpStatusMatcher
    data class Codes(val codes: List<Int>) : HttpStatusMatcher
}

internal object HttpStatusMatcherSerializer : KSerializer<HttpStatusMatcher> {
    override val descriptor: SerialDescriptor = buildClassSerialDescriptor("HttpStatusMatcher")

    override fun deserialize(decoder: Decoder): HttpStatusMatcher {
        val jsonDecoder = decoder as? JsonDecoder ?: error("JSON only")
        val elem = jsonDecoder.decodeJsonElement()
        return when (elem) {
            is JsonPrimitive -> {
                require(elem.contentOrNull == "2xx") { "Expected '2xx', got ${elem.contentOrNull}" }
                HttpStatusMatcher.TwoXx
            }
            is JsonArray -> HttpStatusMatcher.Codes(elem.map { it.jsonPrimitive.int })
            else -> error("Invalid httpStatus matcher: $elem")
        }
    }

    override fun serialize(encoder: Encoder, value: HttpStatusMatcher) {
        val jsonEncoder = encoder as? JsonEncoder ?: error("JSON only")
        when (value) {
            HttpStatusMatcher.TwoXx -> jsonEncoder.encodeString("2xx")
            is HttpStatusMatcher.Codes ->
                jsonEncoder.encodeSerializableValue(ListSerializer(Int.serializer()), value.codes)
        }
    }
}

@Serializable
enum class SubmitWire {
    @SerialName("flat") FLAT,
    @SerialName("bff") BFF,
}

@Serializable
data class SubmitSuccessConfig(
    val httpStatus: HttpStatusMatcher,
    val jsonPath: String? = null,
    val equals: JsonPrimitive? = null,
)

@Serializable
data class SessionExpiredConfig(
    val httpStatus: List<Int>,
    val htmlBody: Boolean,
)

@Serializable
enum class ComputedKind {
    @SerialName("distanceKm") DISTANCE_KM,
    @SerialName("address") ADDRESS,
    @SerialName("joinFields") JOIN_FIELDS,
}

@Serializable
data class ComputedField(
    val payloadKey: String,
    val kind: ComputedKind,
    val from: String? = null,
    val to: String? = null,
    val fields: List<String>? = null,
    val sep: String? = null,
    val fallback: String? = null,
)

@Serializable
data class SubmitTarget(
    val endpoint: String,
    val method: SubmitMethod,
    val body: SubmitBodyFormat,
    val files: SubmitFilesConfig? = null,
    val staticFields: Map<String, JsonPrimitive>? = null,
    val transforms: Map<String, List<FieldTransform>>? = null,
    /** Client-computed wire values (flat wire): distance, reverse-geocoded address, joined fields. */
    val computed: List<ComputedField>? = null,
    val success: SubmitSuccessConfig,
    val messagePath: String? = null,
    val referencePath: String? = null,
    val nextStepPath: String? = null,
    val sessionExpired: SessionExpiredConfig? = null,
    val wire: SubmitWire = SubmitWire.FLAT,
)

// --- NextTarget ---

@Serializable
data class NextBranch(
    val whenCondition: Condition? = null,
    val goto: String,
)

/**
 * Custom serializer for NextBranch because `when` is a Kotlin keyword;
 * maps JSON `"when"` <-> `whenCondition`.
 */
@Serializable
internal data class NextBranchWire(
    val `when`: Condition? = null,
    val goto: String,
)

@Serializable(with = NextTargetSerializer::class)
sealed interface NextTarget {
    data class Direct(val stepId: String) : NextTarget
    data class Conditional(val branches: List<NextBranch>) : NextTarget
}

internal object NextTargetSerializer : KSerializer<NextTarget> {
    override val descriptor: SerialDescriptor = buildClassSerialDescriptor("NextTarget")

    override fun deserialize(decoder: Decoder): NextTarget {
        val jsonDecoder = decoder as? JsonDecoder ?: error("JSON only")
        val elem = jsonDecoder.decodeJsonElement()
        return when (elem) {
            is JsonPrimitive -> NextTarget.Direct(elem.content)
            is JsonArray -> {
                val list = elem.map {
                    val wire = jsonDecoder.json.decodeFromJsonElement(NextBranchWire.serializer(), it)
                    NextBranch(whenCondition = wire.`when`, goto = wire.goto)
                }
                NextTarget.Conditional(list)
            }
            else -> error("Invalid NextTarget: $elem")
        }
    }

    override fun serialize(encoder: Encoder, value: NextTarget) {
        val jsonEncoder = encoder as? JsonEncoder ?: error("JSON only")
        when (value) {
            is NextTarget.Direct -> jsonEncoder.encodeString(value.stepId)
            is NextTarget.Conditional -> {
                val wires = value.branches.map { NextBranchWire(`when` = it.whenCondition, goto = it.goto) }
                jsonEncoder.encodeSerializableValue(ListSerializer(NextBranchWire.serializer()), wires)
            }
        }
    }
}

// --- Steps ---

@Serializable
data class ChoiceOption(
    val value: String,
    val label: TextRef,
    val description: TextRef? = null,
    val icon: String? = null,
    val goto: String? = null,
    val hostAction: String? = null,
)

@Serializable
data class FormPage(
    val id: String,
    val title: TextRef? = null,
    val fields: List<FormField>,
)

@Serializable
enum class ResultMessageSource {
    @SerialName("serverOrDefault") SERVER_OR_DEFAULT,
    @SerialName("serverOnly") SERVER_ONLY,
    @SerialName("defaultOnly") DEFAULT_ONLY,
}

@Serializable
enum class ResultActionKind {
    @SerialName("done") DONE,
    @SerialName("hostAction") HOST_ACTION,
    @SerialName("goto") GOTO,
}

@Serializable
data class ResultAction(
    val label: TextRef,
    val kind: ResultActionKind,
    val hostAction: String? = null,
    val goto: String? = null,
)

@Serializable(with = JourneyStepSerializer::class)
sealed interface JourneyStep {
    val id: String
    val kind: String
}

@Serializable
data class CaptureStep(
    override val id: String,
    override val kind: String = "capture",
    val title: TextRef,
    val group: TextRef? = null,
    val capture: CaptureRequest,
    val outputKey: String? = null,
    val required: Boolean,
    val requiredIf: Condition? = null,
    val next: NextTarget,
) : JourneyStep

@Serializable
data class ChoiceStep(
    override val id: String,
    override val kind: String = "choice",
    val title: TextRef,
    val subtitle: TextRef? = null,
    val group: TextRef? = null,
    val outputKey: String? = null,
    val options: List<ChoiceOption>,
) : JourneyStep

@Serializable
data class FormStep(
    override val id: String,
    override val kind: String = "form",
    val title: TextRef,
    val group: TextRef? = null,
    val pages: List<FormPage>,
    val next: NextTarget,
) : JourneyStep

@Serializable
data class ScheduleStep(
    override val id: String,
    override val kind: String = "schedule",
    val title: TextRef,
    val group: TextRef? = null,
    val minDate: String,
    val maxDate: String? = null,
    val notPastIfToday: Boolean,
    val durationMinutes: Int,
    val dateKey: String? = null,
    val startTimeKey: String? = null,
    val endTimeKey: String? = null,
    val detailsRequired: Boolean? = null,
    val remarksRequired: Boolean,
    val remarksRequiredIf: Condition? = null,
    val remarksRules: List<ValidationRule>? = null,
    val next: NextTarget,
) : JourneyStep

@Serializable
data class ReviewStep(
    override val id: String,
    override val kind: String = "review",
    val title: TextRef,
    val group: TextRef? = null,
    val editableSteps: List<String>? = null,
    val next: NextTarget,
) : JourneyStep

@Serializable
data class SubmitStep(
    override val id: String,
    override val kind: String = "submit",
    val title: TextRef,
    val group: TextRef? = null,
    val targetId: String,
    val next: NextTarget,
) : JourneyStep

@Serializable
data class ResultStep(
    override val id: String,
    override val kind: String = "result",
    val title: TextRef,
    val group: TextRef? = null,
    val messageSource: ResultMessageSource,
    val defaultMessage: TextRef,
    val actions: List<ResultAction>,
) : JourneyStep

@Serializable
data class HostActionStep(
    override val id: String,
    override val kind: String = "hostAction",
    val title: TextRef? = null,
    val group: TextRef? = null,
    val actionId: String,
    val returnKeys: List<String>,
) : JourneyStep

@Serializable
data class UnsupportedStep(
    override val id: String = "",
    override val kind: String,
) : JourneyStep

internal object JourneyStepSerializer : KSerializer<JourneyStep> {
    override val descriptor: SerialDescriptor = buildClassSerialDescriptor("JourneyStep")

    override fun deserialize(decoder: Decoder): JourneyStep {
        val jsonDecoder = decoder as? JsonDecoder ?: error("JSON only")
        val obj = jsonDecoder.decodeJsonElement().jsonObject
        val kind = obj["kind"]?.jsonPrimitive?.contentOrNull ?: "unknown"
        return when (kind) {
            "capture" -> jsonDecoder.json.decodeFromJsonElement(CaptureStep.serializer(), obj)
            "choice" -> jsonDecoder.json.decodeFromJsonElement(ChoiceStep.serializer(), obj)
            "form" -> jsonDecoder.json.decodeFromJsonElement(FormStep.serializer(), obj)
            "schedule" -> jsonDecoder.json.decodeFromJsonElement(ScheduleStep.serializer(), obj)
            "review" -> jsonDecoder.json.decodeFromJsonElement(ReviewStep.serializer(), obj)
            "submit" -> jsonDecoder.json.decodeFromJsonElement(SubmitStep.serializer(), obj)
            "result" -> jsonDecoder.json.decodeFromJsonElement(ResultStep.serializer(), obj)
            "hostAction" -> jsonDecoder.json.decodeFromJsonElement(HostActionStep.serializer(), obj)
            else -> UnsupportedStep(
                id = obj["id"]?.jsonPrimitive?.contentOrNull ?: "",
                kind = kind,
            )
        }
    }

    override fun serialize(encoder: Encoder, value: JourneyStep) {
        val jsonEncoder = encoder as? JsonEncoder ?: error("JSON only")
        when (value) {
            is CaptureStep -> jsonEncoder.encodeSerializableValue(CaptureStep.serializer(), value)
            is ChoiceStep -> jsonEncoder.encodeSerializableValue(ChoiceStep.serializer(), value)
            is FormStep -> jsonEncoder.encodeSerializableValue(FormStep.serializer(), value)
            is ScheduleStep -> jsonEncoder.encodeSerializableValue(ScheduleStep.serializer(), value)
            is ReviewStep -> jsonEncoder.encodeSerializableValue(ReviewStep.serializer(), value)
            is SubmitStep -> jsonEncoder.encodeSerializableValue(SubmitStep.serializer(), value)
            is ResultStep -> jsonEncoder.encodeSerializableValue(ResultStep.serializer(), value)
            is HostActionStep -> jsonEncoder.encodeSerializableValue(HostActionStep.serializer(), value)
            is UnsupportedStep -> jsonEncoder.encodeSerializableValue(UnsupportedStep.serializer(), value)
        }
    }
}
