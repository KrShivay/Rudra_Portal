package dev.rd.onboarding

import dev.rd.onboarding.flow.Validators
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ValidatorsTest {
    @Test fun validatesMobileAndPan() {
        assertTrue(Validators.isMobile("9876543210"))
        assertFalse(Validators.isMobile("5876543210"))
        assertFalse(Validators.isMobile("919876543210"))
        assertFalse(Validators.isMobile("987654321"))
        assertTrue(Validators.isPan("ABCDE1234F"))
        assertFalse(Validators.isPan("ABCD12345F"))
        assertFalse(Validators.isPan("abcde1234f"))
        assertEquals("ABCDE1234F", Validators.panInput("abcde1234f"))
    }

    @Test fun validatesEmailAndAsciiOnlyOtp() {
        assertTrue(Validators.isEmail("agent+demo@example.test"))
        assertFalse(Validators.isEmail("agent@example"))
        assertFalse(Validators.isEmail("${"a".repeat(46)}@a.co"))
        assertTrue(Validators.isOtp("012345"))
        assertFalse(Validators.isOtp("12345"))
        assertFalse(Validators.isOtp("12345x"))
        assertFalse(Validators.isOtp("१२३४५६"))
    }

    @Test fun validatesAadhaarWithVerhoeffChecksum() {
        assertTrue(Validators.isAadhaar("234567890124"))
        assertFalse(Validators.isAadhaar("234567890123"))
        assertFalse(Validators.isAadhaar("23456789012"))
        assertFalse(Validators.isAadhaar("23456789012a"))
    }

    @Test fun validatesIfscGstinAccountAndPincode() {
        assertTrue(Validators.isIfsc("SBIN0000001"))
        assertFalse(Validators.isIfsc("SBIN1000001"))
        assertFalse(Validators.isIfsc("sbin0000001"))
        assertTrue(Validators.isGstin("07ABCDE1234F1Z5"))
        assertFalse(Validators.isGstin("07ABCDE1234F1X5"))
        assertTrue(Validators.isAccount("12345678901"))
        assertFalse(Validators.isAccount("1234"))
        assertTrue(Validators.isPincode("110001"))
        assertFalse(Validators.isPincode("010001"))
    }

    @Test fun detectsNormalizesAndValidatesResumeIdentifier() {
        assertEquals(Validators.IdentifierKind.MOBILE, Validators.detectIdentifier("9876543210"))
        assertEquals(Validators.IdentifierKind.PAN, Validators.detectIdentifier("abcde1234f"))
        assertEquals("9876543210", Validators.normalizeIdentifier(" 9876543210 "))
        assertEquals("ABCDE1234F", Validators.normalizeIdentifier(" abcde1234f "))
        assertEquals("ABCDE1234F", Validators.identifierInput("abcde-1234f"))

        assertEquals(Validators.IdentifierKind.MOBILE, Validators.detectIdentifierHint("5876543210"))
        assertEquals(Validators.IdentifierKind.PAN, Validators.detectIdentifierHint("ABCD12345F"))
        assertEquals(null, Validators.detectIdentifierHint("98765ABCDE"))
        assertEquals(null, Validators.normalizeIdentifier("5876543210"))
        assertEquals(null, Validators.normalizeIdentifier("ABCD12345F"))
        assertEquals(null, Validators.normalizeIdentifier(""))
    }

    @Test fun validatesManualRegionAndManualAddress() {
        assertTrue(Validators.isManualRegion("Pune"))
        assertTrue(Validators.isManualRegion("Haveli (Rural)"))
        assertTrue(Validators.isManualRegion("St. Mary's-East"))
        assertFalse(Validators.isManualRegion("A"))
        assertFalse(Validators.isManualRegion("Pune 123"))
        assertFalse(Validators.isManualRegion("A".repeat(81)))

        val validManual = dev.rd.onboarding.flow.Address(
            line1 = "1 Main St",
            pincode = "411001",
            state = "Maharashtra",
            district = "Pune",
            tehsil = "Haveli",
            entryMode = dev.rd.onboarding.flow.AddressEntryMode.MANUAL,
        )
        assertTrue(Validators.isAddress(validManual))
        assertFalse(Validators.isAddress(validManual.copy(state = "NotAState")))
        assertFalse(Validators.isAddress(validManual.copy(district = "1")))
    }

    @Test fun validatesDobMinimumAgeInKolkataAndPersonalEducationRequired() {
        // 2026-12-03T10:00:00Z -> 2026-12-03 15:30 IST
        val now = 1_796_292_000_000L
        assertTrue(Validators.isDob("2008-12-03", minAgeYears = 18, nowMillis = now))
        assertTrue(Validators.isDob("1990-01-01", minAgeYears = 18, nowMillis = now))
        assertFalse(Validators.isDob("2008-12-04", minAgeYears = 18, nowMillis = now))
        assertFalse(Validators.isDob("2027-01-01", minAgeYears = 18, nowMillis = now))
        assertFalse(Validators.isDob("2001-02-29", minAgeYears = 18, nowMillis = now))

        val valid = dev.rd.onboarding.flow.PersonalDetails(
            name = "Sample Agent",
            dob = "1990-01-01",
            email = "agent@example.test",
            education = "Graduate",
        )
        assertTrue(Validators.isPersonal(valid))
        assertFalse(Validators.isPersonal(valid.copy(education = null)))
        assertFalse(Validators.isPersonal(valid.copy(education = "  ")))
        assertFalse(Validators.isPersonal(valid.copy(education = "स्नातक")))
        assertFalse(Validators.isPersonal(valid.copy(dob = "2020-01-01")))
    }
}
