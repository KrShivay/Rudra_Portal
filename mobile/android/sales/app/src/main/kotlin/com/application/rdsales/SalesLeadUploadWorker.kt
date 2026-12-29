package com.application.rdsales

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
import com.application.rdsales.api.generated.FieldLeadsCreateRequest
import com.application.rdsales.api.generated.FieldLeadsCreateRequestCustomerType
import com.application.rdsales.api.generated.FieldLeadsCreateRequestOutcome
import java.security.MessageDigest
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

sealed interface LeadQueueDrainResult {
    data class Done(val sentCount: Int, val attentionCount: Int) : LeadQueueDrainResult
    data class Retry(val sentCount: Int, val remainingCount: Int) : LeadQueueDrainResult
    data object OwnerNotSignedIn : LeadQueueDrainResult
}

/**
 * Shared sender logic used by both [SalesLeadUploadWorker] and foreground submit/retry.
 * Guarantees:
 * - One shared mutex prevents worker and form from sending the same lead concurrently.
 * - Never sends one employee's leads inside another employee's session.
 * - Keeps the original Idempotency-Key and original captured X-Geo fix (never fakes location/time).
 * - Strips personal data and deletes the encrypted photo as soon as a lead is SENT.
 */
class SalesLeadQueueSender(
    private val queueStore: SalesLeadQueueStore,
    private val mediaStore: SalesEncryptedMediaStore,
    private val api: SalesLeadsApi,
    private val activeEmployeeId: () -> String?,
    private val authHeadersProvider: suspend () -> Map<String, String>?,
    private val sdkSessions: SalesSdkSessionManager,
    private val stringsProvider: () -> SalesLeadsStrings,
    private val sendMutex: Mutex = Mutex(),
) {
    suspend fun drainForOwner(ownerId: String): LeadQueueDrainResult {
        if (ownerId.isBlank() || activeEmployeeId() != ownerId) {
            return LeadQueueDrainResult.OwnerNotSignedIn
        }
        queueStore.pruneOldSent(ownerId)
        val items = queueStore.list(ownerId)
            .filter { it.state == QueuedLeadState.WAITING || it.state == QueuedLeadState.SENDING }
        if (items.isEmpty()) return LeadQueueDrainResult.Done(0, 0)

        var sent = 0
        var attention = 0
        var retryCount = 0

        for (item in items) {
            if (activeEmployeeId() != ownerId) {
                return LeadQueueDrainResult.OwnerNotSignedIn
            }
            when (sendOne(ownerId, item)) {
                SendOneResult.SENT -> sent++
                SendOneResult.NEEDS_ATTENTION -> attention++
                SendOneResult.RETRY -> retryCount++
                SendOneResult.OWNER_CHANGED -> return LeadQueueDrainResult.OwnerNotSignedIn
                SendOneResult.SKIPPED -> Unit
            }
        }
        return if (retryCount > 0) {
            LeadQueueDrainResult.Retry(sentCount = sent, remainingCount = retryCount)
        } else {
            LeadQueueDrainResult.Done(sentCount = sent, attentionCount = attention)
        }
    }

    enum class SendOneResult { SENT, NEEDS_ATTENTION, RETRY, OWNER_CHANGED, SKIPPED }

    suspend fun sendOne(ownerId: String, requested: QueuedLead): SendOneResult = sendMutex.withLock {
        if (requested.ownerEmployeeId != ownerId || activeEmployeeId() != ownerId) {
            return@withLock SendOneResult.OWNER_CHANGED
        }
        // Re-read inside the mutex so worker and form never send the same lead twice.
        val item = queueStore.get(ownerId, requested.localId) ?: return@withLock SendOneResult.SKIPPED
        if (item.state == QueuedLeadState.SENT) {
            return@withLock SendOneResult.SKIPPED
        }

        val geo = item.draft.toGeoFix()
        if (geo == null) {
            queueStore.upsert(
                item.copy(
                    state = QueuedLeadState.NEEDS_ATTENTION,
                    errorCode = "LOCATION_REQUIRED",
                    errorMessage = stringsProvider().locationMissingError,
                    attempts = item.attempts + 1,
                ),
            )
            return@withLock SendOneResult.NEEDS_ATTENTION
        }

        val headers = authHeadersProvider() ?: return@withLock SendOneResult.RETRY
        var current = item.copy(state = QueuedLeadState.SENDING, attempts = item.attempts + 1)
        queueStore.upsert(current)

        val strings = stringsProvider()
        // 1. Upload encrypted shop photo if not already uploaded.
        val photoFileId = if (!current.draft.uploadedPhotoFileId.isNullOrBlank()) {
            current.draft.uploadedPhotoFileId!!
        } else {
            val mediaKey = current.draft.photoMediaKey
            val bytes = mediaKey?.let { mediaStore.getBytes(ownerId, it) }
            if (mediaKey == null || bytes == null || bytes.isEmpty()) {
                queueStore.upsert(
                    current.copy(
                        state = QueuedLeadState.NEEDS_ATTENTION,
                        errorCode = "PHOTO_MISSING",
                        errorMessage = strings.shopPhotoRequiredError,
                    ),
                )
                return@withLock SendOneResult.NEEDS_ATTENTION
            }
            val token = sdkSessions.getOrMintToken(ownerId, forceRefresh = false)
                ?: run {
                    queueStore.upsert(current.copy(state = QueuedLeadState.WAITING))
                    return@withLock SendOneResult.RETRY
                }
            val uploaded = try {
                api.uploadPhoto(token, bytes, current.draft.photoMimeType)
            } catch (error: SalesLeadApiException) {
                if (error.auth.status == 401) {
                    sdkSessions.clear()
                    val refreshed = sdkSessions.getOrMintToken(ownerId, forceRefresh = true)
                    if (refreshed != null) {
                        runCatching { api.uploadPhoto(refreshed, bytes, current.draft.photoMimeType) }.getOrNull()
                    } else null
                } else if (error.auth.status in setOf(400, 413, 415, 422)) {
                    queueStore.upsert(
                        current.copy(
                            state = QueuedLeadState.NEEDS_ATTENTION,
                            errorCode = error.auth.code,
                            errorMessage = error.auth.message.ifBlank { strings.shopPhotoRequiredError },
                        ),
                    )
                    return@withLock SendOneResult.NEEDS_ATTENTION
                } else null
            } catch (_: Exception) {
                null
            }
            if (uploaded == null) {
                queueStore.upsert(current.copy(state = QueuedLeadState.WAITING))
                return@withLock SendOneResult.RETRY
            }
            current = current.copy(draft = current.draft.copy(uploadedPhotoFileId = uploaded.fileRef))
            queueStore.upsert(current)
            uploaded.fileRef
        }

        // 2. Submit lead with the original captured X-Geo fix and original Idempotency-Key.
        val request = buildCreateRequest(current.draft, photoFileId)
        return@withLock try {
            api.create(headers, current.idempotencyKey, geo, request)
            queueStore.markSentAndStripPii(ownerId, current.localId)
            SendOneResult.SENT
        } catch (error: SalesLeadApiException) {
            val code = error.auth.code
            val status = error.auth.status
            when {
                status == null || status >= 500 || status == 429 || status == 401 -> {
                    queueStore.upsert(current.copy(state = QueuedLeadState.WAITING))
                    SendOneResult.RETRY
                }
                code == "LEAD_RMN_EXISTS" -> {
                    queueStore.upsert(
                        current.copy(
                            state = QueuedLeadState.NEEDS_ATTENTION,
                            errorCode = code,
                            errorMessage = strings.leadDuplicateRmnError,
                            fieldErrors = mapOf("rmn" to strings.leadDuplicateRmnError),
                        ),
                    )
                    SendOneResult.NEEDS_ATTENTION
                }
                code == "LOCATION_STALE" -> {
                    queueStore.upsert(
                        current.copy(
                            state = QueuedLeadState.NEEDS_ATTENTION,
                            errorCode = code,
                            errorMessage = strings.queueStaleLocationError,
                            fieldErrors = emptyMap(),
                        ),
                    )
                    SendOneResult.NEEDS_ATTENTION
                }
                else -> {
                    val fieldErrs = SalesLeadValidation.parseFieldErrors(error.fieldErrorsElement, strings)
                    queueStore.upsert(
                        current.copy(
                            state = QueuedLeadState.NEEDS_ATTENTION,
                            errorCode = code,
                            errorMessage = error.auth.message.takeIf { it.isNotBlank() && it != code }
                                ?: strings.loadFailed,
                            fieldErrors = fieldErrs,
                        ),
                    )
                    SendOneResult.NEEDS_ATTENTION
                }
            }
        } catch (_: Exception) {
            queueStore.upsert(current.copy(state = QueuedLeadState.WAITING))
            SendOneResult.RETRY
        }
    }

    companion object {
        fun buildCreateRequest(draft: LeadFormDraft, photoFileId: String): FieldLeadsCreateRequest {
            val type = if (draft.customerType == "merchant") {
                FieldLeadsCreateRequestCustomerType.MERCHANT
            } else {
                FieldLeadsCreateRequestCustomerType.AGENT
            }
            val outcome = when (draft.outcome) {
                "onboarding" -> FieldLeadsCreateRequestOutcome.ONBOARDING
                "not_interested" -> FieldLeadsCreateRequestOutcome.NOT_INTERESTED
                else -> FieldLeadsCreateRequestOutcome.PROSPECT
            }
            val nextVisitIso = SalesDateTime.istDateTimeToIsoUtc(draft.nextVisitDate, draft.nextVisitTime)
            return FieldLeadsCreateRequest(
                customerType = type,
                outcome = outcome,
                customerName = draft.customerName.trim(),
                shopName = draft.shopName.trim(),
                rmn = draft.rmn.trim(),
                shopPhotoFileId = photoFileId,
                shopAddress = draft.shopAddress.trim(),
                pincode = draft.pincode.trim(),
                city = draft.city.trim(),
                district = draft.district.trim(),
                state = draft.state.trim(),
                businessType = draft.businessType,
                businessPotential = draft.businessPotential,
                remarks = draft.remarks.trim().takeIf { it.isNotEmpty() },
                nextVisitAt = nextVisitIso,
                email = draft.email.trim().takeIf { it.isNotEmpty() },
                alternateMobile = draft.alternateMobile.trim().takeIf { it.isNotEmpty() },
                productsInterested = draft.productsInterested.takeIf { it.isNotEmpty() },
                competitor = draft.competitor.trim().takeIf { it.isNotEmpty() },
            )
        }
    }
}

class SalesLeadUploadWorker(
    appContext: Context,
    params: WorkerParameters,
) : CoroutineWorker(appContext, params) {
    override suspend fun doWork(): Result {
        val ownerId = inputData.getString(KEY_OWNER_ID)?.takeIf { it.isNotBlank() }
            ?: return Result.success()
        if (!SalesGraph.isInitialized) return Result.retry()
        val leadResult = SalesGraph.leadQueueSender.drainForOwner(ownerId)
        if (leadResult is LeadQueueDrainResult.OwnerNotSignedIn) return Result.success()
        val visitResult = SalesGraph.visitQueueSender.drainForOwner(ownerId)
        if (visitResult is VisitQueueDrainResult.OwnerNotSignedIn) return Result.success()
        return if (leadResult is LeadQueueDrainResult.Retry || visitResult is VisitQueueDrainResult.Retry) {
            Result.retry()
        } else {
            Result.success()
        }
    }

    companion object {
        const val KEY_OWNER_ID = "owner_id"
        private const val UNIQUE_WORK_NAME = "rdsales_lead_upload"

        /**
         * One queue per employee, matching LocationTrailUploadWorker.uniqueWorkName so
         * one employee's waiting leads never block another's and no employee ID leaks in work names.
         */
        internal fun uniqueWorkName(ownerId: String?): String {
            if (ownerId == null) return UNIQUE_WORK_NAME
            val digest = MessageDigest.getInstance("SHA-256").digest(ownerId.toByteArray())
            return UNIQUE_WORK_NAME + "_" + digest.take(8).joinToString("") { "%02x".format(it) }
        }

        fun enqueue(
            context: Context,
            ownerId: String,
            policy: ExistingWorkPolicy = ExistingWorkPolicy.APPEND_OR_REPLACE,
        ) {
            val constraints = Constraints.Builder()
                .setRequiredNetworkType(NetworkType.CONNECTED)
                .build()
            val request = OneTimeWorkRequestBuilder<SalesLeadUploadWorker>()
                .setConstraints(constraints)
                .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
                .setInputData(workDataOf(KEY_OWNER_ID to ownerId))
                .build()
            runCatching {
                WorkManager.getInstance(context.applicationContext)
                    .enqueueUniqueWork(uniqueWorkName(ownerId), policy, request)
            }
        }
    }
}
