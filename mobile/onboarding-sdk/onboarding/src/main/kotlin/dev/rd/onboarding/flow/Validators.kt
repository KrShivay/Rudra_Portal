package dev.rd.onboarding.flow

import java.util.Locale

internal object Validators {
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
    fun otpInput(value: String) = value.filter { it in '0'..'9' }.take(6)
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
    fun digits(value: String, limit: Int) = value.filter { it in '0'..'9' }.take(limit)
    fun upperCode(value: String, limit: Int) =
        value.uppercase(Locale.ROOT).filter { it in 'A'..'Z' || it in '0'..'9' }.take(limit)

    fun isDob(value: String): Boolean {
        if (!Regex("[0-9]{4}-[0-9]{2}-[0-9]{2}").matches(value)) return false
        val (year, month, day) = value.split('-').map(String::toInt)
        if (year == 0) return false
        val date = java.util.GregorianCalendar().apply {
            clear()
            isLenient = false
            set(year, month - 1, day)
        }
        return runCatching { date.timeInMillis < System.currentTimeMillis() }.getOrDefault(false)
    }

    fun isPersonal(value: PersonalDetails) = text(value.name, 100) && isDob(value.dob) &&
        isEmail(value.email) && listOf(value.education, value.maritalStatus, value.religion).all {
            it == null || text(it, 80)
        } && (value.referralCode == null || referral.matches(value.referralCode)) &&
        (value.employeeCode == null || employee.matches(value.employeeCode))

    fun isAddress(value: Address) = text(value.line1, 160) &&
        (value.line2 == null || text(value.line2, 160)) && isPincode(value.pincode) &&
        listOf(value.state, value.district, value.tehsil).all { text(it, 80) }

    fun isBusiness(value: BusinessDetails) = text(value.name, 100) && text(value.category, 80) &&
        (value.gstin == null || isGstin(value.gstin))

    fun isBank(value: BankAccount) = isAccount(value.accountNumber) && isIfsc(value.ifsc) &&
        text(value.holderName, 35)

    fun text(value: String, max: Int) = value.isNotBlank() && value.length <= max
}
