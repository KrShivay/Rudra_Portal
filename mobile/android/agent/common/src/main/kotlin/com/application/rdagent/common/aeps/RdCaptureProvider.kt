package com.application.rdagent.common.aeps

enum class RdDeviceProfile(
    val apiValue: String,
    val label: String,
    val packageName: String,
    val rdServiceAppName: String,
) {
    MANTRA_L1(
        apiValue = "mantra-l1",
        label = "Mantra L1",
        packageName = "com.mantra.mfs110.rdservice",
        rdServiceAppName = "Mantra L1 RDService",
    ),
    STARTEK_L1(
        apiValue = "startek-l1",
        label = "Startek L1",
        packageName = "com.acpl.registersdk_l1",
        rdServiceAppName = "ACPL L1 RD Service",
    ),
}

data class RdDeviceInfo(
    val dpId: String,
    val rdsId: String,
    val mi: String,
    val dc: String,
    val profile: RdDeviceProfile,
    val qScore: Int,
)

data class RdCaptureResult(
    val pidData: String,
    val deviceInfo: RdDeviceInfo,
)

sealed interface RdCaptureOutcome {
    data class Success(val result: RdCaptureResult) : RdCaptureOutcome
    data class Failed(val message: String) : RdCaptureOutcome
    data object Cancelled : RdCaptureOutcome
}

/**
 * Abstraction over UIDAI RD-service fingerprint capture.
 * Never log PID XML data or Aadhaar numbers.
 */
interface RdCaptureProvider {
    suspend fun capture(profile: RdDeviceProfile, wadh: String? = null): RdCaptureOutcome
}

/** Outcome of a capture driven by server-supplied PID options (CORE-6f registration). */
sealed interface RdPidOptionsOutcome {
    /** PID XML for the one submit call. Never log, persist or put it in UI state. */
    class Captured(val pidData: String) : RdPidOptionsOutcome {
        override fun toString(): String = "Captured(pidData=<redacted>)"
    }

    /** No installed RD service answered. */
    data object RdMissing : RdPidOptionsOutcome

    data class Failed(val message: String) : RdPidOptionsOutcome

    data object Cancelled : RdPidOptionsOutcome
}

/** RD capture that uses PID options from the server and tries every supported RD service. */
interface RdPidOptionsCaptureProvider {
    suspend fun captureWithPidOptions(pidOptions: String): RdPidOptionsOutcome
}
