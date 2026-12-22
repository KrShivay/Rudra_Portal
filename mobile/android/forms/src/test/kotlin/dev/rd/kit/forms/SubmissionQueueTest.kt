package dev.rd.kit.forms

import dev.rd.kit.core.config.FieldType
import dev.rd.kit.core.config.FileUploadMode
import dev.rd.kit.core.config.FormField
import dev.rd.kit.core.config.FormPage
import dev.rd.kit.core.config.FormStep
import dev.rd.kit.core.config.HttpStatusMatcher
import dev.rd.kit.core.config.JourneyConfig
import dev.rd.kit.core.config.JourneyEntry
import dev.rd.kit.core.config.NextTarget
import dev.rd.kit.core.config.OfflineConfig
import dev.rd.kit.core.config.SessionExpiredConfig
import dev.rd.kit.core.config.SubmitBodyFormat
import dev.rd.kit.core.config.SubmitFilesConfig
import dev.rd.kit.core.config.SubmitMethod
import dev.rd.kit.core.config.SubmitSuccessConfig
import dev.rd.kit.core.config.SubmitTarget
import dev.rd.kit.core.config.TextRef
import dev.rd.kit.core.http.KitHttpClient
import dev.rd.kit.core.store.SecureStore
import dev.rd.kit.forms.submit.FlushResult
import dev.rd.kit.forms.submit.FormSubmitter
import dev.rd.kit.forms.submit.SubmissionQueue
import dev.rd.kit.forms.submit.SubmitOutcome
import java.io.File
import java.nio.file.Files
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.test.runTest
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.SocketPolicy
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

class SubmissionQueueTest {
    private lateinit var server: MockWebServer

    @Before
    fun setUp() {
        server = MockWebServer().apply { start() }
    }

    @After
    fun tearDown() {
        server.shutdown()
    }

    private fun testJourney(withUploadFirst: Boolean = false): JourneyConfig = JourneyConfig(
        id = "shop-visit",
        version = 1,
        minSdkVersion = "0.1.0",
        title = TextRef("t", "Shop Visit"),
        entry = JourneyEntry(TextRef("et", "E"), TextRef("ep", "P")),
        allowedOrigins = emptyList(),
        offline = OfflineConfig(drafts = true, queue = true, maxAgeHours = 24),
        submitTargets = mapOf(
            "prospect" to SubmitTarget(
                endpoint = "bff:/sdk/forms/v1/submissions/shop-visit",
                method = SubmitMethod.POST,
                body = SubmitBodyFormat.JSON,
                files = if (withUploadFirst) {
                    SubmitFilesConfig(
                        mode = FileUploadMode.UPLOAD_FIRST,
                        uploadEndpoint = "bff:/sdk/files/v1",
                        fileField = "profile_pic",
                        resultPath = "responseData.imagePath",
                    )
                } else {
                    null
                },
                success = SubmitSuccessConfig(HttpStatusMatcher.TwoXx),
                messagePath = "message",
                referencePath = "ref",
                sessionExpired = SessionExpiredConfig(listOf(302, 401, 403), htmlBody = true),
            ),
        ),
        steps = listOf(
            FormStep(
                id = "s1",
                title = TextRef("st", "Form"),
                pages = listOf(
                    FormPage(
                        id = "p1",
                        fields = listOf(
                            FormField(key = "customerName", type = FieldType.TEXT),
                            FormField(key = "shopPhoto", type = FieldType.PHOTO),
                            FormField(key = "aadhaar", type = FieldType.AADHAAR, sensitive = true),
                        ),
                    ),
                ),
                next = NextTarget.Direct("s1"),
            ),
        ),
        startStep = "s1",
    )

    @Test
    fun offlineSubmitThenReconnectCreatesExactlyOneServerRecordWithSameIdempotencyKey() = runTest {
        val dir = Files.createTempDirectory("forms-queue-test").toFile()
        try {
            // 1. Offline: disconnect after reading request (simulates network drop mid-flight)
            server.enqueue(MockResponse().setSocketPolicy(SocketPolicy.DISCONNECT_AFTER_REQUEST))

            var authHeaders: Map<String, String>? = mapOf("Authorization" to "Bearer tok-1")
            val client = KitHttpClient.forLocalhostTest(
                baseUrl = server.url("/").toString(),
                authProvider = { authHeaders },
            )
            val store = SecureStore(dir, TestAesGcmCipherEngine())
            val submitter = FormSubmitter(httpClient = client)
            var workerScheduled = 0
            val queue = SubmissionQueue(
                secureStore = store,
                submitter = submitter,
                scheduleWork = { workerScheduled += 1 },
            )

            val outcome = submitter.submit(
                journey = testJourney(),
                targetId = "prospect",
                values = mapOf("customerName" to "Ramesh", "aadhaar" to "234567890124"),
                idempotencyKey = "idem-fixed-123",
                queue = queue,
            )

            assertTrue("Expected Queued outcome, got $outcome", outcome is SubmitOutcome.Queued)
            assertEquals(1, workerScheduled)
            assertEquals(1, queue.listItems().size)
            assertEquals(1, queue.pending.value.size)

            // Take the failed offline attempt
            val firstReq = server.takeRequest(1, TimeUnit.SECONDS)
            assertEquals("idem-fixed-123", firstReq?.getHeader("Idempotency-Key"))

            // 2. Reconnect: server accepts submission
            server.enqueue(MockResponse().setResponseCode(200).setBody("""{"ref":"SUB-001","message":"Saved"}"""))

            val flushRes = queue.flush(client)
            assertTrue(flushRes is FlushResult.Done)
            assertEquals(1, (flushRes as FlushResult.Done).sentCount)
            assertEquals(0, flushRes.remainingCount)
            assertTrue(queue.listItems().isEmpty())
            assertTrue(queue.pending.value.isEmpty())

            // Verify server received exactly 1 successful request with the SAME Idempotency-Key
            val deliveredReq = server.takeRequest(1, TimeUnit.SECONDS)!!
            assertEquals("/sdk/forms/v1/submissions/shop-visit", deliveredReq.path)
            assertEquals("idem-fixed-123", deliveredReq.getHeader("Idempotency-Key"))
            val body = deliveredReq.body.readUtf8()
            assertTrue(body.contains("Ramesh"))
            // Sensitive field was stripped before queueing
            assertFalse(body.contains("234567890124"))

            // Flushing again sends 0 requests
            val secondFlush = queue.flush(client)
            assertEquals(FlushResult.Done(0, 0), secondFlush)
            assertEquals(2, server.requestCount) // 1 failed offline + 1 reconnected
        } finally {
            dir.deleteRecursively()
        }
    }

    @Test
    fun flushMarksWaitingForAuthWhenAuthProviderReturnsNull() = runTest {
        val dir = Files.createTempDirectory("forms-queue-auth").toFile()
        try {
            var authHeaders: Map<String, String>? = null
            val client = KitHttpClient.forLocalhostTest(
                baseUrl = server.url("/").toString(),
                authProvider = { authHeaders },
            )
            val store = SecureStore(dir, TestAesGcmCipherEngine())
            val submitter = FormSubmitter(httpClient = client)
            val queue = SubmissionQueue(secureStore = store, submitter = submitter)

            queue.enqueue(
                journey = testJourney(),
                targetId = "prospect",
                values = mapOf("customerName" to "Suresh"),
                attachments = emptyList(),
                idempotencyKey = "idem-auth-1",
            )

            val res1 = queue.flush(client)
            assertTrue(res1 is FlushResult.RetryNeeded)
            assertEquals(1, queue.pending.value.size)
            assertTrue(queue.pending.value.first().waitingForAuth)
            assertEquals(0, server.requestCount)

            // Sign in again -> flush succeeds
            authHeaders = mapOf("Authorization" to "Bearer fresh-tok")
            server.enqueue(MockResponse().setResponseCode(200).setBody("""{"ref":"SUB-002","message":"OK"}"""))
            val res2 = queue.flush(client)
            assertEquals(FlushResult.Done(1, 0), res2)
            assertEquals(1, server.requestCount)
        } finally {
            dir.deleteRecursively()
        }
    }

    @Test
    fun uploadFirstUploadsFileThenPostsJsonWithReturnedPath() = runTest {
        val dir = Files.createTempDirectory("forms-upload-first").toFile()
        val rdKitDir = File(dir, "rd-kit/session").apply { mkdirs() }
        val photoFile = File(rdKitDir, "shop.jpg").apply { writeBytes(byteArrayOf(9, 8, 7)) }
        try {
            server.enqueue(
                MockResponse().setResponseCode(200).setBody("""{"responseData":{"imagePath":"/uploads/shop_1.jpg"}}"""),
            )
            server.enqueue(
                MockResponse().setResponseCode(200).setBody("""{"ref":"SUB-003","message":"Uploaded & Saved"}"""),
            )
            val client = KitHttpClient.forLocalhostTest(
                baseUrl = server.url("/").toString(),
                authProvider = { mapOf("Authorization" to "Bearer t") },
            )
            val submitter = FormSubmitter(httpClient = client)
            val outcome = submitter.submit(
                journey = testJourney(withUploadFirst = true),
                targetId = "prospect",
                values = mapOf(
                    "customerName" to "Amit",
                    "shopPhoto" to listOf(mapOf("path" to photoFile.absolutePath, "mimeType" to "image/jpeg")),
                ),
                idempotencyKey = "idem-up-1",
            )

            assertTrue(outcome is SubmitOutcome.Success)
            assertEquals("SUB-003", (outcome as SubmitOutcome.Success).reference)
            assertFalse("Temp capture file should be deleted after upload", photoFile.exists())

            val uploadReq = server.takeRequest()
            assertEquals("/sdk/files/v1", uploadReq.path)
            assertTrue(uploadReq.body.readUtf8().contains("profile_pic"))

            val submitReq = server.takeRequest()
            assertEquals("/sdk/forms/v1/submissions/shop-visit", submitReq.path)
            assertTrue(submitReq.body.readUtf8().contains("/uploads/shop_1.jpg"))
        } finally {
            dir.deleteRecursively()
        }
    }
}
