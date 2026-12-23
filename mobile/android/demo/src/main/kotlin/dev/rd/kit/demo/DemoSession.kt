package dev.rd.kit.demo

/** Debug-only holder for the SDK bearer token pasted on the Shop visit page (BFF target). */
internal object DemoSession {
    @Volatile
    var bearer: String? = null

    val authProvider: suspend (origin: String) -> Map<String, String>? = {
        bearer?.trim()?.takeIf { it.isNotEmpty() }?.let { mapOf("Authorization" to "Bearer $it") }
    }
}
