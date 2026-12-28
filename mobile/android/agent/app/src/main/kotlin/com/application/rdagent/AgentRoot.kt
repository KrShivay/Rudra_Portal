package com.application.rdagent

import com.application.rdagent.dashboard.DashboardRoutes
import com.application.rdagent.dashboard.DashboardModule
import com.application.rdagent.frame.ServiceOffScreen
import com.application.rdagent.frame.ServiceOffRoutes
import com.application.rdagent.common.ui.AgentStrings
import dev.rd.kit.ui.components.KitUiStringSet
import dev.rd.kit.ui.components.LocalKitStrings

import android.content.res.Configuration
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.core.view.WindowCompat
import androidx.compose.runtime.setValue
import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.testTagsAsResourceId
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import java.util.Locale
import androidx.fragment.app.FragmentActivity
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.createSavedStateHandle
import androidx.lifecycle.viewmodel.CreationExtras
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.navigation.NavController
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import com.application.rdagent.common.SessionState
import com.application.rdagent.common.ui.AppLocationGate
import com.application.rdagent.common.ui.TpinSheet
import com.application.rdagent.frame.AppFrameScreen
import com.application.rdagent.frame.AppTab
import com.application.rdagent.push.InAppDeepLinkRouter
import com.application.rdagent.push.InAppTarget
import com.application.rdagent.registration.RegistrationLinks
import com.application.rdagent.registration.RegistrationModule
import com.application.rdagent.registration.RegistrationRedirects
import com.application.rdagent.signin.BiometricHelper
import com.application.rdagent.signin.SignInFlowScreen
import com.application.rdagent.signin.SignInViewModel
import com.application.rdagent.signin.TermsGate
import com.application.rdagent.signin.TermsViewModel
import com.application.rdagent.common.api.generated.AppAcceptProfileTermsResponse
import com.application.rdagent.common.api.generated.AppGetProfileTermsResponse
import com.application.rdagent.common.api.generated.AppRoutes
import com.application.rdagent.common.net.AppJson
import com.application.rdagent.common.net.call
import kotlinx.serialization.encodeToString
import dev.rd.kit.core.log.Diagnostics
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch

@OptIn(ExperimentalComposeUiApi::class)
@Composable
fun AgentRoot(activity: FragmentActivity? = null) {
    val context = LocalContext.current
    AppGraph.agentHost.BindRdActivityResult(activity)
    val scope = rememberCoroutineScope()
    val sessionGeneration by AppGraph.sessionGeneration.collectAsState()
    val brandConfig by AppGraph.brandConfig.collectAsState()
    val appearance by AppGraph.appearance.collectAsState()
    val language by AppGraph.language.collectAsState()
    val sessionNotice by AppGraph.sessionNotice.collectAsState()
    val tpinSetupRequired by AppGraph.tpinSetupRequired.collectAsState()
    val tpinPrompt by AppGraph.tpinController.current.collectAsState()

    val vmFactory = remember(sessionGeneration) {
        object : ViewModelProvider.Factory {
            @Suppress("UNCHECKED_CAST")
            override fun <T : ViewModel> create(modelClass: Class<T>, extras: CreationExtras): T {
                return SignInViewModel(
                    savedStateHandle = extras.createSavedStateHandle(),
                    authApi = AppGraph.authApi,
                    session = AppGraph.session,
                    tokenStore = AppGraph.tokenStore,
                    deviceKeys = AppGraph.deviceKeys,
                    deviceModel = AppGraph.deviceModel,
                    appVersion = AppGraph.appVersion,
                    biometricHardwareAvailable = { BiometricHelper.canAuthenticateStrong(AppGraph.appContext) },
                    onDeviceBound = { deviceId -> AppGraph.rebuildPendingStoreForDevice(deviceId) },
                    onTpinSetupRequiredChanged = { required -> AppGraph.setTpinSetupRequired(required) },
                    initialSessionNotice = sessionNotice,
                    langProvider = { AppGraph.language.value },
                    simBindingProvider = AppGraph.simBindingProvider,
                ) as T
            }
        }
    }

    val signInVm: SignInViewModel = viewModel(
        key = "signin-$sessionGeneration",
        factory = vmFactory,
    )
    val signInState by signInVm.state.collectAsState()
    val termsVm: TermsViewModel = viewModel(key = "terms-$sessionGeneration") {
        TermsViewModel(
            load = { AppGraph.agentHost.call(AppRoutes.appGetProfileTerms(), AppGetProfileTermsResponse.serializer()) },
            accept = {
                AppGraph.agentHost.call(
                    AppRoutes.appAcceptProfileTerms(),
                    AppAcceptProfileTermsResponse.serializer(),
                    jsonBody = AppJson.encodeToString(it),
                )
            },
            onSessionExpired = { AppGraph.agentHost.navigator.sessionExpired() },
        )
    }
    LaunchedEffect(signInState.authenticated, termsVm) {
        if (!signInState.authenticated) termsVm.reset()
    }
    val sessionState by AppGraph.session.state.collectAsState()
    val darkTheme = isSystemInDarkTheme()
    // Sign-in screens have a dark header; module screens a light top bar unless the theme is dark.
    val lightStatusIcons = darkTheme || (!signInState.authenticated && !signInState.updateRequired)
    SideEffect {
        activity?.window?.let { window ->
            WindowCompat.getInsetsController(window, window.decorView)
                .isAppearanceLightStatusBars = !lightStatusIcons
        }
    }

    LaunchedEffect(signInVm) {
        signInVm.bootstrap()
    }
    LaunchedEffect(sessionState, signInVm) {
        AppGraph.agentHost.refreshBiometricState()
        val notice = sessionNotice ?: if (sessionState !is SessionState.Active && AppGraph.session.consumeSessionReplaced()) {
            AppStrings.forLang(language).sessionReplaced
        } else {
            null
        }
        signInVm.onSessionStateChanged(sessionState, notice)
        if (sessionNotice != null) AppGraph.clearSessionNotice()
    }
    LaunchedEffect(sessionState is SessionState.Active) {
        if (sessionState is SessionState.Active) {
            try {
                AppGraph.refreshSessionInfo()
            } catch (e: CancellationException) {
                throw e
            } catch (_: Exception) {
                // Keep the last known services; the next unlock retries.
            }
            AppGraph.pushTokenRegistrar.registerIfReady(context, AppGraph.tokenStore.deviceId)
            launch(Dispatchers.IO) { AppGraph.integrityTokenSource.prepare() }
        } else {
            AppGraph.clearSessionInfo()
        }
    }

    ProvideAppLanguage(language = language) {
        val appStrings = rememberAppStrings()
        Box(modifier = Modifier.fillMaxSize().semantics { testTagsAsResourceId = true }) {
        if (!signInState.authenticated) {
            val knownAgentCode = (sessionState as? SessionState.Active)?.agentCode
            CompositionLocalProvider(LocalPreAuthLanguage provides AppGraph::setLanguage) {
                SignInFlowScreen(
                    state = signInState,
                    developerPanel = AppGraph.backendFactory.developerPanel,
                    appVersionLabel = "v${AppGraph.appVersion}",
                    agentCode = knownAgentCode,
                    onSubmitLogin = signInVm::submitLogin,
                    onRefreshCaptcha = signInVm::refreshCaptcha,
                    onSubmitOtp = signInVm::submitOtp,
                    onResendOtp = signInVm::resendOtp,
                    onBackToSignIn = signInVm::backToSignIn,
                    onSubmitPinSetup = signInVm::submitPinSetup,
                    onEnableBiometric = {
                        if (activity == null || !BiometricHelper.canAuthenticateStrong(context)) {
                            signInVm.onBiometricPromptError(appStrings.biometricUnavailableError)
                        } else {
                            try {
                                BiometricHelper.launchEnrollmentPrompt(
                                    activity = activity,
                                    keys = AppGraph.deviceKeys,
                                    negativeButtonText = appStrings.biometricSkipLabel,
                                    onAuthenticated = signInVm::registerBiometricAfterPrompt,
                                    onError = { signInVm.onBiometricPromptError(it) },
                                    lang = language,
                                )
                            } catch (_: Exception) {
                                signInVm.onBiometricPromptError(appStrings.biometricUnavailableError)
                            }
                        }
                    },
                    onSkipBiometric = signInVm::skipBiometricOffer,
                    onSubmitUnlockPin = signInVm::submitUnlockPin,
                    onUnlockWithBiometric = {
                        if (activity == null || !BiometricHelper.canAuthenticateStrong(context)) {
                            signInVm.onBiometricPromptError(appStrings.biometricUnavailableError)
                        } else {
                            try {
                                val signature = AppGraph.deviceKeys.biometricSignature()
                                BiometricHelper.launchPrompt(
                                    activity = activity,
                                    title = appStrings.biometricUnlockPromptTitle,
                                    subtitle = appStrings.biometricUnlockPromptSubtitle,
                                    negativeButtonText = appStrings.biometricCancelLabel,
                                    signature = signature,
                                    onAuthenticated = { authed -> signInVm.unlockWithBiometric(authed) },
                                    onError = { signInVm.onBiometricPromptError(it) },
                                )
                            } catch (_: Exception) {
                                signInVm.onBiometricPromptError(appStrings.biometricUnavailableError)
                            }
                        }
                    },
                    onForgotPin = signInVm::startForgotPin,
                    onDismissOutcome = signInVm::dismissOutcome,
                    onForgotPassword = signInVm::startForgotPassword,
                    simBindingHasPermissions = { ctx -> AppGraph.simBindingProvider.hasPermissions(ctx) },
                    onSimBindingPermissionsResult = signInVm::onSimBindingPermissionsResult,
                    onSelectSim = signInVm::onSelectSim,
                    onSendSimBindingSms = signInVm::sendSimBindingSms,
                    onRetrySimBindingPolling = signInVm::retrySimBindingPolling,
                    onFallbackToSmsOtp = signInVm::fallbackToSmsOtp,
                    onSubmitRecoveryMobile = signInVm::submitRecoveryMobile,
                    onSubmitRecoveryOtp = signInVm::submitRecoveryOtp,
                    onStartRecoveryResend = signInVm::startRecoveryResend,
                    onSubmitRecoveryResend = signInVm::submitRecoveryResend,
                    onBackToRecoveryOtp = signInVm::backToRecoveryOtp,
                    onSubmitRecoveryReset = signInVm::submitRecoveryReset,
                    logoUrl = brandConfig.logoUrl,
                    onCloseApp = { activity?.finish() },
                )
            }
        } else {
            val navController = rememberNavController()
            val host = AppGraph.agentHost
            DisposableEffect(navController) {
                val listener = NavController.OnDestinationChangedListener { _, destination, _ ->
                    destination.route?.let(Diagnostics.shared::navigation)
                }
                navController.addOnDestinationChangedListener(listener)
                onDispose { navController.removeOnDestinationChangedListener(listener) }
            }
            DisposableEffect(navController, signInVm, activity) {
                host.attach(navController, activity) {
                    val strings = AppStrings.forLang(language)
                    val notice = if (AppGraph.session.consumeSessionReplaced()) strings.sessionReplaced else strings.sessionExpiredDefault
                    signInVm.onSignedOutByApp(notice)
                }
                onDispose { host.detach(navController) }
            }
            val services by host.services.collectAsState()
            val pendingDeepLink by AppGraph.pendingDeepLink.collectAsState()
            var selectedTab by remember { mutableStateOf(AppTab.HOME) }
            var noticeDismissed by remember { mutableStateOf(false) }

            // Terms of use come before any redirect or location prompt.
            TermsGate(
                viewModel = termsVm,
                onSignOut = { scope.launch { host.navigator.signOut() } },
            ) {
                LaunchedEffect(pendingDeepLink, services) {
                    val link = pendingDeepLink ?: return@LaunchedEffect
                    val target = InAppDeepLinkRouter.resolve(link, services, allAgentModules)
                    AppGraph.consumePendingDeepLink()
                    when (target) {
                        is InAppTarget.Tab -> {
                            selectedTab = target.tab
                            navController.popBackStack("frame", inclusive = false)
                        }
                        is InAppTarget.SubRoute -> {
                            host.navigator.openService("dashboard", target.route)
                        }
                        is InAppTarget.Service -> {
                            host.navigator.openService(target.serviceId, target.route)
                        }
                        is InAppTarget.Registration -> {
                            RegistrationRedirects.markOpened(target.link)
                            host.navigator.openService(RegistrationModule.id, RegistrationLinks.LIST_ROUTE)
                            target.link.option?.let {
                                host.navigator.openService(RegistrationModule.id, RegistrationLinks.optionRoute(it))
                            }
                        }
                        null -> Unit // Ignore unknown or disabled routes per CORE-6f.
                    }
                }

                UnreadablePaymentNotice(
                    isNeeded = AppGraph::hasUnreadablePayment,
                    onAcknowledge = AppGraph::acknowledgeUnreadablePayment,
                )

                AppLocationGate {
                    NavHost(navController = navController, startDestination = "frame") {
                        composable("frame") {
                            AppFrameScreen(
                                host = host,
                                selectedTab = selectedTab,
                                services = services,
                                tpinSetupNoticeVisible = (tpinSetupRequired || signInState.tpinSetupRequired) && !noticeDismissed,
                                onSelectTab = { selectedTab = it },
                                onOpenModule = { module -> host.navigator.openService(module.id) },
                                onLockNow = {
                                    scope.launch { AppGraph.session.logout() }
                                },
                                onDismissTpinNotice = { noticeDismissed = true },
                                logoUrl = brandConfig.logoUrl,
                                appearance = appearance,
                                onSelectAppearance = AppGraph::setAppearance,
                                language = language,
                                onSelectLanguage = AppGraph::setLanguage,
                                appVersionLabel = "v${AppGraph.appVersion}",
                                onSignOut = {
                                    scope.launch { host.navigator.signOut() }
                                },
                            )
                        }
                        allAgentModules.forEach { it.register(this, host) }
                        composable(ServiceOffRoutes.PATTERN) { entry ->
                            val serviceId = entry.arguments?.getString(ServiceOffRoutes.ARG).orEmpty()
                            val module = allAgentModules.firstOrNull { it.id == serviceId }
                            ServiceOffScreen(
                                serviceId = serviceId,
                                title = module?.localizedTitle(language).orEmpty(),
                                register = serviceId in services.registerServices,
                                onBack = host.navigator::back,
                                onRegister = {
                                    host.navigator.openService(RegistrationModule.id, RegistrationLinks.LIST_ROUTE)
                                },
                                onContactSupport = { host.navigator.openSupport(service = serviceId) },
                                onViewReports = {
                                    host.navigator.openService(DashboardModule.id, DashboardRoutes.REPORTS)
                                },
                            )
                        }
                    }
                }
            }
        }

        val activePrompt = tpinPrompt
        if (activePrompt != null) {
            TpinSheet(
                title = activePrompt.request.title,
                amountPaise = activePrompt.request.amountPaise,
                error = activePrompt.request.errorCode,
                attemptsLeft = activePrompt.request.attemptsLeft,
                busy = activePrompt.busy,
                onSubmit = { digits -> AppGraph.tpinController.submit(digits) },
                onDismiss = { AppGraph.tpinController.dismiss() },
            )
        }
    }
    }
}

@Composable
internal fun ProvideAppLanguage(
    language: String,
    content: @Composable () -> Unit,
) {
    val baseConfig = LocalConfiguration.current
    val appLocale = remember(language) {
        Locale.forLanguageTag(if (language == "hi") "hi" else "en")
    }
    val localizedConfig = remember(baseConfig, appLocale) {
        Configuration(baseConfig).apply {
            setLocale(appLocale)
        }
    }
    val agentStrings = remember(appLocale) {
        AgentStrings.forLocale(appLocale)
    }
    val kitStrings = remember(agentStrings) {
        KitUiStringSet(
            show = agentStrings.show,
            hide = agentStrings.hide,
            copy = agentStrings.copy,
            copied = agentStrings.copied,
            details = agentStrings.outcomeDetails,
            recent = agentStrings.recent,
            clear = agentStrings.clear,
            searchPlaceholder = agentStrings.searchPlaceholder,
            noMatchingOptions = agentStrings.noMatchingOptions,
            back = agentStrings.backContentDescription,
            closeSheet = agentStrings.closeSheetContentDescription,
        )
    }
    CompositionLocalProvider(
        LocalConfiguration provides localizedConfig,
        LocalKitStrings provides kitStrings,
    ) {
        content()
    }
}
