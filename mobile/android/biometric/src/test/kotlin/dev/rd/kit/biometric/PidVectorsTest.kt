package dev.rd.kit.biometric

import java.io.File
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@Serializable
private data class PidVectorsFile(
    val rdServiceInfo: List<RdServiceInfoVector>,
    val deviceInfo: List<DeviceInfoVector>,
    val pidData: List<PidDataVector>,
)

@Serializable
private data class RdServiceInfoVector(
    val id: String,
    val xml: String,
    val expectedStatus: String? = null,
    val expectedDeviceId: String? = null,
)

@Serializable
private data class DeviceInfoExpected(
    val dpId: String,
    val rdsId: String,
    val rdsVer: String? = null,
    val mi: String,
    val mc: String? = null,
    val dc: String,
)

@Serializable
private data class DeviceInfoVector(
    val id: String,
    val xml: String,
    val valid: Boolean,
    val expected: DeviceInfoExpected? = null,
)

@Serializable
private data class PidDataExpected(
    val qScore: Int? = null,
    val nmPoints: Int? = null,
    val fCount: Int? = null,
    val dpId: String,
    val rdsId: String,
    val mi: String,
    val dc: String,
    val hasSkey: Boolean,
    val hasHmac: Boolean,
    val hasData: Boolean,
)

@Serializable
private data class PidDataVector(
    val id: String,
    val deviceId: String,
    val minQuality: Int,
    val xml: String,
    val outcome: String,
    val expectedQScore: Int? = null,
    val expectedErrCode: String? = null,
    val expectedErrInfo: String? = null,
    val expected: PidDataExpected? = null,
)

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class PidVectorsTest {
    private val json = Json { ignoreUnknownKeys = true }

    private fun loadVectors(): PidVectorsFile {
        val dir = System.getProperty("biometricVectorsDir")
            ?: error("biometricVectorsDir system property is not set")
        val file = File(dir, "pid-vectors.json")
        return json.decodeFromString(PidVectorsFile.serializer(), file.readText())
    }

    @Test
    fun allRdServiceInfoVectorsPass() {
        val vectors = loadVectors().rdServiceInfo
        assertTrue(vectors.isNotEmpty())
        for (vec in vectors) {
            val parsed = PidXmlParser.parseRdServiceInfo(vec.xml)
            if (vec.expectedStatus == null) {
                assertNull("Expected null for ${vec.id}", parsed)
            } else {
                assertNotNull("Expected parsed RDService for ${vec.id}", parsed)
                assertEquals("Status mismatch for ${vec.id}", vec.expectedStatus, parsed?.status)
                assertEquals("Device mismatch for ${vec.id}", vec.expectedDeviceId, parsed?.matchedDevice?.id)
            }
        }
    }

    @Test
    fun allDeviceInfoVectorsPass() {
        val vectors = loadVectors().deviceInfo
        assertTrue(vectors.isNotEmpty())
        for (vec in vectors) {
            val parsed = PidXmlParser.parseDeviceInfo(vec.xml)
            if (!vec.valid) {
                assertNull("Expected null for ${vec.id}", parsed)
            } else {
                val expected = requireNotNull(vec.expected)
                assertEquals(
                    "DeviceInfo mismatch for ${vec.id}",
                    ParsedDeviceInfo(
                        dpId = expected.dpId,
                        rdsId = expected.rdsId,
                        rdsVer = expected.rdsVer,
                        mi = expected.mi,
                        mc = expected.mc,
                        dc = expected.dc,
                    ),
                    parsed,
                )
            }
        }
    }

    @Test
    fun allPidDataVectorsPass() {
        val vectors = loadVectors().pidData
        assertTrue(vectors.isNotEmpty())
        for (vec in vectors) {
            val result = PidXmlParser.parsePidData(vec.xml, minQuality = vec.minQuality)
            when (vec.outcome) {
                "SUCCESS" -> {
                    assertTrue("Expected Success for ${vec.id} but got $result", result is PidParseOutcome.Success)
                    val data = (result as PidParseOutcome.Success).data
                    val expected = vec.expected
                    if (expected != null) {
                        assertEquals("qScore for ${vec.id}", expected.qScore, data.qScore)
                        assertEquals("nmPoints for ${vec.id}", expected.nmPoints, data.nmPoints)
                        assertEquals("fCount for ${vec.id}", expected.fCount, data.fCount)
                        assertEquals("dpId for ${vec.id}", expected.dpId, data.deviceInfo.dpId)
                        assertEquals("rdsId for ${vec.id}", expected.rdsId, data.deviceInfo.rdsId)
                        assertEquals("mi for ${vec.id}", expected.mi, data.deviceInfo.mi)
                        assertEquals("dc for ${vec.id}", expected.dc, data.deviceInfo.dc)
                        assertEquals("hasSkey for ${vec.id}", expected.hasSkey, data.hasSkey)
                        assertEquals("hasHmac for ${vec.id}", expected.hasHmac, data.hasHmac)
                        assertEquals("hasData for ${vec.id}", expected.hasData, data.hasData)
                    }
                    assertTrue(
                        "toString must redact pidData for ${vec.id}",
                        data.toString().contains("<redacted>"),
                    )
                }
                "POOR_QUALITY" -> {
                    assertTrue("Expected PoorQuality for ${vec.id} but got $result", result is PidParseOutcome.PoorQuality)
                    if (vec.expectedQScore != null) {
                        assertEquals(vec.expectedQScore, (result as PidParseOutcome.PoorQuality).qScore)
                    }
                }
                "CAPTURE_TIMEOUT" -> {
                    assertTrue("Expected Timeout for ${vec.id} but got $result", result is PidParseOutcome.Timeout)
                    if (vec.expectedErrCode != null) {
                        assertEquals(vec.expectedErrCode, (result as PidParseOutcome.Timeout).errCode)
                    }
                }
                "RD_NOT_READY" -> {
                    assertTrue("Expected RdNotReady for ${vec.id} but got $result", result is PidParseOutcome.RdNotReady)
                    if (vec.expectedErrCode != null) {
                        assertEquals(vec.expectedErrCode, (result as PidParseOutcome.RdNotReady).errCode)
                    }
                }
                "CAPTURE_FAILED" -> {
                    if (vec.expectedErrCode != null) {
                        assertTrue("Expected Failed for ${vec.id} but got $result", result is PidParseOutcome.Failed)
                        val failed = result as PidParseOutcome.Failed
                        assertEquals("errCode for ${vec.id}", vec.expectedErrCode, failed.errCode)
                        assertEquals("errInfo for ${vec.id}", vec.expectedErrInfo, failed.errInfo)
                    } else {
                        assertTrue(
                            "Expected Failed or Malformed for ${vec.id} but got $result",
                            result is PidParseOutcome.Failed || result is PidParseOutcome.Malformed,
                        )
                    }
                }
                else -> error("Unknown outcome ${vec.outcome}")
            }
        }
    }
}
