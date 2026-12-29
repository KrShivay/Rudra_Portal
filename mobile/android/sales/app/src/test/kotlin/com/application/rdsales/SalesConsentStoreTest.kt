package com.application.rdsales

import java.nio.file.Files
import org.junit.After
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class SalesConsentStoreTest {
    private val dir = Files.createTempDirectory("sales-consent-test").toFile()

    @After
    fun tearDown() {
        dir.deleteRecursively()
    }

    @Test
    fun shownOncePerEmployeeAndShownAgainForNewVersion() {
        val store = testSecureStore(dir)
        val v1 = EmployeeConsentStore(store, currentVersion = "1")

        assertFalse(v1.hasSeenCurrentVersion("emp-1"))
        assertFalse(v1.hasSeenCurrentVersion("emp-2"))

        v1.markSeen("emp-1")
        assertTrue(v1.hasSeenCurrentVersion("emp-1"))
        assertFalse(v1.hasSeenCurrentVersion("emp-2"))

        // Re-reading from disk with the same version stays seen.
        val v1Reloaded = EmployeeConsentStore(testSecureStore(dir), currentVersion = "1")
        assertTrue(v1Reloaded.hasSeenCurrentVersion("emp-1"))

        // Bumping notice version requires showing the notice again.
        val v2 = EmployeeConsentStore(testSecureStore(dir), currentVersion = "2")
        assertFalse(v2.hasSeenCurrentVersion("emp-1"))
        v2.markSeen("emp-1")
        assertTrue(v2.hasSeenCurrentVersion("emp-1"))
    }
}
