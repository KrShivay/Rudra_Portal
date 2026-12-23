package dev.rd.kit.forms

import dev.rd.kit.core.KitError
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
import dev.rd.kit.core.config.SdkConfigJson
import dev.rd.kit.core.config.SubmitBodyFormat
import dev.rd.kit.core.config.SubmitFilesConfig
import dev.rd.kit.core.config.SubmitMethod
import dev.rd.kit.core.config.SubmitSuccessConfig
import dev.rd.kit.core.config.SubmitTarget
import dev.rd.kit.core.config.SubmitWire
import dev.rd.kit.core.config.TextRef
import dev.rd.kit.core.http.KitHttpClient
import dev.rd.kit.forms.submit.FormSubmitter
import dev.rd.kit.forms.submit.SubmitOutcome
import java.io.File
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class BffWireModeTest {
    @get:Rule
    val tmp = TemporaryFolder()
    private lateinit var server: MockWebServer
    private lateinit var photo: File
    private val ref = "0b8f3c1e-7a52-4c1d-8f0e-2a9d3b4c5d6e"

    @Before
    fun setUp() {
        server = MockWebServer().apply { start() }
        photo = tmp.newFile("p.jpg").apply { writeBytes(byteArrayOf(0xFF.toByte(), 0xD8.toByte(), 0xFF.toByte(), 1)) }
    }

    @After
    fun tearDown() = server.shutdown()

    private fun journey(wire: SubmitWire) = JourneyConfig(
        id = "j1", version = 7, minSdkVersion = "1.0.0",
        title = TextRef("t", "T"), entry = JourneyEntry(TextRef("e", "E"), TextRef("p", "P")),
        allowedOrigins = emptyList(), offline = OfflineConfig(false, false, 1),
        submitTargets = mapOf(
            "t" to SubmitTarget(
                endpoint = "bff:/sdk/forms/v1/submissions/j1",
                method = SubmitMethod.POST,
                body = SubmitBodyFormat.JSON,
                files = SubmitFilesConfig(FileUploadMode.UPLOAD_FIRST, null, "file", "fileRef"),
                staticFields = mapOf("isSchedule" to JsonPrimitive("Y")),
                success = SubmitSuccessConfig(HttpStatusMatcher.TwoXx),
                messagePath = "message", referencePath = "reference", wire = wire,
            ),
        ),
        steps = listOf(
            FormStep(
                id = "f", title = TextRef("ft", "F"), next = NextTarget.Direct("f"),
                pages = listOf(FormPage("p", fields = listOf(FormField(key = "name", type = FieldType.TEXT)))),
            ),
        ),
        startStep = "f",
    )

    private fun submitter() = FormSubmitter(
        KitHttpClient.forLocalhostTest(server.url("/").toString(), authProvider = { mapOf("Authorization" to "Bearer t") }),
    )

    private val values get() = mapOf(
        "name" to "Ramesh",
        "shopImagePath" to mapOf("path" to photo.path, "mimeType" to "image/jpeg"),
    )

    private fun submit(wire: SubmitWire = SubmitWire.BFF): SubmitOutcome = runBlocking {
        submitter().submit(journey(wire), "t", values, idempotencyKey = "11111111-1111-4111-8111-111111111111")
    }

    @Test
    fun uploadsRawBytesThenPostsJourneyVersionValuesAndFiles() {
        server.enqueue(MockResponse().setResponseCode(201).setBody("""{"fileRef":"$ref","sha256":"x","mime":"image/jpeg","size":4}"""))
        server.enqueue(MockResponse().setResponseCode(201).setBody("""{"reference":"SDK-ABC","message":"Accepted"}"""))
        val out = submit() as SubmitOutcome.Success
        assertEquals("SDK-ABC", out.reference)
        assertEquals("Accepted", out.message)

        val up = server.takeRequest(5, TimeUnit.SECONDS)!!
        assertEquals("/sdk/files/v1", up.path)
        assertEquals("image/jpeg", up.getHeader("Content-Type"))
        assertEquals(4L, up.bodySize)
        assertEquals("Bearer t", up.getHeader("Authorization"))

        val post = server.takeRequest(5, TimeUnit.SECONDS)!!
        assertEquals("/sdk/forms/v1/submissions/j1", post.path)
        assertEquals("11111111-1111-4111-8111-111111111111", post.getHeader("Idempotency-Key"))
        val b = SdkConfigJson.parseToJsonElement(post.body.readUtf8()).jsonObject
        assertEquals(setOf("journeyVersion", "values", "files"), b.keys)
        assertEquals(7, b["journeyVersion"]!!.jsonPrimitive.content.toInt())
        val v = b["values"] as JsonObject
        assertEquals("Ramesh", v["name"]!!.jsonPrimitive.content)
        assertFalse("local photo path must not leave the device", v.containsKey("shopImagePath"))
        assertEquals(JsonArray(listOf(JsonPrimitive(ref))), (b["files"] as JsonObject)["shopImagePath"])
        assertFalse(b.containsKey("isSchedule")) // staticFields are a flat-mode feature
    }

    @Test
    fun flatModeIsStillTheDefault() {
        server.enqueue(MockResponse().setResponseCode(200).setBody("{}")) // upload
        server.enqueue(MockResponse().setResponseCode(200).setBody("{}"))
        // flat/multipart upload: the response has no fileRef-less path problem because resultPath is "fileRef" -> reject
        val out = submit(SubmitWire.FLAT)
        assertTrue(out is SubmitOutcome.Rejected && out.code == "UPLOAD_FAILED")
        val up = server.takeRequest(5, TimeUnit.SECONDS)!!
        assertTrue(up.getHeader("Content-Type")!!.startsWith("multipart/form-data"))
    }

    @Test
    fun problem422BecomesFieldErrors() {
        server.enqueue(MockResponse().setResponseCode(201).setBody("""{"fileRef":"$ref"}"""))
        server.enqueue(
            MockResponse().setResponseCode(422).setHeader("Content-Type", "application/problem+json")
                .setBody("""{"code":"SDK_VALIDATION_FAILED","detail":"Form validation failed","fields":{"name":["journey.x.name.required"]}}"""),
        )
        val out = submit() as SubmitOutcome.Rejected
        assertEquals("VALIDATION_ERROR", out.code)
        assertEquals(mapOf("name" to listOf("journey.x.name.required")), out.fieldErrors)
    }

    @Test
    fun staleVersion409IsARejection() {
        server.enqueue(MockResponse().setResponseCode(201).setBody("""{"fileRef":"$ref"}"""))
        server.enqueue(
            MockResponse().setResponseCode(409).setHeader("Content-Type", "application/problem+json")
                .setBody("""{"code":"CONFIG_VERSION_STALE","detail":"stale","currentVersion":8}"""),
        )
        val out = submit() as SubmitOutcome.Rejected
        assertEquals("CONFIG_VERSION_STALE", out.code)
    }

    @Test
    fun http401IsSessionExpiredAndNothingIsPosted() {
        server.enqueue(MockResponse().setResponseCode(401).setHeader("Content-Type", "application/problem+json").setBody("""{"detail":"expired"}"""))
        assertTrue(submit() is SubmitOutcome.SessionExpired)
        assertEquals(1, server.requestCount)
    }

    @Test
    fun uploadWithoutFileRefStopsBeforeThePost() {
        server.enqueue(MockResponse().setResponseCode(201).setBody("""{"nope":1}"""))
        val out = submit() as SubmitOutcome.Rejected
        assertEquals("UPLOAD_FAILED", out.code)
        assertEquals(1, server.requestCount)
    }

    @Test
    fun wireDefaultsToFlatWhenAbsentInJson() {
        val t = SdkConfigJson.decodeFromString<SubmitTarget>(
            """{"endpoint":"bff:/x","method":"POST","body":"json","success":{"httpStatus":"2xx"}}""",
        )
        assertEquals(SubmitWire.FLAT, t.wire)
        val b = SdkConfigJson.decodeFromString<SubmitTarget>(
            """{"endpoint":"bff:/x","method":"POST","body":"json","success":{"httpStatus":"2xx"},"wire":"bff"}""",
        )
        assertEquals(SubmitWire.BFF, b.wire)
        assertNotNull(KitError.Network())
    }
}
