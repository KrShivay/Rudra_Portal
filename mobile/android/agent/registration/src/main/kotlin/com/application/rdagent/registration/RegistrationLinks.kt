package com.application.rdagent.registration

/** A registration deep link: the list (`option == null`) or one option. */
data class RegistrationLink(val option: String?) {
    val raw: String get() = if (option == null) "rd://registration" else "rd://registration/$option"
}

/**
 * CORE-6f: the one parser for server-controlled registration links. Session, step and push paths
 * all go through [parse]. Only `rd://registration` and `rd://registration/<option>` match, as a
 * whole, case-sensitively; queries, fragments, encoded segments and other hosts are ignored.
 */
object RegistrationLinks {
    private val pattern = Regex("^rd://registration(?:/([a-z][a-z0-9_-]{0,63}))?$")

    fun parse(raw: String?): RegistrationLink? {
        val match = pattern.matchEntire(raw ?: return null) ?: return null
        return RegistrationLink(match.groupValues[1].ifEmpty { null })
    }

    const val LIST_ROUTE = "registration/home"
    private const val OPTION_PREFIX = "registration/option/"
    const val OPTION_ROUTE = "registration/option/{option}"

    fun optionRoute(option: String): String = OPTION_PREFIX + option
}

/**
 * Server redirects open at most once per target per signed-in session, so Back from a forced
 * registration is not trapped by the next list or session reload. Cleared when the session ends.
 */
object RegistrationRedirects {
    private val opened = mutableSetOf<String>()

    /** The link to open for a server redirect target, or null when it is not allowed or already opened. */
    @Synchronized
    fun claim(target: String?): RegistrationLink? {
        val link = RegistrationLinks.parse(target) ?: return null
        return if (opened.add(link.raw)) link else null
    }

    /** Records a link the user or a push opened, so a later server redirect to it is skipped. */
    @Synchronized
    fun markOpened(link: RegistrationLink) {
        opened.add(link.raw)
    }

    @Synchronized
    fun reset() {
        opened.clear()
    }
}
