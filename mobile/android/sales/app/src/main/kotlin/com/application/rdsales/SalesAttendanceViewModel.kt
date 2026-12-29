package com.application.rdsales

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.application.rdsales.api.generated.FieldAttendanceDayResponse
import com.application.rdsales.api.generated.FieldAttendanceDayResponsePunchesItemEventType
import dev.rd.kit.core.http.GeoFix
import dev.rd.session.SessionAuthException
import java.io.File
import java.util.UUID
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

enum class AttendanceBusyPhase { IDLE, LOADING_DAY, UPLOADING_SELFIE, SUBMITTING_PUNCH }

data class SalesAttendanceUiState(
    val isLoading: Boolean = true,
    val isRefreshing: Boolean = false,
    val busyPhase: AttendanceBusyPhase = AttendanceBusyPhase.IDLE,
    val today: FieldAttendanceDayResponse? = null,
    val yesterdayDate: String? = null,
    val yesterdayOpen: Boolean = false,
    val pendingPunch: PendingPunch? = null,
    val pendingPunchExpired: Boolean = false,
    val showDisclosure: Boolean = false,
    val notificationDenied: Boolean = false,
    val locationPermissionDenied: Boolean = false,
    val errorTitle: String? = null,
    val errorMessage: String? = null,
    val errorRequestId: String? = null,
    val noticeMessage: String? = null,
    val loadError: String? = null,
) {
    val isBusy: Boolean get() = busyPhase == AttendanceBusyPhase.UPLOADING_SELFIE || busyPhase == AttendanceBusyPhase.SUBMITTING_PUNCH
}

class SalesAttendanceViewModel(
    private val employeeId: String,
    private val api: SalesAttendanceApi,
    private val authHeadersProvider: suspend () -> Map<String, String>?,
    private val sdkSessions: SalesSdkSessionManager,
    private val pendingStore: PendingPunchStore,
    private val mediaStore: SalesEncryptedMediaStore,
    private val disclosureStore: TrackingDisclosureStore,
    private val onPunchTracking: (PunchTrackingInput) -> Unit,
    private val onSessionExpired: (SessionAuthException?) -> Unit = {},
    private val geoProvider: suspend () -> GeoFix?,
    private val readPlainFile: (String) -> ByteArray? = { path ->
        runCatching { File(path).takeIf { it.isFile }?.readBytes() }.getOrNull()
    },
    private val deletePlainFile: (String) -> Unit = { path ->
        runCatching { File(path).takeIf { it.exists() }?.delete() }
    },
    private val langProvider: () -> String = { "en" },
    private val clock: () -> Long = System::currentTimeMillis,
    private val newIdempotencyKey: () -> String = { UUID.randomUUID().toString() },
) : ViewModel() {
    private val mutableState = MutableStateFlow(initialState())
    val state: StateFlow<SalesAttendanceUiState> = mutableState.asStateFlow()

    private fun initialState(): SalesAttendanceUiState {
        val pending = pendingStore.get(employeeId)
        val expired = pending != null && pending.eventDate < SalesDateTime.istDateString(clock())
        return SalesAttendanceUiState(pendingPunch = pending, pendingPunchExpired = expired)
    }

    private fun s(): SalesAttendanceStrings = SalesStrings.forLang(langProvider()).attendance
    private fun all(): SalesMessageSet = SalesStrings.forLang(langProvider())

    fun loadDay() {
        viewModelScope.launch {
            val prev = mutableState.value
            val pendingNow = pendingStore.get(employeeId)
            val expiredNow = pendingNow != null && pendingNow.eventDate < SalesDateTime.istDateString(clock())
            mutableState.value = prev.copy(
                isLoading = prev.today == null,
                isRefreshing = prev.today != null,
                busyPhase = if (prev.isBusy) prev.busyPhase else AttendanceBusyPhase.LOADING_DAY,
                loadError = null,
                pendingPunch = pendingNow,
                pendingPunchExpired = expiredNow,
            )
            try {
                val headers = authHeadersProvider() ?: run {
                    mutableState.value = mutableState.value.copy(
                        isLoading = false,
                        isRefreshing = false,
                        busyPhase = if (mutableState.value.isBusy) mutableState.value.busyPhase else AttendanceBusyPhase.IDLE,
                        loadError = all().sessionExpiredMessage,
                    )
                    onSessionExpired(null)
                    return@launch
                }
                val today = api.getDay(headers, date = null)
                val yesterdayDate = SalesDateTime.yesterdayIstDateString(clock())
                val yesterday = runCatching { api.getDay(headers, date = yesterdayDate) }.getOrNull()
                val refreshedPending = pendingStore.get(employeeId)
                val refreshedExpired = refreshedPending != null && refreshedPending.eventDate < SalesDateTime.istDateString(clock())
                mutableState.value = mutableState.value.copy(
                    isLoading = false,
                    isRefreshing = false,
                    busyPhase = if (mutableState.value.isBusy) mutableState.value.busyPhase else AttendanceBusyPhase.IDLE,
                    today = today,
                    yesterdayDate = yesterdayDate,
                    yesterdayOpen = yesterday?.open == true,
                    pendingPunch = refreshedPending,
                    pendingPunchExpired = refreshedExpired,
                    loadError = null,
                )
            } catch (error: SessionAuthException) {
                if (error.isSessionExpired) {
                    mutableState.value = mutableState.value.copy(
                        isLoading = false,
                        isRefreshing = false,
                        busyPhase = if (mutableState.value.isBusy) mutableState.value.busyPhase else AttendanceBusyPhase.IDLE,
                    )
                    onSessionExpired(error)
                } else {
                    mutableState.value = mutableState.value.copy(
                        isLoading = false,
                        isRefreshing = false,
                        busyPhase = if (mutableState.value.isBusy) mutableState.value.busyPhase else AttendanceBusyPhase.IDLE,
                        loadError = if (error.status == null) all().noNetworkMessage else s().loadFailed,
                    )
                }
            } catch (_: Exception) {
                mutableState.value = mutableState.value.copy(
                    isLoading = false,
                    isRefreshing = false,
                    busyPhase = if (mutableState.value.isBusy) mutableState.value.busyPhase else AttendanceBusyPhase.IDLE,
                    loadError = all().noNetworkMessage,
                )
            }
        }
    }

    /** Returns true if disclosure must be shown before starting a punch-in. */
    fun needsDisclosureForPunchIn(): Boolean = !disclosureStore.isAccepted(employeeId)

    /** Never open disclosure before the server day answer is loaded (no invented values). */
    fun openDisclosure(): Boolean {
        if (mutableState.value.today == null) return false
        mutableState.value = mutableState.value.copy(showDisclosure = true, noticeMessage = null)
        return true
    }

    fun acceptDisclosure() {
        disclosureStore.setAccepted(employeeId)
        mutableState.value = mutableState.value.copy(showDisclosure = false)
    }

    fun declineDisclosure() {
        mutableState.value = mutableState.value.copy(
            showDisclosure = false,
            noticeMessage = s().disclosureDeclinedMessage,
        )
    }

    fun setNotificationDenied(denied: Boolean) {
        mutableState.value = mutableState.value.copy(notificationDenied = denied)
    }

    fun onLocationPermissionDenied() {
        mutableState.value = mutableState.value.copy(locationPermissionDenied = true)
    }

    fun onLocationPermissionGranted() {
        mutableState.value = mutableState.value.copy(locationPermissionDenied = false)
    }

    fun onCameraPermissionDenied() {
        mutableState.value = mutableState.value.copy(
            errorTitle = s().punchFailedTitle,
            errorMessage = s().cameraPermissionDenied,
            errorRequestId = null,
        )
    }

    fun onCameraCaptureFailed() {
        mutableState.value = mutableState.value.copy(
            errorTitle = s().punchFailedTitle,
            errorMessage = s().cameraCaptureFailed,
            errorRequestId = null,
        )
    }

    fun dismissError() {
        mutableState.value = mutableState.value.copy(errorTitle = null, errorMessage = null, errorRequestId = null)
    }

    fun dismissNotice() {
        mutableState.value = mutableState.value.copy(noticeMessage = null)
    }

    fun discardPendingPunch() {
        if (mutableState.value.isBusy) return
        pendingStore.clear(employeeId, deleteSelfie = true)
        mutableState.value = mutableState.value.copy(
            pendingPunch = null,
            pendingPunchExpired = false,
            noticeMessage = null,
        )
    }

    /**
     * Records a new punch attempt after liveness selfie capture.
     * - Sets busy synchronously before launching to block double taps.
     * - Refuses to start if a pending punch already exists.
     * - Encrypts selfie bytes into [mediaStore] and immediately deletes the plain camera file.
     * - Does NOT persist coordinates; a fresh fix is acquired on every attempt/retry.
     */
    fun submitCapturedPunch(
        eventType: String,
        selfiePath: String,
        mimeType: String,
        livenessPassed: Boolean,
    ) {
        if (mutableState.value.isBusy || pendingStore.get(employeeId) != null) {
            deletePlainFile(selfiePath)
            return
        }
        if (!livenessPassed) {
            deletePlainFile(selfiePath)
            mutableState.value = mutableState.value.copy(
                errorTitle = s().punchFailedTitle,
                errorMessage = s().livenessRequired,
                errorRequestId = null,
            )
            return
        }
        // Set busy synchronously before any suspending work to prevent double taps.
        mutableState.value = mutableState.value.copy(busyPhase = AttendanceBusyPhase.SUBMITTING_PUNCH)
        val mediaKey = mediaStore.ingestAndDeleteFile(
            employeeId = employeeId,
            sourcePath = selfiePath,
            readFile = readPlainFile,
            deleteFile = deletePlainFile,
        )
        if (mediaKey == null) {
            mutableState.value = mutableState.value.copy(
                busyPhase = AttendanceBusyPhase.IDLE,
                errorTitle = s().punchFailedTitle,
                errorMessage = s().selfieUploadFailed,
                errorRequestId = null,
            )
            return
        }
        val nowMs = clock()
        val pending = PendingPunch(
            employeeId = employeeId,
            eventType = eventType,
            eventDate = SalesDateTime.istDateString(nowMs),
            idempotencyKey = newIdempotencyKey(),
            selfieMediaKey = mediaKey,
            mimeType = mimeType,
            livenessPassed = true,
            uploadedFileRef = null,
            createdAtMs = nowMs,
        )
        pendingStore.save(pending)
        mutableState.value = mutableState.value.copy(
            pendingPunch = pending,
            pendingPunchExpired = false,
        )
        viewModelScope.launch {
            executePendingPunch(pending)
        }
    }

    /** Retries the persisted pending punch using the exact same Idempotency-Key and a fresh geo fix. */
    fun retryPendingPunch() {
        if (mutableState.value.isBusy) return
        val pending = pendingStore.get(employeeId) ?: run {
            mutableState.value = mutableState.value.copy(pendingPunch = null, pendingPunchExpired = false)
            return
        }
        if (pending.eventDate < SalesDateTime.istDateString(clock())) {
            mutableState.value = mutableState.value.copy(
                pendingPunch = pending,
                pendingPunchExpired = true,
                errorTitle = s().punchFailedTitle,
                errorMessage = s().pendingPunchExpiredMessage,
                errorRequestId = null,
            )
            return
        }
        // Set busy synchronously before launching to block double taps.
        mutableState.value = mutableState.value.copy(busyPhase = AttendanceBusyPhase.SUBMITTING_PUNCH)
        viewModelScope.launch {
            executePendingPunch(pending)
        }
    }

    private suspend fun executePendingPunch(initial: PendingPunch) {
        var current = initial
        // Always check IST day before sending.
        if (current.eventDate < SalesDateTime.istDateString(clock())) {
            mutableState.value = mutableState.value.copy(
                busyPhase = AttendanceBusyPhase.IDLE,
                pendingPunch = current,
                pendingPunchExpired = true,
                errorTitle = s().punchFailedTitle,
                errorMessage = s().pendingPunchExpiredMessage,
                errorRequestId = null,
            )
            return
        }

        // Always take a fresh fix on every attempt; keep pending punch if missing or mocked.
        val fix = geoProvider()
        if (fix == null) {
            mutableState.value = mutableState.value.copy(
                busyPhase = AttendanceBusyPhase.IDLE,
                pendingPunch = current,
                errorTitle = s().punchFailedTitle,
                errorMessage = s().locationStaleError,
                errorRequestId = null,
            )
            return
        }
        if (fix.mock) {
            mutableState.value = mutableState.value.copy(
                busyPhase = AttendanceBusyPhase.IDLE,
                pendingPunch = current,
                errorTitle = s().punchFailedTitle,
                errorMessage = s().locationMockedError,
                errorRequestId = null,
            )
            return
        }

        var sdkSession = sdkSessions.getOrMintSession(employeeId, forceRefresh = false)
        if (sdkSession == null) {
            mutableState.value = mutableState.value.copy(
                busyPhase = AttendanceBusyPhase.IDLE,
                pendingPunch = current,
                errorTitle = s().punchFailedTitle,
                errorMessage = s().sdkSessionFailed,
                errorRequestId = null,
            )
            return
        }

        // 1. Upload selfie from encrypted store if not yet uploaded in an earlier attempt.
        val fileRef = if (!current.uploadedFileRef.isNullOrBlank()) {
            current.uploadedFileRef!!
        } else {
            mutableState.value = mutableState.value.copy(busyPhase = AttendanceBusyPhase.UPLOADING_SELFIE)
            val bytes = mediaStore.getBytes(employeeId, current.selfieMediaKey)
            if (bytes == null || bytes.isEmpty()) {
                pendingStore.clear(employeeId, deleteSelfie = true)
                mutableState.value = mutableState.value.copy(
                    busyPhase = AttendanceBusyPhase.IDLE,
                    pendingPunch = null,
                    pendingPunchExpired = false,
                    errorTitle = s().punchFailedTitle,
                    errorMessage = s().selfieUploadFailed,
                    errorRequestId = null,
                )
                return
            }
            val uploaded = try {
                api.uploadSdkFile(sdkSession.token, bytes, current.mimeType)
            } catch (error: SessionAuthException) {
                if (error.status == 401) {
                    sdkSessions.clear()
                    sdkSession = sdkSessions.getOrMintSession(employeeId, forceRefresh = true)
                    if (sdkSession != null) {
                        runCatching { api.uploadSdkFile(sdkSession!!.token, bytes, current.mimeType) }.getOrNull()
                    } else null
                } else null
            } catch (_: Exception) {
                null
            }
            if (uploaded == null) {
                mutableState.value = mutableState.value.copy(
                    busyPhase = AttendanceBusyPhase.IDLE,
                    pendingPunch = current,
                    errorTitle = s().punchFailedTitle,
                    errorMessage = s().selfieUploadFailed,
                    errorRequestId = null,
                )
                return
            }
            current = current.copy(uploadedFileRef = uploaded.fileRef)
            pendingStore.save(current)
            mutableState.value = mutableState.value.copy(pendingPunch = current)
            uploaded.fileRef
        }

        // 2. Post attendance event with fresh X-Geo and persistent Idempotency-Key.
        mutableState.value = mutableState.value.copy(busyPhase = AttendanceBusyPhase.SUBMITTING_PUNCH)
        val req = SdkAttendanceEventRequest(
            eventType = current.eventType,
            selfieFileRef = fileRef,
            livenessPassed = current.livenessPassed,
        )
        val response = try {
            try {
                api.postAttendanceEvent(sdkSession!!.token, current.idempotencyKey, fix, req)
            } catch (error: SessionAuthException) {
                if (error.status == 401) {
                    sdkSessions.clear()
                    val refreshed = sdkSessions.getOrMintSession(employeeId, forceRefresh = true)
                        ?: throw error
                    sdkSession = refreshed
                    api.postAttendanceEvent(refreshed.token, current.idempotencyKey, fix, req)
                } else {
                    throw error
                }
            }
        } catch (error: SessionAuthException) {
            val nonRetryable = error.status in setOf(403, 409, 422) && error.code != "LOCATION_STALE"
            if (nonRetryable) {
                pendingStore.clear(employeeId, deleteSelfie = true)
            }
            mutableState.value = mutableState.value.copy(
                busyPhase = AttendanceBusyPhase.IDLE,
                pendingPunch = if (nonRetryable) null else current,
                pendingPunchExpired = false,
                errorTitle = s().punchFailedTitle,
                errorMessage = mapPunchErrorMessage(error),
                errorRequestId = error.requestId,
            )
            return
        } catch (_: Exception) {
            // Lost response or network error: keep pending punch with same Idempotency-Key for retry!
            mutableState.value = mutableState.value.copy(
                busyPhase = AttendanceBusyPhase.IDLE,
                pendingPunch = current,
                errorTitle = s().punchFailedTitle,
                errorMessage = all().noNetworkMessage,
                errorRequestId = null,
            )
            return
        }

        // 3. Punch confirmed: delete encrypted selfie & clear pending record, then update tracking!
        pendingStore.clear(employeeId, deleteSelfie = true)
        val intervalMinutes = sdkSession?.trackingIntervalMinutes
            ?: mutableState.value.today?.trackingIntervalMinutes?.toInt()
        onPunchTracking(
            PunchTrackingInput(
                employeeId = employeeId,
                eventDate = response.eventDate,
                eventType = response.eventType,
                shouldTrack = response.shouldTrack ?: (response.eventType == "check_in"),
                trackingIntervalMinutes = intervalMinutes,
                trackingEndsAt = response.trackingEndsAt,
                serverTime = response.serverTime,
            ),
        )
        mutableState.value = mutableState.value.copy(
            busyPhase = AttendanceBusyPhase.IDLE,
            pendingPunch = null,
            pendingPunchExpired = false,
            noticeMessage = response.message.takeIf { it.isNotBlank() }
                ?: if (response.eventType == "check_in") s().punchInSuccess else s().punchOutSuccess,
        )
        // Reload day state; even if this fails, tracking has already been updated (punch out stopped).
        loadDay()
    }

    private fun mapPunchErrorMessage(error: SessionAuthException): String = when (error.code) {
        "LOCATION_STALE", "LOCATION_REQUIRED" -> s().locationStaleError
        "LOCATION_MOCKED" -> s().locationMockedError
        "ATTENDANCE_OUTSIDE_GEOFENCE" -> s().geofenceRejectedError
        "SDK_ATTENDANCE_LIVENESS_REQUIRED", "SDK_FILE_INVALID" -> s().livenessRequired
        else -> error.message.takeIf { it.isNotBlank() && it != error.code }
            ?: if (error.status == null) all().noNetworkMessage else s().punchFailedTitle
    }

    fun nextEventType(): String =
        if (mutableState.value.today?.open == true) "check_out" else "check_in"
}
