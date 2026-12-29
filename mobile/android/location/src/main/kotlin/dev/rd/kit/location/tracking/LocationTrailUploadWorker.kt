package dev.rd.kit.location.tracking

import android.content.Context
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import dev.rd.kit.core.http.ApiPaths
import dev.rd.kit.location.TrackingPoint
import java.security.MessageDigest
import java.util.concurrent.TimeUnit

class LocationTrailUploadWorker(
    appContext: Context,
    params: WorkerParameters,
) : CoroutineWorker(appContext, params) {

    override suspend fun doWork(): Result {
        val endpoint = inputData.getString(KEY_ENDPOINT) ?: ApiPaths.LOCATION_TRAIL
        val batchSize = inputData.getInt(KEY_BATCH_SIZE, 20).coerceIn(1, MAX_SERVER_TRAIL_BATCH_SIZE)
        val ownerId = inputData.getString(KEY_OWNER_ID)?.takeIf { it.isNotBlank() }
        val store = TrackingController.storeOverride ?: LocationTrailStore(applicationContext)
        val uploader = TrackingController.uploaderOverride ?: KitHttpTrailUploader()

        return drainTrailBuffer(store, uploader, endpoint, batchSize, ownerId = ownerId)
    }

    companion object {
        const val KEY_ENDPOINT = "endpoint"
        const val KEY_BATCH_SIZE = "batch_size"
        const val KEY_OWNER_ID = "owner_id"
        private const val UNIQUE_WORK_NAME = "rd_kit_location_trail_upload"

        /** One queue per employee, so one employee's waiting points never hold up another's. */
        internal fun uniqueWorkName(ownerId: String?): String {
            if (ownerId == null) return UNIQUE_WORK_NAME
            val digest = MessageDigest.getInstance("SHA-256").digest(ownerId.toByteArray())
            return UNIQUE_WORK_NAME + "_" + digest.take(8).joinToString("") { "%02x".format(it) }
        }

        fun enqueue(
            context: Context,
            endpoint: String,
            batchSize: Int,
            ownerId: String? = null,
            policy: ExistingWorkPolicy = ExistingWorkPolicy.APPEND_OR_REPLACE,
        ) {
            val safeBatch = batchSize.coerceIn(1, MAX_SERVER_TRAIL_BATCH_SIZE)
            val constraints = Constraints.Builder()
                .setRequiredNetworkType(NetworkType.CONNECTED)
                .build()
            val data = if (ownerId != null) {
                workDataOf(
                    KEY_ENDPOINT to endpoint,
                    KEY_BATCH_SIZE to safeBatch,
                    KEY_OWNER_ID to ownerId,
                )
            } else {
                workDataOf(
                    KEY_ENDPOINT to endpoint,
                    KEY_BATCH_SIZE to safeBatch,
                )
            }
            val request = OneTimeWorkRequestBuilder<LocationTrailUploadWorker>()
                .setConstraints(constraints)
                .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
                .setInputData(data)
                .build()
            WorkManager.getInstance(context.applicationContext)
                .enqueueUniqueWork(uniqueWorkName(ownerId), policy, request)
        }
    }
}

internal suspend fun drainTrailBuffer(
    store: LocationTrailStore,
    uploader: LocationTrailUploader,
    endpoint: String,
    batchSize: Int,
    ownerId: String? = null,
    maxBatchLimit: Int = MAX_SERVER_TRAIL_BATCH_SIZE,
    onDroppedPoisonPoint: (Long) -> Unit = {},
): androidx.work.ListenableWorker.Result {
    val safeLimit = batchSize.coerceIn(1, maxBatchLimit.coerceAtLeast(1))
    while (true) {
        val rawBatch = if (ownerId != null) {
            store.peekBatchForOwner(safeLimit, ownerId)
        } else {
            store.peekBatch(safeLimit)
        }
        if (rawBatch.isEmpty()) return androidx.work.ListenableWorker.Result.success()

        // For employee-owned trails, never send mock points as real; drop them locally.
        val batch = if (ownerId != null) {
            val mocks = rawBatch.filter { it.isMock }
            if (mocks.isNotEmpty()) {
                store.removeSequences(mocks.mapTo(linkedSetOf()) { it.sequence }, ownerId)
                mocks.forEach { onDroppedPoisonPoint(it.sequence) }
            }
            val real = rawBatch.filterNot { it.isMock }
            if (real.isEmpty()) continue
            real
        } else {
            rawBatch
        }

        val outcome = uploadWithPoisonIsolation(
            store = store,
            uploader = uploader,
            endpoint = endpoint,
            ownerId = ownerId,
            batch = batch,
            onDroppedPoisonPoint = onDroppedPoisonPoint,
        )
        when (outcome) {
            is DrainBatchResult.AllDone -> continue
            is DrainBatchResult.Retry -> return androidx.work.ListenableWorker.Result.retry()
            is DrainBatchResult.OwnerSignedOut -> return androidx.work.ListenableWorker.Result.success()
            is DrainBatchResult.Failed -> return androidx.work.ListenableWorker.Result.failure()
        }
    }
}

private sealed interface DrainBatchResult {
    data object AllDone : DrainBatchResult
    data object Retry : DrainBatchResult
    data object Failed : DrainBatchResult
    data object OwnerSignedOut : DrainBatchResult
}

/**
 * Uploads a batch. If the server rejects a multi-point batch with [UploadOutcome.PermanentFailure]
 * (400/422/mocked 403), bisects the batch so a single malformed point is isolated and dropped
 * without blocking valid points forever.
 */
private suspend fun uploadWithPoisonIsolation(
    store: LocationTrailStore,
    uploader: LocationTrailUploader,
    endpoint: String,
    ownerId: String?,
    batch: List<TrackingPoint>,
    onDroppedPoisonPoint: (Long) -> Unit,
): DrainBatchResult {
    val outcome = uploader.uploadForOwner(endpoint, ownerId, batch)
    return when (outcome) {
        is UploadOutcome.Success -> {
            store.removeSequences(batch.mapTo(linkedSetOf()) { it.sequence }, ownerId)
            DrainBatchResult.AllDone
        }
        is UploadOutcome.Accepted -> {
            val removable = outcome.acknowledgedSequences + outcome.skippedSequences
            if (removable.isNotEmpty()) {
                store.removeSequences(removable, ownerId)
            }
            val batchSeqs = batch.mapTo(linkedSetOf()) { it.sequence }
            if (removable.containsAll(batchSeqs)) {
                DrainBatchResult.AllDone
            } else {
                DrainBatchResult.Retry
            }
        }
        is UploadOutcome.RetryableFailure -> DrainBatchResult.Retry
        is UploadOutcome.OwnerNotSignedIn -> DrainBatchResult.OwnerSignedOut
        is UploadOutcome.PermanentFailure -> {
            if (batch.size == 1) {
                if (ownerId != null) {
                    val poisonSeq = batch.single().sequence
                    store.removeSequences(setOf(poisonSeq), ownerId)
                    onDroppedPoisonPoint(poisonSeq)
                    DrainBatchResult.AllDone
                } else {
                    DrainBatchResult.Failed
                }
            } else {
                val mid = batch.size / 2
                val first = uploadWithPoisonIsolation(
                    store, uploader, endpoint, ownerId, batch.subList(0, mid), onDroppedPoisonPoint,
                )
                if (first != DrainBatchResult.AllDone) return first
                uploadWithPoisonIsolation(
                    store, uploader, endpoint, ownerId, batch.subList(mid, batch.size), onDroppedPoisonPoint,
                )
            }
        }
    }
}
