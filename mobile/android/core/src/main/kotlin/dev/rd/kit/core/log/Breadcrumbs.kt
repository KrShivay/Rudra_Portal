package dev.rd.kit.core.log

enum class LogLevel { DEBUG, INFO, WARN, ERROR }

/** One diagnostics event: a screen change, an API call or a session step. Already redacted. */
data class Breadcrumb(
    val timestampMs: Long,
    val category: String,
    val message: String,
    val level: LogLevel = LogLevel.INFO,
    val data: Map<String, String> = emptyMap(),
)

/** Fixed-size, thread-safe ring buffer: the newest [capacity] breadcrumbs, oldest dropped first. */
class BreadcrumbBuffer(val capacity: Int = 50) {
    private val items = ArrayDeque<Breadcrumb>(capacity)

    init {
        require(capacity > 0)
    }

    fun add(breadcrumb: Breadcrumb) = synchronized(items) {
        if (items.size == capacity) items.removeFirst()
        items.addLast(breadcrumb)
    }

    /** Oldest first. */
    fun snapshot(): List<Breadcrumb> = synchronized(items) { items.toList() }

    fun clear() = synchronized(items) { items.clear() }
}
