package dev.rd.kit.ui.gallery

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.unit.dp
import dev.rd.kit.ui.R
import dev.rd.kit.ui.brand.KitBrandMark
import dev.rd.kit.ui.brand.KitEntryScreen
import dev.rd.kit.ui.brand.KitLoadingScreen
import dev.rd.kit.ui.brand.KitSplash
import dev.rd.kit.ui.components.KitAlertBanner
import dev.rd.kit.ui.components.KitAlertSeverity
import dev.rd.kit.ui.components.KitAppearanceSelector
import dev.rd.kit.ui.components.KitAvatar
import dev.rd.kit.ui.components.KitBottomSheet
import dev.rd.kit.ui.components.KitButton
import dev.rd.kit.ui.components.KitButtonSize
import dev.rd.kit.ui.components.KitButtonVariant
import dev.rd.kit.ui.components.KitCard
import dev.rd.kit.ui.components.KitCardVariant
import dev.rd.kit.ui.components.KitCheckbox
import dev.rd.kit.ui.components.KitDatePickerField
import dev.rd.kit.ui.components.KitDigitInput
import dev.rd.kit.ui.components.KitDivider
import dev.rd.kit.ui.components.KitEmptyState
import dev.rd.kit.ui.components.KitErrorState
import dev.rd.kit.ui.components.KitIconButton
import dev.rd.kit.ui.components.KitIconButtonVariant
import dev.rd.kit.ui.components.KitImagePreview
import dev.rd.kit.ui.components.KitKeyValueList
import dev.rd.kit.ui.components.KitKeyValueRow
import dev.rd.kit.ui.components.KitKpiCard
import dev.rd.kit.ui.components.KitKpiTone
import dev.rd.kit.ui.components.KitListItem
import dev.rd.kit.ui.components.KitModalDialog
import dev.rd.kit.ui.components.KitMultiSelectChips
import dev.rd.kit.ui.components.KitOutcomeDialog
import dev.rd.kit.ui.components.KitOutcomeStatus
import dev.rd.kit.ui.components.KitRadioGroup
import dev.rd.kit.ui.components.KitResendTimer
import dev.rd.kit.ui.components.KitSearchSelect
import dev.rd.kit.ui.components.KitSegmentedTabs
import dev.rd.kit.ui.components.KitSelect
import dev.rd.kit.ui.components.KitSelectableTile
import dev.rd.kit.ui.components.KitSkeletonCard
import dev.rd.kit.ui.components.KitSkeletonLine
import dev.rd.kit.ui.components.KitStatus
import dev.rd.kit.ui.components.KitStatusPill
import dev.rd.kit.ui.components.KitStepperHeader
import dev.rd.kit.ui.components.KitSwitch
import dev.rd.kit.ui.components.KitTextField
import dev.rd.kit.ui.components.KitTimePickerField
import dev.rd.kit.ui.theme.KitAppearance
import dev.rd.kit.ui.theme.KitPalette
import dev.rd.kit.ui.theme.KitTheme
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

enum class KitGalleryPage(val title: String) {
    Buttons("Buttons"),
    Inputs("Inputs"),
    Selection("Selection"),
    Feedback("Feedback"),
    Structure("Structure"),
    Brand("Brand"),
    Theme("Theme"),
}

@Composable
fun KitGalleryPageContent(
    page: KitGalleryPage,
    selectedAppearance: KitAppearance,
    onSelectAppearance: (KitAppearance) -> Unit,
    onShowToast: (String) -> Unit,
    modifier: Modifier = Modifier,
    paletteSelectorSlot: (@Composable () -> Unit)? = null,
) {
    Column(
        modifier = modifier
            .fillMaxWidth()
            .padding(KitTheme.spacing.lg),
        verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.lg),
    ) {
        when (page) {
            KitGalleryPage.Buttons -> ButtonsGallerySection()
            KitGalleryPage.Inputs -> InputsGallerySection()
            KitGalleryPage.Selection -> SelectionGallerySection()
            KitGalleryPage.Feedback -> FeedbackGallerySection(onShowToast = onShowToast)
            KitGalleryPage.Structure -> StructureGallerySection()
            KitGalleryPage.Brand -> BrandGallerySection()
            KitGalleryPage.Theme -> ThemeGallerySection(
                selectedAppearance = selectedAppearance,
                onSelectAppearance = onSelectAppearance,
                paletteSelectorSlot = paletteSelectorSlot,
            )
        }
    }
}

@Composable
private fun ButtonsGallerySection() {
    var loading by remember { mutableStateOf(false) }
    KitCard {
        Text("Variants", style = KitTheme.type.sectionTitle)
        KitButton(label = "Primary action", onClick = {}, variant = KitButtonVariant.Primary, modifier = Modifier.fillMaxWidth())
        KitButton(
            label = "Submit application",
            busyLabel = "Submitting application…",
            loading = loading,
            onClick = { loading = !loading },
            variant = KitButtonVariant.Primary,
            modifier = Modifier.fillMaxWidth(),
        )
        KitButton(
            label = "Toggle busy state",
            busyLabel = "Submitting…",
            loading = true,
            onClick = {},
            variant = KitButtonVariant.Primary,
            modifier = Modifier.fillMaxWidth(),
        )
        KitButton(label = "Secondary", onClick = {}, variant = KitButtonVariant.Secondary, modifier = Modifier.fillMaxWidth())
        KitButton(label = "Tonal", onClick = {}, variant = KitButtonVariant.Tonal, leadingIcon = Icons.Filled.Add, modifier = Modifier.fillMaxWidth())
        KitButton(label = "Outline", onClick = {}, variant = KitButtonVariant.Outline, modifier = Modifier.fillMaxWidth())
        KitButton(label = "Text", onClick = {}, variant = KitButtonVariant.Text, modifier = Modifier.fillMaxWidth())
        KitButton(label = "Danger", onClick = {}, variant = KitButtonVariant.Danger, modifier = Modifier.fillMaxWidth())
        KitButton(label = "Disabled", onClick = {}, enabled = false, modifier = Modifier.fillMaxWidth())
    }
    KitCard {
        Text("Sizes & IconButtons", style = KitTheme.type.sectionTitle)
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            KitButton(label = "Small", onClick = {}, size = KitButtonSize.Sm)
            KitButton(label = "Medium", onClick = {}, size = KitButtonSize.Md)
            KitButton(label = "Large", onClick = {}, size = KitButtonSize.Lg)
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            KitIconButton(icon = Icons.Filled.Check, contentDescription = "Standard", onClick = {}, variant = KitIconButtonVariant.Standard)
            KitIconButton(icon = Icons.Filled.Check, contentDescription = "Filled", onClick = {}, variant = KitIconButtonVariant.Filled)
            KitIconButton(icon = Icons.Filled.Check, contentDescription = "Tonal", onClick = {}, variant = KitIconButtonVariant.Tonal)
            KitIconButton(icon = Icons.Filled.Check, contentDescription = "Outlined", onClick = {}, variant = KitIconButtonVariant.Outlined)
        }
    }
}

@Composable
private fun InputsGallerySection() {
    var name by remember { mutableStateOf("Sharma Kirana Store") }
    var amount by remember { mutableStateOf("12500") }
    var pan by remember { mutableStateOf("ABCDE1234") }
    var category by remember { mutableStateOf<String?>("Kirana Store") }
    var state by remember { mutableStateOf<String?>("Haryana") }
    var dateText by remember { mutableStateOf("12 Dec 2026") }
    var timeText by remember { mutableStateOf("10:30 AM") }
    var otp by remember { mutableStateOf("4821") }

    KitCard {
        Text("Text fields", style = KitTheme.type.sectionTitle)
        KitTextField(
            value = name,
            onValueChange = { name = it },
            label = "Shop name",
            placeholder = "Enter shop name",
            helperText = "Shown on visit summary",
            maxLength = 40,
        )
        KitTextField(
            value = amount,
            onValueChange = { amount = it },
            label = "Collection amount",
            prefix = "₹",
            suffix = "INR",
        )
        KitTextField(
            value = pan,
            onValueChange = { pan = it },
            label = "PAN number",
            error = if (pan.length != 10) "PAN must be 10 characters" else null,
        )
    }

    KitCard {
        Text("Select & Pickers", style = KitTheme.type.sectionTitle)
        KitSelect(
            label = "Category",
            options = listOf("Kirana Store", "Pharmacy", "Mobile Recharge", "Hardware"),
            selected = category,
            onSelect = { category = it },
            optionLabel = { it },
        )
        KitSearchSelect(
            label = "State",
            options = listOf("Delhi", "Haryana", "Karnataka", "Maharashtra", "Tamil Nadu", "Uttar Pradesh"),
            selected = state,
            onSelect = { state = it },
            optionLabel = { it },
        )
        KitDatePickerField(
            label = "Visit date",
            valueText = dateText,
            onDateSelected = { millis ->
                dateText = SimpleDateFormat("dd MMM yyyy", Locale.ENGLISH).format(Date(millis))
            },
        )
        KitTimePickerField(
            label = "Visit time",
            valueText = timeText,
            onTimeSelected = { h, m ->
                timeText = String.format(Locale.ENGLISH, "%02d:%02d", h, m)
            },
        )
    }

    KitCard {
        Text("OTP & Resend", style = KitTheme.type.sectionTitle)
        KitDigitInput(
            value = otp,
            onValueChange = { otp = it },
            label = "Verification code",
            helperText = "Enter 6-digit OTP",
        )
        KitResendTimer(resendInSeconds = 25, sendsLeft = 2, onResend = {})
    }
}

@Composable
private fun SelectionGallerySection() {
    var services by remember { mutableStateOf(setOf("AEPS", "BBPS")) }
    var agreed by remember { mutableStateOf(true) }
    var interest by remember { mutableStateOf("Yes") }
    var useGps by remember { mutableStateOf(true) }

    KitCard {
        Text("Chips", style = KitTheme.type.sectionTitle)
        KitMultiSelectChips(
            options = listOf("AEPS", "DMT", "BBPS", "CMS", "UPI", "Insurance"),
            selected = services,
            onToggle = { item ->
                services = if (item in services) services - item else services + item
            },
            optionLabel = { it },
        )
    }
    KitCard {
        Text("Checkbox, Radio & Switch", style = KitTheme.type.sectionTitle)
        KitCheckbox(
            checked = agreed,
            onCheckedChange = { agreed = it },
            label = "Customer consent captured",
        )
        KitDivider()
        KitRadioGroup(
            options = listOf("Yes", "No", "Follow-up later"),
            selected = interest,
            onSelect = { interest = it },
            optionLabel = { it },
        )
        KitDivider()
        KitSwitch(
            checked = useGps,
            onCheckedChange = { useGps = it },
            label = "Attach GPS fix",
            description = "Record latitude and longitude with visit",
        )
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun FeedbackGallerySection(onShowToast: (String) -> Unit) {
    var showModal by remember { mutableStateOf(false) }
    var showOutcome by remember { mutableStateOf(false) }
    var showSheet by remember { mutableStateOf(false) }

    KitCard {
        Text("Alert banners", style = KitTheme.type.sectionTitle)
        KitAlertBanner(KitAlertSeverity.Info, "Offline drafts are saved automatically.")
        KitAlertBanner(KitAlertSeverity.Success, "Bank account verified.", title = "Verified")
        KitAlertBanner(KitAlertSeverity.Warning, "GPS accuracy is 45 m — move outdoors if needed.")
        KitAlertBanner(KitAlertSeverity.Error, "PAN format is invalid.", actionLabel = "Fix", onAction = {})
    }

    KitCard {
        Text("Overlays & Toast", style = KitTheme.type.sectionTitle)
        KitButton(label = "Show toast / snackbar", onClick = { onShowToast("Visit saved to queue") }, variant = KitButtonVariant.Outline, modifier = Modifier.fillMaxWidth())
        KitButton(label = "Open modal dialog", onClick = { showModal = true }, variant = KitButtonVariant.Outline, modifier = Modifier.fillMaxWidth())
        KitButton(label = "Open OutcomeDialog", onClick = { showOutcome = true }, variant = KitButtonVariant.Primary, modifier = Modifier.fillMaxWidth())
        KitButton(label = "Open bottom sheet", onClick = { showSheet = true }, variant = KitButtonVariant.Tonal, modifier = Modifier.fillMaxWidth())
    }

    if (showModal) {
        KitModalDialog(
            title = "Confirm submission",
            confirmLabel = "Submit",
            onConfirm = { showModal = false },
            dismissLabel = "Cancel",
            onDismissRequest = { showModal = false },
        ) {
            Text(
                text = "Submit this shop visit with 2 attached photos?",
                style = KitTheme.type.body,
                color = KitTheme.colors.textSecondary,
            )
        }
    }

    if (showOutcome) {
        KitOutcomeDialog(
            status = KitOutcomeStatus.Pending,
            title = "Verification pending",
            message = "Your application is under review. You will receive an SMS once verified.",
            closeLabel = "Close",
            onClose = { showOutcome = false },
            supportRef = "RD-2026-8912",
            requestId = "req_01J9XYZ",
            occurredAtMillis = 1765432200000L,
            appVersionLabel = "App 1.0.0 (1)",
            sdkVersionLabel = "SDK 0.1.0",
        )
    }

    if (showSheet) {
        KitBottomSheet(
            onDismissRequest = { showSheet = false },
            title = "Select customer type",
        ) {
            KitSelectableTile(
                title = "Prospect",
                subtitle = "New merchant lead",
                icon = Icons.Filled.Person,
                selected = true,
                onClick = { showSheet = false },
            )
            KitSelectableTile(
                title = "Existing agent",
                subtitle = "Visit or collection",
                icon = Icons.Filled.Refresh,
                selected = false,
                onClick = { showSheet = false },
            )
        }
    }
}

@Composable
private fun StructureGallerySection() {
    var selectedTab by remember { mutableStateOf("All") }
    var selectedTile by remember { mutableStateOf("Prospect") }

    KitStepperHeader(
        stageLabel = "Business and shop",
        currentStep = 2,
        totalSteps = 4,
        upNext = "Up next: Schedule visit",
    )

    KitSegmentedTabs(
        tabs = listOf("All", "Pending", "Completed"),
        selected = selectedTab,
        onSelect = { selectedTab = it },
        tabLabel = { it },
    )

    KitKpiCard(
        label = "Today's visits",
        value = "14",
        delta = "+3 vs yesterday",
        deltaPositive = true,
    )
    KitKpiCard(
        label = "Collection total",
        value = "₹1,42,500",
        delta = "On track",
        tone = KitKpiTone.Band,
    )

    KitSelectableTile(
        title = "Prospect",
        subtitle = "New merchant onboarding lead",
        icon = Icons.Filled.Person,
        selected = selectedTile == "Prospect",
        onClick = { selectedTile = "Prospect" },
    )
    KitSelectableTile(
        title = "Existing agent",
        subtitle = "Follow-up or loan collection",
        icon = Icons.Filled.Refresh,
        selected = selectedTile == "Existing",
        onClick = { selectedTile = "Existing" },
    )

    KitCard(variant = KitCardVariant.Outlined) {
        Text("Status pills", style = KitTheme.type.sectionTitle)
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            KitStatusPill(KitStatus.Success, "Success")
            KitStatusPill(KitStatus.Pending, "Pending")
            KitStatusPill(KitStatus.Failed, "Failed")
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            KitStatusPill(KitStatus.Reversed, "Reversed")
            KitStatusPill(KitStatus.Info, "Info")
            KitStatusPill(KitStatus.Neutral, "Neutral")
        }
        KitDivider()
        KitListItem(
            title = "Ravi Kumar",
            subtitle = "Gurugram • Sector 18",
            leading = { KitAvatar("RK") },
            trailing = { KitStatusPill(KitStatus.Success, "Verified") },
        )
        KitDivider()
        KitKeyValueList(
            rows = listOf(
                KitKeyValueRow("Reference", "RD-2026-8912"),
                KitKeyValueRow("Amount", "₹12,500.00"),
                KitKeyValueRow("Status", "Pending review"),
            ),
        )
    }

    KitSkeletonCard(reducedMotion = true)
    KitSkeletonLine(reducedMotion = true)

    KitCard {
        KitEmptyState(
            title = "No drafts saved",
            description = "Saved visits appear here when offline.",
            actionLabel = "Refresh",
            onAction = {},
        )
    }
    KitErrorState(
        title = "Sync failed",
        message = "Could not reach the server. Your draft is safe.",
        retryLabel = "Retry",
        onRetry = {},
    )
    KitImagePreview(
        painter = painterResource(R.drawable.rd_kit_mark_tile),
        contentDescription = "Sample zoomable preview",
        modifier = Modifier
            .fillMaxWidth()
            .height(140.dp),
    )
}

@Composable
private fun BrandGallerySection() {
    KitCard {
        Text("Brand mark", style = KitTheme.type.sectionTitle)
        Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
            KitBrandMark(size = 48.dp, showTile = true)
            KitBrandMark(size = 64.dp, showTile = true)
        }
    }
    KitCard {
        Text("Splash", style = KitTheme.type.sectionTitle)
        KitSplash(
            descriptor = "Field visit",
            modifier = Modifier
                .fillMaxWidth()
                .height(200.dp),
        )
    }
    KitCard {
        Text("Loading screen", style = KitTheme.type.sectionTitle)
        KitLoadingScreen(
            label = "Preparing field visit…",
            modifier = Modifier
                .fillMaxWidth()
                .height(200.dp),
        )
    }
    KitCard {
        Text("Entry screen", style = KitTheme.type.sectionTitle)
        KitEntryScreen(
            descriptor = "Agent onboarding",
            title = "Become a payment agent",
            purpose = "Verify your details and apply to offer payment services at your shop.",
            groupsHeading = "What we'll ask for",
            groups = listOf(
                "Personal details",
                "Business and shop",
                "Bank account",
                "Documents and photos",
            ),
            estimate = "About 10–15 minutes to apply",
            primaryLabel = "Start application",
            onPrimary = {},
            modifier = Modifier
                .fillMaxWidth()
                .height(620.dp),
        )
    }
}

@Composable
private fun ThemeGallerySection(
    selectedAppearance: KitAppearance,
    onSelectAppearance: (KitAppearance) -> Unit,
    paletteSelectorSlot: (@Composable () -> Unit)? = null,
) {
    KitCard {
        Text("Appearance", style = KitTheme.type.sectionTitle)
        KitAppearanceSelector(
            selected = selectedAppearance,
            onSelect = onSelectAppearance,
        )
    }
    if (paletteSelectorSlot != null) {
        KitCard {
            Text("Palette (dev only)", style = KitTheme.type.sectionTitle)
            paletteSelectorSlot()
        }
    }
}
