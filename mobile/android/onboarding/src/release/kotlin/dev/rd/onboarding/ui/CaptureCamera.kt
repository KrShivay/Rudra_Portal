package dev.rd.onboarding.ui

import androidx.compose.runtime.Composable
import java.io.File

@Composable
internal fun CaptureCamera(
    front: Boolean,
    busy: Boolean,
    title: String,
    hint: String,
    newFile: () -> File?,
    onClose: () -> Unit,
    onCaptured: (File) -> Unit,
) {
    CameraPreview(front, title, hint, newFile, onClose, onCaptured)
}
