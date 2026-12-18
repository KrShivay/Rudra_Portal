package dev.rd.kit.ui.components

import androidx.compose.runtime.staticCompositionLocalOf

data class KitUiStringSet(
    val show: String = "Show",
    val hide: String = "Hide",
    val copy: String = "Copy",
    val copied: String = "Copied",
    val details: String = "Details",
    val recent: String = "Recent",
    val clear: String = "Clear",
    val searchPlaceholder: String = "Search…",
    val noMatchingOptions: String = "No matching options",
    val back: String = "Back",
    val closeSheet: String = "Close sheet",
)

val LocalKitStrings = staticCompositionLocalOf { KitUiStringSet() }

internal object KitUiStrings {
    const val show = "Show"
    const val hide = "Hide"
    const val copy = "Copy"
    const val copied = "Copied"
    const val details = "Details"
    const val recent = "Recent"
}
