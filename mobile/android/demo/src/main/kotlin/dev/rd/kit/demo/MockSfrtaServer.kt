package dev.rd.kit.demo

import java.io.BufferedInputStream
import java.io.ByteArrayOutputStream
import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket
import kotlin.concurrent.thread
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

/**
 * Debug-only stand-in for the sfrta gateway, so the shop-visit journey runs offline on the device.
 * It answers like sfrta does: `POST /uploadImage` (multipart `profile_pic`) returns
 * `responseData.imagePath`; `POST /prospect|/SaveExistingAgent|/onboarding|/denied` return
 * `responseCode` / `responseMessage`; a dead session is an HTML login page with HTTP 200.
 * Listens on 127.0.0.1 only. The `:demo` app has a debug variant only.
 */
internal class MockSfrtaServer {
    enum class Scenario(val label: String) {
        SUCCESS("Success"),
        BUSINESS_FAILURE("responseCode 500"),
        SESSION_EXPIRED("SSO HTML"),
        UPLOAD_FAILS("Upload fails"),
    }

    @Volatile
    var scenario: Scenario = Scenario.SUCCESS

    private val mutableLog = MutableStateFlow<List<String>>(emptyList())

    /** Newest last: `POST /uploadImage file=...`, then `POST /prospect ...`. */
    val log: StateFlow<List<String>> = mutableLog.asStateFlow()

    @Volatile
    private var server: ServerSocket? = null

    /** `http://127.0.0.1:<port>` once [start] has run. */
    val origin: String
        get() = "http://127.0.0.1:${requireNotNull(server) { "not started" }.localPort}"

    @Synchronized
    fun start() {
        if (server != null) return
        val socket = ServerSocket(0, 20, InetAddress.getByName("127.0.0.1"))
        server = socket
        thread(name = "mock-sfrta", isDaemon = true) {
            while (!socket.isClosed) {
                val client = runCatching { socket.accept() }.getOrNull() ?: break
                thread(name = "mock-sfrta-conn", isDaemon = true) { runCatching { handle(client) } }
            }
        }
    }

    @Synchronized
    fun stop() {
        server?.close()
        server = null
    }

    fun clearLog() {
        mutableLog.value = emptyList()
    }

    private fun note(line: String) {
        mutableLog.value = (mutableLog.value + line).takeLast(MAX_LOG)
    }

    private fun handle(socket: Socket) {
        socket.use { s -> serve(s) }
    }

    private fun serve(s: Socket) {
        val input = BufferedInputStream(s.getInputStream())
        val requestLine = readLine(input) ?: return
        val (method, path) = requestLine.split(' ').let { it[0] to it.getOrElse(1) { "/" } }
        var length = 0
        while (true) {
            val h = readLine(input) ?: break
            if (h.isEmpty()) break
            if (h.startsWith("content-length:", ignoreCase = true)) length = h.substringAfter(':').trim().toIntOrNull() ?: 0
        }
        val body = ByteArray(length).also { buf ->
            var read = 0
            while (read < length) {
                val n = input.read(buf, read, length - read)
                if (n < 0) break
                read += n
            }
        }
        val (status, contentType, payload) = route(method, path, body)
        val bytes = payload.toByteArray(Charsets.UTF_8)
        val head = "HTTP/1.1 $status\r\nContent-Type: $contentType\r\nContent-Length: ${bytes.size}\r\nConnection: close\r\n\r\n"
        s.getOutputStream().apply {
            write(head.toByteArray(Charsets.ISO_8859_1))
            write(bytes)
            flush()
        }
    }

    private fun route(method: String, path: String, body: ByteArray): Triple<String, String, String> {
        val expired = Triple("200 OK", "text/html", SSO_HTML)
        if (method == "GET" && path.startsWith("/sdk/options/v1/")) {
            // Stand-in for sfrta's GET /getDropdownDetails groups (demo values; the real lists are server data).
            return when (path.substringAfterLast('/').substringBefore('?')) {
                // "Name|flag" items carry sfrta-style flags (isTextRequired, isDateRequired, isTimeRequired).
                "callOutcomeData" -> ok(options("Payment made", "Promise to pay|isDateRequired", "Call back later|isTimeRequired", "Not reachable"))
                "nonPaymentReasonData" -> ok(options("Customer not available", "Business closed", "Cash issue", "Other|isTextRequired"))
                "businessTypeData" -> ok(options("Kirana", "Pharmacy", "Mobile shop", "Hardware"))
                "businessPotentialData" -> ok(options("High", "Medium", "Low"))
                "businessUpsellingData" -> ok(options("AePS", "DMT", "BBPS", "CMS"))
                "taskCategoryData" -> ok(options("New lead", "Follow-up"))
                "taskCategoryDataForCollection" -> ok(options("Loan collection", "Follow-up"))
                else -> Triple("404 Not Found", "text/plain", "not found")
            }
        }
        if (method != "POST") return Triple("404 Not Found", "text/plain", "not found")
        if (path == "/uploadImage") {
            val name = FILE_NAME_RE.find(String(body, Charsets.ISO_8859_1))?.groupValues?.get(1) ?: "?"
            note("POST /uploadImage file=$name")
            return when (scenario) {
                Scenario.SESSION_EXPIRED -> expired
                Scenario.UPLOAD_FAILS -> ok("""{"responseCode":"500","responseMessage":"Image upload failed (mock)"}""")
                else -> ok("""{"responseCode":"200","responseMessage":"Uploaded","responseData":{"imagePath":"/uploads/$name"}}""")
            }
        }
        if (path in SAVE_PATHS) {
            val json = runCatching { Json.parseToJsonElement(String(body, Charsets.UTF_8)).jsonObject }.getOrNull()
            note("POST $path ${summary(json)}")
            return when (scenario) {
                Scenario.SESSION_EXPIRED -> expired
                Scenario.BUSINESS_FAILURE ->
                    ok("""{"responseCode":"500","responseMessage":"Agent Data already saved (mock)"}""")
                else -> ok("""{"responseCode":"200","responseMessage":"Details saved successfully (mock)"}""")
            }
        }
        note("POST $path (unknown)")
        return Triple("404 Not Found", "text/plain", "not found")
    }

    private fun options(vararg names: String) = names.joinToString(",", "[", "]") {
        val name = it.substringBefore('|')
        val flag = it.substringAfter('|', "").takeIf { f -> f.isNotEmpty() }?.let { f -> ""","$f":true""" }.orEmpty()
        """{"value":"$name","label":"$name"$flag}"""
    }

    private fun ok(json: String) = Triple("200 OK", "application/json", json)

    /** Field names and a few wire values only, never customer data. */
    private fun summary(json: JsonObject?): String {
        if (json == null) return "(not JSON)"
        fun v(k: String) = json[k]?.let { runCatching { it.jsonPrimitive.content }.getOrNull() ?: it.toString() }
        val flags = listOf("isSchedule", "shopImagePath", "schedule", "startTime", "endTime", "requestType", "callOutcomeRemarks")
            .mapNotNull { k -> v(k)?.let { "$k=$it" } }
        return "keys=${json.size} ${flags.joinToString(" ")}"
    }

    private fun readLine(input: BufferedInputStream): String? {
        val out = ByteArrayOutputStream()
        while (true) {
            val b = input.read()
            if (b < 0) return if (out.size() == 0) null else out.toString(Charsets.ISO_8859_1.name())
            if (b == '\n'.code) break
            if (b != '\r'.code) out.write(b)
        }
        return out.toString(Charsets.ISO_8859_1.name())
    }

    private companion object {
        const val MAX_LOG = 12
        val SAVE_PATHS = setOf("/prospect", "/SaveExistingAgent", "/onboarding", "/denied", "/v1/saveCallData", "/saveAgentInfo")
        val FILE_NAME_RE = Regex("filename=\"([^\"]*)\"")
        const val SSO_HTML = "<!DOCTYPE html><html><head><title>Sign in</title></head><body>Sign in to continue (mock SSO page)</body></html>"
    }
}
