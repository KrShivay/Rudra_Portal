package dev.rd.kit.forms.submit

import android.content.Context
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import dev.rd.kit.core.FieldKit
import dev.rd.kit.core.KitError
import dev.rd.kit.core.PendingSubmission
import dev.rd.kit.core.config.JourneyConfig
import dev.rd.kit.core.config.SdkConfigJson
import dev.rd.kit.core.http.KitHttpClient
import dev.rd.kit.core.store.SecureStore
import dev.rd.kit.forms.DraftStore
import dev.rd.kit.forms.JsonHelpers
import java.util.UUID
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.Serializable
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.encodeToString

@Serializable
data class QueuedAttachmentDto(
    val fieldKey: String,
    val path: String,
    val mimeType: String,
    val fileName: String,
)

@Serializable
data class QueuedSubmission(
    val localId: String,
    val journeyId: String,
    val targetId: String,
    val idempotencyKey: String,
    val journeyJson: String,
    val valuesJson: String,
    val attachments: List<QueuedAttachmentDto> = emptyList(),
    val createdAtMillis: Long,
    val attempts: Int = 0,
    val waitingForAuth: Boolean = false,
) {
    override fun toString(): String =
        "QueuedSubmission(localId=$localId, journeyId=$journeyId, attempts=$attempts, <redacted>)"

    internal val fileAttachments: List<FileAttachmentRef>
        get() = attachments.map { FileAttachmentRef(it.fieldKey, it.path, it.mimeType, it.fileName) }
}

private val QueuedSubmission.attachments: List<FileAttachmentRef>
    get() = fileAttachments

sealed interface FlushResult {
    data class Done(val sentCount: Int, val remainingCount: Int) : FlushResult
    data class RetryNeeded(val sentCount: Int, val remainingCount: Int) : FlushResult
}

/**
 * Encrypted offline submission queue backed by [SecureStore] and WorkManager.
 * Guarantees each queued submission keeps its original [idempotencyKey] across retries
 * so reconnecting produces at most one server record.
 */
class SubmissionQueue(
    private val secureStore: SecureStore,
    private val submitter: FormSubmitter,
    private val scheduleWork: (() -> Unit)? = null,
    private val clock: () -> Long = System::currentTimeMillis,
    private val newId: () -> String = { UUID.randomUUID().toString() },
) {
    private val mutex = Mutex()
    private val pendingFlow = MutableStateFlow(loadPendingSummaries())
    val pending: StateFlow<List<PendingSubmission>> = pendingFlow.asStateFlow()

    suspend fun enqueue(
        journey: JourneyConfig,
        targetId: String,
        values: Map<String, Any?>,
        attachments: List<FileAttachmentRef>,
        idempotencyKey: String,
    ): String = mutex.withLock {
        val localId = newId()
        val sensitiveKeys = DraftStore.collectSensitiveKeys(journey)
        val safeValues = values.filterKeys { it !in sensitiveKeys }
        val item = QueuedSubmission(
            localId = localId,
            journeyId = journey.id,
            targetId = targetId,
            idempotencyKey = idempotencyKey,
            journeyJson = SdkConfigJson.encodeToString(journey),
            valuesJson = SdkConfigJson.encodeToString(JsonHelpers.mapToJsonObject(safeValues)),
            attachments = attachments.map {
                QueuedAttachmentDto(it.fieldKey, it.path, it.mimeType, it.fileName)
            },
            createdAtMillis = clock(),
        )
        val current = readAllLocked().toMutableList()
        current.add(item)
        writeAllLocked(current)
        publishPending(current)
        scheduleWork?.invoke()
        localId
    }

    suspend fun flush(client: KitHttpClient): FlushResult = mutex.withLock {
        val items = readAllLocked().toMutableList()
        if (items.isEmpty()) {
            publishPending(items)
            return@withLock FlushResult.Done(0, 0)
        }

        var sent = 0
        var retryNeeded = false
        val remaining = mutableListOf<QueuedSubmission>()

        for (index in items.indices) {
            val item = items[index]
            val outcome = try {
                submitter.executeQueuedItem(client, item)
            } catch (_: KitError.Network) {
                retryNeeded = true
                remaining.addAll(items.subList(index, items.size))
                break
            } catch (_: KitError.Timeout) {
                retryNeeded = true
                remaining.addAll(items.subList(index, items.size))
                break
            } catch (e: KitError.SessionExpired) {
                remaining.add(item.copy(waitingForAuth = e.waitingForAuth, attempts = item.attempts + 1))
                retryNeeded = true
                continue
            } catch (_: KitError) {
                // Non-retryable client/server error: drop from queue to avoid infinite loop
                continue
            }

            when (outcome) {
                is SubmitOutcome.Success -> {
                    sent += 1
                    FormSubmitter.cleanupLocalFiles(item.fileAttachments)
                }
                is SubmitOutcome.SessionExpired -> {
                    remaining.add(item.copy(waitingForAuth = outcome.waitingForAuth, attempts = item.attempts + 1))
                    retryNeeded = true
                }
                is SubmitOutcome.Queued -> {
                    remaining.add(item.copy(attempts = item.attempts + 1))
                    retryNeeded = true
                }
                is SubmitOutcome.Rejected,
                is SubmitOutcome.OriginNotAllowed,
                -> {
                    // Non-retryable rejection: do not re-enqueue
                }
            }
        }

        writeAllLocked(remaining)
        publishPending(remaining)

        if (retryNeeded && remaining.isNotEmpty()) {
            FlushResult.RetryNeeded(sentCount = sent, remainingCount = remaining.size)
        } else {
            FlushResult.Done(sentCount = sent, remainingCount = remaining.size)
        }
    }

    fun listItems(): List<QueuedSubmission> = readAllLocked()

    private fun readAllLocked(): List<QueuedSubmission> {
        val raw = runCatching { secureStore.getString(QUEUE_KEY) }.getOrNull() ?: return emptyList()
        return runCatching {
            SdkConfigJson.decodeFromString(ListSerializer(QueuedSubmission.serializer()), raw)
        }.getOrDefault(emptyList())
    }

    private fun writeAllLocked(items: List<QueuedSubmission>) {
        if (items.isEmpty()) {
            secureStore.remove(QUEUE_KEY)
        } else {
            secureStore.putString(
                QUEUE_KEY,
                SdkConfigJson.encodeToString(ListSerializer(QueuedSubmission.serializer()), items),
            )
        }
    }

    private fun loadPendingSummaries(): List<PendingSubmission> =
        readAllLocked().map {
            PendingSubmission(
                localId = it.localId,
                journeyId = it.journeyId,
                createdAtMillis = it.createdAtMillis,
                waitingForAuth = it.waitingForAuth,
            )
        }

    private fun publishPending(items: List<QueuedSubmission>) {
        val summaries = items.map {
            PendingSubmission(
                localId = it.localId,
                journeyId = it.journeyId,
                createdAtMillis = it.createdAtMillis,
                waitingForAuth = it.waitingForAuth,
            )
        }
        pendingFlow.value = summaries
        if (FieldKit.isInitialized) {
            FieldKit.publishPendingSubmissions(summaries)
        }
    }

    companion object {
        private const val QUEUE_KEY = "forms_submission_queue_v1"
        private const val WORK_NAME = "dev.rd.kit.forms.submission_sync"

        @Volatile
        private var sharedInstance: SubmissionQueue? = null

        fun shared(context: Context): SubmissionQueue {
            sharedInstance?.let { return it }
            return synchronized(this) {
                sharedInstance ?: run {
                    val appContext = context.applicationContext
                    val store = if (FieldKit.isInitialized) {
                        FieldKit.secureStore
                    } else {
                        SecureStore(java.io.File(appContext.filesDir, "rd-kit/secure"))
                    }
                    SubmissionQueue(
                        secureStore = store,
                        submitter = FormSubmitter.fromFieldKit(addressLookup = ComputedFields.deviceAddressLookup(appContext)),
                        scheduleWork = { enqueueSyncWorker(appContext) },
                    ).also {
                        sharedInstance = it
                        if (FieldKit.isInitialized) {
                            FieldKit.publishPendingSubmissions(it.pending.value)
                        }
                    }
                }
            }
        }

        internal fun resetSharedForTests() {
            sharedInstance = null
        }

        fun enqueueSyncWorker(context: Context) {
            val constraints = Constraints.Builder()
                .setRequiredNetworkType(NetworkType.CONNECTED)
                .build()
            val request = OneTimeWorkRequestBuilder<SubmissionSyncWorker>()
                .setConstraints(constraints)
                .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
                .build()
            runCatching {
                WorkManager.getInstance(context.applicationContext)
                    .enqueueUniqueWork(WORK_NAME, ExistingWorkPolicy.KEEP, request)
            }
        }
    }
}
