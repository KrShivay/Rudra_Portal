package dev.rd.onboarding.ui

import android.content.ContextWrapper
import android.content.res.Configuration
import android.content.res.Resources
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.currentStateAsState
import androidx.navigation.NavType
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import androidx.navigation.navArgument
import dev.rd.onboarding.OnboardingLocale
import dev.rd.onboarding.R
import dev.rd.onboarding.config.ConfigStepId
import dev.rd.onboarding.config.OnboardingConfigDto
import dev.rd.onboarding.flow.AgentType
import dev.rd.onboarding.theme.OnboardingBrandColors
import dev.rd.onboarding.flow.DocumentKind
import dev.rd.onboarding.flow.DraftField
import dev.rd.onboarding.flow.OnboardingStep
import dev.rd.onboarding.flow.OnboardingStep.*
import dev.rd.onboarding.flow.OnboardingUiState
import dev.rd.onboarding.flow.OnboardingViewModel
import dev.rd.onboarding.flow.OutcomeDialogState
import dev.rd.onboarding.flow.OutcomeSeverity
import dev.rd.onboarding.flow.StepInput
import dev.rd.onboarding.flow.StepState
import dev.rd.onboarding.flow.effectiveOriginPolicy
import java.io.File
import dev.rd.onboarding.bff.Iso
import java.text.DateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import kotlinx.coroutines.launch

@Composable
internal fun OnboardingNavigation(
    state: OnboardingUiState,
    viewModel: OnboardingViewModel,
) {
    val current = state.step
    if (current == null) {
        val lifecycleState by LocalLifecycleOwner.current.lifecycle.currentStateAsState()
        LocalizedScreen(state.locale) {
            Column(
                Modifier.fillMaxSize().padding(24.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp, Alignment.CenterVertically),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Image(
                    painter = painterResource(R.drawable.rd_ic_onboarding_mark),
                    contentDescription = null,
                    modifier = Modifier.size(56.dp),
                )
                if (lifecycleState.isAtLeast(Lifecycle.State.RESUMED)) {
                    CircularProgressIndicator(modifier = Modifier.size(28.dp), strokeWidth = 3.dp)
                }
                Text(
                    text = stringResource(R.string.rd_wait_preparing),
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.testTag("startup-loading-label"),
                )
            }
        }
        return
    }
    val navController = rememberNavController()
    val firstStep = remember { current.currentStep.name }
    val latestState = rememberUpdatedState(state)
    val pendingCaptures = remember { mutableStateMapOf<DocumentKind, File>() }
    val backStackEntry by navController.currentBackStackEntryAsState()
    val currentRoute = backStackEntry?.destination?.route
    val isWebViewOpen = currentRoute?.startsWith("hosted/") == true
    var pendingBackConfirmation by remember(current.currentStep) {
        mutableStateOf(BackConfirmationKind.NONE)
    }
    val requestBack: () -> Unit = {
        if (!state.busy) {
            when (val kind = backConfirmationKind(current)) {
                BackConfirmationKind.NONE -> viewModel.back()
                BackConfirmationKind.BACK_PAGE,
                BackConfirmationKind.LEAVE_ONBOARDING,
                -> pendingBackConfirmation = kind
            }
        }
    }

    DisposableEffect(Unit) {
        onDispose {
            pendingCaptures.values.forEach { it.delete() }
            pendingCaptures.clear()
        }
    }

    // The repository owns Back, including branch changes and resumed applications.
    BackHandler(enabled = currentRoute == null || currentRoute == current.currentStep.name, onBack = requestBack)

    NavHost(navController = navController, startDestination = firstStep) {
        OnboardingStep.entries.forEach { step ->
            composable(step.name) {
                val uiState = latestState.value
                val destination = uiState.step
                if (destination?.currentStep == step) {
                    LocalizedScreen(uiState.locale) {
                        StepPage(
                            state = uiState,
                            step = destination,
                            viewModel = viewModel,
                            onRequestBack = requestBack,
                            onOpenCamera = { kind -> navController.navigate("camera/${kind.name}") },
                            isWebViewOpen = isWebViewOpen,
                            onOpenWebView = { target ->
                                navController.navigate("hosted/${target.name}") { launchSingleTop = true }
                            },
                        )
                    }
                }
            }
        }
        composable(
            route = "camera/{kind}",
            arguments = listOf(navArgument("kind") { type = NavType.StringType }),
        ) { entry ->
            val uiState = latestState.value
            val step = uiState.step ?: return@composable
            val kind = entry.arguments?.getString("kind")?.let { runCatching { DocumentKind.valueOf(it) }.getOrNull() }
                ?: return@composable
            LocalizedScreen(uiState.locale) {
                FullScreenCameraDestination(
                    kind = kind,
                    busy = uiState.busy,
                    newFile = viewModel::captureFile,
                    onClose = { navController.popBackStack() },
                    onCaptured = { file ->
                        pendingCaptures.put(kind, file)?.delete()
                        navController.navigate("preview/${kind.name}")
                    },
                )
            }
        }
        composable(
            route = "preview/{kind}",
            arguments = listOf(navArgument("kind") { type = NavType.StringType }),
        ) { entry ->
            val uiState = latestState.value
            val step = uiState.step ?: return@composable
            val kind = entry.arguments?.getString("kind")?.let { runCatching { DocumentKind.valueOf(it) }.getOrNull() }
                ?: return@composable
            val file = pendingCaptures[kind]
            LocalizedScreen(uiState.locale) {
                FullScreenPreviewDestination(
                    kind = kind,
                    file = file,
                    busy = uiState.busy,
                    error = uiState.error,
                    errorRequestId = uiState.errorRequestId,
                    onRetake = {
                        pendingCaptures.remove(kind)?.delete()
                        navController.popBackStack()
                    },
                    onClose = {
                        pendingCaptures.remove(kind)?.delete()
                        navController.popBackStack(step.currentStep.name, inclusive = false)
                    },
                    onUsePhoto = { target ->
                        viewModel.upload(step.currentStep, kind, target) {
                            pendingCaptures.remove(kind)
                            navController.popBackStack(step.currentStep.name, inclusive = false)
                        }
                    },
                )
            }
        }
        composable(
            route = "hosted/{step}",
            arguments = listOf(navArgument("step") { type = NavType.StringType }),
        ) { entry ->
            val uiState = latestState.value
            val step = uiState.step ?: return@composable
            val targetStep = entry.arguments?.getString("step")?.let {
                runCatching { OnboardingStep.valueOf(it) }.getOrNull()
            } ?: return@composable
            val rawAttempt = step.hosted ?: return@composable
            LaunchedEffect(rawAttempt.status) {
                if (rawAttempt.status != dev.rd.onboarding.flow.CheckStatus.PENDING) {
                    navController.popBackStack(targetStep.name, inclusive = false)
                }
            }
            if (rawAttempt.status != dev.rd.onboarding.flow.CheckStatus.PENDING) return@composable
            val attempt = resolveHostedAttemptForUi(rawAttempt, targetStep)
            val initialUrl = attempt.redirectUrl ?: return@composable
            val policy = effectiveOriginPolicy(attempt.allowedOrigins, step.hostedOrigins)
            val titleRes = if (targetStep == ESIGN) R.string.rd_esign else R.string.rd_aadhaar_wallet
            LocalizedScreen(uiState.locale) {
                HostedWebViewScreen(
                    titleRes = titleRes,
                    initialUrl = initialUrl,
                    returnUrl = attempt.returnUrl,
                    policy = policy,
                    onReturnDetected = {
                        navController.popBackStack(targetStep.name, inclusive = false)
                        viewModel.poll(targetStep)
                    },
                    onAbandon = {
                        navController.popBackStack(targetStep.name, inclusive = false)
                        viewModel.abandonHosted(targetStep)
                    },
                )
            }
        }
    }

    LaunchedEffect(current.currentStep) {
        val activeRoute = navController.currentDestination?.route
        if (activeRoute != current.currentStep.name) {
            pendingCaptures.values.forEach { it.delete() }
            pendingCaptures.clear()
            navController.navigate(current.currentStep.name) {
                popUpTo(navController.graph.id)
                launchSingleTop = true
            }
        }
    }

    val outcome = state.outcome ?: state.error?.let {
        OutcomeDialogState(
            severity = OutcomeSeverity.ERROR,
            error = it,
            message = null,
            supportRef = current.reviewId ?: current.applicationRef,
            requestId = state.errorRequestId,
            occurredAtMillis = remember(it, state.errorRequestId) { System.currentTimeMillis() },
        )
    }
    if (outcome != null) {
        LocalizedScreen(state.locale) {
            OutcomeDialog(outcome = outcome, onDismiss = viewModel::dismissOutcome)
        }
    }
    if (pendingBackConfirmation != BackConfirmationKind.NONE) {
        val leaving = pendingBackConfirmation == BackConfirmationKind.LEAVE_ONBOARDING
        LocalizedScreen(state.locale) {
            AlertDialog(
                onDismissRequest = { pendingBackConfirmation = BackConfirmationKind.NONE },
                modifier = Modifier.testTag("back-confirm-dialog"),
                title = {
                    Text(stringResource(if (leaving) R.string.rd_leave_confirm_title else R.string.rd_back_confirm_title))
                },
                text = {
                    Text(stringResource(if (leaving) R.string.rd_leave_confirm_body else R.string.rd_back_confirm_body))
                },
                confirmButton = {
                    Button(
                        onClick = {
                            pendingBackConfirmation = BackConfirmationKind.NONE
                            viewModel.back()
                        },
                        modifier = Modifier.testTag("back-confirm"),
                    ) {
                        Text(stringResource(if (leaving) R.string.rd_leave_confirm_action else R.string.rd_back_confirm_action))
                    }
                },
                dismissButton = {
                    TextButton(
                        onClick = { pendingBackConfirmation = BackConfirmationKind.NONE },
                        modifier = Modifier.testTag("back-cancel"),
                    ) {
                        Text(stringResource(R.string.rd_back_stay_action))
                    }
                },
            )
        }
    }
}

internal enum class BackConfirmationKind { NONE, BACK_PAGE, LEAVE_ONBOARDING }

internal fun backConfirmationKind(step: StepState): BackConfirmationKind {
    val current = step.currentStep
    if (current in TERMINAL_BACK_STEPS || current in NO_INPUT_BACK_STEPS) {
        return BackConfirmationKind.NONE
    }
    return if (current == GET_STARTED || current == MOBILE_PAN || !step.canGoBack) {
        BackConfirmationKind.LEAVE_ONBOARDING
    } else {
        BackConfirmationKind.BACK_PAGE
    }
}

private val TERMINAL_BACK_STEPS = setOf(
    UNDER_REVIEW,
    ALREADY_REGISTERED,
    APPLICATION_RECEIVED,
    REKYC_RECEIVED,
)

private val NO_INPUT_BACK_STEPS = setOf(
    AADHAAR_METHOD,
    BANK_ACCOUNT,
    BANK_NAME_MISMATCH,
    DOCUMENTS,
    PENNY_DROP,
    REVIEW,
    REKYC_REQUIREMENTS,
    REKYC_CORRECTIONS,
    REKYC_REVIEW,
    REKYC_SUBMIT,
)

@Composable
internal fun LocalizedScreen(locale: OnboardingLocale, content: @Composable () -> Unit) {
    val context = LocalContext.current
    val configuration = LocalConfiguration.current
    val localized = remember(context, configuration, locale) {
        val resources = context.createConfigurationContext(Configuration(configuration).apply {
            setLocale(Locale.forLanguageTag(if (locale == OnboardingLocale.HI) "hi" else "en"))
        }).resources
        // Wrap the Activity-backed context so startActivity and owner lookups still resolve; only resources change.
        object : ContextWrapper(context) {
            override fun getResources(): Resources = resources
        }
    }
    CompositionLocalProvider(
        LocalContext provides localized,
        LocalConfiguration provides localized.resources.configuration,
        content = content,
    )
}

@Composable
private fun StepPage(
    state: OnboardingUiState,
    step: StepState,
    viewModel: OnboardingViewModel,
    onRequestBack: () -> Unit,
    onOpenCamera: (DocumentKind) -> Unit,
    isWebViewOpen: Boolean = false,
    onOpenWebView: (OnboardingStep) -> Unit = {},
) {
    val onBack = onRequestBack
    val submit: (StepInput) -> Unit = { viewModel.continueStep(step.currentStep, it) }
    val formStep = step.config?.formStepFor(step.currentStep)
    val bar = remember(step.currentStep) { PrimaryBarState() }
    val snackbarHostState = remember { SnackbarHostState() }
    val scope = rememberCoroutineScope()
    val showSnackbar: (String) -> Unit = remember(snackbarHostState) {
        { message ->
            scope.launch {
                snackbarHostState.currentSnackbarData?.dismiss()
                snackbarHostState.showSnackbar(message)
            }
        }
    }
    val (stepIndex, stepTotal) = stepProgress(step)
    val entryStatus = step.currentStep in setOf(UNDER_REVIEW, ALREADY_REGISTERED)
    val showProgress = !entryStatus && step.currentStep != GET_STARTED
    val showBackInBar = !entryStatus && step.currentStep !in setOf(APPLICATION_RECEIVED, REKYC_RECEIVED)

    CompositionLocalProvider(
        LocalPrimaryBar provides bar,
        LocalShowSnackbar provides showSnackbar,
    ) {
        Scaffold(
            containerColor = MaterialTheme.colorScheme.background,
            snackbarHost = { SnackbarHost(snackbarHostState) },
            topBar = {
                Surface(color = MaterialTheme.colorScheme.surface) {
                    Column(modifier = Modifier.fillMaxWidth().statusBarsPadding()) {
                        Row(
                            modifier = Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            if (showBackInBar) {
                                IconButton(
                                    onClick = onBack,
                                    enabled = !state.busy,
                                    modifier = Modifier.testTag("top-back"),
                                ) {
                                    Icon(
                                        painter = painterResource(
                                            if (step.currentStep == GET_STARTED) R.drawable.rd_ic_close else R.drawable.rd_ic_back,
                                        ),
                                        contentDescription = stringResource(
                                            if (step.currentStep == GET_STARTED) R.string.rd_cancel else R.string.rd_back,
                                        ),
                                    )
                                }
                            } else {
                                Spacer(Modifier.width(12.dp))
                            }
                            Column(
                                modifier = Modifier.weight(1f).padding(end = 12.dp),
                                verticalArrangement = Arrangement.spacedBy(2.dp),
                            ) {
                                Text(
                                    text = stringResource(step.currentStep.title),
                                    style = MaterialTheme.typography.titleLarge,
                                    modifier = Modifier.testTag("step-${step.currentStep.name}").semantics { heading() },
                                )
                                if (showProgress) Row(
                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Text(
                                        text = stringResource(R.string.rd_step_progress, stepIndex, stepTotal),
                                        style = MaterialTheme.typography.labelMedium,
                                        color = MaterialTheme.colorScheme.primary,
                                        modifier = Modifier.testTag("step-count"),
                                    )
                                    val singleNext = step.allowedNextSteps.singleOrNull()
                                    if (singleNext != null) {
                                        Text(
                                            text = "· ${stringResource(R.string.rd_progress_next, stringResource(singleNext.title))}",
                                            style = MaterialTheme.typography.bodySmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        )
                                    }
                                }
                            }
                        }
                        if (showProgress) LinearProgressIndicator(
                            progress = { stepIndex.toFloat() / stepTotal.toFloat() },
                            modifier = Modifier.fillMaxWidth().height(4.dp).testTag("step-progress"),
                            trackColor = MaterialTheme.colorScheme.surfaceVariant,
                        )
                        HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
                    }
                }
            },
            bottomBar = {
                if (bar.visible && formStep == null) {
                    Surface(
                        color = MaterialTheme.colorScheme.surface,
                        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
                    ) {
                        Box(
                            modifier = Modifier.fillMaxWidth()
                                .navigationBarsPadding()
                                .imePadding()
                                .padding(horizontal = 20.dp, vertical = 12.dp),
                        ) {
                            Button(
                                onClick = { bar.onClick() },
                                enabled = bar.enabled,
                                shape = FieldShape,
                                modifier = Modifier.fillMaxWidth().height(48.dp).testTag("step-continue"),
                            ) {
                                if (bar.busy) {
                                    CircularProgressIndicator(
                                        modifier = Modifier.size(18.dp),
                                        strokeWidth = 2.dp,
                                        color = MaterialTheme.colorScheme.onPrimary,
                                    )
                                    Spacer(Modifier.width(8.dp))
                                }
                                Text(stringResource(if (bar.busy) (state.busyLabelRes ?: bar.labelRes) else bar.labelRes))
                            }
                        }
                    }
                }
            },
        ) { innerPadding ->
            if (formStep != null) {
                OnboardingFormStepHost(
                    step = step,
                    formStep = formStep,
                    model = viewModel,
                    modifier = Modifier.fillMaxSize().padding(innerPadding),
                )
            } else {
                Column(
                    modifier = Modifier.fillMaxSize()
                        .padding(innerPadding)
                        .verticalScroll(rememberScrollState())
                        .padding(horizontal = 20.dp, vertical = 16.dp),
                    verticalArrangement = Arrangement.spacedBy(16.dp),
                ) {
                    Reference(step.applicationRef, step.mobileMasked, step.panMasked)
                    if (step.currentStep == MOBILE_PAN) {
                        otpDeliveryError(state.smsDelivery)?.let { StepErrorText(it) }
                    }
                    when (step.currentStep) {
                        GET_STARTED -> WelcomeScreen(
                            locale = state.locale,
                            config = step.config,
                            agentType = step.agentType,
                            busy = state.busy,
                            onSelect = viewModel::selectLocale,
                            onContinue = { submit(StepInput.Language(state.locale)) },
                        )
                        UNDER_REVIEW, ALREADY_REGISTERED -> EntryStatusScreen(step, state.busy, onBack)
                        MOBILE_PAN -> MobilePanScreen(
                            viewModel.mobile, viewModel.pan, state.busy,
                            onContinue = { mobile, pan -> submit(StepInput.Identity(mobile, pan)) },
                            onBack = onBack,
                            bffErrors = state.fieldErrors,
                            mobileLocked = state.isAssisted,
                        )
                        MOBILE_OTP, EMAIL_OTP -> {
                            step.otp?.let {
                                ApplicationOtp(
                                    it, state.busy, step.currentStep, viewModel, state.smsDelivery,
                                    isAssisted = state.isAssisted,
                                )
                            }
                        }
                        EMAIL -> EmailScreen(
                            viewModel.draft(EMAIL, DraftField.EMAIL, step.details.personal.email.ifBlank { viewModel.email }),
                            state.busy, { submit(StepInput.Email(it)) }, onBack,
                            onEdit = { viewModel.saveDraft(EMAIL, DraftField.EMAIL, it) },
                            bffErrors = state.fieldErrors,
                        )
                        AGENT_TYPE -> AgentTypeScreen(step.agentType, state.busy, submit, onBack)
                        else -> ApplicationStep(
                            step = step,
                            busy = state.busy,
                            model = viewModel,
                            onOpenCamera = onOpenCamera,
                            isWebViewOpen = isWebViewOpen,
                            onOpenWebView = { onOpenWebView(step.currentStep) },
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun WelcomeScreen(
    locale: OnboardingLocale,
    config: OnboardingConfigDto?,
    agentType: AgentType?,
    busy: Boolean,
    onSelect: (OnboardingLocale) -> Unit,
    onContinue: () -> Unit,
) {
    Row(
        modifier = Modifier.fillMaxWidth().selectableGroup(),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        listOf(OnboardingLocale.EN to "English", OnboardingLocale.HI to "हिन्दी").forEach { (option, label) ->
            val selected = option == locale
            Surface(
                shape = FieldShape,
                color = if (selected) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surface,
                border = BorderStroke(
                    width = if (selected) 1.5.dp else 1.dp,
                    color = if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outlineVariant,
                ),
                modifier = Modifier
                    .weight(1f)
                    .testTag("choice-$option")
                    .selectable(selected, enabled = !busy, role = Role.RadioButton) { onSelect(option) },
            ) {
                Box(
                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        text = label,
                        style = MaterialTheme.typography.labelLarge,
                        color = if (selected) MaterialTheme.colorScheme.onPrimaryContainer else MaterialTheme.colorScheme.onSurface,
                    )
                }
            }
        }
    }

    val dark = isSystemInDarkTheme()
    val bandColor = if (dark) OnboardingBrandColors.bandDark else OnboardingBrandColors.bandLight
    Surface(
        shape = CardShape,
        color = bandColor,
        modifier = Modifier.fillMaxWidth(),
    ) {
        Row(
            modifier = Modifier.padding(16.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Image(
                painter = painterResource(R.drawable.rd_ic_onboarding_mark),
                contentDescription = null,
                modifier = Modifier.size(44.dp),
            )
            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(
                    text = stringResource(R.string.rd_onboarding_label),
                    style = MaterialTheme.typography.labelMedium,
                    color = androidx.compose.ui.graphics.Color(0xFFB3BBC7),
                )
                Text(
                    text = stringResource(R.string.rd_welcome_subtitle),
                    style = MaterialTheme.typography.bodyMedium,
                    color = androidx.compose.ui.graphics.Color.White,
                )
            }
        }
    }

    val groups = remember(config, agentType) { welcomeGroupLabels(config, agentType) }
    RdSectionCard(title = R.string.rd_welcome_checklist_title) {
        groups.forEach { groupRes ->
            Row(
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Icon(
                    painter = painterResource(R.drawable.rd_ic_check_circle),
                    contentDescription = null,
                    tint = MaterialTheme.colorScheme.primary,
                    modifier = Modifier.size(18.dp),
                )
                Text(
                    text = stringResource(groupRes),
                    style = MaterialTheme.typography.bodyMedium,
                )
            }
        }
        HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
        Row(
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Icon(
                painter = painterResource(R.drawable.rd_ic_clock),
                contentDescription = null,
                tint = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.size(16.dp),
            )
            Text(
                text = stringResource(R.string.rd_welcome_time_estimate),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
    StepButtons(
        busy = busy,
        continueLabel = R.string.rd_start_application,
        onContinue = onContinue,
        onBack = null,
    )
}

internal fun welcomeGroupLabels(config: OnboardingConfigDto?, agentType: AgentType?): List<Int> {
    if (config == null) {
        return listOf(
            R.string.rd_welcome_group_personal,
            R.string.rd_welcome_group_business,
            R.string.rd_welcome_group_bank,
            R.string.rd_welcome_group_documents,
            R.string.rd_welcome_group_review,
        )
    }
    return config.activeMainSteps(agentType).mapNotNull { stepId ->
        when (stepId) {
            ConfigStepId.PERSONAL,
            ConfigStepId.PAN,
            ConfigStepId.AADHAAR,
            ConfigStepId.ADDRESS,
            ConfigStepId.DECLARATIONS,
            -> R.string.rd_welcome_group_personal
            ConfigStepId.BUSINESS -> R.string.rd_welcome_group_business
            ConfigStepId.BANK -> R.string.rd_welcome_group_bank
            ConfigStepId.DOCUMENTS -> R.string.rd_welcome_group_documents
            ConfigStepId.REVIEW,
            ConfigStepId.ESIGN,
            -> R.string.rd_welcome_group_review
            else -> null
        }
    }.distinct().ifEmpty {
        listOf(
            R.string.rd_welcome_group_personal,
            R.string.rd_welcome_group_business,
            R.string.rd_welcome_group_bank,
            R.string.rd_welcome_group_documents,
        )
    }
}

@Composable
private fun EntryStatusScreen(step: StepState, busy: Boolean, onClose: () -> Unit) {
    val locale = LocalConfiguration.current.locales[0]
    step.submittedAt?.let { timestamp ->
        val date = remember(timestamp, locale) {
            Iso.parse(timestamp)?.let { millis ->
                DateFormat.getDateInstance(DateFormat.MEDIUM, locale).apply {
                    timeZone = TimeZone.getTimeZone("Asia/Kolkata")
                }.format(Date(millis))
            } ?: timestamp
        }
        Text(stringResource(R.string.rd_onboarding_submitted_date, date))
    }
    StepButtons(busy, onContinue = onClose, onBack = null, continueLabel = R.string.rd_close)
}

@Composable
private fun AgentTypeScreen(
    initial: AgentType?,
    busy: Boolean,
    submit: (StepInput) -> Unit,
    onBack: () -> Unit,
) {
    var type by remember(initial) { mutableStateOf(initial) }
    Choices(
        options = listOf(
            AgentType.AGENT to stringResource(R.string.rd_agent),
            AgentType.DISTRIBUTOR to stringResource(R.string.rd_distributor),
        ),
        selected = type,
        busy = busy,
        onSelect = { type = it },
    )
    StepButtons(busy, ready = type != null, onContinue = { type?.let { submit(StepInput.Type(it)) } }, onBack = onBack)
}

@Composable
internal fun <T> Choices(options: List<Pair<T, String>>, selected: T?, busy: Boolean, onSelect: (T) -> Unit) {
    Column(Modifier.selectableGroup(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        options.forEach { (value, label) ->
            val isSelected = value == selected
            Surface(
                shape = FieldShape,
                color = if (isSelected) MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.45f)
                else MaterialTheme.colorScheme.surface,
                border = BorderStroke(
                    width = if (isSelected) 1.5.dp else 1.dp,
                    color = if (isSelected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outlineVariant,
                ),
                modifier = Modifier.fillMaxWidth()
                    .testTag("choice-$value")
                    .selectable(isSelected, enabled = !busy, role = Role.RadioButton, onClick = { onSelect(value) }),
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 12.dp),
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    RadioButton(selected = isSelected, onClick = null, enabled = !busy)
                    Text(label, style = MaterialTheme.typography.bodyLarge)
                }
            }
        }
    }
}

@Composable
internal fun StepButtons(
    busy: Boolean,
    onContinue: () -> Unit,
    onBack: (() -> Unit)?,
    ready: Boolean = true,
    continueLabel: Int = R.string.rd_continue,
    backLabel: Int = R.string.rd_back,
) {
    val bar = LocalPrimaryBar.current
    if (bar != null) {
        val currentClick by rememberUpdatedState(onContinue)
        DisposableEffect(bar, continueLabel, ready, busy) {
            bar.labelRes = continueLabel
            bar.enabled = !busy && ready
            bar.busy = busy
            bar.onClick = { currentClick() }
            bar.visible = true
            onDispose { bar.visible = false }
        }
    } else {
        Button(
            onClick = onContinue,
            enabled = !busy && ready,
            shape = FieldShape,
            modifier = Modifier.fillMaxWidth().height(48.dp).testTag("step-continue"),
        ) {
            Text(stringResource(continueLabel))
        }
        if (onBack != null) {
            TextButton(onClick = onBack, enabled = !busy, modifier = Modifier.fillMaxWidth().height(48.dp).testTag("step-back")) {
                Text(stringResource(backLabel))
            }
        }
    }
}

@Composable
internal fun StepErrorText(message: String, tag: String = "step-error") {
    Text(
        message,
        color = MaterialTheme.colorScheme.error,
        style = MaterialTheme.typography.bodyMedium,
        modifier = Modifier.testTag(tag).semantics { liveRegion = LiveRegionMode.Polite },
    )
}
