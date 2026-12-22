package dev.rd.kit.forms.ui

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.LocationOn
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import dev.rd.kit.camera.CaptureContract
import dev.rd.kit.camera.CaptureMode
import dev.rd.kit.camera.CaptureResult
import dev.rd.kit.forms.FormsStrings
import dev.rd.kit.location.LocationDisclosureConfig
import dev.rd.kit.location.LocationKit
import dev.rd.kit.location.LocationRequest
import dev.rd.kit.location.LocationResult
import dev.rd.kit.location.ui.LocationGate
import dev.rd.kit.ui.components.KitAlertBanner
import dev.rd.kit.ui.components.KitAlertSeverity
import dev.rd.kit.ui.components.KitButton
import dev.rd.kit.ui.components.KitButtonSize
import dev.rd.kit.ui.components.KitButtonVariant
import dev.rd.kit.ui.components.KitCard
import dev.rd.kit.ui.components.KitCardVariant
import dev.rd.kit.ui.components.KitModalDialog
import dev.rd.kit.ui.components.KitStatus
import dev.rd.kit.ui.components.KitStatusPill
import dev.rd.kit.ui.components.KitTextField
import dev.rd.kit.ui.components.kitFormField
import dev.rd.kit.ui.theme.KitTheme
import kotlin.math.roundToInt
import kotlinx.coroutines.launch

@Composable
internal fun CaptureFileField(
    ctx: FieldRenderContext,
    defaultMode: CaptureMode,
) {
    val field = ctx.field
    val label = field.label?.let { FormsStrings.text(it) } ?: field.key
    val files = (ctx.value as? List<*>)?.mapNotNull { it as? Map<*, *> }.orEmpty()

    val launcher = rememberLauncherForActivityResult(CaptureContract()) { res ->
        if (res is CaptureResult.Success) {
            val mapped = res.files.map { f ->
                mapOf(
                    "path" to f.path,
                    "mimeType" to f.mimeType,
                    "sizeBytes" to f.sizeBytes,
                    "width" to f.width,
                    "height" to f.height,
                    "faceCount" to if (res.metadata.mode == CaptureMode.SELFIE || res.metadata.mode == CaptureMode.LIVENESS) 1 else null,
                    "livenessPassed" to res.metadata.livenessPassed,
                )
            }
            ctx.onValueChange(mapped)
        }
    }

    Column(
        modifier = ctx.modifier
            .fillMaxWidth()
            .kitFormField(ctx.focusState, field.key, focusable = false)
            .testTag("forms-field-${field.key}"),
        verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.xs),
    ) {
        KitCard(variant = KitCardVariant.Outlined) {
            Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm)) {
                Text(
                    text = label,
                    style = KitTheme.type.bodyMedium,
                    color = KitTheme.colors.textPrimary,
                )
                if (files.isNotEmpty()) {
                    KitStatusPill(
                        label = FormsStrings.chrome(
                            "sdk.forms.camera.captured",
                            "Captured ({count})",
                            mapOf("count" to files.size),
                        ),
                        status = KitStatus.Success,
                    )
                }
                KitButton(
                    label = if (files.isEmpty()) {
                        FormsStrings.chrome("sdk.forms.camera.capture", "Capture")
                    } else {
                        FormsStrings.chrome("sdk.forms.camera.retake", "Retake")
                    },
                    variant = if (files.isEmpty()) KitButtonVariant.Tonal else KitButtonVariant.Outline,
                    size = KitButtonSize.Sm,
                    enabled = ctx.enabled,
                    onClick = {
                        launcher.launch(CameraRequestMapper.toCameraRequest(field.capture, defaultMode))
                    },
                    modifier = Modifier.testTag("forms-field-${field.key}-capture"),
                )
            }
        }
        ctx.error?.let { err ->
            Text(
                text = err,
                style = KitTheme.type.caption,
                color = KitTheme.colors.error,
                modifier = Modifier.testTag("forms-field-${field.key}-error"),
            )
        }
    }
}

@Composable
internal fun BarcodeField(ctx: FieldRenderContext) {
    val field = ctx.field
    val label = field.label?.let { FormsStrings.text(it) } ?: field.key
    val current = ctx.value?.toString().orEmpty()

    val launcher = rememberLauncherForActivityResult(CaptureContract()) { res ->
        if (res is CaptureResult.Success) {
            val extracted = res.metadata.panQr?.panNumber?.takeIf { it.isNotBlank() }
                ?: res.metadata.upiQr?.rawData
                ?: res.metadata.scanRaw
                ?: ""
            if (extracted.isNotBlank()) {
                ctx.onValueChange(extracted)
            }
        }
    }

    Column(
        modifier = ctx.modifier
            .fillMaxWidth()
            .testTag("forms-field-${field.key}"),
        verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.xs),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
        ) {
            KitTextField(
                value = current,
                onValueChange = { ctx.onValueChange(it) },
                label = label,
                placeholder = field.placeholder?.let { FormsStrings.text(it) },
                error = ctx.error,
                enabled = ctx.enabled,
                keyboardOptions = englishKeyboardOptions(),
                modifier = Modifier
                    .weight(1f)
                    .kitFormField(ctx.focusState, field.key),
            )
            KitButton(
                label = FormsStrings.chrome("sdk.forms.barcode.scan", "Scan code"),
                variant = KitButtonVariant.Tonal,
                size = KitButtonSize.Sm,
                enabled = ctx.enabled,
                onClick = {
                    launcher.launch(CameraRequestMapper.toCameraRequest(field.capture, CaptureMode.BARCODE_QR))
                },
                modifier = Modifier.testTag("forms-field-${field.key}-scan"),
            )
        }
    }
}

@Composable
internal fun OcrField(ctx: FieldRenderContext) {
    val field = ctx.field
    val label = field.label?.let { FormsStrings.text(it) } ?: field.key
    val current = ctx.value?.toString().orEmpty()

    val launcher = rememberLauncherForActivityResult(CaptureContract()) { res ->
        if (res is CaptureResult.Success) {
            val extracted = res.metadata.ocrExtracted ?: res.metadata.ocrText ?: ""
            if (extracted.isNotBlank()) {
                ctx.onValueChange(extracted)
            }
        }
    }

    Column(
        modifier = ctx.modifier
            .fillMaxWidth()
            .testTag("forms-field-${field.key}"),
        verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.xs),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
        ) {
            KitTextField(
                value = current,
                onValueChange = { ctx.onValueChange(it) },
                label = label,
                placeholder = field.placeholder?.let { FormsStrings.text(it) },
                error = ctx.error,
                enabled = ctx.enabled,
                keyboardOptions = englishKeyboardOptions(),
                modifier = Modifier
                    .weight(1f)
                    .kitFormField(ctx.focusState, field.key),
            )
            KitButton(
                label = FormsStrings.chrome("sdk.forms.ocr.scan", "Scan document"),
                variant = KitButtonVariant.Tonal,
                size = KitButtonSize.Sm,
                enabled = ctx.enabled,
                onClick = {
                    launcher.launch(CameraRequestMapper.toCameraRequest(field.capture, CaptureMode.OCR))
                },
                modifier = Modifier.testTag("forms-field-${field.key}-scan"),
            )
        }
    }
}

@Composable
internal fun LocationStampField(ctx: FieldRenderContext) {
    val field = ctx.field
    val locCfg = field.locationConfig
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    var acquiring by remember { mutableStateOf(false) }
    var showGate by remember { mutableStateOf(false) }
    var failureMsg by remember { mutableStateOf<String?>(null) }

    val stampMap = ctx.value as? Map<*, *>
    val request = remember(locCfg) {
        LocationRequest(
            requirePrecise = locCfg?.requirePrecise ?: true,
            maxAgeMs = locCfg?.maxAgeMs?.toLong() ?: 10_000L,
            timeoutMs = locCfg?.timeoutMs?.toLong() ?: 15_000L,
            blockMockLocation = locCfg?.blockMock ?: true,
        )
    }

    fun saveFix(fix: LocationResult.Fix) {
        failureMsg = null
        ctx.onValueChange(
            mapOf(
                "lat" to fix.lat,
                "lon" to fix.lon,
                "accuracyM" to fix.accuracyM.toDouble(),
                "fixTimeMs" to fix.fixTimeMs,
                "provider" to fix.provider,
                "isMock" to fix.isMock,
                "precision" to fix.precision.name.lowercase(),
            ),
        )
    }

    fun acquireNow() {
        if (acquiring) return
        acquiring = true
        failureMsg = null
        scope.launch {
            val res = LocationKit.current(context, request = request)
            acquiring = false
            when (res) {
                is LocationResult.Fix -> saveFix(res)
                is LocationResult.PermissionDenied,
                LocationResult.ServicesOff,
                -> showGate = true
                LocationResult.MockBlocked -> {
                    failureMsg = FormsStrings.chrome("sdk.location.mock.title", "Mock location detected")
                }
                is LocationResult.Timeout -> {
                    res.bestFix?.let { saveFix(it) } ?: run {
                        failureMsg = FormsStrings.chrome("sdk.forms.location.missing", "Location fix is required")
                    }
                }
                LocationResult.Unavailable -> {
                    failureMsg = FormsStrings.chrome("sdk.forms.location.missing", "Location fix is required")
                }
            }
        }
    }

    LaunchedEffect(field.key) {
        if (stampMap == null) {
            acquireNow()
        }
    }

    Column(
        modifier = ctx.modifier
            .fillMaxWidth()
            .kitFormField(ctx.focusState, field.key, focusable = false)
            .testTag("forms-field-${field.key}"),
        verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.xs),
    ) {
        if (stampMap != null) {
            val acc = (stampMap["accuracyM"] as? Number)?.toDouble()?.roundToInt() ?: 0
            KitStatusPill(
                label = FormsStrings.chrome(
                    "sdk.forms.location.acquired",
                    "Location captured (±{accuracy} m)",
                    mapOf("accuracy" to acc),
                ),
                status = KitStatus.Success,
            )
        } else {
            KitAlertBanner(
                severity = if (ctx.error != null || failureMsg != null) KitAlertSeverity.Error else KitAlertSeverity.Info,
                message = ctx.error ?: failureMsg ?: FormsStrings.chrome("sdk.location.acquiring", "Acquiring location..."),
                actionLabel = FormsStrings.chrome("sdk.forms.location.acquire", "Get current location"),
                onAction = ::acquireNow,
            )
        }
    }

    if (showGate) {
        val disclosureText = locCfg?.disclosure?.let { FormsStrings.text(it) }
        KitModalDialog(
            title = FormsStrings.chrome("sdk.location.disclosure.title", "Location access required"),
            onDismissRequest = { showGate = false },
            confirmLabel = FormsStrings.chrome("sdk.chrome.close", "Close"),
            onConfirm = { showGate = false },
            dismissible = true,
        ) {
            LocationGate(
                request = request,
                disclosureConfig = LocationDisclosureConfig(
                    features = listOf("form location verification"),
                    bodyOverride = disclosureText,
                ),
                onExit = { showGate = false },
            ) { fix ->
                showGate = false
                saveFix(fix)
            }
        }
    }
}
