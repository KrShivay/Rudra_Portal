package dev.rd.kit.ui.components

import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowDropDown
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.SemanticsModifier
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.error
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import dev.rd.kit.ui.theme.KitTheme

@Composable
fun KitTextField(
    value: String,
    onValueChange: (String) -> Unit,
    label: String,
    modifier: Modifier = Modifier,
    placeholder: String? = null,
    helperText: String? = null,
    error: String? = null,
    prefix: String? = null,
    suffix: String? = null,
    maxLength: Int? = null,
    showCounter: Boolean = maxLength != null,
    enabled: Boolean = true,
    readOnly: Boolean = false,
    singleLine: Boolean = true,
    minLines: Int = 1,
    maxLines: Int = if (singleLine) 1 else 4,
    leadingIcon: (@Composable () -> Unit)? = null,
    trailingIcon: (@Composable () -> Unit)? = null,
    keyboardOptions: KeyboardOptions = KeyboardOptions.Default,
    keyboardActions: KeyboardActions = KeyboardActions.Default,
    visualTransformation: VisualTransformation = VisualTransformation.None,
) {
    val colors = KitTheme.colors
    val hasError = !error.isNullOrBlank()
    Column(
        modifier = modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        OutlinedTextField(
            value = value,
            onValueChange = { next ->
                val clipped = if (maxLength != null && next.length > maxLength) next.take(maxLength) else next
                onValueChange(clipped)
            },
            modifier = Modifier
                .fillMaxWidth()
                .semantics {
                    if (error != null && error.isNotBlank()) error(error)
                },
            enabled = enabled,
            readOnly = readOnly,
            singleLine = singleLine,
            minLines = minLines,
            maxLines = maxLines,
            label = { Text(label, style = KitTheme.type.small) },
            placeholder = placeholder?.let { { Text(it, style = KitTheme.type.body, color = colors.textMuted) } },
            prefix = prefix?.let { { Text(it, style = KitTheme.type.body, color = colors.textSecondary) } },
            suffix = suffix?.let { { Text(it, style = KitTheme.type.body, color = colors.textSecondary) } },
            leadingIcon = leadingIcon,
            trailingIcon = trailingIcon,
            isError = hasError,
            textStyle = KitTheme.type.body.copy(color = if (enabled) colors.textPrimary else colors.disabledText),
            shape = KitTheme.shapes.input,
            keyboardOptions = keyboardOptions,
            keyboardActions = keyboardActions,
            visualTransformation = visualTransformation,
            colors = OutlinedTextFieldDefaults.colors(
                focusedContainerColor = colors.surface,
                unfocusedContainerColor = colors.surface,
                disabledContainerColor = colors.disabledBg,
                errorContainerColor = colors.surface,
                focusedBorderColor = colors.focusRing,
                unfocusedBorderColor = colors.borderStrong,
                disabledBorderColor = colors.border,
                errorBorderColor = colors.error,
                focusedLabelColor = colors.primary,
                unfocusedLabelColor = colors.textSecondary,
                errorLabelColor = colors.error,
                cursorColor = colors.primary,
            ),
        )
        val showCounterRow = showCounter && maxLength != null
        if (hasError || !helperText.isNullOrBlank() || showCounterRow) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 4.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                val supportText = if (hasError) error!! else helperText.orEmpty()
                Text(
                    text = supportText,
                    style = KitTheme.type.caption,
                    color = if (hasError) colors.error else colors.textSecondary,
                    modifier = Modifier.weight(1f),
                )
                if (showCounterRow) {
                    Text(
                        text = "${value.length}/$maxLength",
                        style = KitTheme.type.caption,
                        color = colors.textMuted,
                    )
                }
            }
        }
    }
}

@Composable
fun <T> KitSelect(
    label: String,
    options: List<T>,
    selected: T?,
    onSelect: (T) -> Unit,
    optionLabel: (T) -> String,
    modifier: Modifier = Modifier,
    placeholder: String? = null,
    error: String? = null,
    helperText: String? = null,
    enabled: Boolean = true,
    optionSubtitle: ((T) -> String?)? = null,
) {
    KitSearchSelect(
        label = label,
        options = options,
        selected = selected,
        onSelect = onSelect,
        optionLabel = optionLabel,
        modifier = modifier,
        placeholder = placeholder,
        error = error,
        helperText = helperText,
        enabled = enabled,
        searchable = false,
        optionSubtitle = optionSubtitle,
    )
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun <T> KitSearchSelect(
    label: String,
    options: List<T>,
    selected: T?,
    onSelect: (T) -> Unit,
    optionLabel: (T) -> String,
    modifier: Modifier = Modifier,
    placeholder: String? = null,
    searchPlaceholder: String = LocalKitStrings.current.searchPlaceholder,
    emptyText: String = LocalKitStrings.current.noMatchingOptions,
    error: String? = null,
    helperText: String? = null,
    enabled: Boolean = true,
    searchable: Boolean = true,
    optionSubtitle: ((T) -> String?)? = null,
    pinnedOptions: List<T> = emptyList(),
    recentLabel: String = LocalKitStrings.current.recent,
) {
    var open by rememberSaveable { mutableStateOf(false) }
    var query by rememberSaveable { mutableStateOf("") }
    val colors = KitTheme.colors
    val interactionSource = remember { MutableInteractionSource() }
    val hasCallerTestTag = remember(modifier) {
        modifier.foldIn(false) { acc, element ->
            acc || (element is SemanticsModifier && element.semanticsConfiguration.contains(SemanticsProperties.TestTag))
        }
    }

    Box(
        modifier = modifier
            .fillMaxWidth()
            .then(if (hasCallerTestTag) Modifier else Modifier.testTag("kit-select-trigger"))
            .clickable(
                enabled = enabled,
                interactionSource = interactionSource,
                indication = null,
                onClick = { open = true },
            ),
    ) {
        KitTextField(
            value = selected?.let(optionLabel).orEmpty(),
            onValueChange = {},
            label = label,
            placeholder = placeholder,
            error = error,
            helperText = helperText,
            enabled = enabled,
            readOnly = true,
            trailingIcon = {
                Icon(
                    imageVector = Icons.Filled.ArrowDropDown,
                    contentDescription = null,
                    tint = colors.textSecondary,
                )
            },
        )
        Box(
            modifier = Modifier
                .matchParentSize()
                .pointerInput(enabled) {
                    if (enabled) {
                        detectTapGestures { open = true }
                    }
                },
        )
    }

    if (open) {
        KitBottomSheet(
            onDismissRequest = {
                open = false
                query = ""
            },
            title = label,
        ) {
            if (searchable) {
                KitTextField(
                    value = query,
                    onValueChange = { query = it },
                    label = searchPlaceholder,
                    leadingIcon = {
                        Icon(
                            imageVector = Icons.Filled.Search,
                            contentDescription = null,
                            tint = colors.textSecondary,
                        )
                    },
                    trailingIcon = if (query.isNotEmpty()) {
                        {
                            IconButton(onClick = { query = "" }) {
                                Icon(
                                    imageVector = Icons.Filled.Close,
                                    contentDescription = LocalKitStrings.current.clear,
                                )
                            }
                        }
                    } else null,
                    modifier = Modifier.testTag("kit-search-select-input"),
                )
            }

            val (filteredPinned, filteredRest) = remember(options, pinnedOptions, query) {
                val q = query.trim()
                val matchesQuery: (T) -> Boolean = { item ->
                    q.isEmpty() ||
                        optionLabel(item).contains(q, ignoreCase = true) ||
                        optionSubtitle?.invoke(item)?.contains(q, ignoreCase = true) == true
                }
                val pinnedDistinct = pinnedOptions.distinct()
                val pinnedSet = pinnedDistinct.toSet()
                val pinned = pinnedDistinct.filter(matchesQuery)
                val rest = options.filter { it !in pinnedSet && matchesQuery(it) }
                pinned to rest
            }

            if (filteredPinned.isEmpty() && filteredRest.isEmpty()) {
                KitEmptyState(
                    title = emptyText,
                    modifier = Modifier.padding(vertical = KitTheme.spacing.lg),
                )
            } else {
                LazyColumn(
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(max = 360.dp),
                    verticalArrangement = Arrangement.spacedBy(2.dp),
                ) {
                    if (filteredPinned.isNotEmpty()) {
                        item(key = "kit-search-select-recent-header") {
                            Text(
                                text = recentLabel,
                                style = KitTheme.type.caption,
                                color = colors.textSecondary,
                                modifier = Modifier
                                    .padding(horizontal = KitTheme.spacing.md, vertical = KitTheme.spacing.xs)
                                    .testTag("kit-search-select-recent-header"),
                            )
                        }
                        items(filteredPinned) { item ->
                            SearchSelectRow(
                                item = item,
                                isSelected = item == selected,
                                optionLabel = optionLabel,
                                optionSubtitle = optionSubtitle,
                                onSelect = {
                                    onSelect(item)
                                    open = false
                                    query = ""
                                },
                            )
                        }
                        if (filteredRest.isNotEmpty()) {
                            item(key = "kit-search-select-pinned-divider") {
                                KitDivider(modifier = Modifier.padding(vertical = KitTheme.spacing.xs))
                            }
                        }
                    }
                    items(filteredRest) { item ->
                        SearchSelectRow(
                            item = item,
                            isSelected = item == selected,
                            optionLabel = optionLabel,
                            optionSubtitle = optionSubtitle,
                            onSelect = {
                                onSelect(item)
                                open = false
                                query = ""
                            },
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun <T> SearchSelectRow(
    item: T,
    isSelected: Boolean,
    optionLabel: (T) -> String,
    optionSubtitle: ((T) -> String?)?,
    onSelect: () -> Unit,
) {
    val colors = KitTheme.colors
    val subtitle = optionSubtitle?.invoke(item)?.takeIf { it.isNotBlank() }
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .defaultMinSize(minHeight = 48.dp)
            .clickable(onClick = onSelect)
            .padding(horizontal = KitTheme.spacing.md, vertical = KitTheme.spacing.sm),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(
            modifier = Modifier.weight(1f),
            verticalArrangement = Arrangement.spacedBy(2.dp),
        ) {
            Text(
                text = optionLabel(item),
                style = if (isSelected) KitTheme.type.bodyMedium else KitTheme.type.body,
                color = if (isSelected) colors.primary else colors.textPrimary,
            )
            if (subtitle != null) {
                Text(
                    text = subtitle,
                    style = KitTheme.type.caption,
                    color = colors.textSecondary,
                )
            }
        }
        if (isSelected) {
            Icon(
                imageVector = Icons.Filled.Check,
                contentDescription = null,
                tint = colors.primary,
            )
        }
    }
}

@Preview(showBackground = true)
@Composable
private fun KitInputsPreview() {
    KitTheme {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            KitTextField(
                value = "12500",
                onValueChange = {},
                label = "Collection amount",
                prefix = "₹",
                helperText = "Enter amount in rupees",
                maxLength = 10,
            )
            KitTextField(
                value = "ABCDE1234",
                onValueChange = {},
                label = "PAN number",
                error = "PAN must be 10 characters",
            )
            KitSearchSelect(
                label = "Business type",
                options = listOf("Kirana Store", "Pharmacy", "Mobile Recharge"),
                selected = "Kirana Store",
                onSelect = {},
                optionLabel = { it },
            )
        }
    }
}
