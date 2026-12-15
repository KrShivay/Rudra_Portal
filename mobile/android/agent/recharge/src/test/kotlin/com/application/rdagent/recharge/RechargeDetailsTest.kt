package com.application.rdagent.recharge

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class RechargeDetailsTest {

    @Test
    fun prepaidDetailsWithPlanIdMatchesWebJson() {
        val (errors, prepared) = RechargeValidation.validate(
            kind = RechargeKind.PREPAID,
            number = "9876543210",
            operatorCode = "JIO",
            circleCode = "DEL",
            amountInput = "299.00",
            planId = "plan-299",
        )
        assertTrue(!errors.hasErrors)
        assertNotNull(prepared)
        assertEquals(29900L, prepared!!.amountPaise)
        val expected = Json.parseToJsonElement(
            """{"kind":"prepaid","operatorCode":"JIO","number":"9876543210","circleCode":"DEL","planId":"plan-299"}""",
        ).jsonObject
        assertEquals(expected, prepared.details)
    }

    @Test
    fun prepaidRequiresPlanId() {
        val (errors, prepared) = RechargeValidation.validate(
            kind = RechargeKind.PREPAID,
            number = "9876543210",
            operatorCode = "AIRTEL",
            circleCode = "MUM",
            amountInput = "199.50",
            planId = null,
        )
        assertTrue(errors.hasErrors)
        assertNull(prepared)
        assertEquals(RechargeStrings.en.planRequired, errors.amount)
    }

    @Test
    fun ottDetailsMatchesWebJson() {
        val (errors, prepared) = RechargeValidation.validate(
            kind = RechargeKind.OTT,
            number = "9876543210",
            operatorCode = "HOTSTAR",
            circleCode = "",
            amountInput = "499.00",
            email = "agent@example.com",
            planId = "ott-499",
        )
        assertTrue(!errors.hasErrors)
        assertNotNull(prepared)
        assertEquals(49900L, prepared!!.amountPaise)
        val expected = Json.parseToJsonElement(
            """{"kind":"ott","operatorCode":"HOTSTAR","number":"9876543210","email":"agent@example.com","planId":"ott-499"}""",
        ).jsonObject
        assertEquals(expected, prepared.details)
    }

    @Test
    fun ottRejectsInvalidEmailAndMissingPlan() {
        val (errors, prepared) = RechargeValidation.validate(
            kind = RechargeKind.OTT,
            number = "9876543210",
            operatorCode = "HOTSTAR",
            circleCode = "",
            amountInput = "499.00",
            email = "not-an-email",
            planId = null,
        )
        assertTrue(errors.hasErrors)
        assertNull(prepared)
        assertEquals(RechargeStrings.en.emailInvalid, errors.email)
        assertEquals(RechargeStrings.en.planRequired, errors.amount)
    }

    @Test
    fun dthValidatesOperatorMinMaxBounds() {
        val (belowMin, p1) = RechargeValidation.validate(
            kind = RechargeKind.DTH,
            number = "TATA123456",
            operatorCode = "DISH_TV",
            circleCode = "",
            amountInput = "100",
            minAmountPaise = 15000L,
            maxAmountPaise = 999900L,
        )
        assertNull(p1)
        assertNotNull(belowMin.amount)

        val (withinBounds, p2) = RechargeValidation.validate(
            kind = RechargeKind.DTH,
            number = "TATA123456",
            operatorCode = "DISH_TV",
            circleCode = "",
            amountInput = "150",
            minAmountPaise = 15000L,
            maxAmountPaise = 999900L,
        )
        assertTrue(!withinBounds.hasErrors)
        assertEquals(15000L, p2!!.amountPaise)
    }

    @Test
    fun postpaidDetailsOmitsCircleAndPlanId() {
        val (errors, prepared) = RechargeValidation.validate(
            kind = RechargeKind.POSTPAID,
            number = "9123456789",
            operatorCode = "VI",
            circleCode = "DEL",
            amountInput = "499",
            planId = "ignored",
        )
        assertTrue(!errors.hasErrors)
        assertEquals(49900L, prepared!!.amountPaise)
        val expected = Json.parseToJsonElement(
            """{"kind":"postpaid","operatorCode":"VI","number":"9123456789"}""",
        ).jsonObject
        assertEquals(expected, prepared.details)
    }

    @Test
    fun dthDetailsMatchesWebJson() {
        val (errors, prepared) = RechargeValidation.validate(
            kind = RechargeKind.DTH,
            number = "TATA123456",
            operatorCode = "TATA_PLAY",
            circleCode = "DEL",
            amountInput = "350.25",
            planId = "ignored",
        )
        assertTrue(!errors.hasErrors)
        assertEquals(35025L, prepared!!.amountPaise)
        val expected = Json.parseToJsonElement(
            """{"kind":"dth","operatorCode":"TATA_PLAY","number":"TATA123456"}""",
        ).jsonObject
        assertEquals(expected, prepared.details)
    }

    @Test
    fun validationRejectsBadInputsPerWebRules() {
        val (badMobile, p1) = RechargeValidation.validate(
            RechargeKind.PREPAID, "5876543210", "", "", "0",
        )
        assertNull(p1)
        assertNotNull(badMobile.number)
        assertNotNull(badMobile.operatorCode)
        assertNotNull(badMobile.circleCode)
        assertNotNull(badMobile.amount)

        val (badDth, p2) = RechargeValidation.validate(
            RechargeKind.DTH, "123", "TATA_PLAY", "", "100.123",
        )
        assertNull(p2)
        assertNotNull(badDth.number)
        assertNull(badDth.circleCode)
        assertNotNull(badDth.amount)
    }
}
