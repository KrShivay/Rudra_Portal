package com.application.rdagent.common.money

import com.application.rdagent.common.net.AppJson
import dev.rd.kit.core.log.Diagnostics
import dev.rd.kit.core.log.LogLevel
import dev.rd.kit.core.store.SecureStore
import dev.rd.kit.core.store.TamperDetectedException
import kotlinx.serialization.Serializable
import kotlinx.serialization.SerializationException
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject

@Serializable
data class PendingMoneyRecord(
    val serviceId: String,
    val idempotencyKey: String,
    val routePath: String,
    val bodyWithoutTpinJson: String,
    val createdAt: Long,
)

class PendingMoneyStore private constructor(
    private val store: SecureStore?,
    private val clock: () -> Long,
    private val lock: Any,
) {
    constructor(store: SecureStore, clock: () -> Long = System::currentTimeMillis) :
        this(store, clock, store)

    private var inMemory: List<PendingMoneyRecord> = emptyList()

    /** True until the agent is told that a saved payment could not be kept (see [acknowledgeCheck]). */
    fun needsCheck(): Boolean = synchronized(lock) { store?.hasSetAside(STORE_KEY) == true }

    fun acknowledgeCheck() = synchronized(lock) { store?.markSetAsideSeen(STORE_KEY) }

    /** Keeps saved payments that can no longer be resumed (the device binding was lost) and flags them. */
    fun setAsideSaved() = synchronized(lock) {
        if (readCurrent().isNotEmpty()) store?.setAside(STORE_KEY)
    }

    fun records(): List<PendingMoneyRecord> = synchronized(lock) { readCurrent() }

    internal fun save(record: PendingMoneyRecord) = synchronized(lock) {
        val clean = record.copy(
            bodyWithoutTpinJson = AppJson.parseToJsonElement(record.bodyWithoutTpinJson).withoutTpin().toString(),
        )
        write(readCurrent().filterNot { it.idempotencyKey == clean.idempotencyKey } + clean)
    }

    internal fun remove(idempotencyKey: String) = synchronized(lock) {
        write(readCurrent().filterNot { it.idempotencyKey == idempotencyKey })
    }

    private fun readCurrent(): List<PendingMoneyRecord> {
        val records = if (store == null) inMemory else load(store)
        val oldest = clock() - MAX_AGE_MS
        val current = records.filter { it.createdAt >= oldest }
        if (current.size != records.size) write(current)
        return current
    }

    /** A damaged entry is set aside and flagged: never a crash, never silently dropped. */
    private fun load(store: SecureStore): List<PendingMoneyRecord> = try {
        store.getString(STORE_KEY)?.let { AppJson.decodeFromString(serializer, it) }.orEmpty()
    } catch (_: TamperDetectedException) {
        discard(store)
    } catch (_: SerializationException) {
        discard(store)
    }

    private fun discard(store: SecureStore): List<PendingMoneyRecord> {
        store.setAside(STORE_KEY)
        Diagnostics.shared.log(LogLevel.WARN, "PendingMoneyStore", "damaged pending payment entry set aside")
        Diagnostics.shared.breadcrumb("money", "damaged pending payment entry set aside", LogLevel.WARN)
        return emptyList()
    }

    private fun write(records: List<PendingMoneyRecord>) {
        if (store == null) {
            inMemory = records
        } else if (records.isEmpty()) {
            store.remove(STORE_KEY)
        } else {
            store.putString(STORE_KEY, AppJson.encodeToString(serializer, records))
        }
    }

    companion object {
        private const val STORE_KEY = "agent.pending-money"
        internal const val MAX_AGE_MS = 24 * 60 * 60 * 1_000L
        private val serializer = ListSerializer(PendingMoneyRecord.serializer())

        fun inMemory(clock: () -> Long = System::currentTimeMillis): PendingMoneyStore =
            PendingMoneyStore(null, clock, Any())
    }
}

internal fun JsonElement.withoutTpin(): JsonElement = when (this) {
    is JsonObject -> JsonObject(filterKeys { !it.equals("tpin", ignoreCase = true) }.mapValues { it.value.withoutTpin() })
    is JsonArray -> JsonArray(map { it.withoutTpin() })
    else -> this
}

