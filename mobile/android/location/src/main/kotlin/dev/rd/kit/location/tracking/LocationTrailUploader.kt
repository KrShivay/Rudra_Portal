package dev.rd.kit.location.tracking

import dev.rd.kit.core.FieldKit
import dev.rd.kit.core.KitEnvironment
import dev.rd.kit.core.KitError
import dev.rd.kit.location.TrackingPoint
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json

sealed interface UploadOutcome {
    data object Success : UploadOutcome
    data class RetryableFailure(val reason: String) : UploadOutcome
    data class PermanentFailure(val reason: String) : UploadOutcome
}

interface LocationTrailUploader {
    suspend fun upload(endpoint: String, points: List<TrackingPoint>): UploadOutcome
}

@Serializable
internal data class LocationTrailBatchPayload(
    val deviceId: String,
    val points: List<TrackingPoint>,
)

class KitHttpTrailUploader : LocationTrailUploader {
    private val json = Json { encodeDefaults = true }

    override suspend fun upload(endpoint: String, points: List<TrackingPoint>): UploadOutcome {
        if (points.isEmpty()) return UploadOutcome.Success
        if (!FieldKit.isInitialized) {
            return UploadOutcome.RetryableFailure("FieldKit not initialized")
        }
        if (FieldKit.config.environment == KitEnvironment.SIMULATED) {
            return UploadOutcome.Success
        }

        val deviceId = FieldKit.deviceContextProvider.headers()["X-Device-Id"] ?: "unknown"
        val payload = json.encodeToString(LocationTrailBatchPayload(deviceId = deviceId, points = points))
        val idempotencyKey = "trail-$deviceId-${points.first().sequence}-${points.last().sequence}"

        return try {
            val response = FieldKit.httpClient.postJson(
                pathOrUrl = endpoint,
                jsonBody = payload,
                idempotencyKey = idempotencyKey,
            )
            when (response.status) {
                in 200..299 -> UploadOutcome.Success
                400, 422 -> UploadOutcome.PermanentFailure("HTTP ${response.status}")
                else -> UploadOutcome.RetryableFailure("HTTP ${response.status}")
            }
        } catch (e: KitError.SessionExpired) {
            UploadOutcome.RetryableFailure(e.message)
        } catch (e: KitError.Network) {
            UploadOutcome.RetryableFailure(e.message)
        } catch (e: KitError.Timeout) {
            UploadOutcome.RetryableFailure(e.message)
        } catch (e: KitError.RateLimited) {
            UploadOutcome.RetryableFailure(e.message)
        } catch (e: KitError) {
            if (e.code == "ORIGIN_NOT_ALLOWED") {
                UploadOutcome.PermanentFailure(e.message)
            } else {
                UploadOutcome.RetryableFailure(e.message)
            }
        } catch (e: Throwable) {
            UploadOutcome.RetryableFailure(e.message ?: "upload error")
        }
    }
}
