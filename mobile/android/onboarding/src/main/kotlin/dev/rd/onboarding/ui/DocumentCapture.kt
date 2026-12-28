package dev.rd.onboarding.ui

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.provider.Settings
import android.util.Base64
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import dev.rd.kit.camera.CameraLens
import dev.rd.kit.camera.CaptureMode
import dev.rd.kit.camera.CaptureRequest
import dev.rd.kit.camera.CaptureResult
import dev.rd.kit.camera.CompressionConfig
import dev.rd.kit.camera.GuideOverlay
import dev.rd.kit.camera.ui.CaptureScreen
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
                    val resolution = ReasonCatalogue.resolve(correction.reasonCode, correction.remark, correction.reasonLabel)
                    val secondaryReason = resolution.customMessage ?: resolution.messageRes?.let { stringResource(it) }.orEmpty()
                    if (secondaryReason.isNotBlank()) {
                        Text(
                            text = stringResource(R.string.rd_rekyc_requested_reason, secondaryReason),
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                    ReviewerRemark(resolution.note, "correction-remark-${kind.name.lowercase()}")
                } else {
                    if (docInfo?.reviewStatus == DocumentAcceptanceStatus.REJECTED) {
                        StatusPill(
                            text = stringResource(R.string.rd_status_rejected),
                            kind = StatusPillKind.ERROR,
                            tag = "review-status-${kind.name}",
                        )
                    }
                    CorrectionFieldLabel(correction.field)
                    Reason(
                        correction.reasonCode, correction.remark, step.support, reference,
                        correction.reasonLabel, "correction-remark-${kind.name.lowercase()}",
                    )
                }
            } else if (docInfo?.reviewStatus == DocumentAcceptanceStatus.REJECTED && docInfo.reasonCode != null) {
                Reason(
                    reasonCode = docInfo.reasonCode,
                    remark = docInfo.remark,
                    support = step.support,
                    reference = reference,
                    reasonLabel = docInfo.reasonLabel,
                    remarkTag = "correction-remark-${kind.name.lowercase()}",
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

@Composable
internal fun CameraPreview(
    front: Boolean,
    @Suppress("UNUSED_PARAMETER") title: String,
    @Suppress("UNUSED_PARAMETER") hint: String,
    newFile: () -> File?,
    onClose: () -> Unit,
    onCaptured: (File) -> Unit,
) {
    CaptureScreen(
        request = CaptureRequest(
            mode = if (front) CaptureMode.SELFIE else CaptureMode.DOCUMENT,
            lens = if (front) CameraLens.FRONT else CameraLens.BACK,
            overlay = if (front) GuideOverlay.OVAL else GuideOverlay.ID_CARD,
            allowGallery = false,
            compression = CompressionConfig(
                maxDimension = 2048,
                quality = 70,
                maxBytes = DOCUMENT_MAX_BYTES.toLong(),
            ),
            allowMlKitDocumentScanner = false,
        ),
        onResult = { result ->
            when (result) {
                is CaptureResult.Success -> {
                    val captured = result.files.firstOrNull()?.path?.let(::File)
                    val destination = newFile()
                    if (captured != null && captured.isFile && destination != null) {
                        captured.copyTo(destination, overwrite = true)
                        captured.delete()
                        onCaptured(destination)
                    } else {
                        captured?.delete()
                        onClose()
                    }
                }
                CaptureResult.Cancelled,
                is CaptureResult.PermissionDenied,
                is CaptureResult.Failed,
                -> onClose()
            }
        },
    )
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

