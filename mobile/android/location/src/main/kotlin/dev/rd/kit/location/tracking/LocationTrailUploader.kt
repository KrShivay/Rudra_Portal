package dev.rd.kit.location.tracking

import dev.rd.kit.core.FieldKit
import dev.rd.kit.core.KitEnvironment
import dev.rd.kit.core.KitError
import dev.rd.kit.location.TrackingPoint
import java.time.Instant
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json

sealed interface UploadOutcome {
    /** Every point in the batch was accepted (or duplicated/skipped by the server). */
    data object Success : UploadOutcome

    /**
     * Explicit acknowledgement from the server for a batch. Only sequences present in
     * [acknowledgedSequences] or [skippedSequences] are removed from the local buffer.
     */
    data class Accepted(
        val acknowledgedSequences: Set<Long>,
        val skippedSequences: Set<Long> = emptySet(),
    ) : UploadOutcome

    /** Network errors, 401, 429, and 5xx: keep points and retry with backoff. */
    data class RetryableFailure(
        val reason: String,
        val statusCode: Int? = null,
        val retryAfterSeconds: Long? = null,
    ) : UploadOutcome

    /**
     * The points belong to an employee who is not signed in. They stay stored and are sent when
     * that employee opens the app again; retrying before that is pointless.
     */
    data object OwnerNotSignedIn : UploadOutcome

    /**
     * Refused batch (400/422/mocked 403). The worker bisects multi-point batches to isolate
     * a single malformed point rather than blocking the queue forever.
     */
    data class PermanentFailure(
        val reason: String,
        val statusCode: Int? = null,
    ) : UploadOutcome
}

interface LocationTrailUploader {
    suspend fun upload(endpoint: String, points: List<TrackingPoint>): UploadOutcome

    suspend fun uploadForOwner(
        endpoint: String,
        ownerId: String?,
        points: List<TrackingPoint>,
    ): UploadOutcome = upload(endpoint, points)
}

@Serializable
data class TrailSkippedPointDto(
    val seq: Long,
    val reason: String,
)

@Serializable
data class TrailUploadResponseDto(
    val accepted: Int = 0,
    val duplicates: Int = 0,
    val skipped: Int? = null,
    val skippedPoints: List<TrailSkippedPointDto> = emptyList(),
)

@Serializable
data class TrailPointPayloadDto(
    val deviceId: String,
    val seq: Long,
    val lat: Double,
    val lon: Double,
    val accuracyM: Double,
    val fixTime: String,
    val provider: String,
    val isMock: Boolean,
    val address: String? = null,
)

@Serializable
data class TrailUploadRequestDto(
    val points: List<TrailPointPayloadDto>,
)

@Serializable
internal data class LocationTrailBatchPayload(
    val deviceId: String,
    val points: List<TrackingPoint>,
)

/**
 * Evaluates a server JSON response for `POST /sdk/location/v1/trail` and returns which point
 * sequences may safely be removed from the encrypted buffer.
 */
fun parseTrailUploadOutcome(
    status: Int,
    bodyText: String,
    batch: List<TrackingPoint>,
    retryAfterSeconds: Long? = null,
): UploadOutcome {
    val json = Json { ignoreUnknownKeys = true }
    return when (status) {
        in 200..299 -> {
            val parsed = runCatching {
                json.decodeFromString<TrailUploadResponseDto>(bodyText)
            }.getOrNull() ?: return UploadOutcome.RetryableFailure(
                reason = "Malformed upload response",
                statusCode = status,
            )
            val skippedSeqs = parsed.skippedPoints.mapTo(linkedSetOf()) { it.seq }
            val batchSeqs = batch.mapTo(linkedSetOf()) { it.sequence }
            val validSkipped = skippedSeqs.intersect(batchSeqs)
            val accountedCount = parsed.accepted + parsed.duplicates + validSkipped.size
            if (accountedCount >= batch.size) {
                val acked = batchSeqs - validSkipped
                UploadOutcome.Accepted(
                    acknowledgedSequences = acked,
                    skippedSequences = validSkipped,
                )
            } else {
                // Only remove explicitly skipped points when server response is incomplete.
                UploadOutcome.Accepted(
                    acknowledgedSequences = emptySet(),
                    skippedSequences = validSkipped,
                )
            }
        }
        400, 422 -> UploadOutcome.PermanentFailure("HTTP $status", statusCode = status)
        403 -> {
            if (bodyText.contains("LOCATION_MOCKED")) {
                UploadOutcome.PermanentFailure("HTTP 403 LOCATION_MOCKED", statusCode = 403)
            } else {
                UploadOutcome.RetryableFailure("HTTP 403", statusCode = 403)
            }
        }
        401 -> UploadOutcome.RetryableFailure("HTTP 401", statusCode = 401)
        429 -> UploadOutcome.RetryableFailure("HTTP 429", statusCode = 429, retryAfterSeconds = retryAfterSeconds)
        in 500..599 -> UploadOutcome.RetryableFailure("HTTP $status", statusCode = status)
        else -> UploadOutcome.RetryableFailure("HTTP $status", statusCode = status)
    }
}

fun TrackingPoint.toServerPayload(defaultDeviceId: String): TrailPointPayloadDto = TrailPointPayloadDto(
    deviceId = (deviceBindingId?.takeIf { it.isNotBlank() } ?: defaultDeviceId),
    seq = sequence,
    lat = lat,
    lon = lon,
    accuracyM = accuracyM.toDouble().coerceIn(0.0, 100_000.0),
    fixTime = Instant.ofEpochMilli(fixAtEpochMs).toString(),
    provider = provider.trim().take(32).ifEmpty { "unknown" },
    isMock = isMock,
    address = address?.trim()?.take(LocationTrailStore.MAX_ADDRESS_LENGTH)?.ifEmpty { null },
)

class KitHttpTrailUploader : LocationTrailUploader {
    private val json = Json {
        encodeDefaults = true
        explicitNulls = false
        ignoreUnknownKeys = true
    }

    override suspend fun upload(endpoint: String, points: List<TrackingPoint>): UploadOutcome {
        if (points.isEmpty()) return UploadOutcome.Success
        if (!FieldKit.isInitialized) {
            return UploadOutcome.RetryableFailure("FieldKit not initialized")
        }
        if (FieldKit.config.environment == KitEnvironment.SIMULATED) {
            return UploadOutcome.Success
        }

        val deviceId = FieldKit.deviceContextProvider.headers()["X-Device-Id"] ?: "unknown"
        val payload = json.encodeToString(
            TrailUploadRequestDto(points = points.map { it.toServerPayload(deviceId) }),
        )
        val idempotencyKey = "trail-$deviceId-${points.first().sequence}-${points.last().sequence}"

        return try {
            val response = FieldKit.httpClient.postJson(
                pathOrUrl = endpoint,
                jsonBody = payload,
                idempotencyKey = idempotencyKey,
            )
            parseTrailUploadOutcome(response.status, response.bodyText, points)
        } catch (e: KitError.SessionExpired) {
            UploadOutcome.RetryableFailure(e.message, statusCode = 401)
        } catch (e: KitError.Network) {
            UploadOutcome.RetryableFailure(e.message)
        } catch (e: KitError.Timeout) {
            UploadOutcome.RetryableFailure(e.message)
        } catch (e: KitError.RateLimited) {
            UploadOutcome.RetryableFailure(e.message, statusCode = 429, retryAfterSeconds = e.retryAfterSeconds?.toLong())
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
