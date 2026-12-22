package com.application.rdagent

import com.application.rdagent.common.net.AppJson
import dev.rd.kit.core.http.RawHttpResponse
import java.time.Instant
import java.util.concurrent.atomic.AtomicInteger
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull
import kotlinx.serialization.json.put

internal object FakeDmtRoutes : FakeRoutes {
    private const val VALID_OTP = "123456"
    private const val VALID_TPIN = "123456"
    private val txnSeq = AtomicInteger(1)
    private val beneSeq = AtomicInteger(10)
    private var tpinAttemptsLeft = 3

    private data class FakeSender(
        val mobile: String,
        val name: String,
        val status: String,
        val kyc: String,
        val aadhaarMasked: String?,
        val monthly: Long,
        val used: Long,
        val available: Long,
    )

    private data class FakeBene(
        val id: String,
        val senderMobile: String,
        val name: String,
        val bankName: String,
        val ifsc: String,
        val accountNumber: String,
        val verified: Boolean,
        val verifiedName: String?,
    )

    private data class FakeDmtTxn(
        val id: String,
        val amount: Long,
        var state: String,
        val kind: String,
        val senderMobile: String,
        val beneficiaryName: String,
        val bankName: String,
        val accountNumber: String,
        val ifsc: String,
        val mode: String?,
        val fee: Long,
        val partnerRef: String,
        val utr: String?,
        val verificationRef: String?,
        var polls: Int = 0,
        var message: String,
    )

    private val senders = mutableMapOf<String, FakeSender>()
    private val beneficiaries = mutableMapOf<String, MutableList<FakeBene>>()
    private val txns = mutableMapOf<String, FakeDmtTxn>()
    private val idempotencyCache = mutableMapOf<String, RawHttpResponse>()
    private val pendingOtpRefs = mutableMapOf<String, Pair<String, String>>() // otpRef -> mobile, name
    private val pendingKycRefs = mutableMapOf<String, String>() // kycRef -> mobile

    init {
        seed()
    }

    override fun reset() {
        tpinAttemptsLeft = 3
        senders.clear()
        beneficiaries.clear()
        txns.clear()
        idempotencyCache.clear()
        pendingOtpRefs.clear()
        pendingKycRefs.clear()
        seed()
    }

    private fun seed() {
        senders["9876543210"] = FakeSender(
            mobile = "9876543210",
            name = "Aarav Sharma",
            status = "active",
            kyc = "verified",
            aadhaarMasked = "XXXXXXXX1234",
            monthly = 2_500_000L,
            used = 500_000L,
            available = 2_000_000L,
        )
        senders["9876543211"] = FakeSender(
            mobile = "9876543211",
            name = "Priya Verma",
            status = "active",
            kyc = "none",
            aadhaarMasked = null,
            monthly = 1_000_000L,
            used = 0L,
            available = 1_000_000L,
        )
        beneficiaries["9876543210"] = mutableListOf(
            FakeBene(
                id = "11111111-1111-4111-8111-111111111111",
                senderMobile = "9876543210",
                name = "Neha Gupta",
                bankName = "State Bank of India",
                ifsc = "SBIN0000001",
                accountNumber = "123456789012",
                verified = true,
                verifiedName = "NEHA GUPTA",
            ),
            FakeBene(
                id = "22222222-2222-4222-8222-222222222222",
                senderMobile = "9876543210",
                name = "Rohan Kumar",
                bankName = "HDFC Bank",
                ifsc = "HDFC0000002",
                accountNumber = "987654321098",
                verified = false,
                verifiedName = null,
            ),
        )
    }

    override fun handle(
        method: String,
        path: String,
        body: String?,
        idempotencyKey: String?,
    ): RawHttpResponse? {
        val cleanPath = path.substringBefore("?")
        return when {
            method == "GET" && cleanPath == "/app/dmt/v1/config" ->
                FakeHttp.ok("""{"splitEnabled":true,"chunkAmount":500000,"requiredSenderFields":["address","dateOfBirth","pincode"]}""")
            method == "GET" && cleanPath == "/app/dmt/v1/banks" ->
                FakeHttp.ok("""{"items":[{"name":"State Bank of India","ifscPrefix":"SBIN"},{"name":"HDFC Bank","ifscPrefix":"HDFC"},{"name":"ICICI Bank","ifscPrefix":"ICIC"},{"name":"Fictional Bank","ifscPrefix":"FICT"}]}""")
            method == "GET" && cleanPath.startsWith("/app/dmt/v1/transfers/") && cleanPath.contains("/chunks/") -> {
                val chunkId = cleanPath.substringAfterLast("/chunks/")
                FakeHttp.ok("""{"id":"$chunkId","amount":500000,"fee":5000,"reference":"REF-$chunkId","state":"success","reasonCode":null,"completedAt":"${Instant.now()}","message":"Chunk transfer successful.","receipt":{"kind":"transfer","amount":500000,"fee":5000,"bankRef":"UTR-$chunkId","completedAt":"${Instant.now()}","senderMobile":"9876543210","beneficiaryName":"Neha Gupta","bankName":"State Bank of India","accountNumber":"123456789012","ifsc":"SBIN0000001","mode":"imps"}}""")
            }
            method == "POST" && cleanPath == "/app/dmt/v1/senders/lookup" -> handleSenderLookup(body)
            method == "POST" && cleanPath == "/app/dmt/v1/senders" -> handleRegisterSender(body)
            method == "POST" && cleanPath == "/app/dmt/v1/senders/verify" -> handleVerifySender(body)
            method == "POST" && cleanPath == "/app/dmt/v1/senders/kyc/otp" -> handleStartKycOtp(body)
            method == "POST" && cleanPath == "/app/dmt/v1/senders/kyc/otp/verify" -> handleVerifyKycOtp(body)
            method == "POST" && cleanPath == "/app/dmt/v1/senders/kyc/biometric" -> handleSubmitKycBiometric(body, idempotencyKey)
            method == "POST" && cleanPath == "/app/dmt/v1/senders/beneficiaries/lookup" -> handleListBeneficiaries(body)
            method == "POST" && cleanPath == "/app/dmt/v1/senders/beneficiaries" -> handleAddBeneficiary(body)
            method == "DELETE" && cleanPath.startsWith("/app/dmt/v1/beneficiaries/") -> {
                val id = cleanPath.removePrefix("/app/dmt/v1/beneficiaries/")
                handleDeleteBeneficiary(id)
            }
            method == "GET" && cleanPath.startsWith("/app/dmt/v1/ifsc/") -> {
                val ifsc = cleanPath.removePrefix("/app/dmt/v1/ifsc/")
                handleLookupIfsc(ifsc)
            }
            method == "POST" && cleanPath == "/app/dmt/v1/quote" -> handleQuote(body)
            method == "POST" && cleanPath == "/app/transactions/v1/transactions" -> {
                handleCreateTransaction(body, idempotencyKey)
            }
            method == "GET" && cleanPath.startsWith("/app/transactions/v1/transactions/") -> {
                val id = cleanPath.removePrefix("/app/transactions/v1/transactions/")
                handleGetTransaction(id)
            }
            else -> null
        }
    }

    private fun handleSenderLookup(body: String?): RawHttpResponse {
        val mobile = parseJson(body)?.get("mobile")?.jsonPrimitive?.content.orEmpty()
        val sender = senders[mobile]
            ?: return FakeHttp.problem(404, "SENDER_NOT_FOUND", "No sender was found for this mobile number.")
        return FakeHttp.ok(senderJson(sender).toString())
    }

    private fun handleRegisterSender(body: String?): RawHttpResponse {
        val json = parseJson(body) ?: return FakeHttp.problem(400, "VALIDATION_ERROR", "Invalid request.")
        val mobile = json["mobile"]?.jsonPrimitive?.content.orEmpty()
        val name = json["name"]?.jsonPrimitive?.content.orEmpty()
        if (mobile.length != 10 || name.isBlank()) {
            return FakeHttp.problem(400, "VALIDATION_ERROR", "Enter a valid mobile and name.")
        }
        val ref = "otp-ref-${mobile.takeLast(4)}"
        pendingOtpRefs[ref] = mobile to name
        return FakeHttp.ok("""{"otpRef":"$ref"}""", status = 201)
    }

    private fun handleVerifySender(body: String?): RawHttpResponse {
        val json = parseJson(body) ?: return FakeHttp.problem(400, "VALIDATION_ERROR", "Invalid request.")
        val mobile = json["mobile"]?.jsonPrimitive?.content.orEmpty()
        val otpRef = json["otpRef"]?.jsonPrimitive?.content.orEmpty()
        val otp = json["otp"]?.jsonPrimitive?.content.orEmpty()
        if (otp != VALID_OTP) {
            return FakeHttp.problem(400, "OTP_INVALID", "The OTP is wrong or has expired. Check it or request a new one.")
        }
        val pending = pendingOtpRefs.remove(otpRef)
        val name = pending?.second ?: "Customer"
        val sender = FakeSender(
            mobile = mobile,
            name = name,
            status = "active",
            kyc = "none",
            aadhaarMasked = null,
            monthly = 1_000_000L,
            used = 0L,
            available = 1_000_000L,
        )
        senders[mobile] = sender
        return FakeHttp.ok(senderJson(sender).toString())
    }

    private fun handleStartKycOtp(body: String?): RawHttpResponse {
        val json = parseJson(body) ?: return FakeHttp.problem(400, "VALIDATION_ERROR", "Invalid request.")
        val mobile = json["mobile"]?.jsonPrimitive?.content.orEmpty()
        val ref = "kyc-ref-${mobile.takeLast(4)}"
        pendingKycRefs[ref] = mobile
        return FakeHttp.ok("""{"kycRef":"$ref"}""")
    }

    private fun handleVerifyKycOtp(body: String?): RawHttpResponse {
        val json = parseJson(body) ?: return FakeHttp.problem(400, "VALIDATION_ERROR", "Invalid request.")
        val mobile = json["mobile"]?.jsonPrimitive?.content.orEmpty()
        val otp = json["otp"]?.jsonPrimitive?.content.orEmpty()
        if (otp != VALID_OTP) {
            return FakeHttp.problem(400, "OTP_INVALID", "The OTP is wrong or has expired. Check it or request a new one.")
        }
        val existing = senders[mobile]
            ?: return FakeHttp.problem(404, "SENDER_NOT_FOUND", "No sender was found for this mobile number.")
        val updated = existing.copy(
            kyc = "verified",
            aadhaarMasked = "XXXXXXXX5678",
            monthly = 2_500_000L,
            available = (2_500_000L - existing.used).coerceAtLeast(0L),
        )
        senders[mobile] = updated
        return FakeHttp.ok(senderJson(updated).toString())
    }

    private fun handleSubmitKycBiometric(body: String?, idempotencyKey: String?): RawHttpResponse {
        if (!idempotencyKey.isNullOrBlank()) {
            idempotencyCache[idempotencyKey]?.let { return it }
        }
        val json = parseJson(body) ?: return FakeHttp.problem(400, "VALIDATION_ERROR", "Invalid request.")
        val mobile = json["mobile"]?.jsonPrimitive?.content.orEmpty()
        val aadhaar = json["aadhaar"]?.jsonPrimitive?.content.orEmpty()
        val pidData = json["pidData"]?.jsonPrimitive?.content.orEmpty()
        if (!Regex("^[0-9]{12}$").matches(aadhaar)) {
            return FakeHttp.problem(422, "VALIDATION_ERROR", "Enter a valid 12-digit Aadhaar number.")
        }
        if (pidData.isBlank() || json["deviceInfo"] == null) {
            return FakeHttp.problem(422, "VALIDATION_ERROR", "Fingerprint capture is required.")
        }
        val existing = senders[mobile]
            ?: return FakeHttp.problem(404, "SENDER_NOT_FOUND", "No sender was found for this mobile number.")
        val updated = existing.copy(
            kyc = "verified",
            aadhaarMasked = "XXXXXXXX${aadhaar.takeLast(4)}",
            monthly = 2_500_000L,
            available = (2_500_000L - existing.used).coerceAtLeast(0L),
        )
        senders[mobile] = updated
        val response = FakeHttp.ok(senderJson(updated).toString())
        if (!idempotencyKey.isNullOrBlank()) {
            idempotencyCache[idempotencyKey] = response
        }
        return response
    }

    private fun handleListBeneficiaries(body: String?): RawHttpResponse {
        val mobile = parseJson(body)?.get("mobile")?.jsonPrimitive?.content.orEmpty()
        val list = beneficiaries[mobile].orEmpty()
        val array = JsonArray(list.map { beneJson(it) })
        return FakeHttp.ok(buildJsonObject { put("items", array) }.toString())
    }

    private fun handleAddBeneficiary(body: String?): RawHttpResponse {
        val json = parseJson(body) ?: return FakeHttp.problem(400, "VALIDATION_ERROR", "Invalid request.")
        val mobile = json["mobile"]?.jsonPrimitive?.content.orEmpty()
        val name = json["name"]?.jsonPrimitive?.content.orEmpty()
        val accountNumber = json["accountNumber"]?.jsonPrimitive?.content.orEmpty()
        val ifsc = json["ifsc"]?.jsonPrimitive?.content.orEmpty()
        val verificationRef = json["verificationRef"]?.jsonPrimitive?.content
        val list = beneficiaries.getOrPut(mobile) { mutableListOf() }
        if (list.any { it.accountNumber == accountNumber && it.ifsc == ifsc }) {
            return FakeHttp.problem(409, "BENEFICIARY_EXISTS", "This account is already saved for this sender.")
        }
        val id = "33333333-3333-4333-8333-${beneSeq.getAndIncrement().toString().padStart(12, '0')}"
        val bank = bankForIfsc(ifsc)?.first ?: "Fiction Bank"
        val item = FakeBene(
            id = id,
            senderMobile = mobile,
            name = name,
            bankName = bank,
            ifsc = ifsc,
            accountNumber = accountNumber,
            verified = !verificationRef.isNullOrBlank(),
            verifiedName = if (!verificationRef.isNullOrBlank()) name.uppercase() else null,
        )
        list.add(0, item)
        return FakeHttp.ok(beneJson(item).toString(), status = 201)
    }

    private fun handleDeleteBeneficiary(id: String): RawHttpResponse {
        val removed = beneficiaries.values.any { list -> list.removeIf { it.id == id } }
        if (!removed) {
            return FakeHttp.problem(404, "BENEFICIARY_NOT_FOUND", "This beneficiary no longer exists.")
        }
        return RawHttpResponse(
            status = 204,
            body = ByteArray(0),
            etag = null,
            requestId = "fake-del-$id",
            durationMs = 5,
        )
    }

    private fun handleLookupIfsc(ifsc: String): RawHttpResponse {
        if (ifsc == "XXXX0000000") {
            return FakeHttp.problem(404, "IFSC_NOT_FOUND", "IFSC not found.")
        }
        val (bank, branch) = bankForIfsc(ifsc) ?: ("Fiction Bank" to "Main Branch")
        return FakeHttp.ok(
            buildJsonObject {
                put("ifsc", ifsc)
                put("bank", bank)
                put("branch", branch)
            }.toString(),
        )
    }

    private fun handleQuote(body: String?): RawHttpResponse {
        val json = parseJson(body) ?: return FakeHttp.problem(400, "VALIDATION_ERROR", "Invalid quote request.")
        val kind = json["kind"]?.jsonPrimitive?.content
        val expiresAt = Instant.now().plusSeconds(300).toString()
        return if (kind == "verify") {
            FakeHttp.ok(
                buildJsonObject {
                    put("quoteRef", "dmt-q-verify-${System.currentTimeMillis()}")
                    put("amount", 0L)
                    put("fee", 400L)
                    put("total", 400L)
                    put("expiresAt", expiresAt)
                }.toString(),
            )
        } else {
            val amount = json["amount"]?.jsonPrimitive?.longOrNull ?: 0L
            val chunkSize = 500_000L
            val chunks = mutableListOf<Pair<Long, Long>>()
            var remaining = amount
            while (remaining > 0L) {
                val part = minOf(remaining, chunkSize)
                val partFee = (part / 100L).coerceAtLeast(100L)
                chunks.add(part to partFee)
                remaining -= part
            }
            val totalFee = chunks.sumOf { it.second }
            FakeHttp.ok(
                buildJsonObject {
                    put("quoteRef", "dmt-q-${amount}-${System.currentTimeMillis()}")
                    put("amount", amount)
                    put("fee", totalFee)
                    put("total", amount + totalFee)
                    put("expiresAt", expiresAt)
                    put(
                        "split",
                        buildJsonObject {
                            put("chunkCount", chunks.size)
                            put(
                                "chunks",
                                JsonArray(
                                    chunks.map { (a, f) ->
                                        buildJsonObject {
                                            put("amount", a)
                                            put("fee", f)
                                        }
                                    },
                                ),
                            )
                        },
                    )
                }.toString(),
            )
        }
    }

    private fun handleCreateTransaction(body: String?, idempotencyKey: String?): RawHttpResponse? {
        val json = parseJson(body) ?: return null
        val service = json["service"]?.jsonPrimitive?.content ?: return null
        if (service != "bc") return null

        if (idempotencyKey != null) {
            idempotencyCache[idempotencyKey]?.let { return it }
        }

        val tpin = json["tpin"]?.jsonPrimitive?.content.orEmpty()
        if (tpin != VALID_TPIN) {
            tpinAttemptsLeft = (tpinAttemptsLeft - 1).coerceAtLeast(0)
            return FakeHttp.problem(
                status = 400,
                code = "TPIN_INVALID",
                detail = "Incorrect TPIN.",
                attemptsLeft = tpinAttemptsLeft.toLong(),
            )
        }
        tpinAttemptsLeft = 3

        val amount = json["amount"]?.jsonPrimitive?.longOrNull ?: 0L
        val details = json["details"]?.jsonObject ?: return FakeHttp.problem(400, "VALIDATION_ERROR", "Missing details.")
        val kind = details["kind"]?.jsonPrimitive?.content ?: "transfer"
        val senderMobile = details["senderMobile"]?.jsonPrimitive?.content.orEmpty()
        val id = "dmt-txn-${txnSeq.getAndIncrement()}"
        val now = Instant.now().toString()

        if (kind == "verify") {
            val accountObj = details["account"]?.jsonObject
            val beneId = details["beneficiaryId"]?.jsonPrimitive?.content
            val existingBene = beneficiaries[senderMobile]?.firstOrNull { it.id == beneId }
            val beneName = accountObj?.get("name")?.jsonPrimitive?.content ?: existingBene?.name ?: "Account Holder"
            val accNum = accountObj?.get("accountNumber")?.jsonPrimitive?.content ?: existingBene?.accountNumber ?: "123456789012"
            val ifsc = accountObj?.get("ifsc")?.jsonPrimitive?.content ?: existingBene?.ifsc ?: "SBIN0000001"
            val bankName = bankForIfsc(ifsc)?.first ?: existingBene?.bankName ?: "Fiction Bank"
            val txn = FakeDmtTxn(
                id = id,
                amount = amount,
                state = "success",
                kind = "verify",
                senderMobile = senderMobile,
                beneficiaryName = beneName.uppercase(),
                bankName = bankName,
                accountNumber = accNum,
                ifsc = ifsc,
                mode = null,
                fee = amount,
                partnerRef = "VRF-${txnSeq.get()}",
                utr = null,
                verificationRef = "vref-${txnSeq.get()}",
                message = "Account verified.",
            )
            txns[id] = txn
            val res = FakeHttp.ok(createTxnJson(txn, now).toString())
            if (idempotencyKey != null) idempotencyCache[idempotencyKey] = res
            return res
        }

        val beneId = details["beneficiaryId"]?.jsonPrimitive?.content.orEmpty()
        val mode = details["mode"]?.jsonPrimitive?.content ?: "imps"
        val bene = beneficiaries[senderMobile]?.firstOrNull { it.id == beneId }
        val isFail = amount == 50500L
        val isPending = amount == 20200L
        val state = when {
            isFail -> "failed"
            isPending -> "pending"
            else -> "success"
        }
        val msg = when (state) {
            "failed" -> "The bank declined the transaction."
            "pending" -> "Transfer is being processed by the bank."
            else -> "Money transfer successful."
        }
        val txn = FakeDmtTxn(
            id = id,
            amount = amount,
            state = state,
            kind = "transfer",
            senderMobile = senderMobile,
            beneficiaryName = bene?.verifiedName ?: bene?.name ?: "Beneficiary",
            bankName = bene?.bankName ?: "State Bank of India",
            accountNumber = bene?.accountNumber ?: "123456789012",
            ifsc = bene?.ifsc ?: "SBIN0000001",
            mode = mode,
            fee = (amount / 101L).coerceAtLeast(100L),
            partnerRef = "DMT-${txnSeq.get()}",
            utr = if (state == "success") "UTR${100000000 + txnSeq.get()}" else null,
            verificationRef = null,
            message = msg,
        )
        txns[id] = txn
        val res = FakeHttp.ok(createTxnJson(txn, now).toString())
        if (idempotencyKey != null) idempotencyCache[idempotencyKey] = res
        return res
    }

    private fun handleGetTransaction(id: String): RawHttpResponse? {
        val txn = txns[id] ?: return null
        if (txn.state == "pending") {
            txn.polls += 1
            if (txn.polls >= 1) {
                txn.state = "success"
                txn.message = "Money transfer successful."
            }
        }
        val now = Instant.now().toString()
        val json = buildJsonObject {
            put("id", txn.id)
            put("service", "bc")
            put("amount", txn.amount)
            put("state", txn.state)
            put("reason", if (txn.state == "failed") buildJsonObject { put("code", "PARTNER_DECLINED") } else kotlinx.serialization.json.JsonNull)
            put("partnerRef", txn.partnerRef)
            put("createdAt", now)
            put("updatedAt", now)
            put("completedAt", if (txn.state == "success") JsonPrimitive(now) else kotlinx.serialization.json.JsonNull)
            put("reversedAt", kotlinx.serialization.json.JsonNull)
            put("message", txn.message)
            if (txn.state == "success") {
                put(
                    "dmtReceipt",
                    buildJsonObject {
                        put("bankRef", txn.partnerRef)
                        txn.utr?.let { put("utr", it) }
                        txn.verificationRef?.let { put("verificationRef", it) }
                        put("kind", txn.kind)
                        put("senderMobile", txn.senderMobile)
                        put("beneficiaryName", txn.beneficiaryName)
                        put("bankName", txn.bankName)
                        put("accountNumber", txn.accountNumber)
                        put("ifsc", txn.ifsc)
                        txn.mode?.let { put("mode", it) }
                        put("amount", txn.amount)
                        put("fee", txn.fee)
                        put("completedAt", now)
                    },
                )
            }
        }
        return FakeHttp.ok(json.toString())
    }

    private fun senderJson(s: FakeSender): JsonObject = buildJsonObject {
        put("mobile", s.mobile)
        put("name", s.name)
        put("status", s.status)
        put("kyc", s.kyc)
        put("aadhaarMasked", s.aadhaarMasked?.let(::JsonPrimitive) ?: kotlinx.serialization.json.JsonNull)
        put(
            "limits",
            buildJsonObject {
                put("monthly", s.monthly)
                put("used", s.used)
                put("available", s.available)
            },
        )
    }

    private fun beneJson(b: FakeBene): JsonObject = buildJsonObject {
        put("id", b.id)
        put("name", b.name)
        put("bankName", b.bankName)
        put("ifsc", b.ifsc)
        put("accountMasked", "••••${b.accountNumber.takeLast(4)}")
        put("verified", b.verified)
        put("verifiedName", b.verifiedName?.let(::JsonPrimitive) ?: kotlinx.serialization.json.JsonNull)
        put("accountNumber", b.accountNumber)
    }

    private fun createTxnJson(t: FakeDmtTxn, now: String): JsonObject = buildJsonObject {
        put("id", t.id)
        put("service", "bc")
        put("amount", t.amount)
        put("state", t.state)
        put("reason", if (t.state == "failed") buildJsonObject { put("code", "PARTNER_DECLINED") } else kotlinx.serialization.json.JsonNull)
        put("partnerRef", t.partnerRef)
        put("createdAt", now)
        put("updatedAt", now)
        put("completedAt", if (t.state == "success") JsonPrimitive(now) else kotlinx.serialization.json.JsonNull)
        put("reversedAt", kotlinx.serialization.json.JsonNull)
        put("message", t.message)
    }

    private fun bankForIfsc(ifsc: String): Pair<String, String>? = when {
        ifsc.startsWith("SBIN") -> "State Bank of India" to "Main Branch"
        ifsc.startsWith("HDFC") -> "HDFC Bank" to "Fort Branch"
        ifsc.startsWith("ICIC") -> "ICICI Bank" to "BKC Branch"
        ifsc.startsWith("FICT") -> "Fiction Bank" to "Demo Branch"
        else -> null
    }

    private fun parseJson(body: String?): JsonObject? = try {
        body?.let { AppJson.parseToJsonElement(it).jsonObject }
    } catch (_: Exception) {
        null
    }
}
