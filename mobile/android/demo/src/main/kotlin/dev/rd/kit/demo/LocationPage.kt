package dev.rd.kit.demo

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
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
import dev.rd.kit.location.AddressResolver
import dev.rd.kit.location.LocationKit
import dev.rd.kit.location.LocationRequest
import dev.rd.kit.location.LocationResult
import dev.rd.kit.location.PincodeLookup
import dev.rd.kit.location.TrackingConfig
import dev.rd.kit.location.tracking.TrackingController
import dev.rd.kit.location.ui.LocationGate
import dev.rd.kit.ui.components.KitBandHeader
import dev.rd.kit.ui.components.KitButton
import dev.rd.kit.ui.components.KitButtonVariant
import dev.rd.kit.ui.components.KitCard
import dev.rd.kit.ui.components.KitSwitch
import dev.rd.kit.ui.components.KitTextField
import dev.rd.kit.ui.theme.KitTheme
import kotlinx.coroutines.launch

@Composable
fun LocationPageScreen(onBack: () -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val trackingStatus by TrackingController.state.collectAsState()
    var requirePrecise by remember { mutableStateOf(true) }
    var blockMock by remember { mutableStateOf(true) }
    var showGate by remember { mutableStateOf(false) }
    var pincode by remember { mutableStateOf("110001") }
    var logText by remember { mutableStateOf("Ready") }

    if (showGate) {
        LocationGate(
            request = LocationRequest(requirePrecise = requirePrecise, blockMockLocation = blockMock),
            onExit = { showGate = false },
        ) { fix ->
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(KitTheme.spacing.lg),
                verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
            ) {
                KitCard {
                    Text(
                        text = "Fix: ${fix.lat}, ${fix.lon} (±${fix.accuracyM}m, ${fix.precision})",
                        style = KitTheme.type.bodyMedium,
                        color = KitTheme.colors.textPrimary,
                    )
                }
                KitButton(
                    label = "Done",
                    onClick = {
                        logText = "Gate fix: ${fix.lat}, ${fix.lon} (${fix.provider})"
                        showGate = false
                    },
                    modifier = Modifier.fillMaxWidth().testTag("demo-location-gate-done"),
                )
            }
        }
        return
    }

    Scaffold(
        containerColor = KitTheme.colors.background,
        topBar = {
            KitBandHeader(
                title = "Location SDK",
                subtitle = "Fix, geocoding, pincode lookup & route tracking",
            )
        },
    ) { innerPadding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
                .padding(KitTheme.spacing.lg)
                .verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
        ) {
            KitSwitch(
                checked = requirePrecise,
                onCheckedChange = { requirePrecise = it },
                label = "Require precise GPS",
            )
            KitSwitch(
                checked = blockMock,
                onCheckedChange = { blockMock = it },
                label = "Block mock location",
            )
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
            ) {
                KitButton(
                    label = "Run LocationGate",
                    onClick = { showGate = true },
                    modifier = Modifier.weight(1f).testTag("demo-location-gate"),
                )
                KitButton(
                    label = "One-off fix",
                    onClick = {
                        scope.launch {
                            val res = LocationKit.current(
                                context,
                                LocationRequest(requirePrecise = requirePrecise, blockMockLocation = blockMock),
                            )
                            logText = res.toString()
                            if (res is LocationResult.Fix) {
                                val addr = AddressResolver.resolve(context, res)
                                logText = "$res\nAddress: $addr"
                            }
                        }
                    },
                    variant = KitButtonVariant.Tonal,
                    modifier = Modifier.weight(1f).testTag("demo-location-fix"),
                )
            }
            KitTextField(
                value = pincode,
                onValueChange = { pincode = it },
                label = "Pincode",
                modifier = Modifier.fillMaxWidth().testTag("demo-location-pincode"),
            )
            KitButton(
                label = "Lookup pincode",
                onClick = {
                    scope.launch {
                        val res = PincodeLookup.lookup(pincode)
                        logText = res.fold(
                            onSuccess = { "Post offices: ${it.postOffices.joinToString { po -> "${po.name} (${po.state})" }}" },
                            onFailure = { "Pincode error: ${it.message}" },
                        )
                    }
                },
                variant = KitButtonVariant.Outline,
                modifier = Modifier.fillMaxWidth().testTag("demo-location-pincode-btn"),
            )
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
            ) {
                KitButton(
                    label = "Start tracking",
                    onClick = { TrackingController.start(context, TrackingConfig()) },
                    modifier = Modifier.weight(1f).testTag("demo-location-track-start"),
                )
                KitButton(
                    label = "Stop tracking",
                    onClick = { TrackingController.stop(context) },
                    variant = KitButtonVariant.Danger,
                    modifier = Modifier.weight(1f).testTag("demo-location-track-stop"),
                )
            }
            KitCard(modifier = Modifier.fillMaxWidth().testTag("demo-location-log")) {
                Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.xs)) {
                    Text("Tracking: $trackingStatus", style = KitTheme.type.sectionTitle, color = KitTheme.colors.textPrimary)
                    Text(logText, style = KitTheme.type.small, color = KitTheme.colors.textSecondary)
                }
            }
            KitButton(
                label = "Back",
                onClick = onBack,
                variant = KitButtonVariant.Text,
                modifier = Modifier.fillMaxWidth().testTag("demo-location-back"),
            )
        }
    }
}
