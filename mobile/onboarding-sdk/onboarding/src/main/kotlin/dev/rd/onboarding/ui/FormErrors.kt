package dev.rd.onboarding.ui

import androidx.annotation.StringRes
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import dev.rd.onboarding.R
import dev.rd.onboarding.config.OnboardingFieldConfigDto
import dev.rd.onboarding.flow.Validators

/**
 * Shared FE-c form error coordinator for the onboarding SDK (mirrors the app kit's
 * KitFormFocusState without depending on :ui). Keeps [FocusRequester] and
 * [BringIntoViewRequester] per field key in visual order, and scrolls to + focuses the
 * first field with a non-blank error message.
 */
@OptIn(ExperimentalFoundationApi::class)
@Stable
internal class SdkFormFocusState(
    private val fieldOrder: List<String>,
) {
    private val focusRequesters = LinkedHashMap<String, FocusRequester>()
    private val bringIntoViewRequesters = LinkedHashMap<String, BringIntoViewRequester>()

    fun focusRequester(field: String): FocusRequester =
        focusRequesters.getOrPut(field) { FocusRequester() }

    @OptIn(ExperimentalFoundationApi::class)
    fun bringIntoViewRequester(field: String): BringIntoViewRequester =
        bringIntoViewRequesters.getOrPut(field) { BringIntoViewRequester() }

    fun firstErrorField(errors: Map<String, String?>): String? =
        fieldOrder.firstOrNull { !errors[it].isNullOrBlank() }
            ?: errors.entries.firstOrNull { !it.value.isNullOrBlank() }?.key

    @OptIn(ExperimentalFoundationApi::class)
    suspend fun scrollToAndFocusFirst(errors: Map<String, String?>) {
        val first = firstErrorField(errors) ?: return
        runCatching { bringIntoViewRequesters[first]?.bringIntoView() }
        runCatching { focusRequesters[first]?.requestFocus() }
    }
}

@Composable
internal fun rememberSdkFormFocusState(vararg fieldOrder: String): SdkFormFocusState {
    val keys = fieldOrder.toList()
    return remember(keys) { SdkFormFocusState(keys) }
}

@OptIn(ExperimentalFoundationApi::class)
internal fun Modifier.sdkFormField(
    state: SdkFormFocusState,
    field: String,
    focusable: Boolean = true,
): Modifier = this
    .bringIntoViewRequester(state.bringIntoViewRequester(field))
    .then(if (focusable) Modifier.focusRequester(state.focusRequester(field)) else Modifier)

@Composable
internal fun SdkScrollToFirstErrorEffect(
    errors: Map<String, String?>,
    formState: SdkFormFocusState,
    trigger: Int = 0,
) {
    LaunchedEffect(errors, trigger) {
        if (errors.values.any { !it.isNullOrBlank() }) {
            formState.scrollToAndFocusFirst(errors)
        }
    }
}

/**
 * Maps server `fieldErrors` (path -> message or message code) onto client form field keys,
 * and resolves known server message codes via the SDK EN/HI string catalogue.
 */
internal object SdkFieldErrorMapper {
    fun firstMessage(
        fieldErrors: Map<String, String>,
        vararg keys: String,
    ): String? = keys.firstNotNullOfOrNull { key ->
        fieldErrors[key]?.takeIf { it.isNotBlank() }
    }

    fun mapServerErrors(
        fieldErrors: Map<String, String>,
        vararg aliases: Pair<String, List<String>>,
    ): Map<String, String> {
        if (fieldErrors.isEmpty()) return emptyMap()
        return buildMap {
            for ((targetKey, serverKeys) in aliases) {
                val msg = serverKeys.firstNotNullOfOrNull { key ->
                    fieldErrors[key]?.takeIf { it.isNotBlank() }
                }
                if (msg != null) put(targetKey, msg)
            }
        }
    }

    @StringRes
    fun messageResForCode(code: String): Int? = when (code.trim()) {
        "REQUIRED", "FIELD_REQUIRED" -> R.string.rd_field_required
        "INVALID_FORMAT", "PATTERN", "INVALID_PATTERN", "INVALID_OPTION", "INVALID_DATE" -> R.string.rd_field_pattern
        "INVALID_EMAIL" -> R.string.rd_invalid_email
        "INVALID_MOBILE" -> R.string.rd_invalid_mobile
        "INVALID_PAN" -> R.string.rd_invalid_pan
        "INVALID_IFSC" -> R.string.rd_invalid_ifsc
        "INVALID_GSTIN" -> R.string.rd_invalid_gstin
        "INVALID_PINCODE" -> R.string.rd_invalid_postal
        "INVALID_AADHAAR" -> R.string.rd_invalid_aadhaar
        "LATIN_ONLY" -> R.string.rd_field_latin_only
        else -> null
    }
}

@Composable
internal fun resolveServerFieldError(rawOrCode: String?): String? {
    val value = rawOrCode?.takeIf { it.isNotBlank() } ?: return null
    val res = SdkFieldErrorMapper.messageResForCode(value)
    return if (res != null) stringResource(res) else value
}

@Composable
internal fun FieldErrorText(
    message: String,
    tag: String? = null,
    isInlineBlock: Boolean = false,
    fieldSupportingPadding: Boolean = false,
) {
    Text(
        text = message,
        color = if (isInlineBlock) MaterialTheme.colorScheme.error else androidx.compose.ui.graphics.Color.Unspecified,
        style = if (isInlineBlock) MaterialTheme.typography.bodySmall else androidx.compose.ui.text.TextStyle.Default,
        modifier = Modifier
            .then(if (fieldSupportingPadding) Modifier.padding(start = 16.dp, top = 4.dp, end = 16.dp) else Modifier)
            .then(if (tag != null) Modifier.testTag("$tag-error") else Modifier),
    )
}

@Composable
internal fun fieldErrorMessage(
    key: String,
    value: String?,
    fieldConfig: OnboardingFieldConfigDto?,
    bffErrors: Map<String, String>,
    attempted: Boolean,
    defaultRequired: Boolean = false,
    @StringRes requiredRes: Int = R.string.rd_field_required,
): String? {
    val fieldName = key.substringAfter('.')
    val bffRaw = SdkFieldErrorMapper.firstMessage(bffErrors, "data.$fieldName", key, fieldName)
    resolveServerFieldError(bffRaw)?.let { return it }
    if (value.isNullOrBlank()) {
        val isRequired = fieldConfig?.required ?: defaultRequired
        return if (attempted && isRequired) stringResource(requiredRes) else null
    }
    return validatorErrorText(Validators.validateField(key, value, fieldConfig))
}

@Composable
internal fun validatorErrorText(error: Validators.FieldError?): String? = when (error) {
    null -> null
    Validators.FieldError.Required -> stringResource(R.string.rd_field_required)
    is Validators.FieldError.MinLength -> stringResource(R.string.rd_field_min_length, error.min)
    is Validators.FieldError.MaxLength -> stringResource(R.string.rd_field_max_length, error.max)
    Validators.FieldError.Pattern -> stringResource(R.string.rd_field_pattern)
    Validators.FieldError.InvalidDate -> stringResource(R.string.rd_field_pattern)
    is Validators.FieldError.MinAge -> stringResource(R.string.rd_field_min_age, error.minYears)
    is Validators.FieldError.MaxAge -> stringResource(R.string.rd_field_max_age, error.maxYears)
    Validators.FieldError.InvalidOption -> stringResource(R.string.rd_field_pattern)
    Validators.FieldError.LatinOnly -> stringResource(R.string.rd_field_latin_only)
    Validators.FieldError.InvalidEmail -> stringResource(R.string.rd_field_pattern)
}
