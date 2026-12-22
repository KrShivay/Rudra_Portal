package dev.rd.kit.forms

import android.content.Context
import dev.rd.kit.core.FieldKit
import dev.rd.kit.core.PendingSubmission
import dev.rd.kit.forms.submit.FlushResult
import dev.rd.kit.forms.submit.SubmissionQueue
import kotlinx.coroutines.flow.Flow

object FormsKit {
    const val MODULE = "forms"

    fun pendingSubmissions(context: Context): Flow<List<PendingSubmission>> =
        SubmissionQueue.shared(context).pending

    suspend fun flushPendingSubmissions(context: Context): FlushResult? {
        if (!FieldKit.isInitialized) return null
        return SubmissionQueue.shared(context).flush(FieldKit.httpClient)
    }
}
