package dev.rd.onboarding.ui

import android.Manifest
import android.annotation.SuppressLint
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.media.ExifInterface
import android.net.Uri
import android.provider.Settings
import android.util.Base64
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageCapture
import androidx.camera.core.ImageCaptureException
import androidx.camera.view.CameraController
import androidx.camera.view.LifecycleCameraController
import androidx.camera.view.PreviewView
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.ClipOp
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import dev.rd.onboarding.R
import dev.rd.onboarding.flow.Correction
import dev.rd.onboarding.flow.DOCUMENT_MAX_BYTES
import dev.rd.onboarding.config.DocumentSubtypeConfigDto
import dev.rd.onboarding.flow.DocumentAcceptanceStatus
import dev.rd.onboarding.flow.DocumentKind
import dev.rd.onboarding.flow.DocumentReviewInfo
import dev.rd.onboarding.flow.OnboardingStep
import dev.rd.onboarding.flow.OnboardingViewModel
import dev.rd.onboarding.flow.StepError
import dev.rd.onboarding.flow.StepState
import java.io.File
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

@Composable
internal fun DocumentCaptureList(
    step: StepState,
    busy: Boolean,
    model: OnboardingViewModel,
    onOpenCamera: ((DocumentKind) -> Unit)? = null,
) {
    val context = LocalContext.current
    var cameraFor by remember { mutableStateOf<DocumentKind?>(null) }
    var requested by remember { mutableStateOf<DocumentKind?>(null) }
    var denied by remember { mutableStateOf(false) }
    var viewingKind by remember { mutableStateOf<DocumentKind?>(null) }
    var viewingBitmap by remember { mutableStateOf<Bitmap?>(null) }
    var viewingExample by remember { mutableStateOf<DocumentSubtypeConfigDto?>(null) }
    val locale = model.state.collectAsStateWithLifecycle().value.locale
    val scope = rememberCoroutineScope()

    val permission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { allowed ->
        denied = !allowed
        if (allowed) {
            val target = requested
            if (target != null) {
                if (onOpenCamera != null) onOpenCamera(target) else cameraFor = target
            }
        }
        requested = null
    }

    val fallbackType = cameraFor
    if (fallbackType != null && onOpenCamera == null) {
        var preview by remember { mutableStateOf<File?>(null) }
        val file = preview
        DisposableEffect(file) { onDispose { file?.delete() } }
        if (file == null) {
            FullScreenCameraDestination(fallbackType, busy, model::captureFile, { cameraFor = null }) { preview = it }
        } else {
            FullScreenPreviewDestination(
                kind = fallbackType,
                file = file,
                busy = busy,
                error = null,
                errorRequestId = null,
                onRetake = { preview = null },
                onClose = { cameraFor = null },
                onUsePhoto = { target -> model.upload(step.currentStep, fallbackType, target) { cameraFor = null } },
            )
        }
        return
    }

    if (denied) {
        RdSectionCard {
            StepErrorText(stringResource(R.string.rd_camera_denied))
            TextButton(
                onClick = {
                    context.startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${context.packageName}")))
                },
                modifier = Modifier.testTag("doc-open-settings"),
            ) { Text(stringResource(R.string.rd_open_settings)) }
        }
    }

    val correctionsByKind = remember(step.corrections) {
        step.corrections.filterIsInstance<Correction.Document>().associateBy { it.key }
    }
    val reference = step.reviewId ?: step.applicationRef

    step.requiredDocuments.forEach { kind ->
        val docId = step.details.documents[kind]
        val uploaded = docId != null
        val docInfo = step.details.documentStatuses[kind]
        val correction = correctionsByKind[kind]
        val (statusTextRes, statusKind) = if (correction != null) {
            if (uploaded) R.string.rd_status_uploaded to StatusPillKind.SUCCESS
            else R.string.rd_status_required to StatusPillKind.PENDING
        } else {
            documentStatusPill(uploaded, docInfo)
        }
        RdSectionCard(
            title = kind.label,
            headerTrailing = {
                StatusPill(
                    text = stringResource(statusTextRes),
                    kind = statusKind,
                    tag = "status-${kind.name}",
                )
            },
        ) {
            if (correction != null) {
                if (uploaded) {
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        StatusPill(
                            text = stringResource(R.string.rd_rekyc_new_upload_saved),
                            kind = StatusPillKind.SUCCESS,
                            tag = "upload-saved-${kind.name}",
                        )
                        if (docInfo?.reviewStatus == DocumentAcceptanceStatus.REJECTED) {
                            StatusPill(
                                text = stringResource(R.string.rd_status_rejected),
                                kind = StatusPillKind.ERROR,
                                tag = "review-status-${kind.name}",
                            )
                        }
                    }
                    val secondaryReason = ReasonCatalogue.resolve(correction.reasonCode, correction.remark).let { res ->
                        res.customMessage ?: res.messageRes?.let { stringResource(it) }.orEmpty()
                    }
                    if (secondaryReason.isNotBlank()) {
                        Text(
                            text = stringResource(R.string.rd_rekyc_requested_reason, secondaryReason),
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                } else {
                    if (docInfo?.reviewStatus == DocumentAcceptanceStatus.REJECTED) {
                        StatusPill(
                            text = stringResource(R.string.rd_status_rejected),
                            kind = StatusPillKind.ERROR,
                            tag = "review-status-${kind.name}",
                        )
                    }
                    CorrectionFieldLabel(correction.field)
                    Reason(correction.reasonCode, correction.remark, step.support, reference)
                }
            } else if (docInfo?.reviewStatus == DocumentAcceptanceStatus.REJECTED && docInfo.reasonCode != null) {
                Reason(
                    reasonCode = docInfo.reasonCode,
                    support = step.support,
                    reference = reference,
                )
            }
            Text(
                stringResource(when (kind) {
                    DocumentKind.BANK_PROOF -> R.string.rd_doc_bank_hint
                    DocumentKind.BUSINESS_PROOF -> R.string.rd_doc_business_hint
                    DocumentKind.BUSINESS_GOODS_PHOTO -> R.string.rd_doc_goods_hint
                    DocumentKind.EMPLOYEE_PHOTO_WITH_OWNER -> R.string.rd_doc_employee_owner_hint
                    DocumentKind.SHOP_PHOTO -> R.string.rd_doc_shop_hint
                    DocumentKind.SELFIE_WITH_STORE -> R.string.rd_doc_selfie_hint
                    else -> R.string.rd_doc_card_hint
                }),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )

            if (kind == DocumentKind.BUSINESS_PROOF) {
                val subtypes = step.config?.businessProofSubtypes().orEmpty()
                if (subtypes.isNotEmpty()) {
                    var selectedSubtypeCode by remember(subtypes) {
                        mutableStateOf(model.selectedDocumentSubtype(kind) ?: subtypes.first().code)
                    }
                    val selectedSubtype = subtypes.firstOrNull { it.code == selectedSubtypeCode } ?: subtypes.first()
                    Picker(
                        labelText = stringResource(R.string.rd_business_proof_subtype),
                        tag = "business-proof-subtype",
                        value = selectedSubtype.code,
                        options = subtypes.map { it.code to it.label.forLocale(locale) },
                        busy = busy,
                    ) { chosen ->
                        selectedSubtypeCode = chosen
                        model.selectDocumentSubtype(kind, chosen)
                    }
                    if (!selectedSubtype.exampleImage.isNullOrBlank()) {
                        TextButton(
                            onClick = { viewingExample = selectedSubtype },
                            enabled = !busy,
                            modifier = Modifier.testTag("view-example-${kind.name}"),
                        ) {
                            Text(stringResource(R.string.rd_view_example))
                        }
                    }
                }
            }

            if (docId != null) {
                val thumbState by produceState<ThumbnailLoadState>(ThumbnailLoadState.Loading, docId) {
                    value = ThumbnailLoadState.Loading
                    val bytes = model.documentBytes(docId)
                    val bmp = bytes?.let { withContext(Dispatchers.IO) { decodeSampledBitmap(it, 256) } }
                    value = if (bmp != null) ThumbnailLoadState.Loaded(bmp) else ThumbnailLoadState.Failed
                }
                val thumbnail = (thumbState as? ThumbnailLoadState.Loaded)?.bitmap
                DocumentThumbnailRow(
                    kind = kind,
                    thumbnail = thumbnail,
                    loading = thumbState is ThumbnailLoadState.Loading,
                    failed = thumbState is ThumbnailLoadState.Failed,
                    enabled = !busy,
                    onView = {
                        scope.launch {
                            val bytes = model.documentBytes(docId)
                            viewingBitmap = bytes?.let { withContext(Dispatchers.IO) { decodeSampledBitmap(it, 2048) } }
                                ?: thumbnail
                            viewingKind = kind
                        }
                    },
                )
                OutlinedButton(
                    onClick = {
                        denied = false
                        if (ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
                            if (onOpenCamera != null) onOpenCamera(kind) else cameraFor = kind
                        } else {
                            requested = kind
                            permission.launch(Manifest.permission.CAMERA)
                        }
                    },
                    enabled = !busy && requested == null,
                    shape = FieldShape,
                    modifier = Modifier.fillMaxWidth().heightIn(min = 44.dp).testTag("replace-${kind.name}"),
                ) {
                    Icon(
                        painter = painterResource(R.drawable.rd_ic_camera),
                        contentDescription = null,
                        modifier = Modifier.size(18.dp),
                    )
                    Spacer(Modifier.width(8.dp))
                    Text(
                        if (kind == DocumentKind.SELFIE_WITH_STORE) stringResource(R.string.rd_replace_selfie)
                        else stringResource(R.string.rd_replace_doc, stringResource(kind.label)),
                    )
                }
            } else {
                val captureAction = {
                    denied = false
                    if (ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
                        if (onOpenCamera != null) onOpenCamera(kind) else cameraFor = kind
                    } else {
                        requested = kind
                        permission.launch(Manifest.permission.CAMERA)
                    }
                }
                val captureText = if (kind == DocumentKind.SELFIE_WITH_STORE) {
                    stringResource(R.string.rd_capture_selfie)
                } else {
                    stringResource(R.string.rd_capture_doc, stringResource(kind.label))
                }
                if (step.currentStep == OnboardingStep.BANK_PROOF) {
                    Button(
                        onClick = captureAction,
                        enabled = !busy && requested == null,
                        shape = FieldShape,
                        modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp).testTag("capture-${kind.name}"),
                    ) {
                        Icon(
                            painter = painterResource(R.drawable.rd_ic_camera),
                            contentDescription = null,
                            modifier = Modifier.size(18.dp),
                        )
                        Spacer(Modifier.width(8.dp))
                        Text(captureText)
                    }
                } else {
                    FilledTonalButton(
                        onClick = captureAction,
                        enabled = !busy && requested == null,
                        shape = FieldShape,
                        modifier = Modifier.fillMaxWidth().heightIn(min = 44.dp).testTag("capture-${kind.name}"),
                    ) {
                        Icon(
                            painter = painterResource(R.drawable.rd_ic_camera),
                            contentDescription = null,
                            modifier = Modifier.size(18.dp),
                        )
                        Spacer(Modifier.width(8.dp))
                        Text(captureText)
                    }
                }
            }
        }
    }

    val openKind = viewingKind
    if (openKind != null) {
        FullSizeDocumentDialog(
            title = stringResource(openKind.label),
            bitmap = viewingBitmap,
            onDismiss = {
                viewingKind = null
                viewingBitmap = null
            },
        )
    }

    val example = viewingExample
    if (example != null) {
        val exampleBitmap = remember(example.exampleImage) {
            decodeDataUriBitmap(example.exampleImage)
        }
        FullSizeDocumentDialog(
            title = stringResource(R.string.rd_example_photo_title, example.label.forLocale(locale)),
            bitmap = exampleBitmap,
            onDismiss = { viewingExample = null },
        )
    }
}

private fun decodeDataUriBitmap(uri: String?): Bitmap? {
    if (uri.isNullOrBlank()) return null
    val comma = uri.indexOf(',')
    if (!uri.startsWith("data:image/") || comma < 0) return null
    return runCatching {
        val bytes = Base64.decode(uri.substring(comma + 1), Base64.DEFAULT)
        BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
    }.getOrNull()
}

internal sealed interface ThumbnailLoadState {
    data object Loading : ThumbnailLoadState
    data class Loaded(val bitmap: Bitmap) : ThumbnailLoadState
    data object Failed : ThumbnailLoadState
}

@Composable
internal fun DocumentThumbnailRow(
    kind: DocumentKind,
    thumbnail: Bitmap?,
    enabled: Boolean,
    loading: Boolean = false,
    failed: Boolean = false,
    onView: () -> Unit,
) {
    val viewDesc = stringResource(R.string.rd_view_full_size, stringResource(kind.label))
    Surface(
        shape = FieldShape,
        color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.5f),
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
        modifier = Modifier.fillMaxWidth()
            .testTag("thumbnail-${kind.name}")
            .clickable(enabled = enabled, onClickLabel = viewDesc, onClick = onView),
    ) {
        Row(
            modifier = Modifier.padding(10.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(
                modifier = Modifier.size(width = 76.dp, height = 56.dp)
                    .clip(RoundedCornerShape(8.dp))
                    .background(
                        if (loading) MaterialTheme.colorScheme.surfaceVariant
                        else MaterialTheme.colorScheme.surface,
                    )
                    .border(1.dp, MaterialTheme.colorScheme.outlineVariant, RoundedCornerShape(8.dp)),
                contentAlignment = Alignment.Center,
            ) {
                when {
                    thumbnail != null -> Image(
                        bitmap = thumbnail.asImageBitmap(),
                        contentDescription = viewDesc,
                        contentScale = ContentScale.Crop,
                        modifier = Modifier.fillMaxSize(),
                    )
                    loading -> Box(
                        modifier = Modifier.fillMaxSize().background(MaterialTheme.colorScheme.surfaceVariant),
                    )
                    failed -> Icon(
                        painter = painterResource(R.drawable.rd_ic_error_circle),
                        contentDescription = stringResource(R.string.rd_preview_unavailable),
                        tint = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.size(22.dp),
                    )
                    else -> Icon(
                        painter = painterResource(R.drawable.rd_ic_camera),
                        contentDescription = viewDesc,
                        tint = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.size(22.dp),
                    )
                }
            }
            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(
                    stringResource(if (failed) R.string.rd_preview_unavailable else R.string.rd_uploaded),
                    style = MaterialTheme.typography.bodyMedium,
                )
                Text(
                    stringResource(R.string.rd_tap_to_view),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.primary,
                )
            }
            Icon(
                painter = painterResource(R.drawable.rd_ic_zoom),
                contentDescription = null,
                tint = MaterialTheme.colorScheme.primary,
                modifier = Modifier.size(18.dp),
            )
        }
    }
}

internal fun documentStatusPill(uploaded: Boolean, info: DocumentReviewInfo?): Pair<Int, StatusPillKind> = when {
    !uploaded -> R.string.rd_status_required to StatusPillKind.PENDING
    info?.reviewStatus == DocumentAcceptanceStatus.ACCEPTED -> R.string.rd_status_accepted to StatusPillKind.SUCCESS
    info?.reviewStatus == DocumentAcceptanceStatus.REJECTED -> R.string.rd_status_rejected to StatusPillKind.ERROR
    else -> R.string.rd_status_uploaded to StatusPillKind.SUCCESS
}

@Composable
internal fun FullScreenCameraDestination(
    kind: DocumentKind,
    busy: Boolean,
    newFile: () -> File?,
    onClose: () -> Unit,
    onCaptured: (File) -> Unit,
) {
    BackHandler(enabled = !busy, onBack = onClose)
    val isSelfie = kind == DocumentKind.SELFIE_WITH_STORE
    val title = stringResource(kind.label)
    val hint = stringResource(if (isSelfie) R.string.rd_frame_selfie else R.string.rd_frame_document)
    Box(modifier = Modifier.fillMaxSize().background(Color.Black)) {
        CaptureCamera(
            front = isSelfie,
            busy = busy,
            title = title,
            hint = hint,
            newFile = newFile,
            onClose = onClose,
            onCaptured = onCaptured,
        )
    }
}

@Composable
internal fun FullScreenPreviewDestination(
    kind: DocumentKind,
    file: File?,
    busy: Boolean,
    error: StepError?,
    errorRequestId: String?,
    onRetake: () -> Unit,
    onClose: () -> Unit,
    onUsePhoto: (File) -> Unit,
) {
    BackHandler(enabled = !busy, onBack = onRetake)
    var image by remember(file) { mutableStateOf<Bitmap?>(null) }
    LaunchedEffect(file) {
        image = file?.let { withContext(Dispatchers.IO) { BitmapFactory.decodeFile(it.path) } }
    }

    Box(modifier = Modifier.fillMaxSize().background(Color.Black).safeDrawingPadding()) {
        image?.let {
            Image(
                bitmap = it.asImageBitmap(),
                contentDescription = stringResource(R.string.rd_photo_preview),
                contentScale = ContentScale.Fit,
                modifier = Modifier.fillMaxSize().padding(top = 64.dp, bottom = 120.dp),
            )
        }
        Row(
            modifier = Modifier.fillMaxWidth().align(Alignment.TopCenter).padding(horizontal = 12.dp, vertical = 8.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = stringResource(kind.label),
                color = Color.White,
                style = MaterialTheme.typography.titleMedium,
                modifier = Modifier.padding(start = 8.dp).weight(1f),
            )
            IconButton(
                onClick = onClose,
                enabled = !busy,
                modifier = Modifier.testTag("doc-camera-close"),
            ) {
                Icon(
                    painter = painterResource(R.drawable.rd_ic_close),
                    contentDescription = stringResource(R.string.rd_cancel),
                    tint = Color.White,
                )
            }
        }
        Column(
            modifier = Modifier.fillMaxWidth()
                .align(Alignment.BottomCenter)
                .background(Color.Black.copy(alpha = 0.72f))
                .padding(horizontal = 20.dp, vertical = 16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            if (busy) {
                LinearProgressIndicator(modifier = Modifier.fillMaxWidth())
                Text(stringResource(R.string.rd_uploading), color = Color.White, style = MaterialTheme.typography.bodySmall)
            }
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                OutlinedButton(
                    onClick = onRetake,
                    enabled = !busy,
                    shape = FieldShape,
                    colors = ButtonDefaults.outlinedButtonColors(contentColor = Color.White),
                    border = BorderStroke(1.dp, Color.White.copy(alpha = 0.6f)),
                    modifier = Modifier.weight(1f).heightIn(min = 48.dp).testTag("retake-photo"),
                ) {
                    Text(stringResource(R.string.rd_retake))
                }
                Button(
                    onClick = { file?.let(onUsePhoto) },
                    enabled = !busy && file != null && image != null,
                    shape = FieldShape,
                    modifier = Modifier.weight(1f).heightIn(min = 48.dp).testTag("upload-photo"),
                ) {
                    Text(stringResource(R.string.rd_use_photo))
                }
            }
        }
    }
}

@Composable
internal fun DocumentFrameOverlay(isSelfie: Boolean, modifier: Modifier = Modifier) {
    Canvas(modifier = modifier.fillMaxSize()) {
        val widthRatio = if (isSelfie) 0.72f else 0.86f
        val frameWidth = size.width * widthRatio
        val frameHeight = if (isSelfie) frameWidth * 1.25f else frameWidth / 1.586f
        val left = (size.width - frameWidth) / 2f
        val top = (size.height - frameHeight) / 2f
        val rect = Rect(Offset(left, top), Size(frameWidth, frameHeight))
        val corner = 20.dp.toPx()
        val cutout = Path().apply {
            addRoundRect(RoundRect(rect, CornerRadius(corner, corner)))
        }
        clipPath(cutout, clipOp = ClipOp.Difference) {
            drawRect(Color.Black.copy(alpha = 0.52f))
        }
        drawRoundRect(
            color = Color.White.copy(alpha = 0.45f),
            topLeft = rect.topLeft,
            size = rect.size,
            cornerRadius = CornerRadius(corner, corner),
            style = Stroke(width = 1.5.dp.toPx()),
        )
        val bracket = 28.dp.toPx()
        val strokeWidth = 3.5.dp.toPx()
        val right = rect.right
        val bottom = rect.bottom
        listOf(
            Offset(left, top + bracket) to Offset(left, top),
            Offset(left, top) to Offset(left + bracket, top),
            Offset(right - bracket, top) to Offset(right, top),
            Offset(right, top) to Offset(right, top + bracket),
            Offset(left, bottom - bracket) to Offset(left, bottom),
            Offset(left, bottom) to Offset(left + bracket, bottom),
            Offset(right - bracket, bottom) to Offset(right, bottom),
            Offset(right, bottom) to Offset(right, bottom - bracket),
        ).forEach { (start, end) ->
            drawLine(Color.White, start, end, strokeWidth = strokeWidth, cap = StrokeCap.Round)
        }
    }
}

@SuppressLint("MissingPermission")
@Composable
internal fun CameraPreview(
    front: Boolean,
    title: String,
    hint: String,
    newFile: () -> File?,
    onClose: () -> Unit,
    onCaptured: (File) -> Unit,
) {
    val context = LocalContext.current
    val lifecycle = LocalLifecycleOwner.current
    val executor = remember(context) { ContextCompat.getMainExecutor(context) }
    val controller = remember(context) {
        LifecycleCameraController(context).apply { setEnabledUseCases(CameraController.IMAGE_CAPTURE) }
    }
    val scope = rememberCoroutineScope()
    var ready by remember { mutableStateOf(false) }
    var active by remember { mutableStateOf(false) }
    var capturing by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf(false) }
    var preferFront by remember(front) { mutableStateOf(front) }
    var canSwitch by remember { mutableStateOf(false) }
    var flashOn by remember { mutableStateOf(false) }
    var bindingFailed by remember { mutableStateOf(false) }

    DisposableEffect(controller, lifecycle, preferFront) {
        active = true
        ready = false
        bindingFailed = false
        val initialization = controller.initializationFuture
        initialization.addListener({
            if (active) {
                try {
                    initialization.get()
                    val hasFront = controller.hasCamera(CameraSelector.DEFAULT_FRONT_CAMERA)
                    val hasBack = controller.hasCamera(CameraSelector.DEFAULT_BACK_CAMERA)
                    canSwitch = hasFront && hasBack
                    val useFront = (preferFront && hasFront) || !hasBack
                    controller.cameraSelector = if (useFront) {
                        CameraSelector.DEFAULT_FRONT_CAMERA
                    } else CameraSelector.DEFAULT_BACK_CAMERA
                    if (useFront) flashOn = false
                    controller.imageCaptureFlashMode =
                        if (flashOn && !useFront) ImageCapture.FLASH_MODE_ON else ImageCapture.FLASH_MODE_OFF
                    controller.bindToLifecycle(lifecycle)
                    ready = true
                } catch (_: Exception) {
                    bindingFailed = true
                }
            }
        }, executor)
        onDispose {
            active = false
            controller.unbind()
        }
    }

    LaunchedEffect(flashOn, preferFront, ready) {
        if (ready) {
            controller.imageCaptureFlashMode =
                if (flashOn && !preferFront) ImageCapture.FLASH_MODE_ON else ImageCapture.FLASH_MODE_OFF
        }
    }

    Box(modifier = Modifier.fillMaxSize()) {
        AndroidView(
            factory = { ctx ->
                PreviewView(ctx).apply {
                    implementationMode = PreviewView.ImplementationMode.COMPATIBLE
                    scaleType = PreviewView.ScaleType.FILL_CENTER
                    this.controller = controller
                }
            },
            modifier = Modifier.fillMaxSize(),
        )
        DocumentFrameOverlay(isSelfie = preferFront)
        Row(
            modifier = Modifier.fillMaxWidth()
                .align(Alignment.TopCenter)
                .safeDrawingPadding()
                .padding(horizontal = 12.dp, vertical = 8.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            IconButton(
                onClick = onClose,
                modifier = Modifier.testTag("doc-preview-close"),
            ) {
                Icon(
                    painter = painterResource(R.drawable.rd_ic_close),
                    contentDescription = stringResource(R.string.rd_cancel),
                    tint = Color.White,
                )
            }
            Text(
                text = title,
                color = Color.White,
                style = MaterialTheme.typography.titleMedium,
                modifier = Modifier.weight(1f).padding(horizontal = 8.dp),
            )
            if (!preferFront) {
                IconButton(
                    onClick = { flashOn = !flashOn },
                    enabled = ready && !capturing,
                    modifier = Modifier.testTag("camera-flash"),
                ) {
                    Icon(
                        painter = painterResource(if (flashOn) R.drawable.rd_ic_flash_on else R.drawable.rd_ic_flash_off),
                        contentDescription = stringResource(if (flashOn) R.string.rd_flash_on else R.string.rd_flash_off),
                        tint = Color.White,
                    )
                }
            }
            if (canSwitch) {
                IconButton(
                    onClick = { preferFront = !preferFront },
                    enabled = ready && !capturing,
                    modifier = Modifier.testTag("camera-switch"),
                ) {
                    Icon(
                        painter = painterResource(R.drawable.rd_ic_flip_camera),
                        contentDescription = stringResource(R.string.rd_switch_camera),
                        tint = Color.White,
                    )
                }
            }
        }
        Column(
            modifier = Modifier.fillMaxWidth()
                .align(Alignment.BottomCenter)
                .safeDrawingPadding()
                .padding(horizontal = 24.dp, vertical = 20.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Surface(
                shape = RoundedCornerShape(999.dp),
                color = Color.Black.copy(alpha = 0.6f),
            ) {
                Text(
                    text = hint,
                    color = Color.White,
                    style = MaterialTheme.typography.bodySmall,
                    modifier = Modifier.padding(horizontal = 14.dp, vertical = 6.dp),
                )
            }
            if (bindingFailed || error) {
                Surface(shape = FieldShape, color = MaterialTheme.colorScheme.errorContainer) {
                    Text(
                        stringResource(R.string.rd_capture_failed),
                        color = MaterialTheme.colorScheme.onErrorContainer,
                        style = MaterialTheme.typography.bodySmall,
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
                    )
                }
            }
            Surface(
                onClick = capture@{
                    val raw = newFile()
                    if (raw == null) {
                        error = true
                        return@capture
                    }
                    capturing = true
                    error = false
                    try {
                        controller.takePicture(
                            ImageCapture.OutputFileOptions.Builder(raw).build(), executor,
                            object : ImageCapture.OnImageSavedCallback {
                                override fun onImageSaved(output: ImageCapture.OutputFileResults) {
                                    if (!active) {
                                        raw.delete()
                                        return
                                    }
                                    val compressed = newFile()
                                    if (compressed == null) {
                                        raw.delete()
                                        capturing = false
                                        error = true
                                        return
                                    }
                                    scope.launch {
                                        var keep = false
                                        try {
                                            keep = withContext(Dispatchers.IO) { encodePhoto(raw, compressed) } && active
                                            if (keep) onCaptured(compressed) else error = true
                                        } catch (cancelled: CancellationException) {
                                            throw cancelled
                                        } catch (_: Exception) {
                                            error = true
                                        } finally {
                                            raw.delete()
                                            if (!keep) compressed.delete()
                                            capturing = false
                                        }
                                    }
                                }

                                override fun onError(exception: ImageCaptureException) {
                                    raw.delete()
                                    if (active) {
                                        capturing = false
                                        error = true
                                    }
                                }
                            },
                        )
                    } catch (_: Exception) {
                        raw.delete()
                        capturing = false
                        error = true
                    }
                },
                enabled = ready && !capturing,
                shape = CircleShape,
                color = Color.Transparent,
                border = BorderStroke(3.dp, Color.White),
                modifier = Modifier.size(74.dp).testTag("camera-shutter"),
            ) {
                Box(contentAlignment = Alignment.Center, modifier = Modifier.fillMaxSize().padding(6.dp)) {
                    Box(
                        modifier = Modifier.fillMaxSize()
                            .clip(CircleShape)
                            .background(if (ready && !capturing) Color.White else Color.White.copy(alpha = 0.45f)),
                    )
                }
            }
        }
    }
}

internal fun decodeSampledBitmap(bytes: ByteArray, maxDimension: Int): Bitmap? {
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
    if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null
    val largest = maxOf(bounds.outWidth, bounds.outHeight)
    var sample = 1
    while (largest / sample > maxDimension * 2) sample *= 2
    return BitmapFactory.decodeByteArray(bytes, 0, bytes.size, BitmapFactory.Options().apply { inSampleSize = sample })
}

private fun encodePhoto(raw: File, destination: File): Boolean {
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeFile(raw.path, bounds)
    if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return false
    val largest = maxOf(bounds.outWidth, bounds.outHeight)
    var sample = 1
    while (largest / sample > 4_096) sample *= 2
    val input = BitmapFactory.decodeFile(raw.path, BitmapFactory.Options().apply { inSampleSize = sample }) ?: return false
    val matrix = Matrix()
    val decodedSize = maxOf(input.width, input.height)
    val scale = minOf(1f, 2048f / decodedSize)
    matrix.setScale(scale, scale)
    val orientation = ExifInterface(raw.path).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)
    when (orientation) {
        ExifInterface.ORIENTATION_FLIP_HORIZONTAL -> matrix.postScale(-1f, 1f)
        ExifInterface.ORIENTATION_ROTATE_180 -> matrix.postRotate(180f)
        ExifInterface.ORIENTATION_FLIP_VERTICAL -> matrix.postScale(1f, -1f)
        ExifInterface.ORIENTATION_TRANSPOSE -> { matrix.postRotate(90f); matrix.postScale(-1f, 1f) }
        ExifInterface.ORIENTATION_ROTATE_90 -> matrix.postRotate(90f)
        ExifInterface.ORIENTATION_TRANSVERSE -> { matrix.postRotate(270f); matrix.postScale(-1f, 1f) }
        ExifInterface.ORIENTATION_ROTATE_270 -> matrix.postRotate(270f)
    }
    val output = Bitmap.createBitmap(input, 0, 0, input.width, input.height, matrix, true)
    try {
        return destination.outputStream().use { output.compress(Bitmap.CompressFormat.JPEG, 70, it) } &&
            destination.length() in 1L..DOCUMENT_MAX_BYTES.toLong()
    } finally {
        if (output != input) output.recycle()
        input.recycle()
    }
}
