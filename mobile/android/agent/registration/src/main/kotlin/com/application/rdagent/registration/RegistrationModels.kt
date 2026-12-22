package com.application.rdagent.registration

import java.time.Instant
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.doubleOrNull

/** Text reference of the onboarding field schema: stable key plus the English text. */
internal data class TextRef(val key: String, val en: String)

internal data class LocalizedText(val en: String, val hi: String) {
    fun pick(lang: String): String = if (lang.equals("hi", ignoreCase = true) && hi.isNotBlank()) hi else en
}

internal data class RegistrationRedirect(val target: String, val reason: String)

internal data class RegOption(val value: String, val label: TextRef)

internal data class RegRule(
    val type: String,
    val message: TextRef,
    val min: Double? = null,
    val max: Double? = null,
    val pattern: String? = null,
    val field: String? = null,
    val date: String? = null,
)

internal sealed interface RegCondition {
    data class Leaf(val field: String, val op: String, val values: List<String>) : RegCondition
    data class All(val items: List<RegCondition>) : RegCondition
    data class Any(val items: List<RegCondition>) : RegCondition
}

internal data class RegField(
    val key: String,
    val type: String,
    val label: TextRef? = null,
    val placeholder: TextRef? = null,
    val help: TextRef? = null,
    val default: JsonElement? = null,
    val required: Boolean = false,
    val disabled: Boolean = false,
    val visibleIf: RegCondition? = null,
    val enabledIf: RegCondition? = null,
    val requiredIf: RegCondition? = null,
    val rules: List<RegRule> = emptyList(),
    val options: List<RegOption> = emptyList(),
) {
    val isDisplayOnly: Boolean get() = type in DISPLAY_ONLY_TYPES

    companion object {
        val DISPLAY_ONLY_TYPES = setOf("sectionHeader", "infoBanner", "divider")
        val SUPPORTED_INPUT_TYPES = setOf(
            "text", "multiline", "number", "amount", "mobile", "email", "pan", "aadhaar", "pincode", "ifsc",
            "select", "radio", "multiselect", "checkbox", "consent", "toggle", "date",
        )
    }
}

internal enum class InfoAction(val wire: String) { Continue("continue"), Retry("retry") }

internal enum class DoneStatus(val wire: String) {
    PendingReview("pending_review"),
    Active("active"),
    Rejected("rejected"),
}

internal sealed interface RegistrationStep {
    val stepId: String
    val redirect: RegistrationRedirect?

    data class Form(
        override val stepId: String,
        val fields: List<RegField>,
        /** Hindi text by text-reference key. English comes from the reference itself. */
        val hi: Map<String, String>,
        override val redirect: RegistrationRedirect? = null,
    ) : RegistrationStep

    data class Otp(
        override val stepId: String,
        val challengeId: String,
        val resendAfterMs: Long,
        val expiresAtMs: Long,
        override val redirect: RegistrationRedirect? = null,
    ) : RegistrationStep

    data class Biometric(
        override val stepId: String,
        val modality: String,
        /** Server-supplied RD options. Not sensitive; the captured PID is. */
        val pidOptions: String,
        override val redirect: RegistrationRedirect? = null,
    ) : RegistrationStep

    data class Info(
        override val stepId: String,
        val messageCode: String,
        val message: LocalizedText?,
        val action: InfoAction?,
        override val redirect: RegistrationRedirect? = null,
    ) : RegistrationStep

    data class Done(
        override val stepId: String,
        val status: DoneStatus,
        val reasonCode: String?,
        val message: LocalizedText?,
        override val redirect: RegistrationRedirect? = null,
    ) : RegistrationStep

    /** A kind this app version does not know. The user is told to update; nothing is submitted. */
    data class Unsupported(
        override val stepId: String,
        val kind: String,
        override val redirect: RegistrationRedirect? = null,
    ) : RegistrationStep
}

/** Parses the discriminated step union (the generated response type is a plain JsonElement). */
internal object RegistrationStepParser {
    fun parse(element: JsonElement): RegistrationStep {
        val obj = element as? JsonObject ?: throw IllegalArgumentException("registration step is not an object")
        val stepId = obj.str("stepId") ?: throw IllegalArgumentException("registration step has no stepId")
        val redirect = (obj["redirect"] as? JsonObject)?.let { r ->
            val target = r.str("target")
            val reason = r.str("reason")
            if (target != null && reason != null) RegistrationRedirect(target, reason) else null
        }
        return when (val kind = obj.str("kind")) {
            "form" -> RegistrationStep.Form(
                stepId = stepId,
                fields = (obj["fields"] as? JsonArray).orEmpty().mapNotNull { (it as? JsonObject)?.let(::parseField) },
                hi = (obj["hi"] as? JsonObject)?.mapNotNull { (k, v) -> (v as? JsonPrimitive)?.contentOrNull?.let { k to it } }
                    ?.toMap().orEmpty(),
                redirect = redirect,
            )
            "otp" -> RegistrationStep.Otp(
                stepId = stepId,
                challengeId = obj.str("challengeId").orEmpty(),
                resendAfterMs = obj.instant("resendAfter"),
                expiresAtMs = obj.instant("expiresAt"),
                redirect = redirect,
            )
            "biometric" -> {
                val capture = obj["capture"] as? JsonObject
                RegistrationStep.Biometric(
                    stepId = stepId,
                    modality = capture?.str("modality") ?: "finger",
                    pidOptions = capture?.str("pidOptions").orEmpty(),
                    redirect = redirect,
                )
            }
            "info" -> RegistrationStep.Info(
                stepId = stepId,
                messageCode = obj.str("messageCode").orEmpty(),
                message = obj.localized("message"),
                action = when (obj.str("action")) {
                    "continue" -> InfoAction.Continue
                    "retry" -> InfoAction.Retry
                    else -> null
                },
                redirect = redirect,
            )
            "done" -> {
                val status = DoneStatus.entries.firstOrNull { it.wire == obj.str("status") }
                    ?: return RegistrationStep.Unsupported(stepId, "done", redirect)
                RegistrationStep.Done(stepId, status, obj.str("reasonCode"), obj.localized("message"), redirect)
            }
            else -> RegistrationStep.Unsupported(stepId, kind.orEmpty(), redirect)
        }
    }

    private fun parseField(obj: JsonObject): RegField? {
        val key = obj.str("key") ?: return null
        val type = obj.str("type") ?: return null
        return RegField(
            key = key,
            type = type,
            label = obj.textRef("label"),
            placeholder = obj.textRef("placeholder"),
            help = obj.textRef("help"),
            default = obj["default"],
            required = (obj["required"] as? JsonPrimitive)?.booleanOrNull == true,
            disabled = (obj["disabled"] as? JsonPrimitive)?.booleanOrNull == true,
            visibleIf = parseCondition(obj["visibleIf"]),
            enabledIf = parseCondition(obj["enabledIf"]),
            requiredIf = parseCondition(obj["requiredIf"]),
            rules = (obj["rules"] as? JsonArray).orEmpty().mapNotNull { (it as? JsonObject)?.let(::parseRule) },
            options = (obj["options"] as? JsonArray).orEmpty().mapNotNull { o ->
                val opt = o as? JsonObject ?: return@mapNotNull null
                val value = opt.str("value") ?: return@mapNotNull null
                RegOption(value, opt.textRef("label") ?: TextRef(value, value))
            },
        )
    }

    private fun parseRule(obj: JsonObject): RegRule? {
        val type = obj.str("type") ?: return null
        val message = obj.textRef("message") ?: return null
        return RegRule(
            type = type,
            message = message,
            min = (obj["min"] as? JsonPrimitive)?.doubleOrNull,
            max = (obj["max"] as? JsonPrimitive)?.doubleOrNull,
            pattern = obj.str("pattern"),
            field = obj.str("field"),
            date = obj.str("date"),
        )
    }

    private fun parseCondition(element: JsonElement?): RegCondition? {
        val obj = element as? JsonObject ?: return null
        (obj["all"] as? JsonArray)?.let { arr -> return RegCondition.All(arr.mapNotNull(::parseCondition)) }
        (obj["any"] as? JsonArray)?.let { arr -> return RegCondition.Any(arr.mapNotNull(::parseCondition)) }
        val field = obj.str("field") ?: return null
        val op = obj.str("op") ?: return null
        val values = when (val v = obj["value"]) {
            is JsonArray -> v.mapNotNull { (it as? JsonPrimitive)?.contentOrNull }
            is JsonPrimitive -> listOfNotNull(v.contentOrNull)
            else -> emptyList()
        }
        return RegCondition.Leaf(field, op, values)
    }

    private fun JsonObject.str(key: String): String? = (this[key] as? JsonPrimitive)?.takeIf { it.isString }?.content

    private fun JsonObject.textRef(key: String): TextRef? {
        val o = this[key] as? JsonObject ?: return null
        val k = o.str("key") ?: return null
        val en = o.str("en") ?: return null
        return TextRef(k, en)
    }

    private fun JsonObject.localized(key: String): LocalizedText? {
        val o = this[key] as? JsonObject ?: return null
        val en = o.str("en") ?: return null
        return LocalizedText(en, o.str("hi") ?: en)
    }

    private fun JsonObject.instant(key: String): Long =
        runCatching { Instant.parse(str(key).orEmpty()).toEpochMilli() }.getOrDefault(0L)
}
