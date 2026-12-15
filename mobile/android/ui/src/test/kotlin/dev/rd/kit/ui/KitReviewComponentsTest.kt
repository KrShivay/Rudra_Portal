package dev.rd.kit.ui

import android.view.MotionEvent
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.width
import androidx.compose.material3.Text
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.rd.kit.ui.components.KitButton
import dev.rd.kit.ui.components.KitDigitInput
import dev.rd.kit.ui.components.KitEmptyState
import dev.rd.kit.ui.components.KitKeyValueList
import dev.rd.kit.ui.components.KitKeyValueRow
import dev.rd.kit.ui.components.KitMaskedTextField
import dev.rd.kit.ui.components.KitModalDialog
import dev.rd.kit.ui.theme.KitTheme
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import org.robolectric.shadows.ShadowDialog

@RunWith(AndroidJUnit4::class)
@Config(sdk = [35])
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class KitReviewComponentsTest {
    @get:Rule val rule = createComposeRule()

    @Test
    fun modalIgnoresBackAndClosesThroughItsExplicitAction() {
        var dismissed = false
        rule.setContent {
            KitTheme {
                KitModalDialog("Confirm transfer", { dismissed = true }, "Cancel", { dismissed = true }) {
                    Text("Review the amount.")
                }
            }
        }
        @Suppress("DEPRECATION")
        rule.runOnIdle {
            val dialog = ShadowDialog.getLatestDialog()
            dialog.onBackPressed()
            val outside = MotionEvent.obtain(0, 0, MotionEvent.ACTION_OUTSIDE, -1f, -1f, 0)
            try {
                dialog.dispatchTouchEvent(outside)
            } finally {
                outside.recycle()
            }
        }
        assertFalse(dismissed)
        rule.onNodeWithText("Cancel").performClick()
        assertTrue(dismissed)
    }

    @Test
    fun maskedTextRemasksOnResetAndWhenLeavingComposition() {
        var reset by mutableStateOf(0)
        var visible by mutableStateOf(true)
        rule.setContent {
            KitTheme {
                if (visible) KitMaskedTextField("123456789012", {}, "Aadhaar", resetKey = reset)
            }
        }
        rule.onNodeWithContentDescription("Show").performClick()
        rule.onNodeWithContentDescription("Hide").assertIsDisplayed()
        rule.runOnIdle { reset++ }
        rule.onNodeWithContentDescription("Show").performClick()
        rule.runOnIdle { visible = false }
        rule.waitForIdle()
        rule.runOnIdle { visible = true }
        rule.onNodeWithContentDescription("Show").assertIsDisplayed()
    }

    @Test
    fun maskedDigitsRevealAndRemaskOnClear() {
        var digits by mutableStateOf("123456")
        rule.setContent {
            KitTheme { KitDigitInput(digits, { digits = it }, "TPIN", masked = true) }
        }
        rule.onNodeWithText("1").assertDoesNotExist()
        rule.onNodeWithContentDescription("Show").performClick()
        rule.onNodeWithText("1").assertIsDisplayed()
        rule.runOnIdle { digits = "" }
        rule.onNodeWithContentDescription("Show").assertIsDisplayed()
        rule.runOnIdle { digits = "123456" }
        rule.onNodeWithText("1").assertDoesNotExist()
    }

    @Test
    fun keyValueWeightsAndDescriptionAlignmentAllowWrapAndAnAction() {
        val longId = "abcdefghijklmnopqrstuvwxyz0123456789".repeat(3)
        var acted = false
        rule.setContent {
            KitTheme {
                Column(Modifier.width(240.dp)) {
                    KitKeyValueList(listOf(KitKeyValueRow("Request ID", longId)))
                    KitEmptyState(
                        title = "No transfers",
                        description = "Try a different date range.",
                        action = { KitButton(label = "Clear", onClick = { acted = true }) },
                    )
                }
            }
        }

        assertEquals(FontWeight.SemiBold, layout("Request ID").layoutInput.style.fontWeight)
        val value = layout(longId)
        assertEquals(FontWeight.Normal, value.layoutInput.style.fontWeight)
        assertTrue(value.lineCount > 1)
        assertFalse(value.isLineEllipsized(value.lineCount - 1))
        assertEquals(TextAlign.Start, layout("Try a different date range.").layoutInput.style.textAlign)
        rule.onNodeWithText("Clear").performClick()
        assertTrue(acted)
    }

    private fun layout(text: String): TextLayoutResult {
        val layouts = mutableListOf<TextLayoutResult>()
        rule.onNodeWithText(text).performSemanticsAction(SemanticsActions.GetTextLayoutResult) { it(layouts) }
        return layouts.single()
    }
}
