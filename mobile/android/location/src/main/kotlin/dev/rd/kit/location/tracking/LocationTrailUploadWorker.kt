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
import java.util.concurrent.TimeUnit

class LocationTrailUploadWorker(
    appContext: Context,
    params: WorkerParameters,
) : CoroutineWorker(appContext, params) {

    override suspend fun doWork(): Result {
        val endpoint = inputData.getString(KEY_ENDPOINT) ?: ApiPaths.LOCATION_TRAIL
        val batchSize = inputData.getInt(KEY_BATCH_SIZE, 20).coerceAtLeast(1)
        val store = TrackingController.storeOverride ?: LocationTrailStore(applicationContext)
        val uploader = TrackingController.uploaderOverride ?: KitHttpTrailUploader()

        return drainTrailBuffer(store, uploader, endpoint, batchSize)
    }

    companion object {
        const val KEY_ENDPOINT = "endpoint"
        const val KEY_BATCH_SIZE = "batch_size"
        private const val UNIQUE_WORK_NAME = "rd_kit_location_trail_upload"

        fun enqueue(context: Context, endpoint: String, batchSize: Int) {
            val constraints = Constraints.Builder()
                .setRequiredNetworkType(NetworkType.CONNECTED)
                .build()
            val request = OneTimeWorkRequestBuilder<LocationTrailUploadWorker>()
                .setConstraints(constraints)
                .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
                .setInputData(
                    workDataOf(
                        KEY_ENDPOINT to endpoint,
                        KEY_BATCH_SIZE to batchSize,
                    ),
                )
                .build()
            WorkManager.getInstance(context.applicationContext)
                .enqueueUniqueWork(UNIQUE_WORK_NAME, ExistingWorkPolicy.APPEND_OR_REPLACE, request)
        }
    }
}

internal suspend fun drainTrailBuffer(
    store: LocationTrailStore,
    uploader: LocationTrailUploader,
    endpoint: String,
    batchSize: Int,
): androidx.work.ListenableWorker.Result {
    while (true) {
        val batch = store.peekBatch(batchSize)
        if (batch.isEmpty()) return androidx.work.ListenableWorker.Result.success()
        when (uploader.upload(endpoint, batch)) {
            is UploadOutcome.Success -> {
                store.acknowledgeUpTo(batch.last().sequence)
            }
            is UploadOutcome.RetryableFailure -> {
                return androidx.work.ListenableWorker.Result.retry()
            }
            is UploadOutcome.PermanentFailure -> {
                return androidx.work.ListenableWorker.Result.failure()
            }
        }
    }
}
