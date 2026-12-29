package com.application.rdsales

import com.application.rdsales.api.generated.FieldAuthBindDeviceResponse
import com.application.rdsales.api.generated.FieldAuthCaptchaResponse
import com.application.rdsales.api.generated.FieldAuthLoginRequest
import com.application.rdsales.api.generated.FieldAuthLoginResponse
import com.application.rdsales.api.generated.FieldAuthLogoutResponse
import com.application.rdsales.api.generated.FieldAuthNonceResponse
import com.application.rdsales.api.generated.FieldAuthOtpResendResponse
import com.application.rdsales.api.generated.FieldAuthOtpVerifyRequest
import com.application.rdsales.api.generated.FieldAuthOtpVerifyResponse
import com.application.rdsales.api.generated.FieldAuthRefreshResponse
import com.application.rdsales.api.generated.FieldJoinersSearchRequest
import com.application.rdsales.api.generated.FieldMeResponse
import com.application.rdsales.api.generated.FieldReportsRunRequest
import com.application.rdsales.api.generated.FieldVisitsCreateRequest
import dev.rd.kit.core.http.GeoFix
import dev.rd.kit.core.http.RawHttpResponse
import dev.rd.session.SessionJson
import dev.rd.session.SessionTransport
import java.util.UUID
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.jsonObject

/**
 * Debug-only in-memory fake transport for field routes.
 * Captcha answer: `5`, OTP: `123456`.
 * Enforces X-Geo presence on every `/field` route except `/field/auth/v1/captcha`.
 */
class FakeFieldTransport(
    private val geoProvider: () -> GeoFix? = { null },
    private val onLocationRequired: () -> Unit = {},
) : SessionTransport {
    private var sendsLeft = 2L
    private val visitsByKey = mutableMapOf<String, String>()

    private fun checkGeo(pathOrUrl: String): RawHttpResponse? {
        if (pathOrUrl == "/field/auth/v1/captcha") return null
        val fix = geoProvider()
        if (fix == null) {
            onLocationRequired()
            return problem(428, "LOCATION_REQUIRED", "Location is required to continue.")
        }
        if (fix.mock) {
            return problem(422, "LOCATION_MOCKED", "Mock location is not allowed.")
        }
        return null
    }

    override suspend fun get(
        pathOrUrl: String,
        requiresAuth: Boolean,
        headers: Map<String, String>,
    ): RawHttpResponse {
        checkGeo(pathOrUrl)?.let { return it }
        return when {
            pathOrUrl == "/field/auth/v1/captcha" -> ok(
                SessionJson.encodeToString(
                    FieldAuthCaptchaResponse(
                        id = UUID.randomUUID().toString(),
                        image = "2 + 3 = ?",
                        length = 1,
                        expiresIn = 300,
                    ),
                ),
            )
            pathOrUrl == "/field/me/v1/" -> ok(
                SessionJson.encodeToString(
                    FieldMeResponse(
                        employeeId = "11111111-1111-4111-8111-111111111111",
                        employeeCode = "EMP001",
                        name = "Asha Verma",
                        levelLabel = "Field Officer",
                        permissions = listOf(
                            "sales.attendance.self",
                            "sales.leads.read",
                            "sales.leads.create",
                            "sales.leads.remap",
                            "sales.joiners.read",
                            "sales.visits.read",
                            "sales.visits.create",
                            "sales.team.read",
                            "sales.overdue.read",
                            "sales.overdue.capture",
                            "sales.dsr.read",
                            "sales.reports.read",
                        ),
                        maskedMobile = "******4321",
                    ),
                ),
            )
            pathOrUrl.startsWith("/field/attendance/v1/day") -> ok(
                """{"employeeId":"11111111-1111-4111-8111-111111111111","employeeName":"Asha Verma","employeeCode":"EMP001","eventDate":"2026-12-29","punches":[],"open":false,"message":null,"serverTime":"2026-12-29T05:30:00Z","trackingEndsAt":"2026-12-29T14:30:00Z","shouldTrack":false,"trackingIntervalMinutes":5,"trackingEndTime":"20:00"}""",
            )
            pathOrUrl == "/field/leads/v1/options" -> ok(
                """{"businessTypes":[{"value":"kirana","label":"Kirana / Grocery","sort":1},{"value":"medical","label":"Medical","sort":2}],"businessPotentials":[{"value":"high","label":"High","sort":1},{"value":"medium","label":"Medium","sort":2}],"productsInterested":[{"value":"bbps","label":"BBPS","sort":1},{"value":"recharge","label":"Recharge","sort":2}]}""",
            )
            pathOrUrl.startsWith("/field/leads/v1/?") || pathOrUrl == "/field/leads/v1/" -> ok(
                """{"total":1,"limit":20,"offset":0,"items":[$DEBUG_REJECTED_LEAD_LIST_ITEM]}""",
            )
            pathOrUrl == "/field/leads/v1/$DEBUG_REJECTED_LEAD_ID" -> ok(DEBUG_REJECTED_LEAD_DETAIL)
            pathOrUrl == "/field/leads/v1/$DEBUG_REJECTED_LEAD_ID/photo" -> problem(404, "NOT_FOUND", "No debug photo")
            pathOrUrl.startsWith("/field/team/v1/") -> ok(
                """{"total":0,"limit":50,"offset":0,"items":[]}""",
            )
            pathOrUrl.startsWith("/field/joiners/v1/?") || pathOrUrl == "/field/joiners/v1/" -> ok(
                """{"limit":20,"nextCursor":null,"items":[$DEBUG_ACTIVE_JOINER_ROW,$DEBUG_BLOCKED_JOINER_ROW]}""",
            )
            pathOrUrl == "/field/joiners/v1/$DEBUG_ACTIVE_JOINER_ID" -> ok(DEBUG_ACTIVE_JOINER_DETAIL)
            pathOrUrl == "/field/joiners/v1/$DEBUG_BLOCKED_JOINER_ID" -> ok(DEBUG_BLOCKED_JOINER_DETAIL)
            pathOrUrl == "/field/visits/v1/options" -> ok(
                """{"outcomes":[{"value":"follow_up","label":"Follow up","sort":1},{"value":"satisfied","label":"Satisfied","sort":2},{"value":"shop_closed","label":"Shop closed","sort":3}]}""",
            )
            pathOrUrl.startsWith("/field/visits/v1/?") || pathOrUrl == "/field/visits/v1/" -> ok(
                """{"limit":20,"nextCursor":null,"items":[$DEBUG_VISIT_ITEM]}""",
            )
            pathOrUrl.startsWith("/field/visits/v1/") && pathOrUrl.endsWith("/photo") -> problem(404, "NOT_FOUND", "No debug visit photo")
            pathOrUrl == "/field/overdue/v1/options" -> ok(
                """{"outcomes":[{"value":"promise_to_pay","label":"Promise to pay","sort":1,"requiresNextDate":true},{"value":"paid","label":"Payment made","sort":2,"requiresNextDate":false},{"value":"refused_to_pay","label":"Refused to pay","sort":3,"requiresNextDate":false}],"nonPaymentReasons":[{"value":"business_slowdown","label":"Business slowdown","sort":1,"requiresNextDate":false},{"value":"other","label":"Other","sort":2,"requiresNextDate":false}]}""",
            )
            pathOrUrl.startsWith("/field/overdue/v1/?") -> ok("""{"limit":20,"nextCursor":null,"items":[{$DEBUG_OVERDUE_SUMMARY}]}""")
            pathOrUrl == "/field/overdue/v1/$DEBUG_OVERDUE_ID" -> ok(
                """{$DEBUG_OVERDUE_SUMMARY,"latitude":28.6139,"longitude":77.2090,"canRecordVisit":true,"customerMobile":"9876505566","alternateMobile":null,"shopAddress":"45 Station Road","pincode":"110001","agentCode":"10000042","lender":"Demo Finance","loanAmountPaise":5000000,"lastPaymentDate":"2026-12-10"}""",
            )
            pathOrUrl.startsWith("/field/overdue/v1/$DEBUG_OVERDUE_ID/history") -> ok(
                """{"limit":20,"nextCursor":null,"items":[${visitsByKey.filterKeys { it.startsWith("overdue/") }.values.reversed().joinToString(",")}],"figureHistory":[{"asOfDate":"2026-12-28","overdueAmountPaise":1250050,"dpd":12,"listed":true},{"asOfDate":"2026-12-21","overdueAmountPaise":900000,"dpd":5,"listed":true}]}""",
            )
            pathOrUrl.startsWith("/field/dsr/v1/") -> ok(debugDsr(pathOrUrl))
            pathOrUrl == "/field/reports/v1/" -> ok(
                """{"items":[{"id":"$DEBUG_REPORT_ID","versionId":"$DEBUG_REPORT_VERSION_ID","name":"Collection Summary","group":"Collections"},{"id":"$DEBUG_REPORT_LEADS_ID","versionId":"$DEBUG_REPORT_LEADS_VERSION_ID","name":"Lead Funnel","group":"Leads"}]}""",
            )
            pathOrUrl == "/field/reports/v1/exports" -> ok(
                """{"items":[{"id":"$DEBUG_EXPORT_ID","reportId":"$DEBUG_REPORT_ID","name":"Collection Summary","status":"ready","failure":null,"rowCount":1,"capped":false,"createdAt":"2026-12-29T06:00:00Z","expiresAt":"2026-12-30T06:00:00Z"}]}""",
            )
            pathOrUrl.startsWith("/field/reports/v1/exports/") && pathOrUrl.endsWith("/file") ->
                okCsv("\uFEFFEmployee,Amount (₹),Date\r\nAsha Verma,1250.50,2026-12-29")
            pathOrUrl == "/field/reports/v1/$DEBUG_REPORT_ID" -> ok(DEBUG_REPORT_DETAIL)
            pathOrUrl == "/field/reports/v1/$DEBUG_REPORT_LEADS_ID" -> ok(DEBUG_REPORT_LEADS_DETAIL)
            else -> problem(404, "NOT_FOUND", "Unknown debug route: $pathOrUrl")
        }
    }

    /** The same made-up day for everyone, repeated for each date that was asked for. */
    private fun debugDsr(path: String): String {
        fun param(name: String) = path.substringAfter("$name=", "").substringBefore('&')
        fun person(id: String, code: String, name: String) =
            """"employeeId":"$id","employeeCode":"$code","name":"$name","status":"active","totals":$DEBUG_DSR_TOTALS"""
        val me = "11111111-1111-4111-8111-111111111111"
        val mate = "22222222-2222-4222-8222-222222222222"
        val range = """"fromDate":"${param("fromDate")}","toDate":"${param("toDate")}""""
        if (path.contains("/activities?")) {
            val date = param("date")
            return """{"date":"$date","nextCursor":null,"items":[{"time":"${date}T09:30:00.000000Z","kind":"overdue_call","label":"Overdue call","outcomeLabel":"Payment made","subjectHidden":true,"distanceM":null},{"time":"${date}T06:10:00.000000Z","kind":"lead_visit","label":"Lead visit","outcomeLabel":"Interested","subjectHidden":false,"subjectId":"$mate","subjectName":"Gupta General Store","distanceM":41.6},{"time":"${date}T04:05:00.000000Z","kind":"punch_in","label":"Punch in","outcomeLabel":null,"subjectHidden":false,"distanceM":null}]}"""
        }
        if (path.startsWith("/field/dsr/v1/?")) {
            return """{$range,"nextCursor":null,"items":[{${person(me, "EMP001", "Asha Verma")}},{${person(mate, "EMP002", "Ravi Kumar")}}]}"""
        }
        val last = java.time.LocalDate.parse(param("toDate"))
        val days = generateSequence(java.time.LocalDate.parse(param("fromDate"))) { it.plusDays(1) }.takeWhile { it <= last }
            .joinToString(",") { """{"date":"$it","totals":$DEBUG_DSR_TOTALS}""" }
        val who = if (path.contains(mate)) person(mate, "EMP002", "Ravi Kumar") else person(me, "EMP001", "Asha Verma")
        return """{$who,$range,"days":[$days]}"""
    }

    override suspend fun postJson(
        pathOrUrl: String,
        jsonBody: String,
        idempotencyKey: String?,
        requiresAuth: Boolean,
        headers: Map<String, String>,
    ): RawHttpResponse {
        checkGeo(pathOrUrl)?.let { return it }
        return when {
            pathOrUrl == "/field/auth/v1/login" -> {
                val req = SessionJson.decodeFromString(FieldAuthLoginRequest.serializer(), jsonBody)
                if (req.captcha.answer.trim() != "5") {
                    problem(422, "CAPTCHA_INVALID", "Enter the security code shown.")
                } else {
                    sendsLeft = 2L
                    ok(
                        SessionJson.encodeToString(
                            FieldAuthLoginResponse(
                                expiresIn = 300,
                                resendIn = 30,
                                sendsLeft = sendsLeft,
                                challengeId = UUID.randomUUID().toString(),
                                maskedMobile = "******${req.mobile.takeLast(4)}",
                            ),
                        ),
                    )
                }
            }
            pathOrUrl.startsWith("/field/auth/v1/challenge/") && pathOrUrl.endsWith("/otp/resend") -> {
                if (sendsLeft <= 0) {
                    problem(429, "RATE_LIMITED", "No OTP resends left.")
                } else {
                    sendsLeft -= 1
                    ok(SessionJson.encodeToString(FieldAuthOtpResendResponse(300, 30, sendsLeft)))
                }
            }
            pathOrUrl.startsWith("/field/auth/v1/challenge/") && pathOrUrl.endsWith("/otp/verify") -> {
                val req = SessionJson.decodeFromString(FieldAuthOtpVerifyRequest.serializer(), jsonBody)
                if (req.code != "123456") {
                    problem(422, "OTP_INVALID", "Incorrect OTP. Please try again.")
                } else {
                    ok(SessionJson.encodeToString(FieldAuthOtpVerifyResponse("verified")))
                }
            }
            pathOrUrl == "/field/auth/v1/device" -> ok(
                SessionJson.encodeToString(
                    FieldAuthBindDeviceResponse(
                        accessToken = "slfa_" + "a".repeat(43),
                        refreshToken = "slfr_" + "r".repeat(43),
                        expiresIn = 600,
                        employeeCode = "EMP001",
                        deviceId = UUID.randomUUID().toString(),
                    ),
                ),
            )
            pathOrUrl == "/field/auth/v1/nonce" -> ok(
                SessionJson.encodeToString(
                    FieldAuthNonceResponse(
                        nonceId = UUID.randomUUID().toString(),
                        nonce = "debug-nonce",
                        expiresIn = 60,
                    ),
                ),
            )
            pathOrUrl == "/field/auth/v1/refresh" -> ok(
                SessionJson.encodeToString(
                    FieldAuthRefreshResponse(
                        accessToken = "slfa_" + "b".repeat(43),
                        refreshToken = "slfr_" + "s".repeat(43),
                        expiresIn = 600,
                        employeeCode = "EMP001",
                    ),
                ),
            )
            pathOrUrl == "/field/auth/v1/logout" -> ok(
                SessionJson.encodeToString(FieldAuthLogoutResponse("ok")),
            )
            pathOrUrl == "/field/attendance/v1/sdk-session" -> ok(
                """{"token":"debug-sdk-token","tokenType":"Bearer","expiresIn":1800,"expiresAt":"2026-12-29T12:00:00Z","trackingIntervalMinutes":5,"trackingEndTime":"20:00"}""",
            )
            pathOrUrl == "/field/leads/v1/search" -> ok(
                """{"total":0,"limit":20,"offset":0,"items":[]}""",
            )
            pathOrUrl == "/field/onboarding/v1/assist-tickets" -> ok(DEBUG_CORRECTION_TICKET_RESPONSE)
            pathOrUrl == "/field/joiners/v1/search" -> {
                val req = runCatching {
                    SessionJson.decodeFromString(FieldJoinersSearchRequest.serializer(), jsonBody)
                }.getOrNull()
                val q = req?.query?.trim()?.lowercase().orEmpty()
                val matched = listOf(
                    "seema" to DEBUG_ACTIVE_JOINER_ROW,
                    "blocked" to DEBUG_BLOCKED_JOINER_ROW,
                    "mohan" to DEBUG_BLOCKED_JOINER_ROW,
                ).filter { (k, row) -> q.isEmpty() || k.contains(q) || row.lowercase().contains(q) }
                    .map { it.second }
                    .distinct()
                ok("""{"limit":20,"nextCursor":null,"items":[${matched.joinToString(",")}]}""")
            }
            pathOrUrl == "/field/overdue/v1/search" -> ok("""{"limit":20,"nextCursor":null,"items":[{$DEBUG_OVERDUE_SUMMARY}]}""")
            pathOrUrl.startsWith("/field/overdue/v1/$DEBUG_OVERDUE_ID/") -> {
                val kind = pathOrUrl.substringAfterLast('/')
                val req = SessionJson.parseToJsonElement(jsonBody).jsonObject
                fun field(name: String) = (req[name] ?: JsonNull).toString()
                val body = visitsByKey.getOrPut("overdue/$idempotencyKey") {
                    """{"id":"${UUID.randomUUID()}","interactionType":"$kind","employeeName":"Asha Verma","employeeCode":"EMP001","outcome":${field("outcome")},"outcomeLabel":${field("outcome")},"remarks":${field("remarks")},"nextVisitAt":${field("nextVisitAt")},"paymentMade":${field("paymentMade")},"paymentAmountPaise":${field("paymentAmountPaise")},"nonPaymentReason":${field("nonPaymentReason")},"nonPaymentReasonLabel":${field("nonPaymentReason")},"hasPaymentProof":${req["paymentProofFileId"] != null},"hasShopPhoto":${kind == "visit"},"shopAddress":${field("shopAddress")},"pincode":${field("pincode")},"alternateMobile":${field("alternateMobile")},"latitude":28.6139,"longitude":77.2090,"accuracyM":10.0,"locationFixAt":"2026-12-29T05:30:00Z","distanceM":${if (kind == "visit") "42.0" else "null"},"createdAt":"2026-12-29T05:35:00Z"}"""
                }
                ok(body)
            }
            pathOrUrl == "/field/visits/v1/" -> {
                val key = idempotencyKey ?: headers["Idempotency-Key"] ?: UUID.randomUUID().toString()
                val existing = visitsByKey[key]
                if (existing != null) {
                    ok(existing)
                } else {
                    val req = SessionJson.decodeFromString(FieldVisitsCreateRequest.serializer(), jsonBody)
                    val visitId = UUID.randomUUID().toString()
                    val body = """{"id":"$visitId","subjectType":"${req.subjectType.name.lowercase()}","subjectId":"${req.subjectId}","interactionType":"visit","employeeId":"$DEBUG_EMPLOYEE_ID","employeeName":"Asha Verma","employeeCode":"EMP001","shopPhotoFileId":"${req.shopPhotoFileId}","latitude":28.6139,"longitude":77.2090,"accuracyM":10.0,"locationFixAt":"2026-12-29T05:30:00Z","distanceM":42.0,"outcome":"${req.outcome}","outcomeLabel":"${req.outcome}","remarks":${req.remarks?.let { SessionJson.encodeToString(it) } ?: "null"},"nextVisitAt":${req.nextVisitAt?.let { SessionJson.encodeToString(it) } ?: "null"},"createdAt":"2026-12-29T05:35:00Z"}"""
                    visitsByKey[key] = body
                    RawHttpResponse(
                        status = 201,
                        body = body.toByteArray(Charsets.UTF_8),
                        etag = null,
                        requestId = "debug-req",
                        durationMs = 0L,
                    )
                }
            }
            pathOrUrl == "/field/reports/v1/$DEBUG_REPORT_ID/lookup" -> ok(
                """{"items":[{"value":"emp-1","label":"Asha Verma"},{"value":"emp-2","label":"Ravi Kumar"}]}""",
            )
            pathOrUrl.startsWith("/field/reports/v1/") && pathOrUrl.endsWith("/run") -> {
                val req = SessionJson.decodeFromString(FieldReportsRunRequest.serializer(), jsonBody)
                val badFilter = req.filters.orEmpty().firstOrNull {
                    it.key !in setOf("status", "employee", "min_amount")
                }
                when {
                    pathOrUrl.contains(DEBUG_REPORT_ID) && req.date == null -> RawHttpResponse(
                        status = 422,
                        body = """{"status":422,"code":"VALIDATION_ERROR","detail":"Invalid report input","requestId":"debug-req","fieldErrors":{"date":"Choose a date range."}}""".toByteArray(Charsets.UTF_8),
                        etag = null,
                        requestId = "debug-req",
                        durationMs = 0L,
                    )
                    badFilter != null -> RawHttpResponse(
                        status = 422,
                        body = """{"status":422,"code":"VALIDATION_ERROR","detail":"Invalid report input","requestId":"debug-req","fieldErrors":{"filters.${badFilter.key}":"Invalid filter."}}""".toByteArray(Charsets.UTF_8),
                        etag = null,
                        requestId = "debug-req",
                        durationMs = 0L,
                    )
                    req.path.orEmpty().isEmpty() ->
                        ok("""{"items":[{"cells":["Asha Verma","125050","2026-12-29"],"key":"[\"emp-1\"]"}],"nextCursor":null,"capped":false}""")
                    else ->
                        ok("""{"items":[{"cells":["Gupta General Store","50000"],"key":null}],"nextCursor":null,"capped":false}""")
                }
            }
            pathOrUrl.startsWith("/field/reports/v1/") && pathOrUrl.endsWith("/download") ->
                okCsv("\uFEFFEmployee,Amount (₹),Date\r\nAsha Verma,1250.50,2026-12-29")
            pathOrUrl.startsWith("/field/reports/v1/") && pathOrUrl.endsWith("/exports") -> RawHttpResponse(
                status = 202,
                body = """{"id":"${UUID.randomUUID()}","reportId":"$DEBUG_REPORT_ID","name":"Collection Summary","status":"queued","failure":null,"rowCount":null,"capped":false,"createdAt":"2026-12-29T06:00:00Z","expiresAt":null}""".toByteArray(Charsets.UTF_8),
                etag = null,
                requestId = "debug-req",
                durationMs = 0L,
            )
            else -> problem(404, "NOT_FOUND", "Unknown debug route: $pathOrUrl")
        }
    }

    override suspend fun patchJson(
        pathOrUrl: String,
        jsonBody: String,
        idempotencyKey: String?,
        requiresAuth: Boolean,
        headers: Map<String, String>,
    ): RawHttpResponse = checkGeo(pathOrUrl) ?: problem(404, "NOT_FOUND", "Unknown debug route: $pathOrUrl")

    override suspend fun postBytes(
        pathOrUrl: String,
        bytes: ByteArray,
        contentType: String,
        idempotencyKey: String?,
        requiresAuth: Boolean,
        headers: Map<String, String>,
    ): RawHttpResponse = if (pathOrUrl == "/sdk/files/v1") {
        ok("""{"fileRef":"${UUID.randomUUID()}","sha256":"debug","mime":"$contentType","size":${bytes.size}}""")
    } else {
        problem(404, "NOT_FOUND", "Unknown debug route: $pathOrUrl")
    }

    override suspend fun putJson(
        pathOrUrl: String,
        jsonBody: String,
        idempotencyKey: String?,
        requiresAuth: Boolean,
        headers: Map<String, String>,
    ): RawHttpResponse = checkGeo(pathOrUrl) ?: problem(404, "NOT_FOUND", "Unknown debug route: $pathOrUrl")

    override suspend fun delete(
        pathOrUrl: String,
        idempotencyKey: String?,
        requiresAuth: Boolean,
        headers: Map<String, String>,
    ): RawHttpResponse = checkGeo(pathOrUrl) ?: problem(404, "NOT_FOUND", "Unknown debug route: $pathOrUrl")

    private fun ok(body: String) = RawHttpResponse(
        status = 200,
        body = body.toByteArray(Charsets.UTF_8),
        etag = null,
        requestId = "debug-req",
        durationMs = 0L,
    )

    private fun okCsv(csv: String) = RawHttpResponse(
        status = 200,
        body = csv.toByteArray(Charsets.UTF_8),
        etag = null,
        requestId = "debug-req",
        durationMs = 0L,
    )

    private fun problem(status: Int, code: String, detail: String) = RawHttpResponse(
        status = status,
        body = """{"status":$status,"code":"$code","detail":"$detail","requestId":"debug-req"}""".toByteArray(Charsets.UTF_8),
        etag = null,
        requestId = "debug-req",
        durationMs = 0L,
    )

    companion object {
        const val DEBUG_EMPLOYEE_ID = "11111111-1111-4111-8111-111111111111"
        const val DEBUG_REJECTED_LEAD_ID = "22222222-2222-4222-8222-222222222222"
        const val DEBUG_ACTIVE_JOINER_ID = "66666666-6666-4666-8666-666666666666"
        const val DEBUG_BLOCKED_JOINER_ID = "77777777-7777-4777-8777-777777777777"
        const val DEBUG_VISIT_ID = "88888888-8888-4888-8888-888888888888"

        const val DEBUG_OVERDUE_ID = "99999999-9999-4999-8999-999999999999"
        const val DEBUG_REPORT_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
        const val DEBUG_REPORT_VERSION_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
        const val DEBUG_REPORT_LEADS_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc"
        const val DEBUG_REPORT_LEADS_VERSION_ID = "dddddddd-dddd-4ddd-8ddd-dddddddddddd"
        const val DEBUG_EXPORT_ID = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee"

        private const val DEBUG_REPORT_DETAIL =
            """{"id":"$DEBUG_REPORT_ID","versionId":"$DEBUG_REPORT_VERSION_ID","name":"Collection Summary","group":"Collections","levels":[{"columns":[{"label":"Employee","type":"text"},{"label":"Amount","type":"money"},{"label":"Date","type":"date"}]},{"columns":[{"label":"Shop","type":"text"},{"label":"Collected","type":"money"}]}],"filters":[{"key":"status","label":"Status","kind":"select","valueType":"text","required":false,"options":[{"value":"paid","label":"Paid"},{"value":"pending","label":"Pending"}]},{"key":"employee","label":"Employee","kind":"lookup","valueType":"text","required":false,"options":[]},{"key":"min_amount","label":"Amount","kind":"number","valueType":"money","required":false,"options":[]}],"date":{"label":"Collection date","mode":"range","required":true,"maxDays":31,"start":{"from":"2026-12-01","to":"2026-12-29"}},"output":{"table":true,"download":true,"background":true}}"""

        private const val DEBUG_REPORT_LEADS_DETAIL =
            """{"id":"$DEBUG_REPORT_LEADS_ID","versionId":"$DEBUG_REPORT_LEADS_VERSION_ID","name":"Lead Funnel","group":"Leads","levels":[{"columns":[{"label":"Stage","type":"text"},{"label":"Count","type":"number"}]}],"filters":[],"date":null,"output":{"table":true,"download":false,"background":false}}"""

        private const val DEBUG_DSR_TOTALS =
            """{"daysPresent":1,"firstInAt":"2026-12-29T04:05:00.000Z","lastOutAt":null,"leadsCreated":2,"leadsMovedToOnboarding":1,"kycSubmitted":1,"approved":0,"rejected":0,"leadVisits":1,"agentVisits":1,"overdueCalls":1,"overdueVisits":0,"customerReportedPaymentCount":1,"customerReportedPaymentPaise":125050}"""
        private const val DEBUG_OVERDUE_SUMMARY =
            """"id":"$DEBUG_OVERDUE_ID","loanId":"LN-1001","customerName":"Seema Devi","customerMobileMasked":"******5566","shopName":"Seema Telecom","customerType":"agent","ownerEmployeeId":"$DEBUG_EMPLOYEE_ID","ownerName":"Asha Verma","ownerEmployeeCode":"EMP001","dpd":12,"overdueAmountPaise":1250050,"ediPaise":50000,"disbursalDate":"2026-08-05","asOfDate":"2026-12-28","listed":true"""

        private const val DEBUG_ACTIVE_JOINER_ROW =
            """{"agentId":"$DEBUG_ACTIVE_JOINER_ID","agentCode":"10000042","leadId":"$DEBUG_REJECTED_LEAD_ID","customerName":"Seema Devi","shopName":"Seema Telecom","rmnMasked":"******5566","ownerEmployeeId":"$DEBUG_EMPLOYEE_ID","ownerName":"Asha Verma","ownerEmployeeCode":"EMP001","approvedAt":"2026-12-20T06:00:00Z","agentStatus":"active","lastVisitAt":"2026-12-28T09:00:00Z"}"""

        private const val DEBUG_BLOCKED_JOINER_ROW =
            """{"agentId":"$DEBUG_BLOCKED_JOINER_ID","agentCode":"10000043","leadId":"$DEBUG_REJECTED_LEAD_ID","customerName":"Mohan Lal","shopName":"Mohan Traders","rmnMasked":"******7788","ownerEmployeeId":"$DEBUG_EMPLOYEE_ID","ownerName":"Asha Verma","ownerEmployeeCode":"EMP001","approvedAt":"2026-12-18T06:00:00Z","agentStatus":"blocked","lastVisitAt":null}"""

        private const val DEBUG_ACTIVE_JOINER_DETAIL =
            """{"agentId":"$DEBUG_ACTIVE_JOINER_ID","agentCode":"10000042","leadId":"$DEBUG_REJECTED_LEAD_ID","customerName":"Seema Devi","shopName":"Seema Telecom","rmnMasked":"******5566","ownerEmployeeId":"$DEBUG_EMPLOYEE_ID","ownerName":"Asha Verma","ownerEmployeeCode":"EMP001","approvedAt":"2026-12-20T06:00:00Z","agentStatus":"active","lastVisitAt":"2026-12-28T09:00:00Z","customerType":"agent","outcome":"onboarding","status":"approved","rmn":"9876505566","shopPhotoFileId":"33333333-3333-4333-8333-333333333333","latitude":28.6139,"longitude":77.2090,"accuracyM":12.0,"locationFixAt":"2026-12-20T05:30:00Z","shopAddress":"45 Station Road","pincode":"110001","city":"New Delhi","district":"New Delhi","state":"Delhi","businessType":"kirana","businessTypeLabel":"Kirana / Grocery","businessPotential":"high","businessPotentialLabel":"High","remarks":"Active counter","nextVisitAt":null,"email":null,"alternateMobile":null,"alternateMobileMasked":null,"productsInterested":["bbps"],"productsInterestedLabels":["BBPS"],"competitor":null,"createdByEmployeeId":"$DEBUG_EMPLOYEE_ID","applicationId":"44444444-4444-4444-8444-444444444444","formSubmittedAt":"2026-12-19T05:30:00Z","kycSubmittedAt":"2026-12-19T08:00:00Z","version":4,"createdAt":"2026-12-19T05:30:00Z","updatedAt":"2026-12-20T06:00:00Z","canRecordVisit":true,"events":[]}"""

        private const val DEBUG_BLOCKED_JOINER_DETAIL =
            """{"agentId":"$DEBUG_BLOCKED_JOINER_ID","agentCode":"10000043","leadId":"$DEBUG_REJECTED_LEAD_ID","customerName":"Mohan Lal","shopName":"Mohan Traders","rmnMasked":"******7788","ownerEmployeeId":"$DEBUG_EMPLOYEE_ID","ownerName":"Asha Verma","ownerEmployeeCode":"EMP001","approvedAt":"2026-12-18T06:00:00Z","agentStatus":"blocked","lastVisitAt":null,"customerType":"merchant","outcome":"onboarding","status":"approved","rmn":"9876507788","shopPhotoFileId":"33333333-3333-4333-8333-333333333333","latitude":28.6200,"longitude":77.2100,"accuracyM":15.0,"locationFixAt":"2026-12-18T05:30:00Z","shopAddress":"9 Market Lane","pincode":"110002","city":"New Delhi","district":"Central Delhi","state":"Delhi","businessType":"medical","businessTypeLabel":"Medical","businessPotential":"medium","businessPotentialLabel":"Medium","remarks":null,"nextVisitAt":null,"email":null,"alternateMobile":null,"alternateMobileMasked":null,"productsInterested":[],"productsInterestedLabels":[],"competitor":null,"createdByEmployeeId":"$DEBUG_EMPLOYEE_ID","applicationId":"44444444-4444-4444-8444-444444444445","formSubmittedAt":"2026-12-17T05:30:00Z","kycSubmittedAt":"2026-12-17T08:00:00Z","version":4,"createdAt":"2026-12-17T05:30:00Z","updatedAt":"2026-12-18T06:00:00Z","canRecordVisit":true,"events":[]}"""

        private const val DEBUG_VISIT_ITEM =
            """{"id":"$DEBUG_VISIT_ID","subjectType":"joiner","subjectId":"$DEBUG_ACTIVE_JOINER_ID","interactionType":"visit","employeeId":"$DEBUG_EMPLOYEE_ID","employeeName":"Asha Verma","employeeCode":"EMP001","shopPhotoFileId":"33333333-3333-4333-8333-333333333333","latitude":28.6139,"longitude":77.2090,"accuracyM":10.0,"locationFixAt":"2026-12-28T09:00:00Z","distanceM":35.0,"outcome":"follow_up","outcomeLabel":"Follow up","remarks":"Discussed new QR standee","nextVisitAt":"2027-01-05T05:30:00Z","createdAt":"2026-12-28T09:00:00Z"}"""

        private const val DEBUG_REJECTED_LEAD_LIST_ITEM =
            """{"id":"$DEBUG_REJECTED_LEAD_ID","customerType":"merchant","outcome":"onboarding","status":"rejected","customerName":"Ramesh Kumar","shopName":"Ramesh Kirana Store","rmnMasked":"******3210","city":"New Delhi","state":"Delhi","pincode":"110001","businessType":"kirana","businessPotential":"high","ownerEmployeeId":"$DEBUG_EMPLOYEE_ID","ownerName":"Asha Verma","ownerEmployeeCode":"EMP001","nextVisitAt":null,"formSubmittedAt":"2026-12-28T05:30:00Z","kycSubmittedAt":"2026-12-28T07:00:00Z","version":3,"createdAt":"2026-12-28T05:30:00Z","updatedAt":"2026-12-29T04:00:00Z"}"""

        private const val DEBUG_REJECTED_LEAD_DETAIL =
            """{"id":"$DEBUG_REJECTED_LEAD_ID","customerType":"merchant","outcome":"onboarding","status":"rejected","customerName":"Ramesh Kumar","shopName":"Ramesh Kirana Store","rmnMasked":"******3210","city":"New Delhi","state":"Delhi","pincode":"110001","businessType":"kirana","businessPotential":"high","ownerEmployeeId":"$DEBUG_EMPLOYEE_ID","ownerName":"Asha Verma","ownerEmployeeCode":"EMP001","nextVisitAt":null,"formSubmittedAt":"2026-12-28T05:30:00Z","kycSubmittedAt":"2026-12-28T07:00:00Z","version":3,"createdAt":"2026-12-28T05:30:00Z","updatedAt":"2026-12-29T04:00:00Z","rmn":"9876543210","shopPhotoFileId":"33333333-3333-4333-8333-333333333333","latitude":28.6139,"longitude":77.2090,"accuracyM":10.0,"locationFixAt":"2026-12-28T05:30:00Z","shopAddress":"12 MG Road","district":"New Delhi","remarks":"KYC officer rejected two items","email":"ramesh@example.com","alternateMobile":null,"alternateMobileMasked":null,"productsInterested":["bbps"],"competitor":null,"createdByEmployeeId":"$DEBUG_EMPLOYEE_ID","applicationId":"44444444-4444-4444-8444-444444444444","agentId":null,"businessTypeLabel":"Kirana / Grocery","businessPotentialLabel":"High","productsInterestedLabels":["BBPS"],"canRecordVisit":true,"events":[{"id":"55555555-5555-4555-8555-555555555555","eventType":"status_changed","fromStatus":"kyc_submitted","toStatus":"rejected","actorEmployeeId":null,"actorType":"system","changes":null,"remark":"PAN photo is blurry and address pincode needs correction.","createdAt":"2026-12-29T04:00:00Z"}]}"""

        private const val DEBUG_CORRECTION_TICKET_RESPONSE =
            """{"ticket":"debug-correction-ticket-1","expiresAt":"2026-12-29T12:10:00Z","rmnMasked":"******3210","mode":"correction","corrections":[{"kind":"document","key":"pan_card","reasonCode":"BLURRY_IMAGE","reasonLabel":"Image is blurry or unreadable","remark":"Retake the PAN card photo in clear light."},{"kind":"section","key":"address","field":"pincode","reasonCode":"ADDRESS_MISMATCH","reasonLabel":"Address does not match proof","remark":"Update the shop address pincode to match the proof."}],"prefill":{"customerName":"Ramesh Kumar","shopName":"Ramesh Kirana Store","shopAddress":"12 MG Road","pincode":"110001","city":"New Delhi","district":"New Delhi","state":"Delhi","email":"ramesh@example.com"}}"""
    }
}
