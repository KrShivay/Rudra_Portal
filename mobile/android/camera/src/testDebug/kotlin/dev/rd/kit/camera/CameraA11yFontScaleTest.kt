package dev.rd.kit.camera

import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertHasClickAction
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.unit.Density
import dev.rd.kit.camera.ui.CameraPermissionGate
import dev.rd.kit.camera.ui.CameraPermissionStatus
import dev.rd.kit.camera.ui.ImagePreviewScreen
import dev.rd.kit.ui.theme.KitTheme
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class CameraA11yFontScaleTest {

    @get:Rule
    val rule = createComposeRule()

    private val isButton = SemanticsMatcher.expectValue(SemanticsProperties.Role, Role.Button)

    @Test
    fun permissionGateAtFontScale200ShowsActionsAsButtons() {
        rule.setContent {
            val base = LocalDensity.current
            CompositionLocalProvider(LocalDensity provides Density(base.density, fontScale = 2f)) {
                KitTheme {
                    CameraPermissionGate(
                        onCancel = {},
                        permissionEvaluator = { _, _ -> CameraPermissionStatus.DENIED },
                    ) {}
                }
            }
        }
        rule.onNodeWithTag("camera-permission-screen").assertIsDisplayed()
        rule.onNodeWithTag("camera-permission-cancel").assertIsDisplayed().assertHasClickAction().assert(isButton)
    }

    @Test
    fun previewAtFontScale200KeepsRetakeAndUseReachable() {
        rule.setContent {
            val base = LocalDensity.current
            CompositionLocalProvider(LocalDensity provides Density(base.density, fontScale = 2f)) {
                KitTheme {
                    ImagePreviewScreen(
                        imagePath = null,
                        mode = CaptureMode.OCR,
                        metadata = CaptureMetadata(mode = CaptureMode.OCR, ocrExtracted = "ABCDE1234F"),
                        ocrEditableValue = "ABCDE1234F",
                        onOcrValueChange = {},
                        onRetake = {},
                        onUsePhoto = {},
                    )
                }
            }
        }
        rule.onNodeWithTag("camera-preview-screen").assertIsDisplayed()
        rule.onNodeWithTag("camera-preview-retake").assertIsDisplayed().assertHasClickAction().assert(isButton)
        rule.onNodeWithTag("camera-preview-use").assertIsDisplayed().assertHasClickAction().assert(isButton)
    }
}
