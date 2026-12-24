package dev.rd.kit.ui

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.rd.kit.ui.components.KitTimePickerField
import dev.rd.kit.ui.theme.KitTheme
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(AndroidJUnit4::class)
@Config(sdk = [35], qualifiers = "w640dp-h360dp-land")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class KitTimePickerLandscapeTest {
    @get:Rule val rule = createComposeRule()

    @Test
    fun landscapePickerKeepsOkAndCancelReachableAndReturnsTime() {
        var picked: Pair<Int, Int>? = null
        rule.setContent {
            KitTheme {
                KitTimePickerField(
                    label = "Start time",
                    valueText = "",
                    onTimeSelected = { h, m -> picked = h to m },
                    initialHour = 9,
                    initialMinute = 30,
                    is24Hour = true,
                )
            }
        }
        rule.onNodeWithText("Start time").performClick()
        rule.onNodeWithTag("kit-modal-confirm").assertIsDisplayed()
        rule.onNodeWithTag("kit-modal-dismiss").assertIsDisplayed()
        rule.onNodeWithTag("kit-modal-confirm").performClick()
        assertEquals(9 to 30, picked)
    }
}
