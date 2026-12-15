package dev.rd.kit.ui.components

import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import dev.rd.kit.ui.theme.KitAppearance
import dev.rd.kit.ui.theme.KitTheme

@Composable
fun KitAppearanceSelector(
    selected: KitAppearance,
    onSelect: (KitAppearance) -> Unit,
    modifier: Modifier = Modifier,
    lightLabel: String = "Light",
    darkLabel: String = "Dark",
    systemLabel: String = "System",
) {
    KitSegmentedTabs(
        tabs = KitAppearance.entries,
        selected = selected,
        onSelect = onSelect,
        tabLabel = { mode ->
            when (mode) {
                KitAppearance.Light -> lightLabel
                KitAppearance.Dark -> darkLabel
                KitAppearance.System -> systemLabel
            }
        },
        modifier = modifier,
    )
}

@Preview(showBackground = true)
@Composable
private fun KitAppearanceSelectorPreview() {
    KitTheme {
        KitAppearanceSelector(
            selected = KitAppearance.System,
            onSelect = {},
            modifier = Modifier.padding(16.dp),
        )
    }
}
