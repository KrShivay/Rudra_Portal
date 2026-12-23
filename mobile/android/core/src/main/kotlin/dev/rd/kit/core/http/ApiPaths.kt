package dev.rd.kit.core.http

import java.net.URLEncoder

/**
 * Single source of truth for every `/sdk/...` and `/partner/sdk/...` API path.
 */
object ApiPaths {
    const val PARTNER_SESSIONS = "/partner/sdk/v1/sessions"

    const val CONFIG_BRAND = "/sdk/config/v1/brand"
    const val CONFIG_JOURNEYS = "/sdk/config/v1/journeys"
    const val CONFIG_JOURNEY_BY_ID = "/sdk/config/v1/journeys/:id"

    const val OPTIONS_BY_SOURCE = "/sdk/options/v1/:sourceId"

    const val LOOKUP_PINCODE = "/sdk/lookups/v1/pincodes/:pincode"
    const val LOOKUP_IFSC = "/sdk/lookups/v1/ifsc/:ifsc"

    const val FILES_UPLOAD = "/sdk/files/v1"
    const val FORM_SUBMIT = "/sdk/forms/v1/submissions/:journeyId"
    const val LOCATION_TRAIL = "/sdk/location/v1/trail"
    const val ATTENDANCE_EVENTS = "/sdk/attendance/v1/events"
    const val ATTENDANCE_TODAY = "/sdk/attendance/v1/today"

    // WP13a routes (§4.6)
    const val I18N_LOCALES = "/sdk/i18n/v1/locales"
    const val I18N_PACK_BY_LOCALE = "/sdk/i18n/v1/packs/:locale"

    fun journeyById(id: String): String =
        "/sdk/config/v1/journeys/${encodeSegment(id)}"

    fun optionsBySource(sourceId: String, query: String? = null, parent: String? = null): String {
        val base = "/sdk/options/v1/${encodeSegment(sourceId)}"
        val params = buildList {
            if (!query.isNullOrBlank()) add("q=${encodeQuery(query)}")
            if (!parent.isNullOrBlank()) add("parent=${encodeQuery(parent)}")
        }
        return if (params.isEmpty()) base else "$base?${params.joinToString("&")}"
    }

    fun lookupPincode(pincode: String): String =
        "/sdk/lookups/v1/pincodes/${encodeSegment(pincode)}"

    fun lookupIfsc(ifsc: String): String =
        "/sdk/lookups/v1/ifsc/${encodeSegment(ifsc)}"

    fun formSubmit(journeyId: String): String =
        "/sdk/forms/v1/submissions/${encodeSegment(journeyId)}"

    fun i18nPack(locale: String, namespace: String? = null): String {
        val base = "/sdk/i18n/v1/packs/${encodeSegment(locale)}"
        return if (namespace.isNullOrBlank()) base else "$base?ns=${encodeQuery(namespace)}"
    }

    /**
     * Converts a concrete request path (without query string) into a low-cardinality route template for logging.
     */
    fun routeTemplateOf(path: String): String {
        val clean = "/" + path.substringBefore('?').trim('/')
        return when {
            clean.startsWith("/sdk/config/v1/journeys/") -> CONFIG_JOURNEY_BY_ID
            clean.startsWith("/sdk/options/v1/") -> OPTIONS_BY_SOURCE
            clean.startsWith("/sdk/lookups/v1/pincodes/") -> LOOKUP_PINCODE
            clean.startsWith("/sdk/lookups/v1/ifsc/") -> LOOKUP_IFSC
            clean.startsWith("/sdk/forms/v1/submissions/") -> FORM_SUBMIT
            clean.startsWith("/sdk/i18n/v1/packs/") -> I18N_PACK_BY_LOCALE
            else -> clean
        }
    }

    private fun encodeSegment(value: String): String =
        URLEncoder.encode(value, Charsets.UTF_8.name()).replace("+", "%20")

    private fun encodeQuery(value: String): String =
        URLEncoder.encode(value, Charsets.UTF_8.name())
}
