package com.application.rdagent

import com.application.rdagent.common.net.AppJson
import dev.rd.kit.core.http.RawHttpResponse
import java.time.Instant
import java.util.UUID
import java.util.concurrent.atomic.AtomicInteger
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull

/** Wallet top-up (credit) and UPI collection fake routes (P10 A7a). */
internal object FakeIncomingMoneyRoutes : FakeRoutes {
    private val seq = AtomicInteger(1)
    private val idempotentResponses = mutableMapOf<String, RawHttpResponse>()
    private val creditPollCounts = mutableMapOf<String, Int>()
    private val upiPollCounts = mutableMapOf<String, Int>()

    private data class CreditRecord(
        val id: String,
        val bankName: String,
        val accountLast4: String,
        val mode: String,
        val amount: Long,
        val utrLast4: String?,
        val depositDate: String,
        val branch: String?,
        val remarks: String?,
        val hasSlip: Boolean,
        var state: String,
        var reasonCode: String?,
        val createdAt: String,
        var updatedAt: String,
        var decidedAt: String?,
        var message: String?,
        val autoApproveOnPoll: Boolean,
    )

    private data class UpiRecord(
        val id: String,
        val clientRef: String,
        val customerMobile: String,
        val amount: Long,
        val fee: Long,
        val payable: Long,
        val commission: Long,
        var status: String,
        var reasonCode: String?,
        var reasonMessage: String?,
        val qrPayload: String,
        val expiresAt: String,
        var utr: String?,
        var walletCredit: Long?,
        val createdAt: String,
        var updatedAt: String,
        var paidAt: String?,
        var completedAt: String?,
        var message: String?,
        val autoSuccessOnPoll: Boolean,
    )

    private val creditRequests = mutableListOf<CreditRecord>()
    private val upiCollections = mutableListOf<UpiRecord>()

    init {
        seedDefaults()
    }

    override fun reset() {
        idempotentResponses.clear()
        creditPollCounts.clear()
        upiPollCounts.clear()
        creditRequests.clear()
        upiCollections.clear()
        seedDefaults()
    }

    private fun seedDefaults() {
        val now = Instant.now().toString()
        creditRequests.add(
            CreditRecord(
                id = "11111111-1111-4111-8111-111111111101",
                bankName = "HDFC Bank",
                accountLast4 = "4821",
                mode = "neft",
                amount = 500_000L,
                utrLast4 = "7821",
                depositDate = "2026-12-12",
                branch = null,
                remarks = "Morning float",
                hasSlip = true,
                state = "pending",
                reasonCode = null,
                createdAt = now,
                updatedAt = now,
                decidedAt = null,
                message = "We’ll update your wallet after it is approved.",
                autoApproveOnPoll = false,
            ),
        )
        creditRequests.add(
            CreditRecord(
                id = "11111111-1111-4111-8111-111111111102",
                bankName = "Punjab National Bank",
                accountLast4 = "9104",
                mode = "imps",
                amount = 1_000_000L,
                utrLast4 = "4410",
                depositDate = "2026-12-11",
                branch = null,
                remarks = null,
                hasSlip = false,
                state = "success",
                reasonCode = null,
                createdAt = now,
                updatedAt = now,
                decidedAt = now,
                message = "Wallet credited.",
                autoApproveOnPoll = false,
            ),
        )

        upiCollections.add(
            UpiRecord(
                id = "22222222-2222-4222-8222-222222222201",
                clientRef = "22222222-2222-4222-8222-222222222202",
                customerMobile = "9876543210",
                amount = 50_000L,
                fee = 750L,
                payable = 50_750L,
                commission = 250L,
                status = "success",
                reasonCode = null,
                reasonMessage = null,
                qrPayload = "upi://pay?pa=rudra.agent@yesbank&pn=Rudra%20Agent&tr=RDSEED1&am=507.50&cu=INR",
                expiresAt = Instant.now().plusSeconds(300).toString(),
                utr = "434798120001",
                walletCredit = 50_250L,
                createdAt = now,
                updatedAt = now,
                paidAt = now,
                completedAt = now,
                message = "Payment received and credited to your wallet.",
                autoSuccessOnPoll = false,
            ),
        )
    }

    override fun handle(method: String, path: String, body: String?, idempotencyKey: String?): RawHttpResponse? {
        val cleanPath = path.substringBefore('?')
        val query = path.substringAfter('?', "")
        return when {
            cleanPath == "/app/credit/v1/accounts" && method == "GET" -> creditAccounts()
            cleanPath == "/app/credit/v1/deposit-banks" && method == "GET" -> depositBanks()
            cleanPath.startsWith("/app/credit/v1/deposit-banks/") && cleanPath.endsWith("/branches") && method == "GET" -> {
                val bankId = cleanPath.removePrefix("/app/credit/v1/deposit-banks/").removeSuffix("/branches")
                depositBranches(bankId, query)
            }
            cleanPath == "/app/credit/v1/slips" && method == "BYTES" -> uploadSlip(body)
            cleanPath == "/app/credit/v1/requests" && method == "POST" -> createCreditRequest(body, idempotencyKey)
            cleanPath == "/app/credit/v1/requests" && method == "GET" -> listCreditRequests(query)
            cleanPath.startsWith("/app/credit/v1/requests/") && cleanPath.endsWith("/cancel") && method == "POST" -> {
                val id = cleanPath.removePrefix("/app/credit/v1/requests/").removeSuffix("/cancel")
                cancelCreditRequest(id)
            }
            cleanPath.startsWith("/app/credit/v1/requests/") && method == "GET" -> {
                val id = cleanPath.removePrefix("/app/credit/v1/requests/")
                getCreditRequest(id)
            }
            cleanPath == "/app/upi/v1/limits" && method == "GET" -> upiLimits()
            cleanPath == "/app/upi/v1/dynamic-qr/limits" && method == "GET" -> dynamicQrLimits()
            cleanPath == "/app/upi/v1/dynamic-qr" && method == "POST" -> createDynamicQr(body, idempotencyKey)
            cleanPath == "/app/upi/v1/dynamic-qr" && method == "GET" -> listDynamicQr()
            cleanPath.startsWith("/app/upi/v1/dynamic-qr/") && method == "GET" -> {
                val id = cleanPath.removePrefix("/app/upi/v1/dynamic-qr/")
                getDynamicQr(id)
            }
            cleanPath == "/app/upi/v1/quote" && method == "POST" -> quoteUpi(body)
            cleanPath == "/app/upi/v1/collections" && method == "POST" -> createUpiCollection(body, idempotencyKey)
            cleanPath == "/app/upi/v1/collections" && method == "GET" -> listUpiCollections(query)
            cleanPath.startsWith("/app/upi/v1/collections/") && cleanPath.endsWith("/cancel") && method == "POST" -> {
                val id = cleanPath.removePrefix("/app/upi/v1/collections/").removeSuffix("/cancel")
                cancelUpiCollection(id)
            }
            cleanPath.startsWith("/app/upi/v1/collections/") && method == "GET" -> {
                val id = cleanPath.removePrefix("/app/upi/v1/collections/")
                getUpiCollection(id)
            }
            else -> null
        }
    }

    private fun creditAccounts(): RawHttpResponse = FakeHttp.ok(
        """
        {
          "accounts": [
            {
              "id": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
              "bankName": "HDFC Bank",
              "accountLast4": "4821",
              "ifsc": "HDFC0000240",
              "modes": ["neft", "rtgs", "imps", "cash"]
            },
            {
              "id": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2",
              "bankName": "Punjab National Bank",
              "accountLast4": "9104",
              "ifsc": "PUNB0015200",
              "modes": ["neft", "imps", "cash"]
            }
          ],
          "limits": {
            "minAmount": 10000,
            "maxAmount": 50000000
          }
        }
        """.trimIndent(),
    )

    private fun depositBanks(): RawHttpResponse = FakeHttp.ok(
        """
        {
          "banks": [
            {
              "id": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
              "bankName": "HDFC Bank",
              "accountLast4": "4821",
              "ifsc": "HDFC0000240",
              "modes": ["neft", "rtgs", "imps", "cash"],
              "depositDetails": {
                "accountNumber": "50200012344821",
                "accountHolder": "Rudra Payments Pvt Ltd",
                "accountBranch": "Connaught Place, New Delhi",
                "challanTemplate": null,
                "instructions": "Transfer from your registered bank account and enter the 12-22 character UTR."
              },
              "hasCashBranches": false
            },
            {
              "id": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2",
              "bankName": "Punjab National Bank",
              "accountLast4": "9104",
              "ifsc": "PUNB0015200",
              "modes": ["neft", "imps", "cash"],
              "depositDetails": {
                "accountNumber": "0152002100099104",
                "accountHolder": "Rudra Payments Pvt Ltd",
                "accountBranch": "Sansad Marg, New Delhi",
                "challanTemplate": "pnb",
                "instructions": "Use the PNB cash pay-in slip for branch cash deposits and upload the stamped slip."
              },
              "hasCashBranches": true
            }
          ]
        }
        """.trimIndent(),
    )

    private fun depositBranches(bankId: String, query: String): RawHttpResponse {
        val search = parseQueryParam(query, "search").lowercase()
        val offset = parseQueryParam(query, "offset").toIntOrNull() ?: 0
        val all = listOf(
            listOf("Sansad Marg Main", "New Delhi", "Delhi", "18 Sansad Marg", "110001"),
            listOf("Connaught Circus", "New Delhi", "Delhi", "Block B, Connaught Place", "110001"),
            listOf("Nariman Point", "Mumbai", "Maharashtra", "Maker Chambers IV", "400021"),
            listOf("MG Road", "Bengaluru", "Karnataka", "42 MG Road", "560001"),
        )
        val filtered = if (search.isBlank()) all else all.filter { row ->
            row.any { it.lowercase().contains(search) }
        }
        val page = filtered.drop(offset).take(25)
        val itemsJson = page.joinToString(",") { (name, city, state, address, pin) ->
            """{"name":"$name","city":"$city","state":"$state","address":"$address","pinCode":"$pin"}"""
        }
        val nextOffset = if (offset + 25 < filtered.size) (offset + 25).toString() else "null"
        return FakeHttp.ok("""{"items":[$itemsJson],"nextOffset":$nextOffset}""")
    }

    private fun uploadSlip(contentType: String?): RawHttpResponse {
        val normalized = contentType?.substringBefore(';')?.trim()?.lowercase()
        if (normalized !in setOf("image/png", "image/jpeg", "application/pdf")) {
            return FakeHttp.problem(415, "UNSUPPORTED_FILE", "Upload a PNG, JPEG or PDF file")
        }
        return FakeHttp.ok("""{"slipId":"${UUID.randomUUID()}"}""", status = 201)
    }

    private fun createCreditRequest(body: String?, idempotencyKey: String?): RawHttpResponse {
        if (!idempotencyKey.isNullOrBlank()) {
            idempotentResponses["credit:$idempotencyKey"]?.let { return it }
        }
        val json = runCatching { AppJson.parseToJsonElement(body ?: "{}") as JsonObject }.getOrNull()
            ?: return FakeHttp.problem(400, "VALIDATION_ERROR", "Invalid JSON")
        val accountId = json["accountId"]?.jsonPrimitive?.content ?: ""
        val mode = json["mode"]?.jsonPrimitive?.content ?: "neft"
        val amount = json["amount"]?.jsonPrimitive?.longOrNull ?: 0L
        val depositDate = json["depositDate"]?.jsonPrimitive?.content ?: "2026-12-12"
        val utr = json["utr"]?.jsonPrimitive?.content
        val branch = json["branch"]?.jsonPrimitive?.content
        val remarks = json["remarks"]?.jsonPrimitive?.content
        val hasSlip = json["slipId"] != null

        if (utr == "FAIL001" || amount == 99_900L) {
            return FakeHttp.problem(422, "DUPLICATE_UTR", "This UTR or reference has already been used for this account.")
        }

        val (bankName, last4) = if (accountId.endsWith("2")) {
            "Punjab National Bank" to "9104"
        } else {
            "HDFC Bank" to "4821"
        }
        val now = Instant.now().toString()
        val fastSuccess = utr == "FAST001" || amount == 50_000L
        val record = CreditRecord(
            id = UUID.randomUUID().toString(),
            bankName = bankName,
            accountLast4 = last4,
            mode = mode,
            amount = amount,
            utrLast4 = utr?.takeLast(4),
            depositDate = depositDate,
            branch = branch,
            remarks = remarks,
            hasSlip = hasSlip,
            state = if (fastSuccess) "success" else "pending",
            reasonCode = null,
            createdAt = now,
            updatedAt = now,
            decidedAt = if (fastSuccess) now else null,
            message = if (fastSuccess) "Wallet credited." else "We’ll update your wallet after it is approved.",
            autoApproveOnPoll = !fastSuccess,
        )
        creditRequests.add(0, record)
        val response = FakeHttp.ok(record.toJson(), status = 201)
        if (!idempotencyKey.isNullOrBlank()) {
            idempotentResponses["credit:$idempotencyKey"] = response
        }
        return response
    }

    private fun listCreditRequests(query: String): RawHttpResponse {
        val stateFilter = parseQueryParam(query, "state")
        val filtered = if (stateFilter.isBlank()) creditRequests else creditRequests.filter { it.state == stateFilter }
        val items = filtered.joinToString(",") { it.toJson() }
        return FakeHttp.ok("""{"items":[$items],"nextCursor":null}""")
    }

    private fun getCreditRequest(id: String): RawHttpResponse {
        val record = creditRequests.firstOrNull { it.id == id }
            ?: return FakeHttp.problem(404, "NOT_FOUND", "Credit request not found")
        if (record.state == "pending" && record.autoApproveOnPoll) {
            val count = (creditPollCounts[id] ?: 0) + 1
            creditPollCounts[id] = count
            if (count >= 2) {
                val now = Instant.now().toString()
                record.state = "success"
                record.updatedAt = now
                record.decidedAt = now
                record.message = "Wallet credited after verification."
            }
        }
        return FakeHttp.ok(record.toJson())
    }

    private fun cancelCreditRequest(id: String): RawHttpResponse {
        val record = creditRequests.firstOrNull { it.id == id }
            ?: return FakeHttp.problem(404, "NOT_FOUND", "Credit request not found")
        if (record.state != "pending") {
            return FakeHttp.problem(409, "INVALID_STATE", "Only pending requests can be cancelled.")
        }
        val now = Instant.now().toString()
        record.state = "failed"
        record.reasonCode = "CANCELLED"
        record.updatedAt = now
        record.decidedAt = now
        record.message = "You cancelled this request."
        return FakeHttp.ok(record.toJson())
    }

    private fun upiLimits(): RawHttpResponse = FakeHttp.ok(
        """
        {
          "minAmount": 10000,
          "maxAmount": 1000000,
          "step": 10000,
          "dailyMax": 5000000,
          "dailyUsed": 500000,
          "quickAmounts": [20000, 50000, 100000, 200000, 500000],
          "qrValiditySeconds": 300
        }
        """.trimIndent(),
    )

    private fun quoteUpi(body: String?): RawHttpResponse {
        val json = runCatching { AppJson.parseToJsonElement(body ?: "{}") as JsonObject }.getOrNull()
            ?: return FakeHttp.problem(400, "VALIDATION_ERROR", "Invalid JSON")
        val amount = json["amount"]?.jsonPrimitive?.longOrNull ?: 0L
        val mobile = json["customerMobile"]?.jsonPrimitive?.content ?: ""
        if (mobile == "9999999999") {
            return FakeHttp.problem(422, "UPI_MOBILE_INVALID", "Enter a valid customer mobile number")
        }
        val fee = (amount * 15L) / 1000L
        val payable = amount + fee
        val commission = (amount * 5L) / 1000L
        val walletCredit = amount + commission
        return FakeHttp.ok(
            """
            {
              "amount": $amount,
              "fee": $fee,
              "payable": $payable,
              "commission": $commission,
              "walletCredit": $walletCredit,
              "qrValiditySeconds": 300
            }
            """.trimIndent(),
        )
    }

    private fun createUpiCollection(body: String?, idempotencyKey: String?): RawHttpResponse {
        if (!idempotencyKey.isNullOrBlank()) {
            idempotentResponses["upi:$idempotencyKey"]?.let { return it }
        }
        val json = runCatching { AppJson.parseToJsonElement(body ?: "{}") as JsonObject }.getOrNull()
            ?: return FakeHttp.problem(400, "VALIDATION_ERROR", "Invalid JSON")
        val amount = json["amount"]?.jsonPrimitive?.longOrNull ?: 0L
        val payable = json["payable"]?.jsonPrimitive?.longOrNull ?: amount
        val mobile = json["customerMobile"]?.jsonPrimitive?.content ?: ""
        val tpin = json["tpin"]?.jsonPrimitive?.content
        if (tpin != "123456") {
            return FakeHttp.problem(401, "TPIN_INVALID", "Incorrect TPIN. Please try again.", attemptsLeft = 2L)
        }

        if (amount == 90_000L) {
            return FakeHttp.problem(422, "UPI_DUPLICATE_COLLECTION", "A QR for this customer and amount is already waiting for payment")
        }

        val now = Instant.now()
        val nowIso = now.toString()
        val expiresIso = now.plusSeconds(300).toString()
        val fee = (payable - amount).coerceAtLeast(0L)
        val commission = (amount * 5L) / 1000L
        val instantSuccess = amount == 10_000L
        val tr = "RD${seq.getAndIncrement()}"
        val rupees = String.format(java.util.Locale.US, "%.2f", payable / 100.0)
        val record = UpiRecord(
            id = UUID.randomUUID().toString(),
            clientRef = UUID.randomUUID().toString(),
            customerMobile = mobile,
            amount = amount,
            fee = fee,
            payable = payable,
            commission = commission,
            status = if (instantSuccess) "success" else "pending",
            reasonCode = null,
            reasonMessage = null,
            qrPayload = "upi://pay?pa=rudra.agent@yesbank&pn=Rudra%20Agent&tr=$tr&am=$rupees&cu=INR",
            expiresAt = expiresIso,
            utr = if (instantSuccess) "434712345678" else null,
            walletCredit = if (instantSuccess) amount + commission else null,
            createdAt = nowIso,
            updatedAt = nowIso,
            paidAt = if (instantSuccess) nowIso else null,
            completedAt = if (instantSuccess) nowIso else null,
            message = if (instantSuccess) "Payment received and credited to your wallet." else null,
            autoSuccessOnPoll = !instantSuccess,
        )
        upiCollections.add(0, record)
        val response = FakeHttp.ok(record.toJson(), status = 201)
        if (!idempotencyKey.isNullOrBlank()) {
            idempotentResponses["upi:$idempotencyKey"] = response
        }
        return response
    }

    private fun listUpiCollections(query: String): RawHttpResponse {
        val statusFilter = parseQueryParam(query, "status")
        val filtered = if (statusFilter.isBlank()) upiCollections else upiCollections.filter { it.status == statusFilter }
        val items = filtered.joinToString(",") { it.toJson() }
        return FakeHttp.ok("""{"items":[$items],"nextCursor":null}""")
    }

    private fun getUpiCollection(id: String): RawHttpResponse {
        val record = upiCollections.firstOrNull { it.id == id }
            ?: return FakeHttp.problem(404, "UPI_COLLECTION_NOT_FOUND", "Collection not found")
        if (record.status == "pending" && record.autoSuccessOnPoll) {
            val count = (upiPollCounts[id] ?: 0) + 1
            upiPollCounts[id] = count
            if (count >= 2) {
                val now = Instant.now().toString()
                record.status = "success"
                record.utr = "43479812${seq.getAndIncrement().toString().padStart(4, '0')}"
                record.walletCredit = record.amount + record.commission
                record.updatedAt = now
                record.paidAt = now
                record.completedAt = now
                record.message = "Payment received and credited to your wallet."
            }
        }
        return FakeHttp.ok(record.toJson())
    }

    private fun cancelUpiCollection(id: String): RawHttpResponse {
        val record = upiCollections.firstOrNull { it.id == id }
            ?: return FakeHttp.problem(404, "UPI_COLLECTION_NOT_FOUND", "Collection not found")
        if (record.status != "pending") {
            return FakeHttp.problem(409, "UPI_STATE_INVALID", "The collection can no longer be cancelled")
        }
        val now = Instant.now().toString()
        record.status = "cancelled"
        record.reasonCode = "CANCELLED"
        record.reasonMessage = "Cancelled by agent"
        record.updatedAt = now
        record.message = "The QR was cancelled."
        return FakeHttp.ok(record.toJson())
    }

    private fun parseQueryParam(query: String, name: String): String {
        if (query.isBlank()) return ""
        return query.split('&')
            .mapNotNull { part ->
                val idx = part.indexOf('=')
                if (idx <= 0) null else part.substring(0, idx) to java.net.URLDecoder.decode(part.substring(idx + 1), "UTF-8")
            }
            .firstOrNull { it.first == name }
            ?.second
            ?: ""
    }

    private fun CreditRecord.toJson(): String {
        val utrJson = utrLast4?.let { "\"$it\"" } ?: "null"
        val branchJson = branch?.let { "\"${escapeJson(it)}\"" } ?: "null"
        val remarksJson = remarks?.let { "\"${escapeJson(it)}\"" } ?: "null"
        val reasonJson = reasonCode?.let { """{"code":"$it"}""" } ?: "null"
        val decidedJson = decidedAt?.let { "\"$it\"" } ?: "null"
        val msgJson = message?.let { "\"${escapeJson(it)}\"" } ?: "null"
        return """
            {
              "id": "$id",
              "account": {"bankName": "${escapeJson(bankName)}", "accountLast4": "$accountLast4"},
              "mode": "$mode",
              "amount": $amount,
              "utrLast4": $utrJson,
              "depositDate": "$depositDate",
              "branch": $branchJson,
              "remarks": $remarksJson,
              "hasSlip": $hasSlip,
              "state": "$state",
              "reason": $reasonJson,
              "createdAt": "$createdAt",
              "updatedAt": "$updatedAt",
              "decidedAt": $decidedJson,
              "message": $msgJson
            }
        """.trimIndent()
    }

    private fun UpiRecord.toJson(): String {
        val reasonJson = if (reasonCode != null && reasonMessage != null) {
            """{"code":"$reasonCode","message":"${escapeJson(reasonMessage!!)}"}"""
        } else {
            "null"
        }
        val utrJson = utr?.let { "\"$it\"" } ?: "null"
        val creditJson = walletCredit?.toString() ?: "null"
        val paidJson = paidAt?.let { "\"$it\"" } ?: "null"
        val completedJson = completedAt?.let { "\"$it\"" } ?: "null"
        val msgJson = message?.let { "\"${escapeJson(it)}\"" } ?: "null"
        return """
            {
              "id": "$id",
              "clientRef": "$clientRef",
              "customerMobile": "$customerMobile",
              "amount": $amount,
              "fee": $fee,
              "payable": $payable,
              "commission": $commission,
              "status": "$status",
              "reason": $reasonJson,
              "qrPayload": "${escapeJson(qrPayload)}",
              "expiresAt": "$expiresAt",
              "utr": $utrJson,
              "walletCredit": $creditJson,
              "createdAt": "$createdAt",
              "updatedAt": "$updatedAt",
              "paidAt": $paidJson,
              "completedAt": $completedJson,
              "message": $msgJson
            }
        """.trimIndent()
    }

    private fun dynamicQrLimits(): RawHttpResponse = FakeHttp.ok(
        """{"minAmount":10000,"maxAmount":1000000,"step":100,"qrValiditySeconds":120,"fee":500}""",
    )

    private fun createDynamicQr(body: String?, idempotencyKey: String?): RawHttpResponse {
        if (!idempotencyKey.isNullOrBlank()) {
            idempotentResponses["dynqr:$idempotencyKey"]?.let { return it }
        }
        val json = runCatching { AppJson.parseToJsonElement(body ?: "{}") as JsonObject }.getOrNull()
            ?: return FakeHttp.problem(400, "VALIDATION_ERROR", "Invalid JSON")
        val tpin = json["tpin"]?.jsonPrimitive?.content
        if (tpin != "123456") {
            return FakeHttp.problem(401, "TPIN_INVALID", "Incorrect TPIN. Please try again.", attemptsLeft = 2L)
        }
        val amount = json["amount"]?.jsonPrimitive?.longOrNull ?: 0L
        val payable = json["payable"]?.jsonPrimitive?.longOrNull ?: (amount + 500L)
        val now = Instant.now()
        val nowIso = now.toString()
        val expiresIso = now.plusSeconds(120).toString()
        val tr = "RDDYN${seq.getAndIncrement()}"
        val rupees = String.format(java.util.Locale.US, "%.2f", payable / 100.0)
        val record = UpiRecord(
            id = UUID.randomUUID().toString(),
            clientRef = UUID.randomUUID().toString(),
            customerMobile = "",
            amount = amount,
            fee = (payable - amount).coerceAtLeast(0L),
            payable = payable,
            commission = 0L,
            status = "pending",
            reasonCode = null,
            reasonMessage = null,
            qrPayload = "upi://pay?pa=rudra.merchant@yesbank&pn=Rudra%20Merchant&tr=$tr&am=$rupees&cu=INR",
            expiresAt = expiresIso,
            utr = null,
            walletCredit = null,
            createdAt = nowIso,
            updatedAt = nowIso,
            paidAt = null,
            completedAt = null,
            message = "Scan QR to pay.",
            autoSuccessOnPoll = true,
        )
        upiCollections.add(0, record)
        val response = FakeHttp.ok(record.toJson(), status = 201)
        if (!idempotencyKey.isNullOrBlank()) {
            idempotentResponses["dynqr:$idempotencyKey"] = response
        }
        return response
    }

    private fun getDynamicQr(id: String): RawHttpResponse {
        val record = upiCollections.firstOrNull { it.id == id }
            ?: return FakeHttp.problem(404, "NOT_FOUND", "Dynamic QR not found")
        if (record.status == "pending" && record.autoSuccessOnPoll) {
            val count = (upiPollCounts[id] ?: 0) + 1
            upiPollCounts[id] = count
            if (count >= 1) {
                val nowIso = Instant.now().toString()
                record.status = "success"
                record.utr = "434799000001"
                record.walletCredit = record.amount
                record.updatedAt = nowIso
                record.paidAt = nowIso
                record.completedAt = nowIso
                record.message = "Payment received."
            }
        }
        return FakeHttp.ok(record.toJson())
    }

    private fun listDynamicQr(): RawHttpResponse {
        val items = upiCollections.filter { it.customerMobile.isEmpty() && it.status == "success" }.joinToString(",") { it.toJson() }
        return FakeHttp.ok("""{"items":[$items],"nextCursor":null}""")
    }

    private fun escapeJson(value: String): String =
        value.replace("\\", "\\\\").replace("\"", "\\\"").replace("\n", "\\n")
}
