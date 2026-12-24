package dev.rd.onboarding.bff

import dev.rd.onboarding.config.OnboardingConfigResponseDto
import dev.rd.onboarding.context.DeviceContextDto
import dev.rd.onboarding.context.DeviceContextHeaders
import dev.rd.onboarding.flow.Address
import dev.rd.onboarding.flow.BankCheck
import dev.rd.onboarding.flow.BusinessDetails
import dev.rd.onboarding.flow.Declarations
import dev.rd.onboarding.flow.DocumentKind
import dev.rd.onboarding.flow.PersonalDetails
import dev.rd.onboarding.flow.SmsDelivery
import java.io.File
import kotlinx.serialization.ExperimentalSerializationApi
import kotlinx.serialization.KSerializer
import kotlinx.serialization.descriptors.PolymorphicKind
import kotlinx.serialization.descriptors.SerialDescriptor
import kotlinx.serialization.descriptors.SerialKind
import kotlinx.serialization.descriptors.StructureKind
import kotlinx.serialization.descriptors.elementDescriptors
import kotlinx.serialization.descriptors.elementNames
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Drift guard. Every field name and enum value the SDK models use must exist in
 * contracts/bff-api/openapi.json, and every required request field must be sent.
 * It fails (it does not skip) when the file is missing or a path changed.
 */
@OptIn(ExperimentalSerializationApi::class)
class OpenApiContractTest {
    private val doc: JsonObject by lazy {
        val file = listOf("../../../contracts/bff-api/openapi.json", "../../contracts/bff-api/openapi.json")
            .map(::File).firstOrNull { it.isFile }
            ?: error("contracts/bff-api/openapi.json not found from ${File(".").absoluteFile}")
        Json.parseToJsonElement(file.readText()).jsonObject
    }

    private val paths get() = doc["paths"]!!.jsonObject

    private fun operation(path: String, method: String): JsonObject =
        paths[path]?.jsonObject?.get(method)?.jsonObject ?: error("OpenAPI has no $method $path")

    private fun response(path: String, method: String, status: String = "200"): List<JsonObject> =
        listOf(
            operation(path, method)["responses"]!!.jsonObject[status]!!.jsonObject["content"]!!.jsonObject.values.first()
                .jsonObject["schema"]!!.jsonObject,
        )

    private fun request(path: String, method: String): List<JsonObject> =
        listOf(
            operation(path, method)["requestBody"]!!.jsonObject["content"]!!.jsonObject["application/json"]!!
                .jsonObject["schema"]!!.jsonObject,
        )

    // The generator may move a schema to components; follow the reference.
    private fun resolve(node: JsonObject): JsonObject {
        val ref = (node["\$ref"] as? JsonPrimitive)?.content ?: return node
        var target: JsonObject = doc
        ref.removePrefix("#/").split("/").forEach { target = target[it]!!.jsonObject }
        return resolve(target)
    }

    // ---- Schema helpers. Alternatives (oneOf, anyOf, allOf) are merged into one set of properties.

    private fun variants(raw: JsonObject): List<JsonObject> {
        val node = resolve(raw)
        return listOf(node) + listOf("oneOf", "anyOf", "allOf").flatMap { key ->
            (node[key] as? JsonArray).orEmpty().flatMap { variants(it.jsonObject) }
        }
    }

    private fun properties(nodes: List<JsonObject>): Map<String, List<JsonObject>> =
        nodes.flatMap(::variants).flatMap { (it["properties"] as? JsonObject)?.entries.orEmpty() }
            .groupBy({ it.key }, { resolve(it.value.jsonObject) })

    private fun items(nodes: List<JsonObject>): List<JsonObject> =
        nodes.flatMap(::variants).mapNotNull { it["items"]?.jsonObject?.let(::resolve) }

    private fun enumValues(nodes: List<JsonObject>): Set<String> =
        nodes.flatMap(::variants).flatMap { (it["enum"] as? JsonArray).orEmpty() }
            .mapNotNull { (it as? JsonPrimitive)?.contentOrNull }.toSet()

    private fun check(descriptor: SerialDescriptor, nodes: List<JsonObject>, path: String, errors: MutableList<String>, request: Boolean) {
        when {
            descriptor.kind == SerialKind.ENUM -> {
                val allowed = enumValues(nodes)
                val sdk = descriptor.elementNames.toSet()
                // Sent values must be accepted by the server. Received values must be decodable by the SDK.
                if (request) (sdk - allowed).forEach { errors += "$path sends '$it', not in $allowed" }
                else (allowed - sdk).forEach { errors += "$path may receive '$it', the SDK enum only has $sdk" }
            }
            descriptor.kind == StructureKind.LIST -> check(descriptor.getElementDescriptor(0), items(nodes), "$path[]", errors, request)
            descriptor.kind == StructureKind.CLASS -> checkClass(descriptor, nodes, path, errors, request)
            descriptor.kind == PolymorphicKind.SEALED ->
                descriptor.getElementDescriptor(1).elementDescriptors.forEach { sub ->
                    // Pick the alternative whose discriminator ("kind") is this subclass.
                    val narrowed = nodes.flatMap(::variants).filter {
                        it["properties"] != null && sub.serialName in enumValues(properties(listOf(it))["kind"].orEmpty())
                    }
                    if (narrowed.isEmpty()) errors += "$path has no alternative for '${sub.serialName}'"
                    checkClass(sub, narrowed, "$path<${sub.serialName}>", errors, request)
                }
            else -> Unit
        }
    }

    private fun checkClass(descriptor: SerialDescriptor, nodes: List<JsonObject>, path: String, errors: MutableList<String>, request: Boolean) {
        val known = properties(nodes)
        // An open object (only additionalProperties) is opaque here, e.g. onboarding formSteps.*:
        // its shape is the sdk-config form step, checked by :core against contracts/sdk-config/schema.json.
        if (known.isEmpty() && nodes.flatMap(::variants).any { it["additionalProperties"] != null }) return
        for (index in 0 until descriptor.elementsCount) {
            val name = descriptor.getElementName(index)
            val child = known[name]
            if (child == null) errors += "$path.$name is not in the OpenAPI schema"
            else check(descriptor.getElementDescriptor(index), child, "$path.$name", errors, request)
        }
    }

    private fun assertMatches(serializer: KSerializer<*>, nodes: List<JsonObject>, label: String, request: Boolean = false) {
        val errors = mutableListOf<String>()
        check(serializer.descriptor, nodes, label, errors, request)
        assertTrue("Contract drift:\n" + errors.joinToString("\n"), errors.isEmpty())
    }

    // A request must also send everything the schema requires.
    private fun assertRequestMatches(serializer: KSerializer<*>, nodes: List<JsonObject>, label: String) {
        assertMatches(serializer, nodes, label, request = true)
        val sent = (0 until serializer.descriptor.elementsCount).map(serializer.descriptor::getElementName).toSet()
        nodes.forEach { node ->
            val required = (node["required"] as? JsonArray).orEmpty().map { it.toString().trim('"') }
            assertTrue("$label does not send required ${required - sent}", sent.containsAll(required))
        }
    }

    private fun sectionRequest(distinct: String): List<JsonObject> =
        request("/sdk/onboarding/v1/application/sections/{section}", "put").flatMap(::variants).filter {
            it["properties"] != null && properties(listOf(it))["data"]?.let { data -> distinct in properties(data) } == true
        }.also { assertEquals("one request variant has '$distinct'", 1, it.size) }

    // ---- Requests

    @Test fun sessionAndOtpRequestsMatch() {
        val base = "/sdk/onboarding/v1"
        assertRequestMatches(StartBody.serializer(), request("$base/sessions", "post"), "StartBody")
        assertRequestMatches(RekycBody.serializer(), request("$base/rekyc-sessions", "post"), "RekycBody")
        assertRequestMatches(CreateApplicationBody.serializer(), request("$base/application", "post"), "CreateApplicationBody")
        assertRequestMatches(OtpBody.serializer(), request("$base/sessions/{id}/otp/verify", "post"), "OtpBody")
        assertRequestMatches(EmailBody.serializer(), request("$base/application/email-otp", "post"), "EmailBody")
        assertRequestMatches(EmailVerifyBody.serializer(), request("$base/application/email-otp/verify", "post"), "EmailVerifyBody")
    }

    @Test fun sectionRequestsMatch() {
        val personal = SectionBody.serializer(PersonalDetails.serializer())
        assertRequestMatches(personal, sectionRequest("dob"), "SectionBody<Personal>")
        assertRequestMatches(SectionBody.serializer(Address.serializer()), sectionRequest("line1"), "SectionBody<Address>")
        assertRequestMatches(SectionBody.serializer(Declarations.serializer()), sectionRequest("politicallyExposed"), "SectionBody<Declarations>")
        assertRequestMatches(SectionBody.serializer(BusinessDetails.serializer()), sectionRequest("category"), "SectionBody<Business>")
    }

    @Test fun writeRequestsMatch() {
        val base = "/sdk/onboarding/v1/application"
        mapOf(
            "pan-check" to PanCheckBody.serializer(),
            "pan-declaration" to PanDeclarationBody.serializer(),
            "aadhaar-otp" to AadhaarStartBody.serializer(),
            "aadhaar-otp/resend" to AadhaarResendBody.serializer(),
            "aadhaar-otp/verify" to AadhaarVerifyBody.serializer(),
            "wallet" to WalletBody.serializer(),
            "gstin-check" to VersionBody.serializer(),
            "bank-checks" to BankStartBody.serializer(),
            "bank-mismatch-consent" to BankConsentBody.serializer(),
            "bank-ocr" to OcrBody.serializer(),
            "agreement-consent" to AgreementConsentBody.serializer(),
            "agreement" to VersionBody.serializer(),
            "esign" to VersionBody.serializer(),
            "submit" to SubmitBody.serializer(),
        ).forEach { (suffix, serializer) ->
            assertRequestMatches(serializer, request("$base/$suffix", "post"), suffix)
            val headers = operation("$base/$suffix", "post")["parameters"]!!.jsonArray.map { it.jsonObject["name"].toString().trim('"') }
            assertTrue("$suffix must accept idempotency-key", "idempotency-key" in headers)
        }
        listOf("sections/{section}").forEach {
            val headers = operation("$base/$it", "put")["parameters"]!!.jsonArray.map { p -> p.jsonObject["name"].toString().trim('"') }
            assertTrue("idempotency-key" in headers)
        }
    }

    // ---- Responses

    @Test fun applicationResponsesMatch() {
        val base = "/sdk/onboarding/v1"
        listOf(
            "$base/application" to "get",
            "$base/application/email-otp/verify" to "post",
            "$base/application/pan-check" to "post",
            "$base/application/aadhaar-otp/verify" to "post",
            "$base/application/wallet" to "post",
            "$base/application/bank-checks" to "post",
            "$base/application/bank-ocr" to "post",
            "$base/application/esign" to "post",
            "$base/application/submit" to "post",
            "$base/application/documents" to "post",
            "$base/application/sections/{section}" to "put",
        ).forEach { (path, method) -> assertMatches(ApplicationDto.serializer(), response(path, method), "$method $path") }
        assertMatches(TokenDto.serializer(), response("$base/application", "post"), "TokenDto")
        val states = response("$base/sessions/{id}/otp/verify", "post").flatMap(::variants)
            .mapNotNull { variant ->
                enumValues(properties(listOf(variant))["state"].orEmpty()).singleOrNull()?.let { it to variant }
            }.toMap()
        assertEquals(setOf("new", "draft", "submitted", "rejected", "registered"), states.keys)
        assertMatches(VerifiedApplicantDto.New.serializer(), listOf(states.getValue("new")), "new entry")
        assertMatches(VerifiedApplicantDto.Draft.serializer(), listOf(states.getValue("draft")), "draft entry")
        assertMatches(VerifiedApplicantDto.Submitted.serializer(), listOf(states.getValue("submitted")), "submitted entry")
        assertMatches(VerifiedApplicantDto.Rejected.serializer(), listOf(states.getValue("rejected")), "rejected entry")

    }

    @Test fun challengeStatusAndAttemptResponsesMatch() {
        val base = "/sdk/onboarding/v1"
        assertMatches(MobileChallengeDto.serializer(), response("$base/sessions", "post"), "sessions")
        assertMatches(MobileChallengeDto.serializer(), response("$base/rekyc-sessions", "post"), "rekyc-sessions")
        assertMatches(MobileChallengeDto.serializer(), response("$base/resume-sessions", "post"), "resume-sessions")
        assertMatches(MobileChallengeDto.serializer(), response("$base/sessions/{id}/otp/resend", "post"), "resend")
        assertMatches(SmsDelivery.serializer(), response("$base/sessions/{id}/otp/delivery", "get"), "SMS delivery")
        assertMatches(ChallengeDto.serializer(), response("$base/application/email-otp", "post"), "email-otp")
        assertMatches(StatusDto.serializer(), response("$base/application/status", "get"), "status")
        assertMatches(WalletDto.serializer(), response("$base/application/wallet/{attemptId}", "get"), "wallet attempt")
        assertMatches(EsignDto.serializer(), response("$base/application/esign/{attemptId}", "get"), "esign attempt")
        assertMatches(BankCheck.serializer(), response("$base/application/bank-checks/{attemptId}", "get"), "bank attempt")
        assertMatches(PincodeDto.serializer(), response("$base/lookups/pincodes/{pincode}", "get"), "pincode")
        assertMatches(IfscDto.serializer(), response("$base/lookups/ifsc/{ifsc}", "get"), "ifsc")
        assertMatches(LogoutDto.serializer(), response("$base/logout", "post"), "logout")
    }

    @Test fun problemResponseMatches() {
        listOf("400", "401", "409", "422", "429").forEach {
            assertMatches(ProblemDto.serializer(), response("/sdk/onboarding/v1/application", "get", it), "problem $it")
        }
    }

    // ---- Raw upload

    @Test fun uploadIsRawBodyWithTheQueryAndTypesTheSdkUses() {
        val upload = operation("/sdk/onboarding/v1/application/documents", "post")
        val content = upload["requestBody"]!!.jsonObject["content"]!!.jsonObject
        assertEquals(setOf("image/png", "image/jpeg", "application/pdf"), content.keys)
        assertTrue("multipart is not used", content.keys.none { it.startsWith("multipart") })
        val parameters = upload["parameters"]!!.jsonArray.map { it.jsonObject }
        fun parameter(name: String) = parameters.single { it["name"].toString().trim('"') == name }
        assertEquals("query", parameter("type")["in"].toString().trim('"'))
        assertEquals("query", parameter("expectedVersion")["in"].toString().trim('"'))
        assertEquals("header", parameter("idempotency-key")["in"].toString().trim('"'))
        val accepted = enumValues(listOf(parameter("type")["schema"]!!.jsonObject))
        val sent = DocumentKind.entries.filter { it != DocumentKind.SIGNED_AGREEMENT }
            .map { bffJson.encodeToString(DocumentKind.serializer(), it).trim('"') }
        assertTrue("upload types $sent vs $accepted", accepted.containsAll(sent))
    }

    @Test fun everyPathTheRepositoryCallsExists() {
        val used = listOf(
            "/sdk/onboarding/v1/sessions", "/sdk/onboarding/v1/rekyc-sessions",
            "/sdk/onboarding/v1/sessions/{id}/otp/resend",
            "/sdk/onboarding/v1/sessions/{id}/otp/verify", "/sdk/onboarding/v1/logout", "/sdk/onboarding/v1/application",
            "/sdk/onboarding/v1/application/status", "/sdk/onboarding/v1/application/sections/{section}",
            "/sdk/onboarding/v1/application/email-otp", "/sdk/onboarding/v1/application/email-otp/verify",
            "/sdk/onboarding/v1/lookups/pincodes/{pincode}", "/sdk/onboarding/v1/lookups/ifsc/{ifsc}",
            "/sdk/onboarding/v1/application/pan-check", "/sdk/onboarding/v1/application/pan-declaration",
            "/sdk/onboarding/v1/application/aadhaar-otp", "/sdk/onboarding/v1/application/aadhaar-otp/resend",
            "/sdk/onboarding/v1/application/aadhaar-otp/verify", "/sdk/onboarding/v1/application/wallet",
            "/sdk/onboarding/v1/application/wallet/{attemptId}", "/sdk/onboarding/v1/application/gstin-check",
            "/sdk/onboarding/v1/application/bank-checks", "/sdk/onboarding/v1/application/bank-checks/{attemptId}",
            "/sdk/onboarding/v1/application/bank-mismatch-consent", "/sdk/onboarding/v1/application/bank-ocr",
            "/sdk/onboarding/v1/application/agreement-consent", "/sdk/onboarding/v1/application/agreement",
            "/sdk/onboarding/v1/application/esign", "/sdk/onboarding/v1/application/esign/{attemptId}",
            "/sdk/onboarding/v1/application/documents", "/sdk/onboarding/v1/application/submit",
        )
        used.forEach { assertTrue("OpenAPI lacks $it", paths.containsKey(it)) }
    }

    @Test fun deviceContextHeadersBodyAndPolicyMatch() {
        val expectedHeaders = DeviceContextHeaders.ALL.map { it.lowercase() }.toSet()
        val onboardingOps = listOf(
            "/sdk/onboarding/v1/sessions" to "post",
            "/sdk/onboarding/v1/rekyc-sessions" to "post",
            "/sdk/onboarding/v1/application" to "post",
            "/sdk/onboarding/v1/sessions/{id}/otp/verify" to "post",
            "/sdk/onboarding/v1/sessions/{id}/otp/resend" to "post",
            "/sdk/onboarding/v1/application" to "get",
            "/sdk/onboarding/v1/application/status" to "get",
            "/sdk/onboarding/v1/application/email-otp" to "post",
            "/sdk/onboarding/v1/application/email-otp/verify" to "post",
            "/sdk/onboarding/v1/application/documents" to "post",
            "/sdk/onboarding/v1/application/submit" to "post",
        )
        onboardingOps.forEach { (path, method) ->
            val headers = operation(path, method)["parameters"].let { it as? JsonArray }.orEmpty()
                .map { it.jsonObject["name"].toString().trim('"').lowercase() }.toSet()
            assertTrue("$method $path missing headers ${expectedHeaders - headers}", headers.containsAll(expectedHeaders))
        }

        val jsonRequests = listOf(
            "/sdk/onboarding/v1/sessions" to "post",
            "/sdk/onboarding/v1/rekyc-sessions" to "post",
            "/sdk/onboarding/v1/application" to "post",
            "/sdk/onboarding/v1/sessions/{id}/otp/verify" to "post",
            "/sdk/onboarding/v1/application/email-otp" to "post",
            "/sdk/onboarding/v1/application/email-otp/verify" to "post",
            "/sdk/onboarding/v1/application/pan-check" to "post",
            "/sdk/onboarding/v1/application/submit" to "post",
        )
        jsonRequests.forEach { (path, method) ->
            val contextNodes = properties(request(path, method))["context"]
                ?: error("$method $path request lacks 'context' property")
            assertMatches(DeviceContextDto.serializer(), contextNodes, "$method $path context", request = true)
        }

        val sectionContext = properties(sectionRequest("dob"))["context"]
            ?: error("PUT sections/{section} lacks 'context' property")
        assertMatches(DeviceContextDto.serializer(), sectionContext, "PUT sections context", request = true)

        listOf(
            "/sdk/onboarding/v1/sessions",
            "/sdk/onboarding/v1/rekyc-sessions",
            "/sdk/onboarding/v1/resume-sessions",
            "/sdk/onboarding/v1/sessions/{id}/otp/verify",
        ).forEach { path ->
            val policyNodes = properties(response(path, "post"))["policy"]
                ?: error("POST $path response lacks 'policy' property")
            val policyProps = properties(policyNodes)
            assertTrue("POST $path policy lacks blockMockLocation", "blockMockLocation" in policyProps)
        }
    }

    @Test fun onboardingConfigResponseMatches() {
        assertMatches(
            OnboardingConfigResponseDto.serializer(),
            response("/sdk/onboarding/v1/config", "get"),
            "OnboardingConfigResponseDto",
        )
    }
}
