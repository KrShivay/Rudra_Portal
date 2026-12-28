package com.application.rdagent.frame

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import com.application.rdagent.common.ui.rememberAgentStrings
import dev.rd.kit.ui.components.KitButton
import dev.rd.kit.ui.components.KitButtonVariant
import dev.rd.kit.ui.components.KitTopAppBar
import dev.rd.kit.ui.theme.KitTheme

internal object ServiceOffRoutes {
    const val ARG = "serviceId"
    const val PATTERN = "service-off/{$ARG}"
    fun of(serviceId: String) = "service-off/$serviceId"
}

/** Shown instead of a service that is not active: Register for DMT and AePS, otherwise why. */
@Composable
internal fun ServiceOffScreen(
    serviceId: String,
    title: String,
    register: Boolean,
    onBack: () -> Unit,
    onRegister: () -> Unit,
    onContactSupport: () -> Unit,
    onViewReports: () -> Unit,
) {
    val strings = rememberAgentStrings()
    val colors = KitTheme.colors
    val spacing = KitTheme.spacing
    Column(modifier = Modifier.fillMaxSize().background(colors.background)) {
        KitTopAppBar(title = title, onBack = onBack)
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(spacing.lg)
                .testTag(if (register) "$serviceId-access-unavailable" else "service-unavailable"),
            verticalArrangement = Arrangement.spacedBy(spacing.md),
        ) {
            Text(
                text = if (register) strings.serviceRegisterMessage else strings.serviceUnavailable,
                style = KitTheme.type.body,
                color = colors.textPrimary,
            )
            if (register) {
                KitButton(
                    label = strings.serviceRegister,
                    onClick = onRegister,
                    modifier = Modifier.fillMaxWidth().testTag("$serviceId-access-unavailable-register"),
                )
            } else {
                KitButton(
                    label = strings.serviceContactSupport,
                    onClick = onContactSupport,
                    modifier = Modifier.fillMaxWidth().testTag("service-unavailable-support"),
                )
                KitButton(
                    label = strings.serviceViewReports,
                    onClick = onViewReports,
                    variant = KitButtonVariant.Outline,
                    modifier = Modifier.fillMaxWidth().testTag("service-unavailable-reports"),
                )
            }
        }
    }
}
