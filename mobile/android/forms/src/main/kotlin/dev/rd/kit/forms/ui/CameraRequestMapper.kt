package dev.rd.kit.forms.ui

import dev.rd.kit.camera.CameraLens
import dev.rd.kit.camera.CaptureMode
import dev.rd.kit.camera.CaptureRequest as CameraCaptureRequest
import dev.rd.kit.camera.CompressionConfig
import dev.rd.kit.camera.GuideOverlay
import dev.rd.kit.camera.LivenessConfig
import dev.rd.kit.camera.LocationStamp
import dev.rd.kit.camera.OcrExtractorKind
import dev.rd.kit.camera.ScanParserKind
import dev.rd.kit.camera.SelfieQualityConfig
import dev.rd.kit.core.config.BarcodeFormat
import dev.rd.kit.core.config.CameraLens as ConfigCameraLens
import dev.rd.kit.core.config.CaptureMode as ConfigCaptureMode
import dev.rd.kit.core.config.CaptureOverlay as ConfigCaptureOverlay
import dev.rd.kit.core.config.CaptureRequest as ConfigCaptureRequest
import dev.rd.kit.core.config.FlashMode
import dev.rd.kit.core.config.OcrExtractor
import dev.rd.kit.core.config.ScanParser

internal object CameraRequestMapper {
    fun toCameraRequest(
        cfg: ConfigCaptureRequest?,
        defaultMode: CaptureMode = CaptureMode.PHOTO,
        locationStamp: LocationStamp? = null,
    ): CameraCaptureRequest {
        if (cfg == null) {
            return CameraCaptureRequest(mode = defaultMode, stamp = locationStamp)
        }
        val mode = when (cfg.mode) {
            ConfigCaptureMode.PHOTO -> CaptureMode.PHOTO
            ConfigCaptureMode.SELFIE -> CaptureMode.SELFIE
            ConfigCaptureMode.LIVENESS -> CaptureMode.LIVENESS
            ConfigCaptureMode.BARCODE -> CaptureMode.BARCODE_QR
            ConfigCaptureMode.OCR -> CaptureMode.OCR
            ConfigCaptureMode.DOCUMENT -> CaptureMode.DOCUMENT
        }
        val lens = when (cfg.lens) {
            ConfigCameraLens.FRONT -> CameraLens.FRONT
            ConfigCameraLens.BACK -> CameraLens.BACK
            null -> if (mode == CaptureMode.SELFIE || mode == CaptureMode.LIVENESS) CameraLens.FRONT else CameraLens.BACK
        }
        val overlay = when (cfg.overlay) {
            ConfigCaptureOverlay.NONE -> GuideOverlay.NONE
            ConfigCaptureOverlay.RECT -> GuideOverlay.RECT
            ConfigCaptureOverlay.ID_CARD -> GuideOverlay.ID_CARD
            ConfigCaptureOverlay.A4 -> GuideOverlay.A4
            ConfigCaptureOverlay.OVAL -> GuideOverlay.OVAL
            null -> when (mode) {
                CaptureMode.SELFIE, CaptureMode.LIVENESS -> GuideOverlay.OVAL
                CaptureMode.DOCUMENT -> GuideOverlay.A4
                CaptureMode.BARCODE_QR, CaptureMode.OCR -> GuideOverlay.RECT
                CaptureMode.PHOTO -> GuideOverlay.NONE
            }
        }
        val compression = cfg.compression?.let {
            CompressionConfig(
                maxDimension = it.maxDimension,
                quality = it.quality,
                maxBytes = it.maxBytes.toLong(),
            )
        } ?: CompressionConfig()

        val selfie = cfg.face?.let { f ->
            SelfieQualityConfig(
                minSizeRatio = f.minSizeRatio?.toFloat() ?: 0.35f,
                maxSizeRatio = f.maxSizeRatio?.toFloat() ?: 0.80f,
                maxEulerYDeg = f.maxEulerY?.toFloat() ?: 15f,
                maxEulerZDeg = f.maxEulerZ?.toFloat() ?: 15f,
                minEyeOpenProb = f.minEyeOpenProb?.toFloat() ?: 0.6f,
                minBrightness = f.minBrightness?.toFloat() ?: 40f,
                maxBrightness = f.maxBrightness?.toFloat() ?: 230f,
                minBlurVariance = f.minLaplacianVariance?.toFloat() ?: 40f,
                stableHoldMs = f.stableHoldMs?.toLong() ?: 700L,
            )
        } ?: SelfieQualityConfig()

        val liveness = cfg.liveness?.let { l ->
            LivenessConfig(
                challengeCount = l.challengeCount ?: 2,
                challengeTimeoutMs = l.timeoutMs?.toLong() ?: 8_000L,
                maxAttempts = l.maxAttempts ?: 3,
                minSmileProb = l.smileThreshold?.toFloat() ?: 0.8f,
                minTurnYawDeg = l.yawThreshold?.toFloat() ?: 20f,
            )
        } ?: LivenessConfig()

        // Standard ML Kit Barcode.FORMAT_* constants so :forms avoids a direct ML Kit dependency.
        val formats = cfg.scan?.formats?.map { fmt ->
            when (fmt) {
                BarcodeFormat.QR -> 256
                BarcodeFormat.AZTEC -> 4096
                BarcodeFormat.CODE_128 -> 1
                BarcodeFormat.CODE_39 -> 2
                BarcodeFormat.EAN_13 -> 32
                BarcodeFormat.EAN_8 -> 64
                BarcodeFormat.PDF_417 -> 2048
                BarcodeFormat.DATA_MATRIX -> 16
                BarcodeFormat.ALL -> 0
            }
        } ?: emptyList()

        val parser = when (cfg.scan?.parser) {
            ScanParser.PAN_QR -> ScanParserKind.PAN_QR
            ScanParser.UPI_QR -> ScanParserKind.UPI_QR
            ScanParser.RAW, null -> ScanParserKind.RAW
        }

        val ocrExtractor = when (cfg.ocr?.extractor) {
            OcrExtractor.REGEX -> OcrExtractorKind.REGEX
            OcrExtractor.PAN, null -> OcrExtractorKind.PAN
        }

        return CameraCaptureRequest(
            mode = mode,
            lens = lens,
            overlay = overlay,
            instructions = cfg.instructions,
            sampleImageUrl = cfg.sampleImageUrl,
            allowGallery = cfg.allowGallery ?: false,
            minCount = cfg.count?.min ?: 1,
            maxCount = cfg.count?.max ?: 1,
            flashEnabled = cfg.flash == FlashMode.ON,
            compression = compression,
            stamp = locationStamp,
            selfieConfig = selfie,
            livenessConfig = liveness,
            barcodeFormats = formats,
            scanParser = parser,
            scanContinuous = cfg.scan?.continuous ?: false,
            ocrExtractor = ocrExtractor,
            ocrRegex = cfg.ocr?.pattern,
            allowMlKitDocumentScanner = cfg.document?.allowMlKitScanner ?: true,
        )
    }
}
