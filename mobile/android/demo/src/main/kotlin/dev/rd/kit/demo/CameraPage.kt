package dev.rd.kit.demo

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import dev.rd.kit.camera.CaptureContract
import dev.rd.kit.camera.CaptureMode
import dev.rd.kit.camera.CaptureRequest
import dev.rd.kit.camera.OcrExtractorKind
import dev.rd.kit.camera.ScanParserKind
import dev.rd.kit.ui.components.KitBandHeader
import dev.rd.kit.ui.components.KitButton
import dev.rd.kit.ui.components.KitButtonVariant
import dev.rd.kit.ui.components.KitCard
import dev.rd.kit.ui.components.KitSwitch
import dev.rd.kit.ui.theme.KitTheme

@Composable
fun CameraPageScreen(onBack: () -> Unit) {
    var allowGallery by remember { mutableStateOf(true) }
    var usePanQr by remember { mutableStateOf(false) }
    var resultLog by remember { mutableStateOf("No capture yet") }

    val launcher = rememberLauncherForActivityResult(CaptureContract()) { result ->
        resultLog = result.toString()
    }

    Scaffold(
        containerColor = KitTheme.colors.background,
        topBar = {
            KitBandHeader(
                title = "Camera SDK",
                subtitle = "Photo, selfie, liveness, QR/barcode, OCR & document",
            )
        },
    ) { innerPadding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
                .padding(KitTheme.spacing.lg)
                .verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
        ) {
            KitSwitch(
                checked = allowGallery,
                onCheckedChange = { allowGallery = it },
                label = "Allow gallery import",
            )
            KitSwitch(
                checked = usePanQr,
                onCheckedChange = { usePanQr = it },
                label = "Parse PAN QR (otherwise RAW)",
            )
            CaptureMode.entries.forEach { mode ->
                KitButton(
                    label = "Launch ${mode.name}",
                    onClick = {
                        launcher.launch(
                            CaptureRequest(
                                mode = mode,
                                allowGallery = allowGallery,
                                scanParser = if (usePanQr) ScanParserKind.PAN_QR else ScanParserKind.RAW,
                                ocrExtractor = OcrExtractorKind.PAN,
                            ),
                        )
                    },
                    variant = KitButtonVariant.Primary,
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("demo-camera-mode-${mode.name.lowercase()}"),
                )
            }
            KitCard(modifier = Modifier.fillMaxWidth().testTag("demo-camera-log")) {
                Text(
                    text = resultLog,
                    style = KitTheme.type.small,
                    color = KitTheme.colors.textSecondary,
                )
            }
            KitButton(
                label = "Back",
                onClick = onBack,
                variant = KitButtonVariant.Text,
                modifier = Modifier.fillMaxWidth().testTag("demo-camera-back"),
            )
        }
    }
}
