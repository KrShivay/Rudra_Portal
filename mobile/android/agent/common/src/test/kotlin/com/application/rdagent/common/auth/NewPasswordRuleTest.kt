package com.application.rdagent.common.auth

import org.junit.Assert.assertEquals
import org.junit.Test

/** Same cases as `packages/server-kit/spec/password-policy.spec.ts`. */
class NewPasswordRuleTest {
    private fun check(expected: Boolean, vararg passwords: String) =
        passwords.forEach { assertEquals("<$it>", expected, NewPasswordRule.isValid(it)) }

    @Test fun acceptsEightToTwentyCodePoints() =
        check(true, "abcdef12", "abcdefghij1234567890", "ab1!@# ?", "a1" + "😀".repeat(18))

    @Test fun rejectsOtherLengths() =
        check(false, "abcde12", "abcdefghij12345678901", "a1" + "😀".repeat(5))

    @Test fun countsSurroundingSpaces() {
        check(true, " abcde1 ")
        check(false, " abcdefghij123456789 ")
    }

    @Test fun rejectsMissingLetterOrDigitAndUnprintable() =
        check(false, "abcdefgh", "12345678", "अबकखगघ१२३४", "abcd\t1234", "abcd\n1234", "abcd1234\uD83D")
}
