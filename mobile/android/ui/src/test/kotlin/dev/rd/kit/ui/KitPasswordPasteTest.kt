package dev.rd.kit.ui

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.view.KeyEvent
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.input.key.KeyEvent as ComposeKeyEvent
import androidx.compose.ui.platform.LocalTextToolbar
import androidx.compose.ui.platform.TextToolbar
import androidx.compose.ui.platform.TextToolbarStatus
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performKeyPress
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.text.AnnotatedString
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.rd.kit.ui.components.KitMaskedTextField
import dev.rd.kit.ui.theme.KitTheme
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

private const val CLIP = "Pasted123"
private const val HINT = "Paste is off"

@RunWith(AndroidJUnit4::class)
@Config(sdk = [35], shadows = [ShortcutKeyCharacterMap::class])
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class KitPasswordPasteTest {
    @get:Rule val rule = createComposeRule()

    private var value by mutableStateOf("")
    private val toolbar = RecordingToolbar()

    private fun render(blockPaste: Boolean) {
        val context = ApplicationProvider.getApplicationContext<Context>()
        (context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager)
            .setPrimaryClip(ClipData.newPlainText("test", CLIP))
        rule.setContent {
            KitTheme {
                CompositionLocalProvider(LocalTextToolbar provides toolbar) {
                    KitMaskedTextField(
                        value = value,
                        onValueChange = { value = it },
                        label = "Password",
                        helperText = "Helper",
                        blockPaste = blockPaste,
                        pasteBlockedHint = HINT,
                    )
                }
            }
        }
    }

    private fun field() = rule.onNode(hasSetTextAction())

    /** A hardware key with its modifier state, as a physical keyboard sends it. */
    private fun press(keyCode: Int, metaState: Int) {
        field().performKeyPress(ComposeKeyEvent(KeyEvent(0, 0, KeyEvent.ACTION_DOWN, keyCode, 0, metaState)))
    }

    private fun pasteEveryWay(): List<() -> Unit> = listOf(
        { field().performSemanticsAction(SemanticsActions.PasteText) },
        { press(KeyEvent.KEYCODE_V, KeyEvent.META_CTRL_ON or KeyEvent.META_CTRL_LEFT_ON) },
        { press(KeyEvent.KEYCODE_INSERT, KeyEvent.META_SHIFT_ON or KeyEvent.META_SHIFT_LEFT_ON) },
        // Also what the keyboard's own "paste" action sends.
        { press(KeyEvent.KEYCODE_PASTE, 0) },
    )

    @Test
    fun blockedFieldIgnoresEveryPasteAndShowsTheHint() {
        render(blockPaste = true)
        field().performSemanticsAction(SemanticsActions.RequestFocus)
        pasteEveryWay().forEachIndexed { index, paste ->
            rule.runOnIdle { value = "" }
            field().performTextInput("a")
            rule.onNodeWithText(HINT).assertDoesNotExist()
            paste()
            rule.waitForIdle()
            assertEquals("paste route $index", "a", value)
            rule.onNodeWithText(HINT).assertExists()
        }
        field().performTextInput("b")
        rule.waitForIdle()
        assertEquals("ab", value)
        rule.onNodeWithText(HINT).assertDoesNotExist()
        rule.onNodeWithText("Helper").assertExists()
    }

    @Test
    fun maskedFieldWithoutBlockPasteStillPastes() {
        render(blockPaste = false)
        field().performSemanticsAction(SemanticsActions.RequestFocus)
        pasteEveryWay().forEachIndexed { index, paste ->
            rule.runOnIdle { value = "" }
            paste()
            rule.waitForIdle()
            assertEquals("paste route $index", CLIP, value)
        }
        rule.onNodeWithText(HINT).assertDoesNotExist()
    }

    // Below API 28 there is no magnifier, which Robolectric cannot dismiss.
    @Test
    @Config(sdk = [27])
    fun blockedFieldToolbarOffersNoPaste() {
        value = "abc"
        render(blockPaste = true)
        field().performSemanticsAction(SemanticsActions.OnLongClick)
        rule.waitForIdle()
        assertTrue(toolbar.shown > 0)
        assertNull(toolbar.paste)
    }

    // Below API 28 there is no magnifier, which Robolectric cannot dismiss.
    @Test
    @Config(sdk = [27])
    fun toolbarWithoutBlockPasteOffersPaste() {
        value = "abc"
        render(blockPaste = false)
        field().performSemanticsAction(SemanticsActions.OnLongClick)
        rule.waitForIdle()
        assertTrue(toolbar.shown > 0)
        assertNotNull(toolbar.paste)
    }

    @Test
    fun blockedFieldStaysAPasswordFieldThatAccessibilityCanSet() {
        render(blockPaste = true)
        field().performSemanticsAction(SemanticsActions.SetText) { it(AnnotatedString("typed")) }
        rule.waitForIdle()
        assertEquals("typed", value)
        assertNotNull(field().fetchSemanticsNode().config.getOrElseNullable(SemanticsProperties.Password) { null })
    }
}

private class RecordingToolbar : TextToolbar {
    var shown = 0
    var paste: (() -> Unit)? = null

    override var status = TextToolbarStatus.Hidden
        private set

    override fun showMenu(
        rect: Rect,
        onCopyRequested: (() -> Unit)?,
        onPasteRequested: (() -> Unit)?,
        onCutRequested: (() -> Unit)?,
        onSelectAllRequested: (() -> Unit)?,
    ) {
        shown++
        paste = onPasteRequested
        status = TextToolbarStatus.Shown
    }

    override fun hide() {
        status = TextToolbarStatus.Hidden
    }
}
