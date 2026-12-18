package com.application.rdagent.aeps

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Intent
import androidx.activity.result.ActivityResult
import com.application.rdagent.common.aeps.RdCaptureOutcome
import com.application.rdagent.common.aeps.RdDeviceInfo
import com.application.rdagent.common.aeps.RdDeviceProfile
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class IntentRdCaptureProviderTest {
    private val profile = RdDeviceProfile.MANTRA_L1
    private val deviceXml = """<DeviceInfo dpId="provider" rdsId="service" mi="model" dc="device"/>"""
    private val pidXml = """
        <PidData>
          <Resp errCode="0" qScore="81"/>
          $deviceXml
          <Skey ci="20261231">key</Skey>
          <Hmac>hmac</Hmac>
          <Data type="X">data</Data>
        </PidData>
    """.trimIndent()

    @Test
    fun parsesDeviceInfoAndSuccessfulPid() {
        assertEquals(
            RdDeviceAttributes("provider", "service", "model", "device"),
            IntentRdCaptureProvider.parseDeviceInfo(deviceXml),
        )
        val outcome = IntentRdCaptureProvider.parsePidData(pidXml, profile) as RdCaptureOutcome.Success
        assertEquals(RdDeviceInfo("provider", "service", "model", "device", profile, 81), outcome.result.deviceInfo)
        assertEquals(pidXml, outcome.result.pidData)
    }

    @Test
    fun reportsErrorFromNonzeroResponse() {
        val xml = """<PidData><Resp errCode="700" errInfo="Scanner &amp; cable unavailable"/></PidData>"""
        assertEquals(
            RdCaptureOutcome.Failed("Scanner & cable unavailable"),
            IntentRdCaptureProvider.parsePidData(xml, profile),
        )
    }

    @Test
    fun rejectsMalformedResults() {
        assertNull(IntentRdCaptureProvider.parseDeviceInfo("<DeviceInfo"))
        for (xml in listOf(
            pidXml.removeSuffix("</PidData>"),
            pidXml.replace("errCode=\"0\"", "errCode=\"invalid\""),
            pidXml.replace(deviceXml, """<DeviceInfo dpId="provider"/>"""),
            "<!DOCTYPE PidData>$pidXml",
        )) {
            assertEquals(
                RdCaptureOutcome.Failed(AepsStrings.rdInvalidCapture),
                IntentRdCaptureProvider.parsePidData(xml, profile),
            )
        }
    }

    @Test
    fun sendsInfoThenCaptureToSelectedPackage() = runTest {
        val requests = mutableListOf<Intent>()
        val provider = IntentRdCaptureProvider { intent ->
            requests += intent
            val response = if (requests.size == 1) {
                Intent().putExtra("RD_SERVICE_INFO", """<RDService status="READY"/>""")
                    .putExtra("DEVICE_INFO", deviceXml)
            } else {
                Intent().putExtra("PID_DATA", pidXml)
            }
            ActivityResult(Activity.RESULT_OK, response)
        }

        assertTrue(provider.capture(profile, wadh = "abc&def") is RdCaptureOutcome.Success)
        assertEquals(
            listOf("in.gov.uidai.rdservice.fp.INFO", "in.gov.uidai.rdservice.fp.CAPTURE"),
            requests.map { it.action },
        )
        assertTrue(requests.all { it.`package` == profile.packageName })
        val options = requests.last().getStringExtra("PID_OPTIONS").orEmpty()
        assertTrue(options.contains("wadh=\"abc&amp;def\""))
        assertTrue(options.contains("timeout=\"10000\""))
        assertTrue(options.contains("posh=\"UNKNOWN\""))
    }

    @Test
    fun returnsCancelledWhenUserBacksOutAndNamesMissingApp() = runTest {
        val cancelled = IntentRdCaptureProvider { ActivityResult(Activity.RESULT_CANCELED, null) }
        assertEquals(RdCaptureOutcome.Cancelled, cancelled.capture(profile))
        val missing = IntentRdCaptureProvider { throw ActivityNotFoundException() }
        assertEquals(
            RdCaptureOutcome.Failed("Install Mantra L1 RDService to capture fingerprints."),
            missing.capture(profile),
        )
    }

    @Test
    fun returnsHindiRdErrorsWhenLanguageIsHindi() = runTest {
        val missingHi = IntentRdCaptureProvider(
            launch = { throw ActivityNotFoundException() },
            langProvider = { "hi" },
        )
        assertEquals(
            RdCaptureOutcome.Failed(AepsStrings.rdServiceMissing(profile.rdServiceAppName, "hi")),
            missingHi.capture(profile),
        )
        val unavailableHi = IntentRdCaptureProvider(
            launch = { null },
            langProvider = { "hi" },
        )
        assertEquals(
            RdCaptureOutcome.Failed(AepsStrings.rdCaptureUnavailable("hi")),
            unavailableHi.capture(profile),
        )
    }
}
