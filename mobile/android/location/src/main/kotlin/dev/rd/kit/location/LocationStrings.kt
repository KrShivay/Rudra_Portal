package dev.rd.kit.location

import dev.rd.kit.core.FieldKit
import dev.rd.kit.core.i18n.KitStrings

internal object LocationStrings {
    fun text(
        key: String,
        defaultEn: String,
        args: Map<String, Any> = emptyMap(),
    ): String {
        if (!FieldKit.isInitialized) return formatFallback(defaultEn, args)
        return FieldKit.strings.resolve(
            key = key,
            defaultEn = defaultEn,
            args = args,
            namespace = KitStrings.NAMESPACE_CHROME,
        )
    }

    private fun formatFallback(template: String, args: Map<String, Any>): String {
        var out = template
        for ((k, v) in args) {
            out = out.replace("{$k}", v?.toString().orEmpty())
        }
        return out
    }
}
