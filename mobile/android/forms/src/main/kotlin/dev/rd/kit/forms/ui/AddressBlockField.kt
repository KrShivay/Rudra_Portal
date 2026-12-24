package dev.rd.kit.forms.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.input.KeyboardType
import dev.rd.kit.core.config.AddressPart
import dev.rd.kit.forms.FormsStrings
import dev.rd.kit.location.AddressResolution
import dev.rd.kit.location.AddressResolver
import dev.rd.kit.location.AddressResult
import dev.rd.kit.location.LocationDisclosureConfig
import dev.rd.kit.location.LocationKit
import dev.rd.kit.location.LocationRequest
import dev.rd.kit.location.LocationResult
import dev.rd.kit.location.NearbyPlace
import dev.rd.kit.location.PincodeLookup
import dev.rd.kit.location.PostOfficeEntry
import dev.rd.kit.location.ui.LocationGate
import dev.rd.kit.location.ui.NearbyPlacesPicker
import dev.rd.kit.ui.components.KitAlertBanner
import dev.rd.kit.ui.components.KitAlertSeverity
import dev.rd.kit.ui.components.KitBottomSheet
import dev.rd.kit.ui.components.KitButton
import dev.rd.kit.ui.components.KitButtonSize
import dev.rd.kit.ui.components.KitButtonVariant
import dev.rd.kit.ui.components.KitModalDialog
import dev.rd.kit.ui.components.KitSelectableTile
import dev.rd.kit.ui.components.KitTextField
import dev.rd.kit.ui.components.kitFormField
import dev.rd.kit.ui.theme.KitTheme
import kotlinx.coroutines.launch

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun AddressBlockField(ctx: FieldRenderContext) {
    val field = ctx.field
    val cfg = field.addressConfig
    val parts = cfg?.parts
    val allowNearby = cfg?.allowNearbyPlaces ?: true
    val allowPincode = cfg?.allowPincodeLookup ?: true
    val allowManual = cfg?.allowManual ?: true

    val addrMap = (ctx.value as? Map<*, *>)?.entries
        ?.associate { it.key.toString() to (it.value?.toString() ?: "") }
        ?: emptyMap()

    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    var showLocationGate by remember { mutableStateOf(false) }
    var showNearbySheet by remember { mutableStateOf(false) }
    var nearbyPlaces by remember { mutableStateOf<List<NearbyPlace>>(emptyList()) }
    var nearbyLoading by remember { mutableStateOf(false) }
    var nearbyError by remember { mutableStateOf<String?>(null) }

    var postOffices by remember { mutableStateOf<List<PostOfficeEntry>>(emptyList()) }
    var showPostOfficeSheet by remember { mutableStateOf(false) }
    var lookupError by remember { mutableStateOf<String?>(null) }
    var isLookingUp by remember { mutableStateOf(false) }

    fun applyAddress(addr: AddressResult, sourceStr: String) {
        val updated = addrMap.toMutableMap()
        if (addr.line.isNotBlank()) updated["line"] = addr.line
        if (addr.pincode.isNotBlank()) updated["pincode"] = addr.pincode
        if (addr.city.isNotBlank()) updated["city"] = addr.city
        if (addr.subDistrict.isNotBlank()) updated["subDistrict"] = addr.subDistrict
        if (addr.district.isNotBlank()) updated["district"] = addr.district
        if (addr.state.isNotBlank()) updated["state"] = addr.state
        updated["source"] = sourceStr
        ctx.onValueChange(updated)
    }

    fun resolveForFix(fix: LocationResult.Fix) {
        scope.launch {
            if (allowNearby) {
                showNearbySheet = true
                nearbyLoading = true
                nearbyError = null
                val places = AddressResolver.nearbyPlaces(context, fix.lat, fix.lon).getOrDefault(emptyList())
                nearbyPlaces = places
                nearbyLoading = false
                if (places.isEmpty()) {
                    when (val res = AddressResolver.resolve(context, fix)) {
                        is AddressResolution.Resolved -> {
                            applyAddress(res.address, "device")
                            showNearbySheet = false
                        }
                        is AddressResolution.ManualFallback -> {
                            nearbyError = res.reason
                        }
                    }
                }
            } else {
                when (val res = AddressResolver.resolve(context, fix)) {
                    is AddressResolution.Resolved -> applyAddress(res.address, "device")
                    is AddressResolution.ManualFallback -> lookupError = res.reason
                }
            }
        }
    }

    Column(
        modifier = ctx.modifier
            .fillMaxWidth()
            .kitFormField(ctx.focusState, field.key, focusable = false)
            .testTag("forms-field-${field.key}"),
        verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
    ) {
        field.label?.let {
            Text(
                text = FormsStrings.text(it),
                style = KitTheme.type.sectionTitle,
                color = KitTheme.colors.textPrimary,
            )
        }

        if (allowNearby || allowPincode) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
            ) {
                KitButton(
                    label = FormsStrings.chrome("sdk.forms.address.useGps", "Use GPS"),
                    variant = KitButtonVariant.Tonal,
                    size = KitButtonSize.Sm,
                    enabled = ctx.enabled,
                    onClick = {
                        lookupError = null
                        scope.launch {
                            when (val loc = LocationKit.current(context)) {
                                is LocationResult.Fix -> resolveForFix(loc)
                                else -> showLocationGate = true
                            }
                        }
                    },
                    modifier = Modifier
                        .weight(1f)
                        .testTag("forms-field-${field.key}-gps"),
                )
                if (allowPincode) {
                    val pin = addrMap["pincode"].orEmpty()
                    KitButton(
                        label = FormsStrings.chrome("sdk.forms.address.lookupPincode", "Lookup pincode"),
                        variant = KitButtonVariant.Outline,
                        size = KitButtonSize.Sm,
                        enabled = ctx.enabled && pin.length == 6 && !isLookingUp,
                        loading = isLookingUp,
                        onClick = {
                            lookupError = null
                            isLookingUp = true
                            scope.launch {
                                val res = PincodeLookup.lookup(pin)
                                isLookingUp = false
                                res.onSuccess { result ->
                                    if (result.postOffices.size == 1) {
                                        val po = result.postOffices.first()
                                        applyAddress(
                                            AddressResult(
                                                pincode = result.pincode,
                                                city = po.city,
                                                district = po.district,
                                                state = po.state,
                                            ),
                                            "server",
                                        )
                                    } else if (result.postOffices.isNotEmpty()) {
                                        postOffices = result.postOffices
                                        showPostOfficeSheet = true
                                    } else {
                                        lookupError = "No post offices found for $pin"
                                    }
                                }.onFailure { err ->
                                    lookupError = err.message ?: "Pincode lookup failed"
                                }
                            }
                        },
                        modifier = Modifier
                            .weight(1f)
                            .testTag("forms-field-${field.key}-pincode-lookup"),
                    )
                }
            }
        }

        lookupError?.let { msg ->
            KitAlertBanner(
                severity = KitAlertSeverity.Warning,
                message = msg,
            )
        }

        if (allowManual) {
            AddressPartInput(
                fieldKey = field.key,
                partName = "line",
                spec = parts?.line,
                defaultLabel = FormsStrings.chrome("sdk.forms.address.line", "Address line"),
                value = addrMap["line"].orEmpty(),
                error = ctx.fieldErrors["${field.key}.line"],
                enabled = ctx.enabled,
                ctx = ctx,
            )
            AddressPartInput(
                fieldKey = field.key,
                partName = "pincode",
                spec = parts?.pincode,
                defaultLabel = FormsStrings.chrome("sdk.forms.address.pincode", "Pincode"),
                value = addrMap["pincode"].orEmpty(),
                error = ctx.fieldErrors["${field.key}.pincode"],
                enabled = ctx.enabled,
                keyboardType = KeyboardType.Number,
                maxLength = 6,
                ctx = ctx,
            )
            AddressPartInput(
                fieldKey = field.key,
                partName = "city",
                spec = parts?.city,
                defaultLabel = FormsStrings.chrome("sdk.forms.address.city", "City"),
                value = addrMap["city"].orEmpty(),
                error = ctx.fieldErrors["${field.key}.city"],
                enabled = ctx.enabled,
                ctx = ctx,
            )
            if (parts?.subDistrict != null) {
                AddressPartInput(
                    fieldKey = field.key,
                    partName = "subDistrict",
                    spec = parts.subDistrict,
                    defaultLabel = FormsStrings.chrome("sdk.forms.address.subDistrict", "Sub-district"),
                    value = addrMap["subDistrict"].orEmpty(),
                    error = ctx.fieldErrors["${field.key}.subDistrict"],
                    enabled = ctx.enabled,
                    ctx = ctx,
                )
            }
            AddressPartInput(
                fieldKey = field.key,
                partName = "district",
                spec = parts?.district,
                defaultLabel = FormsStrings.chrome("sdk.forms.address.district", "District"),
                value = addrMap["district"].orEmpty(),
                error = ctx.fieldErrors["${field.key}.district"],
                enabled = ctx.enabled,
                ctx = ctx,
            )
            AddressPartInput(
                fieldKey = field.key,
                partName = "state",
                spec = parts?.state,
                defaultLabel = FormsStrings.chrome("sdk.forms.address.state", "State"),
                value = addrMap["state"].orEmpty(),
                error = ctx.fieldErrors["${field.key}.state"],
                enabled = ctx.enabled,
                ctx = ctx,
            )
        }

        ctx.error?.let { err ->
            if (ctx.fieldErrors.keys.none { it.startsWith("${field.key}.") }) {
                Text(
                    text = err,
                    style = KitTheme.type.caption,
                    color = KitTheme.colors.error,
                )
            }
        }
    }

    if (showLocationGate) {
        KitModalDialog(
            title = FormsStrings.chrome("sdk.location.disclosure.title", "Location access required"),
            onDismissRequest = { showLocationGate = false },
            confirmLabel = FormsStrings.chrome("sdk.chrome.close", "Close"),
            onConfirm = { showLocationGate = false },
            dismissible = true,
        ) {
            LocationGate(
                request = LocationRequest(requirePrecise = true, blockMockLocation = true),
                disclosureConfig = LocationDisclosureConfig(features = listOf("address lookup")),
                onExit = { showLocationGate = false },
            ) { fix ->
                showLocationGate = false
                resolveForFix(fix)
            }
        }
    }

    if (showNearbySheet) {
        KitBottomSheet(onDismissRequest = { showNearbySheet = false }) {
            NearbyPlacesPicker(
                places = nearbyPlaces,
                isLoading = nearbyLoading,
                errorMessage = nearbyError,
                onSelect = { addr ->
                    applyAddress(addr, "device")
                    showNearbySheet = false
                },
                onManualEntry = { showNearbySheet = false },
                modifier = Modifier.padding(KitTheme.spacing.md),
            )
        }
    }

    if (showPostOfficeSheet) {
        KitBottomSheet(onDismissRequest = { showPostOfficeSheet = false }) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(KitTheme.spacing.md),
                verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
            ) {
                Text(
                    text = FormsStrings.chrome("sdk.forms.address.selectPostOffice", "Select post office"),
                    style = KitTheme.type.sectionTitle,
                    color = KitTheme.colors.textPrimary,
                )
                postOffices.forEachIndexed { idx, po ->
                    KitSelectableTile(
                        title = po.name,
                        subtitle = listOf(po.city, po.district, po.state).filter { it.isNotBlank() }.joinToString(", "),
                        selected = false,
                        onClick = {
                            applyAddress(
                                AddressResult(
                                    pincode = addrMap["pincode"].orEmpty(),
                                    city = po.city,
                                    district = po.district,
                                    state = po.state,
                                ),
                                "server",
                            )
                            showPostOfficeSheet = false
                        },
                        modifier = Modifier.testTag("forms-field-${field.key}-po-$idx"),
                    )
                }
            }
        }
    }
}

@Composable
private fun AddressPartInput(
    fieldKey: String,
    partName: String,
    spec: AddressPart?,
    defaultLabel: String,
    value: String,
    error: String?,
    enabled: Boolean,
    keyboardType: KeyboardType = KeyboardType.Text,
    maxLength: Int? = null,
    ctx: FieldRenderContext,
) {
    val label = spec?.label?.let { FormsStrings.text(it) } ?: defaultLabel
    KitTextField(
        value = value,
        onValueChange = { ctx.onAddressPartChange(partName, it) },
        label = label,
        error = error,
        enabled = enabled,
        maxLength = maxLength,
        showCounter = false,
        keyboardOptions = englishKeyboardOptions(keyboardType),
        modifier = Modifier
            .kitFormField(ctx.focusState, "$fieldKey.$partName")
            .testTag("forms-field-$fieldKey-$partName"),
    )
}
