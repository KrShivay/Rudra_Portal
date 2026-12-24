package dev.rd.kit.demo

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Build
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import dev.rd.kit.biometric.BiometricKit
import dev.rd.kit.camera.CameraKit
import dev.rd.kit.core.CoreKit
import dev.rd.kit.core.FieldKit
import dev.rd.kit.core.KitConfig
import dev.rd.kit.core.KitEnvironment
import dev.rd.kit.core.applyKitFlagSecure
import dev.rd.kit.forms.FormsKit
import dev.rd.kit.location.LocationKit
import dev.rd.kit.ui.UiKit
import dev.rd.kit.ui.components.KitAppearanceSelector
import dev.rd.kit.ui.components.KitBandHeader
import dev.rd.kit.ui.components.KitButton
import dev.rd.kit.ui.components.KitButtonSize
import dev.rd.kit.ui.components.KitButtonVariant
import dev.rd.kit.ui.components.KitCard
import dev.rd.kit.ui.components.KitDivider
import dev.rd.kit.ui.components.KitSegmentedTabs
import dev.rd.kit.ui.components.KitSelectableTile
import dev.rd.kit.ui.components.KitSnackbarHost
import dev.rd.kit.ui.components.KitSwitch
import dev.rd.kit.ui.gallery.KitGalleryPage
import dev.rd.kit.ui.gallery.KitGalleryPageContent
import dev.rd.kit.ui.theme.KitAppearance
import dev.rd.kit.ui.theme.KitBrand
import dev.rd.kit.ui.theme.KitChrome
import dev.rd.kit.ui.theme.KitNavigationChrome
import dev.rd.kit.ui.theme.KitPalette
import dev.rd.kit.ui.theme.KitSurfaceChrome
import dev.rd.kit.ui.theme.KitTheme
import kotlinx.coroutines.launch


class DemoActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        initFieldKit(KitEnvironment.SIMULATED)
        applyKitFlagSecure(FieldKit.isSecureScreensEnabled())
        setContent {
            DemoApp(
                onSwitchEnvironment = ::initFieldKit,
                onUseMockSfrta = ::initFieldKitForMockSfrta,
            )
        }
    }

    private fun initFieldKit(environment: KitEnvironment) {
        val baseUrl = if (environment == KitEnvironment.SIMULATED) {
            "https://sdk.example.invalid"
        } else {
            "https://api.v2.localhost:8443"
        }
        FieldKit.init(
            context = this,
            config = KitConfig(
                baseUrl = baseUrl,
                authProvider = DemoSession.authProvider,
                environment = environment,
                debugHostAddress = if (environment == KitEnvironment.LIVE) "10.0.2.2" else null,
                secureScreens = false, // debug-only demo: allow screenshots
            ),
        )
    }

    /** Shop visit page, sfrta target: real HTTP to the debug-only mock on loopback, cookie-style session. */
    private fun initFieldKitForMockSfrta(origin: String) {
        FieldKit.init(
            context = this,
            config = KitConfig(
                baseUrl = origin,
                authProvider = { mapOf("Cookie" to "JSESSIONID=demo-session") },
                allowedOrigins = setOf(origin),
                environment = KitEnvironment.LIVE,
                allowInsecureForTests = true,
                secureScreens = false, // debug-only demo: allow screenshots
            ),
        )
    }
}

@Composable
private fun DemoApp(
    onSwitchEnvironment: (KitEnvironment) -> Unit,
    onUseMockSfrta: (String) -> Unit,
) {
    var palette by rememberSaveable { mutableStateOf(KitPalette.GraphiteEmerald) }
    var chromeSurfaces by rememberSaveable { mutableStateOf(KitSurfaceChrome.Neutral) }
    var chromeNavigation by rememberSaveable { mutableStateOf(KitNavigationChrome.Neutral) }
    var appearance by rememberSaveable { mutableStateOf(KitAppearance.System) }
    var environment by rememberSaveable { mutableStateOf(KitEnvironment.SIMULATED) }
    var isRtl by rememberSaveable { mutableStateOf(false) }
    var largeFont by rememberSaveable { mutableStateOf(false) }
    var showGallery by rememberSaveable { mutableStateOf(false) }
    var showCore by rememberSaveable { mutableStateOf(false) }
    var showLocation by rememberSaveable { mutableStateOf(false) }
    var showCamera by rememberSaveable { mutableStateOf(false) }
    var showForms by rememberSaveable { mutableStateOf(false) }
    var showShopVisit by rememberSaveable { mutableStateOf(false) }
    var showAttendance by rememberSaveable { mutableStateOf(false) }
    val chrome = KitChrome(surfaces = chromeSurfaces, navigation = chromeNavigation)

    val baseDensity = LocalDensity.current
    val effectiveDensity = remember(baseDensity, largeFont) {
        Density(
            density = baseDensity.density,
            fontScale = if (largeFont) 2.0f else baseDensity.fontScale,
        )
    }
    val layoutDirection = if (isRtl) LayoutDirection.Rtl else LayoutDirection.Ltr

    CompositionLocalProvider(
        LocalDensity provides effectiveDensity,
        LocalLayoutDirection provides layoutDirection,
    ) {
        KitTheme(
            brand = KitBrand.from(palette, chrome = chrome),
            appearance = appearance,
        ) {
            when {
                showLocation -> LocationPageScreen(onBack = { showLocation = false })
                showCamera -> CameraPageScreen(onBack = { showCamera = false })
                showForms -> FormsPageScreen(onBack = { showForms = false })
                showShopVisit -> ShopVisitPageScreen(
                    palette = palette,
                    onSelectPalette = { palette = it },
                    appearance = appearance,
                    onSelectAppearance = { appearance = it },
                    environment = environment,
                    onUseMockSfrta = onUseMockSfrta,
                    onRestoreEnvironment = { onSwitchEnvironment(environment) },
                    onBack = { showShopVisit = false },
                )
                showAttendance -> AttendancePageScreen(
                    palette = palette,
                    onSelectPalette = { palette = it },
                    appearance = appearance,
                    onSelectAppearance = { appearance = it },
                    environment = environment,
                    onUseFakeBackend = onUseMockSfrta,
                    onRestoreEnvironment = { onSwitchEnvironment(environment) },
                    onBack = { showAttendance = false },
                )
                showCore -> CorePageScreen(
                    environment = environment,
                    onSelectEnvironment = {
                        environment = it
                        onSwitchEnvironment(it)
                    },
                    palette = palette,
                    onSelectPalette = { palette = it },
                    appearance = appearance,
                    onSelectAppearance = { appearance = it },
                    onBack = { showCore = false },
                )
                showGallery -> GalleryScreen(
                    palette = palette,
                    onSelectPalette = { palette = it },
                    chrome = chrome,
                    onChangeChrome = {
                        chromeSurfaces = it.surfaces
                        chromeNavigation = it.navigation
                    },
                    appearance = appearance,
                    onSelectAppearance = { appearance = it },
                    isRtl = isRtl,
                    onToggleRtl = { isRtl = !isRtl },
                    largeFont = largeFont,
                    onToggleLargeFont = { largeFont = !largeFont },
                    onBack = { showGallery = false },
                )
                else -> DemoHomeScreen(
                    palette = palette,
                    onSelectPalette = { palette = it },
                    chrome = chrome,
                    onChangeChrome = {
                        chromeSurfaces = it.surfaces
                        chromeNavigation = it.navigation
                    },
                    appearance = appearance,
                    onSelectAppearance = { appearance = it },
                    environment = environment,
                    onSelectEnvironment = {
                        environment = it
                        onSwitchEnvironment(it)
                    },
                    isRtl = isRtl,
                    onToggleRtl = { isRtl = it },
                    largeFont = largeFont,
                    onToggleLargeFont = { largeFont = it },
                    onOpenGallery = { showGallery = true },
                    onOpenCore = { showCore = true },
                    onOpenLocation = { showLocation = true },
                    onOpenCamera = { showCamera = true },
                    onOpenForms = { showForms = true },
                    onOpenShopVisit = { showShopVisit = true },
                    onOpenAttendance = { showAttendance = true },
                )
            }
        }
    }
}

@Composable
private fun DemoHomeScreen(
    palette: KitPalette,
    onSelectPalette: (KitPalette) -> Unit,
    chrome: KitChrome,
    onChangeChrome: (KitChrome) -> Unit,
    appearance: KitAppearance,
    onSelectAppearance: (KitAppearance) -> Unit,
    environment: KitEnvironment,
    onSelectEnvironment: (KitEnvironment) -> Unit,
    isRtl: Boolean,
    onToggleRtl: (Boolean) -> Unit,
    largeFont: Boolean,
    onToggleLargeFont: (Boolean) -> Unit,
    onOpenGallery: () -> Unit,
    onOpenCore: () -> Unit,
    onOpenLocation: () -> Unit,
    onOpenCamera: () -> Unit,
    onOpenForms: () -> Unit,
    onOpenShopVisit: () -> Unit,
    onOpenAttendance: () -> Unit,
) {
    val modules = listOf(
        UiKit.MODULE,
        CoreKit.MODULE,
        CameraKit.MODULE,
        LocationKit.MODULE,
        FormsKit.MODULE,
        BiometricKit.MODULE,
    )
    var devSettingsExpanded by rememberSaveable { mutableStateOf(false) }

    Scaffold(
        containerColor = KitTheme.colors.background,
        topBar = {
            KitBandHeader(
                title = stringResource(R.string.demo_title),
                subtitle = stringResource(R.string.demo_subtitle),
            )
        },
    ) { innerPadding ->
        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
                .padding(KitTheme.spacing.lg),
            verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
        ) {
            item {
                KitSelectableTile(
                    title = stringResource(R.string.demo_gallery_title),
                    subtitle = stringResource(R.string.demo_gallery_subtitle),
                    icon = Icons.Filled.Build,
                    selected = false,
                    onClick = onOpenGallery,
                )
            }
            item {
                KitSelectableTile(
                    title = "Core runtime",
                    subtitle = "Brand, appearance, language packs, network & outcome dialog",
                    icon = Icons.Filled.Build,
                    selected = false,
                    onClick = onOpenCore,
                )
            }
            item {
                KitSelectableTile(
                    title = "Location SDK",
                    subtitle = "Fix, disclosure, nearby places, pincode & tracking",
                    icon = Icons.Filled.Build,
                    selected = false,
                    onClick = onOpenLocation,
                )
            }
            item {
                KitSelectableTile(
                    title = "Camera SDK",
                    subtitle = "Photo, selfie, liveness, QR/OCR & document",
                    icon = Icons.Filled.Build,
                    selected = false,
                    onClick = onOpenCamera,
                )
            }
            item {
                KitSelectableTile(
                    title = "Forms SDK",
                    subtitle = "Dynamic journeys, validation, drafts & offline queue",
                    icon = Icons.Filled.Build,
                    selected = false,
                    onClick = onOpenForms,
                )
            }
            item {
                KitSelectableTile(
                    title = "Shop visit",
                    subtitle = "sfrta journey: BFF or mocked sfrta endpoint",
                    icon = Icons.Filled.Build,
                    selected = false,
                    onClick = onOpenShopVisit,
                    modifier = Modifier.testTag("demo-open-shopvisit"),
                )
            }
            item {
                KitSelectableTile(
                    title = "Attendance",
                    subtitle = "Check-in / check-out: location, liveness selfie, today status",
                    icon = Icons.Filled.Build,
                    selected = false,
                    onClick = onOpenAttendance,
                    modifier = Modifier.testTag("demo-open-attendance"),
                )
            }
            item {
                Text(
                    text = stringResource(R.string.demo_modules_heading),
                    style = KitTheme.type.sectionTitle,
                    color = KitTheme.colors.textPrimary,
                )
            }
            items(modules) { moduleName ->
                KitCard {
                    Text(
                        text = moduleName,
                        style = KitTheme.type.bodyMedium,
                        color = KitTheme.colors.textPrimary,
                    )
                }
            }
            item {
                KitDivider(modifier = Modifier.padding(vertical = KitTheme.spacing.sm))
                Column(modifier = Modifier.fillMaxWidth()) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable { devSettingsExpanded = !devSettingsExpanded }
                            .padding(vertical = 12.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            text = stringResource(R.string.demo_dev_settings_heading),
                            style = KitTheme.type.sectionTitle,
                            color = KitTheme.colors.textPrimary,
                        )
                        Text(
                            text = if (devSettingsExpanded) "−" else "+",
                            style = KitTheme.type.sectionTitle,
                            color = KitTheme.colors.textSecondary,
                        )
                    }
                    AnimatedVisibility(visible = devSettingsExpanded) {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(bottom = KitTheme.spacing.md),
                            verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
                        ) {
                            KitAppearanceSelector(
                                selected = appearance,
                                onSelect = onSelectAppearance,
                            )
                            KitSegmentedTabs(
                                tabs = KitEnvironment.entries,
                                selected = environment,
                                onSelect = onSelectEnvironment,
                                tabLabel = { if (it == KitEnvironment.SIMULATED) "Fake backend" else "Local deploy" },
                            )
                            KitSwitch(
                                checked = isRtl,
                                onCheckedChange = onToggleRtl,
                                label = "RTL layout",
                            )
                            KitSwitch(
                                checked = largeFont,
                                onCheckedChange = onToggleLargeFont,
                                label = "Font scale 2.0x",
                            )
                            KitChromeSelector(
                                chrome = chrome,
                                onChange = onChangeChrome,
                            )
                            KitPaletteSelector(
                                selected = palette,
                                onSelect = onSelectPalette,
                                chrome = chrome,
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun GalleryScreen(
    palette: KitPalette,
    onSelectPalette: (KitPalette) -> Unit,
    chrome: KitChrome,
    onChangeChrome: (KitChrome) -> Unit,
    appearance: KitAppearance,
    onSelectAppearance: (KitAppearance) -> Unit,
    isRtl: Boolean,
    onToggleRtl: () -> Unit,
    largeFont: Boolean,
    onToggleLargeFont: () -> Unit,
    onBack: () -> Unit,
) {
    var activePage by rememberSaveable { mutableStateOf(KitGalleryPage.Buttons) }
    val snackbarHostState = remember { SnackbarHostState() }
    val scope = rememberCoroutineScope()

    Scaffold(
        containerColor = KitTheme.colors.background,
        snackbarHost = { KitSnackbarHost(hostState = snackbarHostState) },
        topBar = {
            KitBandHeader(
                title = stringResource(R.string.demo_gallery_title),
                subtitle = "${palette.displayName} · ${appearance.name}",
                onBack = onBack,
                backContentDescription = stringResource(R.string.demo_back),
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    KitButton(
                        label = palette.displayName,
                        onClick = {
                            val entries = KitPalette.entries
                            onSelectPalette(entries[(entries.indexOf(palette) + 1) % entries.size])
                        },
                        variant = KitButtonVariant.Secondary,
                        size = KitButtonSize.Sm,
                    )
                    KitButton(
                        label = appearance.name,
                        onClick = {
                            val entries = KitAppearance.entries
                            onSelectAppearance(entries[(entries.indexOf(appearance) + 1) % entries.size])
                        },
                        variant = KitButtonVariant.Secondary,
                        size = KitButtonSize.Sm,
                    )
                    KitButton(
                        label = if (isRtl) "RTL" else "LTR",
                        onClick = onToggleRtl,
                        variant = KitButtonVariant.Secondary,
                        size = KitButtonSize.Sm,
                    )
                    KitButton(
                        label = if (largeFont) "2.0x" else "1.0x",
                        onClick = onToggleLargeFont,
                        variant = KitButtonVariant.Secondary,
                        size = KitButtonSize.Sm,
                    )
                }
            }
        },
    ) { innerPadding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding),
        ) {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(KitTheme.colors.surface)
                    .padding(horizontal = KitTheme.spacing.lg, vertical = KitTheme.spacing.sm),
            ) {
                KitSegmentedTabs(
                    tabs = KitGalleryPage.entries,
                    selected = activePage,
                    onSelect = { activePage = it },
                    tabLabel = { it.title },
                    scrollable = true,
                )
            }
            KitDivider()
            Column(
                modifier = Modifier
                    .weight(1f)
                    .verticalScroll(rememberScrollState()),
            ) {
                KitGalleryPageContent(
                    page = activePage,
                    selectedAppearance = appearance,
                    onSelectAppearance = onSelectAppearance,
                    onShowToast = { msg ->
                        scope.launch { snackbarHostState.showSnackbar(msg) }
                    },
                    paletteSelectorSlot = {
                        Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md)) {
                            KitChromeSelector(
                                chrome = chrome,
                                onChange = onChangeChrome,
                            )
                            KitPaletteSelector(
                                selected = palette,
                                onSelect = onSelectPalette,
                                chrome = chrome,
                            )
                        }
                    },
                )
            }
        }
    }
}
