package dev.rd.kit.core.config

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class SampleRoundTripTest {
    @Test
    fun allSamplesRoundTripCleanly() {
        val sampleFiles = ContractTestSupport.samplesDir().listFiles { f -> f.extension == "json" }.orEmpty()
        assertTrue(sampleFiles.isNotEmpty())
        for (file in sampleFiles) {
            val original = SdkConfigJson.decodeFromString(SdkConfig.serializer(), file.readText())
            val encoded = SdkConfigJson.encodeToString(SdkConfig.serializer(), original)
            val redecoded = SdkConfigJson.decodeFromString(SdkConfig.serializer(), encoded)
            assertEquals("Round-trip mismatch for ${file.name}", original, redecoded)
        }
    }
}
