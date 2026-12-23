package dev.rd.kit.demo

import dev.rd.kit.core.SimulatedBackend
import dev.rd.kit.core.SimulatedAttendance
import java.io.BufferedInputStream
import java.io.ByteArrayOutputStream
import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket
import kotlin.concurrent.thread
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/**
 * Debug-only loopback HTTP front for [SimulatedBackend.attendance], so the attendance journey runs its
 * real HTTP path (raw selfie upload, `Idempotency-Key`, `X-Geo`) with no network. 127.0.0.1 only.
 */
internal class AttendanceFakeServer(private val sim: SimulatedAttendance = SimulatedBackend.attendance) {
    private val mutableLog = MutableStateFlow<List<String>>(emptyList())

    /** Newest last, one line per request: method, path, status and the attendance headers. */
    val log: StateFlow<List<String>> = mutableLog.asStateFlow()

    @Volatile
    private var server: ServerSocket? = null

    val origin: String
        get() = "http://127.0.0.1:${requireNotNull(server) { "not started" }.localPort}"

    @Synchronized
    fun start() {
        if (server != null) return
        val socket = ServerSocket(0, 20, InetAddress.getByName("127.0.0.1"))
        server = socket
        thread(name = "fake-attendance", isDaemon = true) {
            while (!socket.isClosed) {
                val client = runCatching { socket.accept() }.getOrNull() ?: break
                thread(name = "fake-attendance-conn", isDaemon = true) { runCatching { client.use(::serve) } }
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

    private fun serve(s: Socket) {
        val input = BufferedInputStream(s.getInputStream())
        val requestLine = readLine(input) ?: return
        val parts = requestLine.split(' ')
        val method = parts[0]
        val path = parts.getOrElse(1) { "/" }.substringBefore('?')
        val headers = mutableMapOf<String, String>()
        while (true) {
            val h = readLine(input) ?: break
            if (h.isEmpty()) break
            headers[h.substringBefore(':').trim().lowercase()] = h.substringAfter(':').trim()
        }
        val length = headers["content-length"]?.toIntOrNull() ?: 0
        val body = ByteArray(length).also { buf ->
            var read = 0
            while (read < length) {
                val n = input.read(buf, read, length - read)
                if (n < 0) break
                read += n
            }
        }
        val res = when {
            method == "GET" && path == "/sdk/attendance/v1/today" -> sim.today()
            method == "POST" && path == "/sdk/files/v1" -> sim.upload(headers["content-type"], body.size)
            method == "POST" && path == "/sdk/attendance/v1/events" ->
                sim.event(headers["idempotency-key"], headers["x-geo"], String(body, Charsets.UTF_8))
            else -> SimulatedAttendance.Response(404, """{"code":"NOT_FOUND","message":"not found"}""")
        }
        note("$method $path -> ${res.status}" + (headers["x-geo"]?.let { " geo=${it.substringAfterLast(',', "?")}" } ?: ""))
        val bytes = res.body.toByteArray(Charsets.UTF_8)
        val head = "HTTP/1.1 ${res.status} X\r\nContent-Type: application/json\r\nContent-Length: ${bytes.size}\r\nConnection: close\r\n\r\n"
        s.getOutputStream().apply {
            write(head.toByteArray(Charsets.ISO_8859_1))
            write(bytes)
            flush()
        }
    }

    private fun note(line: String) {
        mutableLog.value = (mutableLog.value + line).takeLast(12)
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
}
