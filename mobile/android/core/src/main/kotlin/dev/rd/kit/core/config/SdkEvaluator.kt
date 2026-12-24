package dev.rd.kit.core.config

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.longOrNull
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZoneOffset
import java.util.Locale
import java.util.regex.Pattern
import java.util.regex.PatternSyntaxException

data class SdkEvalContext(
    val now: Instant,
    val timeZone: ZoneId = DEFAULT_TIME_ZONE,
    val values: Map<String, Any?> = emptyMap(),
) {
    companion object {
        val DEFAULT_TIME_ZONE: ZoneId = ZoneId.of("Asia/Kolkata")
    }
}

data class SuccessEvaluation(
    val ok: Boolean,
    val sessionExpired: Boolean,
    val message: String?,
    val reference: String?,
    val nextStep: String?,
)

object SdkEvaluator {
    private val MOBILE_IN_RE = Regex("^[6-9]\\d{9}$")
    private val EMAIL_RE = Regex("^[^\\s@]+@[^\\s@]+\\.[^\\s@]{2,}$")
    private val PINCODE_RE = Regex("^[1-9]\\d{5}$")
    private val PAN_RE = Regex("^[A-Za-z]{5}[0-9]{4}[A-Za-z]$")
    private val AADHAAR_RE = Regex("^[2-9]\\d{11}$")
    private val IFSC_RE = Regex("^[A-Z]{4}0[A-Z0-9]{6}$")
    private val ISO_DATE_RE = Regex("^\\d{4}-\\d{2}-\\d{2}$")
    private val RELATIVE_DATE_RE = Regex("^([+-])(\\d+)([dmy])$")
    private val HHMM_RE = Regex("^([01]\\d|2[0-3]):([0-5]\\d)$")
    private val PATH_SEGMENT_RE = Regex("^([a-zA-Z_][a-zA-Z0-9_]*)((?:\\[\\d+\\])*)$")
    private val PATH_INDEX_RE = Regex("\\[(\\d+)\\]")
    private val INLINE_FLAGS_RE = Regex("^[imsux-]+[:)]", RegexOption.IGNORE_CASE)
    private val HTML_BODY_RE = Regex("<html|<body|<!doctype", RegexOption.IGNORE_CASE)

    private val VERHOEFF_D = arrayOf(
        intArrayOf(0, 1, 2, 3, 4, 5, 6, 7, 8, 9),
        intArrayOf(1, 2, 3, 4, 0, 6, 7, 8, 9, 5),
        intArrayOf(2, 3, 4, 0, 1, 7, 8, 9, 5, 6),
        intArrayOf(3, 4, 0, 1, 2, 8, 9, 5, 6, 7),
        intArrayOf(4, 0, 1, 2, 3, 9, 5, 6, 7, 8),
        intArrayOf(5, 9, 8, 7, 6, 0, 4, 3, 2, 1),
        intArrayOf(6, 5, 9, 8, 7, 1, 0, 4, 3, 2),
        intArrayOf(7, 6, 5, 9, 8, 2, 1, 0, 4, 3),
        intArrayOf(8, 7, 6, 5, 9, 3, 2, 1, 0, 4),
        intArrayOf(9, 8, 7, 6, 5, 4, 3, 2, 1, 0),
    )

    private val VERHOEFF_P = arrayOf(
        intArrayOf(0, 1, 2, 3, 4, 5, 6, 7, 8, 9),
        intArrayOf(1, 5, 7, 6, 2, 8, 3, 0, 9, 4),
        intArrayOf(5, 8, 0, 3, 7, 9, 6, 1, 4, 2),
        intArrayOf(8, 9, 1, 6, 0, 4, 3, 5, 2, 7),
        intArrayOf(9, 4, 5, 3, 1, 2, 6, 8, 7, 0),
        intArrayOf(4, 2, 8, 6, 5, 7, 3, 9, 0, 1),
        intArrayOf(2, 7, 9, 3, 8, 0, 6, 4, 1, 5),
        intArrayOf(7, 0, 4, 6, 9, 1, 3, 2, 5, 8),
    )

    fun verhoeffCheck(digits: String): Boolean {
        var c = 0
        for (i in digits.indices) {
            val ch = digits[digits.length - 1 - i]
            if (ch !in '0'..'9') return false
            val digit = ch - '0'
            val pVal = VERHOEFF_P[i % 8][digit]
            c = VERHOEFF_D[c][pVal]
        }
        return c == 0
    }

    internal fun unwrap(value: Any?): Any? = when (value) {
        null, JsonNull -> null
        is JsonPrimitive -> {
            if (value.isString) {
                value.content
            } else {
                value.booleanOrNull
                    ?: value.longOrNull
                    ?: value.doubleOrNull
                    ?: value.content
            }
        }
        is JsonArray -> value.map { unwrap(it) }
        is JsonObject -> value.mapValues { unwrap(it.value) }
        else -> value
    }

    private fun isEmptyValue(value: Any?): Boolean = when (value) {
        null -> true
        is String -> value.isEmpty()
        is Collection<*> -> value.isEmpty()
        else -> false
    }

    private fun isEmptyForRequired(value: Any?): Boolean {
        if (isEmptyValue(value)) return true
        if (value is String && value.trim().isEmpty()) return true
        if (value == false) return true
        return false
    }

    private fun toFiniteNumber(value: Any?): Double? = when (value) {
        is Number -> {
            val d = value.toDouble()
            if (d.isFinite()) d else null
        }
        is String -> {
            val trimmed = value.trim()
            if (trimmed.isEmpty()) {
                null
            } else {
                val d = trimmed.toDoubleOrNull()
                if (d != null && d.isFinite()) d else null
            }
        }
        else -> null
    }

    private fun scalarEquals(a: Any?, b: Any?): Boolean {
        if (a == b) return true
        if (a is Boolean || b is Boolean) return false
        val na = toFiniteNumber(a)
        val nb = toFiniteNumber(b)
        if (na != null && nb != null) return na == nb
        return false
    }

    private fun isLatinOnly(value: String): Boolean {
        var i = 0
        while (i < value.length) {
            val cp = value.codePointAt(i)
            if (Character.getType(cp) == Character.CONTROL.toInt()) return false
            val script = Character.UnicodeScript.of(cp)
            if (script != Character.UnicodeScript.LATIN &&
                script != Character.UnicodeScript.COMMON &&
                script != Character.UnicodeScript.INHERITED
            ) {
                return false
            }
            i += Character.charCount(cp)
        }
        return true
    }

    // --- Portable Regex Subset ---

    private data class QuantifierInfo(val length: Int, val repeatsMoreThanOnce: Boolean)

    private fun readQuantifier(pattern: String, index: Int): QuantifierInfo? {
        if (index >= pattern.length) return null
        val ch = pattern[index]
        if (ch == '*' || ch == '+') {
            val lazy = if (index + 1 < pattern.length && pattern[index + 1] == '?') 1 else 0
            return QuantifierInfo(1 + lazy, repeatsMoreThanOnce = true)
        }
        if (ch == '?') {
            val lazy = if (index + 1 < pattern.length && pattern[index + 1] == '?') 1 else 0
            return QuantifierInfo(1 + lazy, repeatsMoreThanOnce = false)
        }
        if (ch == '{') {
            val m = Regex("^\\{(\\d+)(?:,(\\d*))?\\}").find(pattern.substring(index)) ?: return null
            val min = m.groupValues[1].toIntOrNull() ?: return null
            val maxStr = m.groupValues[2]
            val maxIsGtOne = when {
                !m.value.contains(',') -> min > 1
                maxStr.isEmpty() -> true
                else -> (maxStr.toIntOrNull() ?: Int.MAX_VALUE) > 1
            }
            val after = index + m.value.length
            val lazy = if (after < pattern.length && pattern[after] == '?') 1 else 0
            return QuantifierInfo(m.value.length + lazy, repeatsMoreThanOnce = maxIsGtOne)
        }
        return null
    }

    fun hasNestedQuantifiers(pattern: String): Boolean {
        val stack = mutableListOf<Boolean>() // hasQuantifierInside per group
        var inCharClass = false
        var lastWasQuantifier = false
        var i = 0
        while (i < pattern.length) {
            val ch = pattern[i]
            if (ch == '\\') {
                i += 2
                lastWasQuantifier = false
                continue
            }
            if (inCharClass) {
                if (ch == ']') inCharClass = false
                i += 1
                continue
            }
            if (ch == '[') {
                inCharClass = true
                lastWasQuantifier = false
                i += 1
                continue
            }
            if (ch == '(') {
                stack.add(false)
                lastWasQuantifier = false
                i += 1
                continue
            }
            if (ch == ')') {
                val hasInside = if (stack.isNotEmpty()) stack.removeAt(stack.lastIndex) else false
                val q = readQuantifier(pattern, i + 1)
                if (q != null) {
                    if (hasInside && q.repeatsMoreThanOnce) return true
                    for (j in stack.indices) stack[j] = true
                    i += q.length + 1
                    lastWasQuantifier = true
                } else {
                    if (hasInside) {
                        for (j in stack.indices) stack[j] = true
                    }
                    lastWasQuantifier = false
                    i += 1
                }
                continue
            }
            val q = readQuantifier(pattern, i)
            if (q != null) {
                if (lastWasQuantifier) return true
                for (j in stack.indices) stack[j] = true
                i += q.length
                lastWasQuantifier = true
                continue
            }
            lastWasQuantifier = false
            i += 1
        }
        return false
    }

    fun portableRegexProblem(pattern: String): String? {
        try {
            Pattern.compile(pattern)
        } catch (_: PatternSyntaxException) {
            return "Pattern must be a valid regular expression"
        }
        if (hasNestedQuantifiers(pattern)) {
            return "Pattern must not contain nested or stacked quantifiers"
        }
        var inCharClass = false
        var i = 0
        while (i < pattern.length) {
            val ch = pattern[i]
            if (ch == '\\') {
                val next = pattern.getOrNull(i + 1)
                if (next == 'p' || next == 'P') {
                    return "Unicode property escapes (\\p/\\P) are not portable"
                }
                if (next == 'u' && pattern.getOrNull(i + 2) == '{') {
                    return "Extended \\u{...} escapes are not portable"
                }
                if (next == 'k' && pattern.getOrNull(i + 2) == '<') {
                    return "Named backreferences (\\k<...>) are not portable"
                }
                if (!inCharClass && next != null && next in '1'..'9') {
                    return "Numeric backreferences are not portable"
                }
                i += 2
                continue
            }
            if (inCharClass) {
                if (ch == ']') inCharClass = false
                else if (ch == '[') {
                    return "Unescaped '[' inside a character class is not portable; write \\["
                }
                i += 1
                continue
            }
            if (ch == '[') {
                inCharClass = true
                i += 1
                continue
            }
            if (ch == '(' && pattern.getOrNull(i + 1) == '?') {
                val rest = pattern.substring(i + 2)
                if (rest.startsWith("<=") || rest.startsWith("<!")) {
                    return "Lookbehind assertions are not portable"
                }
                if (rest.startsWith("<")) {
                    return "Named capturing groups are not portable"
                }
                if (INLINE_FLAGS_RE.containsMatchIn(rest)) {
                    return "Inline regex flags are not portable"
                }
            }
            i += 1
        }
        return null
    }

    fun compilePortableRegex(pattern: String): Pattern {
        val problem = portableRegexProblem(pattern)
        require(problem == null) { problem ?: "Invalid pattern" }
        return Pattern.compile(pattern)
    }

    // --- Conditions ---

    fun evaluateCondition(cond: Condition, values: Map<String, Any?>): Boolean = when (cond) {
        is Condition.All -> cond.all.all { evaluateCondition(it, values) }
        is Condition.Any -> cond.any.any { evaluateCondition(it, values) }
        is Condition.Leaf -> {
            val fieldVal = unwrap(values[cond.field])
            val target = unwrap(cond.value)
            when (cond.op) {
                ConditionOp.EMPTY -> isEmptyValue(fieldVal)
                ConditionOp.NOT_EMPTY -> !isEmptyValue(fieldVal)
                ConditionOp.EQ -> when {
                    fieldVal == null -> false
                    fieldVal is List<*> -> fieldVal.any { scalarEquals(it, target) }
                    else -> scalarEquals(fieldVal, target)
                }
                ConditionOp.NE -> when {
                    fieldVal == null -> true
                    fieldVal is List<*> -> fieldVal.none { scalarEquals(it, target) }
                    else -> !scalarEquals(fieldVal, target)
                }
                ConditionOp.IN -> {
                    val targetList = target as? List<*> ?: emptyList<Any?>()
                    when {
                        fieldVal == null -> false
                        fieldVal is List<*> -> fieldVal.any { item -> targetList.any { scalarEquals(item, it) } }
                        else -> targetList.any { scalarEquals(fieldVal, it) }
                    }
                }
                ConditionOp.NOT_IN -> {
                    val targetList = target as? List<*> ?: emptyList<Any?>()
                    when {
                        fieldVal == null -> true
                        fieldVal is List<*> -> fieldVal.none { item -> targetList.any { scalarEquals(item, it) } }
                        else -> targetList.none { scalarEquals(fieldVal, it) }
                    }
                }
                ConditionOp.HAS_FLAG -> {
                    val flags = unwrap(values["${cond.field}$OPTION_FLAGS_SUFFIX"]) as? List<*>
                    flags != null && flags.any { scalarEquals(it, target) }
                }
                ConditionOp.GT, ConditionOp.LT -> {
                    val na = toFiniteNumber(fieldVal)
                    val nb = toFiniteNumber(target)
                    if (na != null && nb != null) {
                        if (cond.op == ConditionOp.GT) na > nb else na < nb
                    } else if (
                        fieldVal is String &&
                        target is String &&
                        ISO_DATE_RE.matches(fieldVal) &&
                        ISO_DATE_RE.matches(target)
                    ) {
                        if (cond.op == ConditionOp.GT) fieldVal > target else fieldVal < target
                    } else {
                        false
                    }
                }
            }
        }
    }

    // --- Dates ---

    fun resolveDateBound(bound: String, ctx: SdkEvalContext): String {
        if (ISO_DATE_RE.matches(bound)) return bound
        val localDate = ctx.now.atZone(ctx.timeZone).toLocalDate()
        if (bound == "today") return localDate.toString()

        val match = RELATIVE_DATE_RE.matchEntire(bound)
            ?: throw IllegalArgumentException("Invalid date bound: $bound")
        val sign = if (match.groupValues[1] == "-") -1L else 1L
        val amount = match.groupValues[2].toLong() * sign
        return when (match.groupValues[3]) {
            "d" -> localDate.plusDays(amount).toString()
            "m" -> localDate.plusMonths(amount).toString()
            "y" -> localDate.plusYears(amount).toString()
            else -> throw IllegalArgumentException("Invalid date bound unit: $bound")
        }
    }

    private fun isValidCalendarDate(value: Any?): Boolean {
        if (value !is String || !ISO_DATE_RE.matches(value)) return false
        return try {
            LocalDate.parse(value)
            true
        } catch (_: Exception) {
            false
        }
    }

    // --- Validation ---

    private fun passesRule(rule: ValidationRule, rawValue: Any?, ctx: SdkEvalContext): Boolean {
        val value = unwrap(rawValue)
        return when (rule) {
            is ValidationRule.Required -> !isEmptyForRequired(value)
            is ValidationRule.MinLength -> value is String && value.length >= rule.min
            is ValidationRule.MaxLength -> value is String && value.length <= rule.max
            is ValidationRule.Pattern -> {
                value is String && compilePortableRegex(rule.pattern).matcher(value).find()
            }
            is ValidationRule.Min -> {
                val n = toFiniteNumber(value)
                n != null && n >= rule.min
            }
            is ValidationRule.Max -> {
                val n = toFiniteNumber(value)
                n != null && n <= rule.max
            }
            is ValidationRule.DateMin -> {
                isValidCalendarDate(value) && (value as String) >= resolveDateBound(rule.date, ctx)
            }
            is ValidationRule.DateMax -> {
                isValidCalendarDate(value) && (value as String) <= resolveDateBound(rule.date, ctx)
            }
            is ValidationRule.TimeNotPastIfToday -> {
                if (value !is String || !HHMM_RE.matches(value)) return false
                val dateVal = unwrap(ctx.values[rule.dateField])
                val zoned = ctx.now.atZone(ctx.timeZone)
                if (dateVal == zoned.toLocalDate().toString()) {
                    val nowHhmm = String.format(Locale.ROOT, "%02d:%02d", zoned.hour, zoned.minute)
                    value >= nowHhmm
                } else {
                    true
                }
            }
            is ValidationRule.TimeNotFutureIfToday -> {
                if (value !is String || !HHMM_RE.matches(value)) return false
                val dateVal = unwrap(ctx.values[rule.dateField])
                val zoned = ctx.now.atZone(ctx.timeZone)
                if (dateVal == zoned.toLocalDate().toString()) {
                    val nowHhmm = String.format(Locale.ROOT, "%02d:%02d", zoned.hour, zoned.minute)
                    value <= nowHhmm
                } else {
                    true
                }
            }
            is ValidationRule.MobileIn -> value is String && MOBILE_IN_RE.matches(value)
            is ValidationRule.Email -> value is String && EMAIL_RE.matches(value.trim())
            is ValidationRule.Pincode -> value is String && PINCODE_RE.matches(value)
            is ValidationRule.Pan -> value is String && PAN_RE.matches(value)
            is ValidationRule.Aadhaar -> {
                value is String && AADHAAR_RE.matches(value) && verhoeffCheck(value)
            }
            is ValidationRule.Ifsc -> value is String && IFSC_RE.matches(value)
            is ValidationRule.LatinOnly -> value is String && isLatinOnly(value)
            is ValidationRule.EqualsField -> scalarEquals(value, unwrap(ctx.values[rule.field]))
            is ValidationRule.FileCount -> {
                val arr = value as? List<*> ?: emptyList<Any?>()
                if (rule.min != null && arr.size < rule.min) return false
                if (rule.max != null && arr.size > rule.max) return false
                true
            }
            is ValidationRule.FileSize -> {
                val items = value as? List<*> ?: listOf(value)
                items.all { item ->
                    val map = item as? Map<*, *> ?: return@all false
                    val size = toFiniteNumber(map["sizeBytes"] ?: map["size"])
                    size != null && size >= 0 && size <= rule.maxBytes
                }
            }
            is ValidationRule.FileMime -> {
                val items = value as? List<*> ?: listOf(value)
                items.all { item ->
                    val map = item as? Map<*, *> ?: return@all false
                    val mime = map["mimeType"] ?: map["type"]
                    mime is String && mime in rule.mimeTypes
                }
            }
            is ValidationRule.FaceRequired -> {
                val items = value as? List<*> ?: listOf(value)
                val minFaces = rule.minFaces ?: 1
                val maxFaces = rule.maxFaces ?: 1
                items.isNotEmpty() && items.all { item ->
                    val map = item as? Map<*, *> ?: return@all false
                    val fc = toFiniteNumber(map["faceCount"])
                    fc != null && fc >= minFaces && fc <= maxFaces
                }
            }
            is ValidationRule.LivenessRequired -> {
                val items = value as? List<*> ?: listOf(value)
                items.isNotEmpty() && items.all { item ->
                    val map = item as? Map<*, *> ?: return@all false
                    map["livenessPassed"] == true
                }
            }
            is ValidationRule.Unsupported -> true
        }
    }

    private fun validateAddressBlockParts(
        field: FormField,
        rawValue: Any?,
        ctx: SdkEvalContext,
    ): Map<String, List<String>> {
        val out = linkedMapOf<String, List<String>>()
        val parts = field.addressConfig?.parts ?: return out
        val addrObj = (unwrap(rawValue) as? Map<*, *>)?.entries
            ?.associate { it.key.toString() to it.value }
            ?: emptyMap()

        val partList = listOf(
            "line" to parts.line,
            "pincode" to parts.pincode,
            "city" to parts.city,
            "subDistrict" to parts.subDistrict,
            "district" to parts.district,
            "state" to parts.state,
        )
        for ((partName, partSpec) in partList) {
            if (partSpec == null) continue
            val synthetic = FormField(
                key = "${field.key}.$partName",
                type = FieldType.TEXT,
                label = partSpec.label,
                required = partSpec.required,
                requiredIf = partSpec.requiredIf,
                rules = partSpec.rules,
            )
            val errs = validateField(synthetic, addrObj[partName], ctx)
            if (errs.isNotEmpty()) {
                out["${field.key}.$partName"] = errs
            }
        }
        return out
    }

    fun validateField(field: FormField, rawValue: Any?, ctx: SdkEvalContext): List<String> {
        val allValues = ctx.values
        if (field.visibleIf != null && !evaluateCondition(field.visibleIf, allValues)) {
            return emptyList()
        }
        if (field.enabledIf != null && !evaluateCondition(field.enabledIf, allValues)) {
            return emptyList()
        }
        if (field.type == FieldType.ADDRESS_BLOCK && field.addressConfig?.parts != null) {
            return validateAddressBlockParts(field, rawValue, ctx).values.flatten()
        }

        val value = unwrap(rawValue)
        val isRequired = field.required == true ||
            (field.requiredIf != null && evaluateCondition(field.requiredIf, allValues))
        val rules = field.rules.orEmpty()
        val requiredRule = rules.firstOrNull { it is ValidationRule.Required }

        if (isRequired && isEmptyForRequired(value)) {
            return listOf(requiredRule?.message?.key ?: "sdk.validation.required")
        }

        if (isEmptyValue(value) || (value is String && value.trim().isEmpty())) {
            return emptyList()
        }

        val errors = mutableListOf<String>()
        for (rule in rules) {
            if (rule is ValidationRule.Required) continue
            if (!passesRule(rule, value, ctx)) {
                errors.add(rule.message.key)
            }
        }
        return errors
    }

    fun validateStep(
        step: JourneyStep,
        values: Map<String, Any?>,
        ctx: SdkEvalContext,
    ): Map<String, List<String>> {
        val out = linkedMapOf<String, List<String>>()
        val fullCtx = ctx.copy(values = values)

        when (step) {
            is FormStep -> {
                for (page in step.pages) {
                    for (field in page.fields) {
                        if (field.type == FieldType.SECTION_HEADER ||
                            field.type == FieldType.INFO_BANNER ||
                            field.type == FieldType.DIVIDER
                        ) {
                            continue
                        }
                        if (field.type == FieldType.ADDRESS_BLOCK && field.addressConfig?.parts != null) {
                            if (field.visibleIf != null && !evaluateCondition(field.visibleIf, values)) continue
                            if (field.enabledIf != null && !evaluateCondition(field.enabledIf, values)) continue
                            out.putAll(validateAddressBlockParts(field, values[field.key], fullCtx))
                            continue
                        }
                        val errs = validateField(field, values[field.key], fullCtx)
                        if (errs.isNotEmpty()) out[field.key] = errs
                    }
                }
            }
            is CaptureStep -> {
                val key = step.outputKey ?: step.id
                val isReq = step.required ||
                    (step.requiredIf != null && evaluateCondition(step.requiredIf, values))
                if (isReq && isEmptyForRequired(unwrap(values[key]))) {
                    out[key] = listOf("sdk.validation.required")
                }
            }
            is ScheduleStep -> {
                val dateKey = step.dateKey ?: "schedule"
                val startKey = step.startTimeKey ?: "startTime"
                val dateVal = unwrap(values[dateKey])
                val startVal = unwrap(values[startKey])

                val dateErrs = mutableListOf<String>()
                if (isEmptyForRequired(dateVal)) {
                    dateErrs.add("sdk.validation.required")
                } else {
                    if (!isValidCalendarDate(dateVal) ||
                        (dateVal as String) < resolveDateBound(step.minDate, ctx)
                    ) {
                        dateErrs.add("sdk.schedule.dateMin")
                    }
                    if (step.maxDate != null &&
                        (!isValidCalendarDate(dateVal) ||
                            (dateVal as String) > resolveDateBound(step.maxDate, ctx))
                    ) {
                        dateErrs.add("sdk.schedule.dateMax")
                    }
                }
                if (dateErrs.isNotEmpty()) out[dateKey] = dateErrs

                val timeErrs = mutableListOf<String>()
                if (isEmptyForRequired(startVal)) {
                    timeErrs.add("sdk.validation.required")
                } else if (step.notPastIfToday) {
                    val ok = passesRule(
                        ValidationRule.TimeNotPastIfToday(
                            dateField = dateKey,
                            message = TextRef("sdk.schedule.timePast", "Time cannot be in the past"),
                        ),
                        startVal,
                        fullCtx,
                    )
                    if (!ok) timeErrs.add("sdk.schedule.timePast")
                }
                if (timeErrs.isNotEmpty()) out[startKey] = timeErrs

                val remarksReq = step.remarksRequired ||
                    (step.remarksRequiredIf != null && evaluateCondition(step.remarksRequiredIf, values))
                val remarksField = FormField(
                    key = "remarks",
                    type = FieldType.MULTILINE,
                    required = remarksReq,
                    rules = step.remarksRules,
                )
                val remarksErrs = validateField(remarksField, values["remarks"], fullCtx)
                if (remarksErrs.isNotEmpty()) out["remarks"] = remarksErrs

                if (step.detailsRequired == true && isEmptyForRequired(unwrap(values["details"]))) {
                    out["details"] = listOf("sdk.validation.required")
                }
            }
            is ChoiceStep, is ReviewStep, is SubmitStep, is ResultStep, is HostActionStep, is UnsupportedStep -> Unit
        }
        return out
    }

    // --- Navigation ---

    fun resolveNext(step: JourneyStep, values: Map<String, Any?>): String? {
        val next = when (step) {
            is CaptureStep -> step.next
            is FormStep -> step.next
            is ScheduleStep -> step.next
            is ReviewStep -> step.next
            is SubmitStep -> step.next
            is ChoiceStep, is ResultStep, is HostActionStep, is UnsupportedStep -> return null
        }
        return when (next) {
            is NextTarget.Direct -> next.stepId
            is NextTarget.Conditional -> {
                for (branch in next.branches) {
                    if (branch.whenCondition == null || evaluateCondition(branch.whenCondition, values)) {
                        return branch.goto
                    }
                }
                null
            }
        }
    }

    // --- Transforms & Payload ---

    fun applyTransforms(
        rawValue: Any?,
        transforms: List<FieldTransform>,
        ctx: SdkEvalContext? = null,
    ): Any? {
        var current = unwrap(rawValue)
        val tz = ctx?.timeZone ?: SdkEvalContext.DEFAULT_TIME_ZONE
        for (t in transforms) {
            when (t) {
                FieldTransform.WrapArray -> {
                    current = when (current) {
                        null -> emptyList<Any?>()
                        is List<*> -> current
                        else -> listOf(current)
                    }
                }
                is FieldTransform.Join -> {
                    current = if (current is List<*>) {
                        current.joinToString(t.sep) { it?.toString() ?: "" }
                    } else {
                        current?.toString() ?: ""
                    }
                }
                is FieldTransform.Split -> {
                    current = when (current) {
                        is String -> if (current.isEmpty()) emptyList<String>() else current.split(t.sep)
                        is List<*> -> current
                        else -> emptyList<Any?>()
                    }
                }
                FieldTransform.ToNumber -> {
                    val n = toFiniteNumber(current)
                    if (n != null) {
                        current = if (n % 1.0 == 0.0 && n >= Long.MIN_VALUE && n <= Long.MAX_VALUE) {
                            n.toLong()
                        } else {
                            n
                        }
                    }
                }
                FieldTransform.ToString -> {
                    current = current?.toString() ?: ""
                }
                FieldTransform.Trim -> {
                    if (current is String) current = current.trim()
                }
                FieldTransform.Upper -> {
                    if (current is String) current = current.uppercase(Locale.ROOT)
                }
                FieldTransform.Lower -> {
                    if (current is String) current = current.lowercase(Locale.ROOT)
                }
                is FieldTransform.DateFormat -> {
                    if (current is String && current.isNotEmpty()) {
                        val zoned = if (ISO_DATE_RE.matches(current)) {
                            LocalDate.parse(current).atStartOfDay(ZoneOffset.UTC)
                        } else {
                            Instant.parse(current).atZone(tz)
                        }
                        current = t.pattern
                            .replace("yyyy", String.format(Locale.ROOT, "%04d", zoned.year))
                            .replace("MM", String.format(Locale.ROOT, "%02d", zoned.monthValue))
                            .replace("dd", String.format(Locale.ROOT, "%02d", zoned.dayOfMonth))
                            .replace("HH", String.format(Locale.ROOT, "%02d", zoned.hour))
                            .replace("mm", String.format(Locale.ROOT, "%02d", zoned.minute))
                            .replace("ss", String.format(Locale.ROOT, "%02d", zoned.second))
                    }
                }
                is FieldTransform.Constant -> {
                    current = unwrap(t.value)
                }
            }
        }
        return current
    }

    fun buildPayload(
        journey: JourneyConfig,
        targetId: String,
        values: Map<String, Any?>,
        ctx: SdkEvalContext? = null,
    ): Map<String, Any?> {
        val target = journey.submitTargets[targetId]
            ?: throw IllegalArgumentException("Unknown submit target: $targetId")
        val payload = linkedMapOf<String, Any?>()

        for (step in journey.steps) {
            if (step !is FormStep) continue
            for (page in step.pages) {
                for (field in page.fields) {
                    if (field.type == FieldType.SECTION_HEADER ||
                        field.type == FieldType.INFO_BANNER ||
                        field.type == FieldType.DIVIDER
                    ) {
                        continue
                    }
                    if (field.visibleIf != null && !evaluateCondition(field.visibleIf, values)) {
                        continue
                    }
                    if (field.type == FieldType.ADDRESS_BLOCK && field.addressConfig?.parts != null) {
                        val addrMap = unwrap(values[field.key]) as? Map<*, *>
                        if (addrMap != null) {
                            val parts = field.addressConfig.parts
                            val partList = listOf(
                                "line" to parts.line,
                                "pincode" to parts.pincode,
                                "city" to parts.city,
                                "subDistrict" to parts.subDistrict,
                                "district" to parts.district,
                                "state" to parts.state,
                            )
                            for ((partName, partSpec) in partList) {
                                if (partSpec == null) continue
                                if (addrMap.containsKey(partName) && addrMap[partName] != null) {
                                    payload[partSpec.payloadKey] = addrMap[partName]
                                }
                            }
                            val spk = field.addressConfig.sourcePayloadKey
                            if (spk != null && addrMap.containsKey("source") && addrMap["source"] != null) {
                                payload[spk] = addrMap["source"]
                            }
                        }
                        continue
                    }
                    if (!values.containsKey(field.key) || values[field.key] == null) {
                        continue
                    }
                    val pk = field.payloadKey ?: field.key
                    payload[pk] = unwrap(values[field.key])
                }
            }
        }

        for ((k, v) in target.staticFields.orEmpty()) {
            payload[k] = unwrap(v)
        }

        for ((k, transforms) in target.transforms.orEmpty()) {
            if (payload[k] != null || transforms.any { it is FieldTransform.Constant }) {
                payload[k] = applyTransforms(payload[k], transforms, ctx)
            }
        }

        return payload
    }

    // --- Paths & Response Evaluation ---

    fun readPath(obj: Any?, path: String): Any? {
        val root = unwrap(obj)
        if (root == null || path.isEmpty()) return null
        var current: Any? = root
        val segments = path.split('.')
        for (segment in segments) {
            val match = PATH_SEGMENT_RE.matchEntire(segment) ?: return null
            val prop = match.groupValues[1]
            val indexes = match.groupValues[2]
            val map = current as? Map<*, *> ?: return null
            if (!map.containsKey(prop)) return null
            current = map[prop]
            if (indexes.isNotEmpty()) {
                for (idxMatch in PATH_INDEX_RE.findAll(indexes)) {
                    val list = current as? List<*> ?: return null
                    val idx = idxMatch.groupValues[1].toIntOrNull() ?: return null
                    if (idx < 0 || idx >= list.size) return null
                    current = list[idx]
                }
            }
            if (current == null) return null
        }
        return current
    }

    fun evaluateSuccess(target: SubmitTarget, httpStatus: Int, body: Any?): SuccessEvaluation {
        val unwrappedBody = unwrap(body)
        val expired = target.sessionExpired
        if (expired != null && httpStatus in expired.httpStatus) {
            val looksHtml = unwrappedBody is String && HTML_BODY_RE.containsMatchIn(unwrappedBody)
            if (!expired.htmlBody || looksHtml) {
                return SuccessEvaluation(
                    ok = false,
                    sessionExpired = true,
                    message = null,
                    reference = null,
                    nextStep = null,
                )
            }
        }

        val statusOk = when (val matcher = target.success.httpStatus) {
            HttpStatusMatcher.TwoXx -> httpStatus in 200..299
            is HttpStatusMatcher.Codes -> httpStatus in matcher.codes
        }

        var bodyOk = true
        val jsonPath = target.success.jsonPath
        if (jsonPath != null) {
            val actual = readPath(unwrappedBody, jsonPath)
            val expected = unwrap(target.success.equals)
            bodyOk = if (expected != null) {
                scalarEquals(actual, expected)
            } else {
                actual != null && actual != false
            }
        }

        val msg = target.messagePath?.let { readPath(unwrappedBody, it) }
        val ref = target.referencePath?.let { readPath(unwrappedBody, it) }
        val next = target.nextStepPath?.let { readPath(unwrappedBody, it) }

        return SuccessEvaluation(
            ok = statusOk && bodyOk,
            sessionExpired = false,
            message = msg as? String,
            reference = when (ref) {
                is String -> ref
                is Number -> ref.toString()
                else -> null
            },
            nextStep = next as? String,
        )
    }
}
