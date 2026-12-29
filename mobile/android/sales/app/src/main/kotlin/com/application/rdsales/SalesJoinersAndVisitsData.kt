package com.application.rdsales

import com.application.rdsales.api.generated.FieldHttpMethod
import com.application.rdsales.api.generated.FieldJoinersDetailResponse
import com.application.rdsales.api.generated.FieldJoinersListResponse
import com.application.rdsales.api.generated.FieldJoinersSearchRequest
import com.application.rdsales.api.generated.FieldJoinersSearchResponse
import com.application.rdsales.api.generated.FieldRoute
import com.application.rdsales.api.generated.FieldRoutes
import com.application.rdsales.api.generated.FieldVisitsCreateRequest
import com.application.rdsales.api.generated.FieldVisitsCreateRequestSubjectType
import com.application.rdsales.api.generated.FieldVisitsCreateResponse
import com.application.rdsales.api.generated.FieldVisitsListResponse
import com.application.rdsales.api.generated.FieldVisitsOptionsResponse
import dev.rd.kit.core.KitError
import dev.rd.kit.core.http.GeoFix
import dev.rd.kit.core.http.formatGeoHeader
import dev.rd.kit.core.store.SecureStore
import dev.rd.session.SessionAuthException
import dev.rd.session.SessionJson
import dev.rd.session.SessionTransport
import dev.rd.session.sessionProblem
import java.net.URLEncoder
import java.util.UUID
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.Serializable
import kotlinx.serialization.SerializationException
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonPrimitive

@Serializable
enum class QueuedVisitState {
    WAITING,
    SENDING,
    SENT,
    EXPIRED,
    REFUSED,
}

@Serializable
data class VisitFormDraft(
    val subjectType: String, // "lead", "joiner" or "overdue_loan"
    val subjectId: String,
    val subjectLabel: String = "",
    val outcome: String = "",
    val outcomeLabel: String = "",
    val remarks: String = "",
    val nextVisitDate: String = "",
    val nextVisitTime: String = "",
    val photoMediaKey: String? = null,
    val photoMimeType: String = "image/jpeg",
    val uploadedPhotoFileId: String? = null,
    val latitude: Double? = null,
    val longitude: Double? = null,
    val accuracyM: Int? = null,
    val fixAtEpochMs: Long? = null,
    val capturedAtEpochMs: Long? = null,
    val precision: String = "precise",
    val mock: Boolean = false,
    // Overdue loans only. The payment is a note of what the customer said, never a transaction.
    val interaction: String = "visit", // "visit" or "call"
    val loanOwnerId: String? = null,
    val paymentMade: Boolean? = null,
    val paymentAmount: String = "",
    val proofMediaKey: String? = null,
    val proofMimeType: String = "image/jpeg",
    val uploadedProofFileId: String? = null,
    val nonPaymentReason: String = "",
    val shopAddress: String = "",
    val pincode: String = "",
    val alternateMobile: String = "",
) {
    val isOverdue: Boolean get() = subjectType == SUBJECT_OVERDUE
    val needsShopPhoto: Boolean get() = interaction != "call"

    fun toGeoFix(): GeoFix? {
        val lat = latitude ?: return null
        val lon = longitude ?: return null
        val at = fixAtEpochMs ?: return null
        return GeoFix(lat, lon, accuracyM ?: 0, at, precision, mock)
    }

    fun hasUserInput(): Boolean =
        outcome.isNotBlank() ||
            remarks.isNotBlank() ||
            nextVisitDate.isNotBlank() ||
            nextVisitTime.isNotBlank() ||
            photoMediaKey != null ||
            paymentMade != null ||
            shopAddress.isNotBlank() ||
            pincode.isNotBlank() ||
            alternateMobile.isNotBlank()

    // Never leak coordinates, remarks, or photo keys in logs/diagnostics.
    override fun toString(): String =
        "VisitFormDraft(subjectType=$subjectType, hasPhoto=${photoMediaKey != null}, <redacted>)"

    companion object {
        const val SUBJECT_OVERDUE = "overdue_loan"
    }
}

@Serializable
data class QueuedVisit(
    val localId: String,
    val ownerEmployeeId: String,
    val idempotencyKey: String,
    val state: QueuedVisitState = QueuedVisitState.WAITING,
    val draft: VisitFormDraft,
    val errorCode: String? = null,
    val errorMessage: String? = null,
    val attempts: Int = 0,
    val capturedAtMs: Long,
    val createdAtMs: Long,
    val updatedAtMs: Long,
) {
    override fun toString(): String =
        "QueuedVisit(localId=$localId, state=$state, attempts=$attempts, errorCode=$errorCode, <redacted>)"
}

/**
 * Encrypted per-employee offline visit queue sharing [SecureStore] and [SalesEncryptedMediaStore]
 * with leads. One employee never reads or sends another employee's visits.
 */
class SalesVisitQueueStore(
    private val secureStore: SecureStore,
    private val mediaStore: SalesEncryptedMediaStore = SalesEncryptedMediaStore(secureStore),
    private val clock: () -> Long = System::currentTimeMillis,
) {
    @Synchronized
    fun list(employeeId: String): List<QueuedVisit> {
        if (employeeId.isBlank()) return emptyList()
        val items = runCatching {
            val raw = secureStore.getString(keyFor(employeeId)) ?: return emptyList()
            SessionJson.decodeFromString(ListSerializer(QueuedVisit.serializer()), raw)
        }.getOrElse {
            // Preserve damaged queue aside rather than silently dropping unsent visits.
            secureStore.setAside(keyFor(employeeId))
            emptyList()
        }
        return items.filter { it.ownerEmployeeId == employeeId }
    }

    @Synchronized
    fun listForSubject(employeeId: String, subjectType: String, subjectId: String): List<QueuedVisit> =
        list(employeeId).filter {
            it.draft.subjectType == subjectType && it.draft.subjectId == subjectId && it.state != QueuedVisitState.SENT
        }

    @Synchronized
    fun listActionable(employeeId: String): List<QueuedVisit> =
        list(employeeId).filter { it.state != QueuedVisitState.SENT }

    @Synchronized
    fun get(employeeId: String, localId: String): QueuedVisit? =
        list(employeeId).firstOrNull { it.localId == localId }

    @Synchronized
    fun hasWaiting(employeeId: String): Boolean =
        list(employeeId).any { it.state == QueuedVisitState.WAITING || it.state == QueuedVisitState.SENDING }

    @Synchronized
    fun upsert(visit: QueuedVisit) {
        val current = list(visit.ownerEmployeeId).toMutableList()
        val idx = current.indexOfFirst { it.localId == visit.localId }
        val updated = visit.copy(updatedAtMs = clock())
        if (idx >= 0) current[idx] = updated else current.add(0, updated)
        write(visit.ownerEmployeeId, current)
    }

    /** Updates an existing queued visit only. Returns false if the user already removed it. */
    @Synchronized
    fun updateIfExists(visit: QueuedVisit): Boolean {
        val current = list(visit.ownerEmployeeId).toMutableList()
        val idx = current.indexOfFirst { it.localId == visit.localId }
        if (idx < 0) return false
        current[idx] = visit.copy(updatedAtMs = clock())
        write(visit.ownerEmployeeId, current)
        return true
    }

    @Synchronized
    fun enqueueNew(
        employeeId: String,
        draft: VisitFormDraft,
        idempotencyKey: String,
        localId: String = UUID.randomUUID().toString(),
    ): QueuedVisit {
        val now = clock()
        val capturedAt = draft.capturedAtEpochMs ?: draft.fixAtEpochMs ?: now
        val visit = QueuedVisit(
            localId = localId,
            ownerEmployeeId = employeeId,
            idempotencyKey = idempotencyKey,
            state = QueuedVisitState.WAITING,
            draft = draft.copy(capturedAtEpochMs = capturedAt),
            capturedAtMs = capturedAt,
            createdAtMs = now,
            updatedAtMs = now,
        )
        upsert(visit)
        return visit
    }

    /**
     * Marks a visit as SENT, deletes its encrypted photo, and strips personal/sensitive fields.
     */
    @Synchronized
    fun markSentAndStripPii(employeeId: String, localId: String) {
        val existing = get(employeeId, localId) ?: return
        mediaStore.delete(employeeId, existing.draft.photoMediaKey)
        mediaStore.delete(employeeId, existing.draft.proofMediaKey)
        upsert(
            QueuedVisit(
                localId = existing.localId,
                ownerEmployeeId = employeeId,
                idempotencyKey = "",
                state = QueuedVisitState.SENT,
                draft = VisitFormDraft(
                    subjectType = existing.draft.subjectType,
                    subjectId = existing.draft.subjectId,
                    subjectLabel = existing.draft.subjectLabel,
                    outcomeLabel = existing.draft.outcomeLabel,
                    interaction = existing.draft.interaction,
                ),
                errorCode = null,
                errorMessage = null,
                attempts = existing.attempts,
                capturedAtMs = existing.capturedAtMs,
                createdAtMs = existing.createdAtMs,
                updatedAtMs = clock(),
            ),
        )
    }

    @Synchronized
    fun pruneOldSent(employeeId: String, nowMs: Long = clock()) {
        val current = list(employeeId)
        val filtered = current.filterNot {
            it.state == QueuedVisitState.SENT && nowMs - it.updatedAtMs >= SENT_RETENTION_MS
        }
        if (filtered.size != current.size) {
            write(employeeId, filtered)
        }
    }

    @Synchronized
    fun remove(employeeId: String, localId: String, deletePhoto: Boolean = true) {
        val current = list(employeeId).toMutableList()
        val removed = current.firstOrNull { it.localId == localId }
        current.removeAll { it.localId == localId }
        write(employeeId, current)
        if (deletePhoto && removed != null) {
            mediaStore.delete(employeeId, removed.draft.photoMediaKey)
            mediaStore.delete(employeeId, removed.draft.proofMediaKey)
        }
    }

    private fun write(employeeId: String, items: List<QueuedVisit>) {
        val key = keyFor(employeeId)
        if (items.isEmpty()) {
            secureStore.remove(key)
        } else {
            secureStore.putString(key, SessionJson.encodeToString(ListSerializer(QueuedVisit.serializer()), items))
        }
    }

    private fun keyFor(employeeId: String): String =
        "sales_visit_queue_${employeeId.replace(Regex("[^a-zA-Z0-9._-]"), "_")}"

    companion object {
        const val MAX_VISIT_AGE_MS = 7L * 24L * 60L * 60L * 1000L
        const val SENT_RETENTION_MS = 24L * 60L * 60L * 1000L
    }
}

sealed interface VisitQueueDrainResult {
    data class Done(val sentCount: Int, val attentionCount: Int) : VisitQueueDrainResult
    data class Retry(val sentCount: Int, val remainingCount: Int) : VisitQueueDrainResult
    data object OwnerNotSignedIn : VisitQueueDrainResult
}

/**
 * Shared sender logic used by both [SalesLeadUploadWorker] and foreground submit/retry.
 * Reuses [SalesEncryptedMediaStore], [SalesSdkSessionManager] and [SalesLeadsApi.uploadPhoto].
 */
class SalesVisitQueueSender(
    private val queueStore: SalesVisitQueueStore,
    private val mediaStore: SalesEncryptedMediaStore,
    private val visitsApi: SalesVisitsApi,
    private val photoUploader: suspend (sdkBearerToken: String, bytes: ByteArray, mimeType: String) -> SdkFileUploadResponse,
    private val activeEmployeeId: () -> String?,
    private val authHeadersProvider: suspend () -> Map<String, String>?,
    private val sdkSessions: SalesSdkSessionManager,
    private val stringsProvider: () -> SalesVisitsStrings,
    private val clock: () -> Long = System::currentTimeMillis,
    private val sendMutex: Mutex = Mutex(),
    private val overdueApi: SalesOverdueApi? = null,
    private val overdueStringsProvider: () -> SalesVisitsStrings = stringsProvider,
) {
    enum class SendOneResult { SENT, EXPIRED, REFUSED, RETRY, OWNER_CHANGED, SKIPPED }

    suspend fun drainForOwner(ownerId: String): VisitQueueDrainResult {
        if (ownerId.isBlank() || activeEmployeeId() != ownerId) {
            return VisitQueueDrainResult.OwnerNotSignedIn
        }
        queueStore.pruneOldSent(ownerId)
        val items = queueStore.list(ownerId)
            .filter { it.state == QueuedVisitState.WAITING || it.state == QueuedVisitState.SENDING }
        if (items.isEmpty()) return VisitQueueDrainResult.Done(0, 0)

        var sent = 0
        var attention = 0
        var retryCount = 0

        for (item in items) {
            if (activeEmployeeId() != ownerId) {
                return VisitQueueDrainResult.OwnerNotSignedIn
            }
            when (sendOne(ownerId, item)) {
                SendOneResult.SENT -> sent++
                SendOneResult.EXPIRED, SendOneResult.REFUSED -> attention++
                SendOneResult.RETRY -> retryCount++
                SendOneResult.OWNER_CHANGED -> return VisitQueueDrainResult.OwnerNotSignedIn
                SendOneResult.SKIPPED -> Unit
            }
        }
        return if (retryCount > 0) {
            VisitQueueDrainResult.Retry(sentCount = sent, remainingCount = retryCount)
        } else {
            VisitQueueDrainResult.Done(sentCount = sent, attentionCount = attention)
        }
    }

    suspend fun sendOne(ownerId: String, requested: QueuedVisit): SendOneResult = sendMutex.withLock {
        if (requested.ownerEmployeeId != ownerId || activeEmployeeId() != ownerId) {
            return@withLock SendOneResult.OWNER_CHANGED
        }
        val item = queueStore.get(ownerId, requested.localId) ?: return@withLock SendOneResult.SKIPPED
        if (item.state == QueuedVisitState.SENT ||
            item.state == QueuedVisitState.EXPIRED ||
            item.state == QueuedVisitState.REFUSED
        ) {
            return@withLock SendOneResult.SKIPPED
        }

        val strings = if (item.draft.isOverdue) overdueStringsProvider() else stringsProvider()
        val ageMs = clock() - item.capturedAtMs
        if (ageMs > SalesVisitQueueStore.MAX_VISIT_AGE_MS) {
            val expiredMsg = if (item.attempts > 0) strings.visitExpiredAttemptedReason else strings.visitExpiredReason
            val updated = queueStore.updateIfExists(
                item.copy(
                    state = QueuedVisitState.EXPIRED,
                    errorCode = "VISIT_EXPIRED",
                    errorMessage = expiredMsg,
                ),
            )
            return@withLock if (updated) SendOneResult.EXPIRED else SendOneResult.SKIPPED
        }

        val geo = item.draft.toGeoFix()
        if (geo == null || geo.mock) {
            val updated = queueStore.updateIfExists(
                item.copy(
                    state = QueuedVisitState.REFUSED,
                    errorCode = if (geo?.mock == true) "LOCATION_MOCKED" else "LOCATION_REQUIRED",
                    errorMessage = if (geo?.mock == true) strings.mockLocationError else strings.locationRequiredError,
                ),
            )
            return@withLock if (updated) SendOneResult.REFUSED else SendOneResult.SKIPPED
        }

        val headers = authHeadersProvider() ?: return@withLock SendOneResult.RETRY
        var current = item.copy(state = QueuedVisitState.SENDING, attempts = item.attempts + 1)
        if (!queueStore.updateIfExists(current)) return@withLock SendOneResult.SKIPPED

        if (current.draft.needsShopPhoto && current.draft.uploadedPhotoFileId.isNullOrBlank()) {
            when (val step = uploadPhoto(ownerId, current, current.draft.photoMediaKey, current.draft.photoMimeType, strings, strings.photoRequiredError)) {
                is UploadStep.Stop -> return@withLock step.result
                is UploadStep.Uploaded -> current = current.copy(draft = current.draft.copy(uploadedPhotoFileId = step.fileId))
            }
            if (!queueStore.updateIfExists(current)) return@withLock SendOneResult.SKIPPED
        }
        if (current.draft.paymentMade == true && current.draft.uploadedProofFileId.isNullOrBlank()) {
            when (val step = uploadPhoto(ownerId, current, current.draft.proofMediaKey, current.draft.proofMimeType, strings, strings.photoUploadRefusedError)) {
                is UploadStep.Stop -> return@withLock step.result
                is UploadStep.Uploaded -> current = current.copy(draft = current.draft.copy(uploadedProofFileId = step.fileId))
            }
            if (!queueStore.updateIfExists(current)) return@withLock SendOneResult.SKIPPED
        }

        // Stop before calling create() if the user removed this visit during photo upload.
        if (queueStore.get(ownerId, current.localId) == null) {
            return@withLock SendOneResult.SKIPPED
        }

        return@withLock try {
            if (current.draft.isOverdue) {
                val api = overdueApi ?: return@withLock SendOneResult.RETRY
                api.capture(headers, current.idempotencyKey, geo, current.draft)
            } else {
                val request = buildCreateRequest(current.draft, current.draft.uploadedPhotoFileId.orEmpty())
                visitsApi.create(headers, current.idempotencyKey, geo, request)
            }
            queueStore.markSentAndStripPii(ownerId, current.localId)
            SendOneResult.SENT
        } catch (error: SalesLeadApiException) {
            val code = error.auth.code
            val status = error.auth.status
            when {
                status == null || status >= 500 || status == 429 || status == 401 -> {
                    if (queueStore.updateIfExists(current.copy(state = QueuedVisitState.WAITING))) {
                        SendOneResult.RETRY
                    } else {
                        SendOneResult.SKIPPED
                    }
                }
                code == "LOCATION_STALE" -> {
                    val expiredMsg = if (current.attempts > 0) strings.visitExpiredAttemptedReason else strings.visitExpiredReason
                    val updated = queueStore.updateIfExists(
                        current.copy(
                            state = QueuedVisitState.EXPIRED,
                            errorCode = code,
                            errorMessage = expiredMsg,
                        ),
                    )
                    if (updated) SendOneResult.EXPIRED else SendOneResult.SKIPPED
                }
                else -> {
                    val reasonMsg = mapRefusalReason(code, error.fieldErrorsElement, error.auth.message, strings)
                    val updated = queueStore.updateIfExists(
                        current.copy(
                            state = QueuedVisitState.REFUSED,
                            errorCode = code,
                            errorMessage = reasonMsg,
                        ),
                    )
                    if (updated) SendOneResult.REFUSED else SendOneResult.SKIPPED
                }
            }
        } catch (_: Exception) {
            if (queueStore.updateIfExists(current.copy(state = QueuedVisitState.WAITING))) {
                SendOneResult.RETRY
            } else {
                SendOneResult.SKIPPED
            }
        }
    }

    private sealed interface UploadStep {
        data class Uploaded(val fileId: String) : UploadStep
        data class Stop(val result: SendOneResult) : UploadStep
    }

    /** Uploads one encrypted photo. Any stop has already saved the queue state. */
    private suspend fun uploadPhoto(
        ownerId: String,
        current: QueuedVisit,
        mediaKey: String?,
        mimeType: String,
        strings: SalesVisitsStrings,
        missingMessage: String,
    ): UploadStep {
        fun refuse(code: String?, message: String): UploadStep {
            val updated = queueStore.updateIfExists(
                current.copy(state = QueuedVisitState.REFUSED, errorCode = code, errorMessage = message),
            )
            return UploadStep.Stop(if (updated) SendOneResult.REFUSED else SendOneResult.SKIPPED)
        }
        fun waitForRetry(): UploadStep {
            val updated = queueStore.updateIfExists(current.copy(state = QueuedVisitState.WAITING))
            return UploadStep.Stop(if (updated) SendOneResult.RETRY else SendOneResult.SKIPPED)
        }
        val bytes = mediaKey?.let { mediaStore.getBytes(ownerId, it) }
        if (bytes == null || bytes.isEmpty()) return refuse("PHOTO_MISSING", missingMessage)
        val token = sdkSessions.getOrMintToken(ownerId, forceRefresh = false) ?: return waitForRetry()
        val uploaded = try {
            photoUploader(token, bytes, mimeType)
        } catch (error: SalesLeadApiException) {
            when {
                error.auth.status == 401 -> {
                    sdkSessions.clear()
                    sdkSessions.getOrMintToken(ownerId, forceRefresh = true)
                        ?.let { runCatching { photoUploader(it, bytes, mimeType) }.getOrNull() }
                }
                error.auth.status in setOf(400, 413, 415, 422) -> return refuse(
                    error.auth.code,
                    error.auth.message.takeIf { it.isNotBlank() && it != error.auth.code }
                        ?: strings.photoUploadRefusedError,
                )
                else -> null
            }
        } catch (_: Exception) {
            null
        }
        return uploaded?.let { UploadStep.Uploaded(it.fileRef) } ?: waitForRetry()
    }

    companion object {
        fun buildCreateRequest(draft: VisitFormDraft, photoFileId: String): FieldVisitsCreateRequest {
            val subjectType = if (draft.subjectType == "joiner") {
                FieldVisitsCreateRequestSubjectType.JOINER
            } else {
                FieldVisitsCreateRequestSubjectType.LEAD
            }
            val nextVisitIso = SalesVisitValidation.resolveNextVisitIso(draft.nextVisitDate, draft.nextVisitTime)
            return FieldVisitsCreateRequest(
                subjectType = subjectType,
                subjectId = draft.subjectId,
                shopPhotoFileId = photoFileId,
                outcome = draft.outcome.trim(),
                remarks = draft.remarks.trim().takeIf { it.isNotEmpty() },
                nextVisitAt = nextVisitIso,
            )
        }

        fun mapRefusalReason(
            code: String?,
            fieldErrors: kotlinx.serialization.json.JsonElement?,
            serverMessage: String?,
            strings: SalesVisitsStrings,
        ): String {
            // The server sends field errors as ready text; a bare key is not shown to the employee.
            val fieldText = (fieldErrors as? JsonObject)?.values
                ?.mapNotNull { (it as? JsonPrimitive)?.contentOrNull }
                ?.filter { it.isNotBlank() && !it.matches(Regex("[A-Z0-9_]+")) }
                ?.distinct()?.joinToString(" ")?.takeIf { it.isNotBlank() }
            val outcomeFieldErr = (fieldErrors as? JsonObject)?.get("outcome")?.jsonPrimitive?.contentOrNull
            return when {
                code == "SALES_VISIT_NOT_FOUND" -> strings.refusedRemappedOrMissing
                code == "SALES_VISIT_SUBJECT_CLOSED" -> strings.refusedSubjectClosed
                code == "SALES_VISIT_TAIL_READ_ONLY" -> strings.refusedTailReadOnly
                code == "SALES_VISIT_FORBIDDEN" -> strings.refusedForbidden
                code == "LOCATION_MOCKED" -> strings.mockLocationError
                outcomeFieldErr == "FIELD_VISIT_OUTCOME" -> strings.refusedOutcomeRemoved
                fieldText != null -> fieldText
                else -> serverMessage?.takeIf { it.isNotBlank() && it != code } ?: strings.refusedGeneric
            }
        }
    }
}

object SalesVisitValidation {
    const val DEFAULT_NEXT_VISIT_TIME = "10:00"

    /**
     * Single shared resolver for next visit date/time used by both validation and request building.
     * - Both blank -> null (optional).
     * - Date only -> defaults time to 10:00 IST.
     * - Time without date -> null (validation flags an error).
     */
    fun resolveNextVisitIso(date: String, time: String): String? {
        val d = date.trim()
        val t = time.trim()
        if (d.isEmpty()) return null
        val resolvedTime = t.ifEmpty { DEFAULT_NEXT_VISIT_TIME }
        return SalesDateTime.istDateTimeToIsoUtc(d, resolvedTime)
    }

    fun validate(
        draft: VisitFormDraft,
        strings: SalesVisitsStrings,
    ): Map<String, String> {
        val errors = linkedMapOf<String, String>()
        if (draft.photoMediaKey.isNullOrBlank() && draft.uploadedPhotoFileId.isNullOrBlank()) {
            errors["shopPhotoFileId"] = strings.photoRequiredError
        }
        val fix = draft.toGeoFix()
        when {
            fix == null -> errors["location"] = strings.locationRequiredError
            fix.mock -> errors["location"] = strings.mockLocationError
        }
        if (draft.outcome.isBlank()) {
            errors["outcome"] = strings.outcomeRequiredError
        }
        if (draft.remarks.trim().length > 500) {
            errors["remarks"] = strings.remarksTooLongError
        }
        val hasDate = draft.nextVisitDate.isNotBlank()
        val hasTime = draft.nextVisitTime.isNotBlank()
        if ((hasDate || hasTime) && resolveNextVisitIso(draft.nextVisitDate, draft.nextVisitTime) == null) {
            errors["nextVisitAt"] = strings.invalidNextVisitError
        }
        return errors
    }
}

/**
 * Caches only the visit outcome dropdown list (value, label, sort, language — nothing personal)
 * so offline visit recording works without network after the list has been fetched once.
 */
class SalesVisitOptionsCache(
    private val secureStore: SecureStore,
) {
    @Synchronized
    fun save(lang: String, outcomes: List<com.application.rdsales.api.generated.FieldVisitsOptionsResponseOutcomesItem>) {
        if (outcomes.isEmpty()) return
        val payload = SessionJson.encodeToString(
            ListSerializer(com.application.rdsales.api.generated.FieldVisitsOptionsResponseOutcomesItem.serializer()),
            outcomes,
        )
        secureStore.putString(keyFor(lang), payload)
    }

    @Synchronized
    fun load(lang: String): List<com.application.rdsales.api.generated.FieldVisitsOptionsResponseOutcomesItem> {
        val raw = runCatching { secureStore.getString(keyFor(lang)) }.getOrNull() ?: return emptyList()
        return runCatching {
            SessionJson.decodeFromString(
                ListSerializer(com.application.rdsales.api.generated.FieldVisitsOptionsResponseOutcomesItem.serializer()),
                raw,
            )
        }.getOrDefault(emptyList())
    }

    private fun keyFor(lang: String): String =
        "sales_visit_outcomes_${if (lang == "hi") "hi" else "en"}"
}

interface SalesJoinersApi {
    suspend fun list(
        headers: Map<String, String>,
        ownerId: String? = null,
        fromDate: String? = null,
        toDate: String? = null,
        cursor: String? = null,
        limit: Int = 20,
    ): FieldJoinersListResponse

    suspend fun search(
        headers: Map<String, String>,
        request: FieldJoinersSearchRequest,
    ): FieldJoinersSearchResponse

    suspend fun detail(
        headers: Map<String, String>,
        agentId: String,
    ): FieldJoinersDetailResponse
}

class DefaultSalesJoinersApi(
    private val transportProvider: () -> SessionTransport,
) : SalesJoinersApi {
    override suspend fun list(
        headers: Map<String, String>,
        ownerId: String?,
        fromDate: String?,
        toDate: String?,
        cursor: String?,
        limit: Int,
    ): FieldJoinersListResponse {
        val params = buildList {
            if (!ownerId.isNullOrBlank()) add("ownerId=${enc(ownerId)}")
            if (!fromDate.isNullOrBlank()) add("fromDate=${enc(fromDate)}")
            if (!toDate.isNullOrBlank()) add("toDate=${enc(toDate)}")
            if (!cursor.isNullOrBlank()) add("cursor=${enc(cursor)}")
            add("limit=$limit")
        }
        val base = FieldRoutes.fieldJoinersList()
        return executeFieldJson(transportProvider(), base.copy(path = "${base.path}?${params.joinToString("&")}"), headers = headers)
    }

    override suspend fun search(
        headers: Map<String, String>,
        request: FieldJoinersSearchRequest,
    ): FieldJoinersSearchResponse = executeFieldJson(
        transport = transportProvider(),
        route = FieldRoutes.fieldJoinersSearch(),
        body = SessionJson.encodeToString(request),
        headers = headers,
    )

    override suspend fun detail(
        headers: Map<String, String>,
        agentId: String,
    ): FieldJoinersDetailResponse = executeFieldJson(
        transport = transportProvider(),
        route = FieldRoutes.fieldJoinersDetail(agentId),
        headers = headers,
    )
}

interface SalesVisitsApi {
    suspend fun options(headers: Map<String, String>): FieldVisitsOptionsResponse

    suspend fun list(
        headers: Map<String, String>,
        subjectType: String,
        subjectId: String,
        cursor: String? = null,
        limit: Int = 20,
    ): FieldVisitsListResponse

    suspend fun create(
        headers: Map<String, String>,
        idempotencyKey: String,
        geoFix: GeoFix,
        request: FieldVisitsCreateRequest,
    ): FieldVisitsCreateResponse

    suspend fun photoBytes(headers: Map<String, String>, visitId: String): ByteArray?
}

class DefaultSalesVisitsApi(
    private val transportProvider: () -> SessionTransport,
) : SalesVisitsApi {
    override suspend fun options(headers: Map<String, String>): FieldVisitsOptionsResponse =
        executeFieldJson(transportProvider(), FieldRoutes.fieldVisitsOptions(), headers = headers)

    override suspend fun list(
        headers: Map<String, String>,
        subjectType: String,
        subjectId: String,
        cursor: String?,
        limit: Int,
    ): FieldVisitsListResponse {
        val params = buildList {
            add("subjectType=${enc(subjectType)}")
            add("subjectId=${enc(subjectId)}")
            if (!cursor.isNullOrBlank()) add("cursor=${enc(cursor)}")
            add("limit=$limit")
        }
        val base = FieldRoutes.fieldVisitsList()
        return executeFieldJson(transportProvider(), base.copy(path = "${base.path}?${params.joinToString("&")}"), headers = headers)
    }

    override suspend fun create(
        headers: Map<String, String>,
        idempotencyKey: String,
        geoFix: GeoFix,
        request: FieldVisitsCreateRequest,
    ): FieldVisitsCreateResponse {
        val merged = headers + mapOf(
            "Idempotency-Key" to idempotencyKey,
            "X-Geo" to formatGeoHeader(geoFix),
        )
        return executeFieldJson(
            transport = transportProvider(),
            route = FieldRoutes.fieldVisitsCreate(),
            body = SessionJson.encodeToString(request),
            idempotencyKey = idempotencyKey,
            headers = merged,
        )
    }

    override suspend fun photoBytes(headers: Map<String, String>, visitId: String): ByteArray? {
        val route = FieldRoutes.fieldVisitsPhoto(visitId)
        val response = runCatching {
            transportProvider().get(route.path, requiresAuth = true, headers = headers)
        }.getOrNull() ?: return null
        return if (response.status in 200..299 && response.body.isNotEmpty()) response.body else null
    }
}

internal suspend inline fun <reified Res> executeFieldJson(
    transport: SessionTransport,
    route: FieldRoute,
    body: String = "{}",
    idempotencyKey: String? = null,
    headers: Map<String, String> = emptyMap(),
): Res {
    val response = try {
        when (route.method) {
            FieldHttpMethod.GET -> transport.get(route.path, route.requiresAuth, headers)
            FieldHttpMethod.POST -> transport.postJson(route.path, body, idempotencyKey, route.requiresAuth, headers, route.requiresIntegrity)
            FieldHttpMethod.PUT -> transport.putJson(route.path, body, idempotencyKey, route.requiresAuth, headers, route.requiresIntegrity)
            FieldHttpMethod.PATCH -> transport.patchJson(route.path, body, idempotencyKey, route.requiresAuth, headers, route.requiresIntegrity)
            FieldHttpMethod.DELETE -> transport.delete(route.path, idempotencyKey, route.requiresAuth, headers, route.requiresIntegrity)
        }
    } catch (error: KitError) {
        val problem = error.sessionProblem()
        throw SalesLeadApiException(error.toSalesAuthException(), problem.fieldErrors)
    }
    response.sessionProblem()?.let { problem ->
        throw SalesLeadApiException(problem.toSalesAuthException(), problem.fieldErrors)
    }
    return try {
        SessionJson.decodeFromString<Res>(response.bodyText)
    } catch (_: SerializationException) {
        throw SalesLeadApiException(
            SessionAuthException("INVALID_RESPONSE", "Unexpected response", requestId = response.requestId, status = response.status),
        )
    }
}

private fun enc(value: String): String = URLEncoder.encode(value, "UTF-8")
