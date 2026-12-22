package dev.rd.kit.camera.ui

import android.graphics.BitmapFactory
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectTransformGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.testTag
import dev.rd.kit.camera.CameraStrings
import dev.rd.kit.camera.CaptureMetadata
import dev.rd.kit.camera.CaptureMode
import dev.rd.kit.ui.components.KitButton
import dev.rd.kit.ui.components.KitButtonVariant
import dev.rd.kit.ui.components.KitCard
import dev.rd.kit.ui.components.KitTextField
import dev.rd.kit.ui.theme.KitTheme

@Composable
fun ImagePreviewScreen(
    imagePath: String?,
    mode: CaptureMode,
    metadata: CaptureMetadata,
    ocrEditableValue: String,
    onOcrValueChange: (String) -> Unit,
    onRetake: () -> Unit,
    onRotate: (() -> Unit)? = null,
    onUsePhoto: () -> Unit,
    rotationDegrees: Int = 0,
    modifier: Modifier = Modifier,
) {
    var scale by remember { mutableFloatStateOf(1f) }
    var offsetX by remember { mutableFloatStateOf(0f) }
    var offsetY by remember { mutableFloatStateOf(0f) }
    val bitmap = remember(imagePath) {
        imagePath?.let { runCatching { BitmapFactory.decodeFile(it) }.getOrNull() }
    }

    Surface(
        modifier = modifier
            .fillMaxSize()
            .testTag("camera-preview-screen"),
        color = KitTheme.colors.background,
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .safeDrawingPadding(),
            verticalArrangement = Arrangement.SpaceBetween,
        ) {
            Box(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth()
                    .background(Color.Black)
                    .pointerInput(Unit) {
                        detectTransformGestures { _, pan, zoom, _ ->
                            scale = (scale * zoom).coerceIn(1f, 4f)
                            if (scale > 1f) {
                                offsetX += pan.x
                                offsetY += pan.y
                            } else {
                                offsetX = 0f
                                offsetY = 0f
                            }
                        }
                    },
                contentAlignment = Alignment.Center,
            ) {
                if (bitmap != null) {
                    Image(
                        bitmap = bitmap.asImageBitmap(),
                        contentDescription = CameraStrings.text("sdk.camera.capturedPreview", "Captured photo preview"),
                        contentScale = ContentScale.Fit,
                        modifier = Modifier
                            .fillMaxSize()
                            .graphicsLayer(
                                scaleX = scale,
                                scaleY = scale,
                                translationX = offsetX,
                                translationY = offsetY,
                                rotationZ = rotationDegrees.toFloat(),
                            ),
                    )
                } else {
                    Text(
                        text = metadata.scanRaw ?: metadata.ocrExtracted ?: "Preview",
                        style = KitTheme.type.bodyMedium,
                        color = Color.White,
                    )
                }
            }

            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(KitTheme.spacing.md),
                verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
            ) {
                if (mode == CaptureMode.BARCODE_QR && metadata.scanRaw != null) {
                    KitCard(modifier = Modifier.fillMaxWidth().testTag("camera-preview-scan-result")) {
                        Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.xs)) {
                            val pan = metadata.panQr
                            val upi = metadata.upiQr
                            when {
                                pan != null -> {
                                    Text("PAN: ${pan.panNumber}", style = KitTheme.type.sectionTitle, color = KitTheme.colors.textPrimary)
                                    if (pan.name.isNotBlank()) Text("Name: ${pan.name}", style = KitTheme.type.small, color = KitTheme.colors.textSecondary)
                                }
                                upi != null -> {
                                    Text("UPI: ${upi.pa}", style = KitTheme.type.sectionTitle, color = KitTheme.colors.textPrimary)
                                    upi.pn?.let { Text("Payee: $it", style = KitTheme.type.small, color = KitTheme.colors.textSecondary) }
                                }
                                else -> {
                                    Text(metadata.scanRaw, style = KitTheme.type.bodyMedium, color = KitTheme.colors.textPrimary)
                                }
                            }
                        }
                    }
                }

                if (mode == CaptureMode.OCR) {
                    KitTextField(
                        value = ocrEditableValue,
                        onValueChange = onOcrValueChange,
                        label = CameraStrings.text("sdk.camera.ocr.confirmLabel", "Extracted text"),
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("camera-preview-ocr-input"),
                    )
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
                ) {
                    KitButton(
                        label = CameraStrings.text("sdk.camera.retake", "Retake"),
                        onClick = onRetake,
                        variant = KitButtonVariant.Outline,
                        modifier = Modifier
                            .weight(1f)
                            .testTag("camera-preview-retake"),
                    )
                    if (onRotate != null && imagePath != null) {
                        KitButton(
                            label = CameraStrings.text("sdk.camera.rotate", "Rotate"),
                            onClick = onRotate,
                            variant = KitButtonVariant.Tonal,
                            modifier = Modifier.testTag("camera-preview-rotate"),
                        )
                    }
                    KitButton(
                        label = CameraStrings.text("sdk.camera.usePhoto", "Use photo"),
                        onClick = onUsePhoto,
                        variant = KitButtonVariant.Primary,
                        modifier = Modifier
                            .weight(1f)
                            .testTag("camera-preview-use"),
                    )
                }
            }
        }
    }
}
