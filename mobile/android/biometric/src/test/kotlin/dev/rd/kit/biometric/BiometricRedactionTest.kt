package dev.rd.kit.biometric

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class BiometricRedactionTest {

    private val secretPid = "<PidData>SECRET-PID-BLOB-12345</PidData>"
    private val device = ParsedDeviceInfo(dpId = "DP", rdsId = "RDS", rdsVer = "1", mi = "MI", mc = "MC", dc = "DC")

    @Test
    fun capturedStateNeverPrintsPidData() {
        val data = PidDataSuccess(secretPid, 80, 30, 1, device, hasSkey = true, hasHmac = true, hasData = true)
        val spec = RdDeviceRegistry.devices.first()
        listOf(
            data.toString(),
            PidParseOutcome.Success(data).toString(),
            BiometricCaptureState.Captured(spec, data).toString(),
            PidOptionsCaptureResult.Captured(secretPid).toString(),
        ).forEach {
            assertFalse("PID leaked: $it", it.contains("SECRET-PID-BLOB"))
            assertTrue(it.contains("redacted"))
        }
    }
}
