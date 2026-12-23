package dev.rd.kit.forms

import android.content.Context
import dev.rd.kit.core.FieldKit
import dev.rd.kit.core.PendingSubmission
import dev.rd.kit.forms.attendance.AttendanceApi
import dev.rd.kit.forms.attendance.AttendanceTodayResult
import dev.rd.kit.forms.submit.FlushResult
import dev.rd.kit.forms.submit.SubmissionQueue
import kotlinx.coroutines.flow.Flow

object FormsKit {
    const val MODULE = "forms"

    /**
     * Today's attendance status (IST day) from `GET /sdk/attendance/v1/today`: the next action
     * (check in, check out, completed) and the recorded check-in and check-out times.
     */
    suspend fun attendanceToday(): AttendanceTodayResult {
        if (!FieldKit.isInitialized) {
            return AttendanceTodayResult.Failure("NOT_INITIALIZED", "FieldKit is not initialized")
        }
        return AttendanceApi.today(FieldKit.httpClient)
    }

    fun pendingSubmissions(context: Context): Flow<List<PendingSubmission>> =
        SubmissionQueue.shared(context).pending

    suspend fun flushPendingSubmissions(context: Context): FlushResult? {
        if (!FieldKit.isInitialized) return null
        return SubmissionQueue.shared(context).flush(FieldKit.httpClient)
    }
}
