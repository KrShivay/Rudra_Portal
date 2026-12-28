package com.application.rdagent.dashboard

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.KeyboardType
import com.application.rdagent.common.AgentHost
import com.application.rdagent.common.ui.AgentLeaveGuard
import com.application.rdagent.common.ui.AgentLeavePolicy
import dev.rd.kit.ui.components.KitAlertBanner
import dev.rd.kit.ui.components.KitAlertSeverity
import dev.rd.kit.ui.components.KitButton
import dev.rd.kit.ui.components.KitCard
import dev.rd.kit.ui.components.KitDivider
import dev.rd.kit.ui.components.KitErrorState
import dev.rd.kit.ui.components.KitKeyValueList
import dev.rd.kit.ui.components.KitKeyValueRow
import dev.rd.kit.ui.components.KitScrollToFirstErrorEffect
import dev.rd.kit.ui.components.KitSelect
import dev.rd.kit.ui.components.KitSkeletonCard
import dev.rd.kit.ui.components.KitTextField
import dev.rd.kit.ui.components.KitTopAppBar
import dev.rd.kit.ui.components.kitFormField
import dev.rd.kit.ui.components.rememberKitFormFocusState
import dev.rd.kit.ui.theme.KitTheme
import kotlinx.coroutines.launch

@Composable
fun DashboardProfileDetailsRoute(host: AgentHost) {
    val vm = remember(host) { ProfileDetailsViewModel(host) }
    val state by vm.state.collectAsState()
    val scope = rememberCoroutineScope()
    val words = rememberDashboardFormStrings()
    LaunchedEffect(vm) { vm.load() }
    LaunchedEffect(vm, state.form.pinCode) { vm.lookupPostal() }
    AgentLeaveGuard(
        host.navigator,
        when {
            state.saving -> AgentLeavePolicy.Block(words.leaveSaving)
            state.dirty -> AgentLeavePolicy.Confirm(words.leaveDetails)
            else -> null
        },
    )
    ProfileDetailsScreen(
        state = state,
        onBack = host.navigator::back,
        onRefresh = { scope.launch { vm.load() } },
        onEdit = vm::edit,
        onSave = { scope.launch { vm.save() } },
    )
}

@Composable
fun ProfileDetailsScreen(
    state: ProfileDetailsUiState,
    onBack: () -> Unit,
    onRefresh: () -> Unit,
    onEdit: (field: String, value: String) -> Unit,
    onSave: () -> Unit,
) {
    val strings = rememberDashboardStrings()
    val spacing = KitTheme.spacing

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(KitTheme.colors.background)
            .testTag("profile-details-screen"),
    ) {
        KitTopAppBar(title = strings.myDetailsTitle, onBack = onBack, backContentDescription = strings.backLabel)
        val saved = state.saved
        when {
            saved != null -> Column(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth()
                    .imePadding()
                    .verticalScroll(rememberScrollState())
                    .padding(spacing.lg),
                verticalArrangement = Arrangement.spacedBy(spacing.lg),
            ) {
                val words = rememberDashboardFormStrings()
                KitCard(modifier = Modifier.fillMaxWidth().testTag("profile-details-card")) {
                    SectionTitle(words.accountSection)
                    KitDivider()
                    KitKeyValueList(
                        rows = listOf(
                            KitKeyValueRow(words.nameLabel, saved.ownerName),
                            KitKeyValueRow(words.mobileLabel, "••••••${saved.mobileLast4}"),
                            KitKeyValueRow(
                                words.lastUpdatedLabel,
                                saved.updatedAt?.let(::formatIstDateTimeSafe) ?: words.notSavedYet,
                            ),
                        ),
                    )
                }
                DetailsFormCard(state, words, onEdit, onSave)
            }
            state.loadError != null -> KitErrorState(
                title = strings.errorTitle,
                message = state.loadError.message,
                retryLabel = strings.retryLabel,
                onRetry = onRefresh,
                modifier = Modifier.padding(spacing.lg),
            )
            else -> Column(
                modifier = Modifier.fillMaxWidth().padding(spacing.lg),
                verticalArrangement = Arrangement.spacedBy(spacing.md),
            ) {
                repeat(2) { KitSkeletonCard() }
            }
        }
    }
}

@Composable
private fun SectionTitle(text: String) {
    Text(
        text = text,
        style = KitTheme.type.sectionTitle,
        color = KitTheme.colors.textPrimary,
        modifier = Modifier.semantics { heading() },
    )
}

@Composable
private fun DetailsFormCard(
    state: ProfileDetailsUiState,
    words: DashboardFormMessageSet,
    onEdit: (field: String, value: String) -> Unit,
    onSave: () -> Unit,
) {
    val form = state.form
    val errors = state.fieldErrors
    val enabled = !state.saving
    val focus = rememberKitFormFocusState(*DetailsField.all.toTypedArray())
    KitScrollToFirstErrorEffect(errors = errors, formState = focus)

    KitCard(modifier = Modifier.fillMaxWidth().testTag("profile-details-form")) {
        Column(verticalArrangement = Arrangement.spacedBy(KitTheme.spacing.md)) {
            SectionTitle(words.businessSection)
            if (state.success) {
                KitAlertBanner(
                    severity = KitAlertSeverity.Success,
                    message = words.detailsSaved,
                    modifier = Modifier.testTag("profile-details-success"),
                )
            }
            state.error?.let {
                KitAlertBanner(
                    severity = KitAlertSeverity.Error,
                    message = it,
                    modifier = Modifier.testTag("profile-details-error"),
                )
            }

            @Composable
            fun field(
                key: String,
                value: String,
                label: String,
                tag: String,
                maxLength: Int,
                keyboard: KeyboardType = KeyboardType.Text,
                helper: String? = null,
                error: String? = errors[key],
            ) {
                KitTextField(
                    value = value,
                    onValueChange = { onEdit(key, it) },
                    label = label,
                    helperText = helper,
                    error = error,
                    maxLength = maxLength,
                    showCounter = false,
                    enabled = enabled,
                    keyboardOptions = KeyboardOptions(keyboardType = keyboard),
                    modifier = Modifier.fillMaxWidth().kitFormField(focus, key).testTag(tag),
                )
            }

            field(DetailsField.BUSINESS_NAME, form.businessName, words.businessNameLabel, "profile-details-business-name", 80)
            field(DetailsField.EMAIL, form.email, words.emailLabel, "profile-details-email", 120, KeyboardType.Email, words.emailHelper)
            field(DetailsField.LINE1, form.line1, words.line1Label, "profile-details-address-line-1", 100)
            field(DetailsField.LINE2, form.line2, words.line2Label, "profile-details-line-2", 100)
            field(
                DetailsField.PIN_CODE, form.pinCode, words.pinCodeLabel, "profile-details-pin-code", 6, KeyboardType.Number,
                error = errors[DetailsField.PIN_CODE] ?: words.pinCodeNotFound.takeIf { state.pinUnknown },
            )
            KitSelect(
                label = words.postOfficeLabel,
                options = state.offices,
                selected = state.office,
                onSelect = { onEdit(DetailsField.POST_OFFICE, it.postOffice) },
                optionLabel = { it.postOffice },
                error = errors[DetailsField.POST_OFFICE],
                enabled = enabled && state.offices.isNotEmpty(),
                modifier = Modifier.fillMaxWidth().kitFormField(focus, DetailsField.POST_OFFICE).testTag("profile-details-post-office"),
            )
            KitKeyValueList(
                rows = listOf(
                    KitKeyValueRow(words.districtLabel, state.office?.district ?: "—"),
                    KitKeyValueRow(words.stateLabel, state.office?.state ?: "—"),
                ),
                modifier = Modifier.testTag("profile-details-state"),
            )
            KitButton(
                label = words.saveDetails,
                onClick = onSave,
                loading = state.saving,
                modifier = Modifier.fillMaxWidth().testTag("profile-details-save"),
            )
        }
    }
}
