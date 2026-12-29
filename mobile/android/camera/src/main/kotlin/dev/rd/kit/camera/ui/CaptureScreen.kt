package dev.rd.kit.camera.ui

import android.app.Activity
import android.content.Context
import android.content.ContextWrapper
import android.content.pm.PackageManager
import android.view.HapticFeedbackConstants
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.IntentSenderRequest
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageCapture
import androidx.camera.core.ImageCaptureException
import androidx.camera.core.ImageProxy
import androidx.camera.view.CameraController
import androidx.camera.view.LifecycleCameraController
import androidx.camera.view.PreviewView
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.google.android.gms.common.ConnectionResult
import com.google.android.gms.common.GoogleApiAvailability
import com.google.mlkit.vision.barcode.BarcodeScannerOptions
import com.google.mlkit.vision.barcode.BarcodeScanning
import com.google.mlkit.vision.barcode.common.Barcode
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.documentscanner.GmsDocumentScannerOptions
import com.google.mlkit.vision.documentscanner.GmsDocumentScanning
import com.google.mlkit.vision.documentscanner.GmsDocumentScanningResult
import com.google.mlkit.vision.face.FaceDetection
import com.google.mlkit.vision.face.FaceDetectorOptions
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import dev.rd.kit.camera.CameraLens
import dev.rd.kit.camera.CameraStrings
import dev.rd.kit.camera.CaptureMetadata
import dev.rd.kit.camera.CaptureMode
import dev.rd.kit.camera.CaptureRequest
import dev.rd.kit.camera.CaptureResult
import dev.rd.kit.camera.CapturedFile
import dev.rd.kit.camera.FaceObservation
import dev.rd.kit.camera.GuideOverlay
import dev.rd.kit.camera.ImageProcessor
import dev.rd.kit.camera.LivenessChallenge
import dev.rd.kit.camera.LivenessState
import dev.rd.kit.camera.LivenessStateMachine
import dev.rd.kit.camera.OcrExtractor
import dev.rd.kit.camera.OvalBounds
import dev.rd.kit.camera.PanCardParser
import dev.rd.kit.camera.ScanParserKind
import dev.rd.kit.camera.SelfieQualityAnalyzer
import dev.rd.kit.camera.SelfieQualityStatus
import dev.rd.kit.camera.UpiQrParser
import dev.rd.kit.ui.components.KitButton
import dev.rd.kit.ui.components.KitButtonVariant
import dev.rd.kit.ui.components.KitErrorState
import dev.rd.kit.ui.components.KitModalDialog
import dev.rd.kit.ui.theme.KitTheme
import java.io.File
import java.util.UUID
import java.util.concurrent.Executors

@Composable
fun CaptureScreen(
    request: CaptureRequest,
    onResult: (CaptureResult) -> Unit,
    modifier: Modifier = Modifier,
) {
    val context = LocalContext.current
    val sessionId = rememberSaveable { UUID.randomUUID().toString() }

    val cancelAndCleanup: () -> Unit = {
        ImageProcessor.deleteSessionFiles(context, sessionId)
        onResult(CaptureResult.Cancelled)
    }

    BackHandler(onBack = cancelAndCleanup)

    CameraPermissionGate(
        onCancel = cancelAndCleanup,
        modifier = modifier,
    ) {
        CaptureAuthorizedContent(
            request = request,
            sessionId = sessionId,
            onCancel = cancelAndCleanup,
            onResult = onResult,
        )
    }
}

@Composable
private fun CaptureAuthorizedContent(
    request: CaptureRequest,
    sessionId: String,
    onCancel: () -> Unit,
    onResult: (CaptureResult) -> Unit,
) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val view = LocalView.current

    val hasAnyCamera = remember(context) {
        context.packageManager.hasSystemFeature(PackageManager.FEATURE_CAMERA_ANY)
    }
    val hasFrontCamera = remember(context) {
        context.packageManager.hasSystemFeature(PackageManager.FEATURE_CAMERA_FRONT)
    }

    if (!hasAnyCamera || ((request.mode == CaptureMode.SELFIE || request.mode == CaptureMode.LIVENESS) && !hasFrontCamera)) {
        Surface(modifier = Modifier.fillMaxSize().testTag("camera-error-screen"), color = KitTheme.colors.background) {
            Box(modifier = Modifier.fillMaxSize().padding(KitTheme.spacing.lg), contentAlignment = Alignment.Center) {
                KitErrorState(
                    title = CameraStrings.text("sdk.camera.error.noCamera", "No camera available on this device."),
                    message = CameraStrings.text("sdk.camera.error.inUse", "Camera is unavailable or in use by another app. Try again."),
                    retryLabel = CameraStrings.text("sdk.chrome.close", "Close"),
                    onRetry = onCancel,
                )
            }
        }
        return
    }

    var currentLens by rememberSaveable { mutableStateOf(request.lens) }
    var flashOn by rememberSaveable { mutableStateOf(request.flashEnabled) }
    var pendingFilePath by rememberSaveable { mutableStateOf<String?>(null) }
    var rotationDegrees by rememberSaveable { mutableIntStateOf(0) }
    var showSampleSheet by remember { mutableStateOf(false) }
    var cameraError by remember { mutableStateOf<String?>(null) }
    var hintText by remember { mutableStateOf(request.instructions?.en.orEmpty()) }
    var ocrText by rememberSaveable { mutableStateOf("") }
    var ocrExtracted by rememberSaveable { mutableStateOf("") }
    var scanRaw by rememberSaveable { mutableStateOf<String?>(null) }
    var livenessPassed by rememberSaveable { mutableStateOf<Boolean?>(null) }
    val capturedFiles = remember { mutableStateListOf<CapturedFile>() }

    // Optional ML Kit Document Scanner when GMS is available
    val docScannerLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.StartIntentSenderForResult(),
    ) { activityResult ->
        val scanResult = GmsDocumentScanningResult.fromActivityResultIntent(activityResult.data)
        val firstUri = scanResult?.pages?.firstOrNull()?.imageUri
        if (firstUri != null) {
            val rawFile = ImageProcessor.newSessionFile(context, sessionId, capturedFiles.size)
            runCatching {
                context.contentResolver.openInputStream(firstUri)?.use { input ->
                    rawFile.outputStream().use { out -> input.copyTo(out) }
                }
            }
            if (rawFile.exists()) {
                pendingFilePath = rawFile.absolutePath
            }
        }
    }

    LaunchedEffect(request.mode, request.allowMlKitDocumentScanner) {
        if (request.mode == CaptureMode.DOCUMENT && request.allowMlKitDocumentScanner && isGmsAvailable(context)) {
            val activity = context.findActivityForCamera() ?: return@LaunchedEffect
            val options = GmsDocumentScannerOptions.Builder()
                .setGalleryImportAllowed(request.allowGallery)
                .setPageLimit(request.maxCount.coerceAtLeast(1))
                .setResultFormats(GmsDocumentScannerOptions.RESULT_FORMAT_JPEG)
                .setScannerMode(GmsDocumentScannerOptions.SCANNER_MODE_FULL)
                .build()
            GmsDocumentScanning.getClient(options)
                .getStartScanIntent(activity)
                .addOnSuccessListener { sender ->
                    docScannerLauncher.launch(IntentSenderRequest.Builder(sender).build())
                }
                // Silent fallback to CameraX on any failure
        }
    }

    val galleryLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.PickVisualMedia(),
    ) { uri ->
        if (uri != null) {
            val rawFile = ImageProcessor.newSessionFile(context, sessionId, capturedFiles.size)
            runCatching {
                context.contentResolver.openInputStream(uri)?.use { input ->
                    rawFile.outputStream().use { out -> input.copyTo(out) }
                }
            }
            if (rawFile.exists()) {
                pendingFilePath = rawFile.absolutePath
            }
        }
    }

    val activePending = pendingFilePath
    if (activePending != null) {
        val panQr = if (request.scanParser == ScanParserKind.PAN_QR && scanRaw != null) {
            PanCardParser.parsePANCardQR(scanRaw)
        } else null
        val upiQr = if (request.scanParser == ScanParserKind.UPI_QR && scanRaw != null) {
            UpiQrParser.parse(scanRaw)
        } else null

        ImagePreviewScreen(
            imagePath = activePending,
            mode = request.mode,
            metadata = CaptureMetadata(
                mode = request.mode,
                scanRaw = scanRaw,
                panQr = panQr,
                upiQr = upiQr,
                ocrText = ocrText.ifBlank { null },
                ocrExtracted = ocrExtracted.ifBlank { null },
                livenessPassed = livenessPassed,
            ),
            ocrEditableValue = ocrExtracted.ifBlank { ocrText },
            onOcrValueChange = { ocrExtracted = it },
            rotationDegrees = rotationDegrees,
            onRotate = { rotationDegrees = (rotationDegrees + 90) % 360 },
            onRetake = {
                File(activePending).delete()
                pendingFilePath = null
                rotationDegrees = 0
                scanRaw = null
            },
            onUsePhoto = {
                val targetFile = ImageProcessor.newSessionFile(context, sessionId, capturedFiles.size)
                val processed = ImageProcessor.processImage(
                    sourceFile = File(activePending),
                    targetFile = targetFile,
                    compression = request.compression,
                    stamp = request.stamp,
                    extraRotationDegrees = rotationDegrees,
                )
                if (activePending != targetFile.absolutePath) File(activePending).delete()
                capturedFiles.add(processed)
                pendingFilePath = null
                rotationDegrees = 0

                if (capturedFiles.size >= request.maxCount.coerceAtLeast(1)) {
                    onResult(
                        CaptureResult.Success(
                            files = capturedFiles.toList(),
                            metadata = CaptureMetadata(
                                mode = request.mode,
                                scanRaw = scanRaw,
                                panQr = panQr,
                                upiQr = upiQr,
                                ocrText = ocrText.ifBlank { null },
                                ocrExtracted = ocrExtracted.ifBlank { null },
                                livenessPassed = livenessPassed,
                            ),
                        ),
                    )
                }
            },
        )
        return
    }

    if (cameraError != null) {
        Surface(modifier = Modifier.fillMaxSize().testTag("camera-error-screen"), color = KitTheme.colors.background) {
            Box(modifier = Modifier.fillMaxSize().padding(KitTheme.spacing.lg), contentAlignment = Alignment.Center) {
                KitErrorState(
                    title = CameraStrings.text("sdk.camera.error.inUse", "Camera is unavailable or in use by another app. Try again."),
                    // The library's own text is technical and English only.
                    message = "",
                    retryLabel = CameraStrings.text("sdk.chrome.retry", "Try again"),
                    onRetry = { cameraError = null },
                    modifier = Modifier.testTag("camera-error-retry"),
                )
            }
        }
        return
    }

    val controller = remember(context) {
        LifecycleCameraController(context).apply {
            setEnabledUseCases(
                CameraController.IMAGE_CAPTURE or CameraController.IMAGE_ANALYSIS,
            )
        }
    }
    val analysisExecutor = remember { Executors.newSingleThreadExecutor() }
    val selfieAnalyzer = remember(request.selfieConfig) { SelfieQualityAnalyzer(request.selfieConfig) }
    val livenessMachine = remember(request.livenessConfig) { LivenessStateMachine(request.livenessConfig) }
    var lastBarcodeSeen by remember { mutableStateOf<String?>(null) }

    val captureNow: () -> Unit = {
        val outFile = ImageProcessor.newSessionFile(context, sessionId, capturedFiles.size)
        val outputOptions = ImageCapture.OutputFileOptions.Builder(outFile).build()
        controller.takePicture(
            outputOptions,
            ContextCompat.getMainExecutor(context),
            object : ImageCapture.OnImageSavedCallback {
                override fun onImageSaved(outputFileResults: ImageCapture.OutputFileResults) {
                    if (request.mode == CaptureMode.OCR) {
                        runOcrOnFile(context, outFile, request) { full, extracted ->
                            ocrText = full
                            ocrExtracted = extracted.orEmpty()
                            pendingFilePath = outFile.absolutePath
                        }
                    } else {
                        pendingFilePath = outFile.absolutePath
                    }
                }

                override fun onError(exception: ImageCaptureException) {
                    cameraError = exception.message ?: "Capture failed"
                }
            },
        )
    }

    DisposableEffect(lifecycleOwner, currentLens, request.mode) {
        controller.cameraSelector = if (currentLens == CameraLens.FRONT) {
            CameraSelector.DEFAULT_FRONT_CAMERA
        } else {
            CameraSelector.DEFAULT_BACK_CAMERA
        }
        controller.enableTorch(flashOn)

        if (request.mode == CaptureMode.SELFIE || request.mode == CaptureMode.LIVENESS) {
            val faceOpts = FaceDetectorOptions.Builder()
                .setPerformanceMode(FaceDetectorOptions.PERFORMANCE_MODE_ACCURATE)
                .setClassificationMode(FaceDetectorOptions.CLASSIFICATION_MODE_ALL)
                .setLandmarkMode(FaceDetectorOptions.LANDMARK_MODE_ALL)
                .enableTracking()
                .build()
            val detector = FaceDetection.getClient(faceOpts)
            controller.setImageAnalysisAnalyzer(analysisExecutor) { proxy ->
                analyzeFaceProxy(proxy, detector) { faces ->
                    if (request.mode == CaptureMode.SELFIE) {
                        val eval = selfieAnalyzer.evaluate(faces, OvalBounds(100f, 100f, 540f, 680f))
                        hintText = selfieHintText(eval.status)
                        if (eval.shouldAutoCapture && pendingFilePath == null) {
                            captureNow()
                        }
                    } else {
                        when (val st = livenessMachine.onFrame(faces)) {
                            is LivenessState.InProgress -> hintText = livenessHintText(st.challenge)
                            LivenessState.AwaitingFinalFrontal -> {
                                hintText = CameraStrings.text("sdk.camera.liveness.lookStraight", "Look straight for final photo")
                            }
                            is LivenessState.Completed -> {
                                livenessPassed = st.passed
                                if (pendingFilePath == null) captureNow()
                            }
                            is LivenessState.Failed -> {
                                livenessPassed = false
                                hintText = st.reason
                            }
                        }
                    }
                }
            }
        } else if (request.mode == CaptureMode.BARCODE_QR) {
            val optionsBuilder = BarcodeScannerOptions.Builder()
            if (request.barcodeFormats.isNotEmpty()) {
                optionsBuilder.setBarcodeFormats(
                    request.barcodeFormats.first(),
                    *request.barcodeFormats.drop(1).toIntArray(),
                )
            }
            val scanner = BarcodeScanning.getClient(optionsBuilder.build())
            controller.setImageAnalysisAnalyzer(analysisExecutor) { proxy ->
                analyzeBarcodeProxy(proxy, scanner) { raw ->
                    if (raw != null && raw != lastBarcodeSeen) {
                        lastBarcodeSeen = raw
                        view.performHapticFeedback(HapticFeedbackConstants.CONFIRM)
                        scanRaw = raw
                        if (!request.scanContinuous && pendingFilePath == null) {
                            captureNow()
                        }
                    }
                }
            }
        } else {
            controller.clearImageAnalysisAnalyzer()
        }

        runCatching { controller.bindToLifecycle(lifecycleOwner) }
            .onFailure { cameraError = it.message ?: "Camera bind failed" }

        onDispose {
            controller.unbind()
        }
    }

    DisposableEffect(Unit) {
        onDispose { analysisExecutor.shutdown() }
    }

    Box(modifier = Modifier.fillMaxSize().testTag("camera-capture-screen")) {
        AndroidView(
            factory = { ctx ->
                PreviewView(ctx).apply {
                    this.controller = controller
                }
            },
            modifier = Modifier
                .fillMaxSize()
                .semantics { contentDescription = CameraStrings.text("sdk.camera.preview", "Camera preview") },
        )

        GuideOverlayCanvas(overlay = request.overlay)

        Column(
            modifier = Modifier
                .fillMaxSize()
                .safeDrawingPadding()
                .padding(KitTheme.spacing.md),
            verticalArrangement = Arrangement.SpaceBetween,
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                IconButton(onClick = onCancel, modifier = Modifier.testTag("camera-close")) {
                    Icon(
                        Icons.Filled.Close,
                        contentDescription = CameraStrings.text("sdk.chrome.close", "Close"),
                        tint = Color.White,
                    )
                }
                Row(horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.xs)) {
                    if (request.sampleImageUrl != null) {
                        KitButton(
                            label = CameraStrings.text("sdk.camera.sampleImage", "Sample image"),
                            onClick = { showSampleSheet = true },
                            variant = KitButtonVariant.Text,
                            modifier = Modifier.testTag("camera-sample-button"),
                        )
                    }
                    KitButton(
                        label = CameraStrings.text("sdk.camera.flash", "Flash"),
                        onClick = {
                            flashOn = !flashOn
                            controller.enableTorch(flashOn)
                        },
                        variant = KitButtonVariant.Tonal,
                        modifier = Modifier
                            .testTag("camera-flash-toggle")
                            .semantics {
                                stateDescription = if (flashOn) {
                                    CameraStrings.text("sdk.camera.flashOn", "On")
                                } else {
                                    CameraStrings.text("sdk.camera.flashOff", "Off")
                                }
                            },
                    )
                    IconButton(
                        onClick = {
                            currentLens = if (currentLens == CameraLens.BACK) CameraLens.FRONT else CameraLens.BACK
                        },
                        modifier = Modifier.testTag("camera-flip"),
                    ) {
                        Icon(
                            Icons.Filled.Refresh,
                            contentDescription = CameraStrings.text("sdk.camera.switchCamera", "Switch camera"),
                            tint = Color.White,
                        )
                    }
                }
            }

            Column(
                modifier = Modifier.fillMaxWidth(),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
            ) {
                if (hintText.isNotBlank()) {
                    Text(
                        text = hintText,
                        style = KitTheme.type.bodyMedium,
                        color = Color.White,
                        modifier = Modifier
                            .background(Color.Black.copy(alpha = 0.55f), KitTheme.shapes.pill)
                            .padding(horizontal = KitTheme.spacing.md, vertical = KitTheme.spacing.xs)
                            .testTag("camera-hint"),
                    )
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceEvenly,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    if (request.allowGallery) {
                        KitButton(
                            label = CameraStrings.text("sdk.camera.gallery", "Gallery"),
                            onClick = {
                                galleryLauncher.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
                            },
                            variant = KitButtonVariant.Outline,
                            modifier = Modifier.testTag("camera-gallery"),
                        )
                    }
                    Surface(
                        onClick = captureNow,
                        shape = CircleShape,
                        color = KitTheme.colors.primary,
                        modifier = Modifier
                            .size(68.dp)
                            .testTag("camera-capture-button")
                            .semantics {
                                role = Role.Button
                                contentDescription = CameraStrings.text("sdk.camera.takePhoto", "Take photo")
                            },
                    ) {}
                }
            }
        }
    }

    if (showSampleSheet) {
        KitModalDialog(
            title = CameraStrings.text("sdk.camera.sampleImage", "Sample image"),
            onDismissRequest = { showSampleSheet = false },
            confirmLabel = CameraStrings.text("sdk.chrome.close", "Close"),
            onConfirm = { showSampleSheet = false },
            dismissible = true,
        ) {
            Text(
                text = request.instructions?.en ?: "Ensure the subject is clearly visible and well-lit inside the frame.",
                style = KitTheme.type.bodyMedium,
                color = KitTheme.colors.textSecondary,
            )
        }
    }
}

@Composable
private fun GuideOverlayCanvas(overlay: GuideOverlay) {
    if (overlay == GuideOverlay.NONE) return
    Canvas(modifier = Modifier.fillMaxSize()) {
        val stroke = Stroke(width = 4f)
        val color = Color.White.copy(alpha = 0.85f)
        when (overlay) {
            GuideOverlay.OVAL -> {
                val w = size.width * 0.72f
                val h = size.height * 0.48f
                drawOval(
                    color = color,
                    topLeft = Offset((size.width - w) / 2f, (size.height - h) / 2.3f),
                    size = Size(w, h),
                    style = stroke,
                )
            }
            GuideOverlay.ID_CARD -> {
                val w = size.width * 0.85f
                val h = w / 1.586f
                drawRoundRect(
                    color = color,
                    topLeft = Offset((size.width - w) / 2f, (size.height - h) / 2f),
                    size = Size(w, h),
                    cornerRadius = CornerRadius(24f, 24f),
                    style = stroke,
                )
            }
            GuideOverlay.A4 -> {
                val w = size.width * 0.82f
                val h = (w * 1.414f).coerceAtMost(size.height * 0.72f)
                drawRoundRect(
                    color = color,
                    topLeft = Offset((size.width - w) / 2f, (size.height - h) / 2f),
                    size = Size(w, h),
                    cornerRadius = CornerRadius(16f, 16f),
                    style = stroke,
                )
            }
            GuideOverlay.RECT -> {
                val s = size.width * 0.72f
                drawRoundRect(
                    color = color,
                    topLeft = Offset((size.width - s) / 2f, (size.height - s) / 2f),
                    size = Size(s, s),
                    cornerRadius = CornerRadius(20f, 20f),
                    style = stroke,
                )
            }
            GuideOverlay.NONE -> Unit
        }
    }
}

@androidx.annotation.OptIn(androidx.camera.core.ExperimentalGetImage::class)
private fun analyzeFaceProxy(
    proxy: ImageProxy,
    detector: com.google.mlkit.vision.face.FaceDetector,
    onFaces: (List<FaceObservation>) -> Unit,
) {
    val mediaImage = proxy.image
    if (mediaImage == null) {
        proxy.close()
        return
    }
    val image = InputImage.fromMediaImage(mediaImage, proxy.imageInfo.rotationDegrees)
    detector.process(image)
        .addOnSuccessListener { faces -> onFaces(faces.map(FaceObservation::fromMlKit)) }
        .addOnCompleteListener { proxy.close() }
}

@androidx.annotation.OptIn(androidx.camera.core.ExperimentalGetImage::class)
private fun analyzeBarcodeProxy(
    proxy: ImageProxy,
    scanner: com.google.mlkit.vision.barcode.BarcodeScanner,
    onRaw: (String?) -> Unit,
) {
    val mediaImage = proxy.image
    if (mediaImage == null) {
        proxy.close()
        return
    }
    val image = InputImage.fromMediaImage(mediaImage, proxy.imageInfo.rotationDegrees)
    scanner.process(image)
        .addOnSuccessListener { barcodes -> onRaw(barcodes.firstOrNull()?.rawValue) }
        .addOnCompleteListener { proxy.close() }
}

private fun runOcrOnFile(
    context: Context,
    file: File,
    request: CaptureRequest,
    onDone: (fullText: String, extracted: String?) -> Unit,
) {
    val recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
    val image = runCatching { InputImage.fromFilePath(context, android.net.Uri.fromFile(file)) }.getOrNull()
    if (image == null) {
        onDone("", null)
        return
    }
    recognizer.process(image)
        .addOnSuccessListener { visionText ->
            val full = visionText.text
            val extracted = OcrExtractor.extract(full, request.ocrExtractor, request.ocrRegex)
            onDone(full, extracted)
        }
        .addOnFailureListener { onDone("", null) }
}

private fun selfieHintText(status: SelfieQualityStatus): String = when (status) {
    SelfieQualityStatus.NO_FACE -> CameraStrings.text("sdk.camera.selfie.noFace", "Position your face inside the oval")
    SelfieQualityStatus.MULTIPLE_FACES -> CameraStrings.text("sdk.camera.selfie.multipleFaces", "Only one face should be visible")
    SelfieQualityStatus.OUTSIDE_OVAL -> CameraStrings.text("sdk.camera.selfie.noFace", "Position your face inside the oval")
    SelfieQualityStatus.TOO_SMALL -> CameraStrings.text("sdk.camera.selfie.moveCloser", "Move closer")
    SelfieQualityStatus.TOO_LARGE -> CameraStrings.text("sdk.camera.selfie.moveBack", "Move back slightly")
    SelfieQualityStatus.NOT_STRAIGHT -> CameraStrings.text("sdk.camera.selfie.lookStraight", "Look straight at the camera")
    SelfieQualityStatus.EYES_CLOSED -> CameraStrings.text("sdk.camera.selfie.openEyes", "Keep both eyes open")
    SelfieQualityStatus.TOO_DARK -> CameraStrings.text("sdk.camera.selfie.tooDark", "Move to a brighter area")
    SelfieQualityStatus.TOO_BRIGHT -> CameraStrings.text("sdk.camera.selfie.tooDark", "Move to a brighter area")
    SelfieQualityStatus.TOO_BLURRY -> CameraStrings.text("sdk.camera.selfie.tooBlurry", "Hold still, image is blurry")
    SelfieQualityStatus.HOLD_STILL, SelfieQualityStatus.READY -> CameraStrings.text("sdk.camera.selfie.holdStill", "Hold still...")
}

private fun livenessHintText(challenge: LivenessChallenge): String = when (challenge) {
    LivenessChallenge.BLINK -> CameraStrings.text("sdk.camera.liveness.blink", "Blink your eyes")
    LivenessChallenge.SMILE -> CameraStrings.text("sdk.camera.liveness.smile", "Smile")
    LivenessChallenge.TURN_LEFT -> CameraStrings.text("sdk.camera.liveness.turnLeft", "Turn your head left")
    LivenessChallenge.TURN_RIGHT -> CameraStrings.text("sdk.camera.liveness.turnRight", "Turn your head right")
}

private fun isGmsAvailable(context: Context): Boolean = runCatching {
    GoogleApiAvailability.getInstance().isGooglePlayServicesAvailable(context) == ConnectionResult.SUCCESS
}.getOrDefault(false)

private tailrec fun Context.findActivityForCamera(): Activity? = when (this) {
    is Activity -> this
    is ContextWrapper -> baseContext.findActivityForCamera()
    else -> null
}
