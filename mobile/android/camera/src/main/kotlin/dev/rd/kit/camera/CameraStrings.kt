package dev.rd.kit.camera

import dev.rd.kit.core.FieldKit
import dev.rd.kit.core.i18n.KitStrings

internal object CameraStrings {
    fun text(
        key: String,
        defaultEn: String,
        args: Map<String, Any> = emptyMap(),
    ): String {
        if (!FieldKit.isInitialized) return defaultEn
        return FieldKit.strings.resolve(
            key = key,
            defaultEn = defaultEn,
            args = args,
            namespace = KitStrings.NAMESPACE_CHROME,
        )
    }
}
