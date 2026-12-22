package dev.rd.kit.camera

import androidx.compose.material3.Text
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextReplacement
import dev.rd.kit.camera.ui.CameraPermissionGate
import dev.rd.kit.camera.ui.CameraPermissionStatus
import dev.rd.kit.camera.ui.ImagePreviewScreen
import dev.rd.kit.ui.theme.KitTheme
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class CameraUiComposeTest {

    @get:Rule
    val rule = createComposeRule()

    @Test
    fun cameraPermissionGateShowsDeniedPermanentAndGrantedStates() {
        var status by mutableStateOf(CameraPermissionStatus.DENIED)
        var cancelled = false
        rule.setContent {
            KitTheme {
                CameraPermissionGate(
                    onCancel = { cancelled = true },
                    permissionEvaluator = { _, _ -> status },
                ) {
                    Text("Camera Ready")
                }
            }
        }
        rule.onNodeWithTag("camera-permission-screen").assertIsDisplayed()
        rule.onNodeWithText("Try again").assertIsDisplayed()

        status = CameraPermissionStatus.PERMANENTLY_DENIED
        rule.waitForIdle()
        rule.onNodeWithText("Open settings").assertIsDisplayed()

        rule.onNodeWithTag("camera-permission-cancel").performClick()
        assertTrue(cancelled)

        status = CameraPermissionStatus.GRANTED
        rule.waitForIdle()
        rule.onNodeWithText("Camera Ready").assertIsDisplayed()
    }

    @Test
    fun imagePreviewShowsScanResultAndEditableOcr() {
        var ocrVal by mutableStateOf("ABCDE1234F")
        var retaken = false
        var used = false
        rule.setContent {
            KitTheme {
                ImagePreviewScreen(
                    imagePath = null,
                    mode = CaptureMode.OCR,
                    metadata = CaptureMetadata(
                        mode = CaptureMode.OCR,
                        ocrExtracted = "ABCDE1234F",
                    ),
                    ocrEditableValue = ocrVal,
                    onOcrValueChange = { ocrVal = it },
                    onRetake = { retaken = true },
                    onUsePhoto = { used = true },
                )
            }
        }
        rule.onNodeWithTag("camera-preview-screen").assertIsDisplayed()
        rule.onNode(hasSetTextAction()).performTextReplacement("XYZAB5678C")
        assertEquals("XYZAB5678C", ocrVal)

        rule.onNodeWithTag("camera-preview-retake").performClick()
        assertTrue(retaken)
        rule.onNodeWithTag("camera-preview-use").performClick()
        assertTrue(used)
    }

    @Test
    fun imagePreviewShowsPanQrResultCard() {
        val panQr = PanCardParser.parsePANCardQR(
            "Name: RAVI KUMAR\nFather Name: SURESH KUMAR\nDOB: 01/01/1990\nPAN: ABCDE1234F",
        )
        rule.setContent {
            KitTheme {
                ImagePreviewScreen(
                    imagePath = null,
                    mode = CaptureMode.BARCODE_QR,
                    metadata = CaptureMetadata(
                        mode = CaptureMode.BARCODE_QR,
                        scanRaw = panQr.rawData,
                        panQr = panQr,
                    ),
                    ocrEditableValue = "",
                    onOcrValueChange = {},
                    onRetake = {},
                    onUsePhoto = {},
                )
            }
        }
        rule.onNodeWithTag("camera-preview-scan-result").assertIsDisplayed()
        rule.onNodeWithText("PAN: ABCDE1234F").assertIsDisplayed()
    }
}
