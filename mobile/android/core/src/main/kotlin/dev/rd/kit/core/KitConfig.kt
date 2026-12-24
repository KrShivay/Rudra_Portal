package dev.rd.kit.core

import dev.rd.kit.core.config.BrandConfig

/** Field SDK version reported to the BFF and compared with a config's `minSdkVersion`. */
const val KIT_SDK_VERSION = "1.0.0"

/**
 * Runtime environment for FieldKit SDK modules.
 */
enum class KitEnvironment {
    /** Live BFF / server backend over HTTPS. */
    LIVE,

    /** Debug-only in-memory simulated backend. Rejected in release builds. */
    SIMULATED,
}

/**
 * Host configuration passed once to [FieldKit.init].
 */
data class KitConfig(
    val baseUrl: String,
    val authProvider: suspend (origin: String) -> Map<String, String>? = { null },
    val allowedOrigins: Set<String> = emptySet(),
    val brandOverride: BrandConfig? = null,
    val localeProvider: () -> String? = { null },
    val environment: KitEnvironment = KitEnvironment.LIVE,
    val secureScreens: Boolean = true,
    val debugHostAddress: String? = null,
    val allowInsecureForTests: Boolean = false,
    val sdkVersion: String = KIT_SDK_VERSION,
)

/**
 * Placeholder model for queued offline submissions (populated by WP6).
 */
data class PendingSubmission(
    val localId: String,
    val journeyId: String,
    val createdAtMillis: Long,
    val waitingForAuth: Boolean = false,
)

/**
 * Placeholder model for background location tracking state (populated by WP7).
 */
data class TrackingState(
    val active: Boolean = false,
    val lastFixEpochMillis: Long? = null,
    val queuedPoints: Int = 0,
)
