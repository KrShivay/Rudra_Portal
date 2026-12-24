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
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import dev.rd.kit.core.FieldKit
import dev.rd.kit.core.KitEnvironment
import dev.rd.kit.core.config.JourneyConfig
import dev.rd.kit.core.config.SdkConfigJson
import dev.rd.kit.core.config.SubmitFilesConfig
import dev.rd.kit.core.config.SubmitSuccessConfig
import dev.rd.kit.core.config.SubmitWire
import dev.rd.kit.core.config.HttpStatusMatcher
import dev.rd.kit.core.http.ApiPaths
import dev.rd.kit.forms.FormResult
import dev.rd.kit.forms.ui.JourneyHost
import dev.rd.kit.ui.components.KitAppearanceSelector
import dev.rd.kit.ui.components.KitBandHeader
import dev.rd.kit.ui.components.KitButton
import dev.rd.kit.ui.components.KitCard
import dev.rd.kit.ui.components.KitSegmentedTabs
import dev.rd.kit.ui.components.KitTextField
import dev.rd.kit.ui.theme.KitAppearance
import dev.rd.kit.ui.theme.KitPalette
import dev.rd.kit.ui.theme.KitTheme

private const val SFRTA_SAMPLE_ORIGIN = "https://field-backend.example.test"

/** Journeys this page can run; all are shared contract samples. */
internal enum class FieldJourneyOption(val label: String, val asset: String, val prefill: Map<String, Any?>) {
    SHOP_VISIT("Shop visit", "journey-shop-visit.json", mapOf("isAppointment" to "N", "appointmentId" to "")),
    LOAN_VISIT("Loan visit", "journey-loan-visit.json", LOAN_PREFILL),
    LOAN_CALL("Loan call", "journey-loan-call.json", LOAN_PREFILL),
    COLLECTION("Collection", "journey-collection.json", mapOf("isAppointment" to "N", "appointmentId" to "")),
}

/** Demo loan row the host would pass (sfrta passes the loan task item and business info). */
private val LOAN_PREFILL: Map<String, Any?> = mapOf(
    "customerName" to "Demo Customer",
    "customerMobile" to "9876543210",
    "mid" to "MID0001",
    "overdueAmt" to "1200",
    "dpdCount" to "12",
    "edi" to "100",
    "loanId" to listOf("L-1001"),
    "pan" to "ABCDE1234F",
    "nbfcCode" to "NBFC1",
    "eMandateStatus" to "Active",
    "employeeName" to "Demo Officer",
    "employeeEmail" to "officer@example.test",
    "pageName" to "LoanOverdueTasks",
    "businessLatLong" to "28.6200,77.2100",
)

internal enum class ShopVisitTarget(val label: String) {
    BFF("BFF (local deploy)"),
    SFRTA("sfrta mock (offline)"),
}

/**
 * Runs `contracts/sdk-config/samples/journey-shop-visit.json` through `:forms` ([JourneyHost]),
 * either against the BFF (existing `:core` client) or against [MockSfrtaServer]. The journey runs
 * inside this screen so the demo's palette, appearance and language switches apply to it.
 */
@Composable
internal fun ShopVisitPageScreen(
    palette: KitPalette,
    onSelectPalette: (KitPalette) -> Unit,
    appearance: KitAppearance,
    onSelectAppearance: (KitAppearance) -> Unit,
    environment: KitEnvironment,
    onUseMockSfrta: (origin: String) -> Unit,
    onRestoreEnvironment: () -> Unit,
    onBack: () -> Unit,
) {
    val context = LocalContext.current
    val mock = remember { MockSfrtaServer() }
    val mockLog by mock.log.collectAsState()
    val currentLocale by FieldKit.strings.currentLocale.collectAsState()
    val enabledLocales by FieldKit.strings.enabledLocales.collectAsState()

    var targetName by rememberSaveable { mutableStateOf(ShopVisitTarget.SFRTA.name) }
    val target = ShopVisitTarget.valueOf(targetName)
    var scenarioName by rememberSaveable { mutableStateOf(MockSfrtaServer.Scenario.SUCCESS.name) }
    var token by rememberSaveable { mutableStateOf(DemoSession.bearer.orEmpty()) }
    var lastResult by remember { mutableStateOf("No journey run yet.") }
    var journeyName by rememberSaveable { mutableStateOf(FieldJourneyOption.SHOP_VISIT.name) }
    val option = FieldJourneyOption.valueOf(journeyName)
    var running by remember { mutableStateOf<JourneyConfig?>(null) }
    var usedMock by remember { mutableStateOf(false) }
    val restore by rememberUpdatedState(onRestoreEnvironment)
    val mockWasUsed by rememberUpdatedState(usedMock)

    DisposableEffect(Unit) {
        onDispose {
            mock.stop()
            if (mockWasUsed) restore()
        }
    }

    val journey = running
    if (journey != null) {
        JourneyHost(
            journeyId = journey.id,
            initialJourney = journey,
            prefill = option.prefill,
            allowDraftResume = false,
            onResult = { result ->
                lastResult = describe(result)
                running = null
            },
        )
        return
    }

    Scaffold(
        containerColor = KitTheme.colors.background,
        topBar = {
            KitBandHeader(
                title = "Shop visit",
                subtitle = "sfrta journey on the forms engine",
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
                .testTag("demo-shopvisit-page"),
            verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
        ) {
            KitCard {
                Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm)) {
                    Text("Journey", style = KitTheme.type.sectionTitle, color = KitTheme.colors.textPrimary)
                    KitSegmentedTabs(
                        tabs = FieldJourneyOption.entries,
                        selected = option,
                        onSelect = { journeyName = it.name },
                        tabLabel = { it.label },
                        tabTestTag = { "demo-shopvisit-journey-${it.name}" },
                    )
                }
            }

            KitCard {
                Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm)) {
                    Text("Target", style = KitTheme.type.sectionTitle, color = KitTheme.colors.textPrimary)
                    KitSegmentedTabs(
                        tabs = ShopVisitTarget.entries,
                        selected = target,
                        onSelect = { targetName = it.name },
                        tabLabel = { it.label },
                        tabTestTag = { "demo-shopvisit-target-${it.name}" },
                    )
                    if (target == ShopVisitTarget.BFF) {
                        Text(
                            text = if (environment == KitEnvironment.LIVE) {
                                "Posts to the local deploy through the :core HTTP client."
                            } else {
                                "Backend is 'Fake backend': submit is simulated. Switch to 'Local deploy' in Developer settings."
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
                            label = "SDK bearer token",
                            modifier = Modifier.testTag("demo-shopvisit-token"),
                        )
                    } else {
                        Text(
                            text = "Debug-only server on 127.0.0.1: uploadImage, responseCode mapping, SSO HTML = session expired.",
                            style = KitTheme.type.small,
                            color = KitTheme.colors.textSecondary,
                        )
                        KitSegmentedTabs(
                            tabs = MockSfrtaServer.Scenario.entries,
                            selected = MockSfrtaServer.Scenario.valueOf(scenarioName),
                            onSelect = {
                                scenarioName = it.name
                                mock.scenario = it
                            },
                            tabLabel = { it.label },
                            scrollable = true,
                            tabTestTag = { "demo-shopvisit-scenario-${it.name}" },
                        )
                    }
                }
            }

            KitCard {
                Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm)) {
                    Text("Look", style = KitTheme.type.sectionTitle, color = KitTheme.colors.textPrimary)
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
                label = "Start ${option.label.lowercase()}",
                onClick = {
                    val raw = context.assets.open(option.asset).bufferedReader().use { it.readText() }
                    if (target == ShopVisitTarget.SFRTA) {
                        mock.scenario = MockSfrtaServer.Scenario.valueOf(scenarioName)
                        mock.start()
                        mock.clearLog()
                        val locale = FieldKit.strings.currentLocale.value
                        onUseMockSfrta(mock.origin)
                        usedMock = true
                        FieldKit.strings.setLocale(locale)
                        running = SdkConfigJson.decodeFromString(raw.replace(SFRTA_SAMPLE_ORIGIN, mock.origin))
                    } else {
                        running = forBff(SdkConfigJson.decodeFromString(raw))
                    }
                },
                modifier = Modifier.testTag("demo-shopvisit-start"),
            )

            KitCard {
                Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.xs)) {
                    Text("Last FormResult", style = KitTheme.type.sectionTitle, color = KitTheme.colors.textPrimary)
                    Text(
                        text = lastResult,
                        style = KitTheme.type.small,
                        color = KitTheme.colors.textSecondary,
                        modifier = Modifier.testTag("demo-shopvisit-result"),
                    )
                }
            }

            if (target == ShopVisitTarget.SFRTA) {
                KitCard {
                    Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.xs)) {
                        Text("Mock requests (in order)", style = KitTheme.type.sectionTitle, color = KitTheme.colors.textPrimary)
                        Text(
                            text = if (mockLog.isEmpty()) "None yet." else mockLog.joinToString("\n"),
                            style = KitTheme.type.small,
                            color = KitTheme.colors.textSecondary,
                            modifier = Modifier.testTag("demo-shopvisit-mock-log"),
                        )
                    }
                }
            }
        }
    }
}

/**
 * BFF variant of the sample: same steps and fields; every target uses `wire = BFF` (raw-byte photo upload to
 * the SDK file route, then `{journeyVersion, values, files}` to the SDK form route).
 */
internal fun forBff(source: JourneyConfig): JourneyConfig = source.copy(
    allowedOrigins = emptyList(),
    submitTargets = source.submitTargets.mapValues { (_, t) ->
        t.copy(
            endpoint = "bff:${ApiPaths.formSubmit(source.id)}",
            files = t.files?.let {
                SubmitFilesConfig(
                    mode = it.mode,
                    uploadEndpoint = null,
                    fileField = "file",
                    resultPath = "fileRef",
                    fileNamePattern = it.fileNamePattern,
                )
            },
            success = SubmitSuccessConfig(httpStatus = HttpStatusMatcher.TwoXx),
            messagePath = "message",
            referencePath = "reference",
            sessionExpired = null,
            wire = SubmitWire.BFF,
        )
    },
)

private fun describe(result: FormResult): String = when (result) {
    is FormResult.Completed -> "Completed(${result.journeyId}, ref=${result.submissionRef}, msg=${result.message})"
    is FormResult.Queued -> "Queued(localId=${result.localId}, journey=${result.journeyId})"
    is FormResult.HostAction -> "HostAction(${result.actionId}, keys=${result.values.keys})"
    is FormResult.Cancelled -> "Cancelled(step=${result.stepId})"
    is FormResult.PermissionDenied -> "PermissionDenied(${result.kind})"
    is FormResult.Failed -> "Failed(${result.code}: ${result.message})"
}
