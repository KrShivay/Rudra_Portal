package com.application.rdagent.dashboard

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.os.Build
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Info
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.Person
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import com.application.rdagent.common.BiometricState
import com.application.rdagent.common.api.generated.AppGetIibfCertificateResponseStatus
import com.application.rdagent.common.api.generated.AppGetProfileTermsResponseDocumentsItemDocument
import com.application.rdagent.common.legal.LegalDocument
import com.application.rdagent.common.legal.LegalDocumentScreen
import dev.rd.kit.ui.components.KitAlertBanner
import dev.rd.kit.ui.components.KitAlertSeverity
import dev.rd.kit.ui.components.KitButton
import dev.rd.kit.ui.components.KitButtonSize
import dev.rd.kit.ui.components.KitButtonVariant
import dev.rd.kit.ui.components.KitCard
import dev.rd.kit.ui.components.KitDivider
import dev.rd.kit.ui.components.KitEmptyState
import dev.rd.kit.ui.components.KitErrorState
import dev.rd.kit.ui.components.KitKeyValueList
import dev.rd.kit.ui.components.KitKeyValueRow
import dev.rd.kit.ui.components.KitSkeletonCard
import dev.rd.kit.ui.components.KitStatus
import dev.rd.kit.ui.components.KitStatusPill
import dev.rd.kit.ui.components.KitSwitch
import dev.rd.kit.ui.components.KitTopAppBar
import dev.rd.kit.ui.theme.KitTheme

private fun copySupportText(context: Context, text: String) {
    val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager ?: return
    cm.setPrimaryClip(ClipData.newPlainText("support", text))
}

@Composable
fun ProfileDetailsScreen(
    state: ProfileUiState,
    onBack: () -> Unit,
    onRefresh: () -> Unit,
) {
    val colors = KitTheme.colors
    val spacing = KitTheme.spacing

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.background)
            .testTag("profile-details-screen"),
    ) {
        KitTopAppBar(
            title = DashboardStrings.myDetailsTitle,
            onBack = onBack,
            backContentDescription = DashboardStrings.backLabel,
        )
        when {
            state.loading && state.details == null -> {
                Column(
                    modifier = Modifier.fillMaxWidth().padding(spacing.lg),
                    verticalArrangement = Arrangement.spacedBy(spacing.md),
                ) {
                    repeat(2) { KitSkeletonCard() }
                }
            }
            state.error != null && state.details == null -> {
                KitErrorState(
                    title = DashboardStrings.errorTitle,
                    message = state.error.message,
                    retryLabel = DashboardStrings.retryLabel,
                    onRetry = onRefresh,
                    modifier = Modifier.padding(spacing.lg),
                )
            }
            else -> {
                LazyColumn(
                    modifier = Modifier.weight(1f).fillMaxWidth(),
                    contentPadding = PaddingValues(spacing.lg),
                    verticalArrangement = Arrangement.spacedBy(spacing.lg),
                ) {
                    state.details?.let { details ->
                        item(key = "details-card") {
                            KitCard(modifier = Modifier.fillMaxWidth().testTag("profile-details-card")) {
                                Text(
                                    text = DashboardStrings.detailsSection,
                                    style = KitTheme.type.sectionTitle,
                                    color = colors.textPrimary,
                                    modifier = Modifier.semantics { heading() },
                                )
                                KitDivider()
                                val addr = details.address
                                val rows = buildList {
                                    add(KitKeyValueRow(DashboardStrings.ownerNameLabel, details.ownerName))
                                    details.businessName?.let { add(KitKeyValueRow(DashboardStrings.businessNameLabel, it)) }
                                    details.email?.let { add(KitKeyValueRow(DashboardStrings.emailLabel, it)) }
                                    add(KitKeyValueRow(DashboardStrings.mobileLabel, "XXXXXX${details.mobileLast4}"))
                                    if (addr != null) {
                                        val fullAddress = listOfNotNull(addr.line1, addr.line2, addr.postOffice)
                                            .filter { it.isNotBlank() }
                                            .joinToString(", ")
                                        add(KitKeyValueRow(DashboardStrings.addressLabel, fullAddress))
                                        add(KitKeyValueRow(DashboardStrings.pinCodeLabel, addr.pinCode))
                                        add(KitKeyValueRow(DashboardStrings.districtLabel, addr.district))
                                        add(KitKeyValueRow(DashboardStrings.stateLabel, addr.state))
                                    }
                                    details.updatedAt?.let {
                                        add(KitKeyValueRow(DashboardStrings.lastUpdatedLabel, formatIstDateTimeSafe(it)))
                                    }
                                }
                                KitKeyValueList(rows = rows)
                            }
                        }
                    }
                    state.profile?.entitlements?.takeIf { it.isNotEmpty() }?.let { list ->
                        item(key = "services-card") {
                            KitCard(modifier = Modifier.fillMaxWidth()) {
                                Text(
                                    text = DashboardStrings.servicesEnabledLabel,
                                    style = KitTheme.type.sectionTitle,
                                    color = colors.textPrimary,
                                    modifier = Modifier.semantics { heading() },
                                )
                                KitDivider()
                                Text(
                                    text = list.joinToString(", ") { DashboardServiceLabels.label(it) },
                                    style = KitTheme.type.body,
                                    color = colors.textPrimary,
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun ProfileSecurityScreen(
    state: ProfileUiState,
    biometricState: BiometricState?,
    onSetBiometricEnabled: (Boolean) -> Unit,
    onBack: () -> Unit,
) {
    val colors = KitTheme.colors
    val spacing = KitTheme.spacing

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.background)
            .testTag("profile-security-screen"),
    ) {
        KitTopAppBar(
            title = DashboardStrings.securityTitle,
            onBack = onBack,
            backContentDescription = DashboardStrings.backLabel,
        )
        LazyColumn(
            modifier = Modifier.weight(1f).fillMaxWidth(),
            contentPadding = PaddingValues(spacing.lg),
            verticalArrangement = Arrangement.spacedBy(spacing.lg),
        ) {
            item(key = "security-factors") {
                KitCard(modifier = Modifier.fillMaxWidth().testTag("profile-security-card")) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(spacing.xs),
                    ) {
                        Icon(
                            imageVector = Icons.Filled.Lock,
                            contentDescription = null,
                            tint = colors.primary,
                            modifier = Modifier.size(18.dp),
                        )
                        Text(
                            text = DashboardStrings.securitySection,
                            style = KitTheme.type.sectionTitle,
                            color = colors.textPrimary,
                            modifier = Modifier.semantics { heading() },
                        )
                    }
                    KitDivider()
                    state.profile?.let { profile ->
                        KitKeyValueList(
                            rows = listOf(
                                KitKeyValueRow(
                                    DashboardStrings.pinLabel,
                                    if (profile.factors.pinSet) "Set" else "Not set",
                                ),
                                KitKeyValueRow(
                                    DashboardStrings.tpinLabel,
                                    if (profile.factors.tpinSet) "Set" else "Not set",
                                ),
                                KitKeyValueRow(
                                    DashboardStrings.tpinChangedLabel,
                                    formatIstDateTimeSafe(profile.factors.tpinChangedAt),
                                ),
                                KitKeyValueRow(
                                    DashboardStrings.moneyCooldownLabel,
                                    profile.moneyBlockedUntil?.let { "Until ${formatIstDateTimeSafe(it)}" } ?: "None",
                                ),
                            ),
                        )
                        KitDivider()
                    }
                    if (biometricState?.available == true) {
                        KitSwitch(
                            checked = biometricState.enabled,
                            onCheckedChange = onSetBiometricEnabled,
                            enabled = !state.biometricBusy && !state.signingOut,
                            label = DashboardStrings.biometricLabel,
                            description = DashboardStrings.biometricUpdating.takeIf { state.biometricBusy },
                            modifier = Modifier.testTag("profile-biometric-row"),
                        )
                        KitDivider()
                    }
                    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Text(
                            text = DashboardStrings.forgotPinTitle,
                            style = KitTheme.type.bodyMedium,
                            color = colors.textPrimary,
                        )
                        Text(
                            text = DashboardStrings.forgotPinHelp,
                            style = KitTheme.type.caption,
                            color = colors.textSecondary,
                        )
                    }
                    KitDivider()
                    KitAlertBanner(
                        severity = KitAlertSeverity.Info,
                        message = DashboardStrings.passwordTpinWebNote,
                    )
                }
            }
        }
    }
}

@Composable
fun ProfileDevicesScreen(
    agentCode: String?,
    onBack: () -> Unit,
) {
    val colors = KitTheme.colors
    val spacing = KitTheme.spacing
    val deviceName = "${Build.MANUFACTURER} ${Build.MODEL}".trim().ifBlank { "Android device" }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.background)
            .testTag("profile-devices-screen"),
    ) {
        KitTopAppBar(
            title = DashboardStrings.devicesTitle,
            onBack = onBack,
            backContentDescription = DashboardStrings.backLabel,
        )
        LazyColumn(
            modifier = Modifier.weight(1f).fillMaxWidth(),
            contentPadding = PaddingValues(spacing.lg),
            verticalArrangement = Arrangement.spacedBy(spacing.lg),
        ) {
            item(key = "current-device") {
                KitCard(modifier = Modifier.fillMaxWidth()) {
                    Text(
                        text = DashboardStrings.currentDeviceLabel,
                        style = KitTheme.type.sectionTitle,
                        color = colors.textPrimary,
                        modifier = Modifier.semantics { heading() },
                    )
                    KitDivider()
                    KitKeyValueList(
                        rows = buildList {
                            add(KitKeyValueRow(DashboardStrings.currentDeviceLabel, deviceName))
                            agentCode?.let { add(KitKeyValueRow(DashboardStrings.agentCodeLabel, it)) }
                            add(KitKeyValueRow("Binding", "Active"))
                        },
                    )
                    KitDivider()
                    KitAlertBanner(
                        severity = KitAlertSeverity.Info,
                        message = DashboardStrings.devicePolicyNote,
                    )
                }
            }
        }
    }
}

@Composable
fun ProfileTermsScreen(
    state: ProfileUiState,
    onBack: () -> Unit,
    onReadTerms: (AppGetProfileTermsResponseDocumentsItemDocument) -> Unit,
) {
    val colors = KitTheme.colors
    val spacing = KitTheme.spacing

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.background)
            .testTag("profile-terms-screen"),
    ) {
        KitTopAppBar(
            title = DashboardStrings.termsTitle,
            onBack = onBack,
            backContentDescription = DashboardStrings.backLabel,
        )
        LazyColumn(
            modifier = Modifier.weight(1f).fillMaxWidth(),
            contentPadding = PaddingValues(spacing.lg),
            verticalArrangement = Arrangement.spacedBy(spacing.lg),
        ) {
            when {
                state.terms.isNotEmpty() -> item(key = "terms-card") {
                    KitCard(modifier = Modifier.fillMaxWidth().testTag("profile-terms-card")) {
                        Text(
                            text = DashboardStrings.termsSection,
                            style = KitTheme.type.sectionTitle,
                            color = colors.textPrimary,
                            modifier = Modifier.semantics { heading() },
                        )
                        Text(
                            text = DashboardStrings.termsReadHint,
                            style = KitTheme.type.caption,
                            color = colors.textSecondary,
                        )
                        KitDivider()
                        state.terms.forEach { doc ->
                            TermsRow(doc = doc, onRead = { onReadTerms(doc.document) })
                        }
                    }
                }
                state.loading -> item(key = "terms-loading") { KitSkeletonCard() }
                else -> item(key = "terms-unavailable") {
                    Text(
                        text = DashboardStrings.termsUnavailable,
                        style = KitTheme.type.body,
                        color = colors.textSecondary,
                        modifier = Modifier.testTag("profile-terms-unavailable"),
                    )
                }
            }
        }
    }
}

/** Full text of one terms document with the Accept button at the bottom while the current version is pending. */
@Composable
fun ProfileTermsReadScreen(
    document: AppGetProfileTermsResponseDocumentsItemDocument,
    state: ProfileUiState,
    onBack: () -> Unit,
    onAcceptTerms: (AppGetProfileTermsResponseDocumentsItemDocument, String) -> Unit,
) {
    val item = state.terms.firstOrNull { it.document == document }
    val legal = when (document) {
        AppGetProfileTermsResponseDocumentsItemDocument.TERMS -> LegalDocument.TERMS
        AppGetProfileTermsResponseDocumentsItemDocument.REFERRAL_TERMS -> LegalDocument.REFERRAL_TERMS
    }
    val pending = item != null && item.acceptedVersion != item.currentVersion
    LegalDocumentScreen(
        document = legal,
        onBack = onBack,
        version = item?.currentVersion,
        footer = if (pending && item != null) {
            {
                KitButton(
                    label = DashboardStrings.acceptTerms,
                    onClick = { onAcceptTerms(item.document, item.currentVersion) },
                    loading = state.acceptingDocument == item.document.name,
                    modifier = Modifier.fillMaxWidth().testTag("accept-terms-${item.document.name.lowercase()}"),
                )
            }
        } else {
            null
        },
    )
}

@Composable
fun ProfileIibfScreen(
    state: ProfileUiState,
    onBack: () -> Unit,
    onRefresh: () -> Unit,
) {
    val colors = KitTheme.colors
    val spacing = KitTheme.spacing

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.background)
            .testTag("profile-iibf-screen"),
    ) {
        KitTopAppBar(
            title = DashboardStrings.iibfTitle,
            onBack = onBack,
            backContentDescription = DashboardStrings.backLabel,
        )
        LazyColumn(
            modifier = Modifier.weight(1f).fillMaxWidth(),
            contentPadding = PaddingValues(spacing.lg),
            verticalArrangement = Arrangement.spacedBy(spacing.lg),
        ) {
            item(key = "iibf-card") {
                KitCard(modifier = Modifier.fillMaxWidth().testTag("profile-iibf-card")) {
                    Text(
                        text = DashboardStrings.iibfSection,
                        style = KitTheme.type.sectionTitle,
                        color = colors.textPrimary,
                        modifier = Modifier.semantics { heading() },
                    )
                    KitDivider()
                    val iibf = state.iibf
                    when {
                        state.iibfLoading && iibf == null -> KitSkeletonCard()
                        iibf == null -> {
                            Text(
                                text = "IIBF certificate status is unavailable right now.",
                                style = KitTheme.type.small,
                                color = colors.textSecondary,
                            )
                            KitButton(
                                label = DashboardStrings.retryLabel,
                                onClick = onRefresh,
                                variant = KitButtonVariant.Outline,
                                size = KitButtonSize.Sm,
                                modifier = Modifier.testTag("profile-iibf-retry"),
                            )
                        }
                        else -> {
                            val statusLabel = when (iibf.status) {
                                AppGetIibfCertificateResponseStatus.NOT_UPLOADED -> "Not uploaded"
                                AppGetIibfCertificateResponseStatus.PENDING_REVIEW -> "Pending review"
                                AppGetIibfCertificateResponseStatus.APPROVED -> "Approved"
                                AppGetIibfCertificateResponseStatus.REJECTED -> "Rejected"
                            }
                            KitKeyValueList(
                                rows = buildList {
                                    add(KitKeyValueRow(DashboardStrings.iibfStatusLabel, statusLabel))
                                    iibf.uploadedAt?.let {
                                        add(KitKeyValueRow(DashboardStrings.iibfUploadedLabel, formatIstDateTimeSafe(it)))
                                    }
                                    iibf.reviewReason?.takeIf { it.isNotBlank() }?.let {
                                        add(KitKeyValueRow(DashboardStrings.iibfReviewReasonLabel, it))
                                    }
                                },
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun ProfileSupportScreen(
    agentCode: String?,
    onBack: () -> Unit,
) {
    val colors = KitTheme.colors
    val spacing = KitTheme.spacing
    val context = LocalContext.current

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.background)
            .testTag("profile-support-screen"),
    ) {
        KitTopAppBar(
            title = DashboardStrings.supportTitle,
            onBack = onBack,
            backContentDescription = DashboardStrings.backLabel,
        )
        LazyColumn(
            modifier = Modifier.weight(1f).fillMaxWidth(),
            contentPadding = PaddingValues(spacing.lg),
            verticalArrangement = Arrangement.spacedBy(spacing.lg),
        ) {
            item(key = "support-card") {
                KitCard(modifier = Modifier.fillMaxWidth()) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(spacing.xs),
                    ) {
                        Icon(
                            imageVector = Icons.Filled.Info,
                            contentDescription = null,
                            tint = colors.primary,
                            modifier = Modifier.size(18.dp),
                        )
                        Text(
                            text = DashboardStrings.supportTitle,
                            style = KitTheme.type.sectionTitle,
                            color = colors.textPrimary,
                            modifier = Modifier.semantics { heading() },
                        )
                    }
                    KitDivider()
                    KitKeyValueList(
                        rows = buildList {
                            agentCode?.let { add(KitKeyValueRow(DashboardStrings.agentCodeLabel, it)) }
                            add(KitKeyValueRow(DashboardStrings.supportHoursLabel, DashboardStrings.supportHoursValue))
                        },
                    )
                    Text(
                        text = DashboardStrings.supportTip,
                        style = KitTheme.type.caption,
                        color = colors.textSecondary,
                    )
                    Text(
                        text = DashboardStrings.supportClosureNote,
                        style = KitTheme.type.caption,
                        color = colors.textSecondary,
                        modifier = Modifier.testTag("support-closure-note"),
                    )
                    if (!agentCode.isNullOrBlank()) {
                        KitButton(
                            label = DashboardStrings.copyAgentCode,
                            onClick = { copySupportText(context, agentCode) },
                            variant = KitButtonVariant.Outline,
                            size = KitButtonSize.Sm,
                        )
                    }
                }
            }
        }
    }
}

@Composable
fun ProfileReferralsScreen(
    state: ProfileUiState,
    onBack: () -> Unit,
    onRefresh: () -> Unit,
) {
    val colors = KitTheme.colors
    val spacing = KitTheme.spacing

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.background)
            .testTag("profile-referrals-screen"),
    ) {
        KitTopAppBar(
            title = DashboardStrings.referralsTitle,
            onBack = onBack,
            backContentDescription = DashboardStrings.backLabel,
        )
        when {
            state.referralsLoading && state.referrals == null -> {
                Column(
                    modifier = Modifier.fillMaxWidth().padding(spacing.lg),
                    verticalArrangement = Arrangement.spacedBy(spacing.md),
                ) {
                    repeat(2) { KitSkeletonCard() }
                }
            }
            state.error != null && state.referrals == null -> {
                KitErrorState(
                    title = DashboardStrings.errorTitle,
                    message = state.error.message,
                    retryLabel = DashboardStrings.retryLabel,
                    onRetry = onRefresh,
                    modifier = Modifier.padding(spacing.lg),
                )
            }
            state.referrals != null -> {
                val ref = state.referrals
                LazyColumn(
                    modifier = Modifier.weight(1f).fillMaxWidth(),
                    contentPadding = PaddingValues(spacing.lg),
                    verticalArrangement = Arrangement.spacedBy(spacing.md),
                ) {
                    item(key = "referral-summary") {
                        KitCard(modifier = Modifier.fillMaxWidth()) {
                            KitKeyValueList(
                                rows = listOf(
                                    KitKeyValueRow(DashboardStrings.referralCodeLabel, ref.code),
                                    KitKeyValueRow(DashboardStrings.referralTotalLabel, ref.total.toString()),
                                ),
                            )
                        }
                    }
                    if (ref.items.isEmpty()) {
                        item(key = "referrals-empty") {
                            KitEmptyState(
                                title = DashboardStrings.referralsEmptyTitle,
                                description = DashboardStrings.referralsEmptyDescription,
                                icon = Icons.Filled.Person,
                            )
                        }
                    } else {
                        items(ref.items, key = { "${it.name}-${it.mobileLast4}-${it.joinedAt}" }) { item ->
                            KitCard(modifier = Modifier.fillMaxWidth()) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(
                                            text = item.name,
                                            style = KitTheme.type.bodyMedium,
                                            color = colors.textPrimary,
                                        )
                                        Text(
                                            text = "XXXXXX${item.mobileLast4} · ${formatIstDateTimeSafe(item.joinedAt)}",
                                            style = KitTheme.type.caption,
                                            color = colors.textSecondary,
                                        )
                                    }
                                    KitStatusPill(
                                        status = if (item.status.equals("active", ignoreCase = true)) KitStatus.Success else KitStatus.Neutral,
                                        label = item.status.replaceFirstChar { it.uppercaseChar() },
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}
