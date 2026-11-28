package dev.rd.onboarding

import android.Manifest
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.os.SystemClock
import android.view.View
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.Surface
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.lifecycle.createSavedStateHandle
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.initializer
import androidx.lifecycle.viewmodel.viewModelFactory
import dev.rd.onboarding.bff.BffClient
import dev.rd.onboarding.bff.BffOnboardingRepository
import dev.rd.onboarding.flow.FakeOnboardingRepository
import dev.rd.onboarding.flow.OnboardingViewModel
import dev.rd.onboarding.theme.OnboardingTheme
import dev.rd.onboarding.ui.OnboardingNavigation
import java.io.File
import java.util.UUID

internal class OnboardingActivity : ComponentActivity() {
    private var locationGranted by mutableStateOf(false)
    private val viewModel: OnboardingViewModel by viewModels {
        viewModelFactory {
            initializer {
                val state = createSavedStateHandle()
                val captureId = state.get<String>("onboarding.captureId") ?: UUID.randomUUID().toString()
                state["onboarding.captureId"] = captureId
                val root = File(filesDir, "rd-onboarding")
                val captureDirectory = File(root, captureId)
                if (restoring) captureDirectory.deleteRecursively()
                root.listFiles()?.filter {
                    it != captureDirectory && System.currentTimeMillis() - it.lastModified() > 86_400_000
                }?.forEach { it.deleteRecursively() }
                val request = if (restoring) null else OnboardingContract.readRequest(intent)
                val logger = OnboardingContract.takeLogger(intent) ?: request?.logger
                val backend = request?.backend
                    ?: state.get<String>("onboarding.backend")?.let(OnboardingBackend::valueOf)
                    ?: OnboardingBackend.LIVE
                state["onboarding.backend"] = backend.name
                val debuggable = applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE != 0
                val resolvedLogger = logger ?: if (debuggable) OnboardingLogger.Logcat else OnboardingLogger.None
                OnboardingViewModel(
                    request = request,
                    repository = if (backend == OnboardingBackend.SIMULATED) {
                        FakeOnboardingRepository(SystemClock::elapsedRealtime)
                    } else {
                        BffOnboardingRepository(SystemClock::elapsedRealtime) { live ->
                            BffClient(
                                live.baseUrl, SystemClock::elapsedRealtime,
                                hostAddress = live.debugHostAddress.takeIf { debuggable },
                                logger = resolvedLogger,
                            )
                        }
                    },
                    nowMillis = SystemClock::elapsedRealtime,
                    savedState = state,
                    captureDirectory = captureDirectory,
                    restoring = restoring,
                )
            }
        }
    }
    private var restoring = false
    private var secureWindow = true

    private val locationPermission = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        locationGranted = granted
        if (!granted) viewModel.locationDenied()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        restoring = savedInstanceState != null
        val debuggable = applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE != 0
        val initialRequest = if (restoring) null else OnboardingContract.readRequest(intent)
        secureWindow = (if (restoring) {
            savedInstanceState?.getBoolean(STATE_SECURE_WINDOW, true) ?: true
        } else {
            initialRequest?.secureWindow ?: true
        }) || !debuggable
        if (secureWindow) {
            window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            window.decorView.importantForAutofill = View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS
        }
        enableEdgeToEdge()

        val model = viewModel
        OnboardingContract.clearRequest(intent)
        locationGranted = checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) ==
            PackageManager.PERMISSION_GRANTED
        if (!restoring && !locationGranted && model.state.value.result == null) {
            locationPermission.launch(Manifest.permission.ACCESS_COARSE_LOCATION)
        }

        setContent {
            val state by model.state.collectAsStateWithLifecycle()
            LaunchedEffect(state.result) {
                state.result?.let(::returnResult)
            }
            OnboardingTheme {
                Surface(Modifier.fillMaxSize()) {
                    if (locationGranted && state.result == null) OnboardingNavigation(state, model)
                }
            }
        }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        outState.putBoolean(STATE_SECURE_WINDOW, secureWindow)
    }

    private fun returnResult(result: OnboardingResult) {
        if (result == OnboardingResult.Cancelled) {
            setResult(RESULT_CANCELED)
        } else {
            setResult(RESULT_OK, OnboardingContract.resultIntent(result))
        }
        finish()
    }

    private companion object {
        const val STATE_SECURE_WINDOW = "onboarding.secureWindow"
    }
}
