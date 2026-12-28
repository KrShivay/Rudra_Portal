package com.application.rdagent.dashboard

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performSemanticsAction
import androidx.test.core.app.ApplicationProvider
import dev.rd.kit.ui.theme.KitTheme
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

private val PASSWORD_TAGS = listOf(
    "change-password-current-input",
    "change-password-new-input",
    "change-password-confirm-input",
)

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "w360dp-h1200dp")
class ChangePasswordFieldsTest {
    @get:Rule
    val rule = createComposeRule()

    private fun assertFields(help: String, pasteBlocked: String) {
        val context = ApplicationProvider.getApplicationContext<Context>()
        (context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager)
            .setPrimaryClip(ClipData.newPlainText("test", "Pasted123"))
        rule.setContent {
            KitTheme {
                ProfileChangePasswordScreen(state = SecurityChangeUiState(), onSubmit = { _, _, _ -> }, onBack = {})
            }
        }
        rule.onNodeWithText(help).assertExists()
        rule.onAllNodesWithTag("kit-reveal-button", useUnmergedTree = true).assertCountEquals(3)
        PASSWORD_TAGS.forEachIndexed { index, tag ->
            val input = rule.onNode(hasSetTextAction() and hasAnyAncestor(hasTestTag(tag)))
            input.performScrollTo().performSemanticsAction(SemanticsActions.RequestFocus)
            input.performSemanticsAction(SemanticsActions.PasteText)
            rule.waitForIdle()
            assertEquals(tag, "", input.fetchSemanticsNode().config[SemanticsProperties.EditableText].text)
            // Each blocked field keeps its own hint until it is edited.
            rule.onAllNodesWithText(pasteBlocked).assertCountEquals(index + 1)
        }
    }

    @Test
    fun everyPasswordFieldBlocksPasteAndCanBeRevealed() {
        assertFields(DashboardStrings.changePasswordHelp, DashboardStrings.passwordPasteBlocked)
    }

    @Test
    @Config(qualifiers = "hi-w360dp-h1200dp")
    fun helpAndPasteHintAreHindi() {
        assertFields(SecurityChangeStrings.hi.changePasswordHelp, SecurityChangeStrings.hi.passwordPasteBlocked)
    }
}
