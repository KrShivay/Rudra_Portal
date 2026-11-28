package dev.rd.onboarding

import android.util.Log
import java.net.URI
import kotlinx.serialization.Serializable
import kotlinx.serialization.Transient

/** Structured metadata for one BFF HTTP call. Never includes PII, credentials, tokens, queries, or bodies. */
data class OnboardingLogEvent(
    val method: String,
    val routeTemplate: String,
    val status: Int,
    val ms: Long,
    val requestId: String,
    val failure: String? = null,
    val client: String = "",
) {
    fun format(): String = buildString {
        append(method).append(' ').append(routeTemplate)
        append(' ').append(status)
        append(' ').append(ms).append("ms")
        append(" requestId=").append(requestId)
        if (!failure.isNullOrBlank()) append(" failure=").append(failure)
        if (client.isNotBlank()) append(" client=").append(client)
    }
}

/** Optional logger for BFF API calls. Defaults to Logcat in debuggable hosts and no-op in release. */
fun interface OnboardingLogger {
    fun log(event: OnboardingLogEvent)

    companion object {
        val None: OnboardingLogger = OnboardingLogger { }
        val Logcat: OnboardingLogger = OnboardingLogger { event ->
            Log.d("RdOnboarding", event.format())
        }
    }
}

@Serializable
sealed interface OnboardingMode {
    @Serializable
    data object NewAgent : OnboardingMode

    @Serializable
    data class ReKyc(val reference: String) : OnboardingMode {
        init {
            require(reference.isNotBlank()) { "A re-KYC reference is required." }
        }

        override fun toString(): String = "ReKyc"
    }
}

@Serializable
enum class OnboardingLocale { EN, HI }

/** [LIVE] talks to the BFF at the request base URL. [SIMULATED] is the in-memory fake: no network, for tests and demos. */
@Serializable
enum class OnboardingBackend { LIVE, SIMULATED }

@Serializable
data class OnboardingRequest(
    val mode: OnboardingMode,
    val baseUrl: String,
    val prefillMobile: String? = null,
    val prefillPan: String? = null,
    val locale: OnboardingLocale = OnboardingLocale.EN,
    val backend: OnboardingBackend = OnboardingBackend.LIVE,
    /** https origins allowed for hosted wallet and eSign pages, for example the BFF ONBOARDING_REDIRECT_ORIGINS. Empty means any https URL the BFF returns. */
    val hostedOrigins: List<String> = emptyList(),
    /** Debug only: resolve the base URL host to this IPv4 address. Ignored unless the host app is debuggable. */
    val debugHostAddress: String? = null,
    /** Debug only: when false on a debuggable host, omits FLAG_SECURE so tests/demos can capture screens. Ignored in release. */
    val secureWindow: Boolean = true,
    /** Optional HTTP call logger. Defaults to Logcat when the host is debuggable, or none in release. */
    @Transient val logger: OnboardingLogger? = null,
) {
    override fun toString(): String = "OnboardingRequest(mode=$mode, locale=$locale)"
}

@Serializable
sealed interface OnboardingResult {
    @Serializable
    data class Pending(val applicationRef: String) : OnboardingResult {
        init {
            require(applicationRef.isNotBlank()) { "An application reference is required." }
        }

        override fun toString(): String = "Pending"
    }

    @Serializable
    data object Completed : OnboardingResult

    @Serializable
    data object Rejected : OnboardingResult

    @Serializable
    data object Cancelled : OnboardingResult

    @Serializable
    data object LocationDenied : OnboardingResult

    @Serializable
    data class Failed(val code: String) : OnboardingResult
}

internal fun OnboardingRequest.hasSecureBaseUrl(): Boolean =
    secureHttpsUri(baseUrl)?.let { it.rawQuery == null && it.rawFragment == null } == true

internal fun secureHttpsUri(value: String): URI? {
    val uri = runCatching { URI(value) }.getOrNull() ?: return null
    return uri.takeIf {
        it.scheme.equals("https", ignoreCase = true) && it.host != null &&
            it.userInfo == null && (it.port == -1 || it.port in 1..65535)
    }
}
