package dev.rd.kit.location.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.LocationOn
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import dev.rd.kit.location.AddressResult
import dev.rd.kit.location.LocationStrings
import dev.rd.kit.location.NearbyPlace
import dev.rd.kit.ui.components.KitButton
import dev.rd.kit.ui.components.KitButtonVariant
import dev.rd.kit.ui.components.KitEmptyState
import dev.rd.kit.ui.components.KitSelectableTile
import dev.rd.kit.ui.components.KitTextField
import dev.rd.kit.ui.theme.KitTheme
import kotlin.math.roundToInt

@Composable
fun NearbyPlacesPicker(
    places: List<NearbyPlace>,
    onSelect: (AddressResult) -> Unit,
    onManualEntry: () -> Unit,
    onRetry: (() -> Unit)? = null,
    isLoading: Boolean = false,
    errorMessage: String? = null,
    modifier: Modifier = Modifier,
) {
    var query by remember { mutableStateOf("") }
    var selectedLine by remember { mutableStateOf<String?>(null) }

    val filtered = remember(places, query) {
        val q = query.trim()
        if (q.isEmpty()) places
        else places.filter {
            it.address.line.contains(q, ignoreCase = true) ||
                it.address.locality.contains(q, ignoreCase = true) ||
                it.address.city.contains(q, ignoreCase = true)
        }
    }

    Column(
        modifier = modifier
            .fillMaxWidth()
            .testTag("nearby-places-picker"),
        verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md),
    ) {
        Text(
            text = LocationStrings.text("sdk.location.nearby.title", "Select nearby place"),
            style = KitTheme.type.sectionTitle,
            color = KitTheme.colors.textPrimary,
        )

        KitTextField(
            value = query,
            onValueChange = { query = it },
            label = LocationStrings.text("sdk.location.nearby.searchHint", "Search address or landmark"),
            modifier = Modifier
                .fillMaxWidth()
                .testTag("nearby-places-search"),
        )

        when {
            isLoading -> {
                Text(
                    text = LocationStrings.text("sdk.chrome.loading", "Loading..."),
                    style = KitTheme.type.bodyMedium,
                    color = KitTheme.colors.textSecondary,
                    modifier = Modifier.testTag("nearby-places-loading"),
                )
            }

            errorMessage != null || filtered.isEmpty() -> {
                KitEmptyState(
                    title = errorMessage ?: LocationStrings.text("sdk.location.nearby.empty", "No nearby places found."),
                    actionLabel = if (onRetry != null) {
                        LocationStrings.text("sdk.location.nearby.retry", "Retry address")
                    } else null,
                    onAction = onRetry,
                    modifier = Modifier.testTag("nearby-places-empty"),
                )
            }

            else -> {
                LazyColumn(
                    modifier = Modifier
                        .fillMaxWidth()
                        .weight(1f, fill = false)
                        .testTag("nearby-places-list"),
                    verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.sm),
                ) {
                    itemsIndexed(filtered) { index, item ->
                        val distanceLabel = "${item.distanceMeters.roundToInt()} m"
                        KitSelectableTile(
                            title = item.address.line,
                            subtitle = listOf(item.address.city, item.address.pincode, distanceLabel)
                                .filter { it.isNotBlank() }
                                .joinToString(" · "),
                            icon = Icons.Filled.LocationOn,
                            selected = selectedLine == item.address.line,
                            onClick = {
                                selectedLine = item.address.line
                                onSelect(item.address)
                            },
                            modifier = Modifier.testTag("nearby-place-item-$index"),
                        )
                    }
                }
            }
        }

        KitButton(
            label = LocationStrings.text("sdk.location.nearby.manual", "Not listed, enter manually"),
            onClick = onManualEntry,
            variant = KitButtonVariant.Outline,
            modifier = Modifier
                .fillMaxWidth()
                .padding(top = KitTheme.spacing.xs)
                .testTag("nearby-places-manual"),
        )
    }
}
