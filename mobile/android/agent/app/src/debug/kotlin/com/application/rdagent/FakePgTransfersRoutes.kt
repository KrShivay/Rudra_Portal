package com.application.rdagent

import com.application.rdagent.common.net.AppJson
import dev.rd.kit.core.http.RawHttpResponse
import java.time.Instant
import java.util.UUID
import java.util.concurrent.atomic.AtomicInteger
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull
import kotlinx.serialization.json.put

/** Fake `/app/pg/v1` PG-1b routes (DMP/Vendor IMPS, Intra FT, Inter FT, Add Funds, PG Credit). */
internal object FakePgTransfersRoutes {
    private val seq = AtomicInteger(1)
    private var pgBalancePaise: Long = 2_500_000L

    private data class FakeBene(
        val id: String,
        val bankName: String,
        val accountNumber: String,
        val ifsc: String,
        val nickname: String,
        val holderName: String,
        var status: String = "active",
    )

    private data class FakeSender(
        val mobile: String,
        val service: String,
        val firstName: String,
        val lastName: String,
        val dob: String,
        val gender: String,
        val pincode: String,
        val stateName: String,
        val address1: String,
        val address2: String?,
        val district: String,
        val city: String,
        val documentType: String,
        val idLast4: String,
        var remainingDailyLimit: Long = 2_500_000L,
        val dailyLimit: Long = 2_500_000L,
        var viewGranted: Boolean = true,
        val beneficiaries: MutableList<FakeBene> = mutableListOf(),
    )

    private data class FakeOtp(
        val otpRef: String,
        val mobile: String,
        val service: String,
        val purpose: String,
        val isMerchantOtp: Boolean = false,
        var verified: Boolean = false,
    )

    private data class FakeVerification(
        val id: String,
        val bankName: String,
        val accountNumber: String,
        val ifsc: String,
        val nickname: String,
        val holderName: String,
        val mobile: String,
        val service: String,
    )

    private data class FakeImpsTransfer(
        val id: String,
        val service: String,
        val mobile: String,
        val bene: FakeBene,
        val nickname: String,
        val amount: Long,
        val fee: Long,
        val gst: Long,
        val totalCharges: Long,
        val debitAmount: Long,
        val remainingDailyLimit: Long,
        val status: String,
        val reason: String?,
        val createdAt: String,
    )

    private data class FakeTopUp(
        val id: String,
        val amount: Long,
        var status: String,
        val redirectUrl: String,
        val createdAt: String,
        val expiresAt: String,
        var completedAt: String? = null,
    )

    private data class FakePgCredit(
        val id: String,
        val accountId: String,
        val bankName: String,
        val accountLast4: String,
        val mode: String,
        val amount: Long,
        val utr: String?,
        val depositDate: String,
        val branchName: String?,
        val branchCode: String?,
        val remarks: String?,
        val slipId: String?,
        var state: String = "pending",
        val createdAt: String,
    )

    private val senders = mutableMapOf(
        "9876543210:SENDER_TRANSFER" to FakeSender(
            mobile = "9876543210",
            service = "SENDER_TRANSFER",
            firstName = "Ramesh",
            lastName = "Kumar",
            dob = "1990-05-12",
            gender = "male",
            pincode = "110001",
            stateName = "Delhi",
            address1 = "12 Connaught Place",
            address2 = null,
            district = "New Delhi",
            city = "Connaught Place",
            documentType = "aadhaar",
            idLast4 = "4321",
            beneficiaries = mutableListOf(
                FakeBene(
                    id = "11111111-1111-4111-8111-111111111111",
                    bankName = "HDFC Bank",
                    accountNumber = "1234567890",
                    ifsc = "HDFC0001234",
                    nickname = "Ramesh HDFC",
                    holderName = "Ramesh Kumar",
                ),
            ),
        ),
        "9876543211:SENDER_TRANSFER" to FakeSender(
            mobile = "9876543211",
            service = "SENDER_TRANSFER",
            firstName = "Sita",
            lastName = "Devi",
            dob = "1988-08-20",
            gender = "female",
            pincode = "110001",
            stateName = "Delhi",
            address1 = "45 Janpath",
            address2 = null,
            district = "New Delhi",
            city = "Connaught Place",
            documentType = "aadhaar",
            idLast4 = "9999",
            viewGranted = false,
        ),
    )
    private val otps = mutableMapOf<String, FakeOtp>()
    private val verifications = mutableMapOf<String, FakeVerification>()
    private val impsTransfers = mutableListOf<FakeImpsTransfer>()
    private val topUps = mutableMapOf<String, FakeTopUp>()
    private val creditRequests = mutableMapOf<String, FakePgCredit>()

    fun handle(
        cleanPath: String,
        fullPath: String,
        method: String,
        body: String?,
        idempotencyKey: String?,
    ): RawHttpResponse? = when {
        cleanPath == "/app/pg/v1/transfer-config" && method == "GET" -> getTransferConfig()
        cleanPath == "/app/pg/v1/imps/senders/lookup" && method == "POST" -> lookupImpsSender(body)
        cleanPath == "/app/pg/v1/imps/senders" && method == "POST" -> registerImpsSender(body)
        cleanPath == "/app/pg/v1/imps/pincode" && method == "POST" -> lookupPincode(body)
        cleanPath == "/app/pg/v1/imps/otp" && method == "POST" -> sendImpsOtp(body)
        cleanPath == "/app/pg/v1/imps/otp/verify" && method == "POST" -> verifyImpsOtp(body)
        cleanPath == "/app/pg/v1/imps/banks" && method == "GET" -> listImpsBanks()
        cleanPath == "/app/pg/v1/imps/penny-drop/quote" && method == "POST" -> quotePennyDrop()
        cleanPath == "/app/pg/v1/imps/penny-drop" && method == "POST" -> verifyBeneficiary(body)
        cleanPath == "/app/pg/v1/imps/beneficiaries" && method == "POST" -> confirmBeneficiary(body)
        cleanPath == "/app/pg/v1/imps/beneficiaries/status" && method == "PUT" -> deactivateBeneficiary(body)
        cleanPath == "/app/pg/v1/imps/quote" && method == "POST" -> quoteImpsTransfer(body)
        cleanPath == "/app/pg/v1/imps/transfers" && method == "POST" -> createImpsTransfer(body, idempotencyKey)
        cleanPath == "/app/pg/v1/imps/transfers" && method == "GET" -> listImpsTransfers(fullPath)
        cleanPath.startsWith("/app/pg/v1/imps/transfers/") && method == "GET" ->
            getImpsTransfer(cleanPath.removePrefix("/app/pg/v1/imps/transfers/"))
        cleanPath == "/app/pg/v1/intra-ft/recipient" && method == "POST" -> lookupIntraRecipient(body)
        cleanPath == "/app/pg/v1/intra-ft/quote" && method == "POST" -> quoteIntra(body)
        cleanPath == "/app/pg/v1/intra-ft/transfers" && method == "POST" -> createIntra(body)
        cleanPath == "/app/pg/v1/inter-ft/agents" && method == "GET" -> listInterAgents()
        cleanPath == "/app/pg/v1/inter-ft/agents/search" && method == "POST" -> searchInterAgent(body)
        cleanPath == "/app/pg/v1/inter-ft/transfers" && method == "POST" -> createInter(body)
        cleanPath == "/app/pg/v1/add-funds/sessions" && method == "POST" -> createTopUp(body)
        cleanPath.startsWith("/app/pg/v1/add-funds/sessions/") && method == "GET" ->
            getTopUp(cleanPath.removePrefix("/app/pg/v1/add-funds/sessions/"))
        cleanPath == "/app/pg/v1/credit/accounts" && method == "GET" -> listCreditAccounts()
        cleanPath == "/app/pg/v1/credit/slips" && method == "POST" -> uploadCreditSlip()
        cleanPath == "/app/pg/v1/credit/requests" && method == "POST" -> createCreditRequest(body)
        cleanPath.startsWith("/app/pg/v1/credit/requests/") && method == "GET" ->
            getCreditRequest(cleanPath.removePrefix("/app/pg/v1/credit/requests/"))
        else -> null
    }

    private fun getTransferConfig(): RawHttpResponse = FakeHttp.ok(
        buildJsonObject {
            put("imps", buildJsonObject {
                put("minAmount", 10_000L)
                put("maxAmount", 500_000L)
                put("dailyLimit", 2_500_000L)
                put("pennyDropFee", 500L)
                put("feeBasisPoints", 100L)
                put("gstBasisPoints", 1800L)
            })
            put("intra", buildJsonObject {
                put("minAmount", 10_000L)
                put("maxAmount", 10_000_000L)
                put("fixedBasisPoints", 20L)
            })
            put("inter", buildJsonObject {
                put("minAmount", 10_000L)
                put("maxAmount", 10_000_000L)
                put("step", 100L)
            })
            put("topUp", buildJsonObject {
                put("minAmount", 20_000L)
                put("maxAmount", 500_000L)
                put("step", 10_000L)
                put("sessionValiditySeconds", 180L)
            })
        }.toString(),
    )

    private fun lookupImpsSender(body: String?): RawHttpResponse {
        val obj = parseObj(body) ?: return FakeHttp.problem(422, "VALIDATION_FAILED", "Invalid request.")
        val mobile = obj["mobile"]?.jsonPrimitive?.content ?: ""
        val service = obj["service"]?.jsonPrimitive?.content ?: "SENDER_TRANSFER"
        val sender = senders["$mobile:$service"]
        return when {
            sender == null -> FakeHttp.ok(buildJsonObject { put("status", "registration_required") }.toString())
            !sender.viewGranted -> FakeHttp.ok(buildJsonObject { put("status", "otp_required") }.toString())
            else -> FakeHttp.ok(senderFoundJson(sender).toString())
        }
    }

    private fun registerImpsSender(body: String?): RawHttpResponse {
        val obj = parseObj(body) ?: return FakeHttp.problem(422, "VALIDATION_FAILED", "Invalid request.")
        val mobile = obj["mobile"]?.jsonPrimitive?.content ?: ""
        val service = obj["service"]?.jsonPrimitive?.content ?: "SENDER_TRANSFER"
        val idNum = obj["idNumber"]?.jsonPrimitive?.content ?: "1234"
        val sender = FakeSender(
            mobile = mobile,
            service = service,
            firstName = obj["firstName"]?.jsonPrimitive?.content ?: "Test",
            lastName = obj["lastName"]?.jsonPrimitive?.content ?: "User",
            dob = obj["dob"]?.jsonPrimitive?.content ?: "1990-01-01",
            gender = obj["gender"]?.jsonPrimitive?.content ?: "male",
            pincode = obj["pincode"]?.jsonPrimitive?.content ?: "110001",
            stateName = obj["stateName"]?.jsonPrimitive?.content ?: "Delhi",
            address1 = obj["address1"]?.jsonPrimitive?.content ?: "Line 1",
            address2 = obj["address2"]?.jsonPrimitive?.content,
            district = obj["district"]?.jsonPrimitive?.content ?: "New Delhi",
            city = obj["city"]?.jsonPrimitive?.content ?: "New Delhi",
            documentType = obj["documentType"]?.jsonPrimitive?.content ?: "aadhaar",
            idLast4 = idNum.takeLast(4).padStart(4, '0'),
        )
        senders["$mobile:$service"] = sender
        return FakeHttp.ok(senderFoundJson(sender).toString(), status = 201)
    }

    private fun lookupPincode(body: String?): RawHttpResponse {
        val obj = parseObj(body) ?: return FakeHttp.problem(422, "VALIDATION_FAILED", "Invalid request.")
        val pin = obj["pincode"]?.jsonPrimitive?.content ?: ""
        return FakeHttp.ok(
            buildJsonObject {
                put("pincode", pin)
                put("state", "Delhi")
                put("district", "New Delhi")
                put("tehsils", buildJsonArray { add(JsonPrimitive("Connaught Place")); add(JsonPrimitive("Chanakyapuri")) })
            }.toString(),
        )
    }

    private fun sendImpsOtp(body: String?): RawHttpResponse {
        val obj = parseObj(body) ?: return FakeHttp.problem(422, "VALIDATION_FAILED", "Invalid request.")
        val mobile = obj["mobile"]?.jsonPrimitive?.content ?: ""
        val service = obj["service"]?.jsonPrimitive?.content ?: "SENDER_TRANSFER"
        val purpose = obj["purpose"]?.jsonPrimitive?.content ?: "view"
        val isMerchant = obj["isMerchantOtp"]?.jsonPrimitive?.booleanOrNull ?: false
        val otpRef = UUID.randomUUID().toString()
        otps[otpRef] = FakeOtp(otpRef, mobile, service, purpose, isMerchant)
        val now = Instant.now()
        return FakeHttp.ok(
            buildJsonObject {
                put("otpRef", otpRef)
                put("expiresAt", now.plusSeconds(300).toString())
                put("resendAvailableAt", now.plusSeconds(30).toString())
                put("message", "OTP sent.")
            }.toString(),
        )
    }

    private fun verifyImpsOtp(body: String?): RawHttpResponse {
        val obj = parseObj(body) ?: return FakeHttp.problem(422, "VALIDATION_FAILED", "Invalid request.")
        val otpRef = obj["otpRef"]?.jsonPrimitive?.content ?: ""
        val otp = obj["otp"]?.jsonPrimitive?.content ?: ""
        val rec = otps[otpRef] ?: return FakeHttp.problem(404, "OTP_NOT_FOUND", "OTP challenge not found.")
        val expected = if (rec.isMerchantOtp) "654321" else "123456"
        if (otp != expected) return FakeHttp.problem(422, "OTP_INVALID", "Invalid OTP.")
        rec.verified = true
        if (rec.purpose == "view") {
            senders["${rec.mobile}:${rec.service}"]?.viewGranted = true
        }
        return FakeHttp.ok(
            buildJsonObject {
                put("otpRef", rec.otpRef)
                put("purpose", rec.purpose)
                put("message", "OTP verified.")
            }.toString(),
        )
    }

    private fun listImpsBanks(): RawHttpResponse = FakeHttp.ok(
        buildJsonObject {
            put("items", buildJsonArray {
                add(buildJsonObject { put("bankName", "HDFC Bank"); put("ifsc", "HDFC0001234") })
                add(buildJsonObject { put("bankName", "ICICI Bank"); put("ifsc", "ICIC0001234") })
                add(buildJsonObject { put("bankName", "State Bank of India"); put("ifsc", "SBIN0001234") })
            })
        }.toString(),
    )

    private fun quotePennyDrop(): RawHttpResponse = FakeHttp.ok(
        buildJsonObject {
            put("fee", 500L)
            put("gst", 90L)
            put("totalCharges", 590L)
        }.toString(),
    )

    private fun verifyBeneficiary(body: String?): RawHttpResponse {
        val obj = parseObj(body) ?: return FakeHttp.problem(422, "VALIDATION_FAILED", "Invalid request.")
        val accountNumber = obj["accountNumber"]?.jsonPrimitive?.content ?: ""
        if (accountNumber.endsWith("00")) {
            return FakeHttp.problem(422, "PENNY_DROP_FAILED", "Bank account verification failed.")
        }
        val verificationId = UUID.randomUUID().toString()
        val bankName = obj["bankName"]?.jsonPrimitive?.content ?: "HDFC Bank"
        val ifsc = obj["ifsc"]?.jsonPrimitive?.content ?: "HDFC0001234"
        val nickname = obj["nickname"]?.jsonPrimitive?.content ?: "Beneficiary"
        val mobile = obj["mobile"]?.jsonPrimitive?.content ?: ""
        val service = obj["service"]?.jsonPrimitive?.content ?: "SENDER_TRANSFER"
        val holderName = "Verified $nickname"
        verifications[verificationId] = FakeVerification(verificationId, bankName, accountNumber, ifsc, nickname, holderName, mobile, service)
        return FakeHttp.ok(
            buildJsonObject {
                put("bankName", bankName)
                put("accountNumber", accountNumber)
                put("ifsc", ifsc)
                put("nickname", nickname)
                put("fee", 500L)
                put("gst", 90L)
                put("totalCharges", 590L)
                put("verificationId", verificationId)
                put("holderName", holderName)
                put("expiresAt", Instant.now().plusSeconds(300).toString())
                put("message", "Account verified.")
            }.toString(),
        )
    }

    private fun confirmBeneficiary(body: String?): RawHttpResponse {
        val obj = parseObj(body) ?: return FakeHttp.problem(422, "VALIDATION_FAILED", "Invalid request.")
        val verId = obj["verificationId"]?.jsonPrimitive?.content ?: ""
        val ver = verifications[verId] ?: return FakeHttp.problem(404, "NOT_FOUND", "Verification not found.")
        val bene = FakeBene(
            id = UUID.randomUUID().toString(),
            bankName = ver.bankName,
            accountNumber = ver.accountNumber,
            ifsc = ver.ifsc,
            nickname = ver.nickname,
            holderName = ver.holderName,
        )
        senders["${ver.mobile}:${ver.service}"]?.beneficiaries?.add(bene)
        return FakeHttp.ok(beneJson(bene, "Beneficiary added.").toString(), status = 201)
    }

    private fun deactivateBeneficiary(body: String?): RawHttpResponse {
        val obj = parseObj(body) ?: return FakeHttp.problem(422, "VALIDATION_FAILED", "Invalid request.")
        val mobile = obj["mobile"]?.jsonPrimitive?.content ?: ""
        val service = obj["service"]?.jsonPrimitive?.content ?: "SENDER_TRANSFER"
        val beneId = obj["beneficiaryId"]?.jsonPrimitive?.content ?: ""
        val bene = senders["$mobile:$service"]?.beneficiaries?.firstOrNull { it.id == beneId }
            ?: return FakeHttp.problem(404, "NOT_FOUND", "Beneficiary not found.")
        bene.status = "inactive"
        return FakeHttp.ok(beneJson(bene, "Beneficiary deactivated.").toString())
    }

    private fun quoteImpsTransfer(body: String?): RawHttpResponse {
        val obj = parseObj(body) ?: return FakeHttp.problem(422, "VALIDATION_FAILED", "Invalid request.")
        val amount = obj["amount"]?.jsonPrimitive?.longOrNull ?: 0L
        val fee = kotlin.math.round(amount * 0.01).toLong()
        val gst = kotlin.math.round(fee * 0.18).toLong()
        return FakeHttp.ok(
            buildJsonObject {
                put("fee", fee)
                put("gst", gst)
                put("totalCharges", fee + gst)
                put("amount", amount)
                put("debitAmount", amount)
                put("remainingDailyLimit", 2_500_000L)
            }.toString(),
        )
    }

    private fun createImpsTransfer(body: String?, @Suppress("UNUSED_PARAMETER") idempotencyKey: String?): RawHttpResponse {
        val obj = parseObj(body) ?: return FakeHttp.problem(422, "VALIDATION_FAILED", "Invalid request.")
        val mobile = obj["mobile"]?.jsonPrimitive?.content ?: ""
        val service = obj["service"]?.jsonPrimitive?.content ?: "SENDER_TRANSFER"
        val beneId = obj["beneficiaryId"]?.jsonPrimitive?.content ?: ""
        val amount = obj["amount"]?.jsonPrimitive?.longOrNull ?: 0L
        val nickname = obj["nickname"]?.jsonPrimitive?.content ?: "Beneficiary"
        val sender = senders["$mobile:$service"] ?: return FakeHttp.problem(404, "NOT_FOUND", "Sender not found.")
        val bene = sender.beneficiaries.firstOrNull { it.id == beneId } ?: return FakeHttp.problem(404, "NOT_FOUND", "Beneficiary not found.")
        val fee = kotlin.math.round(amount * 0.01).toLong()
        val gst = kotlin.math.round(fee * 0.18).toLong()
        val declined = bene.accountNumber.endsWith("01")
        if (!declined) {
            sender.remainingDailyLimit = (sender.remainingDailyLimit - amount).coerceAtLeast(0L)
            pgBalancePaise = (pgBalancePaise - amount).coerceAtLeast(0L)
        }
        val rec = FakeImpsTransfer(
            id = UUID.randomUUID().toString(),
            service = service,
            mobile = mobile,
            bene = bene,
            nickname = nickname,
            amount = amount,
            fee = fee,
            gst = gst,
            totalCharges = fee + gst,
            debitAmount = if (declined) 0L else amount,
            remainingDailyLimit = sender.remainingDailyLimit,
            status = if (declined) "failed" else "success",
            reason = if (declined) "PARTNER_DECLINED" else null,
            createdAt = Instant.now().toString(),
        )
        impsTransfers.add(0, rec)
        return FakeHttp.ok(impsTransferJson(rec, if (declined) "Transfer declined by bank." else "Transfer completed.").toString())
    }

    private fun listImpsTransfers(fullPath: String): RawHttpResponse {
        val service = fullPath.substringAfter("service=", "").substringBefore('&').ifBlank { "SENDER_TRANSFER" }
        val items = impsTransfers.filter { it.service == service && it.status == "success" }.take(5)
        return FakeHttp.ok(
            buildJsonObject {
                put("items", buildJsonArray { items.forEach { add(impsTransferJson(it, null)) } })
            }.toString(),
        )
    }

    private fun getImpsTransfer(id: String): RawHttpResponse {
        val rec = impsTransfers.firstOrNull { it.id == id } ?: return FakeHttp.problem(404, "NOT_FOUND", "Transfer not found.")
        return FakeHttp.ok(impsTransferJson(rec, null).toString())
    }

    private fun lookupIntraRecipient(body: String?): RawHttpResponse {
        val obj = parseObj(body) ?: return FakeHttp.problem(422, "VALIDATION_FAILED", "Invalid request.")
        val mobile = obj["mobile"]?.jsonPrimitive?.content ?: ""
        return FakeHttp.ok(
            buildJsonObject {
                put("id", "22222222-2222-4222-8222-222222222222")
                put("name", "Anil Verma")
                put("mobile", mobile)
                put("zone", "DL")
            }.toString(),
        )
    }

    private fun quoteIntra(body: String?): RawHttpResponse {
        val obj = parseObj(body) ?: return FakeHttp.problem(422, "VALIDATION_FAILED", "Invalid request.")
        val recipientId = obj["recipientId"]?.jsonPrimitive?.content ?: ""
        val amount = obj["amount"]?.jsonPrimitive?.longOrNull ?: 0L
        val customBps = obj["customBasisPoints"]?.jsonPrimitive?.longOrNull ?: 0L
        val fixedBps = 20L
        val fixedCharge = kotlin.math.round(amount * fixedBps / 10000.0).toLong()
        val customCharge = kotlin.math.round(amount * customBps / 10000.0).toLong()
        val finalAmount = amount - fixedCharge - customCharge
        if (finalAmount <= 0L) return FakeHttp.problem(422, "VALIDATION_FAILED", "Net amount must be positive.")
        return FakeHttp.ok(
            buildJsonObject {
                put("recipientId", recipientId)
                put("amount", amount)
                put("customBasisPoints", customBps)
                put("fixedBasisPoints", fixedBps)
                put("fixedCharge", fixedCharge)
                put("customCharge", customCharge)
                put("finalAmount", finalAmount)
                put("balance", pgBalancePaise)
            }.toString(),
        )
    }

    private fun createIntra(body: String?): RawHttpResponse {
        val obj = parseObj(body) ?: return FakeHttp.problem(422, "VALIDATION_FAILED", "Invalid request.")
        val recipientId = obj["recipientId"]?.jsonPrimitive?.content ?: ""
        val amount = obj["amount"]?.jsonPrimitive?.longOrNull ?: 0L
        val customBps = obj["customBasisPoints"]?.jsonPrimitive?.longOrNull ?: 0L
        val fixedBps = 20L
        val fixedCharge = kotlin.math.round(amount * fixedBps / 10000.0).toLong()
        val customCharge = kotlin.math.round(amount * customBps / 10000.0).toLong()
        val finalAmount = amount - fixedCharge - customCharge
        pgBalancePaise = (pgBalancePaise - finalAmount).coerceAtLeast(0L)
        return FakeHttp.ok(
            buildJsonObject {
                put("recipientId", recipientId)
                put("amount", amount)
                put("customBasisPoints", customBps)
                put("fixedBasisPoints", fixedBps)
                put("fixedCharge", fixedCharge)
                put("customCharge", customCharge)
                put("finalAmount", finalAmount)
                put("balance", pgBalancePaise)
                put("id", UUID.randomUUID().toString())
                put("recipient", buildJsonObject {
                    put("id", recipientId)
                    put("name", "Anil Verma")
                    put("mobile", "9811111111")
                    put("zone", "DL")
                })
                put("status", "success")
                put("createdAt", Instant.now().toString())
                put("message", "Intra FT transfer completed.")
            }.toString(),
        )
    }

    private fun listInterAgents(): RawHttpResponse = FakeHttp.ok(
        buildJsonObject {
            put("items", buildJsonArray {
                add(buildJsonObject {
                    put("id", "33333333-3333-4333-8333-333333333333")
                    put("name", "Sub Agent North")
                    put("mobile", "9822222222")
                    put("zone", "DL")
                    put("balance", 500_000L)
                    put("relationship", "sub_agent")
                })
            })
        }.toString(),
    )

    private fun searchInterAgent(body: String?): RawHttpResponse {
        val obj = parseObj(body) ?: return FakeHttp.problem(422, "VALIDATION_FAILED", "Invalid request.")
        val mobile = obj["mobile"]?.jsonPrimitive?.content ?: ""
        return FakeHttp.ok(
            buildJsonObject {
                put("id", "33333333-3333-4333-8333-333333333333")
                put("name", "Sub Agent North")
                put("mobile", mobile)
                put("zone", "DL")
                put("balance", 500_000L)
                put("relationship", "sub_agent")
            }.toString(),
        )
    }

    private fun createInter(body: String?): RawHttpResponse {
        val obj = parseObj(body) ?: return FakeHttp.problem(422, "VALIDATION_FAILED", "Invalid request.")
        val counterpartyId = obj["counterpartyId"]?.jsonPrimitive?.content ?: ""
        val amount = obj["amount"]?.jsonPrimitive?.longOrNull ?: 0L
        val mode = obj["mode"]?.jsonPrimitive?.content ?: "push"
        val origId = obj["originalTransferId"]?.jsonPrimitive?.content
        if (mode == "push") pgBalancePaise = (pgBalancePaise - amount).coerceAtLeast(0L) else pgBalancePaise += amount
        return FakeHttp.ok(
            buildJsonObject {
                put("id", UUID.randomUUID().toString())
                put("counterparty", buildJsonObject {
                    put("id", counterpartyId)
                    put("name", "Sub Agent North")
                    put("mobile", "9822222222")
                    put("zone", "DL")
                })
                put("amount", amount)
                put("mode", mode)
                put("originalTransferId", origId)
                put("remaining", if (mode == "push") amount else 0L)
                put("status", "success")
                put("createdAt", Instant.now().toString())
                put("message", "Inter FT transfer completed.")
            }.toString(),
        )
    }

    private fun createTopUp(body: String?): RawHttpResponse {
        val obj = parseObj(body) ?: return FakeHttp.problem(422, "VALIDATION_FAILED", "Invalid request.")
        val amount = obj["amount"]?.jsonPrimitive?.longOrNull ?: 0L
        val id = UUID.randomUUID().toString()
        val now = Instant.now()
        val rec = FakeTopUp(
            id = id,
            amount = amount,
            status = "pending",
            redirectUrl = "https://sandbox.rudra.test/pg/return?topUpId=$id",
            createdAt = now.toString(),
            expiresAt = now.plusSeconds(180).toString(),
        )
        topUps[id] = rec
        return FakeHttp.ok(topUpJson(rec, "Top-up session created.").toString(), status = 201)
    }

    private fun getTopUp(id: String): RawHttpResponse {
        val rec = topUps[id] ?: return FakeHttp.problem(404, "NOT_FOUND", "Top-up not found.")
        if (rec.status == "pending") {
            rec.status = "success"
            rec.completedAt = Instant.now().toString()
            pgBalancePaise += rec.amount
        }
        return FakeHttp.ok(topUpJson(rec, "PG wallet topped up.").toString())
    }

    private fun listCreditAccounts(): RawHttpResponse = FakeHttp.ok(
        buildJsonObject {
            put("accounts", buildJsonArray {
                add(buildJsonObject {
                    put("bankName", "HDFC Bank")
                    put("accountLast4", "4321")
                    put("id", "44444444-4444-4444-8444-444444444444")
                    put("ifsc", "HDFC0001234")
                    put("modes", buildJsonArray { add(JsonPrimitive("neft")); add(JsonPrimitive("imps")); add(JsonPrimitive("rtgs")) })
                })
            })
            put("limits", buildJsonObject {
                put("minAmount", 10_000L)
                put("maxAmount", 50_000_000L)
                put("depositDateWindowDays", 30L)
            })
        }.toString(),
    )

    private fun uploadCreditSlip(): RawHttpResponse = FakeHttp.ok(
        buildJsonObject { put("slipId", UUID.randomUUID().toString()) }.toString(),
    )

    private fun createCreditRequest(body: String?): RawHttpResponse {
        val obj = parseObj(body) ?: return FakeHttp.problem(422, "VALIDATION_FAILED", "Invalid request.")
        val id = UUID.randomUUID().toString()
        val rec = FakePgCredit(
            id = id,
            accountId = obj["accountId"]?.jsonPrimitive?.content ?: "44444444-4444-4444-8444-444444444444",
            bankName = "HDFC Bank",
            accountLast4 = "4321",
            mode = obj["mode"]?.jsonPrimitive?.content ?: "neft",
            amount = obj["amount"]?.jsonPrimitive?.longOrNull ?: 10_000L,
            utr = obj["utr"]?.jsonPrimitive?.content,
            depositDate = obj["depositDate"]?.jsonPrimitive?.content ?: Instant.now().toString().take(10),
            branchName = obj["branchName"]?.jsonPrimitive?.content,
            branchCode = obj["branchCode"]?.jsonPrimitive?.content,
            remarks = obj["remarks"]?.jsonPrimitive?.content,
            slipId = obj["slipId"]?.jsonPrimitive?.content,
            state = "pending",
            createdAt = Instant.now().toString(),
        )
        creditRequests[id] = rec
        return FakeHttp.ok(creditJson(rec, "Credit request submitted for approval.").toString(), status = 201)
    }

    private fun getCreditRequest(id: String): RawHttpResponse {
        val rec = creditRequests[id] ?: return FakeHttp.problem(404, "NOT_FOUND", "Credit request not found.")
        return FakeHttp.ok(creditJson(rec, "Credit request is ${rec.state}.").toString())
    }

    private fun senderFoundJson(s: FakeSender): JsonObject = buildJsonObject {
        put("status", "found")
        put("name", "${s.firstName} ${s.lastName}")
        put("mobile", s.mobile)
        put("profile", buildJsonObject {
            put("firstName", s.firstName)
            put("lastName", s.lastName)
            put("dob", s.dob)
            put("gender", s.gender)
            put("pincode", s.pincode)
            put("stateName", s.stateName)
            put("address1", s.address1)
            put("address2", s.address2)
            put("district", s.district)
            put("city", s.city)
            put("documentType", s.documentType)
            put("idLast4", s.idLast4)
        })
        put("remainingDailyLimit", s.remainingDailyLimit)
        put("dailyLimit", s.dailyLimit)
        put("beneficiaries", buildJsonArray { s.beneficiaries.forEach { add(beneJson(it, null)) } })
    }

    private fun beneJson(b: FakeBene, msg: String?): JsonObject = buildJsonObject {
        put("bankName", b.bankName)
        put("accountNumber", b.accountNumber)
        put("ifsc", b.ifsc)
        put("nickname", b.nickname)
        put("id", b.id)
        put("holderName", b.holderName)
        put("status", b.status)
        if (msg != null) put("message", msg)
    }

    private fun impsTransferJson(t: FakeImpsTransfer, msg: String?): JsonObject = buildJsonObject {
        put("fee", t.fee)
        put("gst", t.gst)
        put("totalCharges", t.totalCharges)
        put("amount", t.amount)
        put("debitAmount", t.debitAmount)
        put("remainingDailyLimit", t.remainingDailyLimit)
        put("id", t.id)
        put("service", t.service)
        put("mobile", t.mobile)
        put("beneficiary", beneJson(t.bene, null))
        put("nickname", t.nickname)
        put("status", t.status)
        put("reason", t.reason)
        put("createdAt", t.createdAt)
        if (msg != null) put("message", msg)
    }

    private fun topUpJson(t: FakeTopUp, msg: String): JsonObject = buildJsonObject {
        put("id", t.id)
        put("amount", t.amount)
        put("status", t.status)
        put("redirectUrl", t.redirectUrl)
        put("expiresAt", t.expiresAt)
        put("createdAt", t.createdAt)
        put("completedAt", t.completedAt)
        put("message", msg)
    }

    private fun creditJson(c: FakePgCredit, msg: String): JsonObject = buildJsonObject {
        put("id", c.id)
        put("account", buildJsonObject {
            put("bankName", c.bankName)
            put("accountLast4", c.accountLast4)
        })
        put("mode", c.mode)
        put("amount", c.amount)
        put("utrLast4", c.utr?.takeLast(4))
        put("utr", c.utr)
        put("depositDate", c.depositDate)
        put("branch", c.branchName)
        put("branchName", c.branchName)
        put("branchCode", c.branchCode)
        put("remarks", c.remarks)
        put("hasSlip", c.slipId != null)
        put("slipId", c.slipId)
        put("state", c.state)
        put("reason", null as String?)
        put("createdAt", c.createdAt)
        put("updatedAt", c.createdAt)
        put("message", msg)
    }

    private fun parseObj(body: String?): JsonObject? =
        body?.let { runCatching { AppJson.parseToJsonElement(it) as? JsonObject }.getOrNull() }
}
