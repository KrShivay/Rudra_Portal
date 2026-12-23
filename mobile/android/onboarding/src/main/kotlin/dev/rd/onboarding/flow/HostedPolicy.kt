package dev.rd.onboarding.flow

import dev.rd.onboarding.secureHttpsUri
import java.net.URI
import java.util.Locale

internal sealed interface HostedOriginPolicy {
    data object AnyHttps : HostedOriginPolicy
    data class AllowList(val origins: Set<String>) : HostedOriginPolicy
}

internal fun normalizeHttpsOrigin(value: String): String? {
    val trimmed = value.trim().trimEnd('/')
    val uri = secureHttpsUri(trimmed) ?: return null
    if (!uri.rawPath.isNullOrEmpty() || uri.rawQuery != null || uri.rawFragment != null) return null
    return canonicalOrigin(uri)
}

private fun canonicalOrigin(uri: URI): String {
    val host = uri.host.lowercase(Locale.ROOT)
    val portSuffix = if (uri.port == -1 || uri.port == 443) "" else ":${uri.port}"
    return "https://$host$portSuffix"
}

internal fun effectiveOriginPolicy(
    serverOrigins: Set<String>,
    hostOrigins: Set<String>,
): HostedOriginPolicy {
    val normalizedServer = if (serverOrigins.isEmpty()) null else serverOrigins.mapNotNull(::normalizeHttpsOrigin).toSet()
    val normalizedHost = if (hostOrigins.isEmpty()) null else hostOrigins.mapNotNull(::normalizeHttpsOrigin).toSet()
    return when {
        normalizedServer == null && normalizedHost == null -> HostedOriginPolicy.AnyHttps
        normalizedServer != null && normalizedHost == null -> HostedOriginPolicy.AllowList(normalizedServer)
        normalizedServer == null && normalizedHost != null -> HostedOriginPolicy.AllowList(normalizedHost)
        else -> HostedOriginPolicy.AllowList(normalizedServer!!.intersect(normalizedHost!!))
    }
}

internal fun isAllowedHostedUrl(value: String, policy: HostedOriginPolicy): Boolean {
    val uri = secureHttpsUri(value) ?: return false
    return when (policy) {
        HostedOriginPolicy.AnyHttps -> true
        is HostedOriginPolicy.AllowList -> canonicalOrigin(uri) in policy.origins
    }
}

/** Hosted pages open only over https. When [origins] is not empty, the origin must also be listed. */
internal fun isAllowedHostedUrl(value: String, origins: Set<String> = emptySet()): Boolean =
    isAllowedHostedUrl(value, effectiveOriginPolicy(origins, emptySet()))

internal fun matchesReturnUrl(candidateUrl: String, expectedReturnUrl: String?): Boolean {
    val expected = expectedReturnUrl?.let(::secureHttpsUri) ?: return false
    val candidate = secureHttpsUri(candidateUrl) ?: return false
    val expectedPath = expected.path.orEmpty().ifEmpty { "/" }
    val candidatePath = candidate.path.orEmpty().ifEmpty { "/" }
    return canonicalOrigin(candidate) == canonicalOrigin(expected) && candidatePath == expectedPath
}

internal fun useExternalBrowser(attempt: HostedAttempt?): Boolean = attempt?.openInBrowser == true
