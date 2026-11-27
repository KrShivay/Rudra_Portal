package dev.rd.onboarding.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.material3.Button
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import dev.rd.onboarding.R
import java.io.File

/** Debug-only hook. Instrumentation sets the writer on the main thread. */
object CameraTestFixture {
    var writePhoto: ((File) -> Unit)? = null
}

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
    val writeFixture = CameraTestFixture.writePhoto
    if (writeFixture == null) {
        CameraPreview(front, title, hint, newFile, onClose, onCaptured)
        return
    }
    Box(modifier = Modifier.fillMaxSize()) {
        DocumentFrameOverlay(isSelfie = front)
        Row(
            modifier = Modifier.fillMaxWidth()
                .align(Alignment.TopCenter)
                .safeDrawingPadding()
                .padding(horizontal = 12.dp, vertical = 8.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            IconButton(onClick = onClose) {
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
        }
        Column(
            modifier = Modifier.fillMaxWidth()
                .align(Alignment.BottomCenter)
                .safeDrawingPadding()
                .padding(horizontal = 24.dp, vertical = 24.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text(hint, color = Color.White, style = MaterialTheme.typography.bodySmall)
            Button(
                onClick = {
                    newFile()?.let { destination ->
                        writeFixture(destination)
                        onCaptured(destination)
                    }
                },
                enabled = !busy,
                shape = FieldShape,
                modifier = Modifier.fillMaxWidth().height(48.dp).testTag("capture-fixture"),
            ) {
                Text(stringResource(R.string.rd_take_photo))
            }
        }
    }
}
