package dev.rd.kit.forms

import dev.rd.kit.core.KIT_SDK_VERSION

import dev.rd.kit.core.config.FieldType
import dev.rd.kit.core.config.FormStep
import dev.rd.kit.core.config.JourneyConfig
import dev.rd.kit.core.config.UnsupportedStep

/**
 * Validates a [JourneyConfig] before rendering:
 * - Checks `minSdkVersion` against [currentSdkVersion].
 * - Rejects unknown step kinds (`UnsupportedStep`) with `UNSUPPORTED_CONFIG`.
 * - Rejects unknown field types (`FieldType.UNSUPPORTED`) with `UNSUPPORTED_CONFIG`
 *   unless the field is optional (`required != true && requiredIf == null`).
 * - Verifies `startStep` exists in `steps`.
 */
object FormConfigValidator {
    fun validate(
        journey: JourneyConfig,
        currentSdkVersion: String = KIT_SDK_VERSION,
        customFieldTypes: Set<String> = emptySet(),
    ): FormResult.Failed? {
        if (compareSemver(currentSdkVersion, journey.minSdkVersion) < 0) {
            return FormResult.Failed(
                code = "SDK_UPDATE_REQUIRED",
                message = "SDK version $currentSdkVersion is below minimum ${journey.minSdkVersion}",
            )
        }
        if (journey.steps.none { it.id == journey.startStep }) {
            return FormResult.Failed(
                code = "UNSUPPORTED_CONFIG",
                message = "Start step '${journey.startStep}' not found",
            )
        }
        for (step in journey.steps) {
            if (step is UnsupportedStep) {
                return FormResult.Failed(
                    code = "UNSUPPORTED_CONFIG",
                    message = "Unsupported step kind: ${step.kind}",
                )
            }
            if (step is FormStep) {
                for (page in step.pages) {
                    for (field in page.fields) {
                        if (field.type == FieldType.UNSUPPORTED && field.key !in customFieldTypes) {
                            val isOptional = field.required != true && field.requiredIf == null
                            if (!isOptional) {
                                return FormResult.Failed(
                                    code = "UNSUPPORTED_CONFIG",
                                    message = "Unsupported required field '${field.key}'",
                                )
                            }
                        }
                    }
                }
            }
        }
        return null
    }

    internal fun compareSemver(a: String, b: String): Int {
        val pa = a.split('.').map { it.takeWhile(Char::isDigit).toIntOrNull() ?: 0 }
        val pb = b.split('.').map { it.takeWhile(Char::isDigit).toIntOrNull() ?: 0 }
        val maxLen = maxOf(pa.size, pb.size)
        for (i in 0 until maxLen) {
            val va = pa.getOrElse(i) { 0 }
            val vb = pb.getOrElse(i) { 0 }
            if (va != vb) return va.compareTo(vb)
        }
        return 0
    }
}
