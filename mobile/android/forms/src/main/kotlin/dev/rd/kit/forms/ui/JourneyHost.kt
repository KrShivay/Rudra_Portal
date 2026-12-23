package dev.rd.kit.forms.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Scaffold
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.testTagsAsResourceId
import dev.rd.kit.core.FieldKit
import dev.rd.kit.core.KitEnvironment
import dev.rd.kit.core.config.CaptureStep
import dev.rd.kit.core.config.ChoiceStep
import dev.rd.kit.core.config.FormStep
import dev.rd.kit.core.config.HostActionStep
import dev.rd.kit.core.config.JourneyConfig
import dev.rd.kit.core.config.ResultStep
import dev.rd.kit.core.config.ReviewStep
import dev.rd.kit.core.config.ScheduleStep
import dev.rd.kit.core.config.SdkConfigJson
import dev.rd.kit.core.config.SubmitStep
import dev.rd.kit.core.config.UnsupportedStep
import dev.rd.kit.core.http.ApiPaths
import dev.rd.kit.core.repo.ConfigRepository
import dev.rd.kit.forms.FormConfigValidator
import dev.rd.kit.forms.FormResult
import dev.rd.kit.forms.FormsStrings
import dev.rd.kit.forms.JourneyViewModel
import dev.rd.kit.forms.OptionsRepository
import dev.rd.kit.ui.components.KitButton
import dev.rd.kit.ui.components.KitButtonVariant
import dev.rd.kit.ui.components.KitErrorState
import dev.rd.kit.ui.components.KitModalDialog
import dev.rd.kit.ui.components.KitStepperHeader
import dev.rd.kit.ui.components.KitStickyBottomBar
import dev.rd.kit.ui.theme.KitTheme
import java.io.File

@OptIn(ExperimentalComposeUiApi::class)
@Composable
fun JourneyHost(
    journeyId: String,
    initialJourney: JourneyConfig? = null,
    prefill: Map<String, Any?> = emptyMap(),
    allowDraftResume: Boolean = true,
    fieldRegistry: FieldRegistry = remember { FieldRegistry.default() },
    onResult: (FormResult) -> Unit,
    modifier: Modifier = Modifier,
) {
    val context = LocalContext.current
    var loadedJourney by remember(journeyId, initialJourney) { mutableStateOf(initialJourney) }
    var loadError by remember(journeyId, initialJourney) { mutableStateOf<String?>(null) }
    var reloadTick by remember { mutableStateOf(0) }

    LaunchedEffect(journeyId, initialJourney, reloadTick) {
        if (initialJourney != null) {
            loadedJourney = initialJourney
            loadError = null
            return@LaunchedEffect
        }
        if (!FieldKit.isInitialized) {
            loadError = "FieldKit is not initialized"
            return@LaunchedEffect
        }
        if (FieldKit.config.environment == KitEnvironment.SIMULATED) {
            loadError = "No bundled journey provided for '$journeyId'"
            return@LaunchedEffect
        }
        try {
            val repo = ConfigRepository(
                cacheDir = File(context.filesDir, "rd-kit/config"),
                cacheKey = "journey_$journeyId",
                path = ApiPaths.journeyById(journeyId),
                bundledDefault = { throw IllegalStateException("No bundled journey") },
                decode = { SdkConfigJson.decodeFromString(JourneyConfig.serializer(), it) },
                minSdkVersionOf = { it.minSdkVersion },
                currentSdkVersion = FieldKit.config.sdkVersion,
            )
            val state = repo.fetchAndPin(FieldKit.httpClient, requiresAuth = true)
            state.requireSupportedSdk()
            loadedJourney = state.value
            loadError = null
        } catch (e: Exception) {
            loadError = e.message ?: "Unable to load journey"
        }
    }

    Box(
        modifier = modifier
            .fillMaxSize()
            .semantics { testTagsAsResourceId = true }
            .testTag("forms-screen"),
    ) {
        when {
            loadError != null -> {
                KitErrorState(
                    title = FormsStrings.chrome("sdk.chrome.outcome.failedTitle", "Request failed"),
                    message = loadError ?: "Unable to load journey",
                    retryLabel = FormsStrings.chrome("sdk.chrome.retry", "Try again"),
                    onRetry = { reloadTick++ },
                    modifier = Modifier
                        .align(Alignment.Center)
                        .testTag("forms-load-error"),
                )
            }
            loadedJourney == null -> {
                CircularProgressIndicator(
                    color = KitTheme.colors.primary,
                    modifier = Modifier
                        .align(Alignment.Center)
                        .testTag("forms-loading"),
                )
            }
            else -> {
                val journey = loadedJourney!!
                val sdkVersion = if (FieldKit.isInitialized) FieldKit.config.sdkVersion else "1.0.0"
                val configFailure = remember(journey, sdkVersion, fieldRegistry) {
                    FormConfigValidator.validate(journey, sdkVersion, fieldRegistry.registeredKeys())
                }
                if (configFailure != null) {
                    LaunchedEffect(configFailure) {
                        onResult(configFailure)
                    }
                } else {
                    AttendanceGate(journey = journey, prefill = prefill, onResult = onResult) { effectivePrefill ->
                        val vm = remember(journey.id, journey.version) {
                            JourneyViewModel.create(
                                context = context,
                                journey = journey,
                                prefill = effectivePrefill,
                                allowDraftResume = allowDraftResume,
                            )
                        }
                        val optionsRepo = remember(context) { OptionsRepository.fromFieldKit(context.filesDir) }
                        JourneyScreen(
                            viewModel = vm,
                            fieldRegistry = fieldRegistry,
                            optionsRepository = optionsRepo,
                            onResult = onResult,
                        )
                    }
                }
            }
        }
    }
}

@Composable
fun JourneyScreen(
    viewModel: JourneyViewModel,
    fieldRegistry: FieldRegistry = remember { FieldRegistry.default() },
    optionsRepository: OptionsRepository? = null,
    onResult: (FormResult) -> Unit,
    modifier: Modifier = Modifier,
) {
    val context = LocalContext.current
    val resolvedOptionsRepo = optionsRepository ?: remember(context) {
        OptionsRepository.fromFieldKit(context.filesDir)
    }
    val state by viewModel.state.collectAsState()

    LaunchedEffect(state.terminalResult) {
        state.terminalResult?.let(onResult)
    }

    BackHandler {
        if (!viewModel.onBack()) {
            viewModel.cancelJourney()
        }
    }

    val stepTitle = when (val s = state.currentStep) {
        is CaptureStep -> FormsStrings.text(s.title)
        is ChoiceStep -> FormsStrings.text(s.title)
        is FormStep -> FormsStrings.text(s.title)
        is ScheduleStep -> FormsStrings.text(s.title)
        is ReviewStep -> FormsStrings.text(s.title)
        is SubmitStep -> FormsStrings.text(s.title)
        is ResultStep -> FormsStrings.text(s.title)
        is HostActionStep -> s.title?.let { FormsStrings.text(it) } ?: ""
        is UnsupportedStep -> s.kind
    }

    val showBottomBar = state.currentStep is FormStep ||
        state.currentStep is CaptureStep ||
        state.currentStep is ScheduleStep ||
        state.currentStep is ReviewStep

    val hasBack = state.stepHistory.isNotEmpty() ||
        (state.currentStep is FormStep && state.currentPageIndex > 0)

    Scaffold(
        modifier = modifier.fillMaxSize(),
        containerColor = KitTheme.colors.background,
        topBar = {
            KitStepperHeader(
                stageLabel = stepTitle,
                currentStep = state.currentStepIndex + 1,
                totalSteps = state.totalSteps,
                stepCountLabel = FormsStrings.chrome(
                    "sdk.forms.stepProgress",
                    "Step {current} of {total}",
                    mapOf("current" to (state.currentStepIndex + 1), "total" to state.totalSteps),
                ),
                modifier = Modifier.testTag("forms-stepper"),
            )
        },
        bottomBar = {
            if (showBottomBar) {
                KitStickyBottomBar {
                    if (hasBack) {
                        KitButton(
                            label = FormsStrings.chrome("sdk.chrome.back", "Back"),
                            variant = KitButtonVariant.Outline,
                            onClick = { viewModel.onBack() },
                            modifier = Modifier
                                .weight(1f)
                                .testTag("forms-back"),
                        )
                    }
                    val primaryLabel = if (state.currentStep is ReviewStep) {
                        FormsStrings.chrome("sdk.forms.submit", "Submit")
                    } else {
                        FormsStrings.chrome("sdk.chrome.continue", "Continue")
                    }
                    KitButton(
                        label = primaryLabel,
                        variant = KitButtonVariant.Primary,
                        loading = state.isSubmitting,
                        onClick = { viewModel.onNext() },
                        modifier = Modifier
                            .weight(if (hasBack) 1.5f else 1f)
                            .testTag("forms-next"),
                    )
                }
            }
        },
    ) { innerPadding ->
        val contentMod = Modifier.padding(innerPadding)
        when (val step = state.currentStep) {
            is FormStep -> FormStepContent(
                step = step,
                state = state,
                fieldRegistry = fieldRegistry,
                optionsRepository = resolvedOptionsRepo,
                onValueChange = viewModel::updateValue,
                onAddressPartChange = viewModel::updateAddressPart,
                onBlur = viewModel::validateFieldOnBlur,
                modifier = contentMod,
            )
            is ChoiceStep -> ChoiceStepContent(
                step = step,
                state = state,
                onSelect = viewModel::onChoiceSelected,
                modifier = contentMod,
            )
            is CaptureStep -> CaptureStepContent(
                step = step,
                state = state,
                onValueChange = viewModel::updateValue,
                modifier = contentMod,
            )
            is ScheduleStep -> ScheduleStepContent(
                step = step,
                state = state,
                onValueChange = viewModel::updateValue,
                modifier = contentMod,
            )
            is ReviewStep -> ReviewStepContent(
                step = step,
                state = state,
                onEditStep = viewModel::editStepFromReview,
                modifier = contentMod,
            )
            is SubmitStep -> SubmitStepContent(
                step = step,
                state = state,
                onRetry = viewModel::retrySubmit,
                onBack = { if (!viewModel.onBack()) viewModel.cancelJourney() },
                modifier = contentMod,
            )
            is ResultStep -> ResultStepContent(
                step = step,
                message = viewModel.resolveResultMessage(step, state),
                reference = state.submissionRef,
                onAction = viewModel::onResultAction,
                modifier = contentMod,
            )
            is HostActionStep -> HostActionPlaceholder(step = step, modifier = contentMod)
            is UnsupportedStep -> Unit
        }
    }

    if (state.pendingDraft != null) {
        KitModalDialog(
            title = FormsStrings.chrome("sdk.forms.draft.title", "Resume saved draft?"),
            onDismissRequest = { viewModel.discardDraft() },
            confirmLabel = FormsStrings.chrome("sdk.forms.draft.resume", "Resume"),
            onConfirm = { viewModel.resumeDraft() },
            dismissLabel = FormsStrings.chrome("sdk.forms.draft.startFresh", "Start fresh"),
            onDismiss = { viewModel.discardDraft() },
            dismissible = false,
        ) {
            androidx.compose.material3.Text(
                text = FormsStrings.chrome(
                    "sdk.forms.draft.body",
                    "You have an unsaved draft for this journey. Would you like to continue where you left off?",
                ),
                style = KitTheme.type.body,
                color = KitTheme.colors.textSecondary,
            )
        }
    }
}
