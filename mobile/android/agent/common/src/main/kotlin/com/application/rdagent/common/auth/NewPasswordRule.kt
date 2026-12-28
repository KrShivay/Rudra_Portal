package com.application.rdagent.common.auth

/**
 * AUTH-2: a password being set is 8–20 code points exactly as typed (no trim), with at least one
 * ASCII letter and one digit and no control characters; symbols are optional. Mirrors
 * `newPasswordSchema` in `packages/server-kit`. Never applied to sign-in or current passwords,
 * which can be longer.
 */
object NewPasswordRule {
    const val MIN_LENGTH = 8
    const val MAX_LENGTH = 20

    fun isValid(password: String): Boolean =
        password.codePointCount(0, password.length) in MIN_LENGTH..MAX_LENGTH &&
            password.any { it in 'a'..'z' || it in 'A'..'Z' } &&
            password.any { it in '0'..'9' } &&
            password.codePoints().noneMatch(::isUnprintable)

    private fun isUnprintable(codePoint: Int): Boolean {
        val type = Character.getType(codePoint)
        return type == Character.CONTROL.toInt() || type == Character.SURROGATE.toInt()
    }
}
