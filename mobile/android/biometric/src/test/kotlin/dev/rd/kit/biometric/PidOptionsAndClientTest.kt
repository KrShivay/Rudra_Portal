package dev.rd.kit.biometric

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Intent
import androidx.activity.result.ActivityResult
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class PidOptionsAndClientTest {
    private val deviceXml = """<DeviceInfo dpId="MANTRA.L1" rdsId="MANTRA.AND.001" rdsVer="2.0.1" mi="MFS110" dc="dc-1"/>"""
    private val pidXml = """
        <PidData>
          <Resp errCode="0" qScore="81"/>
          $deviceXml
          <Skey ci="20281231">key</Skey>
          <Hmac>hmac</Hmac>
          <Data type="X">data</Data>
        </PidData>
    """.trimIndent()

    @Test
    fun buildsEscapedPidOptionsXml() {
        val xml = PidOptionsBuilder.buildXml(
            PidOptionsRequest(
                fCount = 1,
                fType = 2,
                timeoutMs = 15_000,
                env = "PP",
                wadh = "abc&def\"<>",
            ),
        )
        assertTrue(xml.contains("fCount=\"1\""))
        assertTrue(xml.contains("fType=\"2\""))
        assertTrue(xml.contains("timeout=\"15000\""))
        assertTrue(xml.contains("env=\"PP\""))
        assertTrue("Unexpected XML: $xml", xml.contains("wadh='abc&amp;def\"&lt;&gt;'"))
        assertTrue(xml.contains("posh=\"UNKNOWN\""))
    }

    @Test
    fun registryResolvesKnownDevicesAndPlayLinks() {
        val mantra = RdDeviceRegistry.byId("mantra-l1")
        assertNotNull(mantra)
        assertEquals(SecurityLevel.L1, mantra?.level)
        assertEquals("https://play.google.com/store/apps/details?id=com.mantra.mfs110.rdservice", mantra?.playStoreUrl)
        assertEquals("startek-l1", RdDeviceRegistry.matchByInfo("RD service for L1 provided by Access Computech")?.id)
        assertEquals("tatvik", RdDeviceRegistry.matchByInfo("Tatvik TMF20")?.id)
        assertEquals("secugen", RdDeviceRegistry.matchByInfo("SecuGen RD")?.id)
    }

    @Test
    fun intentClientEmitsGuidedStatesAndCaptures() = runTest {
        val states = mutableListOf<BiometricCaptureState>()
        val requests = mutableListOf<Intent>()
        val client = IntentBiometricClient(
            launch = { intent ->
                requests += intent
                val data = if (requests.size == 1) {
                    Intent().putExtra(IntentBiometricClient.EXTRA_RD_SERVICE_INFO, """<RDService status="READY" info="Mantra MFS110"/>""")
                        .putExtra(IntentBiometricClient.EXTRA_DEVICE_INFO, deviceXml)
                } else {
                    Intent().putExtra(IntentBiometricClient.EXTRA_PID_DATA, pidXml)
                }
                ActivityResult(Activity.RESULT_OK, data)
            },
            installedDevices = { listOfNotNull(RdDeviceRegistry.byId("mantra-l1")) },
        )

        val finalState = client.capture(
            BiometricCaptureConfig(requiredLevel = SecurityLevel.L1),
            onState = { states += it },
        )

        assertTrue(finalState is BiometricCaptureState.Captured)
        assertTrue(states.any { it is BiometricCaptureState.Checking })
        assertTrue(states.any { it is BiometricCaptureState.Ready })
        assertTrue(states.any { it is BiometricCaptureState.Capturing })
        assertEquals(
            listOf(RdServiceDiscovery.ACTION_INFO, RdServiceDiscovery.ACTION_CAPTURE),
            requests.map { it.action },
        )
    }

    @Test
    fun intentClientRejectsL0WhenL1RequiredAndHandlesMissingApp() = runTest {
        val client = IntentBiometricClient(
            launch = { throw ActivityNotFoundException() },
            installedDevices = { listOfNotNull(RdDeviceRegistry.byId("mantra-l0")) },
        )
        val outcome = client.capture(BiometricCaptureConfig(requiredLevel = SecurityLevel.L1))
        assertTrue(outcome is BiometricCaptureState.Failed)

        val missingClient = IntentBiometricClient(
            launch = { throw ActivityNotFoundException() },
            installedDevices = { emptyList() },
        )
        val missingOutcome = missingClient.capture(BiometricCaptureConfig(requiredLevel = SecurityLevel.L1))
        assertTrue(missingOutcome is BiometricCaptureState.NoRdApp)
    }
}
