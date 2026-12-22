package dev.rd.kit.forms.submit

import android.content.Context
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import dev.rd.kit.core.FieldKit

class SubmissionSyncWorker(
    appContext: Context,
    params: WorkerParameters,
) : CoroutineWorker(appContext, params) {
    override suspend fun doWork(): Result {
        if (!FieldKit.isInitialized) {
            return Result.retry()
        }
        val queue = SubmissionQueue.shared(applicationContext)
        return when (queue.flush(FieldKit.httpClient)) {
            is FlushResult.Done -> Result.success()
            is FlushResult.RetryNeeded -> Result.retry()
        }
    }
}
