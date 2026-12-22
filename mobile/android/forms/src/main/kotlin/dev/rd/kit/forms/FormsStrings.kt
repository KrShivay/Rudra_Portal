package dev.rd.kit.forms

import dev.rd.kit.core.FieldKit
import dev.rd.kit.core.config.TextRef
import dev.rd.kit.core.i18n.KitMessageFormat
import dev.rd.kit.core.i18n.KitStrings

internal object FormsStrings {
    fun text(
        ref: TextRef,
        args: Map<String, Any> = emptyMap(),
        namespace: String = KitStrings.NAMESPACE_JOURNEYS,
    ): String {
        if (FieldKit.isInitialized) {
            return FieldKit.strings.resolve(ref = ref, args = args, namespace = namespace)
        }
        return KitMessageFormat.format(ref.en, args, "en")
    }

    fun chrome(
        key: String,
        defaultEn: String,
        args: Map<String, Any> = emptyMap(),
    ): String {
        if (FieldKit.isInitialized) {
            return FieldKit.strings.resolve(
                key = key,
                defaultEn = defaultEn,
                args = args,
                namespace = KitStrings.NAMESPACE_CHROME,
            )
        }
        return KitMessageFormat.format(defaultEn, args, "en")
    }

    fun validationMessage(
        key: String,
        defaultEn: String = key,
        args: Map<String, Any> = emptyMap(),
    ): String {
        if (FieldKit.isInitialized) {
            val fromJourneys = FieldKit.strings.resolve(
                key = key,
                defaultEn = "",
                args = args,
                namespace = KitStrings.NAMESPACE_JOURNEYS,
            )
            if (fromJourneys.isNotBlank()) return fromJourneys
            return FieldKit.strings.resolve(
                key = key,
                defaultEn = defaultEn,
                args = args,
                namespace = KitStrings.NAMESPACE_CHROME,
            )
        }
        return KitMessageFormat.format(defaultEn, args, "en")
    }
}
