package dev.rd.kit.core.log

/**
 * Masks personal data in free text, key/value text and route paths before anything is logged or reported.
 * It over-redacts on purpose: a diagnostics line is never worth a leaked mobile number or token.
 */
object Redactor {
    const val MASK = "<redacted>"

    private val keyValue = Regex("""(["']?)([A-Za-z][A-Za-z0-9_.-]*)(["']?)(\s*[:=]\s*)("(?:[^"\\]|\\.)*"|'[^']*'|[^\s,;&}\])]+)""")
    private val authScheme = Regex("""\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+""", RegexOption.IGNORE_CASE)
    private val jwt = Regex("""\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*""")
    private val email = Regex("""[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}""")
    private val pan = Regex("""\b[A-Z]{5}[0-9]{4}[A-Z]\b""", RegexOption.IGNORE_CASE)
    private val aadhaar = Regex("""(?<![\dA-Za-z-])[2-9]\d{3}[ -]?\d{4}[ -]?\d{4}(?!\d)""")
    private val mobile = Regex("""(?<!\d)(?:\+?91[ -]?)?[6-9]\d{9}(?!\d)""")
    private val longNumber = Regex("""(?<![\dA-Za-z-])\d{9,18}(?!\d)""")

    private val idSegment = Regex(
        """[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}|\d{3,}|[0-9a-fA-F]{12,}|(?=.*\d)(?=.*[A-Za-z])[A-Za-z0-9_-]{16,}""",
    )

    // Short keys must match exactly; long ones may appear inside a longer key (accessToken, mobileNumber).
    private val exactKeys = setOf(
        "pin", "pan", "otp", "tpin", "name", "firstname", "lastname", "fullname", "username", "agentname",
        "customername", "holdername", "beneficiaryname", "shopname", "businessname", "ownername", "fathername",
        "phone", "mobile", "msisdn", "vpa", "upi", "cvv", "dob", "address", "ifsc", "cookie", "auth",
    )
    private val containedKeys = listOf(
        "password", "passcode", "token", "secret", "cookie", "authorization", "aadhaar", "aadhar",
        "mobile", "account", "email", "tpin", "otp", "signature", "proof", "nonce", "credential",
    )

    fun isSensitiveKey(key: String): Boolean {
        val normalized = key.lowercase().filter { it.isLetterOrDigit() }
        if (normalized.isEmpty()) return false
        if (normalized in exactKeys) return true
        return containedKeys.any { normalized.contains(it) }
    }

    fun redact(text: String?): String {
        if (text.isNullOrEmpty()) return ""
        var out = keyValue.replace(text) { m ->
            if (isSensitiveKey(m.groupValues[2])) {
                "${m.groupValues[1]}${m.groupValues[2]}${m.groupValues[3]}${m.groupValues[4]}$MASK"
            } else {
                m.value
            }
        }
        out = authScheme.replace(out) { "${it.groupValues[1]} $MASK" }
        out = jwt.replace(out, MASK)
        out = email.replace(out, MASK)
        out = pan.replace(out, MASK)
        out = aadhaar.replace(out, MASK)
        out = mobile.replace(out, MASK)
        out = longNumber.replace(out, MASK)
        return out
    }

    /** Redacts a value looked up by key: the whole value is masked when the key is sensitive. */
    fun redactValue(key: String, value: String?): String =
        if (isSensitiveKey(key)) MASK else redact(value)

    /** Turns `/app/service/12345/pay?x=1` into `/app/service/:id/pay` so routes stay low-cardinality and PII-free. */
    fun routeTemplate(path: String): String {
        val clean = path.substringBefore('#').substringBefore('?')
        if (clean.isEmpty()) return clean
        return clean.split('/').joinToString("/") { seg ->
            if (seg.isNotEmpty() && !seg.startsWith(":") && !seg.startsWith("{") && idSegment.matches(seg)) ":id" else seg
        }
    }
}
