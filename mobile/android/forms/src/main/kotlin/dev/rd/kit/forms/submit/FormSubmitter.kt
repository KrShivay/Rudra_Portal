package dev.rd.kit.forms.submit

import dev.rd.kit.core.FieldKit
import dev.rd.kit.core.KitEnvironment
import dev.rd.kit.core.KitError
import dev.rd.kit.core.config.FileUploadMode
import dev.rd.kit.core.config.JourneyConfig
import dev.rd.kit.core.config.SdkConfigJson
import dev.rd.kit.core.config.SdkEvalContext
import dev.rd.kit.core.config.SdkEvaluator
import dev.rd.kit.core.config.SubmitBodyFormat
import dev.rd.kit.core.config.SubmitMethod
import dev.rd.kit.core.config.SubmitTarget
import dev.rd.kit.core.http.ApiPaths
import dev.rd.kit.core.http.KitHttpClient
import dev.rd.kit.forms.JsonHelpers
import java.io.File
import java.net.URI
import java.time.Instant
import java.util.UUID
import kotlinx.serialization.json.JsonElement

sealed interface SubmitOutcome {
    data class Success(
        val reference: String?,
        val message: String,
        val nextStep: String?,
    ) : SubmitOutcome

    data class Queued(
        val localId: String,
        val message: String,
    ) : SubmitOutcome

    data class Rejected(
        val code: String,
        val message: String,
        val fieldErrors: Map<String, List<String>> = emptyMap(),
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
) {
    suspend fun submit(
        journey: JourneyConfig,
        targetId: String,
        values: Map<String, Any?>,
        idempotencyKey: String = newId(),
        queue: SubmissionQueue? = null,
    ): SubmitOutcome {
        val target = journey.submitTargets[targetId]
            ?: return SubmitOutcome.Rejected("UNKNOWN_TARGET", "Unknown submit target: $targetId")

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
            SubmitOutcome.Rejected(e.code, e.message, e.fields)
        } catch (e: KitError.Server) {
            SubmitOutcome.Rejected(e.code, e.message)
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
        val ctx = SdkEvalContext(now = clock(), values = values)
        val mutableValues = values.toMutableMap()
        val filesCfg = target.files
        val inlineFiles = mutableListOf<KitHttpClient.MultipartFilePart>()

        if (filesCfg != null && attachments.isNotEmpty()) {
            when (filesCfg.mode) {
                FileUploadMode.UPLOAD_FIRST -> {
                    val uploadPath = resolveEndpoint(filesCfg.uploadEndpoint ?: ApiPaths.FILES_UPLOAD)
                    val originCheck = checkJourneyAllowedOrigin(journey, uploadPath)
                    if (originCheck != null) return originCheck

                    val uploadedRefsByField = linkedMapOf<String, MutableList<String>>()
                    attachments.forEachIndexed { idx, att ->
                        val file = File(att.path)
                        if (file.isFile) {
                            val resp = client.sendMultipart(
                                method = "POST",
                                pathOrUrl = uploadPath,
                                files = listOf(
                                    KitHttpClient.MultipartFilePart(
                                        fieldName = filesCfg.fileField,
                                        fileName = att.fileName,
                                        bytes = file.readBytes(),
                                        contentType = att.mimeType,
                                    ),
                                ),
                                idempotencyKey = "$idempotencyKey-file-$idx",
                            )
                            val parsed = runCatching {
                                JsonHelpers.jsonElementToAny(SdkConfigJson.parseToJsonElement(resp.bodyText))
                            }.getOrNull()
                            val ref = filesCfg.resultPath?.let { path ->
                                SdkEvaluator.readPath(parsed, path)?.toString()
                            } ?: parsed?.toString()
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

        val payload = SdkEvaluator.buildPayload(journey, targetId, mutableValues, ctx)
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
        fun fromFieldKit(): FormSubmitter {
            val isSim = FieldKit.isInitialized && FieldKit.config.environment == KitEnvironment.SIMULATED
            val client = if (FieldKit.isInitialized) FieldKit.httpClient else null
            return FormSubmitter(httpClient = client, simulated = isSim)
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
