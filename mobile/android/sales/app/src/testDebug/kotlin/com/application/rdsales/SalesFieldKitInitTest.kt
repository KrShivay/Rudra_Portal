package com.application.rdsales

import dev.rd.kit.core.FieldKit
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment

@RunWith(RobolectricTestRunner::class)
class SalesFieldKitInitTest {
    @Test
    fun salesGraphInitInitializesFieldKitForCaptureActivity() {
        val app = RuntimeEnvironment.getApplication()
        SalesGraph.init(app)
        assertTrue(
            "FieldKit must be initialized by SalesGraph.init so CaptureActivity/KitRoot does not crash",
            FieldKit.isInitialized,
        )
        SalesGraph.setLanguage("hi")
        assertEquals("hi", FieldKit.strings.currentLocale.value)
        assertEquals("फ़ोटो लें", FieldKit.strings.resolve("sdk.camera.takePhoto", "Take photo"))
        SalesGraph.setLanguage("en")
        assertEquals("en", FieldKit.strings.currentLocale.value)
    }
}
