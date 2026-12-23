package dev.rd.onboarding.flow

import dev.rd.kit.location.IndianStates
import dev.rd.onboarding.config.OnboardingConfigDto
import dev.rd.onboarding.config.OnboardingFieldConfigDto
import java.util.Locale

internal object Validators {
    enum class IdentifierKind { MOBILE, PAN }

    private val mobile = Regex("[6-9][0-9]{9}")
    private val pan = Regex("[A-Z]{5}[0-9]{4}[A-Z]")
    // Android Patterns.EMAIL_ADDRESS syntax, shared by the UI and plain JVM tests.
    private val email = Regex("[a-zA-Z0-9+._%\\-]{1,256}@[a-zA-Z0-9][a-zA-Z0-9\\-]{0,64}(\\.[a-zA-Z0-9][a-zA-Z0-9\\-]{0,25})+")
    private val otp = Regex("[0-9]{6}")

    fun isMobile(value: String) = mobile.matches(value)
    fun isPan(value: String) = pan.matches(value)
    fun isEmail(value: String) = value.length <= 50 && email.matches(value)
    fun isOtp(value: String) = otp.matches(value)

    fun mobileInput(value: String) = value.filter { it in '0'..'9' }.take(10)
    fun panInput(value: String) = value.uppercase(Locale.ROOT)
        .filter { it in 'A'..'Z' || it in '0'..'9' }.take(10)
    fun identifierInput(value: String) = panInput(value)
    fun otpInput(value: String) = value.filter { it in '0'..'9' }.take(6)

    fun detectIdentifier(value: String): IdentifierKind? {
        val trimmed = value.trim()
        if (trimmed.isEmpty()) return null
        val upper = trimmed.uppercase(Locale.ROOT)
        return when {
            isMobile(trimmed) -> IdentifierKind.MOBILE
            isPan(upper) -> IdentifierKind.PAN
            else -> null
        }
    }

    fun detectIdentifierHint(value: String): IdentifierKind? {
        val trimmed = value.trim()
        if (trimmed.isEmpty()) return null
        return when {
            trimmed.all { it in '0'..'9' } -> IdentifierKind.MOBILE
            trimmed.first() in 'A'..'Z' || trimmed.first() in 'a'..'z' -> IdentifierKind.PAN
            else -> null
        }
    }

    fun normalizeIdentifier(value: String): String? {
        val trimmed = value.trim()
        return when (detectIdentifier(trimmed)) {
            IdentifierKind.MOBILE -> trimmed
            IdentifierKind.PAN -> trimmed.uppercase(Locale.ROOT)
            null -> null
        }
    }
    private val multiplication = arrayOf(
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
    private val permutation = arrayOf(
        intArrayOf(0, 1, 2, 3, 4, 5, 6, 7, 8, 9),
        intArrayOf(1, 5, 7, 6, 2, 8, 3, 0, 9, 4),
        intArrayOf(5, 8, 0, 3, 7, 9, 6, 1, 4, 2),
        intArrayOf(8, 9, 1, 6, 0, 4, 3, 5, 2, 7),
        intArrayOf(9, 4, 5, 3, 1, 2, 6, 8, 7, 0),
        intArrayOf(4, 2, 8, 6, 5, 7, 3, 9, 0, 1),
        intArrayOf(2, 7, 9, 3, 8, 0, 6, 4, 1, 5),
        intArrayOf(7, 0, 4, 6, 9, 1, 3, 2, 5, 8),
    )

    private val ifsc = Regex("[A-Z]{4}0[A-Z0-9]{6}")
    private val gstin = Regex("[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9]Z[A-Z0-9]")
    private val account = Regex("[0-9]{5,18}")
    private val pincode = Regex("[1-9][0-9]{5}")
    private val manualRegion = Regex("[A-Za-z][A-Za-z .'\\-()]{1,79}")
    private val referral = Regex("[A-Za-z0-9]{5,6}")
    private val employee = Regex("[A-Za-z0-9]{3,100}")

    fun isAadhaar(value: String): Boolean {
        if (value.length != 12 || value.any { it !in '0'..'9' }) return false
        var checksum = 0
        value.reversed().forEachIndexed { index, digit ->
            checksum = multiplication[checksum][permutation[index % 8][digit - '0']]
        }
        return checksum == 0
    }

    fun isIfsc(value: String) = ifsc.matches(value)
    fun isGstin(value: String) = gstin.matches(value)
    fun isAccount(value: String) = account.matches(value)
    fun isPincode(value: String) = pincode.matches(value)
    fun isManualRegion(value: String) = manualRegion.matches(value.trim())
    fun digits(value: String, limit: Int) = value.filter { it in '0'..'9' }.take(limit)
    fun upperCode(value: String, limit: Int) =
        value.uppercase(Locale.ROOT).filter { it in 'A'..'Z' || it in '0'..'9' }.take(limit)

    fun isDob(
        value: String,
        minAgeYears: Int? = null,
        maxAgeYears: Int? = null,
        nowMillis: Long = System.currentTimeMillis(),
    ): Boolean {
        val dobMillis = parseDobUtcMillis(value) ?: return false
        if (minAgeYears != null) {
            val maxDobMillis = ageCutoffUtcMillis(nowMillis, minAgeYears)
            if (dobMillis > maxDobMillis) return false
        }
        if (maxAgeYears != null) {
            val tooOldFromMillis = ageCutoffUtcMillis(nowMillis, maxAgeYears + 1)
            if (dobMillis <= tooOldFromMillis) return false
        }
        return true
    }

    private fun parseDobUtcMillis(value: String): Long? {
        if (!Regex("[0-9]{4}-[0-9]{2}-[0-9]{2}").matches(value)) return null
        val (year, month, day) = value.split('-').map(String::toInt)
        if (year == 0) return null
        val utc = java.util.TimeZone.getTimeZone("UTC")
        val dobUtc = java.util.GregorianCalendar(utc).apply {
            clear()
            isLenient = false
            set(year, month - 1, day, 0, 0, 0)
        }
        return runCatching { dobUtc.timeInMillis }.getOrNull()
    }

    private fun ageCutoffUtcMillis(nowMillis: Long, yearsAgo: Int): Long {
        val utc = java.util.TimeZone.getTimeZone("UTC")
        val ist = java.util.TimeZone.getTimeZone("Asia/Kolkata")
        val todayIst = java.util.GregorianCalendar(ist).apply {
            timeInMillis = nowMillis
            add(java.util.Calendar.YEAR, -yearsAgo)
        }
        return java.util.GregorianCalendar(utc).apply {
            clear()
            set(
                todayIst.get(java.util.Calendar.YEAR),
                todayIst.get(java.util.Calendar.MONTH),
                todayIst.get(java.util.Calendar.DAY_OF_MONTH),
                0,
                0,
                0,
            )
        }.timeInMillis
    }

    sealed interface FieldError {
        data object Required : FieldError
        data class MinLength(val min: Int) : FieldError
        data class MaxLength(val max: Int) : FieldError
        data object Pattern : FieldError
        data object InvalidDate : FieldError
        data class MinAge(val minYears: Int) : FieldError
        data class MaxAge(val maxYears: Int) : FieldError
        data object InvalidOption : FieldError
        data object LatinOnly : FieldError
        data object InvalidEmail : FieldError
    }

    fun validateField(
        fieldKey: String,
        rawValue: String?,
        fieldConfig: OnboardingFieldConfigDto?,
        nowMillis: Long = System.currentTimeMillis(),
    ): FieldError? {
        if (fieldConfig == null) return null
        if (!fieldConfig.visible) return null
        val value = rawValue?.trim().orEmpty()
        if (value.isEmpty()) {
            return if (fieldConfig.required) FieldError.Required else null
        }
        if (fieldConfig.minLength != null && value.length < fieldConfig.minLength) {
            return FieldError.MinLength(fieldConfig.minLength)
        }
        if (fieldConfig.maxLength != null && value.length > fieldConfig.maxLength) {
            return FieldError.MaxLength(fieldConfig.maxLength)
        }
        if (fieldConfig.pattern != null && !Regex(fieldConfig.pattern).containsMatchIn(value)) {
            return FieldError.Pattern
        }
        if (fieldKey == "personal.email" && !isEmail(value)) {
            return FieldError.InvalidEmail
        }
        if (fieldKey == "personal.dob") {
            if (parseDobUtcMillis(value) == null) return FieldError.InvalidDate
            if (fieldConfig.minAgeYears != null && !isDob(value, minAgeYears = fieldConfig.minAgeYears, nowMillis = nowMillis)) {
                return FieldError.MinAge(fieldConfig.minAgeYears)
            }
            if (fieldConfig.maxAgeYears != null && !isDob(value, maxAgeYears = fieldConfig.maxAgeYears, nowMillis = nowMillis)) {
                return FieldError.MaxAge(fieldConfig.maxAgeYears)
            }
        }
        if (fieldConfig.options != null) {
            val allowed = fieldConfig.options.map { it.code }.toSet()
            if (value !in allowed) {
                if (fieldConfig.allowOther != true) return FieldError.InvalidOption
                if (fieldConfig.otherMaxLength != null && value.length > fieldConfig.otherMaxLength) {
                    return FieldError.MaxLength(fieldConfig.otherMaxLength)
                }
                if (!isLatinOnly(value)) return FieldError.LatinOnly
            }
        } else if (!isLatinOnly(value)) {
            return FieldError.LatinOnly
        }
        return null
    }

    fun isPersonal(
        value: PersonalDetails,
        config: OnboardingConfigDto? = null,
        nowMillis: Long = System.currentTimeMillis(),
    ): Boolean {
        if (config != null) {
            return validateField("personal.name", value.name, config.field("personal.name"), nowMillis) == null &&
                validateField("personal.dob", value.dob, config.field("personal.dob"), nowMillis) == null &&
                validateField("personal.email", value.email, config.field("personal.email"), nowMillis) == null &&
                validateField("personal.gender", value.gender?.name?.lowercase(Locale.ROOT), config.field("personal.gender"), nowMillis) == null &&
                validateField("personal.education", value.education, config.field("personal.education"), nowMillis) == null &&
                validateField("personal.maritalStatus", value.maritalStatus, config.field("personal.maritalStatus"), nowMillis) == null &&
                validateField("personal.religion", value.religion, config.field("personal.religion"), nowMillis) == null &&
                validateField("personal.referralCode", value.referralCode, config.field("personal.referralCode"), nowMillis) == null &&
                validateField("personal.employeeCode", value.employeeCode, config.field("personal.employeeCode"), nowMillis) == null
        }
        return text(value.name, 100) && isDob(value.dob, minAgeYears = 18, nowMillis = nowMillis) &&
            isEmail(value.email) && value.education != null && text(value.education, 80) &&
            listOf(value.maritalStatus, value.religion).all {
                it == null || text(it, 80)
            } && (value.referralCode == null || referral.matches(value.referralCode)) &&
            (value.employeeCode == null || employee.matches(value.employeeCode))
    }

    fun isAddress(value: Address, config: OnboardingConfigDto? = null): Boolean {
        if (config != null) {
            val fieldsOk = validateField("address.line1", value.line1, config.field("address.line1")) == null &&
                validateField("address.line2", value.line2, config.field("address.line2")) == null &&
                validateField("address.pincode", value.pincode, config.field("address.pincode")) == null &&
                validateField("address.state", value.state, config.field("address.state")) == null &&
                validateField("address.district", value.district, config.field("address.district")) == null &&
                validateField("address.tehsil", value.tehsil, config.field("address.tehsil")) == null &&
                validateField("address.city", value.city, config.field("address.city")) == null &&
                validateField("address.entryMode", value.entryMode?.name?.lowercase(Locale.ROOT), config.field("address.entryMode")) == null
            if (!fieldsOk) return false
            return if (value.entryMode == AddressEntryMode.MANUAL) {
                value.state in IndianStates.allSet && isManualRegion(value.district) && isManualRegion(value.tehsil)
            } else {
                true
            }
        }
        return text(value.line1, 160) &&
            (value.line2 == null || text(value.line2, 160)) && isPincode(value.pincode) &&
            if (value.entryMode == AddressEntryMode.MANUAL) {
                value.state in IndianStates.allSet && isManualRegion(value.district) && isManualRegion(value.tehsil)
            } else {
                listOf(value.state, value.district, value.tehsil).all { text(it, 80) }
            }
    }

    fun isBusiness(value: BusinessDetails, config: OnboardingConfigDto? = null): Boolean {
        if (config != null) {
            return validateField("business.name", value.name, config.field("business.name")) == null &&
                validateField("business.category", value.category, config.field("business.category")) == null &&
                validateField("business.areaType", value.areaType, config.field("business.areaType")) == null &&
                validateField("business.gstin", value.gstin, config.field("business.gstin")) == null
        }
        return text(value.name, 100) && text(value.category, 80) &&
            (value.gstin == null || isGstin(value.gstin))
    }

    fun isBank(value: BankAccount, config: OnboardingConfigDto? = null): Boolean {
        if (config != null) {
            return validateField("bank.accountType", value.accountType, config.field("bank.accountType")) == null &&
                validateField("bank.accountNumber", value.accountNumber, config.field("bank.accountNumber")) == null &&
                validateField("bank.ifsc", value.ifsc, config.field("bank.ifsc")) == null &&
                validateField("bank.holderName", value.holderName, config.field("bank.holderName")) == null
        }
        return isAccount(value.accountNumber) && isIfsc(value.ifsc) &&
            text(value.holderName, 35)
    }

    fun isLatinOnly(value: String): Boolean {
        var i = 0
        while (i < value.length) {
            val cp = value.codePointAt(i)
            val allowed = cp in 0x20..0x7E ||
                Character.isWhitespace(cp) ||
                Character.UnicodeScript.of(cp) == Character.UnicodeScript.LATIN
            if (!allowed) return false
            i += Character.charCount(cp)
        }
        return true
    }

    fun text(value: String, max: Int) = value.isNotBlank() && value.length <= max && isLatinOnly(value)
}
