package dev.rd.kit.demo

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import dev.rd.kit.core.FieldKit
import dev.rd.kit.core.KitEnvironment
import dev.rd.kit.core.SimulatedAttendance
import dev.rd.kit.core.SimulatedBackend
import dev.rd.kit.core.config.JourneyConfig
import dev.rd.kit.core.config.SdkConfigJson
import dev.rd.kit.forms.FormResult
import dev.rd.kit.forms.FormsKit
import dev.rd.kit.forms.attendance.AttendanceTodayResult
import dev.rd.kit.forms.ui.JourneyHost
import dev.rd.kit.ui.components.KitAppearanceSelector
import dev.rd.kit.ui.components.KitBandHeader
import dev.rd.kit.ui.components.KitButton
import dev.rd.kit.ui.components.KitButtonVariant
import dev.rd.kit.ui.components.KitCard
import dev.rd.kit.ui.components.KitSegmentedTabs
import dev.rd.kit.ui.components.KitTextField
import dev.rd.kit.ui.theme.KitAppearance
import dev.rd.kit.ui.theme.KitPalette
import dev.rd.kit.ui.theme.KitTheme
import kotlinx.coroutines.launch

internal enum class AttendanceTarget(val label: String) {
    FAKE("Fake backend"),
    BFF("Local deploy"),
}

/**
 * Runs `contracts/sdk-config/samples/journey-attendance.json` through `:forms` ([JourneyHost]): today status,
 * location gate, liveness selfie, confirm, submit. "Fake backend" serves [SimulatedBackend.attendance] over
 * loopback HTTP; "Local deploy" uses the BFF with the bearer token (needs the `attendance` journey scope).
 */
@Composable
internal fun AttendancePageScreen(
    palette: KitPalette,
    onSelectPalette: (KitPalette) -> Unit,
    appearance: KitAppearance,
    onSelectAppearance: (KitAppearance) -> Unit,
    environment: KitEnvironment,
    onUseFakeBackend: (origin: String) -> Unit,
    onRestoreEnvironment: () -> Unit,
    onBack: () -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val fake = remember { AttendanceFakeServer() }
    val fakeLog by fake.log.collectAsState()

    var targetName by rememberSaveable { mutableStateOf(AttendanceTarget.FAKE.name) }
    val target = AttendanceTarget.valueOf(targetName)
    var scenarioName by rememberSaveable { mutableStateOf(SimulatedAttendance.Scenario.NORMAL.name) }
    var token by rememberSaveable { mutableStateOf(DemoSession.bearer.orEmpty()) }
    var lastResult by remember { mutableStateOf("No journey run yet.") }
    var todayText by remember { mutableStateOf("Not checked yet.") }
    var running by remember { mutableStateOf<JourneyConfig?>(null) }
    var usedFake by remember { mutableStateOf(false) }
    val restore by rememberUpdatedState(onRestoreEnvironment)
    val fakeWasUsed by rememberUpdatedState(usedFake)

    DisposableEffect(Unit) {
        onDispose {
            fake.stop()
            if (fakeWasUsed) restore()
        }
    }

    fun useFake() {
        SimulatedBackend.attendance.scenario = SimulatedAttendance.Scenario.valueOf(scenarioName)
        fake.start()
        if (!usedFake) {
            val locale = FieldKit.strings.currentLocale.value
            onUseFakeBackend(fake.origin)
            usedFake = true
            FieldKit.strings.setLocale(locale)
        }
    }

    fun useBff() {
        if (usedFake) {
            restore()
            usedFake = false
        }
    }

    val journey = running
    if (journey != null) {
        JourneyHost(
            journeyId = journey.id,
            initialJourney = journey,
            allowDraftResume = false,
            onResult = { result ->
                lastResult = describeAttendance(result)
                running = null
            },
        )
        return
    }

    Scaffold(
        containerColor = KitTheme.colors.background,
        topBar = {
            KitBandHeader(
                title = "Attendance",
                subtitle = "Location gate, liveness selfie, check-in / check-out",
                onBack = onBack,
                backContentDescription = "Back",
            )
        },
    ) { innerPadding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
                .verticalScroll(rememberScrollState())
                .padding(KitTheme.spacing.lg)
                .testTag("demo-attendance-page"),
            verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
        ) {
            KitCard {
                Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm)) {
                    Text("Backend", style = KitTheme.type.sectionTitle, color = KitTheme.colors.textPrimary)
                    KitSegmentedTabs(
                        tabs = AttendanceTarget.entries,
                        selected = target,
                        onSelect = { targetName = it.name },
                        tabLabel = { it.label },
                        tabTestTag = { "demo-attendance-target-${it.name}" },
                    )
                    if (target == AttendanceTarget.FAKE) {
                        Text(
                            text = "Debug-only server on 127.0.0.1 (in-memory): today, selfie upload, events with the real status and problem codes.",
                            style = KitTheme.type.small,
                            color = KitTheme.colors.textSecondary,
                        )
                        KitSegmentedTabs(
                            tabs = SimulatedAttendance.Scenario.entries,
                            selected = SimulatedAttendance.Scenario.valueOf(scenarioName),
                            onSelect = {
                                scenarioName = it.name
                                SimulatedBackend.attendance.scenario = it
                            },
                            tabLabel = { it.label },
                            scrollable = true,
                            tabTestTag = { "demo-attendance-scenario-${it.name}" },
                        )
                        KitButton(
                            label = "Reset today",
                            variant = KitButtonVariant.Outline,
                            onClick = {
                                SimulatedBackend.attendance.reset()
                                fake.clearLog()
                                todayText = "Reset. Not checked yet."
                            },
                            modifier = Modifier.testTag("demo-attendance-reset"),
                        )
                    } else {
                        Text(
                            text = if (environment == KitEnvironment.LIVE) {
                                "Calls the local deploy through the :core HTTP client."
                            } else {
                                "Backend is 'Fake backend' in Developer settings. Switch to 'Local deploy' first."
                            },
                            style = KitTheme.type.small,
                            color = KitTheme.colors.textSecondary,
                        )
                        KitTextField(
                            value = token,
                            onValueChange = {
                                token = it
                                DemoSession.bearer = it
                            },
                            label = "SDK bearer token (journey scope: attendance)",
                            modifier = Modifier.testTag("demo-attendance-token"),
                        )
                    }
                }
            }

            KitCard {
                Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm)) {
                    Text("Today", style = KitTheme.type.sectionTitle, color = KitTheme.colors.textPrimary)
                    KitButton(
                        label = "Refresh today status",
                        variant = KitButtonVariant.Outline,
                        onClick = {
                            if (target == AttendanceTarget.FAKE) useFake() else useBff()
                            scope.launch { todayText = describeToday(FormsKit.attendanceToday()) }
                        },
                        modifier = Modifier.testTag("demo-attendance-today"),
                    )
                    Text(
                        text = todayText,
                        style = KitTheme.type.small,
                        color = KitTheme.colors.textSecondary,
                        modifier = Modifier.testTag("demo-attendance-today-text"),
                    )
                }
            }

            KitCard {
                Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm)) {
                    Text("Look", style = KitTheme.type.sectionTitle, color = KitTheme.colors.textPrimary)
                    val currentLocale by FieldKit.strings.currentLocale.collectAsState()
                    val enabledLocales by FieldKit.strings.enabledLocales.collectAsState()
                    if (enabledLocales.isNotEmpty()) {
                        KitSegmentedTabs(
                            tabs = enabledLocales,
                            selected = enabledLocales.firstOrNull { it.tag == currentLocale } ?: enabledLocales.first(),
                            onSelect = { FieldKit.strings.setLocale(it.tag) },
                            tabLabel = { it.nativeName },
                        )
                    }
                    KitAppearanceSelector(selected = appearance, onSelect = onSelectAppearance)
                    KitPaletteSelector(selected = palette, onSelect = onSelectPalette)
                }
            }

            KitButton(
                label = "Start attendance",
                onClick = {
                    if (target == AttendanceTarget.FAKE) useFake() else useBff()
                    val raw = context.assets.open("journey-attendance.json").bufferedReader().use { it.readText() }
                    running = SdkConfigJson.decodeFromString(raw)
                },
                modifier = Modifier.testTag("demo-attendance-start"),
            )

            KitCard {
                Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.xs)) {
                    Text("Last FormResult", style = KitTheme.type.sectionTitle, color = KitTheme.colors.textPrimary)
                    Text(
                        text = lastResult,
                        style = KitTheme.type.small,
                        color = KitTheme.colors.textSecondary,
                        modifier = Modifier.testTag("demo-attendance-result"),
                    )
                }
            }

            if (target == AttendanceTarget.FAKE) {
                KitCard {
                    Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.xs)) {
                        Text("Fake server requests (in order)", style = KitTheme.type.sectionTitle, color = KitTheme.colors.textPrimary)
                        Text(
                            text = if (fakeLog.isEmpty()) "None yet." else fakeLog.joinToString("\n"),
                            style = KitTheme.type.small,
                            color = KitTheme.colors.textSecondary,
                            modifier = Modifier.testTag("demo-attendance-fake-log"),
                        )
                    }
                }
            }
        }
    }
}

private fun describeToday(r: AttendanceTodayResult): String = when (r) {
    is AttendanceTodayResult.Success ->
        "next=${r.today.nextAction.wire}, in=${r.today.checkIn?.recordedAt ?: "-"}, out=${r.today.checkOut?.recordedAt ?: "-"}"
    is AttendanceTodayResult.Failure -> "Failed(${r.code}: ${r.message})"
}

private fun describeAttendance(result: FormResult): String = when (result) {
    is FormResult.Completed ->
        "Completed(ref=${result.submissionRef}, duplicate=${result.duplicate}, at=${result.recordedAt}, msg=${result.message})"
    is FormResult.Queued -> "Queued(localId=${result.localId})"
    is FormResult.HostAction -> "HostAction(${result.actionId})"
    is FormResult.Cancelled -> "Cancelled(step=${result.stepId})"
    is FormResult.PermissionDenied -> "PermissionDenied(${result.kind})"
    is FormResult.Failed -> "Failed(${result.code}: ${result.message})"
}
