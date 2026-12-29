package dev.rd.onboarding

import android.Manifest
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.location.LocationManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.provider.Settings
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import androidx.browser.auth.AuthTabIntent
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.Surface
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.testTagsAsResourceId
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.createSavedStateHandle
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.viewmodel.initializer
import androidx.lifecycle.viewmodel.viewModelFactory
import kotlinx.coroutines.launch
import dev.rd.kit.core.applyKitFlagSecure
import dev.rd.onboarding.bff.BffClient
import dev.rd.onboarding.bff.BffOnboardingRepository
import dev.rd.onboarding.config.ConfigRepository
import dev.rd.onboarding.context.DefaultDeviceContextProvider
import dev.rd.onboarding.flow.createSimulatedRepository
import dev.rd.onboarding.flow.OnboardingStep
import dev.rd.onboarding.flow.OnboardingViewModel
import dev.rd.onboarding.flow.StepError
import dev.rd.onboarding.flow.effectiveOriginPolicy
import dev.rd.onboarding.theme.OnboardingTheme
import dev.rd.onboarding.ui.LocalHostedBrowserLauncher
import dev.rd.onboarding.ui.LocationDisclosureScreen
import dev.rd.onboarding.ui.LocationServiceOffScreen
import dev.rd.onboarding.ui.MockLocationBlockedScreen
import dev.rd.onboarding.ui.OnboardingNavigation
import dev.rd.onboarding.ui.SdkUpdateRequiredScreen
import dev.rd.onboarding.ui.launchCustomTab
import dev.rd.onboarding.ui.launchHostedInBrowser
import java.io.File
import java.util.UUID

internal class OnboardingActivity : ComponentActivity() {
    private var locationGranted by mutableStateOf(false)
    private var locationServiceEnabled by mutableStateOf(true)
    private var showLocationDisclosure by mutableStateOf(false)
    private var splashCapElapsed by mutableStateOf(false)
    private val splashHandler = Handler(Looper.getMainLooper())
    private val splashCapRunnable = Runnable { splashCapElapsed = true }
    private val deviceContextProvider by lazy { DefaultDeviceContextProvider.create(applicationContext) }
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
                val configRepository = ConfigRepository.create(applicationContext, resolvedLogger)
                OnboardingViewModel(
                    request = request,
                    repository = if (backend == OnboardingBackend.SIMULATED) {
                        createSimulatedRepository(configRepository)
                    } else {
                        BffOnboardingRepository(SystemClock::elapsedRealtime, configRepository = configRepository) { live ->
                            BffClient(
                                live.baseUrl, SystemClock::elapsedRealtime,
                                hostAddress = live.debugHostAddress.takeIf { debuggable },
                                logger = resolvedLogger,
                                contextProvider = deviceContextProvider,
                            )
                        }
                    },
                    nowMillis = SystemClock::elapsedRealtime,
                    savedState = state,
                    captureDirectory = captureDirectory,
                    restoring = restoring,
                    deviceContextProvider = deviceContextProvider,
                    configRepository = configRepository,
                )
            }
        }
    }
    private var restoring = false
    private var secureWindow = true
    private var isAssisted = false
    private var pendingBrowserStep: OnboardingStep? = null
    private var pendingBrowserUrl: String? = null

    private val authTabLauncher = AuthTabIntent.registerActivityResultLauncher(this) { result ->
        val step = pendingBrowserStep
        val url = pendingBrowserUrl
        pendingBrowserStep = null
        pendingBrowserUrl = null
        when (result.resultCode) {
            AuthTabIntent.RESULT_OK,
            AuthTabIntent.RESULT_CANCELED,
            -> if (step != null) viewModel.poll(step)
            AuthTabIntent.RESULT_VERIFICATION_FAILED,
            AuthTabIntent.RESULT_VERIFICATION_TIMED_OUT,
            AuthTabIntent.RESULT_UNKNOWN_CODE,
            -> {
                if (url == null || !launchCustomTab(this, url)) {
                    viewModel.reportError(StepError.REQUEST_FAILED)
                } else if (step != null) {
                    viewModel.poll(step)
                }
            }
        }
    }

    private val locationPermission =
        registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { grants ->
            val granted = grants[Manifest.permission.ACCESS_FINE_LOCATION] == true ||
                grants[Manifest.permission.ACCESS_COARSE_LOCATION] == true
            locationGranted = granted
            if (granted) {
                viewModel.checkMockLocation()
            } else {
                viewModel.locationDenied()
            }
        }

    @OptIn(ExperimentalComposeUiApi::class)
    override fun onCreate(savedInstanceState: Bundle?) {
        val splashScreen = installSplashScreen()
        super.onCreate(savedInstanceState)
        restoring = savedInstanceState != null
        val debuggable = applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE != 0
        val initialRequest = if (restoring) null else OnboardingContract.readRequest(intent)
        isAssisted = if (restoring) {
            savedInstanceState?.getBoolean(STATE_ASSISTED, false) ?: false
        } else {
            initialRequest?.assist != null
        }
        secureWindow = (if (restoring) {
            savedInstanceState?.getBoolean(STATE_SECURE_WINDOW, true) ?: true
        } else {
            initialRequest?.secureWindow ?: true
        }) || !debuggable
        applyKitFlagSecure(secureWindow)
        enableEdgeToEdge()

        val model = viewModel
        splashHandler.postDelayed(splashCapRunnable, SPLASH_HOLD_CAP_MS)
        splashScreen.setKeepOnScreenCondition {
            val current = model.state.value
            !splashCapElapsed && current.step == null && current.result == null && !current.sdkUpdateRequired
        }
        OnboardingContract.clearRequest(intent)
        if (isAssisted) {
            lifecycleScope.launch {
                OnboardingAssistSession.generation.collect { gen ->
                    if (gen != model.assistSessionGeneration) {
                        model.terminateForHostSessionEnd()
                    }
                }
            }
        }
        lifecycle.addObserver(
            LifecycleEventObserver { _, event ->
                if (event == Lifecycle.Event.ON_START) {
                    model.refreshConfig()
                }
                if (event == Lifecycle.Event.ON_RESUME) {
                    if (isAssisted && OnboardingAssistSession.currentGeneration() != model.assistSessionGeneration) {
                        model.terminateForHostSessionEnd()
                        return@LifecycleEventObserver
                    }
                    locationGranted = hasLocationPermission()
                    locationServiceEnabled = isLocationServiceEnabled()
                    if (locationGranted && locationServiceEnabled && model.state.value.result == null) {
                        model.checkMockLocation()
                    }
                }
            },
        )
        locationGranted = hasLocationPermission()
        locationServiceEnabled = isLocationServiceEnabled()
        showLocationDisclosure = !restoring && !locationGranted && model.state.value.result == null
        if (locationGranted && locationServiceEnabled && model.state.value.result == null) {
            model.checkMockLocation()
        }

        setContent {
            val state by model.state.collectAsStateWithLifecycle()
            LaunchedEffect(state.result) {
                state.result?.let(::returnResult)
            }
            OnboardingTheme {
                CompositionLocalProvider(
                    LocalHostedBrowserLauncher provides { step, url, returnUrl ->
                        val stepState = model.state.value.step
                        val serverOrigins = stepState?.hosted?.allowedOrigins.orEmpty()
                        val hostOrigins = stepState?.hostedOrigins.orEmpty()
                        val policy = effectiveOriginPolicy(serverOrigins, hostOrigins)
                        pendingBrowserStep = step
                        pendingBrowserUrl = url
                        val launched = launchHostedInBrowser(this, url, returnUrl, policy, authTabLauncher)
                        if (!launched) {
                            pendingBrowserStep = null
                            pendingBrowserUrl = null
                        }
                        launched
                    },
                ) {
                    Surface(Modifier.fillMaxSize().semantics { testTagsAsResourceId = true }) {
                        val onWelcome = state.step?.currentStep == OnboardingStep.GET_STARTED
                        when {
                            state.result != null -> Unit
                            state.sdkUpdateRequired -> SdkUpdateRequiredScreen(
                                locale = state.locale,
                                onExit = model::exitUpdateRequired,
                            )
                            onWelcome -> OnboardingNavigation(state, model)
                            !locationGranted && showLocationDisclosure -> LocationDisclosureScreen(
                                locale = state.locale,
                                onContinue = {
                                    showLocationDisclosure = false
                                    locationPermission.launch(
                                        arrayOf(
                                            Manifest.permission.ACCESS_FINE_LOCATION,
                                            Manifest.permission.ACCESS_COARSE_LOCATION,
                                        ),
                                    )
                                },
                                onDeny = model::locationDenied,
                            )
                            locationGranted && !locationServiceEnabled -> LocationServiceOffScreen(
                                locale = state.locale,
                                onOpenSettings = {
                                    startActivity(Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS))
                                },
                                onExit = model::locationDenied,
                            )
                            locationGranted && state.mockLocationBlocked -> MockLocationBlockedScreen(
                                locale = state.locale,
                                busy = state.busy,
                                onRecheck = model::recheckMockLocation,
                                onExit = model::exitMockLocationBlocked,
                            )
                            locationGranted || state.step == null -> OnboardingNavigation(state, model)
                        }
                    }
                }
            }
        }
    }

    override fun onDestroy() {
        splashCapElapsed = true
        splashHandler.removeCallbacks(splashCapRunnable)
        super.onDestroy()
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        outState.putBoolean(STATE_SECURE_WINDOW, secureWindow)
        outState.putBoolean(STATE_ASSISTED, isAssisted)
    }

    private fun returnResult(result: OnboardingResult) {
        if (result == OnboardingResult.Cancelled) {
            setResult(RESULT_CANCELED)
        } else {
            setResult(RESULT_OK, OnboardingContract.resultIntent(result))
        }
        finish()
    }

    private fun hasLocationPermission(): Boolean =
        checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED ||
            checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED

    private fun isLocationServiceEnabled(): Boolean {
        val manager = getSystemService(LocationManager::class.java) ?: return true
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            manager.isLocationEnabled
        } else {
            @Suppress("DEPRECATION")
            manager.isProviderEnabled(LocationManager.GPS_PROVIDER) ||
                manager.isProviderEnabled(LocationManager.NETWORK_PROVIDER)
        }
    }

    private companion object {
        const val STATE_SECURE_WINDOW = "onboarding.secureWindow"
        const val STATE_ASSISTED = "onboarding.assisted"
        const val SPLASH_HOLD_CAP_MS = 400L
    }
}
