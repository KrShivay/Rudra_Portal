package dev.rd.kit.camera

import dev.rd.kit.core.config.TextRef
import kotlinx.serialization.Serializable

@Serializable
enum class CaptureMode {
    PHOTO,
    SELFIE,
    LIVENESS,
    BARCODE_QR,
    OCR,
    DOCUMENT,
}

@Serializable
enum class CameraLens {
    BACK,
    FRONT,
}

@Serializable
enum class GuideOverlay {
    NONE,
    RECT,
    ID_CARD,
    A4,
    OVAL,
}

@Serializable
data class CompressionConfig(
    val maxDimension: Int = 2048,
    val quality: Int = 70,
    val maxBytes: Long = 5L * 1024L * 1024L,
)

@Serializable
data class LocationStamp(
    val text: String,
    val lat: Double? = null,
    val lon: Double? = null,
    val timestampIso: String? = null,
)

@Serializable
data class SelfieQualityConfig(
    val minSizeRatio: Float = 0.35f,
    val maxSizeRatio: Float = 0.80f,
    val maxEulerYDeg: Float = 15f,
    val maxEulerZDeg: Float = 15f,
    val minEyeOpenProb: Float = 0.6f,
    val minBrightness: Float = 40f,
    val maxBrightness: Float = 230f,
    val minBlurVariance: Float = 40f,
    val stableHoldMs: Long = 700L,
)

@Serializable
enum class LivenessChallenge {
    BLINK,
    SMILE,
    TURN_LEFT,
    TURN_RIGHT,
}

@Serializable
data class LivenessConfig(
    val challengeCount: Int = 2,
    val challengeTimeoutMs: Long = 8_000L,
    val maxAttempts: Int = 3,
    val minSmileProb: Float = 0.8f,
    val minTurnYawDeg: Float = 20f,
    val frontalYawToleranceDeg: Float = 15f,
    val blinkClosedThreshold: Float = 0.25f,
    val blinkOpenThreshold: Float = 0.6f,
)

@Serializable
enum class ScanParserKind {
    RAW,
    PAN_QR,
    UPI_QR,
}

@Serializable
enum class OcrExtractorKind {
    PAN,
    REGEX,
}

@Serializable
data class CaptureRequest(
    val mode: CaptureMode = CaptureMode.PHOTO,
    val lens: CameraLens = if (mode == CaptureMode.SELFIE || mode == CaptureMode.LIVENESS) CameraLens.FRONT else CameraLens.BACK,
    val overlay: GuideOverlay = when (mode) {
        CaptureMode.SELFIE, CaptureMode.LIVENESS -> GuideOverlay.OVAL
        CaptureMode.DOCUMENT -> GuideOverlay.A4
        CaptureMode.BARCODE_QR, CaptureMode.OCR -> GuideOverlay.RECT
        CaptureMode.PHOTO -> GuideOverlay.NONE
    },
    val instructions: TextRef? = null,
    val sampleImageUrl: String? = null,
    val allowGallery: Boolean = false,
    val minCount: Int = 1,
    val maxCount: Int = 1,
    val flashEnabled: Boolean = false,
    val compression: CompressionConfig = CompressionConfig(),
    val stamp: LocationStamp? = null,
    val selfieConfig: SelfieQualityConfig = SelfieQualityConfig(),
    val livenessConfig: LivenessConfig = LivenessConfig(),
    val barcodeFormats: List<Int> = emptyList(),
    val scanParser: ScanParserKind = ScanParserKind.RAW,
    val scanContinuous: Boolean = false,
    val ocrExtractor: OcrExtractorKind = OcrExtractorKind.PAN,
    val ocrRegex: String? = null,
    val allowMlKitDocumentScanner: Boolean = true,
)

@Serializable
data class CapturedFile(
    val path: String,
    val mimeType: String = "image/jpeg",
    val sizeBytes: Long = 0L,
    val width: Int = 0,
    val height: Int = 0,
)

@Serializable
data class LivenessChallengeOutcome(
    val challenge: LivenessChallenge,
    val passed: Boolean,
    val durationMs: Long,
)

@Serializable
data class CaptureMetadata(
    val mode: CaptureMode,
    val scanRaw: String? = null,
    val panQr: PanQrResult? = null,
    val upiQr: UpiQrResult? = null,
    val ocrText: String? = null,
    val ocrExtracted: String? = null,
    val livenessPassed: Boolean? = null,
    val livenessChallenges: List<LivenessChallengeOutcome> = emptyList(),
) {
    // Scan and OCR text can hold PAN, UPI and QR payloads; never print it.
    override fun toString(): String =
        "CaptureMetadata(mode=$mode, livenessPassed=$livenessPassed, <redacted>)"
}

@Serializable
sealed interface CaptureResult {
    @Serializable
    data class Success(
        val files: List<CapturedFile>,
        val metadata: CaptureMetadata,
    ) : CaptureResult

    @Serializable
    data object Cancelled : CaptureResult

    @Serializable
    data class PermissionDenied(val permanent: Boolean) : CaptureResult

    @Serializable
    data class Failed(val code: String, val message: String) : CaptureResult
}
