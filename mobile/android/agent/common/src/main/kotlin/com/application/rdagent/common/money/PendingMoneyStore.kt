package com.application.rdagent.common.money

import com.application.rdagent.common.net.AppJson
import dev.rd.kit.core.store.SecureStore
import kotlinx.serialization.Serializable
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
        val records = if (store == null) inMemory else {
            store.getString(STORE_KEY)?.let { AppJson.decodeFromString(serializer, it) }.orEmpty()
        }
        val oldest = clock() - MAX_AGE_MS
        val current = records.filter { it.createdAt >= oldest }
        if (current.size != records.size) write(current)
        return current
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

