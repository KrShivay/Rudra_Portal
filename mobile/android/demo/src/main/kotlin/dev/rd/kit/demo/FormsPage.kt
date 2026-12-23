package dev.rd.kit.demo

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Build
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import dev.rd.kit.core.FieldKit
import dev.rd.kit.core.config.Condition
import dev.rd.kit.core.config.ConditionOp
import dev.rd.kit.core.config.FieldLayout
import dev.rd.kit.core.config.FieldOptions
import dev.rd.kit.core.config.FieldType
import dev.rd.kit.core.config.FormField
import dev.rd.kit.core.config.FormPage
import dev.rd.kit.core.config.FormStep
import dev.rd.kit.core.config.HttpStatusMatcher
import dev.rd.kit.core.config.JourneyConfig
import dev.rd.kit.core.config.JourneyEntry
import dev.rd.kit.core.config.NextTarget
import dev.rd.kit.core.config.OfflineConfig
import dev.rd.kit.core.config.ResultAction
import dev.rd.kit.core.config.ResultActionKind
import dev.rd.kit.core.config.ResultMessageSource
import dev.rd.kit.core.config.ResultStep
import dev.rd.kit.core.config.ReviewStep
import dev.rd.kit.core.config.SdkConfigJson
import dev.rd.kit.core.config.StaticOption
import dev.rd.kit.core.config.SubmitBodyFormat
import dev.rd.kit.core.config.SubmitMethod
import dev.rd.kit.core.config.SubmitStep
import dev.rd.kit.core.config.SubmitSuccessConfig
import dev.rd.kit.core.config.SubmitTarget
import dev.rd.kit.core.config.TextRef
import dev.rd.kit.core.config.ValidationRule
import dev.rd.kit.forms.FormContract
import dev.rd.kit.forms.FormRequest
import dev.rd.kit.forms.FormResult
import dev.rd.kit.forms.FormsKit
import dev.rd.kit.ui.components.KitBandHeader
import dev.rd.kit.ui.components.KitButton
import dev.rd.kit.ui.components.KitButtonSize
import dev.rd.kit.ui.components.KitButtonVariant
import dev.rd.kit.ui.components.KitCard
import dev.rd.kit.ui.components.KitCardVariant
import dev.rd.kit.ui.components.KitKeyValueList
import dev.rd.kit.ui.components.KitKeyValueRow
import dev.rd.kit.ui.components.KitSelectableTile
import dev.rd.kit.ui.theme.KitTheme
import kotlinx.coroutines.launch
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.JsonPrimitive

@Composable
internal fun FormsPageScreen(onBack: () -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val pending by FormsKit.pendingSubmissions(context).collectAsState(initial = emptyList())
    var lastResult by remember { mutableStateOf<String>("No journey run yet.") }
    val currentLocale by FieldKit.strings.currentLocale.collectAsState()

    val launcher = rememberLauncherForActivityResult(FormContract()) { result ->
        lastResult = when (result) {
            is FormResult.Completed -> "Completed(${result.journeyId}, ref=${result.submissionRef}, msg=${result.message})"
            is FormResult.Queued -> "Queued(localId=${result.localId}, journey=${result.journeyId})"
            is FormResult.HostAction -> "HostAction(${result.actionId}, keys=${result.values.keys})"
            is FormResult.Cancelled -> "Cancelled(step=${result.stepId})"
            is FormResult.PermissionDenied -> "PermissionDenied(${result.kind})"
            is FormResult.Failed -> "Failed(${result.code}: ${result.message})"
        }
    }

    val showcaseJourney = remember { buildDemoShowcaseJourney() }
    val showcaseJson = remember(showcaseJourney) { SdkConfigJson.encodeToString(showcaseJourney) }

    Scaffold(
        containerColor = KitTheme.colors.background,
        topBar = {
            KitBandHeader(
                title = "Forms SDK",
                subtitle = "Dynamic journeys, validation, drafts & offline queue",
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
                .testTag("demo-forms-page"),
            verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
        ) {
            KitSelectableTile(
                title = "Field Showcase Journey",
                subtitle = "2-column layout, visibleIf, sensitive Aadhaar, review & submit",
                icon = Icons.Filled.Build,
                selected = false,
                onClick = {
                    launcher.launch(
                        FormRequest(
                            journeyId = showcaseJourney.id,
                            journeyJson = showcaseJson,
                            prefill = mapOf("agentCode" to "10000001"),
                        ),
                    )
                },
                modifier = Modifier.testTag("demo-forms-launch-showcase"),
            )

            KitSelectableTile(
                title = "Fetch Journey from BFF",
                subtitle = "Loads 'shop-visit' via ConfigRepository (/sdk/config/v1/journeys/shop-visit)",
                icon = Icons.Filled.Build,
                selected = false,
                onClick = {
                    launcher.launch(FormRequest(journeyId = "shop-visit"))
                },
                modifier = Modifier.testTag("demo-forms-launch-bff"),
            )

            KitCard(variant = KitCardVariant.Outlined) {
                Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm)) {
                    Text(
                        text = "Offline queue",
                        style = KitTheme.type.sectionTitle,
                        color = KitTheme.colors.textPrimary,
                    )
                    KitKeyValueList(
                        rows = listOf(
                            KitKeyValueRow(label = "Pending items", value = pending.size.toString()),
                            KitKeyValueRow(label = "Current locale", value = currentLocale),
                        ),
                    )
                    KitButton(
                        label = "Flush pending queue",
                        variant = KitButtonVariant.Outline,
                        size = KitButtonSize.Sm,
                        enabled = pending.isNotEmpty(),
                        onClick = {
                            scope.launch {
                                val res = FormsKit.flushPendingSubmissions(context)
                                lastResult = "Flush result: $res"
                            }
                        },
                        modifier = Modifier.testTag("demo-forms-flush"),
                    )
                }
            }

            KitCard(variant = KitCardVariant.Outlined) {
                Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.xs)) {
                    Text(
                        text = "Last FormResult",
                        style = KitTheme.type.sectionTitle,
                        color = KitTheme.colors.textPrimary,
                    )
                    Text(
                        text = lastResult,
                        style = KitTheme.type.small,
                        color = KitTheme.colors.textSecondary,
                        modifier = Modifier.testTag("demo-forms-result"),
                    )
                }
            }
        }
    }
}

private fun buildDemoShowcaseJourney(): JourneyConfig = JourneyConfig(
    id = "demo-showcase",
    version = 1,
    minSdkVersion = "0.1.0",
    title = TextRef("demo.forms.title", "Field Showcase"),
    entry = JourneyEntry(
        title = TextRef("demo.forms.entry.title", "Field Showcase"),
        purpose = TextRef("demo.forms.entry.purpose", "Demonstrate dynamic form fields and validation"),
    ),
    allowedOrigins = emptyList(),
    offline = OfflineConfig(drafts = true, queue = true, maxAgeHours = 24),
    submitTargets = mapOf(
        "default" to SubmitTarget(
            endpoint = "bff:/sdk/forms/v1/submissions/demo-showcase",
            method = SubmitMethod.POST,
            body = SubmitBodyFormat.JSON,
            success = SubmitSuccessConfig(httpStatus = HttpStatusMatcher.TwoXx),
        ),
    ),
    startStep = "details",
    steps = listOf(
        FormStep(
            id = "details",
            title = TextRef("demo.forms.step.details", "Customer Details"),
            pages = listOf(
                FormPage(
                    id = "page_1",
                    fields = listOf(
                        FormField(
                            key = "banner",
                            type = FieldType.INFO_BANNER,
                            label = TextRef("demo.forms.banner", "All inputs are English-only and validated together."),
                        ),
                        FormField(
                            key = "customerName",
                            type = FieldType.TEXT,
                            label = TextRef("demo.forms.customerName", "Customer Name"),
                            required = true,
                            layout = FieldLayout(row = 1, weight = 1.0),
                            rules = listOf(
                                ValidationRule.Required(TextRef("sdk.validation.required", "Customer name is required")),
                                ValidationRule.LatinOnly(TextRef("sdk.chrome.typeInEnglish", "Type in English")),
                            ),
                        ),
                        FormField(
                            key = "mobile",
                            type = FieldType.MOBILE,
                            label = TextRef("demo.forms.mobile", "Mobile Number"),
                            required = true,
                            layout = FieldLayout(row = 1, weight = 1.0),
                            rules = listOf(
                                ValidationRule.MobileIn(TextRef("demo.forms.mobileInvalid", "Enter valid 10-digit mobile")),
                            ),
                        ),
                        FormField(
                            key = "hasCompetitor",
                            type = FieldType.SELECT,
                            label = TextRef("demo.forms.hasCompetitor", "Using competitor service?"),
                            required = true,
                            options = FieldOptions.Static(
                                listOf(
                                    StaticOption("yes", TextRef("opt.yes", "Yes")),
                                    StaticOption("no", TextRef("opt.no", "No")),
                                ),
                            ),
                        ),
                        FormField(
                            key = "competitorName",
                            type = FieldType.TEXT,
                            label = TextRef("demo.forms.competitorName", "Competitor Name"),
                            visibleIf = Condition.Leaf("hasCompetitor", ConditionOp.EQ, JsonPrimitive("yes")),
                            requiredIf = Condition.Leaf("hasCompetitor", ConditionOp.EQ, JsonPrimitive("yes")),
                        ),
                        FormField(
                            key = "aadhaar",
                            type = FieldType.AADHAAR,
                            label = TextRef("demo.forms.aadhaar", "Aadhaar (optional, masked)"),
                            sensitive = true,
                            rules = listOf(
                                ValidationRule.Aadhaar(TextRef("demo.forms.aadhaarInvalid", "Invalid Aadhaar")),
                            ),
                        ),
                    ),
                ),
            ),
            next = NextTarget.Direct("review"),
        ),
        ReviewStep(
            id = "review",
            title = TextRef("demo.forms.step.review", "Review"),
            editableSteps = listOf("details"),
            next = NextTarget.Direct("submit"),
        ),
        SubmitStep(
            id = "submit",
            title = TextRef("demo.forms.step.submit", "Submitting"),
            targetId = "default",
            next = NextTarget.Direct("done"),
        ),
        ResultStep(
            id = "done",
            title = TextRef("demo.forms.step.done", "Saved"),
            messageSource = ResultMessageSource.SERVER_OR_DEFAULT,
            defaultMessage = TextRef("demo.forms.doneMsg", "Details saved for <customerName>."),
            actions = listOf(
                ResultAction(label = TextRef("sdk.chrome.close", "Done"), kind = ResultActionKind.DONE),
            ),
        ),
    ),
)
