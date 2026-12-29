package dev.rd.onboarding

import android.util.Log
import java.net.URI
import java.util.concurrent.atomic.AtomicLong
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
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
    data class Resume(val identifier: String? = null) : OnboardingMode {
        init {
            require(identifier == null || identifier.isNotBlank()) { "An identifier cannot be blank." }
        }

        override fun toString(): String = "Resume"
    }

    @Serializable
    data class ReKyc(val reference: String? = null) : OnboardingMode {
        init {
            require(reference == null || reference.isNotBlank()) { "A re-KYC reference cannot be blank." }
        }

        override fun toString(): String = "ReKyc"
    }
}

@Serializable
enum class OnboardingLocale { EN, HI }

/** [LIVE] talks to the BFF at the request base URL. [SIMULATED] is the in-memory fake: no network, for tests and demos. */
@Serializable
enum class OnboardingBackend { LIVE, SIMULATED }

/** Prefill values supplied by the Sales lead for empty fields in an assisted onboarding session. */
@Serializable
data class OnboardingAssistPrefill(
    val customerName: String = "",
    val shopName: String = "",
    val shopAddress: String = "",
    val pincode: String = "",
    val city: String = "",
    val district: String = "",
    val state: String = "",
    val email: String? = null,
) {
    override fun toString(): String = "OnboardingAssistPrefill"
}

/**
 * Optional assisted-onboarding context passed by a trusted host app (Sales app).
 * The one-time [ticket] is sent only on the first start call and is never logged or persisted.
 */
@Serializable
data class OnboardingAssist(
    val ticket: String,
    val mobile: String,
    val prefill: OnboardingAssistPrefill = OnboardingAssistPrefill(),
) {
    init {
        require(ticket.isNotBlank()) { "An assist ticket is required." }
        require(mobile.isNotBlank()) { "The lead mobile number is required." }
    }

    override fun toString(): String = "OnboardingAssist"
}

/**
 * In-process signal used by a host app to immediately close any open assisted onboarding screen
 * when the employee signs out, their session ends, or another employee signs in.
 */
object OnboardingAssistSession {
    private val counter = AtomicLong(0L)
    private val mutableGeneration = MutableStateFlow(0L)
    val generation: StateFlow<Long> = mutableGeneration.asStateFlow()

    fun currentGeneration(): Long = counter.get()

    fun terminateAll() {
        mutableGeneration.value = counter.incrementAndGet()
    }
}

@Serializable
data class OnboardingRequest(
    val mode: OnboardingMode,
    val baseUrl: String,
    val prefillMobile: String? = null,
    val prefillPan: String? = null,
    val locale: OnboardingLocale = OnboardingLocale.EN,
    val backend: OnboardingBackend = OnboardingBackend.LIVE,
    /**
     * Optional extra https origin restriction imposed by the host app on top of the BFF's allowed
     * origins for hosted wallet and eSign pages. Empty means the SDK enforces only the origins
     * returned by the BFF.
     */
    val hostedOrigins: List<String> = emptyList(),
    /** Debug only: resolve the base URL host to this IPv4 address. Ignored unless the host app is debuggable. */
    val debugHostAddress: String? = null,
    /** Debug only: when false on a debuggable host, omits FLAG_SECURE so tests/demos can capture screens. Ignored in release. */
    val secureWindow: Boolean = true,
    /** Optional HTTP call logger. Defaults to Logcat when the host is debuggable, or none in release. */
    @Transient val logger: OnboardingLogger? = null,
    /** Optional prefill (10-digit mobile or PAN) for the "Continue an application" path. */
    val prefillIdentifier: String? = null,
    /** Optional deep-link slug mapped by server config to a post-OTP step. */
    val deepLink: String? = null,
    /** Optional assisted onboarding block supplied by the Sales host app. */
    val assist: OnboardingAssist? = null,
) {
    override fun toString(): String = "OnboardingRequest(mode=$mode, locale=$locale)"
}

@Serializable
sealed interface OnboardingResult {
    /**
     * Submitted and awaiting KYC review. [applicationRef] is an opaque support/status reference;
     * hosts do not need to retain it to reopen onboarding (reopen by launching with mobile or PAN).
     */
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
