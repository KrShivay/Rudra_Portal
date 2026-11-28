package dev.rd.onboarding.demo

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import dev.rd.onboarding.OnboardingBackend
import dev.rd.onboarding.OnboardingContract
import dev.rd.onboarding.OnboardingMode
import dev.rd.onboarding.OnboardingRequest
import dev.rd.onboarding.OnboardingResult

class DemoActivity : ComponentActivity() {
    private var outcome by mutableStateOf<OnboardingResult?>(null)
    private var localDeploy by mutableStateOf(false)
    private var rekycReference by mutableStateOf("demo-rekyc")
    private var rekycMobile by mutableStateOf("")
    private val launchOnboarding = registerForActivityResult(OnboardingContract()) { outcome = it }

    override fun onCreate(savedInstanceState: Bundle?) {
        installSplashScreen()
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            MaterialTheme {
                Surface(Modifier.fillMaxSize()) {
                    Column(
                        Modifier.safeDrawingPadding().padding(24.dp),
                        verticalArrangement = Arrangement.spacedBy(16.dp),
                    ) {
                        Text(stringResource(R.string.demo_name), style = MaterialTheme.typography.headlineMedium)
                        Button(
                            onClick = { launch(OnboardingMode.NewAgent) },
                            modifier = Modifier.testTag("demo-new-agent"),
                        ) {
                            Text(stringResource(R.string.demo_new_agent))
                        }
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Switch(
                                checked = localDeploy, onCheckedChange = { localDeploy = it },
                                modifier = Modifier.testTag("demo-local-deploy"),
                            )
                            Text(
                                stringResource(if (localDeploy) R.string.demo_backend_local else R.string.demo_backend_fake),
                                modifier = Modifier.padding(start = 12.dp),
                            )
                        }
                        if (localDeploy) {
                            OutlinedTextField(
                                value = rekycReference, onValueChange = { rekycReference = it.trim() },
                                label = { Text(stringResource(R.string.demo_rekyc_reference)) }, singleLine = true,
                            )
                            OutlinedTextField(
                                value = rekycMobile, onValueChange = { rekycMobile = it.filter(Char::isDigit).take(10) },
                                label = { Text(stringResource(R.string.demo_rekyc_mobile)) }, singleLine = true,
                            )
                        }
                        Button(
                            onClick = { launch(OnboardingMode.ReKyc(rekycReference.ifBlank { "demo-rekyc" })) },
                        ) {
                            Text(stringResource(R.string.demo_rekyc))
                        }
                        Text(
                            when (val result = outcome) {
                                is OnboardingResult.Pending -> stringResource(R.string.demo_pending, result.applicationRef)
                                OnboardingResult.Completed -> stringResource(R.string.demo_completed)
                                OnboardingResult.Rejected -> stringResource(R.string.demo_rejected)
                                OnboardingResult.Cancelled -> stringResource(R.string.demo_cancelled)
                                OnboardingResult.LocationDenied -> stringResource(R.string.demo_location_denied)
                                is OnboardingResult.Failed -> stringResource(R.string.demo_failed, result.code)
                                null -> stringResource(R.string.demo_no_result)
                            },
                            modifier = Modifier.testTag("demo-result"),
                        )
                    }
                }
            }
        }
    }

    private fun launch(mode: OnboardingMode) {
        outcome = null
        launchOnboarding.launch(
            if (localDeploy) {
                // Local deploy: api.v2.localhost is served by nginx on the host. The SDK resolves that name to
                // demo_local_host_address (10.0.2.2 on the emulator, 127.0.0.1 on a device with adb reverse) in this
                // debuggable build. Install the local CA first.
                OnboardingRequest(
                    mode, baseUrl = LOCAL_BASE_URL, debugHostAddress = getString(R.string.demo_local_host_address),
                    prefillMobile = rekycMobile.takeIf { mode is OnboardingMode.ReKyc && it.length == 10 },
                    secureWindow = !BuildConfig.DEBUG,
                )
            } else {
                OnboardingRequest(
                    mode,
                    baseUrl = "https://onboarding.example.invalid",
                    backend = OnboardingBackend.SIMULATED,
                    secureWindow = !BuildConfig.DEBUG,
                )
            },
        )
    }

    private companion object {
        const val LOCAL_BASE_URL = "https://api.v2.localhost:8443"
    }
}
