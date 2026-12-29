package com.application.rdsales

import com.application.rdsales.api.generated.FieldHttpMethod
import com.application.rdsales.api.generated.FieldLeadsCreateRequest
import com.application.rdsales.api.generated.FieldLeadsCreateResponse
import com.application.rdsales.api.generated.FieldLeadsDetailResponse
import com.application.rdsales.api.generated.FieldLeadsEditRequest
import com.application.rdsales.api.generated.FieldLeadsEditResponse
import com.application.rdsales.api.generated.FieldLeadsListResponse
import com.application.rdsales.api.generated.FieldLeadsMarkNotInterestedRequest
import com.application.rdsales.api.generated.FieldLeadsMarkNotInterestedResponse
import com.application.rdsales.api.generated.FieldLeadsOptionsResponse
import com.application.rdsales.api.generated.FieldLeadsRemapOneRequest
import com.application.rdsales.api.generated.FieldLeadsRemapOneResponse
import com.application.rdsales.api.generated.FieldLeadsReopenRequest
import com.application.rdsales.api.generated.FieldLeadsReopenResponse
import com.application.rdsales.api.generated.FieldLeadsSearchRequest
import com.application.rdsales.api.generated.FieldLeadsSearchResponse
import com.application.rdsales.api.generated.FieldOnboardingAssistTicketRequest
import com.application.rdsales.api.generated.FieldOnboardingAssistTicketResponse
import com.application.rdsales.api.generated.FieldRoute
import com.application.rdsales.api.generated.FieldRoutes
import com.application.rdsales.api.generated.FieldTeamListResponse
import dev.rd.kit.core.KitError
import dev.rd.kit.core.http.ApiPaths
import dev.rd.kit.core.http.GeoFix
import dev.rd.kit.core.http.formatGeoHeader
import dev.rd.kit.core.store.SecureStore
import dev.rd.kit.location.PincodeResult
import dev.rd.kit.location.PostOfficeEntry
import dev.rd.session.SessionAuthException
import dev.rd.session.SessionJson
import dev.rd.session.SessionTransport
import dev.rd.session.sessionProblem
import java.io.File
import java.net.URLEncoder
import java.util.UUID
import kotlinx.serialization.Serializable
import kotlinx.serialization.SerializationException
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

@Serializable
enum class QueuedLeadState {
    WAITING,
    SENDING,
    SENT,
    NEEDS_ATTENTION,
}

@Serializable
data class LeadFormDraft(
    val customerType: String = "agent",
    val outcome: String = "prospect",
    val customerName: String = "",
    val shopName: String = "",
    val rmn: String = "",
    val shopAddress: String = "",
    val pincode: String = "",
    val city: String = "",
    val district: String = "",
    val state: String = "",
    val businessType: String = "",
    val businessPotential: String = "",
    val remarks: String = "",
    val nextVisitDate: String = "",
    val nextVisitTime: String = "",
    val email: String = "",
    val alternateMobile: String = "",
    val productsInterested: List<String> = emptyList(),
    val competitor: String = "",
    val photoMediaKey: String? = null,
    val photoMimeType: String = "image/jpeg",
    val uploadedPhotoFileId: String? = null,
    val latitude: Double? = null,
    val longitude: Double? = null,
    val accuracyM: Int? = null,
    val fixAtEpochMs: Long? = null,
    val precision: String = "precise",
    val mock: Boolean = false,
    val idempotencyKey: String? = null,
    val editingQueueLocalId: String? = null,
    val savedAtMs: Long = 0L,
) {
    fun toGeoFix(): GeoFix? {
        val lat = latitude ?: return null
        val lon = longitude ?: return null
        val at = fixAtEpochMs ?: return null
        return GeoFix(lat, lon, accuracyM ?: 0, at, precision, mock)
    }

    fun hasUserInput(): Boolean =
        customerName.isNotBlank() ||
            shopName.isNotBlank() ||
            rmn.isNotBlank() ||
            shopAddress.isNotBlank() ||
            pincode.isNotBlank() ||
            remarks.isNotBlank() ||
            email.isNotBlank() ||
            alternateMobile.isNotBlank() ||
            competitor.isNotBlank() ||
            photoMediaKey != null ||
            productsInterested.isNotEmpty()

    // Never leak RMN, email, address or customer details in logs/diagnostics.
    override fun toString(): String =
        "LeadFormDraft(type=$customerType, outcome=$outcome, hasPhoto=${photoMediaKey != null}, <redacted>)"
}

@Serializable
data class QueuedLead(
    val localId: String,
    val ownerEmployeeId: String,
    val idempotencyKey: String,
    val state: QueuedLeadState = QueuedLeadState.WAITING,
    val draft: LeadFormDraft,
    val errorCode: String? = null,
    val errorMessage: String? = null,
    val fieldErrors: Map<String, String> = emptyMap(),
    val attempts: Int = 0,
    val createdAtMs: Long,
    val updatedAtMs: Long,
) {
    override fun toString(): String =
        "QueuedLead(localId=$localId, state=$state, attempts=$attempts, errorCode=$errorCode, <redacted>)"
}

/**
 * Encrypted per-employee draft store for the New Lead form.
 * Survives process death without putting personal data into a plain Android Bundle.
 */
class SalesLeadDraftStore(
    private val secureStore: SecureStore,
    private val clock: () -> Long = System::currentTimeMillis,
) {
    fun save(employeeId: String, draft: LeadFormDraft) {
        if (employeeId.isBlank()) return
        secureStore.putString(
            keyFor(employeeId),
            SessionJson.encodeToString(draft.copy(savedAtMs = clock())),
        )
    }

    fun load(employeeId: String): LeadFormDraft? {
        if (employeeId.isBlank()) return null
        val key = keyFor(employeeId)
        val raw = runCatching { secureStore.getString(key) }.getOrNull() ?: return null
        return runCatching { SessionJson.decodeFromString<LeadFormDraft>(raw) }.getOrNull() ?: run {
            secureStore.remove(key)
            null
        }
    }

    fun clear(employeeId: String) {
        if (employeeId.isNotBlank()) {
            secureStore.remove(keyFor(employeeId))
        }
    }

    private fun keyFor(employeeId: String): String =
        "sales_lead_draft_${employeeId.replace(Regex("[^a-zA-Z0-9._-]"), "_")}"
}

/**
 * Encrypted per-employee offline lead queue. One employee never reads or sends another's leads.
 */
class SalesLeadQueueStore(
    private val secureStore: SecureStore,
    private val mediaStore: SalesEncryptedMediaStore = SalesEncryptedMediaStore(secureStore),
    private val clock: () -> Long = System::currentTimeMillis,
) {
    @Synchronized
    fun list(employeeId: String): List<QueuedLead> {
        if (employeeId.isBlank()) return emptyList()
        val items = runCatching {
            val raw = secureStore.getString(keyFor(employeeId)) ?: return emptyList()
            SessionJson.decodeFromString(ListSerializer(QueuedLead.serializer()), raw)
        }.getOrElse {
            // Keep a damaged queue aside: the next write must not destroy leads that were never sent.
            secureStore.setAside(keyFor(employeeId))
            emptyList()
        }
        return items.filter { it.ownerEmployeeId == employeeId }
    }

    @Synchronized
    fun get(employeeId: String, localId: String): QueuedLead? =
        list(employeeId).firstOrNull { it.localId == localId }

    @Synchronized
    fun hasWaiting(employeeId: String): Boolean =
        list(employeeId).any { it.state == QueuedLeadState.WAITING || it.state == QueuedLeadState.SENDING }

    @Synchronized
    fun isMediaReferenced(employeeId: String, mediaKey: String?): Boolean {
        if (mediaKey.isNullOrBlank()) return false
        return list(employeeId).any { it.draft.photoMediaKey == mediaKey }
    }

    @Synchronized
    fun upsert(lead: QueuedLead) {
        val current = list(lead.ownerEmployeeId).toMutableList()
        val idx = current.indexOfFirst { it.localId == lead.localId }
        val updated = lead.copy(updatedAtMs = clock())
        if (idx >= 0) current[idx] = updated else current.add(0, updated)
        write(lead.ownerEmployeeId, current)
    }

    @Synchronized
    fun enqueueNew(employeeId: String, draft: LeadFormDraft, idempotencyKey: String): QueuedLead {
        val now = clock()
        val resolvedLocalId = draft.editingQueueLocalId?.takeIf { it.isNotBlank() } ?: UUID.randomUUID().toString()
        val replacedPhoto = get(employeeId, resolvedLocalId)?.draft?.photoMediaKey
        if (replacedPhoto != draft.photoMediaKey) mediaStore.delete(employeeId, replacedPhoto)
        val resolvedKey = draft.idempotencyKey?.takeIf { it.isNotBlank() } ?: idempotencyKey
        val lead = QueuedLead(
            localId = resolvedLocalId,
            ownerEmployeeId = employeeId,
            idempotencyKey = resolvedKey,
            state = QueuedLeadState.WAITING,
            draft = draft.copy(
                editingQueueLocalId = resolvedLocalId,
                idempotencyKey = resolvedKey,
            ),
            createdAtMs = now,
            updatedAtMs = now,
        )
        upsert(lead)
        return lead
    }

    /**
     * Marks a lead as SENT, deletes its encrypted photo, and strips all personal data
     * (keeping only localId, shopName, state and timestamps).
     */
    @Synchronized
    fun markSentAndStripPii(employeeId: String, localId: String) {
        val existing = get(employeeId, localId) ?: return
        mediaStore.delete(employeeId, existing.draft.photoMediaKey)
        upsert(
            QueuedLead(
                localId = existing.localId,
                ownerEmployeeId = employeeId,
                idempotencyKey = "",
                state = QueuedLeadState.SENT,
                draft = LeadFormDraft(shopName = existing.draft.shopName),
                errorCode = null,
                errorMessage = null,
                fieldErrors = emptyMap(),
                attempts = existing.attempts,
                createdAtMs = existing.createdAtMs,
                updatedAtMs = clock(),
            ),
        )
    }

    /** Drops SENT entries older than 24 hours. */
    @Synchronized
    fun pruneOldSent(employeeId: String, nowMs: Long = clock()) {
        val current = list(employeeId)
        val filtered = current.filterNot {
            it.state == QueuedLeadState.SENT && nowMs - it.updatedAtMs >= SENT_RETENTION_MS
        }
        if (filtered.size != current.size) {
            write(employeeId, filtered)
        }
    }

    /** Drops all SENT entries once the employee has seen the list. */
    @Synchronized
    fun dropSent(employeeId: String) {
        val current = list(employeeId)
        val filtered = current.filterNot { it.state == QueuedLeadState.SENT }
        if (filtered.size != current.size) {
            write(employeeId, filtered)
        }
    }

    @Synchronized
    fun remove(employeeId: String, localId: String, deletePhoto: Boolean = false) {
        val current = list(employeeId).toMutableList()
        val removed = current.firstOrNull { it.localId == localId }
        current.removeAll { it.localId == localId }
        write(employeeId, current)
        if (deletePhoto && removed?.draft?.photoMediaKey != null) {
            mediaStore.delete(employeeId, removed.draft.photoMediaKey)
        }
    }

    private fun write(employeeId: String, items: List<QueuedLead>) {
        val key = keyFor(employeeId)
        if (items.isEmpty()) {
            secureStore.remove(key)
        } else {
            secureStore.putString(key, SessionJson.encodeToString(ListSerializer(QueuedLead.serializer()), items))
        }
    }

    private fun keyFor(employeeId: String): String =
        "sales_lead_queue_${employeeId.replace(Regex("[^a-zA-Z0-9._-]"), "_")}"

    companion object {
        const val SENT_RETENTION_MS = 24L * 60L * 60L * 1000L
    }
}

/** Plain-language display model for one rejected item returned in a correction assist ticket. */
data class SalesCorrectionItem(
    val itemLabel: String,
    val fieldLabel: String? = null,
    val reasonText: String,
    val remark: String? = null,
)

/** Parses untrusted JSON correction entries into plain labels; never exposes raw keys or reason codes. */
object SalesCorrectionParser {
    fun parse(elements: List<JsonElement>?, strings: SalesLeadsStrings): List<SalesCorrectionItem> {
        if (elements.isNullOrEmpty()) return emptyList()
        return elements.map { elem ->
            val obj = elem as? JsonObject
            val rawKey = obj?.get("key")?.jsonPrimitive?.contentOrNull?.trim().orEmpty()
            val rawField = obj?.get("field")?.jsonPrimitive?.contentOrNull?.trim()?.takeIf { it.isNotEmpty() }
            val reasonLabel = obj?.get("reasonLabel")?.jsonPrimitive?.contentOrNull?.trim()?.takeIf { it.isNotEmpty() }
            val remark = obj?.get("remark")?.jsonPrimitive?.contentOrNull?.trim()?.takeIf { it.isNotEmpty() }
            val itemLabel = strings.correctionItemLabels[rawKey] ?: strings.correctionItemUnknown
            val fieldLabel = rawField?.let { strings.correctionFieldLabels[it] }
            val reasonText = reasonLabel ?: if (remark == null) strings.correctionReasonFallback else ""
            SalesCorrectionItem(
                itemLabel = itemLabel,
                fieldLabel = fieldLabel,
                reasonText = reasonText,
                remark = remark,
            )
        }
    }
}

data class LeadFieldErrors(val byField: Map<String, String>)

object SalesLeadValidation {
    private val RMN_RE = Regex("^[6-9]\\d{9}$")
    private val PINCODE_RE = Regex("^\\d{6}$")
    private val EMAIL_RE = Regex("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$")

    fun validate(
        draft: LeadFormDraft,
        strings: SalesLeadsStrings,
        requirePhoto: Boolean = true,
        requireLocation: Boolean = true,
        rmnLocked: Boolean = false,
        originalRmn: String? = null,
    ): Map<String, String> {
        val errors = linkedMapOf<String, String>()
        if (requirePhoto && draft.photoMediaKey.isNullOrBlank() && draft.uploadedPhotoFileId.isNullOrBlank()) {
            errors["shopPhotoFileId"] = strings.shopPhotoRequiredError
        }
        if (requireLocation && draft.toGeoFix() == null) {
            errors["location"] = strings.locationMissingError
        }
        val customerName = draft.customerName.trim()
        if (customerName.isEmpty() || customerName.length > 120) {
            errors["customerName"] = strings.leadErrCustomerName
        }
        val shopName = draft.shopName.trim()
        if (shopName.isEmpty() || shopName.length > 160) {
            errors["shopName"] = strings.leadErrShopName
        }
        val rmn = draft.rmn.trim()
        if (rmnLocked && originalRmn != null && rmn != originalRmn) {
            errors["rmn"] = strings.leadErrRmnLocked
        } else if (!RMN_RE.matches(rmn)) {
            errors["rmn"] = strings.leadErrRmn
        }
        val addr = draft.shopAddress.trim()
        if (addr.isEmpty() || addr.length > 300) {
            errors["shopAddress"] = strings.leadErrShopAddress
        }
        if (!PINCODE_RE.matches(draft.pincode.trim())) {
            errors["pincode"] = strings.leadErrPincode
        }
        if (draft.city.trim().isEmpty() || draft.city.trim().length > 80) {
            errors["city"] = strings.leadErrCity
        }
        if (draft.district.trim().isEmpty() || draft.district.trim().length > 80) {
            errors["district"] = strings.leadErrDistrict
        }
        if (draft.state.trim().isEmpty() || draft.state.trim().length > 80) {
            errors["state"] = strings.leadErrState
        }
        if (draft.businessType.isBlank()) {
            errors["businessType"] = strings.leadErrBusinessType
        }
        if (draft.businessPotential.isBlank()) {
            errors["businessPotential"] = strings.leadErrBusinessPotential
        }
        val remarks = draft.remarks.trim()
        if (draft.outcome == "not_interested" && remarks.isEmpty()) {
            errors["remarks"] = strings.leadErrRemarksRequired
        } else if (remarks.length > 500) {
            errors["remarks"] = strings.leadErrRemarksRequired
        }
        if (draft.outcome == "prospect") {
            if (SalesDateTime.istDateTimeToIsoUtc(draft.nextVisitDate, draft.nextVisitTime) == null) {
                errors["nextVisitAt"] = strings.leadErrNextVisitRequired
            }
        } else if (draft.nextVisitDate.isNotBlank() || draft.nextVisitTime.isNotBlank()) {
            if (SalesDateTime.istDateTimeToIsoUtc(draft.nextVisitDate, draft.nextVisitTime) == null) {
                errors["nextVisitAt"] = strings.leadErrNextVisitRequired
            }
        }
        val email = draft.email.trim()
        if (email.isNotEmpty() && (!EMAIL_RE.matches(email) || email.length > 254)) {
            errors["email"] = strings.leadErrEmail
        }
        val alt = draft.alternateMobile.trim()
        if (alt.isNotEmpty() && !RMN_RE.matches(alt)) {
            errors["alternateMobile"] = strings.leadErrAlternateMobile
        }
        if (draft.competitor.trim().length > 120) {
            errors["competitor"] = strings.leadErrCompetitor
        }
        return errors
    }

    fun isValidRmn(value: String): Boolean = RMN_RE.matches(value.trim())

    fun parseFieldErrors(element: JsonElement?, strings: SalesLeadsStrings): Map<String, String> {
        val obj = element as? JsonObject ?: return emptyMap()
        return obj.mapValues { (field, value) ->
            val code = value.jsonPrimitive.contentOrNull.orEmpty()
            mapFieldErrorCode(field, code, strings)
        }
    }

    fun mapFieldErrorCode(field: String, code: String, strings: SalesLeadsStrings): String = when (code) {
        "FIELD_LEAD_CUSTOMER_NAME" -> strings.leadErrCustomerName
        "FIELD_LEAD_SHOP_NAME" -> strings.leadErrShopName
        "FIELD_LEAD_RMN" -> strings.leadErrRmn
        "FIELD_LEAD_RMN_LOCKED" -> strings.leadErrRmnLocked
        "FIELD_LEAD_SHOP_PHOTO" -> strings.shopPhotoRequiredError
        "FIELD_LEAD_SHOP_ADDRESS" -> strings.leadErrShopAddress
        "FIELD_LEAD_PINCODE" -> strings.leadErrPincode
        "FIELD_LEAD_CITY" -> strings.leadErrCity
        "FIELD_LEAD_DISTRICT" -> strings.leadErrDistrict
        "FIELD_LEAD_STATE" -> strings.leadErrState
        "FIELD_LEAD_BUSINESS_TYPE" -> strings.leadErrBusinessType
        "FIELD_LEAD_BUSINESS_POTENTIAL" -> strings.leadErrBusinessPotential
        "FIELD_LEAD_REMARKS" -> strings.leadErrRemarksRequired
        "FIELD_LEAD_NEXT_VISIT_AT" -> strings.leadErrNextVisitRequired
        "FIELD_LEAD_EMAIL" -> strings.leadErrEmail
        "FIELD_LEAD_ALTERNATE_MOBILE" -> strings.leadErrAlternateMobile
        "FIELD_LEAD_COMPETITOR" -> strings.leadErrCompetitor
        else -> if (code.isNotBlank() && !code.startsWith("FIELD_")) code else strings.leadErrInvalidField(field)
    }
}

interface SalesLeadsApi {
    suspend fun options(headers: Map<String, String>): FieldLeadsOptionsResponse
    suspend fun list(
        headers: Map<String, String>,
        status: String? = null,
        fromDate: String? = null,
        toDate: String? = null,
        limit: Int = 20,
        offset: Int = 0,
    ): FieldLeadsListResponse
    suspend fun search(headers: Map<String, String>, request: FieldLeadsSearchRequest): FieldLeadsSearchResponse
    suspend fun detail(headers: Map<String, String>, id: String): FieldLeadsDetailResponse
    suspend fun photoBytes(headers: Map<String, String>, id: String): ByteArray?
    suspend fun create(
        headers: Map<String, String>,
        idempotencyKey: String,
        geoFix: GeoFix,
        request: FieldLeadsCreateRequest,
    ): FieldLeadsCreateResponse
    suspend fun edit(
        headers: Map<String, String>,
        id: String,
        request: FieldLeadsEditRequest,
    ): FieldLeadsEditResponse
    suspend fun markNotInterested(
        headers: Map<String, String>,
        id: String,
        request: FieldLeadsMarkNotInterestedRequest,
    ): FieldLeadsMarkNotInterestedResponse
    suspend fun reopen(
        headers: Map<String, String>,
        id: String,
        request: FieldLeadsReopenRequest,
    ): FieldLeadsReopenResponse
    suspend fun remapOne(
        headers: Map<String, String>,
        id: String,
        request: FieldLeadsRemapOneRequest,
    ): FieldLeadsRemapOneResponse
    suspend fun issueAssistTicket(
        headers: Map<String, String>,
        leadId: String,
    ): FieldOnboardingAssistTicketResponse
    suspend fun teamList(
        headers: Map<String, String>,
        search: String? = null,
        limit: Int = 50,
        offset: Int = 0,
    ): FieldTeamListResponse
    suspend fun uploadPhoto(
        sdkBearerToken: String,
        bytes: ByteArray,
        mimeType: String,
    ): SdkFileUploadResponse
    suspend fun lookupPincode(
        sdkBearerToken: String,
        pincode: String,
    ): PincodeResult?
}

/** Exception preserving `fieldErrors` from BFF 422 VALIDATION_ERROR responses. */
class SalesLeadApiException(
    val auth: SessionAuthException,
    val fieldErrorsElement: JsonElement? = null,
) : Exception(auth.message, auth)

class DefaultSalesLeadsApi(
    private val transportProvider: () -> SessionTransport,
) : SalesLeadsApi {
    override suspend fun options(headers: Map<String, String>): FieldLeadsOptionsResponse =
        executeJson(FieldRoutes.fieldLeadsOptions(), headers = headers)

    override suspend fun list(
        headers: Map<String, String>,
        status: String?,
        fromDate: String?,
        toDate: String?,
        limit: Int,
        offset: Int,
    ): FieldLeadsListResponse {
        val params = buildList {
            if (!status.isNullOrBlank()) add("status=${enc(status)}")
            if (!fromDate.isNullOrBlank()) add("fromDate=${enc(fromDate)}")
            if (!toDate.isNullOrBlank()) add("toDate=${enc(toDate)}")
            add("limit=$limit")
            add("offset=$offset")
        }
        val base = FieldRoutes.fieldLeadsList()
        val path = "${base.path}?${params.joinToString("&")}"
        return executeJson(base.copy(path = path), headers = headers)
    }

    override suspend fun search(
        headers: Map<String, String>,
        request: FieldLeadsSearchRequest,
    ): FieldLeadsSearchResponse = executeJson(
        FieldRoutes.fieldLeadsSearch(),
        body = SessionJson.encodeToString(request),
        headers = headers,
    )

    override suspend fun detail(headers: Map<String, String>, id: String): FieldLeadsDetailResponse =
        executeJson(FieldRoutes.fieldLeadsDetail(id), headers = headers)

    override suspend fun photoBytes(headers: Map<String, String>, id: String): ByteArray? {
        val route = FieldRoutes.fieldLeadsPhoto(id)
        val response = runCatching {
            transportProvider().get(route.path, requiresAuth = true, headers = headers)
        }.getOrNull() ?: return null
        return if (response.status in 200..299 && response.body.isNotEmpty()) response.body else null
    }

    override suspend fun create(
        headers: Map<String, String>,
        idempotencyKey: String,
        geoFix: GeoFix,
        request: FieldLeadsCreateRequest,
    ): FieldLeadsCreateResponse {
        val merged = headers + mapOf(
            "Idempotency-Key" to idempotencyKey,
            "X-Geo" to formatGeoHeader(geoFix),
        )
        return executeJson(
            route = FieldRoutes.fieldLeadsCreate(),
            body = SessionJson.encodeToString(request),
            idempotencyKey = idempotencyKey,
            headers = merged,
        )
    }

    override suspend fun edit(
        headers: Map<String, String>,
        id: String,
        request: FieldLeadsEditRequest,
    ): FieldLeadsEditResponse = executeJson(
        route = FieldRoutes.fieldLeadsEdit(id),
        body = SessionJson.encodeToString(request),
        headers = headers,
    )

    override suspend fun markNotInterested(
        headers: Map<String, String>,
        id: String,
        request: FieldLeadsMarkNotInterestedRequest,
    ): FieldLeadsMarkNotInterestedResponse = executeJson(
        route = FieldRoutes.fieldLeadsMarkNotInterested(id),
        body = SessionJson.encodeToString(request),
        headers = headers,
    )

    override suspend fun reopen(
        headers: Map<String, String>,
        id: String,
        request: FieldLeadsReopenRequest,
    ): FieldLeadsReopenResponse = executeJson(
        route = FieldRoutes.fieldLeadsReopen(id),
        body = SessionJson.encodeToString(request),
        headers = headers,
    )

    override suspend fun remapOne(
        headers: Map<String, String>,
        id: String,
        request: FieldLeadsRemapOneRequest,
    ): FieldLeadsRemapOneResponse = executeJson(
        route = FieldRoutes.fieldLeadsRemapOne(id),
        body = SessionJson.encodeToString(request),
        headers = headers,
    )

    override suspend fun issueAssistTicket(
        headers: Map<String, String>,
        leadId: String,
    ): FieldOnboardingAssistTicketResponse = executeJson(
        route = FieldRoutes.fieldOnboardingAssistTicket(),
        body = SessionJson.encodeToString(FieldOnboardingAssistTicketRequest(leadId = leadId)),
        headers = headers,
    )

    override suspend fun teamList(
        headers: Map<String, String>,
        search: String?,
        limit: Int,
        offset: Int,
    ): FieldTeamListResponse {
        val params = buildList {
            if (!search.isNullOrBlank()) add("search=${enc(search)}")
            add("limit=$limit")
            add("offset=$offset")
        }
        val base = FieldRoutes.fieldTeamList()
        return executeJson(base.copy(path = "${base.path}?${params.joinToString("&")}"), headers = headers)
    }

    override suspend fun uploadPhoto(
        sdkBearerToken: String,
        bytes: ByteArray,
        mimeType: String,
    ): SdkFileUploadResponse {
        val response = try {
            transportProvider().postBytes(
                pathOrUrl = ApiPaths.FILES_UPLOAD,
                bytes = bytes,
                contentType = mimeType,
                idempotencyKey = null,
                requiresAuth = false,
                headers = mapOf("Authorization" to "Bearer $sdkBearerToken"),
            )
        } catch (error: KitError) {
            throw SalesLeadApiException(error.toSalesAuthException())
        }
        response.sessionProblem()?.let { problem ->
            throw SalesLeadApiException(problem.toSalesAuthException(), problem.fieldErrors)
        }
        return SessionJson.decodeFromString(response.bodyText)
    }

    override suspend fun lookupPincode(
        sdkBearerToken: String,
        pincode: String,
    ): PincodeResult? {
        val response = runCatching {
            transportProvider().get(
                pathOrUrl = ApiPaths.lookupPincode(pincode),
                requiresAuth = false,
                headers = mapOf("Authorization" to "Bearer $sdkBearerToken"),
            )
        }.getOrNull() ?: return null
        if (response.status !in 200..299) return null
        return runCatching { parsePincodeResponse(pincode, response.bodyText) }.getOrNull()
    }

    private fun parsePincodeResponse(pincode: String, rawJson: String): PincodeResult {
        val root = SessionJson.parseToJsonElement(rawJson)
        val array: JsonArray = when (root) {
            is JsonArray -> root
            is JsonObject -> {
                root["postOffices"]?.jsonArray
                    ?: root["data"]?.jsonObject?.get("postOffices")?.jsonArray
                    ?: root["items"]?.jsonArray
                    ?: JsonArray(emptyList())
            }
            else -> JsonArray(emptyList())
        }
        val entries = array.mapNotNull { elem ->
            val obj = elem.jsonObject
            val name = obj["name"]?.jsonPrimitive?.contentOrNull?.trim()
                ?: obj["postOffice"]?.jsonPrimitive?.contentOrNull?.trim()
                ?: return@mapNotNull null
            PostOfficeEntry(
                name = name,
                city = obj["city"]?.jsonPrimitive?.contentOrNull?.trim().orEmpty(),
                district = obj["district"]?.jsonPrimitive?.contentOrNull?.trim().orEmpty(),
                state = obj["state"]?.jsonPrimitive?.contentOrNull?.trim().orEmpty(),
            )
        }
        return PincodeResult(pincode = pincode, postOffices = entries)
    }

    private suspend inline fun <reified Res> executeJson(
        route: FieldRoute,
        body: String = "{}",
        idempotencyKey: String? = null,
        headers: Map<String, String> = emptyMap(),
    ): Res {
        val response = try {
            when (route.method) {
                FieldHttpMethod.GET -> transportProvider().get(route.path, route.requiresAuth, headers)
                FieldHttpMethod.POST -> transportProvider().postJson(route.path, body, idempotencyKey, route.requiresAuth, headers, route.requiresIntegrity)
                FieldHttpMethod.PUT -> transportProvider().putJson(route.path, body, idempotencyKey, route.requiresAuth, headers, route.requiresIntegrity)
                FieldHttpMethod.PATCH -> transportProvider().patchJson(route.path, body, idempotencyKey, route.requiresAuth, headers, route.requiresIntegrity)
                FieldHttpMethod.DELETE -> transportProvider().delete(route.path, idempotencyKey, route.requiresAuth, headers, route.requiresIntegrity)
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
}
