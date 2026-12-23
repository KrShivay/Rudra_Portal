package dev.rd.kit.forms.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import dev.rd.kit.core.FieldKit
import dev.rd.kit.core.KitEnvironment
import dev.rd.kit.core.config.JourneyConfig
import dev.rd.kit.forms.FormResult
import dev.rd.kit.forms.FormsKit
import dev.rd.kit.forms.FormsStrings
import dev.rd.kit.forms.attendance.AttendanceNextAction
import dev.rd.kit.forms.attendance.AttendanceRules
import dev.rd.kit.forms.attendance.AttendanceToday
import dev.rd.kit.forms.attendance.AttendanceTodayResult
import dev.rd.kit.ui.components.KitAlertBanner
import dev.rd.kit.ui.components.KitAlertSeverity
import dev.rd.kit.ui.components.KitButton
import dev.rd.kit.ui.components.KitCard
import dev.rd.kit.ui.components.KitCardVariant
import dev.rd.kit.ui.components.KitErrorState
import dev.rd.kit.ui.components.KitKeyValueList
import dev.rd.kit.ui.components.KitKeyValueRow
import dev.rd.kit.ui.theme.KitTheme

/** True when a submit target of [journey] posts to the attendance events route. */
internal fun isAttendanceJourney(journey: JourneyConfig): Boolean =
    journey.submitTargets.values.any { AttendanceRules.isAttendanceEndpoint(it.endpoint.removePrefix("bff:")) }

/**
 * Attendance journeys ask the server what is due today before the first step: the answer becomes the
 * `eventType` prefill (check in or check out). When both are done, no journey runs and the host gets
 * a [FormResult.Completed] with `duplicate = true`. Other journeys, and a host that already passes
 * `eventType`, go straight to [content].
 */
@Composable
internal fun AttendanceGate(
    journey: JourneyConfig,
    prefill: Map<String, Any?>,
    onResult: (FormResult) -> Unit,
    content: @Composable (Map<String, Any?>) -> Unit,
) {
    if (!isAttendanceJourney(journey) || prefill["eventType"] != null) {
        content(prefill)
        return
    }
    if (FieldKit.isInitialized && FieldKit.config.environment == KitEnvironment.SIMULATED) {
        content(prefill + ("eventType" to "check_in"))
        return
    }
    var result by remember(journey.id) { mutableStateOf<AttendanceTodayResult?>(null) }
    var tick by remember { mutableStateOf(0) }
    LaunchedEffect(journey.id, tick) {
        result = null
        result = FormsKit.attendanceToday()
    }
    when (val r = result) {
        null -> Box(Modifier.fillMaxSize()) {
            CircularProgressIndicator(
                color = KitTheme.colors.primary,
                modifier = Modifier.align(Alignment.Center).testTag("forms-loading"),
            )
        }
        is AttendanceTodayResult.Failure -> Box(Modifier.fillMaxSize()) {
            KitErrorState(
                title = FormsStrings.chrome("sdk.chrome.outcome.failedTitle", "Request failed"),
                message = r.message,
                retryLabel = FormsStrings.chrome("sdk.chrome.retry", "Try again"),
                onRetry = { tick++ },
                modifier = Modifier.align(Alignment.Center).testTag("forms-attendance-today-error"),
            )
        }
        is AttendanceTodayResult.Success -> when (r.today.nextAction) {
            AttendanceNextAction.COMPLETED -> AttendanceDoneContent(journey, r.today, onResult)
            AttendanceNextAction.CHECK_IN -> content(prefill + ("eventType" to "check_in"))
            AttendanceNextAction.CHECK_OUT -> content(prefill + ("eventType" to "check_out"))
        }
    }
}

@Composable
private fun AttendanceDoneContent(
    journey: JourneyConfig,
    today: AttendanceToday,
    onResult: (FormResult) -> Unit,
) {
    val inTime = AttendanceRules.formatTime(today.checkIn?.recordedAt)
    val outTime = AttendanceRules.formatTime(today.checkOut?.recordedAt)
    val message = FormsStrings.chrome(
        "sdk.attendance.doneToday",
        "You have already checked in and checked out today.",
    )
    Column(
        modifier = Modifier.fillMaxSize().padding(KitTheme.spacing.lg).testTag("forms-attendance-done"),
        verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
    ) {
        KitAlertBanner(
            severity = KitAlertSeverity.Success,
            message = message,
            title = FormsStrings.chrome("sdk.attendance.doneTitle", "Attendance already marked"),
        )
        KitCard(variant = KitCardVariant.Outlined) {
            KitKeyValueList(
                rows = listOfNotNull(
                    inTime?.let { KitKeyValueRow(FormsStrings.chrome("sdk.attendance.checkInTime", "Check-in"), it) },
                    outTime?.let { KitKeyValueRow(FormsStrings.chrome("sdk.attendance.checkOutTime", "Check-out"), it) },
                ),
            )
        }
        KitButton(
            label = FormsStrings.chrome("sdk.attendance.done", "Done"),
            onClick = {
                onResult(
                    FormResult.Completed(
                        journeyId = journey.id,
                        submissionRef = today.checkOut?.eventId,
                        message = message,
                        duplicate = true,
                        recordedAt = today.checkOut?.recordedAt,
                    ),
                )
            },
            modifier = Modifier.testTag("forms-attendance-done-button"),
        )
    }
}
