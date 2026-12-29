package com.application.rdsales

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.LocationOn
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import com.application.rdsales.api.generated.FieldAttendanceDayResponsePunchesItemEventType
import dev.rd.kit.camera.CameraLens
import dev.rd.kit.camera.CaptureContract
import dev.rd.kit.camera.CaptureMode
import dev.rd.kit.camera.CaptureRequest
import dev.rd.kit.camera.CaptureResult
import dev.rd.kit.ui.components.KitAlertBanner
import dev.rd.kit.ui.components.KitAlertSeverity
import dev.rd.kit.ui.components.KitButton
import dev.rd.kit.ui.components.KitButtonSize
import dev.rd.kit.ui.components.KitButtonVariant
import dev.rd.kit.ui.components.KitCard
import dev.rd.kit.ui.components.KitErrorState
import dev.rd.kit.ui.components.KitModalDialog
import dev.rd.kit.ui.components.KitStatus
import dev.rd.kit.ui.components.KitStatusPill
import dev.rd.kit.ui.components.KitTopAppBar
import dev.rd.kit.ui.theme.KitTheme

@Composable
fun SalesAttendanceRoute(
    vm: SalesAttendanceViewModel,
    strings: SalesMessageSet,
    onBack: () -> Unit,
) {
    val state by vm.state.collectAsState()
    val context = LocalContext.current
    var pendingEventType by remember { mutableStateOf("check_in") }

    val cameraLauncher = rememberLauncherForActivityResult(CaptureContract()) { result ->
        when (result) {
            is CaptureResult.Success -> {
                val file = result.files.firstOrNull() ?: return@rememberLauncherForActivityResult
                vm.submitCapturedPunch(
                    eventType = pendingEventType,
                    selfiePath = file.path,
                    mimeType = file.mimeType,
                    livenessPassed = result.metadata.livenessPassed == true,
                )
            }
            is CaptureResult.PermissionDenied -> vm.onCameraPermissionDenied()
            is CaptureResult.Failed -> {
                if (result.code != "CANCELLED") vm.onCameraCaptureFailed()
            }
            CaptureResult.Cancelled -> Unit
        }
    }

    fun launchSelfieCamera(eventType: String) {
        pendingEventType = eventType
        cameraLauncher.launch(
            CaptureRequest(
                mode = CaptureMode.LIVENESS,
                lens = CameraLens.FRONT,
                allowGallery = false,
            ),
        )
    }

    val notificationPermissionLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission(),
    ) { granted ->
        vm.setNotificationDenied(!granted)
        launchSelfieCamera(pendingEventType)
    }

    fun continueAfterLocationPermission(eventType: String) {
        pendingEventType = eventType
        if (eventType == "check_in" && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val granted = ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.POST_NOTIFICATIONS,
            ) == PackageManager.PERMISSION_GRANTED
            if (!granted) {
                notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
                return
            }
            vm.setNotificationDenied(false)
        }
        launchSelfieCamera(eventType)
    }

    val locationPermissionLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions(),
    ) { result ->
        val granted = result[Manifest.permission.ACCESS_FINE_LOCATION] == true ||
            result[Manifest.permission.ACCESS_COARSE_LOCATION] == true
        if (granted) {
            vm.onLocationPermissionGranted()
            continueAfterLocationPermission(pendingEventType)
        } else {
            vm.onLocationPermissionDenied()
        }
    }

    fun startPunchFlow(eventType: String) {
        if (state.pendingPunch != null || state.today == null || state.isBusy) return
        pendingEventType = eventType
        if (eventType == "check_in" && vm.needsDisclosureForPunchIn()) {
            vm.openDisclosure()
            return
        }
        val hasLocation = ContextCompat.checkSelfPermission(
            context,
            Manifest.permission.ACCESS_FINE_LOCATION,
        ) == PackageManager.PERMISSION_GRANTED ||
            ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.ACCESS_COARSE_LOCATION,
            ) == PackageManager.PERMISSION_GRANTED
        if (!hasLocation) {
            locationPermissionLauncher.launch(
                arrayOf(
                    Manifest.permission.ACCESS_FINE_LOCATION,
                    Manifest.permission.ACCESS_COARSE_LOCATION,
                ),
            )
            return
        }
        continueAfterLocationPermission(eventType)
    }

    LaunchedEffect(vm) {
        vm.loadDay()
    }

    val loadedToday = state.today
    if (state.showDisclosure && loadedToday != null) {
        val intervalMinutes = loadedToday.trackingIntervalMinutes.toInt()
        val endTime = SalesDateTime.formatTime24To12(loadedToday.trackingEndTime)
            ?: loadedToday.trackingEndTime
        SalesTrackingDisclosureScreen(
            strings = strings.attendance,
            intervalMinutes = intervalMinutes,
            endTimeDisplay = endTime,
            onAccept = {
                vm.acceptDisclosure()
                val hasLocation = ContextCompat.checkSelfPermission(
                    context,
                    Manifest.permission.ACCESS_FINE_LOCATION,
                ) == PackageManager.PERMISSION_GRANTED ||
                    ContextCompat.checkSelfPermission(
                        context,
                        Manifest.permission.ACCESS_COARSE_LOCATION,
                    ) == PackageManager.PERMISSION_GRANTED
                if (!hasLocation) {
                    locationPermissionLauncher.launch(
                        arrayOf(
                            Manifest.permission.ACCESS_FINE_LOCATION,
                            Manifest.permission.ACCESS_COARSE_LOCATION,
                        ),
                    )
                } else {
                    continueAfterLocationPermission(pendingEventType)
                }
            },
            onDecline = { vm.declineDisclosure() },
        )
        return
    }

    SalesAttendanceScreen(
        state = state,
        strings = strings,
        onBack = onBack,
        onRefresh = { vm.loadDay() },
        onPunchClick = { startPunchFlow(vm.nextEventType()) },
        onRetryPending = { vm.retryPendingPunch() },
        onDiscardPending = { vm.discardPendingPunch() },
        onOpenSettings = {
            val intent = Intent(
                Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                Uri.fromParts("package", context.packageName, null),
            )
            runCatching { context.startActivity(intent) }
        },
        onDismissError = { vm.dismissError() },
        onDismissNotice = { vm.dismissNotice() },
    )
}

@Composable
fun SalesAttendanceScreen(
    state: SalesAttendanceUiState,
    strings: SalesMessageSet,
    onBack: () -> Unit,
    onRefresh: () -> Unit,
    onPunchClick: () -> Unit,
    onRetryPending: () -> Unit,
    onDiscardPending: () -> Unit,
    onOpenSettings: () -> Unit = {},
    onDismissError: () -> Unit,
    onDismissNotice: () -> Unit,
) {
    val att = strings.attendance
    val colors = KitTheme.colors
    val today = state.today

    BackHandler(enabled = !state.isBusy, onBack = onBack)

    Scaffold(
        modifier = Modifier
            .fillMaxSize()
            .safeDrawingPadding()
            .testTag("sales-attendance-screen"),
        containerColor = colors.background,
        topBar = {
            KitTopAppBar(
                title = att.title,
                onBack = if (!state.isBusy) onBack else null,
                backContentDescription = att.back,
                actions = {
                    IconButton(
                        onClick = onRefresh,
                        enabled = !state.isBusy && !state.isRefreshing,
                        modifier = Modifier
                            .defaultMinSize(minWidth = 48.dp, minHeight = 48.dp)
                            .testTag("sales-attendance-refresh"),
                    ) {
                        Icon(Icons.Filled.Refresh, contentDescription = att.refresh)
                    }
                },
                modifier = Modifier.testTag("sales-attendance-top-bar"),
            )
        },
    ) { innerPadding ->
        Box(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
                .padding(horizontal = 16.dp, vertical = 12.dp),
        ) {
            when {
                state.isLoading -> {
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .testTag("sales-attendance-loading"),
                        contentAlignment = Alignment.Center,
                    ) {
                        Column(
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            CircularProgressIndicator()
                            Text(att.loading, style = KitTheme.type.body, color = colors.textSecondary)
                        }
                    }
                }

                state.loadError != null && today == null -> {
                    KitErrorState(
                        title = att.loadFailed,
                        message = state.loadError,
                        retryLabel = strings.retryButton,
                        onRetry = onRefresh,
                        modifier = Modifier.testTag("sales-attendance-error"),
                    )
                }

                today != null -> {
                    val lastPunch = today.punches.lastOrNull()
                    val firstInTime = today.punches
                        .firstOrNull { it.eventType == FieldAttendanceDayResponsePunchesItemEventType.CHECK_IN }
                        ?.let { SalesDateTime.formatIstTime(it.recordedAt) }
                    val lastInTime = today.punches
                        .lastOrNull { it.eventType == FieldAttendanceDayResponsePunchesItemEventType.CHECK_IN }
                        ?.let { SalesDateTime.formatIstTime(it.recordedAt) }

                    val statusText = when {
                        today.open -> att.statePunchedInSince(lastInTime ?: firstInTime ?: "—")
                        lastPunch?.eventType == FieldAttendanceDayResponsePunchesItemEventType.CHECK_OUT -> att.statePunchedOut
                        else -> att.stateNotPunchedIn
                    }
                    val statusPillKind = when {
                        today.open -> KitStatus.Success
                        lastPunch != null -> KitStatus.Neutral
                        else -> KitStatus.Pending
                    }

                    val trackingEndDisplay = SalesDateTime.formatIstTime(today.trackingEndsAt)
                        ?: SalesDateTime.formatTime24To12(today.trackingEndTime)
                        ?: today.trackingEndTime
                    val trackingText = when {
                        today.shouldTrack -> att.trackingUntil(trackingEndDisplay)
                        today.open -> att.notTrackingAfterEndTime(trackingEndDisplay)
                        lastPunch != null -> att.notTrackingPunchedOut
                        else -> att.notTrackingNotPunchedIn
                    }

                    Column(
                        modifier = Modifier
                            .fillMaxSize()
                            .verticalScroll(rememberScrollState()),
                        verticalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        if (state.yesterdayOpen && state.yesterdayDate != null) {
                            KitAlertBanner(
                                severity = KitAlertSeverity.Warning,
                                message = att.yesterdayNoPunchOut(
                                    SalesDateTime.formatDisplayDate(state.yesterdayDate) ?: state.yesterdayDate,
                                ),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .testTag("sales-attendance-yesterday-warning"),
                            )
                        }

                        if (state.locationPermissionDenied) {
                            KitAlertBanner(
                                severity = KitAlertSeverity.Warning,
                                message = att.locationPermissionDeniedMessage,
                                actionLabel = att.openSettingsButton,
                                onAction = onOpenSettings,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .testTag("sales-attendance-location-denied"),
                            )
                        }

                        if (state.notificationDenied) {
                            KitAlertBanner(
                                severity = KitAlertSeverity.Info,
                                message = strings.notificationHiddenHint,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .testTag("sales-attendance-notification-hint"),
                            )
                        }

                        if (state.noticeMessage != null) {
                            KitAlertBanner(
                                severity = KitAlertSeverity.Success,
                                message = state.noticeMessage,
                                actionLabel = strings.okButton,
                                onAction = onDismissNotice,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .testTag("sales-attendance-notice"),
                            )
                        }

                        state.pendingPunch?.let { pending ->
                            KitCard(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .testTag("sales-attendance-pending-card"),
                            ) {
                                Column(
                                    modifier = Modifier.padding(16.dp),
                                    verticalArrangement = Arrangement.spacedBy(8.dp),
                                ) {
                                    Text(
                                        text = att.pendingPunchTitle,
                                        style = KitTheme.type.sectionTitle,
                                        color = colors.textPrimary,
                                    )
                                    Text(
                                        text = if (state.pendingPunchExpired) {
                                            att.pendingPunchExpiredMessage
                                        } else {
                                            att.pendingPunchMessage
                                        },
                                        style = KitTheme.type.body,
                                        color = colors.textSecondary,
                                    )
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                                    ) {
                                        if (!state.pendingPunchExpired) {
                                            KitButton(
                                                label = att.retryPendingPunch,
                                                onClick = onRetryPending,
                                                enabled = !state.isBusy,
                                                loading = state.isBusy,
                                                variant = KitButtonVariant.Primary,
                                                modifier = Modifier
                                                    .weight(1f)
                                                    .defaultMinSize(minHeight = 48.dp)
                                                    .testTag("sales-attendance-pending-retry"),
                                            )
                                        }
                                        KitButton(
                                            label = att.discardPendingPunch,
                                            onClick = onDiscardPending,
                                            enabled = !state.isBusy,
                                            variant = KitButtonVariant.Secondary,
                                            modifier = Modifier
                                                .weight(1f)
                                                .defaultMinSize(minHeight = 48.dp)
                                                .testTag("sales-attendance-pending-discard"),
                                        )
                                    }
                                }
                            }
                        }

                        KitCard(
                            modifier = Modifier
                                .fillMaxWidth()
                                .testTag("sales-attendance-status-card"),
                        ) {
                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(16.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                KitStatusPill(
                                    status = statusPillKind,
                                    label = statusText,
                                    modifier = Modifier.testTag("sales-attendance-state-pill"),
                                )
                                Text(
                                    text = trackingText,
                                    style = KitTheme.type.body,
                                    color = colors.textSecondary,
                                    modifier = Modifier.testTag("sales-attendance-tracking-text"),
                                )
                                Text(
                                    text = att.punchNeedsNetwork,
                                    style = KitTheme.type.caption,
                                    color = colors.textSecondary,
                                )
                            }
                        }

                        if (state.isBusy) {
                            KitCard(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .testTag("sales-attendance-busy"),
                            ) {
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(16.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                                ) {
                                    CircularProgressIndicator(modifier = Modifier.size(20.dp))
                                    Text(
                                        text = if (state.busyPhase == AttendanceBusyPhase.UPLOADING_SELFIE) {
                                            att.uploadingSelfie
                                        } else {
                                            att.submittingPunch
                                        },
                                        style = KitTheme.type.body,
                                        color = colors.textPrimary,
                                    )
                                }
                            }
                        }

                        KitButton(
                            label = if (today.open) att.punchOutButton else att.punchInButton,
                            onClick = onPunchClick,
                            enabled = !state.isBusy && state.pendingPunch == null,
                            loading = state.isBusy,
                            variant = KitButtonVariant.Primary,
                            size = KitButtonSize.Lg,
                            modifier = Modifier
                                .fillMaxWidth()
                                .defaultMinSize(minHeight = 48.dp)
                                .testTag(if (today.open) "sales-attendance-punch-out" else "sales-attendance-punch-in"),
                        )

                        KitCard(
                            modifier = Modifier
                                .fillMaxWidth()
                                .testTag("sales-attendance-punches-card"),
                        ) {
                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(16.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                Text(
                                    text = att.todayPunchesHeading,
                                    style = KitTheme.type.sectionTitle,
                                    color = colors.textPrimary,
                                )
                                if (today.punches.isEmpty()) {
                                    Text(
                                        text = att.noPunchesToday,
                                        style = KitTheme.type.body,
                                        color = colors.textSecondary,
                                        modifier = Modifier.testTag("sales-attendance-punches-empty"),
                                    )
                                } else {
                                    today.punches.forEachIndexed { idx, punch ->
                                        val isCheckIn = punch.eventType == FieldAttendanceDayResponsePunchesItemEventType.CHECK_IN
                                        Row(
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .testTag("sales-attendance-punch-row-$idx"),
                                            horizontalArrangement = Arrangement.SpaceBetween,
                                            verticalAlignment = Alignment.CenterVertically,
                                        ) {
                                            Text(
                                                text = if (isCheckIn) att.punchInLabel else att.punchOutLabel,
                                                style = KitTheme.type.body,
                                                color = colors.textPrimary,
                                            )
                                            Text(
                                                text = SalesDateTime.formatIstTime(punch.recordedAt) ?: punch.recordedAt,
                                                style = KitTheme.type.bodyMedium,
                                                color = colors.textSecondary,
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    if (state.errorMessage != null) {
        KitModalDialog(
            title = state.errorTitle ?: att.punchFailedTitle,
            onDismissRequest = onDismissError,
            confirmLabel = strings.okButton,
            onConfirm = onDismissError,
            dismissible = true,
            modifier = Modifier.testTag("sales-attendance-error-dialog"),
        ) {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(
                    text = state.errorMessage,
                    style = KitTheme.type.body,
                    color = colors.textPrimary,
                )
                state.errorRequestId?.let { ref ->
                    Text(
                        text = "${strings.requestIdPrefix} $ref",
                        style = KitTheme.type.caption,
                        color = colors.textSecondary,
                    )
                }
            }
        }
    }
}

@Composable
fun SalesTrackingDisclosureScreen(
    strings: SalesAttendanceStrings,
    intervalMinutes: Int,
    endTimeDisplay: String,
    onAccept: () -> Unit,
    onDecline: () -> Unit,
) {
    BackHandler(onBack = onDecline)
    val colors = KitTheme.colors
    val spacing = KitTheme.spacing

    Surface(
        modifier = Modifier
            .fillMaxSize()
            .testTag("sales-attendance-disclosure"),
        color = colors.background,
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .safeDrawingPadding()
                .padding(spacing.lg)
                .verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.SpaceBetween,
        ) {
            Column(verticalArrangement = Arrangement.spacedBy(spacing.md)) {
                Spacer(Modifier.height(spacing.sm))
                Icon(
                    imageVector = Icons.Filled.LocationOn,
                    contentDescription = null,
                    tint = colors.primary,
                    modifier = Modifier.size(40.dp),
                )
                Text(
                    text = strings.disclosureTitle,
                    style = KitTheme.type.pageTitle,
                    color = colors.textPrimary,
                    modifier = Modifier
                        .semantics { heading() }
                        .testTag("sales-attendance-disclosure-title"),
                )
                DisclosureItem(strings.disclosureWhatCollectedLabel, strings.disclosureWhatCollectedBody)
                DisclosureItem(strings.disclosureWhyLabel, strings.disclosureWhyBody)
                DisclosureItem(strings.disclosureFrequencyLabel, strings.disclosureFrequencyBody(intervalMinutes))
                DisclosureItem(strings.disclosureUntilLabel, strings.disclosureUntilBody(endTimeDisplay))
                DisclosureItem(strings.disclosureWhoSeesLabel, strings.disclosureWhoSeesBody)
                DisclosureItem(strings.disclosureHowToDeclineLabel, strings.disclosureHowToDeclineBody)
                Text(
                    text = strings.disclosureNoBackgroundNote,
                    style = KitTheme.type.caption,
                    color = colors.textSecondary,
                )
            }
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(top = spacing.lg),
                verticalArrangement = Arrangement.spacedBy(spacing.sm),
            ) {
                KitButton(
                    label = strings.disclosureYes,
                    onClick = onAccept,
                    variant = KitButtonVariant.Primary,
                    size = KitButtonSize.Lg,
                    modifier = Modifier
                        .fillMaxWidth()
                        .defaultMinSize(minHeight = 48.dp)
                        .testTag("sales-attendance-disclosure-yes"),
                )
                KitButton(
                    label = strings.disclosureNo,
                    onClick = onDecline,
                    variant = KitButtonVariant.Outline,
                    size = KitButtonSize.Lg,
                    modifier = Modifier
                        .fillMaxWidth()
                        .defaultMinSize(minHeight = 48.dp)
                        .testTag("sales-attendance-disclosure-no"),
                )
            }
        }
    }
}

@Composable
private fun DisclosureItem(label: String, body: String) {
    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Text(
            text = label,
            style = KitTheme.type.sectionTitle,
            color = KitTheme.colors.textPrimary,
        )
        Text(
            text = body,
            style = KitTheme.type.body,
            color = KitTheme.colors.textSecondary,
        )
    }
}
