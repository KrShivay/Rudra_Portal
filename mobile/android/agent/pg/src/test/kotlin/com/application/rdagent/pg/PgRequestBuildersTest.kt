package com.application.rdagent.pg

import com.application.rdagent.common.api.generated.AppGetPgConfigResponseCategoriesItemId
import com.application.rdagent.common.net.AppJson
import kotlinx.serialization.encodeToString
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

@RunWith(RobolectricTestRunner::class)
class PgRequestBuildersTest {

    @Test
    fun requestBuildersMatchPg1aContract() {
        assertEquals(
            """{"bin":"411111"}""",
            AppJson.encodeToString(PgRequestBuilders.buildBinRequest(" 411111 ")),
        )

        assertEquals(
            """{"method":"card","amount":150000,"category":"TRAVEL","bin":"411111","last4":"4242"}""",
            PgRequestBuilders.buildQuoteRequest(
                PgMethod.CARD,
                AppGetPgConfigResponseCategoriesItemId.TRAVEL,
                "411111",
                "4242",
                150_000L,
            ).toString(),
        )
        assertEquals(
            """{"method":"net_banking","amount":150000,"category":"UTILITY"}""",
            PgRequestBuilders.buildQuoteRequest(
                PgMethod.NET_BANKING,
                AppGetPgConfigResponseCategoriesItemId.UTILITY,
                "",
                "",
                150_000L,
            ).toString(),
        )

        assertEquals(
            """{"mode":"settle_now","method":"card","category":"TRAVEL","bin":"411111","last4":"4242","amount":150000,"customerId":"cust-1","accountId":"acct-1","otpRef":"otp-1","expectedFee":1875,"tpin":"123456"}""",
            PgRequestBuilders.buildCreateSettleNowSessionRequest(
                category = AppGetPgConfigResponseCategoriesItemId.TRAVEL,
                bin = "411111",
                last4 = "4242",
                amountPaise = 150_000L,
                customerId = "cust-1",
                accountId = "acct-1",
                otpRef = "otp-1",
                expectedFeePaise = 1875L,
                tpin = "123456",
            ).toString(),
        )

        assertEquals(
            """{"mode":"settle_later","method":"net_banking","category":"UTILITY","amount":150000,"accountId":null,"customerMobile":"9876543210","expectedFee":1500,"tpin":"123456"}""",
            PgRequestBuilders.buildCreateSettleLaterSessionRequest(
                method = PgMethod.NET_BANKING,
                category = AppGetPgConfigResponseCategoriesItemId.UTILITY,
                bin = "",
                last4 = "",
                amountPaise = 150_000L,
                customerMobile = "9876543210",
                expectedFeePaise = 1500L,
                tpin = "123456",
            ).toString(),
        )

        assertEquals(
            """{"verificationId":"ver-1","tpin":"123456"}""",
            AppJson.encodeToString(
                PgRequestBuilders.buildAddAgentAccountRequest("ver-1", "123456"),
            ),
        )

        assertEquals(
            """{"accountId":"acct-1","amount":50000,"expectedCharges":295,"tpin":"123456"}""",
            AppJson.encodeToString(
                PgRequestBuilders.buildCreateSettlementRequest("acct-1", 50_000L, 295L, "123456"),
            ),
        )

        assertEquals(
            """{"purpose":"onboarding"}""",
            PgRequestBuilders.buildSendOnboardingOtpRequest().toString(),
        )
    }

    @Test
    fun urlPolicyAllowsHttpsOnlyAndExtractsReturnParams() {
        assertTrue(PgUrlPolicy.isAllowedHostedUrl("https://pay.example.com/checkout", allowDebugDataUrl = false))
        assertFalse(PgUrlPolicy.isAllowedHostedUrl("http://pay.example.com/checkout", allowDebugDataUrl = false))
        assertFalse(PgUrlPolicy.isAllowedHostedUrl("file:///etc/passwd", allowDebugDataUrl = true))
        assertFalse(PgUrlPolicy.isAllowedHostedUrl("data:text/html,hi", allowDebugDataUrl = false))
        assertTrue(PgUrlPolicy.isAllowedHostedUrl("data:text/html,hi", allowDebugDataUrl = true))

        assertEquals(
            "33333333-3333-4333-8333-333333333301",
            PgUrlPolicy.extractReturnPaymentId("https://portal.example.com/pg/return?id=33333333-3333-4333-8333-333333333301"),
        )
        assertEquals(
            "44444444-4444-4444-8444-444444444401",
            PgUrlPolicy.extractReturnCustomerId("https://portal.v2.localhost:8443/pg/return?customerId=44444444-4444-4444-8444-444444444401"),
        )
        assertEquals(
            "55555555-5555-4555-8555-555555555501",
            PgUrlPolicy.extractReturnTopUpId("https://portal.v2.localhost:8443/pg/return?topUpId=55555555-5555-4555-8555-555555555501"),
        )
        assertTrue(PgUrlPolicy.isReturnUrl("https://portal.v2.localhost:8443/pg/return?customerId=cust-1"))
        assertFalse(PgUrlPolicy.isReturnUrl("http://portal.v2.localhost:8443/pg/return?customerId=cust-1"))
        assertFalse(PgUrlPolicy.isReturnUrl("https://portal.example.com/other?next=/pg/return&customerId=123"))
        assertFalse(PgUrlPolicy.isReturnUrl("https://portal.example.com/pg/return/extra?customerId=123"))
        assertNull(PgUrlPolicy.extractReturnPaymentId("https://portal.example.com/other?id=123"))
        assertNull(PgUrlPolicy.extractReturnCustomerId("http://portal.example.com/pg/return?customerId=123"))
        assertNull(PgUrlPolicy.extractReturnCustomerId("https://portal.example.com/other?next=/pg/return&customerId=123"))
        assertNull(PgUrlPolicy.extractReturnTopUpId("http://portal.example.com/pg/return?topUpId=123"))
    }
}
