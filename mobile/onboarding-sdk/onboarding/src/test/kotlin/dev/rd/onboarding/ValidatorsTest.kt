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
}
