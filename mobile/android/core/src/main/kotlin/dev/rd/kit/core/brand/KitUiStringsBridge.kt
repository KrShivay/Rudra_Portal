package dev.rd.kit.core.brand

import dev.rd.kit.core.i18n.KitStrings
import dev.rd.kit.ui.components.KitUiStringSet

/** `:ui` kit labels in the current SDK locale. `scripts/check-i18n-keys.mjs` reads this mapping. */
internal fun kitUiStringSet(strings: KitStrings): KitUiStringSet {
    val en = KitUiStringSet()
    return KitUiStringSet(
        show = strings.resolve("sdk.chrome.show", en.show),
        hide = strings.resolve("sdk.chrome.hide", en.hide),
        copy = strings.resolve("sdk.chrome.copy", en.copy),
        copied = strings.resolve("sdk.chrome.copied", en.copied),
        details = strings.resolve("sdk.chrome.details", en.details),
        recent = strings.resolve("sdk.chrome.recent", en.recent),
        clear = strings.resolve("sdk.chrome.clear", en.clear),
        searchPlaceholder = strings.resolve("sdk.chrome.searchPlaceholder", en.searchPlaceholder),
        noMatchingOptions = strings.resolve("sdk.chrome.noMatchingOptions", en.noMatchingOptions),
        back = strings.resolve("sdk.chrome.back", en.back),
        closeSheet = strings.resolve("sdk.chrome.closeSheet", en.closeSheet),
    )
}
