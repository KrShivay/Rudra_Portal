package com.application.rdagent.registration

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Before
import org.junit.Test

class RegistrationLinksTest {
    @Before fun reset() = RegistrationRedirects.reset()

    @Test fun acceptsOnlyTheTwoRegistrationForms() {
        assertEquals(RegistrationLink(null), RegistrationLinks.parse("rd://registration"))
        assertEquals(RegistrationLink("example_bank"), RegistrationLinks.parse("rd://registration/example_bank"))
        assertEquals("rd://registration/a-1_b", RegistrationLinks.parse("rd://registration/a-1_b")?.raw)
        assertEquals(RegistrationLink("a" + "b".repeat(63)), RegistrationLinks.parse("rd://registration/a" + "b".repeat(63)))
    }

    @Test fun ignoresEverythingElse() {
        listOf(
            null, "", "/registration", "/registration/example_bank", "rd://registration/", "rd://registration/Example",
            "rd://registration/1abc", "rd://registration/-a", "rd://registration/a" + "b".repeat(64),
            "rd://registration?x=1", "rd://registration/example_bank?x=1", "rd://registration/example_bank#f",
            "rd://registration/example%5Fbank", "rd://registration/a/b", "rd://registration/../x", "RD://registration",
            "rd://Registration", "rd://registrations", "https://registration", "rd://registration\n", " rd://registration",
            "rd://home", "rd://registration/example_bank/extra",
        ).forEach { assertNull("should ignore: $it", RegistrationLinks.parse(it)) }
    }

    @Test fun serverRedirectOpensOncePerTargetPerSession() {
        assertNotNull(RegistrationRedirects.claim("rd://registration/example_bank"))
        assertNull(RegistrationRedirects.claim("rd://registration/example_bank"))
        assertNotNull(RegistrationRedirects.claim("rd://registration"))
        assertNull(RegistrationRedirects.claim("https://evil.example/registration"))
        RegistrationRedirects.reset()
        assertNotNull(RegistrationRedirects.claim("rd://registration/example_bank"))
    }

    @Test fun anOpenedLinkBlocksALaterServerRedirectToIt() {
        RegistrationRedirects.markOpened(RegistrationLink("example_bank"))
        assertNull(RegistrationRedirects.claim("rd://registration/example_bank"))
    }
}
