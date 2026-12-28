package dev.rd.kit.ui.components

import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.ClipEntry
import androidx.compose.ui.platform.ClipboardManager
import androidx.compose.ui.platform.LocalAutofill
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import dev.rd.kit.ui.R
import dev.rd.kit.ui.theme.KitTheme

/**
 * Sensitive entry without an autofill hint. Use NumberPassword for numeric identifiers.
 *
 * [blockPaste] (passwords) hides Paste and ignores every clipboard paste into this field: toolbar,
 * Ctrl+V, Shift+Insert, the keyboard's paste action and the accessibility paste action. Typing is
 * untouched, so text an IME commits itself (e.g. a clipboard suggestion chip) still arrives.
 * [pasteBlockedHint] replaces the support text after a blocked attempt, until the next edit.
 */
@OptIn(ExperimentalComposeUiApi::class)
@Suppress("DEPRECATION")
@Composable
fun KitMaskedTextField(
    value: String,
    onValueChange: (String) -> Unit,
    label: String,
    modifier: Modifier = Modifier,
    placeholder: String? = null,
    helperText: String? = null,
    error: String? = null,
    maxLength: Int? = null,
    enabled: Boolean = true,
    keyboardOptions: KeyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
    keyboardActions: KeyboardActions = KeyboardActions.Default,
    resetKey: Any? = null,
    blockPaste: Boolean = false,
    pasteBlockedHint: String? = null,
) {
    var revealed by remember(resetKey, value.isEmpty(), enabled) { mutableStateOf(false) }
    val pasteBlocked = remember(resetKey) { mutableStateOf(false) }
    val hint = pasteBlockedHint.takeIf { pasteBlocked.value }
    val clipboard = LocalClipboardManager.current
    val noPaste = remember(clipboard, pasteBlocked) { NoPasteClipboard(clipboard) { pasteBlocked.value = true } }
    CompositionLocalProvider(
        LocalAutofill provides null,
        LocalClipboardManager provides if (blockPaste) noPaste else clipboard,
    ) {
        KitTextField(
            value = value,
            onValueChange = {
                pasteBlocked.value = false
                onValueChange(it)
            },
            label = label,
            modifier = modifier,
            placeholder = placeholder,
            helperText = hint ?: helperText,
            error = error.takeIf { hint == null },
            maxLength = maxLength,
            enabled = enabled,
            keyboardOptions = keyboardOptions.copy(
                keyboardType = if (keyboardOptions.keyboardType == KeyboardType.Number ||
                    keyboardOptions.keyboardType == KeyboardType.NumberPassword
                ) KeyboardType.NumberPassword else KeyboardType.Password,
                autoCorrectEnabled = false,
            ),
            keyboardActions = keyboardActions,
            visualTransformation = if (revealed) VisualTransformation.None else PasswordVisualTransformation(),
            trailingIcon = { KitRevealButton(revealed, enabled && value.isNotEmpty()) { revealed = !revealed } },
        )
    }
}

/** Sensitive fields opt out of the Compose autofill service and register no content type. */
@OptIn(ExperimentalComposeUiApi::class)
@Suppress("DEPRECATION")
@Composable
internal fun KitWithoutAutofill(content: @Composable () -> Unit) {
    CompositionLocalProvider(LocalAutofill provides null, content = content)
}

/**
 * Compose text fields take every paste from [LocalClipboardManager], so a clipboard that reads as
 * empty blocks paste at its source; only a paste attempt calls [getText]. Copying still works.
 */
private class NoPasteClipboard(
    delegate: ClipboardManager,
    private val onPasteBlocked: () -> Unit,
) : ClipboardManager by delegate {
    override fun getText(): AnnotatedString? {
        onPasteBlocked()
        return null
    }

    override fun hasText(): Boolean = false

    override fun getClip(): ClipEntry? = null
}

@Composable
internal fun KitRevealButton(revealed: Boolean, enabled: Boolean, onClick: () -> Unit) {
    val kitStrings = LocalKitStrings.current
    IconButton(
        enabled = enabled,
        onClick = onClick,
        modifier = Modifier.testTag("kit-reveal-button"),
    ) {
        Icon(
            painter = painterResource(if (revealed) R.drawable.rd_kit_eye_off else R.drawable.rd_kit_eye),
            contentDescription = if (revealed) kitStrings.hide else kitStrings.show,
            tint = if (enabled) KitTheme.colors.textSecondary else KitTheme.colors.disabledText,
        )
    }
}
