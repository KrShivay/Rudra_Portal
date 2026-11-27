package dev.rd.onboarding

import java.io.File
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ManifestTest {
    private val manifest get() = File("src/main/AndroidManifest.xml").readText()

    @Test fun libraryManifestDoesNotConfigureNetworkOrBackupPolicy() {
        val text = manifest
        assertFalse(text.contains("networkSecurityConfig"))
        assertFalse(text.contains("usesCleartextTraffic"))
        assertFalse(text.contains("allowBackup"))
        assertFalse(text.contains("dataExtractionRules"))
        assertTrue(text.contains("android:exported=\"false\""))
    }
}
