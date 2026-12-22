package com.application.rdagent.common.legal

import com.application.rdagent.common.net.FakeAppTransport
import dev.rd.kit.core.http.RawHttpResponse
import kotlinx.coroutines.test.runTest
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class LegalBrandTest {
    @After
    fun resetBrand() {
        LegalBrand.resetToDefault()
    }

    @Test
    fun bundledFallbackConstantsAreUsedByDefault() {
        assertEquals("RudraPay", LegalBrand.name)
        assertEquals("रुद्रपे", LegalBrand.name("hi"))
        assertEquals("RudraPay Fintech Pvt.Ltd", LegalBrand.legalName)
        assertEquals("+911244010100", LegalBrand.phone)
        assertEquals("support@rudrapay.example", LegalBrand.supportEmail)
        assertEquals("care@rudrapay.example", LegalBrand.paymentsEmail)
        assertEquals("servicehead@rudrapay.example", LegalBrand.paymentsEscalationEmail)
        assertEquals("queries@rudrapay.example", LegalBrand.walletEmail)
        assertEquals("grievanceofficer@rudrapay.example", LegalBrand.grievanceEmail)
        assertEquals("Mon-Sat, 9:00 AM - 7:00 PM IST", LegalBrand.supportHours("en"))
        assertEquals("सोम-शनि, सुबह 9:00 - शाम 7:00 IST", LegalBrand.supportHours("hi"))
    }

    @Test
    fun refreshUpdatesLegalBrandAndLegalSectionsDynamically() = runTest {
        val transport = FakeAppTransport { req ->
            assertFalse(req.requiresAuth)
            assertEquals(LegalBrand.PORTAL_BRAND_PATH, req.path)
            RawHttpResponse(
                status = 200,
                body = """
                    {
                      "palette": "emerald-green",
                      "app": {
                        "name": "SahayogPay",
                        "appName": { "en": "SahayogPay", "hi": "सहयोगपे" },
                        "legalName": "Sahayog Fintech Pvt Ltd",
                        "address": { "en": "Plot 42, Jaipur", "hi": "प्लॉट 42, जयपुर" },
                        "support": {
                          "phone": "+911412345678",
                          "email": "help@sahayog.example",
                          "hours": { "en": "Daily 8 AM - 8 PM", "hi": "प्रतिदिन 8 AM - 8 PM" },
                          "paymentsEmail": "pay@sahayog.example",
                          "paymentsEscalationEmail": "esc@sahayog.example",
                          "walletEmail": "wallet@sahayog.example",
                          "grievanceEmail": "grievance@sahayog.example"
                        },
                        "urls": {
                          "privacyPolicyUrl": "https://sahayog.example/privacy"
                        }
                      }
                    }
                """.trimIndent().toByteArray(Charsets.UTF_8),
                etag = "\"v1\"",
                requestId = "req-1",
                durationMs = 0,
            )
        }

        val updated = LegalBrand.refresh(transport)
        assertEquals("SahayogPay", updated.name.en)
        assertEquals("सहयोगपे", LegalBrand.name("hi"))
        assertEquals("Sahayog Fintech Pvt Ltd", LegalBrand.legalName)
        assertEquals("Plot 42, Jaipur", LegalBrand.address("en"))
        assertEquals("प्लॉट 42, जयपुर", LegalBrand.address("hi"))
        assertEquals("+911412345678", LegalBrand.phone)
        assertEquals("help@sahayog.example", LegalBrand.supportEmail)
        assertEquals("https://sahayog.example/privacy", LegalBrand.urls.privacyPolicyUrl)
        assertTrue(
            LegalDocument.TERMS.sections().first().paragraphs.first().contains("Sahayog Fintech Pvt Ltd"),
        )
    }

    @Test
    fun refreshFallsBackToBundledDefaultsOn404OrNetworkError() = runTest {
        val okTransport = FakeAppTransport {
            RawHttpResponse(
                status = 200,
                body = """{"app":{"legalName":"Temp Corp"}}""".toByteArray(Charsets.UTF_8),
                etag = null,
                requestId = "req-2",
                durationMs = 0,
            )
        }
        LegalBrand.refresh(okTransport)
        assertEquals("Temp Corp", LegalBrand.legalName)

        val notFoundTransport = FakeAppTransport {
            RawHttpResponse(
                status = 404,
                body = ByteArray(0),
                etag = null,
                requestId = "req-3",
                durationMs = 0,
            )
        }
        LegalBrand.refresh(notFoundTransport)
        assertEquals("RudraPay Fintech Pvt.Ltd", LegalBrand.legalName)

        val failingTransport = FakeAppTransport { throw IllegalStateException("offline") }
        val fallback = LegalBrand.refresh(failingTransport)
        assertEquals("RudraPay Fintech Pvt.Ltd", fallback.legalName)
        assertEquals("RudraPay", LegalBrand.name)
    }
}
