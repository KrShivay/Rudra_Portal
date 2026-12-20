package com.application.rdagent.dashboard

import com.application.rdagent.common.api.generated.AppGetTransactionResponse
import com.application.rdagent.common.api.generated.AppListReportResponseItemsItem
import com.application.rdagent.common.net.AppJson
import com.application.rdagent.common.ui.ReceiptStatus
import com.application.rdagent.common.ui.formatIstDateTime
import com.application.rdagent.common.ui.formatRupees
import com.application.rdagent.common.ui.visibleRows
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject

class DashboardMappingTest {

    @Test
    fun rechargeTransactionMapsFullNumberAndRef() {
        val json = """
            {
              "id": "11111111-1111-1111-1111-111111111101",
              "service": "recharge",
              "amount": 29900,
              "state": "success",
              "reason": null,
              "partnerRef": "OPR123456",
              "createdAt": "2026-12-12T10:15:00Z",
              "updatedAt": "2026-12-12T10:15:08Z",
              "completedAt": "2026-12-12T10:15:08Z",
              "reversedAt": null,
              "message": "Recharge done.",
              "receipt": {
                "kind": "prepaid",
                "operatorName": "Jio",
                "circleName": "Delhi",
                "number": "9876543210",
                "amount": 29900,
                "operatorRef": "OPR123456",
                "completedAt": "2026-12-12T10:15:08Z"
              }
            }
        """.trimIndent()
        val dto = AppJson.decodeFromString(AppGetTransactionResponse.serializer(), json)
        val receipt = dto.toReceiptModel()

        assertEquals("Payment receipt", receipt.title)
        assertTrue(receipt.rows.any { it.labelKey == "service" && it.value == "Recharge" })
        assertEquals(ReceiptStatus.SUCCESS, receipt.status)
        assertEquals(29900L, receipt.amountPaise)
        assertEquals("OPR123456", receipt.reference)
        assertEquals("Recharge done.", receipt.message)
        assertEquals("₹299.00", formatRupees(receipt.amountPaise!!))
        assertTrue(receipt.rows.any { it.value == "9876543210" })
    }

    @Test
    fun dmtTransactionKeepsFullAccountAndUtr() {
        val json = """
            {
              "id": "11111111-1111-1111-1111-111111111103",
              "service": "bc",
              "amount": 500000,
              "state": "success",
              "reason": null,
              "partnerRef": "BANKREF1",
              "createdAt": "2026-12-12T08:10:00Z",
              "updatedAt": "2026-12-12T08:10:12Z",
              "completedAt": "2026-12-12T08:10:12Z",
              "reversedAt": null,
              "dmtReceipt": {
                "bankRef": "BANKREF1",
                "utr": "UTR634712345678",
                "kind": "transfer",
                "senderMobile": "9876543210",
                "beneficiaryName": "Anita Verma",
                "bankName": "HDFC Bank",
                "accountNumber": "50100234567890",
                "ifsc": "HDFC0001234",
                "mode": "imps",
                "amount": 500000,
                "fee": 2500,
                "completedAt": "2026-12-12T08:10:12Z"
              }
            }
        """.trimIndent()
        val dto = AppJson.decodeFromString(AppGetTransactionResponse.serializer(), json)
        val receipt = dto.toReceiptModel()

        assertEquals(502500L, receipt.amountPaise)
        assertTrue(receipt.rows.any { it.value == "50100234567890" })
        assertTrue(receipt.rows.any { it.value == "UTR634712345678" })
        assertTrue(receipt.rows.any { it.value == "9876543210" })
    }

    @Test
    fun aepsTransactionDropsAadhaarAndPidRows() {
        val json = """
            {
              "id": "11111111-1111-1111-1111-111111111105",
              "service": "aeps",
              "amount": 200000,
              "state": "success",
              "reason": null,
              "partnerRef": "RRN123",
              "createdAt": "2026-12-12T07:20:00Z",
              "updatedAt": "2026-12-12T07:20:06Z",
              "completedAt": "2026-12-12T07:20:06Z",
              "reversedAt": null,
              "aepsReceipt": {
                "rrn": "RRN123",
                "bankName": "SBI",
                "aadhaarMasked": "XXXXXXXX1234",
                "balance": 452000,
                "kind": "withdrawal",
                "customerMobile": "9811122233",
                "amount": 200000,
                "completedAt": "2026-12-12T07:20:06Z"
              }
            }
        """.trimIndent()
        val dto = AppJson.decodeFromString(AppGetTransactionResponse.serializer(), json)
        val receipt = dto.toReceiptModel()
        val visible = receipt.visibleRows()

        assertFalse(visible.any { it.labelKey.contains("aadhaar", ignoreCase = true) })
        assertFalse(visible.any { it.value.contains("1234") && it.label.contains("Aadhaar", ignoreCase = true) })
        assertFalse(visible.any { it.labelKey.contains("pid", ignoreCase = true) })
        assertTrue(visible.any { it.value == "9811122233" })
        assertTrue(visible.any { it.value == "RRN123" })
    }

    @Test
    fun bbpsDropsPidAndAadhaarParamsButKeepsConsumerNumber() {
        val json = """
            {
              "id": "11111111-1111-1111-1111-111111111102",
              "service": "bbps",
              "amount": 145000,
              "state": "pending",
              "reason": null,
              "partnerRef": "BBPS1",
              "createdAt": "2026-12-12T09:42:00Z",
              "updatedAt": "2026-12-12T09:42:05Z",
              "completedAt": null,
              "reversedAt": null,
              "bbpsReceipt": {
                "bbpsRef": "BBPS1",
                "billerName": "Tata Power",
                "category": "electricity",
                "params": {
                  "consumerNumber": "102938475612",
                  "aadhaarNumber": "999988887777",
                  "pidData": "secret-pid"
                },
                "amount": 145000,
                "completedAt": "2026-12-12T09:42:05Z"
              }
            }
        """.trimIndent()
        val dto = AppJson.decodeFromString(AppGetTransactionResponse.serializer(), json)
        val receipt = dto.toReceiptModel()

        assertTrue(receipt.rows.any { it.value == "102938475612" })
        assertFalse(receipt.rows.any { it.value == "999988887777" })
        assertFalse(receipt.rows.any { it.value == "secret-pid" })
    }

    @Test
    fun reportRowKeepsFullNumberAndUtr() {
        val json = """
            {
              "id": "11111111-1111-1111-1111-111111111103",
              "service": "bc",
              "kind": "transfer",
              "createdAt": "2026-12-12T08:10:00Z",
              "completedAt": "2026-12-12T08:10:12Z",
              "amount": 500000,
              "fee": 2500,
              "total": 502500,
              "state": "success",
              "reasonCode": null,
              "reference": "BANKREF776655",
              "beneficiaryName": "Anita Verma",
              "accountNumber": "50100234567890",
              "utr": "UTR634712345678"
            }
        """.trimIndent()
        val dto = AppJson.decodeFromString(AppListReportResponseItemsItem.serializer(), json)
        val row = dto.toReportRow()

        assertEquals(502500L, row.amountPaise)
        assertEquals("UTR634712345678", row.reference)
        assertTrue(row.subtitle.contains("Anita Verma"))
        assertTrue(row.fields.any { it.value == "50100234567890" })
        assertEquals(ReceiptStatus.SUCCESS, row.status)
    }

    @Test
    fun istFormattingAndRanges() {
        val millis = parseIsoMillis("2026-12-12T10:15:00Z")
        // 10:15 UTC == 15:45 IST
        assertEquals("15:45", formatIstTimeOnly(millis))
        assertEquals(formatIstDateTime(millis), formatIstDateTimeSafe("2026-12-12T10:15:00Z"))

        val range7 = istRange(DatePreset.LAST_7_DAYS, millis)
        assertEquals("2026-12-06", range7.from)
        assertEquals("2026-12-12", range7.to)

        assertTrue(isValidDateRange("2026-12-01", "2026-12-12"))
        assertFalse(isValidDateRange("2026-12-15", "2026-12-12"))
        assertEquals("91.7%", formatPercent(0.917))
        assertEquals("—", formatPercent(null))
    }

    @Test
    fun dmtServiceLabelMatchesCatalogueName() {
        assertEquals("Money transfer", DashboardServiceLabels.label("dmt"))
        assertEquals("Money transfer", DashboardServiceLabels.label("bc"))
    }

    @Test
    fun hindiServiceLabelsAndReportRowUseHindiCatalogue() {
        assertEquals("कलेक्शन", DashboardServiceLabels.label("cms", "hi"))
        assertEquals("सेटलमेंट", DashboardServiceLabels.label("settlement", "hi"))
        assertEquals("होम", DashboardStrings.hi.homeTitle)

        val json = """
            {
              "id": "rep-hi-1",
              "service": "bbps",
              "kind": "payout",
              "state": "success",
              "amount": 50000,
              "total": 50000,
              "createdAt": "2026-12-16T10:00:00Z",
              "biller": "BESCOM",
              "customerName": "Ramesh",
              "billNumber": "BILL-9"
            }
        """.trimIndent()
        val item = AppJson.decodeFromString(
            com.application.rdagent.common.api.generated.AppListReportResponseItemsItem.serializer(),
            json,
        )
        val row = item.toReportRow(lang = "hi")
        assertTrue(row.title.startsWith("BBPS"))
        assertEquals("सफल", row.statusLabel)
        assertTrue(row.fields.any { it.label == DashboardStrings.hi.billerLabel && it.value == "BESCOM" })
        assertTrue(row.fields.any { it.label == DashboardStrings.hi.customerLabel && it.value == "Ramesh" })
    }

    @Test
    fun istGreetingUsesEnglishAndHindiCataloguesAcrossTimeBands() {
        // 03:30 UTC == 09:00 IST (morning), 08:30 UTC == 14:00 IST (afternoon), 13:30 UTC == 19:00 IST (evening)
        val morning = parseIsoMillis("2026-12-16T03:30:00Z")
        val afternoon = parseIsoMillis("2026-12-16T08:30:00Z")
        val evening = parseIsoMillis("2026-12-16T13:30:00Z")

        assertEquals("Good morning", istGreeting(morning, "en"))
        assertEquals("Good afternoon", istGreeting(afternoon, "en"))
        assertEquals("Good evening", istGreeting(evening, "en"))

        assertEquals("सुप्रभात", istGreeting(morning, "hi"))
        assertEquals("नमस्कार", istGreeting(afternoon, "hi"))
        assertEquals("शुभ संध्या", istGreeting(evening, "hi"))
    }

    @Test
    fun commissionFormattersRenderFlatAndPercentRates() {
        val flat = buildJsonObject {
            put("type", JsonPrimitive("flat"))
            put("amount", JsonPrimitive(500))
        }
        val pct = buildJsonObject {
            put("type", JsonPrimitive("percent"))
            put("basisPoints", JsonPrimitive(125))
            put("maxAmount", JsonPrimitive(2500))
        }
        assertEquals("₹5.00", formatCommissionRate(flat))
        assertEquals("1.25% (max ₹25.00)", formatCommissionRate(pct))
        assertEquals("₹100.00 – ₹1,000.00", formatCommissionSlabRange(10_000, 100_000, "en"))
        assertEquals("Above ₹1,000.00", formatCommissionSlabRange(100_000, null, "en"))
        assertEquals("₹1,000.00 से अधिक", formatCommissionSlabRange(100_000, null, "hi"))
    }
}
