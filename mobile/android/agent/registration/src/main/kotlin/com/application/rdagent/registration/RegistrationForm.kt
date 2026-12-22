package com.application.rdagent.registration

import java.time.LocalDate
import java.time.ZoneId
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.contentOrNull

/** Field values by key: a String, a Boolean (toggles) or a List<String> (multiselect). */
internal typealias FormValues = Map<String, Any>

/**
 * Client side of the onboarding field schema for registration forms. Validation mirrors the
 * server's rule evaluator (`sdk-config-eval`) for the rule types it can check offline; the BFF
 * stays the authority and its field errors are mapped back with [resolveServerErrors].
 */
internal object RegistrationForm {
    private val mobileIn = Regex("^[6-9]\\d{9}$")
    private val email = Regex("^[^\\s@]+@[^\\s@]+\\.[^\\s@]{2,}$")
    private val pincode = Regex("^[1-9]\\d{5}$")
    private val pan = Regex("^[A-Za-z]{5}[0-9]{4}[A-Za-z]$")
    private val aadhaar = Regex("^[2-9]\\d{11}$")
    private val ifsc = Regex("^[A-Z]{4}0[A-Z0-9]{6}$")
    private val isoDate = Regex("^\\d{4}-\\d{2}-\\d{2}$")
    private val relativeBound = Regex("^([+-])(\\d+)([dmy])$")

    fun initialValues(fields: List<RegField>): FormValues = buildMap {
        for (field in fields) {
            val v = field.default ?: continue
            when (v) {
                is JsonArray -> put(field.key, v.mapNotNull { (it as? JsonPrimitive)?.contentOrNull })
                is JsonPrimitive -> {
                    val bool = if (v.isString) null else v.booleanOrNull
                    if (bool != null) put(field.key, bool) else v.contentOrNull?.let { put(field.key, it) }
                }
                else -> Unit
            }
        }
    }

    fun text(ref: TextRef?, hi: Map<String, String>, lang: String): String? =
        ref?.let { if (lang.equals("hi", ignoreCase = true)) hi[it.key] ?: it.en else it.en }

    fun isVisible(field: RegField, values: FormValues): Boolean =
        field.visibleIf?.let { evaluate(it, values) } ?: true

    fun isEnabled(field: RegField, values: FormValues): Boolean =
        !field.disabled && (field.enabledIf?.let { evaluate(it, values) } ?: true)

    fun isRequired(field: RegField, values: FormValues): Boolean =
        field.required || (field.requiredIf?.let { evaluate(it, values) } ?: false)

    fun isSupported(field: RegField): Boolean = field.isDisplayOnly || field.type in RegField.SUPPORTED_INPUT_TYPES

    /** Errors by field key. Hidden, disabled and display-only fields are skipped, as on the server. */
    fun validate(
        fields: List<RegField>,
        values: FormValues,
        hi: Map<String, String>,
        lang: String,
        today: LocalDate = LocalDate.now(ZoneId.of("Asia/Kolkata")),
    ): Map<String, String> {
        val errors = LinkedHashMap<String, String>()
        for (field in fields) {
            if (field.isDisplayOnly || !isVisible(field, values) || !isEnabled(field, values)) continue
            val value = values[field.key]
            val required = isRequired(field, values)
            if (!isSupported(field)) {
                if (required) errors[field.key] = RegistrationStrings.fieldUnsupported(lang)
                continue
            }
            if (required && isEmptyForRequired(value)) {
                val rule = field.rules.firstOrNull { it.type == "required" }
                errors[field.key] = rule?.let { text(it.message, hi, lang) } ?: RegistrationStrings.fieldRequired(lang)
                continue
            }
            if (isEmpty(value)) continue
            val failing = field.rules.firstOrNull { it.type != "required" && !passes(it, value, values, today) }
            if (failing != null) errors[field.key] = text(failing.message, hi, lang).orEmpty()
        }
        return errors
    }

    /** The submit payload: visible, enabled, supported fields with a value. */
    fun payload(fields: List<RegField>, values: FormValues): JsonObject {
        val out = LinkedHashMap<String, JsonElement>()
        for (field in fields) {
            if (field.isDisplayOnly || !isSupported(field) || field.disabled) continue
            if (!isVisible(field, values) || !isEnabled(field, values)) continue
            val value = values[field.key]
            when (field.type) {
                "checkbox", "consent", "toggle" -> out[field.key] = JsonPrimitive(value == true)
                "multiselect" -> (value as? List<*>)?.filterIsInstance<String>()?.takeIf { it.isNotEmpty() }
                    ?.let { out[field.key] = JsonArray(it.map(::JsonPrimitive)) }
                "number", "amount" -> {
                    val number = (value as? String)?.trim()?.toDoubleOrNull()?.takeIf { it.isFinite() } ?: continue
                    out[field.key] = if (number == Math.floor(number) && Math.abs(number) < 1e15) {
                        JsonPrimitive(number.toLong())
                    } else {
                        JsonPrimitive(number)
                    }
                }
                else -> (value as? String)?.trim()?.takeIf { it.isNotEmpty() }?.let { out[field.key] = JsonPrimitive(it) }
            }
        }
        return JsonObject(out)
    }

    /** Server field errors (path to codes) as text per field key, plus a general line for `payload`. */
    fun resolveServerErrors(
        fieldErrors: Map<String, List<String>>,
        fields: List<RegField>,
        hi: Map<String, String>,
        lang: String,
    ): Pair<Map<String, String>, String?> {
        val byKey = fields.associateBy { it.key }
        val errors = LinkedHashMap<String, String>()
        var general: String? = null
        for ((path, codes) in fieldErrors) {
            val code = codes.firstOrNull { it.isNotBlank() } ?: continue
            val message = serverMessage(code, byKey[path], hi, lang)
            if (path == "payload" || path !in byKey) {
                general = general ?: message
            } else {
                errors[path] = message
            }
        }
        return errors to general
    }

    private fun serverMessage(code: String, field: RegField?, hi: Map<String, String>, lang: String): String {
        field?.rules?.firstOrNull { it.message.key == code }?.let { return text(it.message, hi, lang).orEmpty() }
        RegistrationStrings.codeText(code, lang)?.let { return it }
        val isHi = lang.equals("hi", ignoreCase = true)
        if (isHi) hi[code]?.let { return it }
        // The BFF may already send readable text; show it, but never a bare code.
        return if (code.contains(' ')) code else RegistrationStrings.fieldInvalid(lang)
    }

    // --- conditions ---

    fun evaluate(condition: RegCondition, values: FormValues): Boolean = when (condition) {
        is RegCondition.All -> condition.items.all { evaluate(it, values) }
        is RegCondition.Any -> condition.items.any { evaluate(it, values) }
        is RegCondition.Leaf -> {
            val actual = values[condition.field]
            val first = condition.values.firstOrNull()
            when (condition.op) {
                "empty" -> isEmpty(actual)
                "notEmpty" -> !isEmpty(actual)
                "eq" -> first != null && scalarEquals(actual, first)
                "ne" -> !(first != null && scalarEquals(actual, first))
                "gt" -> compareNumbers(actual, first)?.let { it > 0 } ?: false
                "lt" -> compareNumbers(actual, first)?.let { it < 0 } ?: false
                "in" -> condition.values.any { scalarEquals(actual, it) }
                "notIn" -> condition.values.none { scalarEquals(actual, it) }
                else -> false
            }
        }
    }

    private fun scalarEquals(actual: Any?, expected: String): Boolean {
        val a = scalarText(actual) ?: return false
        if (a == expected) return true
        val na = a.toDoubleOrNull()
        val nb = expected.toDoubleOrNull()
        return na != null && nb != null && na == nb
    }

    private fun compareNumbers(actual: Any?, expected: String?): Int? {
        val a = scalarText(actual)?.toDoubleOrNull() ?: return null
        val b = expected?.toDoubleOrNull() ?: return null
        return a.compareTo(b)
    }

    private fun scalarText(value: Any?): String? = when (value) {
        is String -> value
        is Boolean -> value.toString()
        else -> null
    }

    // --- rules ---

    private fun isEmpty(value: Any?): Boolean = when (value) {
        null -> true
        is String -> value.isEmpty()
        is List<*> -> value.isEmpty()
        else -> false
    }

    private fun isEmptyForRequired(value: Any?): Boolean = when (value) {
        is String -> value.isBlank()
        is Boolean -> !value
        else -> isEmpty(value)
    }

    private fun passes(rule: RegRule, value: Any?, values: FormValues, today: LocalDate): Boolean {
        val s = value as? String
        return when (rule.type) {
            "minLength" -> s == null || s.length >= (rule.min ?: 0.0)
            "maxLength" -> s == null || s.length <= (rule.max ?: Double.MAX_VALUE)
            "pattern" -> s == null || rule.pattern == null ||
                runCatching { Regex(rule.pattern).containsMatchIn(s) }.getOrDefault(true)
            "min" -> s == null || s.trim().toDoubleOrNull()?.let { it >= (rule.min ?: Double.NEGATIVE_INFINITY) } == true
            "max" -> s == null || s.trim().toDoubleOrNull()?.let { it <= (rule.max ?: Double.MAX_VALUE) } == true
            "mobileIN" -> s == null || mobileIn.matches(s)
            "email" -> s == null || email.matches(s.trim())
            "pincode" -> s == null || pincode.matches(s)
            "pan" -> s == null || pan.matches(s)
            "aadhaar" -> s == null || (aadhaar.matches(s) && verhoeff(s))
            "ifsc" -> s == null || ifsc.matches(s)
            "latinOnly" -> s == null || latinOnly(s)
            "equalsField" -> rule.field == null || scalarText(value) == scalarText(values[rule.field])
            "dateMin" -> s == null || dateWithin(s, rule, today, min = true)
            "dateMax" -> s == null || dateWithin(s, rule, today, min = false)
            else -> true // Rules the app cannot check offline are left to the server.
        }
    }

    private fun latinOnly(s: String): Boolean = s.codePoints().allMatch { cp ->
        val script = Character.UnicodeScript.of(cp)
        !Character.isISOControl(cp) && (script == Character.UnicodeScript.LATIN || script == Character.UnicodeScript.COMMON)
    }

    private fun dateWithin(value: String, rule: RegRule, today: LocalDate, min: Boolean): Boolean {
        if (!isoDate.matches(value)) return false
        val date = runCatching { LocalDate.parse(value) }.getOrNull() ?: return false
        val boundText = rule.date ?: return true
        val bound = resolveBound(boundText, today) ?: return true
        return if (min) date >= bound else date <= bound
    }

    internal fun resolveBound(bound: String, today: LocalDate): LocalDate? {
        if (isoDate.matches(bound)) return runCatching { LocalDate.parse(bound) }.getOrNull()
        val m = relativeBound.matchEntire(bound) ?: return null
        val amount = m.groupValues[2].toLong() * if (m.groupValues[1] == "-") -1 else 1
        return when (m.groupValues[3]) {
            "d" -> today.plusDays(amount)
            "m" -> today.plusMonths(amount)
            else -> today.plusYears(amount)
        }
    }

    private val verhoeffD = arrayOf(
        intArrayOf(0, 1, 2, 3, 4, 5, 6, 7, 8, 9), intArrayOf(1, 2, 3, 4, 0, 6, 7, 8, 9, 5),
        intArrayOf(2, 3, 4, 0, 1, 7, 8, 9, 5, 6), intArrayOf(3, 4, 0, 1, 2, 8, 9, 5, 6, 7),
        intArrayOf(4, 0, 1, 2, 3, 9, 5, 6, 7, 8), intArrayOf(5, 9, 8, 7, 6, 0, 4, 3, 2, 1),
        intArrayOf(6, 5, 9, 8, 7, 1, 0, 4, 3, 2), intArrayOf(7, 6, 5, 9, 8, 2, 1, 0, 4, 3),
        intArrayOf(8, 7, 6, 5, 9, 3, 2, 1, 0, 4), intArrayOf(9, 8, 7, 6, 5, 4, 3, 2, 1, 0),
    )
    private val verhoeffP = arrayOf(
        intArrayOf(0, 1, 2, 3, 4, 5, 6, 7, 8, 9), intArrayOf(1, 5, 7, 6, 2, 8, 3, 0, 9, 4),
        intArrayOf(5, 8, 0, 3, 7, 9, 6, 1, 4, 2), intArrayOf(8, 9, 1, 6, 0, 4, 3, 5, 2, 7),
        intArrayOf(9, 4, 5, 3, 1, 2, 6, 8, 7, 0), intArrayOf(4, 2, 8, 6, 5, 7, 3, 9, 0, 1),
        intArrayOf(2, 7, 9, 3, 8, 0, 6, 4, 1, 5), intArrayOf(7, 0, 4, 6, 9, 1, 3, 2, 5, 8),
    )

    internal fun verhoeff(digits: String): Boolean {
        var c = 0
        for ((i, ch) in digits.reversed().withIndex()) {
            val d = ch - '0'
            if (d !in 0..9) return false
            c = verhoeffD[c][verhoeffP[i % 8][d]]
        }
        return c == 0
    }
}
