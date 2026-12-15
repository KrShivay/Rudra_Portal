package com.application.rdagent

import com.application.rdagent.common.net.AppJson
import dev.rd.kit.core.http.RawHttpResponse
import java.net.URLEncoder
import java.time.Instant
import java.util.UUID
import java.util.concurrent.atomic.AtomicInteger
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull
import kotlinx.serialization.json.put

/** CMS and PG fake routes (P10 A9b). */
internal object FakeCmsPgRoutes : FakeRoutes {
    private val seq = AtomicInteger(1)
    private val idempotentResponses = mutableMapOf<String, RawHttpResponse>()
    private val cmsPollCounts = mutableMapOf<String, Int>()
    private val pgPollCounts = mutableMapOf<String, Int>()

    private data class CmsFetchRecord(
        val fetchRef: String,
        val billerId: String,
        val billerName: String,
        val reference: String,
        val customerName: String?,
        val dueDate: String?,
        val fixedAmount: Long?,
        val minAmount: Long,
        val maxAmount: Long,
    )

    private data class CmsPaymentRecord(
        val id: String,
        val billerId: String,
        val billerName: String,
        val reference: String,
        val amount: Long,
        val fee: Long,
        val total: Long,
        var status: String,
        var reason: String?,
        var providerRef: String?,
        val createdAt: String,
        var completedAt: String?,
        var message: String?,
        val autoSuccessOnPoll: Boolean,
    )

    private data class PgAccountRecord(
        val id: String,
        val accountNumber: String,
        val holderName: String,
        val bankName: String,
        val last4: String,
        val ifsc: String,
        val accountType: String,
        var status: String,
        var otpExpiresAt: String?,
        val ownerKey: String = "agent",
    )

    private data class PgVerificationRecord(
        val verificationId: String,
        val accountNumber: String,
        val holderName: String,
        val bankName: String,
        val ifsc: String,
        val accountType: String,
        val expiresAt: String,
        val ownerKey: String,
    )

    private data class PgCustomerRecord(
        val id: String,
        val mobile: String,
        var status: String,
        var name: String?,
        var email: String?,
        var digiLockerVerified: Boolean,
        var kycStarted: Boolean = false,
    )

    private data class PgCustomerOtpRecord(
        val otpRef: String,
        val customerId: String,
        val purpose: String,
        var verified: Boolean = false,
    )

    private data class PgPaymentRecord(
        val id: String,
        val method: String,
        val amount: Long,
        val fee: Long,
        val settlementAmount: Long,
        val cardType: String?,
        val cardNetwork: String?,
        val category: String?,
        val last4: String?,
        var status: String,
        var reason: String?,
        val mode: String?,
        val customerMobile: String?,
        val accountId: String?,
        val accountNumber: String?,
        val holderName: String?,
        val bankName: String?,
        val ifsc: String?,
        val accountType: String?,
        val accountLast4: String?,
        var providerRef: String?,
        val createdAt: String,
        val expiresAt: String,
        var completedAt: String?,
        var message: String?,
        val targetStatusOnReturn: String,
        val autoSuccessOnPoll: Boolean,
    )

    private data class PgSettlementRecord(
        val id: String,
        val accountId: String,
        val amount: Long,
        val serviceFee: Long,
        val gst: Long,
        val totalCharges: Long,
        val debitAmount: Long,
        val accountNumber: String,
        val holderName: String,
        val bankName: String,
        val ifsc: String,
        val accountType: String,
        val createdAt: String,
    )

    private val cmsFetches = mutableMapOf<String, CmsFetchRecord>()
    private val cmsPayments = mutableListOf<CmsPaymentRecord>()
    private val pgAccounts = mutableListOf<PgAccountRecord>()
    private val pgVerifications = mutableMapOf<String, PgVerificationRecord>()
    private val pgCustomers = mutableListOf<PgCustomerRecord>()
    private val pgCustomerOtps = mutableMapOf<String, PgCustomerOtpRecord>()
    private val pgPayments = mutableListOf<PgPaymentRecord>()
    private val pgSettlements = mutableListOf<PgSettlementRecord>()
    private var pgWalletBalancePaise: Long = 250_000L

    init {
        seedDefaults()
    }

    override fun reset() {
        idempotentResponses.clear()
        cmsPollCounts.clear()
        pgPollCounts.clear()
        cmsFetches.clear()
        cmsPayments.clear()
        pgAccounts.clear()
        pgVerifications.clear()
        pgCustomers.clear()
        pgCustomerOtps.clear()
        pgPayments.clear()
        pgSettlements.clear()
        pgWalletBalancePaise = 250_000L
        seedDefaults()
    }

    private fun seedDefaults() {
        val now = Instant.now().toString()
        cmsPayments.add(
            CmsPaymentRecord(
                id = "11111111-1111-4111-8111-111111111101",
                billerId = "bajaj_finserv",
                billerName = "Bajaj Finserv EMI",
                reference = "400012345678",
                amount = 450_000L,
                fee = 500L,
                total = 450_500L,
                status = "success",
                reason = null,
                providerRef = "CMS900001",
                createdAt = now,
                completedAt = now,
                message = "Cash collection completed.",
                autoSuccessOnPoll = false,
            ),
        )
        val seededCustomerId = "44444444-4444-4444-8444-444444444401"
        pgCustomers.add(
            PgCustomerRecord(
                id = seededCustomerId,
                mobile = "9876543210",
                status = "verified",
                name = "Asha Verma",
                email = "asha.verma@example.com",
                digiLockerVerified = true,
                kycStarted = true,
            ),
        )
        pgAccounts.addAll(
            listOf(
                PgAccountRecord(
                    id = "22222222-2222-4222-8222-222222222201",
                    accountNumber = "50100012344321",
                    holderName = "Priya Sharma",
                    bankName = "HDFC Bank",
                    last4 = "4321",
                    ifsc = "HDFC0001234",
                    accountType = "savings",
                    status = "active",
                    otpExpiresAt = null,
                    ownerKey = "agent",
                ),
                PgAccountRecord(
                    id = "22222222-2222-4222-8222-222222222202",
                    accountNumber = "00010055668899",
                    holderName = "Rohan Verma",
                    bankName = "ICICI Bank",
                    last4 = "8899",
                    ifsc = "ICIC0000456",
                    accountType = "current",
                    status = "pending",
                    otpExpiresAt = Instant.now().plusSeconds(600).toString(),
                    ownerKey = "agent",
                ),
                PgAccountRecord(
                    id = "22222222-2222-4222-8222-222222222203",
                    accountNumber = "123456789012",
                    holderName = "Asha Verma",
                    bankName = "Fictional Bank",
                    last4 = "9012",
                    ifsc = "FICT0000001",
                    accountType = "savings",
                    status = "active",
                    otpExpiresAt = null,
                    ownerKey = seededCustomerId,
                ),
            ),
        )
        pgPayments.add(
            PgPaymentRecord(
                id = "33333333-3333-4333-8333-333333333301",
                method = "card",
                amount = 150_000L,
                fee = 1_875L,
                settlementAmount = 148_125L,
                cardType = "debit",
                cardNetwork = "Visa",
                category = "TRAVEL",
                last4 = "4242",
                status = "success",
                reason = null,
                mode = "settle_later",
                customerMobile = "9876543210",
                accountId = null,
                accountNumber = null,
                holderName = null,
                bankName = null,
                ifsc = null,
                accountType = null,
                accountLast4 = null,
                providerRef = "PG900001",
                createdAt = now,
                expiresAt = Instant.now().plusSeconds(900).toString(),
                completedAt = now,
                message = "Card payment completed.",
                targetStatusOnReturn = "success",
                autoSuccessOnPoll = false,
            ),
        )
    }

    override fun handle(method: String, path: String, body: String?, idempotencyKey: String?): RawHttpResponse? {
        val cleanPath = path.substringBefore('?')
        FakePgTransfersRoutes.handle(cleanPath, path, method, body, idempotencyKey)?.let { return it }
        return when {
            cleanPath == "/app/cms/v1/billers" && method == "GET" -> listCmsBillers()
            cleanPath == "/app/cms/v1/fetch" && method == "POST" -> fetchCmsReference(body)
            cleanPath == "/app/cms/v1/quote" && method == "POST" -> quoteCmsPayment(body)
            cleanPath == "/app/cms/v1/payments" && method == "POST" -> payCms(body, idempotencyKey)
            cleanPath == "/app/cms/v1/payments" && method == "GET" -> listCmsPayments(path)
            cleanPath.startsWith("/app/cms/v1/payments/") && method == "GET" ->
                getCmsPayment(cleanPath.removePrefix("/app/cms/v1/payments/"))

            cleanPath == "/app/pg/v1/config" && method == "GET" -> getPgConfig()
            cleanPath == "/app/pg/v1/wallet" && method == "GET" -> getPgWallet()
            cleanPath == "/app/pg/v1/stats" && method == "GET" -> getPgStats(path)
            cleanPath == "/app/pg/v1/accounts/ifsc" && method == "POST" -> lookupPgIfsc(body)
            cleanPath == "/app/pg/v1/accounts/penny-drop" && method == "POST" -> verifyPgBankAccount("agent", body)
            cleanPath == "/app/pg/v1/accounts" && method == "GET" -> listPgAccounts("agent")
            cleanPath == "/app/pg/v1/accounts" && method == "POST" -> addPgAccount("agent", body, idempotencyKey)
            cleanPath.startsWith("/app/pg/v1/accounts/") && cleanPath.endsWith("/verify") && method == "POST" ->
                verifyPgAccount(
                    cleanPath.removePrefix("/app/pg/v1/accounts/").removeSuffix("/verify"),
                    body,
                )
            cleanPath.startsWith("/app/pg/v1/accounts/") && cleanPath.endsWith("/status") && method == "PUT" ->
                setPgAccountStatus(
                    cleanPath.removePrefix("/app/pg/v1/accounts/").removeSuffix("/status"),
                    body,
                    idempotencyKey,
                )

            cleanPath == "/app/pg/v1/customers/lookup" && method == "POST" -> lookupPgCustomer(body)
            cleanPath.startsWith("/app/pg/v1/customers/") && cleanPath.endsWith("/otp") && method == "POST" ->
                sendPgCustomerOtp(cleanPath.removePrefix("/app/pg/v1/customers/").removeSuffix("/otp"), body)
            cleanPath.startsWith("/app/pg/v1/customers/") && cleanPath.endsWith("/otp/verify") && method == "POST" ->
                verifyPgCustomerOtp(cleanPath.removePrefix("/app/pg/v1/customers/").removeSuffix("/otp/verify"), body)
            cleanPath.startsWith("/app/pg/v1/customers/") && cleanPath.endsWith("/digilocker/start") && method == "POST" ->
                startPgCustomerKyc(cleanPath.removePrefix("/app/pg/v1/customers/").removeSuffix("/digilocker/start"))
            cleanPath.startsWith("/app/pg/v1/customers/") && cleanPath.endsWith("/digilocker/status") && method == "GET" ->
                getPgCustomerKyc(cleanPath.removePrefix("/app/pg/v1/customers/").removeSuffix("/digilocker/status"))
            cleanPath.startsWith("/app/pg/v1/customers/") && cleanPath.endsWith("/profile") && method == "PUT" ->
                updatePgCustomerProfile(cleanPath.removePrefix("/app/pg/v1/customers/").removeSuffix("/profile"), body)
            cleanPath.startsWith("/app/pg/v1/customers/") && cleanPath.endsWith("/accounts/penny-drop") && method == "POST" ->
                verifyPgBankAccount(cleanPath.removePrefix("/app/pg/v1/customers/").removeSuffix("/accounts/penny-drop"), body)
            cleanPath.startsWith("/app/pg/v1/customers/") && cleanPath.endsWith("/accounts") && method == "GET" ->
                listPgAccounts(cleanPath.removePrefix("/app/pg/v1/customers/").removeSuffix("/accounts"))
            cleanPath.startsWith("/app/pg/v1/customers/") && cleanPath.endsWith("/accounts") && method == "POST" ->
                addPgAccount(cleanPath.removePrefix("/app/pg/v1/customers/").removeSuffix("/accounts"), body, idempotencyKey)

            cleanPath == "/app/pg/v1/bin" && method == "POST" -> lookupPgBin(body)
            cleanPath == "/app/pg/v1/quote" && method == "POST" -> quotePg(body)
            cleanPath == "/app/pg/v1/sessions" && method == "POST" -> createPgSession(body, idempotencyKey)
            cleanPath == "/app/pg/v1/payments" && method == "GET" -> listPgPayments(path)
            cleanPath.startsWith("/app/pg/v1/payments/") && method == "GET" ->
                getPgPayment(cleanPath.removePrefix("/app/pg/v1/payments/"))

            cleanPath == "/app/pg/v1/settlement/charges" && method == "POST" -> quotePgSettlement(body)
            cleanPath == "/app/pg/v1/settlements" && method == "POST" -> createPgSettlement(body, idempotencyKey)

            cleanPath == "/app/pg/v1/reports" && method == "GET" -> listPgReports()
            cleanPath.startsWith("/app/pg/v1/reports/") && cleanPath.endsWith("/export") && method == "GET" ->
                exportPgReport(cleanPath.removePrefix("/app/pg/v1/reports/").removeSuffix("/export"), path)
            cleanPath.startsWith("/app/pg/v1/reports/") && method == "GET" ->
                getPgReport(cleanPath.removePrefix("/app/pg/v1/reports/"), path)

            else -> null
        }
    }

    private fun listCmsBillers(): RawHttpResponse {
        val json = buildJsonObject {
            put(
                "items",
                buildJsonArray {
                    add(
                        buildJsonObject {
                            put("id", "bajaj_finserv")
                            put("name", "Bajaj Finserv EMI")
                            put(
                                "fields",
                                buildJsonArray {
                                    add(
                                        buildJsonObject {
                                            put("id", "loan_account")
                                            put("label", "Loan account number")
                                            put("format", "digits")
                                            put("required", true)
                                            put("minLength", 8)
                                            put("maxLength", 16)
                                        },
                                    )
                                    add(
                                        buildJsonObject {
                                            put("id", "mobile")
                                            put("label", "Customer mobile")
                                            put("format", "mobile")
                                            put("required", false)
                                            put("minLength", 10)
                                            put("maxLength", 10)
                                        },
                                    )
                                },
                            )
                        },
                    )
                    add(
                        buildJsonObject {
                            put("id", "airtel_cms")
                            put("name", "Airtel Payments CMS")
                            put(
                                "fields",
                                buildJsonArray {
                                    add(
                                        buildJsonObject {
                                            put("id", "agent_id")
                                            put("label", "Collection ID")
                                            put("format", "alphanumeric")
                                            put("required", true)
                                            put("minLength", 6)
                                            put("maxLength", 14)
                                        },
                                    )
                                },
                            )
                        },
                    )
                    add(
                        buildJsonObject {
                            put("id", "zupee_cms")
                            put("name", "Zupee Cash Drop")
                            put(
                                "fields",
                                buildJsonArray {
                                    add(
                                        buildJsonObject {
                                            put("id", "reference_code")
                                            put("label", "Deposit reference")
                                            put("format", "alphanumeric")
                                            put("required", true)
                                            put("minLength", 6)
                                            put("maxLength", 12)
                                        },
                                    )
                                },
                            )
                        },
                    )
                },
            )
        }
        return FakeHttp.ok(json.toString())
    }

    private fun fetchCmsReference(body: String?): RawHttpResponse {
        val obj = parseObj(body) ?: return FakeHttp.problem(400, "VALIDATION_ERROR", "Invalid request body.")
        val billerId = obj["billerId"]?.jsonPrimitive?.content ?: return FakeHttp.problem(400, "VALIDATION_ERROR", "Biller is required.")
        val fieldsObj = obj["fields"] as? JsonObject ?: JsonObject(emptyMap())
        val primaryRef = fieldsObj.values.firstOrNull()?.jsonPrimitive?.content?.takeIf { it.isNotBlank() }
            ?: return FakeHttp.problem(400, "VALIDATION_ERROR", "Enter the required reference field.")
        if (primaryRef == "00000000") {
            return FakeHttp.problem(404, "CMS_REFERENCE_NOT_FOUND", "No collection record found for this reference.")
        }
        val fetchRef = UUID.randomUUID().toString()
        val (billerName, fixedAmount, minAmount, maxAmount) = when (billerId) {
            "bajaj_finserv" -> Quad("Bajaj Finserv EMI", 450_000L, 450_000L, 450_000L)
            "airtel_cms" -> Quad("Airtel Payments CMS", null, 10_000L, 5_000_000L)
            "zupee_cms" -> Quad("Zupee Cash Drop", null, 50_000L, 10_000_000L)
            else -> return FakeHttp.problem(404, "CMS_BILLER_NOT_FOUND", "Biller not found.")
        }
        val rec = CmsFetchRecord(
            fetchRef = fetchRef,
            billerId = billerId,
            billerName = billerName,
            reference = primaryRef,
            customerName = "Amit Kumar",
            dueDate = "2026-12-20",
            fixedAmount = fixedAmount,
            minAmount = minAmount,
            maxAmount = maxAmount,
        )
        cmsFetches[fetchRef] = rec
        val ruleJson = if (fixedAmount != null) {
            buildJsonObject {
                put("kind", "fixed")
                put("amount", fixedAmount)
            }
        } else {
            buildJsonObject {
                put("kind", "range")
                put("minAmount", minAmount)
                put("maxAmount", maxAmount)
            }
        }
        val response = buildJsonObject {
            put("billerId", rec.billerId)
            put("billerName", rec.billerName)
            put("reference", rec.reference)
            put("fetchRef", rec.fetchRef)
            put("customerName", rec.customerName)
            put("dueDate", rec.dueDate)
            put("amountRule", ruleJson)
            put("expiresAt", Instant.now().plusSeconds(600).toString())
        }
        return FakeHttp.ok(response.toString())
    }

    private fun quoteCmsPayment(body: String?): RawHttpResponse {
        val obj = parseObj(body) ?: return FakeHttp.problem(400, "VALIDATION_ERROR", "Invalid request body.")
        val fetchRef = obj["fetchRef"]?.jsonPrimitive?.content ?: return FakeHttp.problem(400, "QUOTE_INVALID", "Fetch reference is required.")
        val amount = obj["amount"]?.jsonPrimitive?.longOrNull ?: return FakeHttp.problem(400, "VALIDATION_ERROR", "Amount is required.")
        val fetch = cmsFetches[fetchRef] ?: return FakeHttp.problem(400, "QUOTE_INVALID", "This reference has expired. Fetch again.")
        if (fetch.fixedAmount != null && amount != fetch.fixedAmount) {
            return FakeHttp.problem(400, "CMS_AMOUNT_MISMATCH", "Amount must match the due amount.")
        }
        if (amount < fetch.minAmount || amount > fetch.maxAmount) {
            return FakeHttp.problem(400, "VALIDATION_ERROR", "Amount is outside the biller range.")
        }
        val fee = 500L
        val response = buildJsonObject {
            put("fetchRef", fetchRef)
            put("amount", amount)
            put("fee", fee)
            put("total", amount + fee)
            put("expiresAt", Instant.now().plusSeconds(300).toString())
        }
        return FakeHttp.ok(response.toString())
    }

    private fun payCms(body: String?, idempotencyKey: String?): RawHttpResponse {
        if (!idempotencyKey.isNullOrBlank()) {
            idempotentResponses["cms:$idempotencyKey"]?.let { return it }
        }
        val obj = parseObj(body) ?: return FakeHttp.problem(400, "VALIDATION_ERROR", "Invalid request body.")
        val tpin = obj["tpin"]?.jsonPrimitive?.content
        if (tpin != "123456") {
            return FakeHttp.problem(400, "TPIN_INVALID", "Invalid TPIN. Please try again.", attemptsLeft = 2)
        }
        val fetchRef = obj["fetchRef"]?.jsonPrimitive?.content ?: return FakeHttp.problem(400, "QUOTE_INVALID", "Invalid fetch reference.")
        val fetch = cmsFetches[fetchRef] ?: return FakeHttp.problem(400, "QUOTE_INVALID", "This reference has expired. Fetch again.")
        val amount = obj["amount"]?.jsonPrimitive?.longOrNull ?: return FakeHttp.problem(400, "VALIDATION_ERROR", "Amount is required.")
        val expectedTotal = obj["expectedTotal"]?.jsonPrimitive?.longOrNull ?: return FakeHttp.problem(400, "VALIDATION_ERROR", "Expected total is required.")
        val fee = 500L
        if (expectedTotal != amount + fee) {
            return FakeHttp.problem(400, "CMS_AMOUNT_MISMATCH", "Collection quote has changed. Please review again.")
        }
        val now = Instant.now().toString()
        val id = UUID.randomUUID().toString()
        val isFail = amount == 50_100L
        val isPending = amount == 50_200L
        val record = CmsPaymentRecord(
            id = id,
            billerId = fetch.billerId,
            billerName = fetch.billerName,
            reference = fetch.reference,
            amount = amount,
            fee = fee,
            total = expectedTotal,
            status = when {
                isFail -> "failed"
                isPending -> "pending"
                else -> "success"
            },
            reason = if (isFail) "BILLER_DECLINED" else null,
            providerRef = if (!isFail && !isPending) "CMS${100000 + seq.getAndIncrement()}" else null,
            createdAt = now,
            completedAt = if (!isPending) now else null,
            message = when {
                isFail -> "The biller declined this payment."
                isPending -> "Collection is pending confirmation from the biller."
                else -> "Cash collection completed."
            },
            autoSuccessOnPoll = isPending,
        )
        cmsPayments.add(0, record)
        val response = FakeHttp.ok(cmsPaymentJson(record, includeMessage = true).toString())
        if (!idempotencyKey.isNullOrBlank()) {
            idempotentResponses["cms:$idempotencyKey"] = response
        }
        return response
    }

    private fun listCmsPayments(path: String): RawHttpResponse {
        val statusFilter = queryParam(path, "status")
        val filtered = cmsPayments.filter { statusFilter == null || it.status == statusFilter }
        val json = buildJsonObject {
            put("items", JsonArray(filtered.map { cmsPaymentJson(it, includeMessage = false) }))
            put("nextCursor", null as String?)
        }
        return FakeHttp.ok(json.toString())
    }

    private fun getCmsPayment(id: String): RawHttpResponse {
        val rec = cmsPayments.firstOrNull { it.id == id }
            ?: return FakeHttp.problem(404, "NOT_FOUND", "Cash collection payment not found.")
        if (rec.status == "pending" && rec.autoSuccessOnPoll) {
            val count = (cmsPollCounts[id] ?: 0) + 1
            cmsPollCounts[id] = count
            if (count >= 2) {
                rec.status = "success"
                rec.providerRef = "CMS${100000 + seq.getAndIncrement()}"
                rec.completedAt = Instant.now().toString()
                rec.message = "Cash collection completed."
            }
        }
        return FakeHttp.ok(cmsPaymentJson(rec, includeMessage = true).toString())
    }

    private fun cmsPaymentJson(rec: CmsPaymentRecord, includeMessage: Boolean): JsonObject = buildJsonObject {
        put("billerId", rec.billerId)
        put("billerName", rec.billerName)
        put("reference", rec.reference)
        put("id", rec.id)
        put("amount", rec.amount)
        put("fee", rec.fee)
        put("total", rec.total)
        put("status", rec.status)
        put("reason", rec.reason)
        put("providerRef", rec.providerRef)
        put("createdAt", rec.createdAt)
        put("completedAt", rec.completedAt)
        if (includeMessage) put("message", rec.message)
    }

    private fun getPgConfig(): RawHttpResponse {
        val json = buildJsonObject {
            put("minAmount", 100_000L)
            put("maxAmount", 20_000_000L)
            put("sessionValiditySeconds", 180L)
            put(
                "categories",
                buildJsonArray {
                    add(categoryJson("TRAVEL", 100_000L, 1_500_000L, listOf(100_000L, 250_000L, 500_000L, 1_000_000L, 1_500_000L)))
                    add(categoryJson("UTILITY", 100_000L, 20_000_000L, listOf(100_000L, 500_000L, 1_000_000L, 2_500_000L, 5_000_000L)))
                    add(categoryJson("FASTAG", 100_000L, 1_500_000L, listOf(100_000L, 200_000L, 500_000L, 1_000_000L, 1_500_000L)))
                    add(categoryJson("EDUCATION", 1_000_000L, 10_000_000L, listOf(1_000_000L, 2_500_000L, 5_000_000L, 7_500_000L, 10_000_000L)))
                },
            )
            put(
                "settlement",
                buildJsonObject {
                    put("minAmount", 10_000L)
                    put("maxAmount", 20_000_000L)
                    put("serviceFeeBasisPoints", 50L)
                    put("gstBasisPoints", 1800L)
                },
            )
            put(
                "feeSlabs",
                buildJsonArray {
                    add(
                        buildJsonObject {
                            put("method", "card")
                            put("cardType", "debit")
                            put("minAmount", 100_000L)
                            put("maxAmount", 20_000_000L)
                            put("basisPoints", 125)
                            put("scheme", "Visa")
                        },
                    )
                    add(
                        buildJsonObject {
                            put("method", "card")
                            put("cardType", "credit")
                            put("minAmount", 100_000L)
                            put("maxAmount", 20_000_000L)
                            put("basisPoints", 195)
                            put("scheme", "Mastercard")
                        },
                    )
                    add(
                        buildJsonObject {
                            put("method", "card")
                            put("cardType", "debit")
                            put("minAmount", 100_000L)
                            put("maxAmount", 20_000_000L)
                            put("basisPoints", 110)
                            put("scheme", "RuPay")
                        },
                    )
                    add(
                        buildJsonObject {
                            put("method", "net_banking")
                            put("cardType", null as String?)
                            put("minAmount", 100_000L)
                            put("maxAmount", 20_000_000L)
                            put("basisPoints", 100)
                        },
                    )
                },
            )
        }
        return FakeHttp.ok(json.toString())
    }

    private fun categoryJson(id: String, minAmount: Long, maxAmount: Long, suggestions: List<Long>): JsonObject =
        buildJsonObject {
            put("id", id)
            put("minAmount", minAmount)
            put("maxAmount", maxAmount)
            put("suggestedAmounts", buildJsonArray { suggestions.forEach { add(JsonPrimitive(it)) } })
        }

    private fun getPgWallet(): RawHttpResponse {
        val json = buildJsonObject {
            put("balance", pgWalletBalancePaise)
            put("currency", "INR")
        }
        return FakeHttp.ok(json.toString())
    }

    private fun getPgStats(path: String): RawHttpResponse {
        val period = if (queryParam(path, "period") == "monthly") "monthly" else "daily"
        val today = java.time.LocalDate.now(java.time.ZoneId.of("Asia/Kolkata"))
        val from = if (period == "monthly") today.withDayOfMonth(1).toString() else today.toString()
        val to = today.toString()
        val successPayments = pgPayments.filter { it.status == "success" }
        val grouped = successPayments.groupBy { it.category ?: "TRAVEL" }
        val totals = listOf("TRAVEL", "UTILITY", "FASTAG", "EDUCATION").mapNotNull { cat ->
            val items = grouped[cat].orEmpty()
            if (items.isEmpty()) null
            else buildJsonObject {
                put("category", cat)
                put("count", items.size.toLong())
                put("amount", items.sumOf { it.amount })
                put("fee", items.sumOf { it.fee })
                put("settlementAmount", items.sumOf { it.settlementAmount })
            }
        }
        val json = buildJsonObject {
            put("period", period)
            put("from", from)
            put("to", to)
            put("totals", JsonArray(totals))
        }
        return FakeHttp.ok(json.toString())
    }

    private fun lookupPgIfsc(body: String?): RawHttpResponse {
        val obj = parseObj(body) ?: return FakeHttp.problem(400, "VALIDATION_ERROR", "Invalid request body.")
        val ifsc = obj["ifsc"]?.jsonPrimitive?.content?.trim()?.uppercase().orEmpty()
        if (!Regex("^[A-Z]{4}[A-Z0-9]{7}$").matches(ifsc)) {
            return FakeHttp.problem(422, "VALIDATION_ERROR", "Enter a valid 11-character IFSC.", fieldErrors = mapOf("ifsc" to "Enter a valid 11-character IFSC."))
        }
        val bankName = when {
            ifsc.startsWith("HDFC") -> "HDFC Bank"
            ifsc.startsWith("ICIC") -> "ICICI Bank"
            ifsc.startsWith("SBIN") -> "State Bank of India"
            ifsc.startsWith("FICT") -> "Fictional Bank"
            ifsc.startsWith("SAMP") -> "Sample Bank"
            ifsc.startsWith("DEMO") -> "Demo Bank"
            else -> return FakeHttp.problem(404, "PG_IFSC_NOT_FOUND", "IFSC code not found.", fieldErrors = mapOf("ifsc" to "IFSC code not found."))
        }
        return FakeHttp.ok(buildJsonObject { put("ifsc", ifsc); put("bankName", bankName) }.toString())
    }

    private fun verifyPgBankAccount(ownerKey: String, body: String?): RawHttpResponse {
        val obj = parseObj(body) ?: return FakeHttp.problem(400, "VALIDATION_ERROR", "Invalid request body.")
        val accountNumber = obj["accountNumber"]?.jsonPrimitive?.content?.trim().orEmpty()
        val ifsc = obj["ifsc"]?.jsonPrimitive?.content?.trim()?.uppercase().orEmpty()
        val accountType = obj["accountType"]?.jsonPrimitive?.content ?: "savings"
        if (!Regex("^[A-Za-z0-9]{6,40}$").matches(accountNumber)) {
            return FakeHttp.problem(422, "VALIDATION_ERROR", "Enter a valid account number.", fieldErrors = mapOf("accountNumber" to "Enter 6–40 alphanumeric characters."))
        }
        if (!Regex("^[A-Z]{4}[A-Z0-9]{7}$").matches(ifsc)) {
            return FakeHttp.problem(422, "VALIDATION_ERROR", "Enter a valid 11-character IFSC.", fieldErrors = mapOf("ifsc" to "Enter a valid 11-character IFSC."))
        }
        if (accountNumber.endsWith("00")) {
            return FakeHttp.problem(422, "PG_PENNY_DROP_FAILED", "Bank account verification failed.")
        }
        val bankName = when {
            ifsc.startsWith("HDFC") -> "HDFC Bank"
            ifsc.startsWith("ICIC") -> "ICICI Bank"
            ifsc.startsWith("SBIN") -> "State Bank of India"
            ifsc.startsWith("FICT") -> "Fictional Bank"
            else -> "Demo Bank"
        }
        val holderName = if (ownerKey == "agent") "Priya Sharma" else (pgCustomers.firstOrNull { it.id == ownerKey }?.name ?: "Asha Verma")
        val verificationId = UUID.randomUUID().toString()
        val expiresAt = Instant.now().plusSeconds(300).toString()
        val rec = PgVerificationRecord(
            verificationId = verificationId,
            accountNumber = accountNumber,
            holderName = holderName,
            bankName = bankName,
            ifsc = ifsc,
            accountType = accountType,
            expiresAt = expiresAt,
            ownerKey = ownerKey,
        )
        pgVerifications[verificationId] = rec
        val json = buildJsonObject {
            put("accountNumber", rec.accountNumber)
            put("ifsc", rec.ifsc)
            put("accountType", rec.accountType)
            put("verificationId", rec.verificationId)
            put("holderName", rec.holderName)
            put("bankName", rec.bankName)
            put("expiresAt", rec.expiresAt)
            put("message", "Account verified via penny drop.")
        }
        return FakeHttp.ok(json.toString())
    }

    private fun listPgAccounts(ownerKey: String): RawHttpResponse {
        val items = pgAccounts.filter { it.ownerKey == ownerKey }.map(::pgAccountJson)
        val json = buildJsonObject {
            put("items", JsonArray(items))
        }
        return FakeHttp.ok(json.toString())
    }

    private fun addPgAccount(ownerKey: String, body: String?, idempotencyKey: String?): RawHttpResponse {
        if (!idempotencyKey.isNullOrBlank()) {
            idempotentResponses["pg-add-acct:$ownerKey:$idempotencyKey"]?.let { return it }
        }
        val obj = parseObj(body) ?: return FakeHttp.problem(400, "VALIDATION_ERROR", "Invalid request body.")
        val tpin = obj["tpin"]?.jsonPrimitive?.content
        if (tpin != "123456") {
            return FakeHttp.problem(400, "TPIN_INVALID", "Invalid TPIN. Please try again.", attemptsLeft = 2)
        }
        val verificationId = obj["verificationId"]?.jsonPrimitive?.content.orEmpty()
        val ver = pgVerifications[verificationId]
            ?: return FakeHttp.problem(409, "PG_VERIFICATION_EXPIRED", "Account verification expired. Verify again.")
        if (ver.ownerKey != ownerKey) {
            return FakeHttp.problem(404, "NOT_FOUND", "Verification reference not found.")
        }
        val existing = pgAccounts.firstOrNull {
            it.ownerKey == ownerKey && it.accountNumber == ver.accountNumber && it.ifsc == ver.ifsc
        }
        val rec = existing ?: PgAccountRecord(
            id = UUID.randomUUID().toString(),
            accountNumber = ver.accountNumber,
            holderName = ver.holderName,
            bankName = ver.bankName,
            last4 = ver.accountNumber.takeLast(4),
            ifsc = ver.ifsc,
            accountType = ver.accountType,
            status = "active",
            otpExpiresAt = null,
            ownerKey = ownerKey,
        ).also { pgAccounts.add(0, it) }
        val json = buildJsonObject {
            pgAccountFields(this, rec)
            put("message", "Bank account confirmed.")
        }
        val response = FakeHttp.ok(json.toString())
        if (!idempotencyKey.isNullOrBlank()) {
            idempotentResponses["pg-add-acct:$ownerKey:$idempotencyKey"] = response
        }
        return response
    }

    private fun verifyPgAccount(id: String, body: String?): RawHttpResponse {
        val rec = pgAccounts.firstOrNull { it.id == id }
            ?: return FakeHttp.problem(404, "NOT_FOUND", "Beneficiary account not found.")
        val obj = parseObj(body) ?: return FakeHttp.problem(400, "VALIDATION_ERROR", "Invalid request body.")
        val otp = obj["otp"]?.jsonPrimitive?.content
        if (otp != "123456") {
            return FakeHttp.problem(400, "OTP_INVALID", "Invalid OTP. Enter 123456 in fake mode.")
        }
        rec.status = "active"
        rec.otpExpiresAt = null
        return FakeHttp.ok(pgAccountJson(rec).toString())
    }

    private fun setPgAccountStatus(id: String, body: String?, idempotencyKey: String?): RawHttpResponse {
        if (!idempotencyKey.isNullOrBlank()) {
            idempotentResponses["pg-acct:$idempotencyKey"]?.let { return it }
        }
        val rec = pgAccounts.firstOrNull { it.id == id }
            ?: return FakeHttp.problem(404, "NOT_FOUND", "Beneficiary account not found.")
        val obj = parseObj(body) ?: return FakeHttp.problem(400, "VALIDATION_ERROR", "Invalid request body.")
        val tpin = obj["tpin"]?.jsonPrimitive?.content
        if (tpin != "123456") {
            return FakeHttp.problem(400, "TPIN_INVALID", "Invalid TPIN. Please try again.", attemptsLeft = 2)
        }
        val nextStatus = obj["status"]?.jsonPrimitive?.content
        if (nextStatus != "active" && nextStatus != "inactive") {
            return FakeHttp.problem(400, "VALIDATION_ERROR", "Invalid status.")
        }
        rec.status = nextStatus
        val response = FakeHttp.ok(pgAccountJson(rec).toString())
        if (!idempotencyKey.isNullOrBlank()) {
            idempotentResponses["pg-acct:$idempotencyKey"] = response
        }
        return response
    }

    private fun pgAccountFields(builder: kotlinx.serialization.json.JsonObjectBuilder, rec: PgAccountRecord) {
        builder.put("accountNumber", rec.accountNumber)
        builder.put("holderName", rec.holderName)
        builder.put("bankName", rec.bankName)
        builder.put("ifsc", rec.ifsc)
        builder.put("accountType", rec.accountType)
        builder.put("id", rec.id)
        builder.put("last4", rec.last4)
        builder.put("status", rec.status)
        builder.put("otpExpiresAt", rec.otpExpiresAt)
    }

    private fun pgAccountJson(rec: PgAccountRecord): JsonObject = buildJsonObject {
        pgAccountFields(this, rec)
    }

    private fun lookupPgCustomer(body: String?): RawHttpResponse {
        val obj = parseObj(body) ?: return FakeHttp.problem(400, "VALIDATION_ERROR", "Invalid request body.")
        val mobile = obj["mobile"]?.jsonPrimitive?.content?.trim().orEmpty()
        if (!Regex("^[6-9]\\d{9}$").matches(mobile)) {
            return FakeHttp.problem(422, "VALIDATION_ERROR", "Enter a valid 10-digit mobile number.", fieldErrors = mapOf("mobile" to "Enter a valid 10-digit mobile number."))
        }
        val customer = pgCustomers.firstOrNull { it.mobile == mobile } ?: PgCustomerRecord(
            id = UUID.randomUUID().toString(),
            mobile = mobile,
            status = "otp_required",
            name = null,
            email = null,
            digiLockerVerified = false,
            kycStarted = false,
        ).also { pgCustomers.add(it) }
        return FakeHttp.ok(pgCustomerJson(customer).toString())
    }

    private fun sendPgCustomerOtp(customerId: String, body: String?): RawHttpResponse {
        pgCustomers.firstOrNull { it.id == customerId }
            ?: return FakeHttp.problem(404, "PG_CUSTOMER_NOT_FOUND", "Customer not found.")
        val obj = parseObj(body) ?: return FakeHttp.problem(400, "VALIDATION_ERROR", "Invalid request body.")
        val purpose = obj["purpose"]?.jsonPrimitive?.content ?: "onboarding"
        val otpRef = UUID.randomUUID().toString()
        pgCustomerOtps[otpRef] = PgCustomerOtpRecord(otpRef = otpRef, customerId = customerId, purpose = purpose)
        val now = Instant.now()
        val json = buildJsonObject {
            put("otpRef", otpRef)
            put("expiresAt", now.plusSeconds(300).toString())
            put("resendAvailableAt", now.plusSeconds(30).toString())
            put("message", "OTP sent to customer mobile.")
        }
        return FakeHttp.ok(json.toString())
    }

    private fun verifyPgCustomerOtp(customerId: String, body: String?): RawHttpResponse {
        val customer = pgCustomers.firstOrNull { it.id == customerId }
            ?: return FakeHttp.problem(404, "PG_CUSTOMER_NOT_FOUND", "Customer not found.")
        val obj = parseObj(body) ?: return FakeHttp.problem(400, "VALIDATION_ERROR", "Invalid request body.")
        val otpRef = obj["otpRef"]?.jsonPrimitive?.content.orEmpty()
        val otp = obj["otp"]?.jsonPrimitive?.content.orEmpty()
        val challenge = pgCustomerOtps[otpRef]
            ?: return FakeHttp.problem(409, "PG_OTP_EXPIRED", "OTP challenge expired.")
        if (challenge.customerId != customerId) {
            return FakeHttp.problem(404, "NOT_FOUND", "OTP challenge not found.")
        }
        if (otp != "123456") {
            return FakeHttp.problem(422, "OTP_INVALID", "Invalid OTP. Enter 123456 in fake mode.", fieldErrors = mapOf("otp" to "Invalid OTP. Enter 123456."))
        }
        challenge.verified = true
        if (challenge.purpose == "onboarding" && customer.status == "otp_required") {
            customer.status = "kyc_required"
        }
        val json = buildJsonObject {
            put("customer", pgCustomerJson(customer))
            put("otpRef", otpRef)
            put("message", "Customer OTP verified.")
        }
        return FakeHttp.ok(json.toString())
    }

    private fun startPgCustomerKyc(customerId: String): RawHttpResponse {
        val customer = pgCustomers.firstOrNull { it.id == customerId }
            ?: return FakeHttp.problem(404, "PG_CUSTOMER_NOT_FOUND", "Customer not found.")
        customer.kycStarted = true
        val returnUrl = "https://portal.rdagent.invalid/pg/return?customerId=$customerId"
        val html = """
            <!doctype html>
            <html><body style="font-family:sans-serif;padding:24px;">
            <h2>Simulated DigiLocker KYC</h2>
            <p>Customer mobile: ${customer.mobile}</p>
            <button onclick="window.location.href='$returnUrl'">Approve KYC</button>
            </body></html>
        """.trimIndent()
        val redirectUrl = "data:text/html;charset=utf-8," + URLEncoder.encode(html, "UTF-8").replace("+", "%20")
        val json = buildJsonObject {
            put("redirectUrl", redirectUrl)
            put("expiresAt", Instant.now().plusSeconds(600).toString())
        }
        return FakeHttp.ok(json.toString())
    }

    private fun getPgCustomerKyc(customerId: String): RawHttpResponse {
        val customer = pgCustomers.firstOrNull { it.id == customerId }
            ?: return FakeHttp.problem(404, "PG_CUSTOMER_NOT_FOUND", "Customer not found.")
        if (customer.kycStarted && !customer.digiLockerVerified) {
            customer.digiLockerVerified = true
            customer.status = "verified"
            if (customer.name == null) customer.name = "Verified Customer"
        }
        return FakeHttp.ok(pgCustomerJson(customer).toString())
    }

    private fun updatePgCustomerProfile(customerId: String, body: String?): RawHttpResponse {
        val customer = pgCustomers.firstOrNull { it.id == customerId }
            ?: return FakeHttp.problem(404, "PG_CUSTOMER_NOT_FOUND", "Customer not found.")
        val obj = parseObj(body) ?: return FakeHttp.problem(400, "VALIDATION_ERROR", "Invalid request body.")
        val email = obj["email"]?.jsonPrimitive?.content?.trim().orEmpty()
        if (!Regex("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$").matches(email)) {
            return FakeHttp.problem(422, "VALIDATION_ERROR", "Enter a valid email address.", fieldErrors = mapOf("email" to "Enter a valid email address."))
        }
        customer.email = email
        val json = buildJsonObject {
            put("id", customer.id)
            put("mobile", customer.mobile)
            put("status", customer.status)
            put("name", customer.name)
            put("email", customer.email)
            put("digiLockerVerified", customer.digiLockerVerified)
            put("message", "Customer email updated.")
        }
        return FakeHttp.ok(json.toString())
    }

    private fun pgCustomerJson(c: PgCustomerRecord): JsonObject = buildJsonObject {
        put("id", c.id)
        put("mobile", c.mobile)
        put("status", c.status)
        put("name", c.name)
        put("email", c.email)
        put("digiLockerVerified", c.digiLockerVerified)
    }

    private fun lookupPgBin(body: String?): RawHttpResponse {
        val obj = parseObj(body) ?: return FakeHttp.problem(400, "VALIDATION_ERROR", "Invalid request body.")
        val bin = obj["bin"]?.jsonPrimitive?.content.orEmpty()
        if (!Regex("^\\d{6,8}$").matches(bin)) {
            return FakeHttp.problem(422, "VALIDATION_ERROR", "Enter the first 6 digits of the card.", fieldErrors = mapOf("bin" to "Enter the first 6 digits of the card."))
        }
        val (type, network) = when {
            bin.startsWith("4") -> "debit" to "Visa"
            bin.startsWith("5") -> "credit" to "Mastercard"
            else -> "debit" to "RuPay"
        }
        val json = buildJsonObject {
            put("type", type)
            put("network", network)
        }
        return FakeHttp.ok(json.toString())
    }

    private fun quotePg(body: String?): RawHttpResponse {
        val obj = parseObj(body) ?: return FakeHttp.problem(400, "VALIDATION_ERROR", "Invalid request body.")
        val method = obj["method"]?.jsonPrimitive?.content ?: "card"
        val category = obj["category"]?.takeIf { it !is kotlinx.serialization.json.JsonNull }?.jsonPrimitive?.content
        val last4 = obj["last4"]?.takeIf { it !is kotlinx.serialization.json.JsonNull }?.jsonPrimitive?.content
        val amount = obj["amount"]?.jsonPrimitive?.longOrNull
            ?: return FakeHttp.problem(422, "VALIDATION_ERROR", "Amount is required.", fieldErrors = mapOf("amount" to "Enter a valid amount."))
        val (minAmt, maxAmt) = when (category) {
            "TRAVEL", "FASTAG" -> 100_000L to 1_500_000L
            "EDUCATION" -> 1_000_000L to 10_000_000L
            else -> 100_000L to 20_000_000L
        }
        if (amount < minAmt || amount > maxAmt) {
            return FakeHttp.problem(422, "VALIDATION_ERROR", "Amount is outside category limits.", fieldErrors = mapOf("amount" to "Amount is outside category limits."))
        }
        val bin = obj["bin"]?.jsonPrimitive?.content
        val card = if (method == "card") {
            val type = if (bin?.startsWith("5") == true) "credit" else "debit"
            val network = when {
                bin?.startsWith("4") == true -> "Visa"
                bin?.startsWith("5") == true -> "Mastercard"
                else -> "RuPay"
            }
            type to network
        } else null
        val bps = when {
            method == "net_banking" -> 100L
            card?.first == "credit" -> 195L
            card?.second == "RuPay" -> 110L
            else -> 125L
        }
        val fee = (amount * bps) / 10_000L
        val json = buildJsonObject {
            put("method", method)
            put("amount", amount)
            put("fee", fee)
            put("settlementAmount", amount - fee)
            if (card != null) {
                put(
                    "card",
                    buildJsonObject {
                        put("type", card.first)
                        put("network", card.second)
                    },
                )
            } else {
                put("card", null as String?)
            }
            put("category", category)
            put("last4", last4)
        }
        return FakeHttp.ok(json.toString())
    }

    private fun createPgSession(body: String?, idempotencyKey: String?): RawHttpResponse {
        if (!idempotencyKey.isNullOrBlank()) {
            idempotentResponses["pg-sess:$idempotencyKey"]?.let { return it }
        }
        val obj = parseObj(body) ?: return FakeHttp.problem(400, "VALIDATION_ERROR", "Invalid request body.")
        val tpin = obj["tpin"]?.jsonPrimitive?.content
        if (tpin != "123456") {
            return FakeHttp.problem(400, "TPIN_INVALID", "Invalid TPIN. Please try again.", attemptsLeft = 2)
        }
        val mode = obj["mode"]?.jsonPrimitive?.content ?: "settle_later"
        val method = obj["method"]?.jsonPrimitive?.content ?: "card"
        val category = obj["category"]?.takeIf { it !is kotlinx.serialization.json.JsonNull }?.jsonPrimitive?.content ?: "TRAVEL"
        val last4 = obj["last4"]?.takeIf { it !is kotlinx.serialization.json.JsonNull }?.jsonPrimitive?.content
        val customerMobile = obj["customerMobile"]?.takeIf { it !is kotlinx.serialization.json.JsonNull }?.jsonPrimitive?.content
        val amount = obj["amount"]?.jsonPrimitive?.longOrNull ?: return FakeHttp.problem(400, "VALIDATION_ERROR", "Amount is required.")
        val accountId = obj["accountId"]?.takeIf { it !is kotlinx.serialization.json.JsonNull }?.jsonPrimitive?.content
        val account = accountId?.let { id -> pgAccounts.firstOrNull { it.id == id && it.status == "active" } }
        val bin = obj["bin"]?.jsonPrimitive?.content
        val cardType = if (method == "card") (if (bin?.startsWith("5") == true) "credit" else "debit") else null
        val cardNetwork = if (method == "card") {
            when {
                bin?.startsWith("4") == true -> "Visa"
                bin?.startsWith("5") == true -> "Mastercard"
                else -> "RuPay"
            }
        } else null
        val bps = when {
            method == "net_banking" -> 100L
            cardType == "credit" -> 195L
            cardNetwork == "RuPay" -> 110L
            else -> 125L
        }
        val fee = (amount * bps) / 10_000L
        val id = UUID.randomUUID().toString()
        val now = Instant.now()
        val wholeRupees = amount / 100L
        val targetStatus = when {
            wholeRupees % 100L == 1L -> "failed"
            wholeRupees % 100L == 2L -> "pending"
            wholeRupees % 100L == 3L -> "expired"
            else -> "success"
        }
        val rec = PgPaymentRecord(
            id = id,
            method = method,
            amount = amount,
            fee = fee,
            settlementAmount = amount - fee,
            cardType = cardType,
            cardNetwork = cardNetwork,
            category = category,
            last4 = last4,
            status = "pending",
            reason = null,
            mode = mode,
            customerMobile = customerMobile,
            accountId = account?.id,
            accountNumber = account?.accountNumber,
            holderName = account?.holderName,
            bankName = account?.bankName,
            ifsc = account?.ifsc,
            accountType = account?.accountType,
            accountLast4 = account?.last4,
            providerRef = null,
            createdAt = now.toString(),
            expiresAt = now.plusSeconds(180).toString(),
            completedAt = null,
            message = "Complete the payment on the hosted page.",
            targetStatusOnReturn = targetStatus,
            autoSuccessOnPoll = wholeRupees % 100L == 2L,
        )
        pgPayments.add(0, rec)
        val returnUrl = "https://portal.rdagent.invalid/pg/return?id=$id"
        val html = """
            <!doctype html>
            <html><body style="font-family:sans-serif;padding:24px;">
            <h2>Simulated Payment Gateway</h2>
            <p>Amount: ₹${amount / 100}.${(amount % 100).toString().padStart(2, '0')}</p>
            <button onclick="window.location.href='$returnUrl'">Complete Payment</button>
            </body></html>
        """.trimIndent()
        val redirectUrl = "data:text/html;charset=utf-8," + URLEncoder.encode(html, "UTF-8").replace("+", "%20")
        val json = pgPaymentJson(rec, includeMessage = true, redirectUrl = redirectUrl)
        val response = FakeHttp.ok(json.toString())
        if (!idempotencyKey.isNullOrBlank()) {
            idempotentResponses["pg-sess:$idempotencyKey"] = response
        }
        return response
    }

    private fun listPgPayments(path: String): RawHttpResponse {
        val statusFilter = queryParam(path, "status")
        val filtered = pgPayments.filter { statusFilter == null || it.status == statusFilter }
        val json = buildJsonObject {
            put("items", JsonArray(filtered.map { pgPaymentJson(it, includeMessage = false) }))
            put("nextCursor", null as String?)
        }
        return FakeHttp.ok(json.toString())
    }

    private fun getPgPayment(id: String): RawHttpResponse {
        val rec = pgPayments.firstOrNull { it.id == id }
            ?: return FakeHttp.problem(404, "NOT_FOUND", "Payment not found.")
        val count = (pgPollCounts[id] ?: 0) + 1
        pgPollCounts[id] = count
        if (rec.status == "pending") {
            when (rec.targetStatusOnReturn) {
                "success" -> {
                    rec.status = "success"
                    rec.providerRef = "PG${100000 + seq.getAndIncrement()}"
                    rec.completedAt = Instant.now().toString()
                    rec.message = "Card payment completed."
                    if (rec.mode == "settle_later") {
                        pgWalletBalancePaise += rec.settlementAmount
                    }
                }
                "failed" -> {
                    rec.status = "failed"
                    rec.reason = "PAYMENT_DECLINED"
                    rec.completedAt = Instant.now().toString()
                    rec.message = "The card payment was declined."
                }
                "expired" -> {
                    rec.status = "expired"
                    rec.reason = "SESSION_EXPIRED"
                    rec.completedAt = Instant.now().toString()
                    rec.message = "The hosted payment session expired."
                }
                "pending" -> {
                    if (rec.autoSuccessOnPoll && count >= 2) {
                        rec.status = "success"
                        rec.providerRef = "PG${100000 + seq.getAndIncrement()}"
                        rec.completedAt = Instant.now().toString()
                        rec.message = "Card payment completed."
                        if (rec.mode == "settle_later") {
                            pgWalletBalancePaise += rec.settlementAmount
                        }
                    } else {
                        rec.message = "The result is not yet confirmed. Check again shortly."
                    }
                }
            }
        }
        return FakeHttp.ok(pgPaymentJson(rec, includeMessage = true).toString())
    }

    private fun quotePgSettlement(body: String?): RawHttpResponse {
        val obj = parseObj(body) ?: return FakeHttp.problem(400, "VALIDATION_ERROR", "Invalid request body.")
        val accountId = obj["accountId"]?.jsonPrimitive?.content.orEmpty()
        val amount = obj["amount"]?.jsonPrimitive?.longOrNull
            ?: return FakeHttp.problem(422, "VALIDATION_ERROR", "Amount is required.", fieldErrors = mapOf("amount" to "Enter a valid amount."))
        pgAccounts.firstOrNull { it.id == accountId && it.ownerKey == "agent" && it.status == "active" }
            ?: return FakeHttp.problem(404, "NOT_FOUND", "Active payout account not found.")
        val serviceFee = (amount * 50L) / 10_000L
        val gst = (serviceFee * 1800L) / 10_000L
        val totalCharges = serviceFee + gst
        val debitAmount = amount + totalCharges
        val json = buildJsonObject {
            put("accountId", accountId)
            put("amount", amount)
            put("serviceFee", serviceFee)
            put("gst", gst)
            put("totalCharges", totalCharges)
            put("debitAmount", debitAmount)
            put("availableBalance", pgWalletBalancePaise)
        }
        return FakeHttp.ok(json.toString())
    }

    private fun createPgSettlement(body: String?, idempotencyKey: String?): RawHttpResponse {
        if (!idempotencyKey.isNullOrBlank()) {
            idempotentResponses["pg-settle:$idempotencyKey"]?.let { return it }
        }
        val obj = parseObj(body) ?: return FakeHttp.problem(400, "VALIDATION_ERROR", "Invalid request body.")
        val tpin = obj["tpin"]?.jsonPrimitive?.content
        if (tpin != "123456") {
            return FakeHttp.problem(400, "TPIN_INVALID", "Invalid TPIN. Please try again.", attemptsLeft = 2)
        }
        val accountId = obj["accountId"]?.jsonPrimitive?.content.orEmpty()
        val amount = obj["amount"]?.jsonPrimitive?.longOrNull
            ?: return FakeHttp.problem(422, "VALIDATION_ERROR", "Amount is required.")
        val account = pgAccounts.firstOrNull { it.id == accountId && it.ownerKey == "agent" && it.status == "active" }
            ?: return FakeHttp.problem(404, "NOT_FOUND", "Active payout account not found.")
        val serviceFee = (amount * 50L) / 10_000L
        val gst = (serviceFee * 1800L) / 10_000L
        val totalCharges = serviceFee + gst
        val debitAmount = amount + totalCharges
        if (debitAmount > pgWalletBalancePaise) {
            return FakeHttp.problem(422, "INSUFFICIENT_BALANCE", "Insufficient PG wallet balance.")
        }
        pgWalletBalancePaise -= debitAmount
        val rec = PgSettlementRecord(
            id = UUID.randomUUID().toString(),
            accountId = account.id,
            amount = amount,
            serviceFee = serviceFee,
            gst = gst,
            totalCharges = totalCharges,
            debitAmount = debitAmount,
            accountNumber = account.accountNumber,
            holderName = account.holderName,
            bankName = account.bankName,
            ifsc = account.ifsc,
            accountType = account.accountType,
            createdAt = Instant.now().toString(),
        )
        pgSettlements.add(0, rec)
        val json = buildJsonObject {
            put("accountId", rec.accountId)
            put("amount", rec.amount)
            put("serviceFee", rec.serviceFee)
            put("gst", rec.gst)
            put("totalCharges", rec.totalCharges)
            put("debitAmount", rec.debitAmount)
            put("availableBalance", pgWalletBalancePaise)
            put("accountNumber", rec.accountNumber)
            put("holderName", rec.holderName)
            put("bankName", rec.bankName)
            put("ifsc", rec.ifsc)
            put("accountType", rec.accountType)
            put("id", rec.id)
            put("status", "success")
            put("createdAt", rec.createdAt)
            put("message", "PG wallet settlement completed.")
        }
        val response = FakeHttp.ok(json.toString())
        if (!idempotencyKey.isNullOrBlank()) {
            idempotentResponses["pg-settle:$idempotencyKey"] = response
        }
        return response
    }

    private fun listPgReports(): RawHttpResponse {
        fun dateFilters(withSearch: Boolean = false): JsonArray = buildJsonArray {
            add(buildJsonObject { put("name", "from"); put("label", "From Date"); put("type", "date"); put("required", true) })
            add(buildJsonObject { put("name", "to"); put("label", "To Date"); put("type", "date"); put("required", true) })
            if (withSearch) {
                add(
                    buildJsonObject {
                        put("name", "searchField")
                        put("label", "Search By")
                        put("type", "select")
                        put("required", false)
                        put(
                            "options",
                            buildJsonArray {
                                add(buildJsonObject { put("value", "mobile"); put("label", "Mobile") })
                                add(buildJsonObject { put("value", "paymentId"); put("label", "Payment ID") })
                            },
                        )
                    },
                )
                add(buildJsonObject { put("name", "search"); put("label", "Search Value"); put("type", "text"); put("required", false) })
            }
        }
        val items = listOf(
            "settle-now" to ("Settle Now Report" to true),
            "ledger" to ("Ledger Report" to false),
            "settle-history" to ("Settle History" to false),
            "payment-history" to ("Payment History" to true),
        ).map { (id, meta) ->
            buildJsonObject {
                put("id", id)
                put("label", meta.first)
                put("filters", dateFilters(meta.second))
            }
        }
        return FakeHttp.ok(buildJsonObject { put("items", JsonArray(items)) }.toString())
    }

    private fun buildPgReportRows(reportId: String): Pair<List<List<String>>, List<JsonObject>> {
        return when (reportId) {
            "settle-history" -> {
                val headers = listOf("Settlement ID", "Account", "IFSC", "Amount", "Charges", "Debit", "Date")
                val data = pgSettlements.map { s ->
                    listOf(s.id, s.accountNumber, s.ifsc, formatPaise(s.amount), formatPaise(s.totalCharges), formatPaise(s.debitAmount), s.createdAt)
                }
                listOf(headers) + data to emptyList()
            }
            "settle-now", "payment-history" -> {
                val modeFilter = if (reportId == "settle-now") "settle_now" else "settle_later"
                val matching = pgPayments.filter { it.status == "success" && (it.mode == null || it.mode == modeFilter) }
                val headers = listOf("Payment ID", "Method", "Category", "Amount", "Fee", "Net", "Account", "Ref", "Date")
                val data = matching.map { p ->
                    listOf(
                        p.id,
                        p.method,
                        p.category ?: "-",
                        formatPaise(p.amount),
                        formatPaise(p.fee),
                        formatPaise(p.settlementAmount),
                        p.accountNumber ?: p.accountLast4 ?: "PG Wallet",
                        p.providerRef ?: p.id,
                        p.createdAt,
                    )
                }
                val actions = matching.mapIndexed { idx, p ->
                    buildJsonObject {
                        put("rowIndex", idx + 1)
                        put(
                            "actions",
                            buildJsonArray {
                                add(
                                    buildJsonObject {
                                        put("name", "details")
                                        put("label", "Details")
                                        put("reference", p.id)
                                    },
                                )
                            },
                        )
                    }
                }
                listOf(headers) + data to actions
            }
            else -> {
                val headers = listOf("Reference", "Type", "Amount", "Date")
                val data = pgPayments.filter { it.status == "success" }.map { p ->
                    listOf(p.providerRef ?: p.id, p.mode ?: "pg", formatPaise(p.settlementAmount), p.createdAt)
                }
                listOf(headers) + data to emptyList()
            }
        }
    }

    private fun getPgReport(reportId: String, @Suppress("UNUSED_PARAMETER") path: String): RawHttpResponse {
        val (rows, actions) = buildPgReportRows(reportId)
        val json = buildJsonObject {
            put("rows", buildJsonArray { rows.forEach { row -> add(buildJsonArray { row.forEach { add(JsonPrimitive(it)) } }) } })
            put("nextCursor", null as String?)
            put("actions", JsonArray(actions))
        }
        return FakeHttp.ok(json.toString())
    }

    private fun exportPgReport(reportId: String, @Suppress("UNUSED_PARAMETER") path: String): RawHttpResponse {
        val (rows, _) = buildPgReportRows(reportId)
        val csv = rows.joinToString("\n") { row ->
            row.joinToString(",") { cell -> "\"${cell.replace("\"", "\"\"")}\"" }
        }
        return RawHttpResponse(200, csv.toByteArray(Charsets.UTF_8), "text/csv", "req-csv", 5)
    }

    private fun formatPaise(paise: Long): String = "₹${paise / 100}.${(paise % 100).toString().padStart(2, '0')}"

    private fun pgPaymentJson(rec: PgPaymentRecord, includeMessage: Boolean, redirectUrl: String? = null): JsonObject = buildJsonObject {
        put("method", rec.method)
        put("amount", rec.amount)
        put("fee", rec.fee)
        put("settlementAmount", rec.settlementAmount)
        if (rec.cardType != null && rec.cardNetwork != null) {
            put("card", buildJsonObject { put("type", rec.cardType); put("network", rec.cardNetwork) })
        } else {
            put("card", null as String?)
        }
        put("category", rec.category)
        put("last4", rec.last4)
        put("id", rec.id)
        put("status", rec.status)
        put("reason", rec.reason)
        put("accountNumber", rec.accountNumber)
        put("holderName", rec.holderName)
        put("bankName", rec.bankName)
        put("ifsc", rec.ifsc)
        put("accountType", rec.accountType)
        put("mode", rec.mode)
        put("customerMobile", rec.customerMobile)
        put("accountId", rec.accountId)
        put("accountLast4", rec.accountLast4)
        put("providerRef", rec.providerRef)
        put("createdAt", rec.createdAt)
        put("expiresAt", rec.expiresAt)
        put("completedAt", rec.completedAt)
        if (redirectUrl != null) put("redirectUrl", redirectUrl)
        if (includeMessage) put("message", rec.message)
    }

    private data class Quad(val name: String, val fixed: Long?, val min: Long, val max: Long)

    private fun parseObj(body: String?): JsonObject? =
        body?.let { runCatching { AppJson.parseToJsonElement(it) as? JsonObject }.getOrNull() }

    private fun queryParam(path: String, key: String): String? {
        val query = path.substringAfter('?', "")
        if (query.isEmpty()) return null
        return query.split('&')
            .mapNotNull { pair ->
                val idx = pair.indexOf('=')
                if (idx <= 0) null else pair.substring(0, idx) to pair.substring(idx + 1)
            }
            .firstOrNull { it.first == key }
            ?.second
            ?.takeIf { it.isNotBlank() }
    }
}
