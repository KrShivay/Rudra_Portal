package dev.rd.kit.forms.submit

import dev.rd.kit.core.FieldKit
import dev.rd.kit.core.KitEnvironment
import dev.rd.kit.core.KitError
import dev.rd.kit.core.config.CaptureStep
import dev.rd.kit.core.config.FieldType
import dev.rd.kit.core.config.FileUploadMode
import dev.rd.kit.core.config.FormStep
import dev.rd.kit.core.config.JourneyConfig
import dev.rd.kit.core.config.OPTION_FLAGS_SUFFIX
import dev.rd.kit.core.config.SdkConfigJson
import dev.rd.kit.core.config.SdkEvalContext
import dev.rd.kit.core.config.ScheduleStep
import dev.rd.kit.core.config.SdkEvaluator
import dev.rd.kit.core.config.SubmitBodyFormat
import dev.rd.kit.core.config.SubmitMethod
import dev.rd.kit.core.config.SubmitTarget
import dev.rd.kit.core.config.SubmitWire
import dev.rd.kit.core.http.ApiPaths
import dev.rd.kit.core.http.GeoFix
import dev.rd.kit.core.http.formatGeoHeader
import dev.rd.kit.core.http.KitHttpClient
import dev.rd.kit.forms.JsonHelpers
import dev.rd.kit.forms.attendance.AttendanceRules
import java.io.File
import java.net.URI
import java.time.Instant
import java.util.Locale
import java.util.UUID
import kotlinx.serialization.json.JsonElement

sealed interface SubmitOutcome {
    data class Success(
        val reference: String?,
        val message: String,
        val nextStep: String?,
        /** Attendance: the server answered an already-recorded event (HTTP 200, `duplicate: true`). */
        val duplicate: Boolean = false,
        /** Attendance: ISO instant the event was recorded. */
        val recordedAt: String? = null,
    ) : SubmitOutcome

    data class Queued(
        val localId: String,
        val message: String,
    ) : SubmitOutcome

    data class Rejected(
        val code: String,
        val message: String,
        val fieldErrors: Map<String, List<String>> = emptyMap(),
        /** The server problem `code`, when it differs from [code] (e.g. 422 is mapped to VALIDATION_ERROR). */
        val serverCode: String? = null,
    ) : SubmitOutcome

    data class SessionExpired(
        val message: String,
        val waitingForAuth: Boolean = false,
    ) : SubmitOutcome

    data class OriginNotAllowed(
        val origin: String,
        val message: String,
    ) : SubmitOutcome
}

data class FileAttachmentRef(
    val fieldKey: String,
    val path: String,
    val mimeType: String,
    val fileName: String,
)

/**
 * Executes a form submission against [KitHttpClient] (or simulated backend in debug).
 * - Checks origin allowlist against `journey.allowedOrigins` and `KitHttpClient`
 * - Uploads files (`uploadFirst` or `inline` multipart)
 * - Builds payload via [SdkEvaluator.buildPayload]
 * - Sends `Idempotency-Key` on every write
 * - Evaluates response via [SdkEvaluator.evaluateSuccess]
 * - Cleans up local temporary capture files once confirmed uploaded
 */
class FormSubmitter(
    private val httpClient: KitHttpClient?,
    private val simulated: Boolean = false,
    private val clock: () -> Instant = Instant::now,
    private val newId: () -> String = { UUID.randomUUID().toString() },
    /** Attendance: takes a new location fix when the one from the gate is too old to send. */
    private val freshFix: (suspend () -> GeoFix?)? = null,
    /** Reverse geocoder for `computed` address values (flat wire); null leaves them to their fallback. */
    private val addressLookup: AddressLookup? = null,
) {
    suspend fun submit(
        journey: JourneyConfig,
        targetId: String,
        values: Map<String, Any?>,
        idempotencyKey: String = newId(),
        queue: SubmissionQueue? = null,
        visitedStepIds: Collection<String>? = null,
    ): SubmitOutcome {
        val target = journey.submitTargets[targetId]
            ?: return SubmitOutcome.Rejected("UNKNOWN_TARGET", "Unknown submit target: $targetId")
        // Branching journeys keep values of steps the user left again; send only the visited path.
        @Suppress("NAME_SHADOWING")
        val values = if (visitedStepIds == null) values else restrictToVisited(journey, values, visitedStepIds)

        if (simulated) {
            cleanupLocalFiles(extractFileAttachments(values))
            return SubmitOutcome.Success(
                reference = "SIM-${idempotencyKey.take(8).uppercase()}",
                message = "Saved (simulated)",
                nextStep = null,
            )
        }

        val resolvedEndpoint = resolveEndpoint(target.endpoint)
        val originFailure = checkJourneyAllowedOrigin(journey, resolvedEndpoint)
        if (originFailure != null) {
            return originFailure
        }

        val client = httpClient ?: if (FieldKit.isInitialized) FieldKit.httpClient else null
        if (client == null) {
            return SubmitOutcome.Rejected("NOT_INITIALIZED", "FieldKit HTTP client is not initialized")
        }

        val attachments = extractFileAttachments(values)
        return try {
            executeNetworkSubmit(
                client = client,
                journey = journey,
                targetId = targetId,
                target = target,
                values = values,
                attachments = attachments,
                idempotencyKey = idempotencyKey,
            )
        } catch (e: KitError.OriginNotAllowed) {
            SubmitOutcome.OriginNotAllowed(e.origin, e.message)
        } catch (e: KitError.SessionExpired) {
            SubmitOutcome.SessionExpired(e.message, waitingForAuth = e.waitingForAuth)
        } catch (e: KitError.Validation) {
            SubmitOutcome.Rejected(e.code, e.message, e.fields, AttendanceRules.problemCode(e.problemBody))
        } catch (e: KitError.Server) {
            if (expiredByStatus(target, e.status, e.problemBody)) {
                SubmitOutcome.SessionExpired(e.message)
            } else {
                SubmitOutcome.Rejected(e.code, e.message, serverCode = AttendanceRules.problemCode(e.problemBody))
            }
        } catch (e: KitError.RateLimited) {
            SubmitOutcome.Rejected(e.code, e.message)
        } catch (e: KitError.Network) {
            enqueueOrFail(journey, targetId, values, attachments, idempotencyKey, queue, e.message)
        } catch (e: KitError.Timeout) {
            enqueueOrFail(journey, targetId, values, attachments, idempotencyKey, queue, e.message)
        }
    }

    internal suspend fun executeQueuedItem(
        client: KitHttpClient,
        item: QueuedSubmission,
    ): SubmitOutcome {
        val journey = SdkConfigJson.decodeFromString<JourneyConfig>(item.journeyJson)
        val target = journey.submitTargets[item.targetId]
            ?: return SubmitOutcome.Rejected("UNKNOWN_TARGET", "Unknown submit target: ${item.targetId}")
        val values = JsonHelpers.jsonObjectToMap(
            SdkConfigJson.parseToJsonElement(item.valuesJson) as kotlinx.serialization.json.JsonObject,
        )
        return executeNetworkSubmit(
            client = client,
            journey = journey,
            targetId = item.targetId,
            target = target,
            values = values,
            attachments = item.fileAttachments,
            idempotencyKey = item.idempotencyKey,
        )
    }

    private suspend fun executeNetworkSubmit(
        client: KitHttpClient,
        journey: JourneyConfig,
        targetId: String,
        target: SubmitTarget,
        values: Map<String, Any?>,
        attachments: List<FileAttachmentRef>,
        idempotencyKey: String,
    ): SubmitOutcome {
        if (target.wire == SubmitWire.BFF) {
            return executeBffSubmit(client, journey, target, values, attachments, idempotencyKey)
        }
        if (AttendanceRules.isAttendanceEndpoint(resolveEndpoint(target.endpoint))) {
            return executeAttendanceSubmit(client, journey, target, values, attachments, idempotencyKey)
        }
        val ctx = SdkEvalContext(now = clock(), values = values)
        val mutableValues = values.toMutableMap()
        val filesCfg = target.files
        val inlineFiles = mutableListOf<KitHttpClient.MultipartFilePart>()
        val uploadedRefsByField = linkedMapOf<String, MutableList<String>>()

        if (filesCfg != null && attachments.isNotEmpty()) {
            when (filesCfg.mode) {
                FileUploadMode.UPLOAD_FIRST -> {
                    val uploadPath = resolveEndpoint(filesCfg.uploadEndpoint ?: ApiPaths.FILES_UPLOAD)
                    val originCheck = checkJourneyAllowedOrigin(journey, uploadPath)
                    if (originCheck != null) return originCheck

                    attachments.forEachIndexed { idx, att ->
                        val file = File(att.path)
                        if (file.isFile) {
                            val uploadName = resolveUploadFileName(
                                pattern = filesCfg.fileNamePattern,
                                fallback = att.fileName,
                                index = idx,
                                payloadValues = payloadValuesByKey(journey, values),
                                now = ctx.now,
                            )
                            val resp = client.sendMultipart(
                                method = "POST",
                                pathOrUrl = uploadPath,
                                files = listOf(
                                    KitHttpClient.MultipartFilePart(
                                        fieldName = filesCfg.fileField,
                                        fileName = uploadName,
                                        bytes = file.readBytes(),
                                        contentType = att.mimeType,
                                    ),
                                ),
                                idempotencyKey = "$idempotencyKey-file-$idx",
                            )
                            if (expiredByStatus(target, resp.status, resp.bodyText)) {
                                return SubmitOutcome.SessionExpired("Session expired")
                            }
                            val parsed = runCatching {
                                JsonHelpers.jsonElementToAny(SdkConfigJson.parseToJsonElement(resp.bodyText))
                            }.getOrNull()
                            val ref = if (filesCfg.resultPath != null) {
                                SdkEvaluator.readPath(parsed, filesCfg.resultPath!!)?.toString()
                            } else {
                                parsed?.toString()
                            }
                            if (ref.isNullOrBlank() && filesCfg.resultPath != null) {
                                // The server did not accept the photo: stop before the POST.
                                val why = listOf("responseMessage", "message")
                                    .firstNotNullOfOrNull { SdkEvaluator.readPath(parsed, it) as? String }
                                return SubmitOutcome.Rejected(
                                    "UPLOAD_FAILED",
                                    why ?: "Could not complete request! Please try again.",
                                )
                            }
                            if (!ref.isNullOrBlank()) {
                                uploadedRefsByField.getOrPut(att.fieldKey) { mutableListOf() }.add(ref)
                            }
                        }
                    }
                    for ((fieldKey, refs) in uploadedRefsByField) {
                        mutableValues[fieldKey] = if (refs.size == 1) refs.first() else refs
                    }
                }
                FileUploadMode.INLINE -> {
                    attachments.forEach { att ->
                        val file = File(att.path)
                        if (file.isFile) {
                            inlineFiles.add(
                                KitHttpClient.MultipartFilePart(
                                    fieldName = filesCfg.fileField,
                                    fileName = att.fileName,
                                    bytes = file.readBytes(),
                                    contentType = att.mimeType,
                                ),
                            )
                        }
                    }
                }
            }
        }

        val payload = SdkEvaluator.buildPayload(journey, targetId, mutableValues, ctx).toMutableMap()
        addPayloadExtras(journey, target, mutableValues, uploadedRefsByField.keys, payload, ctx)
        ComputedFields.apply(journey, target, mutableValues, payload, addressLookup)
        val endpoint = resolveEndpoint(target.endpoint)
        val methodName = when (target.method) {
            SubmitMethod.POST -> "POST"
            SubmitMethod.PUT -> "PUT"
        }

        val rawResponse = when (target.body) {
            SubmitBodyFormat.JSON -> {
                val jsonBody = SdkConfigJson.encodeToString(
                    JsonElement.serializer(),
                    JsonHelpers.mapToJsonObject(payload),
                )
                if (target.method == SubmitMethod.PUT) {
                    client.putJson(endpoint, jsonBody, idempotencyKey = idempotencyKey)
                } else {
                    client.postJson(endpoint, jsonBody, idempotencyKey = idempotencyKey)
                }
            }
            SubmitBodyFormat.MULTIPART -> {
                val fieldsMap = payload.entries.associate { (k, v) ->
                    k to (v?.toString() ?: "")
                }
                client.sendMultipart(
                    method = methodName,
                    pathOrUrl = endpoint,
                    fields = fieldsMap,
                    files = inlineFiles,
                    idempotencyKey = idempotencyKey,
                )
            }
        }

        val parsedBody: Any? = runCatching {
            JsonHelpers.jsonElementToAny(SdkConfigJson.parseToJsonElement(rawResponse.bodyText))
        }.getOrElse { rawResponse.bodyText }

        val eval = SdkEvaluator.evaluateSuccess(target, rawResponse.status, parsedBody)
        if (eval.sessionExpired) {
            return SubmitOutcome.SessionExpired(eval.message ?: "Session expired")
        }
        if (!eval.ok) {
            return SubmitOutcome.Rejected(
                code = "SUBMIT_REJECTED",
                message = eval.message ?: "Submission rejected by server",
            )
        }

        cleanupLocalFiles(attachments)
        return SubmitOutcome.Success(
            reference = eval.reference,
            message = eval.message ?: "Submitted successfully",
            nextStep = eval.nextStep,
        )
    }

    /**
     * `wire: "bff"`: each photo goes as raw bytes to the SDK file route, then one JSON body
     * `{journeyVersion, values, files}` is posted. `values` are the visited field values by field key
     * (the server re-validates them); `files` maps each capture/photo key to its `fileRef`s.
     */
    private suspend fun executeBffSubmit(
        client: KitHttpClient,
        journey: JourneyConfig,
        target: SubmitTarget,
        values: Map<String, Any?>,
        attachments: List<FileAttachmentRef>,
        idempotencyKey: String,
    ): SubmitOutcome {
        val filesCfg = target.files
        val uploadPath = resolveEndpoint(filesCfg?.uploadEndpoint ?: ApiPaths.FILES_UPLOAD)
        val refPath = filesCfg?.resultPath ?: "fileRef"
        val refsByField = linkedMapOf<String, MutableList<String>>()
        attachments.forEachIndexed { idx, att ->
            val file = File(att.path)
            if (!file.isFile) return@forEachIndexed
            val resp = client.postBytes(
                pathOrUrl = uploadPath,
                bytes = file.readBytes(),
                contentType = att.mimeType,
                idempotencyKey = "$idempotencyKey-file-$idx",
            )
            val parsed = runCatching {
                JsonHelpers.jsonElementToAny(SdkConfigJson.parseToJsonElement(resp.bodyText))
            }.getOrNull()
            val ref = SdkEvaluator.readPath(parsed, refPath)?.toString()
            if (ref.isNullOrBlank()) {
                return SubmitOutcome.Rejected("UPLOAD_FAILED", "Could not complete request! Please try again.")
            }
            refsByField.getOrPut(att.fieldKey) { mutableListOf() }.add(ref)
        }
        val attachmentKeys = attachments.map { it.fieldKey }.toSet()
        val body = linkedMapOf<String, Any?>(
            "journeyVersion" to journey.version,
            "values" to values.filterKeys { it !in attachmentKeys && !it.endsWith(OPTION_FLAGS_SUFFIX) },
        )
        if (refsByField.isNotEmpty()) body["files"] = refsByField
        val raw = client.postJson(
            resolveEndpoint(target.endpoint),
            SdkConfigJson.encodeToString(JsonElement.serializer(), JsonHelpers.mapToJsonObject(body)),
            idempotencyKey = idempotencyKey,
        )
        val parsedBody: Any? = runCatching {
            JsonHelpers.jsonElementToAny(SdkConfigJson.parseToJsonElement(raw.bodyText))
        }.getOrElse { raw.bodyText }
        val eval = SdkEvaluator.evaluateSuccess(target, raw.status, parsedBody)
        if (eval.sessionExpired) return SubmitOutcome.SessionExpired(eval.message ?: "Session expired")
        if (!eval.ok) {
            return SubmitOutcome.Rejected("SUBMIT_REJECTED", eval.message ?: "Submission rejected by server")
        }
        cleanupLocalFiles(attachments)
        return SubmitOutcome.Success(eval.reference, eval.message ?: "Submitted successfully", eval.nextStep)
    }

    /**
     * `POST /sdk/attendance/v1/events`: the selfie goes as raw bytes to `/sdk/files/v1` (the route takes no
     * multipart), then one strict JSON body `{eventType, selfieFileRef, livenessPassed, [team], ...staticFields}`
     * is posted with the `Idempotency-Key` and an `X-Geo` header from the location gate's fix. A fix older than
     * [AttendanceRules.MAX_FIX_AGE_MS] is replaced through [freshFix] first; without one the submit stops here.
     */
    private suspend fun executeAttendanceSubmit(
        client: KitHttpClient,
        journey: JourneyConfig,
        target: SubmitTarget,
        values: Map<String, Any?>,
        attachments: List<FileAttachmentRef>,
        idempotencyKey: String,
    ): SubmitOutcome {
        val eventType = (plain(values["eventType"]) as? String)?.takeIf { it == "check_in" || it == "check_out" }
            ?: return SubmitOutcome.Rejected("EVENT_TYPE_MISSING", "Attendance event type is missing")
        val captureKey = journey.steps.filterIsInstance<CaptureStep>().firstOrNull()?.let { it.outputKey ?: it.id }
        val selfie = attachments.firstOrNull { it.fieldKey == captureKey } ?: attachments.firstOrNull()
        val file = selfie?.let { File(it.path) }?.takeIf { it.isFile }
            ?: return SubmitOutcome.Rejected("SELFIE_MISSING", "Selfie is missing")

        val stampKey = journey.steps.filterIsInstance<FormStep>()
            .flatMap { st -> st.pages.flatMap { it.fields } }
            .firstOrNull { it.type == FieldType.LOCATION_STAMP }?.key
        var fix = AttendanceRules.geoFixFromStamp(plain(stampKey?.let { values[it] }) as? Map<*, *>)

        val uploadPath = resolveEndpoint(target.files?.uploadEndpoint ?: ApiPaths.FILES_UPLOAD)
        val originCheck = checkJourneyAllowedOrigin(journey, uploadPath)
        if (originCheck != null) return originCheck
        val upload = client.postBytes(
            pathOrUrl = uploadPath,
            bytes = file.readBytes(),
            contentType = selfie.mimeType,
            idempotencyKey = "$idempotencyKey-file-0",
        )
        val uploaded = runCatching {
            JsonHelpers.jsonElementToAny(SdkConfigJson.parseToJsonElement(upload.bodyText))
        }.getOrNull()
        val fileRef = SdkEvaluator.readPath(uploaded, target.files?.resultPath ?: "fileRef")?.toString()
        if (fileRef.isNullOrBlank()) {
            return SubmitOutcome.Rejected("UPLOAD_FAILED", "Could not complete request! Please try again.")
        }

        if (fix == null || !AttendanceRules.isFresh(fix, clock().toEpochMilli())) {
            fix = freshFix?.invoke()
        }
        if (fix == null || !AttendanceRules.isFresh(fix, clock().toEpochMilli())) {
            val missing = stampKey == null || values[stampKey] == null
            return SubmitOutcome.Rejected(
                code = if (missing) "LOCATION_REQUIRED" else "LOCATION_STALE",
                message = "Your location is missing or out of date.",
                serverCode = if (missing) "LOCATION_REQUIRED" else "LOCATION_STALE",
            )
        }

        val livenessPassed = (plain(values[captureKey]) as? List<*>)
            ?.mapNotNull { (it as? Map<*, *>)?.get("livenessPassed") as? Boolean }
            ?.let { it.isNotEmpty() && it.all { ok -> ok } } ?: false
        val body = linkedMapOf<String, Any?>()
        for ((k, v) in target.staticFields.orEmpty()) body[k] = plain(v)
        body["eventType"] = eventType
        body["selfieFileRef"] = fileRef
        body["livenessPassed"] = livenessPassed
        (plain(values["team"]) as? String)?.takeIf { it.isNotBlank() }?.let { body["team"] = it }

        val raw = client.postJson(
            resolveEndpoint(target.endpoint),
            SdkConfigJson.encodeToString(JsonElement.serializer(), JsonHelpers.mapToJsonObject(body)),
            idempotencyKey = idempotencyKey,
            headers = mapOf("X-Geo" to formatGeoHeader(fix)),
        )
        val parsedBody: Any? = runCatching {
            JsonHelpers.jsonElementToAny(SdkConfigJson.parseToJsonElement(raw.bodyText))
        }.getOrElse { raw.bodyText }
        val eval = SdkEvaluator.evaluateSuccess(target, raw.status, parsedBody)
        if (eval.sessionExpired) return SubmitOutcome.SessionExpired(eval.message ?: "Session expired")
        if (!eval.ok) {
            return SubmitOutcome.Rejected("SUBMIT_REJECTED", eval.message ?: "Submission rejected by server")
        }
        cleanupLocalFiles(attachments)
        val map = parsedBody as? Map<*, *>
        return SubmitOutcome.Success(
            reference = eval.reference,
            message = eval.message.orEmpty(),
            nextStep = eval.nextStep,
            duplicate = map?.get("duplicate") == true,
            recordedAt = map?.get("recordedAt") as? String,
        )
    }

    private suspend fun enqueueOrFail(
        journey: JourneyConfig,
        targetId: String,
        values: Map<String, Any?>,
        attachments: List<FileAttachmentRef>,
        idempotencyKey: String,
        queue: SubmissionQueue?,
        errorMessage: String,
    ): SubmitOutcome {
        if (journey.offline.queue && queue != null) {
            val localId = queue.enqueue(
                journey = journey,
                targetId = targetId,
                values = values,
                attachments = attachments,
                idempotencyKey = idempotencyKey,
            )
            return SubmitOutcome.Queued(
                localId = localId,
                message = "Saved offline and queued for upload",
            )
        }
        return SubmitOutcome.Rejected("NETWORK_ERROR", errorMessage)
    }

    internal fun resolveEndpoint(endpoint: String): String =
        if (endpoint.startsWith("bff:")) endpoint.removePrefix("bff:") else endpoint

    private fun checkJourneyAllowedOrigin(journey: JourneyConfig, resolvedEndpoint: String): SubmitOutcome.OriginNotAllowed? {
        if (!resolvedEndpoint.startsWith("http://", ignoreCase = true) &&
            !resolvedEndpoint.startsWith("https://", ignoreCase = true)
        ) {
            return null
        }
        if (journey.allowedOrigins.isEmpty()) return null
        val uri = runCatching { URI(resolvedEndpoint) }.getOrNull() ?: return SubmitOutcome.OriginNotAllowed(
            resolvedEndpoint,
            "Invalid URL",
        )
        val defaultPort = if (uri.scheme.equals("https", ignoreCase = true)) 443 else 80
        val origin = if (uri.port == -1 || uri.port == defaultPort) {
            "${uri.scheme}://${uri.host}"
        } else {
            "${uri.scheme}://${uri.host}:${uri.port}"
        }
        val normalizedAllowed = journey.allowedOrigins.map { it.trimEnd('/') }.toSet()
        return if (origin !in normalizedAllowed) {
            SubmitOutcome.OriginNotAllowed(origin, "Origin is not in journey allowedOrigins: $origin")
        } else {
            null
        }
    }

    companion object {
        fun fromFieldKit(
            freshFix: (suspend () -> GeoFix?)? = null,
            addressLookup: AddressLookup? = null,
        ): FormSubmitter {
            val isSim = FieldKit.isInitialized && FieldKit.config.environment == KitEnvironment.SIMULATED
            val client = if (FieldKit.isInitialized) FieldKit.httpClient else null
            return FormSubmitter(httpClient = client, simulated = isSim, freshFix = freshFix, addressLookup = addressLookup)
        }

        private fun plain(v: Any?): Any? = if (v is JsonElement) JsonHelpers.jsonElementToAny(v) else v

        private val HTML_BODY_RE = Regex("<html|<body|<!doctype", RegexOption.IGNORE_CASE)
        private val FILE_TOKEN_RE = Regex("<([A-Za-z0-9_]+)>")
        private val UNSAFE_NAME_CHARS_RE = Regex("[^A-Za-z0-9._-]")

        /** True when [status] is listed in `sessionExpired` (HTML body, or a redirect, where there is no body). */
        internal fun expiredByStatus(target: SubmitTarget, status: Int, body: String?): Boolean {
            val cfg = target.sessionExpired ?: return false
            if (status !in cfg.httpStatus) return false
            return !cfg.htmlBody || status in 300..399 || (body != null && HTML_BODY_RE.containsMatchIn(body))
        }

        /** Drops values of form/schedule steps that are not in [visited]; other keys (prefill, capture) stay. */
        internal fun restrictToVisited(
            journey: JourneyConfig,
            values: Map<String, Any?>,
            visited: Collection<String>,
        ): Map<String, Any?> {
            val visitedSet = visited.toSet()
            val keep = mutableSetOf<String>()
            val drop = mutableSetOf<String>()
            for (step in journey.steps) {
                val keys = when (step) {
                    is FormStep -> step.pages.flatMap { p -> p.fields.map { it.key } }
                    is ScheduleStep -> scheduleKeys(step)
                    else -> continue
                }
                if (step.id in visitedSet) keep += keys else drop += keys
            }
            val toDrop = drop - keep
            return values.filterKeys { it !in toDrop }
        }

        private fun scheduleKeys(step: ScheduleStep): List<String> = listOf(
            step.dateKey ?: "schedule",
            step.startTimeKey ?: "startTime",
            step.endTimeKey ?: "endTime",
            "details",
            "remarks",
        )

        /** Visible, filled form values by wire name (`payloadKey`), used for upload file names. */
        private fun payloadValuesByKey(journey: JourneyConfig, values: Map<String, Any?>): Map<String, String> {
            val out = linkedMapOf<String, String>()
            for (step in journey.steps) {
                if (step !is FormStep) continue
                for (field in step.pages.flatMap { it.fields }) {
                    val v = plain(values[field.key]) as? String ?: continue
                    if (v.isNotBlank()) out.putIfAbsent(field.payloadKey ?: field.key, v)
                }
            }
            return out
        }

        /**
         * Applies `fileNamePattern`. `<timestamp>` = day of year (3 digits) + HHmmss, as sfrta names its photos;
         * `<mobile>` is the contact number; any other `<payloadKey>` reads that form value.
         */
        internal fun resolveUploadFileName(
            pattern: String?,
            fallback: String,
            index: Int,
            payloadValues: Map<String, String>,
            now: Instant,
        ): String {
            if (pattern.isNullOrBlank()) return fallback
            val zoned = now.atZone(SdkEvalContext.DEFAULT_TIME_ZONE)
            val stamp = String.format(
                Locale.ROOT, "%03d%02d%02d%02d",
                zoned.dayOfYear, zoned.hour, zoned.minute, zoned.second,
            )
            val name = FILE_TOKEN_RE.replace(pattern) { m ->
                val token = m.groupValues[1]
                val raw = when (token) {
                    "timestamp" -> stamp
                    "mobile" -> payloadValues["contactDetails"].orEmpty()
                    else -> payloadValues[token].orEmpty()
                }
                UNSAFE_NAME_CHARS_RE.replace(raw, "_")
            }
            if (index == 0) return name
            val dot = name.lastIndexOf('.')
            return if (dot > 0) "${name.substring(0, dot)}-$index${name.substring(dot)}" else "$name-$index"
        }

        /**
         * Wire fields that do not come from form fields: schedule values, host prefill, the uploaded photo
         * reference under the capture `outputKey`, and flat `latitude`/`longitude` from a location stamp.
         */
        private fun addPayloadExtras(
            journey: JourneyConfig,
            target: SubmitTarget,
            values: Map<String, Any?>,
            uploadedKeys: Set<String>,
            payload: MutableMap<String, Any?>,
            ctx: SdkEvalContext,
        ) {
            val added = linkedSetOf<String>()
            fun put(key: String, value: Any?) {
                if (value == null || payload.containsKey(key)) return
                payload[key] = value
                added += key
            }
            for (step in journey.steps) {
                when (step) {
                    is ScheduleStep -> for (key in scheduleKeys(step)) {
                        val v = plain(values[key])?.toString()?.trim()
                        if (!v.isNullOrEmpty()) put(key, v)
                    }
                    is CaptureStep -> {
                        val key = step.outputKey ?: step.id
                        if (key in uploadedKeys) put(key, plain(values[key]))
                    }
                    is FormStep -> for (field in step.pages.flatMap { it.fields }) {
                        if (field.type != FieldType.LOCATION_STAMP) continue
                        val stamp = plain(values[field.key]) as? Map<*, *> ?: continue
                        put("latitude", stamp["lat"])
                        put("longitude", stamp["lon"])
                    }
                    else -> Unit
                }
            }
            journey.prefill?.keys?.forEach { key -> put(key, plain(values[key])) }
            for (key in added) {
                val transforms = target.transforms?.get(key) ?: continue
                payload[key] = SdkEvaluator.applyTransforms(payload[key], transforms, ctx)
            }
        }

        internal fun extractFileAttachments(values: Map<String, Any?>): List<FileAttachmentRef> {
            val out = mutableListOf<FileAttachmentRef>()
            for ((key, raw) in values) {
                val list = when (raw) {
                    is List<*> -> raw
                    is Map<*, *> -> listOf(raw)
                    else -> continue
                }
                for (item in list) {
                    val map = item as? Map<*, *> ?: continue
                    val path = map["path"] as? String ?: continue
                    val mime = map["mimeType"] as? String ?: "image/jpeg"
                    val name = File(path).name.ifBlank { "upload.jpg" }
                    out.add(FileAttachmentRef(fieldKey = key, path = path, mimeType = mime, fileName = name))
                }
            }
            return out
        }

        internal fun cleanupLocalFiles(attachments: List<FileAttachmentRef>) {
            for (att in attachments) {
                runCatching {
                    val file = File(att.path)
                    if (file.isFile && file.absolutePath.contains("rd-kit")) {
                        file.delete()
                    }
                }
            }
        }
    }
}
