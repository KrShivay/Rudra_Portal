package dev.rd.onboarding.demo

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedCard
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.testTagsAsResourceId
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import dev.rd.onboarding.OnboardingBackend
import dev.rd.onboarding.OnboardingContract
import dev.rd.onboarding.OnboardingMode
import dev.rd.onboarding.OnboardingRequest
import dev.rd.onboarding.OnboardingResult

private val DemoLightColors = lightColorScheme(
    primary = Color(0xFF2742D6),
    onPrimary = Color(0xFFFFFFFF),
    primaryContainer = Color(0xFFEEF1FD),
    onPrimaryContainer = Color(0xFF1E34B0),
    background = Color(0xFFF5F6F8),
    onBackground = Color(0xFF0F172A),
    surface = Color(0xFFFFFFFF),
    onSurface = Color(0xFF0F172A),
    surfaceVariant = Color(0xFFF8F9FB),
    onSurfaceVariant = Color(0xFF475467),
    outline = Color(0xFFD3D7DE),
    outlineVariant = Color(0xFFE6E8EC),
)

private val DemoDarkColors = darkColorScheme(
    primary = Color(0xFF4C63F0),
    onPrimary = Color(0xFFFFFFFF),
    primaryContainer = Color(0xFF1D2442),
    onPrimaryContainer = Color(0xFFF1F3F6),
    background = Color(0xFF0A0C10),
    onBackground = Color(0xFFF1F3F6),
    surface = Color(0xFF111419),
    onSurface = Color(0xFFF1F3F6),
    surfaceVariant = Color(0xFF161A21),
    onSurfaceVariant = Color(0xFFB3BBC7),
    outline = Color(0xFF2F3644),
    outlineVariant = Color(0xFF222833),
)

class DemoActivity : ComponentActivity() {
    private var outcome by mutableStateOf<OnboardingResult?>(null)
    private var localDeploy by mutableStateOf(false)
    private var devSettingsOpen by mutableStateOf(false)
    private var rekycReference by mutableStateOf("demo-rekyc")
    private var rekycMobile by mutableStateOf("")
    private val launchOnboarding = registerForActivityResult(OnboardingContract()) { outcome = it }

    @OptIn(ExperimentalComposeUiApi::class)
    override fun onCreate(savedInstanceState: Bundle?) {
        installSplashScreen()
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            val dark = isSystemInDarkTheme()
            val bandColor = if (dark) Color(0xFF121831) else Color(0xFF0E1430)
            MaterialTheme(colorScheme = if (dark) DemoDarkColors else DemoLightColors) {
                Surface(
                    modifier = Modifier.fillMaxSize().semantics { testTagsAsResourceId = true },
                    color = MaterialTheme.colorScheme.background,
                ) {
                    Column(
                        modifier = Modifier
                            .fillMaxSize()
                            .verticalScroll(rememberScrollState())
                            .navigationBarsPadding(),
                    ) {
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .background(bandColor)
                                .statusBarsPadding()
                                .padding(horizontal = 20.dp, vertical = 18.dp),
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(12.dp),
                            ) {
                                Surface(
                                    shape = RoundedCornerShape(10.dp),
                                    color = Color(0xFF2742D6),
                                    modifier = Modifier.size(40.dp),
                                ) {
                                    Image(
                                        painter = painterResource(R.drawable.ic_launcher_foreground),
                                        contentDescription = null,
                                        modifier = Modifier.fillMaxSize().padding(4.dp),
                                    )
                                }
                                Column {
                                    Text(
                                        text = stringResource(R.string.demo_wordmark),
                                        style = MaterialTheme.typography.titleMedium,
                                        fontWeight = FontWeight.SemiBold,
                                        color = Color.White,
                                    )
                                    Text(
                                        text = stringResource(R.string.demo_name),
                                        style = MaterialTheme.typography.bodySmall,
                                        color = Color(0xFFB3BBC7),
                                    )
                                }
                            }
                        }

                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(20.dp),
                            verticalArrangement = Arrangement.spacedBy(16.dp),
                        ) {
                            OutlinedCard(
                                modifier = Modifier.fillMaxWidth(),
                                shape = RoundedCornerShape(14.dp),
                                colors = CardDefaults.outlinedCardColors(containerColor = MaterialTheme.colorScheme.surface),
                                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
                            ) {
                                Column(
                                    modifier = Modifier.padding(20.dp),
                                    verticalArrangement = Arrangement.spacedBy(12.dp),
                                ) {
                                    Text(
                                        text = stringResource(R.string.demo_hero_title),
                                        style = MaterialTheme.typography.headlineSmall,
                                        fontWeight = FontWeight.Bold,
                                    )
                                    Text(
                                        text = stringResource(R.string.demo_hero_body),
                                        style = MaterialTheme.typography.bodyMedium,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                    Spacer(Modifier.height(4.dp))
                                    Button(
                                        onClick = { launch(OnboardingMode.NewAgent) },
                                        shape = RoundedCornerShape(10.dp),
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .height(48.dp)
                                            .testTag("demo-new-agent"),
                                    ) {
                                        Text(stringResource(R.string.demo_new_agent))
                                    }
                                }
                            }

                            outcome?.let { result ->
                                OutlinedCard(
                                    modifier = Modifier.fillMaxWidth(),
                                    shape = RoundedCornerShape(14.dp),
                                    colors = CardDefaults.outlinedCardColors(containerColor = MaterialTheme.colorScheme.surface),
                                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
                                ) {
                                    Text(
                                        text = when (result) {
                                            is OnboardingResult.Pending -> stringResource(R.string.demo_status_pending)
                                            OnboardingResult.Completed -> stringResource(R.string.demo_status_completed)
                                            OnboardingResult.Rejected -> stringResource(R.string.demo_status_rejected)
                                            OnboardingResult.Cancelled -> stringResource(R.string.demo_status_cancelled)
                                            OnboardingResult.LocationDenied -> stringResource(R.string.demo_location_denied)
                                            is OnboardingResult.Failed -> stringResource(R.string.demo_status_failed)
                                        },
                                        style = MaterialTheme.typography.bodyLarge,
                                        fontWeight = FontWeight.SemiBold,
                                        modifier = Modifier
                                            .padding(16.dp)
                                            .testTag("demo-result"),
                                    )
                                }
                            }

                            OutlinedCard(
                                modifier = Modifier.fillMaxWidth(),
                                shape = RoundedCornerShape(14.dp),
                                colors = CardDefaults.outlinedCardColors(containerColor = MaterialTheme.colorScheme.surface),
                                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
                            ) {
                                Column(modifier = Modifier.fillMaxWidth()) {
                                    Row(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .clickable { devSettingsOpen = !devSettingsOpen }
                                            .padding(horizontal = 16.dp, vertical = 14.dp)
                                            .testTag("demo-dev-settings"),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        Text(
                                            text = stringResource(R.string.demo_dev_settings),
                                            style = MaterialTheme.typography.titleSmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        )
                                        Text(
                                            text = if (devSettingsOpen) "−" else "+",
                                            style = MaterialTheme.typography.titleMedium,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        )
                                    }
                                    if (devSettingsOpen) {
                                        HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
                                        Column(
                                            modifier = Modifier.padding(16.dp),
                                            verticalArrangement = Arrangement.spacedBy(12.dp),
                                        ) {
                                            Row(
                                                verticalAlignment = Alignment.CenterVertically,
                                                horizontalArrangement = Arrangement.spacedBy(12.dp),
                                            ) {
                                                Switch(
                                                    checked = localDeploy,
                                                    onCheckedChange = { localDeploy = it },
                                                    modifier = Modifier.testTag("demo-local-deploy"),
                                                )
                                                Text(
                                                    text = stringResource(
                                                        if (localDeploy) R.string.demo_backend_local else R.string.demo_backend_fake,
                                                    ),
                                                    style = MaterialTheme.typography.bodyMedium,
                                                )
                                            }
                                            if (localDeploy) {
                                                OutlinedTextField(
                                                    value = rekycReference,
                                                    onValueChange = { rekycReference = it.trim() },
                                                    label = { Text(stringResource(R.string.demo_rekyc_reference)) },
                                                    singleLine = true,
                                                    modifier = Modifier.fillMaxWidth(),
                                                )
                                                OutlinedTextField(
                                                    value = rekycMobile,
                                                    onValueChange = { rekycMobile = it.filter(Char::isDigit).take(10) },
                                                    label = { Text(stringResource(R.string.demo_rekyc_mobile)) },
                                                    singleLine = true,
                                                    modifier = Modifier.fillMaxWidth(),
                                                )
                                            }
                                            OutlinedButton(
                                                onClick = {
                                                    val ref = if (localDeploy) {
                                                        rekycReference.takeIf { it.isNotBlank() }
                                                    } else {
                                                        rekycReference.ifBlank { "demo-rekyc" }
                                                    }
                                                    launch(OnboardingMode.ReKyc(ref))
                                                },
                                                shape = RoundedCornerShape(10.dp),
                                                modifier = Modifier.fillMaxWidth().testTag("demo-rekyc"),
                                            ) {
                                                Text(stringResource(R.string.demo_rekyc))
                                            }
                                            Text(
                                                text = when (val result = outcome) {
                                                    is OnboardingResult.Pending -> stringResource(R.string.demo_pending, result.applicationRef)
                                                    OnboardingResult.Completed -> stringResource(R.string.demo_completed)
                                                    OnboardingResult.Rejected -> stringResource(R.string.demo_rejected)
                                                    OnboardingResult.Cancelled -> stringResource(R.string.demo_cancelled)
                                                    OnboardingResult.LocationDenied -> stringResource(R.string.demo_raw_location_denied)
                                                    is OnboardingResult.Failed -> stringResource(R.string.demo_failed, result.code)
                                                    null -> stringResource(R.string.demo_no_result)
                                                },
                                                style = MaterialTheme.typography.bodySmall,
                                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                                modifier = Modifier.testTag("demo-raw-result"),
                                            )
                                        }
                                    }
                                }
                            }
                        }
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
