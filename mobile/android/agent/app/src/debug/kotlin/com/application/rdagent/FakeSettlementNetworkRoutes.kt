package com.application.rdagent

import com.application.rdagent.common.api.generated.AppAddSettlementAccountRequest
import com.application.rdagent.common.api.generated.AppDeleteSettlementAccountRequest
import com.application.rdagent.common.api.generated.AppCreateNetworkTransferRequest
import com.application.rdagent.common.api.generated.AppCreateNetworkTransferResponse
import com.application.rdagent.common.api.generated.AppCreateNetworkTransferResponseCounterparty
import com.application.rdagent.common.api.generated.AppCreateNetworkTransferResponseDirection
import com.application.rdagent.common.api.generated.AppCreateNetworkTransferResponseKind
import com.application.rdagent.common.api.generated.AppCreateNetworkTransferResponseStatus
import com.application.rdagent.common.api.generated.AppCreateTransactionRequest
import com.application.rdagent.common.api.generated.AppCreateTransactionRequestService
import com.application.rdagent.common.api.generated.AppCreateTransactionResponse
import com.application.rdagent.common.api.generated.AppCreateTransactionResponseReason
import com.application.rdagent.common.api.generated.AppCreateTransactionResponseReasonCode
import com.application.rdagent.common.api.generated.AppCreateTransactionResponseService
import com.application.rdagent.common.api.generated.AppCreateTransactionResponseState
import com.application.rdagent.common.api.generated.AppGetNetworkTransferResponse
import com.application.rdagent.common.api.generated.AppGetNetworkTransferResponseCounterparty
import com.application.rdagent.common.api.generated.AppGetNetworkTransferResponseDirection
import com.application.rdagent.common.api.generated.AppGetNetworkTransferResponseKind
import com.application.rdagent.common.api.generated.AppGetNetworkTransferResponseStatus
import com.application.rdagent.common.api.generated.AppGetTransactionResponse
import com.application.rdagent.common.api.generated.AppGetTransactionResponseReason
import com.application.rdagent.common.api.generated.AppGetTransactionResponseReasonCode
import com.application.rdagent.common.api.generated.AppGetTransactionResponseService
import com.application.rdagent.common.api.generated.AppGetTransactionResponseSettlementReceipt
import com.application.rdagent.common.api.generated.AppGetTransactionResponseSettlementReceiptKind
import com.application.rdagent.common.api.generated.AppGetTransactionResponseSettlementReceiptMode
import com.application.rdagent.common.api.generated.AppGetTransactionResponseState
import com.application.rdagent.common.api.generated.AppListNetworkMembersRequest
import com.application.rdagent.common.api.generated.AppListNetworkMembersResponse
import com.application.rdagent.common.api.generated.AppListNetworkMembersResponseItemsItem
import com.application.rdagent.common.api.generated.AppListNetworkMembersResponseItemsItemStatus
import com.application.rdagent.common.api.generated.AppListNetworkTransfersResponse
import com.application.rdagent.common.api.generated.AppListNetworkTransfersResponseItemsItem
import com.application.rdagent.common.api.generated.AppListNetworkTransfersResponseItemsItemCounterparty
import com.application.rdagent.common.api.generated.AppListNetworkTransfersResponseItemsItemDirection
import com.application.rdagent.common.api.generated.AppListNetworkTransfersResponseItemsItemKind
import com.application.rdagent.common.api.generated.AppListNetworkTransfersResponseItemsItemStatus
import com.application.rdagent.common.api.generated.AppListSettlementAccountsResponse
import com.application.rdagent.common.api.generated.AppListSettlementAccountsResponseItemsItem
import com.application.rdagent.common.api.generated.AppListSettlementAccountsResponseItemsItemStatus
import com.application.rdagent.common.api.generated.AppListSettlementAccountsResponseLimits
import com.application.rdagent.common.api.generated.AppListTransactionsResponse
import com.application.rdagent.common.api.generated.AppListTransactionsResponseItemsItem
import com.application.rdagent.common.api.generated.AppListTransactionsResponseItemsItemService
import com.application.rdagent.common.api.generated.AppListTransactionsResponseItemsItemState
import com.application.rdagent.common.api.generated.AppLookupNetworkRecipientRequest
import com.application.rdagent.common.api.generated.AppLookupNetworkRecipientResponse
import com.application.rdagent.common.api.generated.AppLookupNetworkRecipientResponseStatus
import com.application.rdagent.common.api.generated.AppLookupSettlementIfscResponse
import com.application.rdagent.common.api.generated.AppQuoteNetworkTransferRequest
import com.application.rdagent.common.api.generated.AppQuoteNetworkTransferRequestKind
import com.application.rdagent.common.api.generated.AppQuoteNetworkTransferResponse
import com.application.rdagent.common.api.generated.AppQuoteNetworkTransferResponseKind
import com.application.rdagent.common.api.generated.AppQuoteNetworkTransferResponseRecipient
import com.application.rdagent.common.api.generated.AppQuoteSettlementResponse
import com.application.rdagent.common.net.AppJson
import dev.rd.kit.core.http.RawHttpResponse
import java.time.Instant
import java.util.UUID
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull

/**
 * Fake backend routes for `:agent:settlement` and `:agent:network` (P10 A7b).
 */
internal object FakeSettlementNetworkRoutes : FakeRoutes {
    private val lock = Any()

    private data class SettlementQuoteRecord(
        val kind: String,
        val mode: String?,
        val accountId: String?,
        val amount: Long,
        val fee: Long,
        val gst: Long,
        val total: Long,
    )

    private data class NetworkQuoteRecord(
        val kind: AppQuoteNetworkTransferRequestKind,
        val recipient: AppQuoteNetworkTransferResponseRecipient,
        val amount: Long,
        val fee: Long,
        val total: Long,
    )

    private var tpinAttemptsLeft = 3
    private val accounts = mutableListOf<AppListSettlementAccountsResponseItemsItem>()
    private val settlementQuotes = mutableMapOf<String, SettlementQuoteRecord>()
    private val settlementTxns = mutableMapOf<String, AppGetTransactionResponse>()
    private val settlementTxnIdem = mutableMapOf<String, AppCreateTransactionResponse>()
    private val deletedAccountIdem = mutableMapOf<String, RawHttpResponse>()
    private val settlementPollCounts = mutableMapOf<String, Int>()
    private var dailyUsedPaise = 2_500_000L

    private val networkQuotes = mutableMapOf<String, NetworkQuoteRecord>()
    private val networkTransfers = mutableListOf<AppGetNetworkTransferResponse>()
    private val networkTransferIdem = mutableMapOf<String, AppCreateNetworkTransferResponse>()
    private val networkPollCounts = mutableMapOf<String, Int>()

    init {
        seed()
    }

    override fun reset() = synchronized(lock) {
        tpinAttemptsLeft = 3
        accounts.clear()
        settlementQuotes.clear()
        settlementTxns.clear()
        settlementTxnIdem.clear()
        deletedAccountIdem.clear()
        settlementPollCounts.clear()
        dailyUsedPaise = 2_500_000L
        networkQuotes.clear()
        networkTransfers.clear()
        networkTransferIdem.clear()
        networkPollCounts.clear()
        seed()
    }

    private fun seed() {
        accounts += listOf(
            AppListSettlementAccountsResponseItemsItem(
                id = "10000000-0000-4000-8000-000000000001",
                bankName = "HDFC Bank",
                ifsc = "HDFC0000240",
                accountMasked = "XXXXXX4321",
                holderName = "Demo Agent Enterprises",
                status = AppListSettlementAccountsResponseItemsItemStatus.ACTIVE,
                addedAt = "2026-10-01T08:00:00Z",
                payoutAllowedAt = "2026-10-01T08:30:00Z",
                deletedAt = null,
                accountNumber = "50100012344321",
            ),
            AppListSettlementAccountsResponseItemsItem(
                id = "10000000-0000-4000-8000-000000000002",
                bankName = "State Bank of India",
                ifsc = "SBIN0000691",
                accountMasked = "XXXXXX8765",
                holderName = "Demo Agent Savings",
                status = AppListSettlementAccountsResponseItemsItemStatus.ACTIVE,
                addedAt = "2026-11-12T10:00:00Z",
                payoutAllowedAt = "2026-11-12T10:30:00Z",
                deletedAt = null,
                accountNumber = "30198765438765",
            ),
            AppListSettlementAccountsResponseItemsItem(
                id = "10000000-0000-4000-8000-000000000003",
                bankName = "ICICI Bank",
                ifsc = "ICIC0000001",
                accountMasked = "XXXXXX1199",
                holderName = "Old Trading Account",
                status = AppListSettlementAccountsResponseItemsItemStatus.DELETED,
                addedAt = "2026-08-05T09:00:00Z",
                payoutAllowedAt = "2026-08-05T09:30:00Z",
                deletedAt = "2026-09-15T11:00:00Z",
                accountNumber = "000105001199",
            ),
        )

        val seededTxnId = "11111111-1111-4111-8111-111111111106"
        settlementTxns[seededTxnId] = AppGetTransactionResponse(
            id = seededTxnId,
            service = AppGetTransactionResponseService.SETTLEMENT,
            amount = 500_000L,
            state = AppGetTransactionResponseState.SUCCESS,
            reason = null,
            partnerRef = "UTR634512340001",
            createdAt = "2026-12-12T08:15:00Z",
            updatedAt = "2026-12-12T08:15:05Z",
            completedAt = "2026-12-12T08:15:05Z",
            reversedAt = null,
            message = "Settlement payout completed.",
            settlementReceipt = AppGetTransactionResponseSettlementReceipt(
                amount = 499_410L,
                fee = 500L,
                gst = 90L,
                total = 500_000L,
                kind = AppGetTransactionResponseSettlementReceiptKind.PAYOUT,
                accountId = accounts[0].id,
                accountNumber = accounts[0].accountNumber,
                ifsc = accounts[0].ifsc,
                bankName = accounts[0].bankName,
                holderName = accounts[0].holderName,
                mode = AppGetTransactionResponseSettlementReceiptMode.IMPS,
                bankRef = "IMPS63451234",
                utr = "UTR634512340001",
                completedAt = "2026-12-12T08:15:05Z",
            ),
        )

        networkTransfers += listOf(
            AppGetNetworkTransferResponse(
                id = "20000000-0000-4000-8000-000000000001",
                kind = AppGetNetworkTransferResponseKind.CREDIT,
                direction = AppGetNetworkTransferResponseDirection.SENT,
                counterparty = AppGetNetworkTransferResponseCounterparty(
                    id = "30000000-0000-4000-8000-000000000001",
                    name = "Aarav Telecom",
                    mobile = "9811122233",
                ),
                amount = 250_000L,
                fee = 0L,
                total = 250_000L,
                remarks = "Morning float top-up",
                status = AppGetNetworkTransferResponseStatus.SUCCESS,
                reason = null,
                createdAt = "2026-12-12T07:30:00Z",
                completedAt = "2026-12-12T07:30:02Z",
                message = "Network credit completed.",
            ),
            AppGetNetworkTransferResponse(
                id = "20000000-0000-4000-8000-000000000002",
                kind = AppGetNetworkTransferResponseKind.INTER_NETWORK,
                direction = AppGetNetworkTransferResponseDirection.RECEIVED,
                counterparty = AppGetNetworkTransferResponseCounterparty(
                    id = "30000000-0000-4000-8000-000000000004",
                    name = "Meera Payments",
                    mobile = "9822233344",
                ),
                amount = 100_000L,
                fee = 0L,
                total = 100_000L,
                remarks = "Settlement adjustment",
                status = AppGetNetworkTransferResponseStatus.SUCCESS,
                reason = null,
                createdAt = "2026-12-12T06:45:00Z",
                completedAt = "2026-12-12T06:45:01Z",
                message = "Transfer received.",
            ),
        )
    }

    private val membersCatalog = listOf(
        AppListNetworkMembersResponseItemsItem(
            id = "30000000-0000-4000-8000-000000000001",
            name = "Aarav Telecom",
            mobile = "9811122233",
            status = AppListNetworkMembersResponseItemsItemStatus.ACTIVE,
            consented = true,
            balance = 250000,
            reversible = true,
        ),
        AppListNetworkMembersResponseItemsItem(
            id = "30000000-0000-4000-8000-000000000002",
            name = "Kiran Digital Seva",
            mobile = "9876501234",
            status = AppListNetworkMembersResponseItemsItemStatus.ACTIVE,
            consented = true,
            balance = 120000,
            reversible = false,
        ),
        AppListNetworkMembersResponseItemsItem(
            id = "30000000-0000-4000-8000-000000000003",
            name = "Neha Enterprises",
            mobile = "9845098450",
            status = AppListNetworkMembersResponseItemsItemStatus.ACTIVE,
            consented = false,
            balance = 50000,
            reversible = false,
        ),
        AppListNetworkMembersResponseItemsItem(
            id = "30000000-0000-4000-8000-000000000004",
            name = "Rohan Store",
            mobile = "9900112233",
            status = AppListNetworkMembersResponseItemsItemStatus.PENDING,
            consented = false,
            balance = 0,
            reversible = false,
        ),
    )

    override fun handle(
        method: String,
        path: String,
        body: String?,
        idempotencyKey: String?,
    ): RawHttpResponse? = synchronized(lock) {
        val cleanPath = path.substringBefore("?")
        return@synchronized when {
            method == "GET" && cleanPath == "/app/settlement/v1/accounts" -> handleListAccounts()
            method == "POST" && cleanPath == "/app/settlement/v1/accounts" -> handleAddAccount(body)
            method == "DELETE" && cleanPath.startsWith("/app/settlement/v1/accounts/") ->
                handleDeleteAccount(cleanPath.removePrefix("/app/settlement/v1/accounts/"), body, idempotencyKey)
            method == "GET" && cleanPath.startsWith("/app/settlement/v1/ifsc/") ->
                handleIfscLookup(cleanPath.removePrefix("/app/settlement/v1/ifsc/"))
            method == "POST" && cleanPath == "/app/settlement/v1/quote" -> handleSettlementQuote(body)
            method == "POST" && cleanPath == "/app/transactions/v1/transactions" ->
                handleCreateSettlementTransaction(body, idempotencyKey)
            method == "GET" && cleanPath.startsWith("/app/transactions/v1/transactions/") ->
                handleGetSettlementTransaction(cleanPath.removePrefix("/app/transactions/v1/transactions/"))
            method == "GET" && cleanPath == "/app/transactions/v1/transactions" &&
                path.contains("service=settlement") -> handleListSettlementTransactions()

            method == "POST" && cleanPath == "/app/network/v1/members/search" -> handleSearchMembers(body)
            method == "POST" && cleanPath == "/app/network/v1/lookup" -> handleLookupRecipient(body)
            method == "POST" && cleanPath == "/app/network/v1/quote" -> handleNetworkQuote(body)
            method == "POST" && cleanPath == "/app/network/v1/transfers" ->
                handleCreateNetworkTransfer(body, idempotencyKey)
            method == "GET" && cleanPath == "/app/network/v1/transfers" -> handleListNetworkTransfers(path)
            method == "GET" && cleanPath.startsWith("/app/network/v1/transfers/") ->
                handleGetNetworkTransfer(cleanPath.removePrefix("/app/network/v1/transfers/"))
            else -> null
        }
    }

    private fun handleListAccounts(): RawHttpResponse = FakeHttp.ok(
        AppJson.encodeToString(
            AppListSettlementAccountsResponse(
                items = accounts.toList(),
                limits = AppListSettlementAccountsResponseLimits(
                    minPaise = 10_000L,
                    impsMaxPaise = 20_000_000L,
                    neftMaxPaise = 50_000_000L,
                    dailyMaxPaise = 100_000_000L,
                    dailyUsedPaise = dailyUsedPaise,
                    maxAccounts = JsonPrimitive(5),
                    payoutWaitHours = 24L,
                ),
            ),
        ),
    )

    private fun handleIfscLookup(ifscRaw: String): RawHttpResponse {
        val ifsc = ifscRaw.trim().uppercase()
        if (ifsc == "ZZZZ0000000") {
            return FakeHttp.problem(404, "NOT_FOUND", "This IFSC was not found.")
        }
        val (bank, branch) = when {
            ifsc.startsWith("HDFC") -> "HDFC Bank" to "Connaught Place, New Delhi"
            ifsc.startsWith("SBIN") -> "State Bank of India" to "Parliament Street, New Delhi"
            ifsc.startsWith("ICIC") -> "ICICI Bank" to "Nariman Point, Mumbai"
            ifsc.startsWith("UTIB") -> "Axis Bank" to "MG Road, Bengaluru"
            else -> "Kotak Mahindra Bank" to "Main Branch"
        }
        return FakeHttp.ok(
            AppJson.encodeToString(
                AppLookupSettlementIfscResponse(ifsc = ifsc, bank = bank, branch = branch),
            ),
        )
    }

    private fun handleSettlementQuote(body: String?): RawHttpResponse {
        val json = AppJson.parseToJsonElement(body ?: "{}").jsonObject
        val kind = json["kind"]?.jsonPrimitive?.contentOrNull ?: "payout"
        val quoteRef = "sq-${UUID.randomUUID()}"
        val expiresAt = Instant.now().plusSeconds(300).toString()
        val quote = if (kind == "verify") {
            SettlementQuoteRecord(
                kind = "verify",
                mode = null,
                accountId = null,
                amount = 100L,
                fee = 200L,
                gst = 36L,
                total = 336L,
            )
        } else {
            val mode = json["mode"]?.jsonPrimitive?.contentOrNull ?: "imps"
            val accountId = json["accountId"]?.jsonPrimitive?.contentOrNull
            val amount = json["amount"]?.jsonPrimitive?.longOrNull ?: 0L
            val fee = if (mode == "imps") 500L else 200L
            val gst = (fee * 18L) / 100L
            SettlementQuoteRecord(
                kind = "payout",
                mode = mode,
                accountId = accountId,
                amount = amount,
                fee = fee,
                gst = gst,
                total = amount + fee + gst,
            )
        }
        settlementQuotes[quoteRef] = quote
        return FakeHttp.ok(
            AppJson.encodeToString(
                AppQuoteSettlementResponse(
                    quoteRef = quoteRef,
                    amount = quote.amount,
                    fee = quote.fee,
                    gst = quote.gst,
                    total = quote.total,
                    expiresAt = expiresAt,
                ),
            ),
        )
    }

    private fun handleAddAccount(body: String?): RawHttpResponse {
        val req = AppJson.decodeFromString<AppAddSettlementAccountRequest>(body ?: "{}")
        if (req.verificationRef == "expired") {
            return FakeHttp.problem(422, "VERIFICATION_INVALID", "Account verification is invalid or has expired.")
        }
        val bank = when {
            req.ifsc.startsWith("HDFC") -> "HDFC Bank"
            req.ifsc.startsWith("SBIN") -> "State Bank of India"
            req.ifsc.startsWith("ICIC") -> "ICICI Bank"
            else -> "Kotak Mahindra Bank"
        }
        val now = Instant.now().toString()
        val item = AppListSettlementAccountsResponseItemsItem(
            id = UUID.randomUUID().toString(),
            bankName = bank,
            ifsc = req.ifsc,
            accountMasked = "XXXXXX${req.accountNumber.takeLast(4)}",
            holderName = "RUDRA RETAIL ENTERPRISES",
            status = AppListSettlementAccountsResponseItemsItemStatus.ACTIVE,
            addedAt = now,
            payoutAllowedAt = Instant.now().minusSeconds(60).toString(),
            deletedAt = null,
            accountNumber = req.accountNumber,
        )
        accounts.add(0, item)
        return FakeHttp.ok(AppJson.encodeToString(item), status = 201)
    }

    private fun handleDeleteAccount(id: String, body: String?, idempotencyKey: String?): RawHttpResponse {
        if (!idempotencyKey.isNullOrBlank()) deletedAccountIdem[idempotencyKey]?.let { return it }
        val req = AppJson.decodeFromString<AppDeleteSettlementAccountRequest>(body ?: "{}")
        if (req.tpin != "123456") {
            tpinAttemptsLeft = (tpinAttemptsLeft - 1).coerceAtLeast(1)
            return FakeHttp.problem(422, "TPIN_INVALID", "Incorrect TPIN. Please try again.", tpinAttemptsLeft.toLong())
        }
        val index = accounts.indexOfFirst { it.id == id }
        if (index < 0) return FakeHttp.problem(404, "ACCOUNT_NOT_FOUND", "Settlement account not found.")
        accounts[index] = accounts[index].copy(
            status = AppListSettlementAccountsResponseItemsItemStatus.DELETED,
            deletedAt = Instant.now().toString(),
        )
        return FakeHttp.ok("null", status = 204).also { response ->
            if (!idempotencyKey.isNullOrBlank()) deletedAccountIdem[idempotencyKey] = response
        }
    }

    private fun handleCreateSettlementTransaction(body: String?, idempotencyKey: String?): RawHttpResponse? {
        val req = AppJson.decodeFromString<AppCreateTransactionRequest>(body ?: return null)
        if (req.service != AppCreateTransactionRequestService.SETTLEMENT) return null

        if (!idempotencyKey.isNullOrBlank()) {
            settlementTxnIdem[idempotencyKey]?.let { replayed ->
                return FakeHttp.ok(AppJson.encodeToString(replayed))
            }
        }
        when (req.tpin) {
            "000000" -> {
                tpinAttemptsLeft = (tpinAttemptsLeft - 1).coerceAtLeast(1)
                return FakeHttp.problem(401, "TPIN_INVALID", "Incorrect TPIN. Please try again.", tpinAttemptsLeft.toLong())
            }
            "999999" -> return FakeHttp.problem(429, "MONEY_COOLDOWN", "Please wait 30 seconds before trying again.")
        }

        val details = req.details.jsonObject
        val kind = details["kind"]?.jsonPrimitive?.contentOrNull ?: "payout"
        val now = Instant.now().toString()
        val id = UUID.randomUUID().toString()

        val isPendingCase = req.amount == 145_500L || req.amount == 39_900L ||
            (kind == "payout" && settlementQuotes[details["quoteRef"]?.jsonPrimitive?.contentOrNull]?.amount == 145_500L)
        val isFailedCase = req.amount == 15_000L || req.amount == 1_500L ||
            (kind == "payout" && settlementQuotes[details["quoteRef"]?.jsonPrimitive?.contentOrNull]?.amount == 15_000L)

        val state = when {
            isFailedCase -> AppCreateTransactionResponseState.FAILED
            isPendingCase -> AppCreateTransactionResponseState.PENDING
            else -> AppCreateTransactionResponseState.SUCCESS
        }
        val message = when (state) {
            AppCreateTransactionResponseState.SUCCESS ->
                if (kind == "verify") "Account verified successfully." else "Settlement payout completed."
            AppCreateTransactionResponseState.PENDING ->
                "Payout is processing with the bank. Check status shortly."
            AppCreateTransactionResponseState.FAILED ->
                "Beneficiary bank declined the payout."
            AppCreateTransactionResponseState.REVERSED -> "Payout was reversed."
        }
        val reason = if (state == AppCreateTransactionResponseState.FAILED) {
            AppCreateTransactionResponseReason(AppCreateTransactionResponseReasonCode.PARTNER_DECLINED)
        } else {
            null
        }
        val created = AppCreateTransactionResponse(
            id = id,
            service = AppCreateTransactionResponseService.SETTLEMENT,
            amount = req.amount,
            state = state,
            reason = reason,
            partnerRef = "UTR${id.take(8).uppercase()}",
            createdAt = now,
            updatedAt = now,
            completedAt = if (state == AppCreateTransactionResponseState.SUCCESS) now else null,
            reversedAt = null,
            message = message,
        )
        if (!idempotencyKey.isNullOrBlank()) {
            settlementTxnIdem[idempotencyKey] = created
        }

        val receipt = if (kind == "verify") {
            val accObj = details["account"]?.jsonObject
            val accNo = accObj?.get("accountNumber")?.jsonPrimitive?.contentOrNull ?: "50100012344321"
            val ifsc = accObj?.get("ifsc")?.jsonPrimitive?.contentOrNull ?: "HDFC0000240"
            AppGetTransactionResponseSettlementReceipt(
                amount = 100L,
                fee = 200L,
                gst = 36L,
                total = req.amount,
                kind = AppGetTransactionResponseSettlementReceiptKind.VERIFY,
                accountId = null,
                accountNumber = accNo,
                ifsc = ifsc,
                bankName = "HDFC Bank",
                holderName = "RUDRA RETAIL ENTERPRISES",
                mode = null,
                bankRef = "PENNY${id.take(6).uppercase()}",
                utr = "UTR${id.take(8).uppercase()}",
                verifiedName = "RUDRA RETAIL ENTERPRISES",
                verificationRef = "ver-${id.take(12)}",
                completedAt = now,
            )
        } else {
            val accountId = details["accountId"]?.jsonPrimitive?.contentOrNull
            val modeStr = details["mode"]?.jsonPrimitive?.contentOrNull ?: "imps"
            val quoteRef = details["quoteRef"]?.jsonPrimitive?.contentOrNull
            val q = quoteRef?.let { settlementQuotes[it] }
            val acc = accounts.firstOrNull { it.id == accountId } ?: accounts.first()
            if (state == AppCreateTransactionResponseState.SUCCESS) {
                dailyUsedPaise += (q?.amount ?: req.amount)
            }
            AppGetTransactionResponseSettlementReceipt(
                amount = q?.amount ?: req.amount,
                fee = q?.fee ?: 500L,
                gst = q?.gst ?: 90L,
                total = req.amount,
                kind = AppGetTransactionResponseSettlementReceiptKind.PAYOUT,
                accountId = acc.id,
                accountNumber = acc.accountNumber,
                ifsc = acc.ifsc,
                bankName = acc.bankName,
                holderName = acc.holderName,
                mode = if (modeStr == "neft") {
                    AppGetTransactionResponseSettlementReceiptMode.NEFT
                } else {
                    AppGetTransactionResponseSettlementReceiptMode.IMPS
                },
                bankRef = "BNK${id.take(8).uppercase()}",
                utr = "UTR${id.take(10).uppercase()}",
                completedAt = now,
            )
        }

        settlementTxns[id] = AppGetTransactionResponse(
            id = id,
            service = AppGetTransactionResponseService.SETTLEMENT,
            amount = req.amount,
            state = when (state) {
                AppCreateTransactionResponseState.SUCCESS -> AppGetTransactionResponseState.SUCCESS
                AppCreateTransactionResponseState.PENDING -> AppGetTransactionResponseState.PENDING
                AppCreateTransactionResponseState.FAILED -> AppGetTransactionResponseState.FAILED
                AppCreateTransactionResponseState.REVERSED -> AppGetTransactionResponseState.REVERSED
            },
            reason = if (state == AppCreateTransactionResponseState.FAILED) {
                AppGetTransactionResponseReason(AppGetTransactionResponseReasonCode.PARTNER_DECLINED)
            } else {
                null
            },
            partnerRef = created.partnerRef,
            createdAt = created.createdAt,
            updatedAt = created.updatedAt,
            completedAt = created.completedAt,
            reversedAt = null,
            message = message,
            settlementReceipt = if (state == AppCreateTransactionResponseState.SUCCESS) receipt else null,
        )
        // Store pending receipt template in case it transitions to success on poll
        if (state == AppCreateTransactionResponseState.PENDING) {
            pendingSettlementReceipts[id] = receipt
        }
        return FakeHttp.ok(AppJson.encodeToString(created))
    }

    private val pendingSettlementReceipts = mutableMapOf<String, AppGetTransactionResponseSettlementReceipt>()

    private fun handleGetSettlementTransaction(id: String): RawHttpResponse? {
        val current = settlementTxns[id] ?: return null
        if (current.state == AppGetTransactionResponseState.PENDING) {
            val count = (settlementPollCounts[id] ?: 0) + 1
            settlementPollCounts[id] = count
            if (count >= 2) {
                val now = Instant.now().toString()
                val updated = current.copy(
                    state = AppGetTransactionResponseState.SUCCESS,
                    updatedAt = now,
                    completedAt = now,
                    message = "Settlement payout completed.",
                    settlementReceipt = pendingSettlementReceipts[id]?.copy(completedAt = now),
                )
                settlementTxns[id] = updated
                return FakeHttp.ok(AppJson.encodeToString(updated))
            }
        }
        return FakeHttp.ok(AppJson.encodeToString(current))
    }

    private fun handleListSettlementTransactions(): RawHttpResponse {
        val items = settlementTxns.values
            .sortedByDescending { it.createdAt }
            .map { txn ->
                AppListTransactionsResponseItemsItem(
                    id = txn.id,
                    service = AppListTransactionsResponseItemsItemService.SETTLEMENT,
                    amount = txn.amount,
                    state = when (txn.state) {
                        AppGetTransactionResponseState.PENDING -> AppListTransactionsResponseItemsItemState.PENDING
                        AppGetTransactionResponseState.SUCCESS -> AppListTransactionsResponseItemsItemState.SUCCESS
                        AppGetTransactionResponseState.FAILED -> AppListTransactionsResponseItemsItemState.FAILED
                        AppGetTransactionResponseState.REVERSED -> AppListTransactionsResponseItemsItemState.REVERSED
                    },
                    reason = null,
                    partnerRef = txn.partnerRef,
                    createdAt = txn.createdAt,
                    updatedAt = txn.updatedAt,
                    completedAt = txn.completedAt,
                    reversedAt = txn.reversedAt,
                )
            }
        return FakeHttp.ok(AppJson.encodeToString(AppListTransactionsResponse(items = items, nextCursor = null)))
    }

    private fun handleSearchMembers(body: String?): RawHttpResponse {
        val req = AppJson.decodeFromString<AppListNetworkMembersRequest>(body ?: "{}")
        val q = req.search?.trim()?.lowercase().orEmpty()
        val filtered = membersCatalog.filter {
            q.isEmpty() || it.name.lowercase().contains(q) || it.mobile.contains(q)
        }
        return FakeHttp.ok(
            AppJson.encodeToString(AppListNetworkMembersResponse(items = filtered, nextCursor = null)),
        )
    }

    private fun handleLookupRecipient(body: String?): RawHttpResponse {
        val req = AppJson.decodeFromString<AppLookupNetworkRecipientRequest>(body ?: "{}")
        val identifier = req.identifier.jsonPrimitive.contentOrNull?.trim().orEmpty()
        if (identifier == "9000000000") {
            return FakeHttp.problem(404, "NOT_FOUND", "No agent found for this ID or mobile number.")
        }
        val match = membersCatalog.firstOrNull { it.mobile == identifier || it.id == identifier }
        val response = if (match != null) {
            AppLookupNetworkRecipientResponse(
                id = match.id,
                name = match.name,
                mobile = match.mobile,
                status = when (match.status) {
                    AppListNetworkMembersResponseItemsItemStatus.ACTIVE -> AppLookupNetworkRecipientResponseStatus.ACTIVE
                    AppListNetworkMembersResponseItemsItemStatus.INACTIVE -> AppLookupNetworkRecipientResponseStatus.INACTIVE
                    AppListNetworkMembersResponseItemsItemStatus.PENDING -> AppLookupNetworkRecipientResponseStatus.PENDING
                },
                consented = match.consented,
            )
        } else {
            AppLookupNetworkRecipientResponse(
                id = "30000000-0000-4000-8000-000000000099",
                name = "Vikram Network Partner",
                mobile = if (identifier.matches(Regex("^[6-9]\\d{9}$"))) identifier else "9876543299",
                status = AppLookupNetworkRecipientResponseStatus.ACTIVE,
                consented = true,
            )
        }
        return FakeHttp.ok(AppJson.encodeToString(response))
    }

    private fun handleNetworkQuote(body: String?): RawHttpResponse {
        val req = AppJson.decodeFromString<AppQuoteNetworkTransferRequest>(body ?: "{}")
        val member = membersCatalog.firstOrNull { it.id == req.recipientId }
        val recipient = AppQuoteNetworkTransferResponseRecipient(
            id = req.recipientId,
            name = member?.name ?: "Vikram Network Partner",
            mobile = member?.mobile ?: "9876543299",
        )
        val fee = if (req.kind == AppQuoteNetworkTransferRequestKind.INTER_NETWORK) 500L else 0L
        val total = req.amount + fee
        val quoteId = UUID.randomUUID().toString()
        networkQuotes[quoteId] = NetworkQuoteRecord(
            kind = req.kind,
            recipient = recipient,
            amount = req.amount,
            fee = fee,
            total = total,
        )
        return FakeHttp.ok(
            AppJson.encodeToString(
                AppQuoteNetworkTransferResponse(
                    kind = if (req.kind == AppQuoteNetworkTransferRequestKind.CREDIT) {
                        AppQuoteNetworkTransferResponseKind.CREDIT
                    } else {
                        AppQuoteNetworkTransferResponseKind.INTER_NETWORK
                    },
                    recipientId = req.recipientId,
                    amount = req.amount,
                    id = quoteId,
                    recipient = recipient,
                    fee = fee,
                    total = total,
                    minAmount = 100L,
                    maxAmount = 5_000_000L,
                    expiresAt = Instant.now().plusSeconds(300).toString(),
                ),
            ),
        )
    }

    private fun handleCreateNetworkTransfer(body: String?, idempotencyKey: String?): RawHttpResponse {
        if (!idempotencyKey.isNullOrBlank()) {
            networkTransferIdem[idempotencyKey]?.let { replayed ->
                return FakeHttp.ok(AppJson.encodeToString(replayed))
            }
        }
        val req = AppJson.decodeFromString<AppCreateNetworkTransferRequest>(body ?: "{}")
        when (req.tpin) {
            "000000" -> {
                tpinAttemptsLeft = (tpinAttemptsLeft - 1).coerceAtLeast(1)
                return FakeHttp.problem(401, "TPIN_INVALID", "Incorrect TPIN. Please try again.", tpinAttemptsLeft.toLong())
            }
            "999999" -> return FakeHttp.problem(429, "MONEY_COOLDOWN", "Please wait 30 seconds before trying again.")
        }
        val quote = networkQuotes[req.quoteId]
            ?: return FakeHttp.problem(422, "QUOTE_INVALID", "The quote has expired. Please request a fresh quote.")

        val id = UUID.randomUUID().toString()
        val now = Instant.now().toString()
        val isPendingCase = quote.amount == 145_500L || quote.amount == 39_900L
        val isFailedCase = quote.amount == 15_000L || quote.amount == 1_500L

        val status = when {
            isFailedCase -> AppCreateNetworkTransferResponseStatus.FAILED
            isPendingCase -> AppCreateNetworkTransferResponseStatus.PENDING
            else -> AppCreateNetworkTransferResponseStatus.SUCCESS
        }
        val message = when (status) {
            AppCreateNetworkTransferResponseStatus.SUCCESS -> "Network transfer completed."
            AppCreateNetworkTransferResponseStatus.PENDING -> "Transfer is processing. Check status shortly."
            AppCreateNetworkTransferResponseStatus.FAILED -> "Insufficient available wallet balance."
        }
        val kind = if (quote.kind == AppQuoteNetworkTransferRequestKind.CREDIT) {
            AppCreateNetworkTransferResponseKind.CREDIT
        } else {
            AppCreateNetworkTransferResponseKind.INTER_NETWORK
        }
        val created = AppCreateNetworkTransferResponse(
            id = id,
            kind = kind,
            direction = AppCreateNetworkTransferResponseDirection.SENT,
            counterparty = AppCreateNetworkTransferResponseCounterparty(
                id = quote.recipient.id,
                name = quote.recipient.name,
                mobile = quote.recipient.mobile,
            ),
            amount = quote.amount,
            fee = quote.fee,
            total = quote.total,
            remarks = req.remarks,
            status = status,
            reason = if (status == AppCreateNetworkTransferResponseStatus.FAILED) "INSUFFICIENT_BALANCE" else null,
            createdAt = now,
            completedAt = if (status == AppCreateNetworkTransferResponseStatus.SUCCESS) now else null,
            message = message,
        )
        if (!idempotencyKey.isNullOrBlank()) {
            networkTransferIdem[idempotencyKey] = created
        }
        networkTransfers.add(
            0,
            AppGetNetworkTransferResponse(
                id = id,
                kind = if (kind == AppCreateNetworkTransferResponseKind.CREDIT) {
                    AppGetNetworkTransferResponseKind.CREDIT
                } else {
                    AppGetNetworkTransferResponseKind.INTER_NETWORK
                },
                direction = AppGetNetworkTransferResponseDirection.SENT,
                counterparty = AppGetNetworkTransferResponseCounterparty(
                    id = quote.recipient.id,
                    name = quote.recipient.name,
                    mobile = quote.recipient.mobile,
                ),
                amount = quote.amount,
                fee = quote.fee,
                total = quote.total,
                remarks = req.remarks,
                status = when (status) {
                    AppCreateNetworkTransferResponseStatus.PENDING -> AppGetNetworkTransferResponseStatus.PENDING
                    AppCreateNetworkTransferResponseStatus.SUCCESS -> AppGetNetworkTransferResponseStatus.SUCCESS
                    AppCreateNetworkTransferResponseStatus.FAILED -> AppGetNetworkTransferResponseStatus.FAILED
                },
                reason = created.reason,
                createdAt = created.createdAt,
                completedAt = created.completedAt,
                message = created.message,
            ),
        )
        return FakeHttp.ok(AppJson.encodeToString(created))
    }

    private fun handleListNetworkTransfers(path: String): RawHttpResponse {
        val kindFilter = path.substringAfter("kind=", "").substringBefore("&").ifBlank { null }
        val dirFilter = path.substringAfter("direction=", "").substringBefore("&").ifBlank { null }
        val items = networkTransfers
            .filter { item ->
                val kindOk = kindFilter == null || item.kind.name.lowercase() == kindFilter.lowercase()
                val dirOk = dirFilter == null || item.direction.name.lowercase() == dirFilter.lowercase()
                kindOk && dirOk
            }
            .map { t ->
                AppListNetworkTransfersResponseItemsItem(
                    id = t.id,
                    kind = if (t.kind == AppGetNetworkTransferResponseKind.CREDIT) {
                        AppListNetworkTransfersResponseItemsItemKind.CREDIT
                    } else {
                        AppListNetworkTransfersResponseItemsItemKind.INTER_NETWORK
                    },
                    direction = if (t.direction == AppGetNetworkTransferResponseDirection.SENT) {
                        AppListNetworkTransfersResponseItemsItemDirection.SENT
                    } else {
                        AppListNetworkTransfersResponseItemsItemDirection.RECEIVED
                    },
                    counterparty = AppListNetworkTransfersResponseItemsItemCounterparty(
                        id = t.counterparty.id,
                        name = t.counterparty.name,
                        mobile = t.counterparty.mobile,
                    ),
                    amount = t.amount,
                    fee = t.fee,
                    total = t.total,
                    remarks = t.remarks,
                    status = when (t.status) {
                        AppGetNetworkTransferResponseStatus.PENDING -> AppListNetworkTransfersResponseItemsItemStatus.PENDING
                        AppGetNetworkTransferResponseStatus.SUCCESS -> AppListNetworkTransfersResponseItemsItemStatus.SUCCESS
                        AppGetNetworkTransferResponseStatus.FAILED -> AppListNetworkTransfersResponseItemsItemStatus.FAILED
                    },
                    reason = t.reason,
                    createdAt = t.createdAt,
                    completedAt = t.completedAt,
                )
            }
        return FakeHttp.ok(
            AppJson.encodeToString(AppListNetworkTransfersResponse(items = items, nextCursor = null)),
        )
    }

    private fun handleGetNetworkTransfer(id: String): RawHttpResponse {
        val index = networkTransfers.indexOfFirst { it.id == id }
        if (index < 0) {
            return FakeHttp.problem(404, "NOT_FOUND", "Transfer not found.")
        }
        val current = networkTransfers[index]
        if (current.status == AppGetNetworkTransferResponseStatus.PENDING) {
            val count = (networkPollCounts[id] ?: 0) + 1
            networkPollCounts[id] = count
            if (count >= 2) {
                val now = Instant.now().toString()
                val updated = current.copy(
                    status = AppGetNetworkTransferResponseStatus.SUCCESS,
                    completedAt = now,
                    message = "Network transfer completed.",
                )
                networkTransfers[index] = updated
                return FakeHttp.ok(AppJson.encodeToString(updated))
            }
        }
        return FakeHttp.ok(AppJson.encodeToString(current))
    }
}
