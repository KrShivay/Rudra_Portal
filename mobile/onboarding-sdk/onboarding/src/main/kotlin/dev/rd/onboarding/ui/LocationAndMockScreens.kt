package dev.rd.onboarding.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import dev.rd.onboarding.OnboardingLocale
import dev.rd.onboarding.R

@Composable
internal fun LocationDisclosureScreen(
    locale: OnboardingLocale,
    onContinue: () -> Unit,
    onDeny: () -> Unit,
) {
    BackHandler(onBack = onDeny)
    LocalizedScreen(locale) {
        Surface(Modifier.fillMaxSize()) {
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .safeDrawingPadding()
                    .padding(24.dp)
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.SpaceBetween,
            ) {
                Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
                    Spacer(Modifier.height(16.dp))
                    Icon(
                        painter = painterResource(R.drawable.rd_ic_my_location),
                        contentDescription = null,
                        tint = MaterialTheme.colorScheme.primary,
                        modifier = Modifier.size(40.dp),
                    )
                    Text(
                        text = stringResource(R.string.rd_location_disclosure_title),
                        style = MaterialTheme.typography.headlineSmall,
                        modifier = Modifier
                            .semantics { heading() }
                            .testTag("location-disclosure-title"),
                    )
                    Text(
                        text = stringResource(R.string.rd_location_disclosure_body),
                        style = MaterialTheme.typography.bodyLarge,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.testTag("location-disclosure-body"),
                    )
                }
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(top = 24.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Button(
                        onClick = onContinue,
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(52.dp)
                            .testTag("location-disclosure-allow"),
                    ) {
                        Text(stringResource(R.string.rd_location_disclosure_allow))
                    }
                    OutlinedButton(
                        onClick = onDeny,
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(52.dp)
                            .testTag("location-disclosure-exit"),
                    ) {
                        Text(stringResource(R.string.rd_location_disclosure_exit))
                    }
                }
            }
        }
    }
}

@Composable
internal fun MockLocationBlockedScreen(
    locale: OnboardingLocale,
    busy: Boolean,
    onRecheck: () -> Unit,
    onExit: () -> Unit,
) {
    // Only Check again and Exit are permitted; block system back navigation.
    BackHandler(enabled = true) {}
    LocalizedScreen(locale) {
        Surface(Modifier.fillMaxSize()) {
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .safeDrawingPadding()
                    .padding(24.dp)
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.SpaceBetween,
            ) {
                Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
                    Spacer(Modifier.height(16.dp))
                    Icon(
                        painter = painterResource(R.drawable.rd_ic_error_circle),
                        contentDescription = null,
                        tint = MaterialTheme.colorScheme.error,
                        modifier = Modifier.size(40.dp),
                    )
                    Text(
                        text = stringResource(R.string.rd_mock_location_title),
                        style = MaterialTheme.typography.headlineSmall,
                        modifier = Modifier
                            .semantics { heading() }
                            .testTag("mock-location-title"),
                    )
                    Text(
                        text = stringResource(R.string.rd_mock_location_body),
                        style = MaterialTheme.typography.bodyLarge,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.testTag("mock-location-body"),
                    )
                }
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(top = 24.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    Button(
                        onClick = onRecheck,
                        enabled = !busy,
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(52.dp)
                            .testTag("mock-location-recheck"),
                    ) {
                        if (busy) {
                            CircularProgressIndicator(
                                modifier = Modifier.size(20.dp),
                                strokeWidth = 2.dp,
                                color = MaterialTheme.colorScheme.onPrimary,
                            )
                        } else {
                            Text(stringResource(R.string.rd_mock_location_recheck))
                        }
                    }
                    OutlinedButton(
                        onClick = onExit,
                        enabled = !busy,
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(52.dp)
                            .testTag("mock-location-exit"),
                    ) {
                        Text(stringResource(R.string.rd_mock_location_exit))
                    }
                }
            }
        }
    }
}

@Composable
internal fun SdkUpdateRequiredScreen(
    locale: OnboardingLocale,
    onExit: () -> Unit,
) {
    BackHandler(onBack = onExit)
    LocalizedScreen(locale) {
        Surface(Modifier.fillMaxSize()) {
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .safeDrawingPadding()
                    .padding(24.dp)
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.SpaceBetween,
            ) {
                Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
                    Spacer(Modifier.height(16.dp))
                    Icon(
                        painter = painterResource(R.drawable.rd_ic_error_circle),
                        contentDescription = null,
                        tint = MaterialTheme.colorScheme.error,
                        modifier = Modifier.size(40.dp),
                    )
                    Text(
                        text = stringResource(R.string.rd_sdk_update_title),
                        style = MaterialTheme.typography.headlineSmall,
                        modifier = Modifier
                            .semantics { heading() }
                            .testTag("sdk-update-title"),
                    )
                    Text(
                        text = stringResource(R.string.rd_sdk_update_body),
                        style = MaterialTheme.typography.bodyLarge,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.testTag("sdk-update-body"),
                    )
                }
                Button(
                    onClick = onExit,
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(52.dp)
                        .testTag("sdk-update-exit"),
                ) {
                    Text(stringResource(R.string.rd_sdk_update_exit))
                }
            }
        }
    }
}

@Composable
internal fun LocationServiceOffScreen(
    locale: OnboardingLocale,
    onOpenSettings: () -> Unit,
    onExit: () -> Unit,
) {
    BackHandler(onBack = onExit)
    LocalizedScreen(locale) {
        Surface(Modifier.fillMaxSize()) {
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .safeDrawingPadding()
                    .padding(24.dp)
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.SpaceBetween,
            ) {
                Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
                    Spacer(Modifier.height(16.dp))
                    Icon(
                        painter = painterResource(R.drawable.rd_ic_my_location),
                        contentDescription = null,
                        tint = MaterialTheme.colorScheme.error,
                        modifier = Modifier.size(40.dp),
                    )
                    Text(
                        text = stringResource(R.string.rd_gps_off_title),
                        style = MaterialTheme.typography.headlineSmall,
                        modifier = Modifier
                            .semantics { heading() }
                            .testTag("gps-off-title"),
                    )
                    Text(
                        text = stringResource(R.string.rd_gps_off_body),
                        style = MaterialTheme.typography.bodyLarge,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.testTag("gps-off-body"),
                    )
                }
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(top = 24.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Button(
                        onClick = onOpenSettings,
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(52.dp)
                            .testTag("gps-off-settings"),
                    ) {
                        Text(stringResource(R.string.rd_gps_off_open_settings))
                    }
                    OutlinedButton(
                        onClick = onExit,
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(52.dp)
                            .testTag("gps-off-exit"),
                    ) {
                        Text(stringResource(R.string.rd_gps_off_exit))
                    }
                }
            }
        }
    }
}
