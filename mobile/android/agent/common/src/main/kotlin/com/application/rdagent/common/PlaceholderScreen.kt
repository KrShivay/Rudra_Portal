package com.application.rdagent.common

import androidx.compose.foundation.layout.Column
import androidx.compose.runtime.Composable
import dev.rd.kit.ui.components.KitEmptyState
import dev.rd.kit.ui.components.KitTopAppBar

@Composable
fun ModulePlaceholder(title: String, onBack: () -> Unit) {
    Column {
        KitTopAppBar(title, onBack = onBack)
        KitEmptyState(title = title, description = "Coming soon")
    }
}
