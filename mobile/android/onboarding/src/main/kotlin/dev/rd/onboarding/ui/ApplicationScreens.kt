package dev.rd.onboarding.ui

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.graphics.Bitmap
import android.graphics.pdf.PdfRenderer
import android.os.ParcelFileDescriptor
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.LocalMinimumInteractiveComponentSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import java.io.File
import java.util.Locale
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import dev.rd.onboarding.R
import dev.rd.onboarding.flow.CheckStatus
import dev.rd.onboarding.flow.Correction
import dev.rd.onboarding.flow.DocumentAcceptanceStatus
import dev.rd.onboarding.flow.DocumentKind
import dev.rd.onboarding.flow.DraftField
import dev.rd.onboarding.flow.LookupKind
import dev.rd.onboarding.flow.NameMatch
import dev.rd.onboarding.flow.OnboardingStep
import dev.rd.onboarding.flow.OnboardingStep.*
import dev.rd.onboarding.flow.OnboardingViewModel
import dev.rd.onboarding.flow.OtpChallenge
import dev.rd.onboarding.flow.PanStatus
import dev.rd.onboarding.flow.SmsDelivery
import dev.rd.onboarding.flow.StepError
import dev.rd.onboarding.flow.StepInput
import dev.rd.onboarding.flow.StepState
import dev.rd.onboarding.flow.SupportContact
import dev.rd.onboarding.flow.Validators
import dev.rd.onboarding.flow.effectiveOriginPolicy
import dev.rd.onboarding.flow.isAllowedHostedUrl
import dev.rd.onboarding.flow.useExternalBrowser
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

@Composable
internal fun ApplicationStep(
    step: StepState,
    busy: Boolean,
    model: OnboardingViewModel,
    onOpenCamera: ((DocumentKind) -> Unit)? = null,
    isWebViewOpen: Boolean = false,
    onOpenWebView: () -> Unit = {},
) {
    val current = step.currentStep
    val back = model::back
    val form = FormDraft(step, model)
    fun submit(input: StepInput = StepInput.None, next: OnboardingStep? = null) =
        model.continueStep(current, input, next)

    when (current) {
        PAN_CHECK -> PanScreen(form, busy, model)
        NAME_DECLARATION -> NameDeclaration(step, busy, back) { submit(it) }
        PERSONAL_DETAILS -> PersonalForm(form, busy, back) { submit(it) }
        AADHAAR_METHOD, BANK_ACCOUNT, BANK_NAME_MISMATCH -> {
            if (current == BANK_NAME_MISMATCH) BankNames(step)
            TransitionChoice(step, busy, back) { submit(next = it) }
        }
        AADHAAR_OTP -> {
            val challenge = step.otp
            if (challenge == null) {
                AadhaarNumberForm(busy, back, form.bffFieldErrors()) { model.startCheck(current, it) }
            } else {
                ApplicationOtp(challenge, busy, current, model)
            }
        }
        AADHAAR_WALLET, ESIGN -> HostedScreen(step, busy, model, isWebViewOpen, onOpenWebView) { submit() }
        ADDRESS -> AddressForm(form, busy, model) { submit(it) }
        DECLARATIONS -> DeclarationsForm(form, busy, back) { submit(it) }
        BUSINESS_DETAILS -> BusinessForm(form, busy, back) { submit(it) }
        DOCUMENTS -> {
            val instructions = if (step.agentType == dev.rd.onboarding.flow.AgentType.DISTRIBUTOR) {
                R.string.rd_distributor_documents
            } else R.string.rd_agent_documents
            Text(
                stringResource(instructions),
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            DocumentCaptureList(step, busy, model, onOpenCamera)
            StepButtons(busy, ready = step.allowedNextSteps.isNotEmpty(), onBack = back, onContinue = { submit() })
        }
        BANK_MANUAL, BANK_PROOF -> {
            val ocr = step.details.bankOcr
            if (current == BANK_PROOF) {
                DocumentCaptureList(step, busy, model, onOpenCamera)
                when (ocr?.status) {
                    CheckStatus.SUCCESS -> StatusPill(stringResource(R.string.rd_confirm_bank_ocr), StatusPillKind.SUCCESS)
                    CheckStatus.FAILED -> StepErrorBanner(stringResource(R.string.rd_bank_ocr_failed))
                    else -> Unit
                }
            }
            if (current == BANK_MANUAL || DocumentKind.BANK_PROOF in step.details.documents) {
                val check = step.details.bankCheck
                BankForm(
                    initial = ocr?.fields.takeIf { current == BANK_PROOF }
                        ?: dev.rd.onboarding.flow.BankAccount(
                            ifsc = check?.ifsc.orEmpty(),
                            holderName = check?.holderName.orEmpty(),
                            accountType = check?.accountType,
                        ),
                    branch = step.branch, busy = busy,
                    onLookup = { model.lookup(current, LookupKind.IFSC, it) },
                    onBack = back, submit = { submit(it) }, draft = form,
                )
            } else if (LocalPrimaryBar.current == null) {
                TextButton(
                    onClick = back,
                    enabled = !busy,
                    modifier = Modifier.testTag("bank-back"),
                ) { Text(stringResource(R.string.rd_back)) }
            }
        }
        PENNY_DROP -> PennyDrop(step, busy, model) { submit() }
        BANK_MISMATCH_CONSENT -> {
            BankNames(step)
            ConsentScreen(R.string.rd_accept_mismatch, busy, back) { submit(StepInput.Consent(true)) }
        }
        REVIEW, REKYC_REVIEW -> {
            Review(step, busy, model) { model.edit(current, it) }
            StepButtons(busy, ready = step.allowedNextSteps.isNotEmpty(), onBack = back, onContinue = { submit() })
        }
        TERMS -> {
            RdSectionCard {
                Text(stringResource(R.string.rd_terms_version, step.termsVersion), style = MaterialTheme.typography.titleMedium)
                Text(
                    stringResource(R.string.rd_terms_description),
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            ConsentScreen(R.string.rd_accept_terms, busy, back) { submit(StepInput.Terms(step.termsVersion, true)) }
        }
        REKYC_REQUIREMENTS -> {
            Requirements(step, busy)
            StepButtons(busy, ready = step.allowedNextSteps.isNotEmpty(), onBack = back, onContinue = { submit() })
        }
        REKYC_CORRECTIONS -> {
            Requirements(step, busy, includeDocuments = false) { target, field -> model.edit(current, target, field) }
            DocumentCaptureList(step, busy, model, onOpenCamera)
            StepButtons(busy, ready = step.allowedNextSteps.isNotEmpty(), onBack = back, onContinue = { submit() })
        }
        REKYC_SUBMIT -> {
            RdSectionCard {
                Text(stringResource(R.string.rd_submit_changes), style = MaterialTheme.typography.bodyMedium)
            }
            StepButtons(
                busy, ready = step.allowedNextSteps.isNotEmpty(), onBack = back,
                continueLabel = R.string.rd_submit, onContinue = { submit() },
            )
        }
        APPLICATION_RECEIVED, REKYC_RECEIVED -> {
            PollWhileResumed(current, step.pollsStatus, model)
            RdSectionCard {
                StatusPill(stringResource(R.string.rd_status_pending), StatusPillKind.PENDING)
                StatusText(R.string.rd_received_description)
                step.reviewId?.takeIf { it.isNotBlank() }?.let { ref ->
                    SelectionContainer {
                        Text(
                            text = stringResource(R.string.rd_review_reference, ref),
                            style = MaterialTheme.typography.bodyMedium,
                            fontWeight = FontWeight.SemiBold,
                            modifier = Modifier.testTag("review-reference"),
                        )
                    }
                }
            }
            StepButtons(busy, onBack = null, continueLabel = R.string.rd_return_to_host, onContinue = { submit() })
        }
        GET_STARTED, MOBILE_PAN, MOBILE_OTP, EMAIL, EMAIL_OTP, AGENT_TYPE, UNDER_REVIEW, ALREADY_REGISTERED -> Unit
    }
}

internal fun formatMaskedMobile(mobileMasked: String?): String? {
    val digits = mobileMasked?.trim()?.takeLast(4)?.takeIf { it.length == 4 && it.all(Char::isDigit) }
        ?: return null
    return "••••••$digits"
}

internal fun formatShortSupportRef(reference: String): String =
    reference.trim().take(8).uppercase(Locale.ROOT)

@Composable
internal fun Reference(
    reference: String?,
    mobileMasked: String? = null,
    panMasked: String? = null,
    onSupportTextLayout: ((Boolean) -> Unit)? = null,
) {
    if (reference == null) return
    val context = LocalContext.current
    val showSnackbar = LocalShowSnackbar.current
    val copiedMsg = stringResource(R.string.rd_reference_copied)
    val formattedMobile = formatMaskedMobile(mobileMasked)
    val formattedPan = panMasked?.trim()?.takeIf { it.isNotEmpty() }
    val shortRef = formatShortSupportRef(reference)
    Surface(
        shape = CardShape,
        color = MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.4f),
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.primary.copy(alpha = 0.25f)),
        modifier = Modifier.fillMaxWidth().testTag("identity-card"),
    ) {
        Column(
            modifier = Modifier.padding(horizontal = 14.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(2.dp),
        ) {
            if (formattedMobile != null) {
                Text(
                    text = stringResource(R.string.rd_identity_mobile, formattedMobile),
                    style = MaterialTheme.typography.titleSmall,
                    color = MaterialTheme.colorScheme.onSurface,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.testTag("identity-mobile"),
                )
            }
            if (formattedPan != null) {
                Text(
                    text = stringResource(R.string.rd_identity_pan, formattedPan),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.testTag("identity-pan"),
                )
            }
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = stringResource(R.string.rd_support_reference, shortRef),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 1,
                    softWrap = false,
                    overflow = TextOverflow.Ellipsis,
                    onTextLayout = { result -> onSupportTextLayout?.invoke(result.lineCount == 1) },
                    modifier = Modifier.weight(1f).testTag("support-reference"),
                )
                CompositionLocalProvider(LocalMinimumInteractiveComponentSize provides 48.dp) {
                    TextButton(
                        onClick = {
                            val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                            clipboard.setPrimaryClip(ClipData.newPlainText(context.getString(R.string.rd_reference_label), reference))
                            showSnackbar?.invoke(copiedMsg)
                        },
                        contentPadding = PaddingValues(horizontal = 12.dp, vertical = 8.dp),
                        modifier = Modifier.defaultMinSize(minWidth = 48.dp, minHeight = 48.dp).testTag("copy-reference"),
                    ) {
                        Text(
                            text = stringResource(R.string.rd_copy_reference),
                            maxLines = 1,
                            softWrap = false,
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun PanScreen(form: FormDraft, busy: Boolean, model: OnboardingViewModel) {
    val step = form.state
    val check = step.details.panCheck
    val correction = step.corrections.isNotEmpty()
    val bffErrors = form.bffFieldErrors()
    var name by form.value(DraftField.NAME, step.details.personal.name)
    var pan by remember { mutableStateOf("") }
    var attempted by remember { mutableStateOf(false) }
    var attemptTrigger by remember { mutableStateOf(0) }
    val focusTrigger = attemptTrigger + rememberBffFocusTrigger(bffErrors)

    val nameBff = resolveServerFieldError(SdkFieldErrorMapper.firstMessage(bffErrors, "name", "data.name", "pan.name"))
    val panBff = resolveServerFieldError(SdkFieldErrorMapper.firstMessage(bffErrors, "pan", "data.pan"))
    val nameErr = nameBff ?: if (attempted && !Validators.text(name.trim(), 100)) {
        if (name.isBlank()) stringResource(R.string.rd_err_enter_name) else stringResource(R.string.rd_field_latin_only)
    } else null
    val panErr = panBff ?: if (correction && attempted && !Validators.isPan(pan)) {
        stringResource(R.string.rd_invalid_pan)
    } else null
    val firstError = when {
        nameErr != null -> "pan-name"
        panErr != null -> "pan"
        else -> null
    }

    RdSectionCard {
        Field(
            R.string.rd_pan_submitted_name, name, { name = it }, busy, 100,
            tag = "pan-name", placeholder = R.string.rd_sample_name,
            focused = firstError == "pan-name",
            focusTrigger = focusTrigger,
            isError = nameErr != null,
            errorText = nameErr,
        )
        if (correction) {
            Field(
                R.string.rd_pan, pan, { pan = Validators.panInput(it) }, busy, 10,
                tag = "pan",
                focused = firstError == "pan",
                focusTrigger = focusTrigger,
                isError = panErr != null,
                errorText = panErr,
            )
        }
        check?.let {
            HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
            Entry(R.string.rd_pan_registered_name, it.name)
            when {
                it.status == PanStatus.INACTIVE -> StepErrorBanner(stringResource(R.string.rd_pan_inactive))
                it.nameMatch == NameMatch.MISMATCH -> StatusPill(
                    stringResource(R.string.rd_pan_mismatch), StatusPillKind.PENDING,
                )
                else -> StatusPill(stringResource(R.string.rd_pan_verified), StatusPillKind.SUCCESS, tag = "pan-verified")
            }
        }
    }
    val unchangedName = name.trim() == check?.submittedName
    val canAdvance = step.allowedNextSteps.isNotEmpty() && unchangedName && !correction
    val checkedPan = remember { mutableStateOf<String?>(null) }
    val confirmedCorrection = correction && unchangedName && checkedPan.value == pan && step.allowedNextSteps.isNotEmpty()
    val advance = canAdvance || confirmedCorrection
    val valid = advance || (Validators.text(name.trim(), 100) && (!correction || Validators.isPan(pan)))
    StepButtons(
        busy,
        continueLabel = if (advance) R.string.rd_continue else R.string.rd_check_pan,
        onBack = model::back,
        onContinue = {
            if (advance) {
                model.continueStep(PAN_CHECK)
            } else {
                attempted = true
                if (valid) {
                    checkedPan.value = pan
                    model.startCheck(PAN_CHECK, StepInput.PanRequest(name.trim(), pan.takeIf { correction }))
                } else {
                    attemptTrigger++
                }
            }
        },
    )
}

@Composable
private fun NameDeclaration(step: StepState, busy: Boolean, back: () -> Unit, submit: (StepInput.DeclareName) -> Unit) {
    val check = step.details.panCheck ?: return
    var name by remember(check) { mutableStateOf(check.declaration?.name) }
    var consent by remember { mutableStateOf(false) }
    var attempted by remember { mutableStateOf(false) }
    var attemptTrigger by remember { mutableStateOf(0) }
    val formFocus = rememberSdkFormFocusState("name-declaration-choice", "name-declaration-consent")
    val nameErr = if (attempted && name == null) stringResource(R.string.rd_err_select_name) else null
    val consentErr = if (attempted && !consent) stringResource(R.string.rd_err_confirm_name) else null
    val errors = mapOf("name-declaration-choice" to nameErr, "name-declaration-consent" to consentErr)
    SdkScrollToFirstErrorEffect(errors, formFocus, attemptTrigger)

    RdSectionCard {
        Text(
            stringResource(R.string.rd_choose_name),
            style = MaterialTheme.typography.titleMedium,
            modifier = Modifier.sdkFormField(formFocus, "name-declaration-choice"),
        )
        Choices(listOf(check.name, check.submittedName).distinct().map { it to it }, name, busy) { name = it }
        if (nameErr != null) FieldErrorText(nameErr, tag = "name-declaration-choice", isInlineBlock = true)
        HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
        CheckRow(
            R.string.rd_confirm_name,
            consent,
            busy,
            tag = "name-declaration-consent",
            modifier = Modifier.sdkFormField(formFocus, "name-declaration-consent", focusable = false),
        ) { consent = it }
        if (consentErr != null) FieldErrorText(consentErr, tag = "name-declaration-consent", isInlineBlock = true)
    }
    val valid = consent && name != null && step.allowedNextSteps.isNotEmpty()
    StepButtons(
        busy, onBack = back,
        onContinue = {
            attempted = true
            if (valid) {
                name?.let { submit(StepInput.DeclareName(it, consent)) }
            } else {
                attemptTrigger++
            }
        },
    )
}

@Composable
internal fun AadhaarNumberForm(
    busy: Boolean,
    back: () -> Unit,
    bffErrors: Map<String, String> = emptyMap(),
    onSend: (StepInput.AadhaarStart) -> Unit,
) {
    var aadhaar by remember { mutableStateOf("") }
    var accepted by remember { mutableStateOf(false) }
    var attempted by remember { mutableStateOf(false) }
    var attemptTrigger by remember { mutableStateOf(0) }
    val bffTrigger = rememberBffFocusTrigger(bffErrors)
    val focusTrigger = attemptTrigger + bffTrigger
    val bffMsg = resolveServerFieldError(SdkFieldErrorMapper.firstMessage(bffErrors, "aadhaar", "data.aadhaar", "aadhaarNumber"))
    val aadhaarError = bffMsg ?: if (attempted && !Validators.isAadhaar(aadhaar)) stringResource(R.string.rd_invalid_aadhaar) else null

    RdSectionCard {
        Field(
            R.string.rd_aadhaar_number, aadhaar, { aadhaar = Validators.digits(it, 12) }, busy,
            12, KeyboardType.NumberPassword, "aadhaar",
            focused = aadhaarError != null,
            focusTrigger = focusTrigger,
            isError = aadhaarError != null,
            errorText = aadhaarError,
        )
        CheckRow(R.string.rd_aadhaar_consent, accepted, busy, tag = "aadhaar-consent") { accepted = it }
    }
    StepButtons(
        busy, ready = accepted, continueLabel = R.string.rd_send_code, onBack = back,
        onContinue = {
            attempted = true
            if (Validators.isAadhaar(aadhaar)) {
                onSend(StepInput.AadhaarStart(aadhaar, true))
            } else {
                attemptTrigger++
            }
        },
    )
}

@Composable
internal fun ApplicationOtp(
    challenge: OtpChallenge,
    busy: Boolean,
    step: OnboardingStep,
    model: OnboardingViewModel,
    delivery: SmsDelivery? = null,
    isAssisted: Boolean = false,
) {
    val lifecycle = LocalLifecycleOwner.current
    LaunchedEffect(challenge, busy, step, lifecycle, model) {
        if (step == OnboardingStep.MOBILE_OTP && !busy) {
            lifecycle.lifecycle.repeatOnLifecycle(Lifecycle.State.RESUMED) {
                model.pollOtpDelivery(challenge)
            }
        }
    }
    val remaining by produceState(model.remainingSeconds(challenge), challenge) {
        while (value > 0) {
            delay(250)
            value = model.remainingSeconds(challenge)
        }
    }
    key(challenge) {
        val assistedMobileOtp = isAssisted && step == OnboardingStep.MOBILE_OTP
        OtpScreen(
            remaining, busy, { model.continueStep(step, StepInput.Otp(it)) }, { model.resend(step) }, model::back,
            canResend = challenge.sendsLeft > 0,
            assistedNotice = assistedMobileOtp,
            deliveryError = otpDeliveryError(delivery),
            onChangeNumber = if (assistedMobileOtp) null else model::changeOtpMobile,
        )
    }
}

@Composable
private fun TransitionChoice(step: StepState, busy: Boolean, back: () -> Unit, submit: (OnboardingStep) -> Unit) {
    val allowed = step.allowedNextSteps
    var selected by remember(allowed) { mutableStateOf(allowed.singleOrNull()) }
    if (allowed.size > 1) {
        Choices(
            allowed.map {
                it to stringResource(if (step.currentStep == BANK_NAME_MISMATCH && it == BANK_ACCOUNT) {
                    R.string.rd_change_bank
                } else it.title)
            },
            selected, busy,
        ) { selected = it }
    }
    StepButtons(busy, ready = selected != null, onBack = back, onContinue = { selected?.let(submit) })
}

@Composable
private fun ConsentScreen(label: Int, busy: Boolean, back: () -> Unit, submit: () -> Unit) {
    var accepted by remember { mutableStateOf(false) }
    RdSectionCard {
        CheckRow(label, accepted, busy, tag = "consent") { accepted = it }
    }
    StepButtons(busy, ready = accepted, onBack = back, onContinue = submit)
}

@Composable
private fun HostedScreen(
    step: StepState,
    busy: Boolean,
    model: OnboardingViewModel,
    isWebViewOpen: Boolean,
    onOpenWebView: () -> Unit,
    onContinue: () -> Unit,
) {
    val current = step.currentStep
    val rawAttempt = step.hosted
    val attempt = rawAttempt?.let { resolveHostedAttemptForUi(it, current) }
    val pending = attempt?.status == CheckStatus.PENDING
    val signing = current == ESIGN
    val browserLauncher = LocalHostedBrowserLauncher.current
    val redirectUrl = attempt?.redirectUrl
    val policy = effectiveOriginPolicy(attempt?.allowedOrigins.orEmpty(), step.hostedOrigins)
    val allowed = redirectUrl == null || isAllowedHostedUrl(redirectUrl, policy)
    val externalBrowser = useExternalBrowser(attempt)

    LaunchedEffect(pending, allowed, externalBrowser, attempt?.attemptId, redirectUrl) {
        if (pending && redirectUrl != null && allowed) {
            val launchKey = "${attempt?.attemptId}|$externalBrowser|$redirectUrl"
            if (model.consumeHostedAutoLaunch(launchKey)) {
                if (externalBrowser) {
                    if (!browserLauncher(current, redirectUrl, attempt?.returnUrl)) {
                        model.reportError(StepError.REQUEST_FAILED)
                    }
                } else {
                    onOpenWebView()
                }
            }
        }
    }

    PollWhileResumed(current, pending && allowed && !isWebViewOpen, model)
    when {
        pending -> {
            RdSectionCard {
                if (!allowed) {
                    StepErrorText(stringResource(R.string.rd_unsafe_url))
                } else {
                    StatusPill(stringResource(R.string.rd_status_pending), StatusPillKind.PENDING)
                    val waitRes = when {
                        redirectUrl == null -> R.string.rd_demo_hosted
                        externalBrowser -> R.string.rd_wait_hosted_browser
                        else -> R.string.rd_wait_hosted
                    }
                    StatusText(waitRes)
                    OutlinedButton(
                        onClick = { model.poll(current) },
                        enabled = !busy,
                        shape = FieldShape,
                        modifier = Modifier.fillMaxWidth().height(44.dp).testTag("hosted-check-status"),
                    ) {
                        Text(stringResource(R.string.rd_check_status))
                    }
                }
                TextButton(
                    onClick = { model.abandonHosted(current) },
                    enabled = !busy,
                    modifier = Modifier.fillMaxWidth().testTag("hosted-cancel"),
                ) {
                    Text(stringResource(R.string.rd_cancel))
                }
            }
        }
        attempt?.status == CheckStatus.SUCCESS -> {
            RdSectionCard {
                StatusPill(stringResource(R.string.rd_status_verified), StatusPillKind.SUCCESS)
                if (signing) StatusText(R.string.rd_signed, tag = "esign-signed")
                else StatusText(R.string.rd_aadhaar_verified)
            }
            StepButtons(
                busy,
                ready = step.allowedNextSteps.isNotEmpty(),
                onBack = null,
                continueLabel = if (signing) R.string.rd_submit_application else R.string.rd_continue,
                onContinue = onContinue,
            )
        }
        signing -> {
            var showPdfPreview by remember { mutableStateOf(false) }
            val agreementDocId = step.details.agreementDocumentId
            val introRes = if (externalBrowser) R.string.rd_esign_intro_browser else R.string.rd_esign_intro
            RdSectionCard {
                Text(
                    stringResource(introRes),
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.testTag("esign-intro"),
                )
                if (agreementDocId != null) {
                    OutlinedButton(
                        onClick = { showPdfPreview = true },
                        enabled = !busy,
                        shape = FieldShape,
                        modifier = Modifier.fillMaxWidth().height(48.dp).testTag("esign-preview-pdf"),
                    ) {
                        Text(stringResource(R.string.rd_agreement_preview_button))
                    }
                }
            }
            if (showPdfPreview && agreementDocId != null) {
                AgreementPdfDialog(
                    documentId = agreementDocId,
                    model = model,
                    onDismiss = { showPdfPreview = false },
                )
            }
            StepButtons(
                busy, ready = step.details.agreementConsent, onBack = model::back,
                continueLabel = R.string.rd_start_signing,
                onContinue = { model.startCheck(current, StepInput.Consent(true)) },
            )
        }
        else -> {
            var accepted by remember(current) { mutableStateOf(false) }
            val introRes = if (externalBrowser) R.string.rd_wallet_intro_browser else R.string.rd_wallet_intro
            RdSectionCard {
                Text(
                    stringResource(introRes),
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.testTag("wallet-intro"),
                )
                CheckRow(R.string.rd_wallet_consent, accepted, busy, tag = "consent") { accepted = it }
            }
            StepButtons(
                busy, ready = accepted, onBack = model::back,
                onContinue = { model.startCheck(current, StepInput.Consent(true)) },
            )
        }
    }
}

@Composable
private fun PennyDrop(step: StepState, busy: Boolean, model: OnboardingViewModel, onContinue: () -> Unit) {
    val status = step.details.bankCheck?.status
    PollWhileResumed(PENNY_DROP, status == CheckStatus.PENDING, model)
    RdSectionCard {
        when (status) {
            CheckStatus.PENDING -> {
                Row(
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    CircularProgressIndicator(modifier = Modifier.size(24.dp), strokeWidth = 2.5.dp)
                    StatusText(R.string.rd_bank_pending)
                }
                OutlinedButton(
                    enabled = !busy,
                    onClick = { model.poll(PENNY_DROP) },
                    shape = FieldShape,
                    modifier = Modifier.fillMaxWidth().height(44.dp).testTag("penny-drop-check-status"),
                ) {
                    Text(stringResource(R.string.rd_check_status))
                }
            }
            CheckStatus.SUCCESS -> {
                StatusPill(stringResource(R.string.rd_status_verified), StatusPillKind.SUCCESS)
                StatusText(R.string.rd_bank_verified, tag = "bank-verified")
            }
            else -> StepErrorBanner(stringResource(R.string.rd_bank_failed))
        }
    }
    if (status == CheckStatus.PENDING) return
    StepButtons(
        busy, ready = step.allowedNextSteps.isNotEmpty(), onBack = model::back, onContinue = onContinue,
        continueLabel = if (step.allowedNextSteps.singleOrNull() == BANK_ACCOUNT) {
            R.string.rd_change_bank
        } else R.string.rd_continue,
    )
}

// Polls only while the screen is resumed and still shown. Delays grow from 2 s to 20 s and restart when the step changes.
@Composable
private fun PollWhileResumed(step: OnboardingStep, pending: Boolean, model: OnboardingViewModel) {
    val lifecycle = LocalLifecycleOwner.current
    LaunchedEffect(step, pending, lifecycle, model) {
        if (pending) lifecycle.lifecycle.repeatOnLifecycle(Lifecycle.State.RESUMED) {
            var attempt = 0
            while (true) {
                delay(pollDelayMillis(attempt++))
                model.poll(step)
            }
        }
    }
}

internal fun pollDelayMillis(attempt: Int): Long = when {
    attempt < 3 -> 2_000L
    attempt < 6 -> 5_000L
    attempt < 10 -> 10_000L
    else -> 20_000L
}

@Composable
private fun StatusText(label: Int, tag: String? = null) {
    Text(
        stringResource(label),
        style = MaterialTheme.typography.bodyMedium,
        modifier = Modifier.then(if (tag != null) Modifier.testTag(tag) else Modifier)
            .semantics { liveRegion = LiveRegionMode.Polite },
    )
}

@Composable
private fun BankNames(step: StepState) {
    step.details.bankCheck?.let {
        RdSectionCard {
            Entry(R.string.rd_account_holder, it.holderName)
            HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
            Entry(R.string.rd_bank_returned_name, it.returnedName.orEmpty())
        }
    }
}

@Composable
private fun Requirements(
    step: StepState,
    busy: Boolean,
    includeDocuments: Boolean = true,
    edit: ((OnboardingStep, String?) -> Unit)? = null,
) {
    val reference = step.reviewId ?: step.applicationRef
    step.corrections.forEach { correction ->
        when (correction) {
            is Correction.Section -> {
                val isSaved = correction.key in step.correctedSections
                RdSectionCard(
                    title = correction.key.step.title,
                    headerTrailing = {
                        when {
                            isSaved ->
                                StatusPill(stringResource(R.string.rd_saved), StatusPillKind.SUCCESS)
                            edit != null && correction.key.step in step.editableSteps ->
                                EditLink(correction.key.step, busy) { edit(it, correction.field) }
                        }
                    },
                ) {
                    if (isSaved) {
                        Text(
                            text = stringResource(R.string.rd_rekyc_section_saved),
                            style = MaterialTheme.typography.bodyMedium,
                            fontWeight = FontWeight.SemiBold,
                        )
                        val resolution = ReasonCatalogue.resolve(correction.reasonCode, correction.remark, correction.reasonLabel)
                        val originalReason = resolution.customMessage ?: resolution.messageRes?.let { stringResource(it) }.orEmpty()
                        if (originalReason.isNotBlank()) {
                            Text(
                                text = stringResource(R.string.rd_rekyc_requested_reason, originalReason),
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                        ReviewerRemark(resolution.note, "correction-remark-${correction.key.name.lowercase()}")
                    } else {
                        CorrectionFieldLabel(correction.field)
                        Reason(
                            correction.reasonCode, correction.remark, step.support, reference,
                            correction.reasonLabel, "correction-remark-${correction.key.name.lowercase()}",
                        )
                    }
                }
            }
            is Correction.Document -> if (includeDocuments) {
                val uploaded = correction.key in step.details.documents
                val (statusTextRes, statusKind) = documentStatusPill(
                    uploaded,
                    step.details.documentStatuses[correction.key],
                )
                RdSectionCard(
                    title = correction.key.label,
                    headerTrailing = {
                        StatusPill(stringResource(statusTextRes), statusKind)
                    },
                ) {
                    CorrectionFieldLabel(correction.field)
                    Reason(
                        correction.reasonCode, correction.remark, step.support, reference,
                        correction.reasonLabel, "correction-remark-${correction.key.name.lowercase()}",
                    )
                }
            }
        }
    }
}

@Composable
internal fun CorrectionFieldLabel(field: String?) {
    if (field.isNullOrBlank()) return
    val label = stringResource(ReasonCatalogue.fieldLabelRes(field) ?: R.string.rd_field_other)
    Text(
        text = stringResource(R.string.rd_correction_field, label),
        style = MaterialTheme.typography.bodySmall,
        fontWeight = FontWeight.SemiBold,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
    )
}

@Composable
internal fun Reason(
    reasonCode: String,
    remark: String? = null,
    support: SupportContact? = null,
    reference: String? = null,
    reasonLabel: String? = null,
    remarkTag: String = "correction-remark",
) {
    val resolution = ReasonCatalogue.resolve(reasonCode, remark, reasonLabel)
    val message = resolution.customMessage ?: resolution.messageRes?.let { stringResource(it) }.orEmpty()
    Text(
        text = message,
        style = MaterialTheme.typography.bodyMedium,
    )
    ReviewerRemark(resolution.note, remarkTag)
    if (resolution.isUnknown) {
        ReasonCatalogue.formatSupport(support)?.let { supportText ->
            Text(
                text = stringResource(R.string.rd_support_contact, supportText),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        reference?.takeIf { it.isNotBlank() }?.let { ref ->
            Text(
                text = stringResource(R.string.rd_review_reference, ref),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}

@Composable
internal fun ReviewerRemark(remark: String?, testTag: String) {
    if (remark == null) return
    Text(
        text = stringResource(R.string.rd_reviewer_remark, remark),
        style = MaterialTheme.typography.bodyMedium,
        modifier = Modifier.testTag(testTag),
    )
}

@Composable
private fun Review(
    step: StepState,
    busy: Boolean,
    model: OnboardingViewModel,
    edit: (OnboardingStep) -> Unit,
) {
    val data = step.details
    val rekyc = step.currentStep == REKYC_REVIEW
    val sections = if (rekyc) step.correctedSections.toList() else CorrectionSectionForReview
    var viewingKind by remember { mutableStateOf<DocumentKind?>(null) }
    var viewingBitmap by remember { mutableStateOf<Bitmap?>(null) }
    val scope = rememberCoroutineScope()

    sections.forEach { section ->
        val route = section.step
        RdSectionCard(
            title = route.title,
            headerTrailing = if (route in step.editableSteps) {
                { EditLink(route, busy, edit) }
            } else null,
        ) {
            when (route) {
                PAN_CHECK -> data.panCheck?.let {
                    ReviewEntries(
                        R.string.rd_pan_registered_name to it.name,
                        R.string.rd_pan_submitted_name to it.submittedName,
                        R.string.rd_name_declaration to it.declaration?.name.orEmpty(),
                    )
                }
                PERSONAL_DETAILS -> with(data.personal) {
                    ReviewEntries(
                        R.string.rd_name to name,
                        R.string.rd_dob to dob,
                        R.string.rd_email to email,
                        R.string.rd_gender to gender?.let {
                            stringResource(when (it) {
                                dev.rd.onboarding.flow.Gender.MALE -> R.string.rd_male
                                dev.rd.onboarding.flow.Gender.FEMALE -> R.string.rd_female
                                dev.rd.onboarding.flow.Gender.OTHER -> R.string.rd_other
                            })
                        }.orEmpty(),
                        R.string.rd_education to education.orEmpty(),
                        R.string.rd_marital to maritalStatus.orEmpty(),
                        R.string.rd_religion to religion.orEmpty(),
                        R.string.rd_referral to referralCode.orEmpty(),
                        R.string.rd_employee to employeeCode.orEmpty(),
                    )
                }
                AADHAAR_METHOD -> if (data.aadhaarVerified) {
                    StatusPill(stringResource(R.string.rd_aadhaar_verified), StatusPillKind.SUCCESS)
                }
                ADDRESS -> with(data.address) {
                    ReviewEntries(
                        R.string.rd_line1 to line1,
                        R.string.rd_line2 to line2.orEmpty(),
                        R.string.rd_pincode to pincode,
                        R.string.rd_state to state,
                        R.string.rd_district to district,
                        R.string.rd_tehsil to tehsil,
                    )
                }
                DECLARATIONS -> data.declarations?.let {
                    ReviewEntries(
                        R.string.rd_pep to stringResource(if (it.politicallyExposed) R.string.rd_yes else R.string.rd_no),
                    )
                    if (it.selfDeclared) StatusPill(stringResource(R.string.rd_declared), StatusPillKind.SUCCESS)
                }
                BUSINESS_DETAILS -> with(data.business) {
                    ReviewEntries(
                        R.string.rd_business_name to name,
                        R.string.rd_category to categoryName(category),
                        R.string.rd_gstin to gstin.orEmpty(),
                    )
                }
                BANK_ACCOUNT -> data.bankCheck?.let {
                    ReviewEntries(
                        R.string.rd_account_number to it.accountMasked,
                        R.string.rd_ifsc to it.ifsc,
                        R.string.rd_account_holder to it.holderName,
                        R.string.rd_bank_returned_name to it.returnedName.orEmpty(),
                    )
                    if (it.mismatchAcceptedAt != null) {
                        StatusPill(stringResource(R.string.rd_mismatch_accepted), StatusPillKind.PENDING)
                    }
                }
                else -> Unit
            }
        }
    }

    val documents = if (rekyc) step.corrections.filterIsInstance<Correction.Document>().map { it.key }
    else data.documents.keys
    if (!rekyc || documents.isNotEmpty()) {
        RdSectionCard(
            title = R.string.rd_documents,
            headerTrailing = if (DOCUMENTS in step.editableSteps) {
                { EditLink(DOCUMENTS, busy, edit) }
            } else null,
        ) {
            documents.forEach { kind ->
                val docId = data.documents[kind] ?: return@forEach
                val docInfo = data.documentStatuses[kind]
                val (statusTextRes, statusKind) = documentStatusPill(true, docInfo)
                val thumbnail by produceState<Bitmap?>(null, docId) {
                    val bytes = model.documentBytes(docId)
                    value = bytes?.let { withContext(Dispatchers.IO) { decodeSampledBitmap(it, 256) } }
                }
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(stringResource(kind.label), style = MaterialTheme.typography.titleSmall, modifier = Modifier.weight(1f))
                    StatusPill(stringResource(statusTextRes), statusKind)
                }
                if (docInfo?.reviewStatus == DocumentAcceptanceStatus.REJECTED && docInfo.reasonCode != null) {
                    Reason(
                        reasonCode = docInfo.reasonCode,
                        remark = docInfo.remark,
                        support = step.support,
                        reference = step.reviewId ?: step.applicationRef,
                        reasonLabel = docInfo.reasonLabel,
                        remarkTag = "correction-remark-${kind.name.lowercase()}",
                    )
                }
                DocumentThumbnailRow(
                    kind = kind,
                    thumbnail = thumbnail,
                    enabled = !busy,
                    onView = {
                        scope.launch {
                            val bytes = model.documentBytes(docId)
                            viewingBitmap = bytes?.let { withContext(Dispatchers.IO) { decodeSampledBitmap(it, 2048) } }
                                ?: thumbnail
                            viewingKind = kind
                        }
                    },
                )
            }
        }
    }

    val openKind = viewingKind
    if (openKind != null) {
        FullSizeDocumentDialog(
            title = stringResource(openKind.label),
            bitmap = viewingBitmap,
            onDismiss = {
                viewingKind = null
                viewingBitmap = null
            },
        )
    }
}

@Composable
private fun ReviewEntries(vararg rows: Pair<Int, String>) {
    val nonBlank = rows.filter { it.second.isNotBlank() }
    nonBlank.forEachIndexed { index, (label, value) ->
        if (index > 0) HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.6f))
        Entry(label, value)
    }
}

private val CorrectionSectionForReview = dev.rd.onboarding.flow.CorrectionSection.entries

@Composable
private fun EditLink(route: OnboardingStep, busy: Boolean, edit: (OnboardingStep) -> Unit) {
    TextButton(
        onClick = { edit(route) },
        enabled = !busy,
        modifier = Modifier.testTag("edit-${route.name}"),
    ) {
        Icon(
            painter = painterResource(R.drawable.rd_ic_edit),
            contentDescription = null,
            modifier = Modifier.size(16.dp),
        )
        Spacer(Modifier.width(4.dp))
        Text(stringResource(R.string.rd_edit_section, stringResource(route.title)))
    }
}

@Composable
private fun Entry(label: Int, value: String) {
    if (value.isNotBlank()) {
        Column(modifier = Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(
                stringResource(label),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Text(
                value,
                style = MaterialTheme.typography.bodyMedium,
                fontWeight = FontWeight.SemiBold,
            )
        }
    }
}

internal val DocumentKind.label: Int
    get() = when (this) {
        DocumentKind.PAN_CARD -> R.string.rd_doc_pan
        DocumentKind.AADHAAR_FRONT -> R.string.rd_doc_aadhaar_front
        DocumentKind.AADHAAR_BACK -> R.string.rd_doc_aadhaar_back
        DocumentKind.AADHAAR_PHOTO -> R.string.rd_doc_aadhaar_photo
        DocumentKind.BUSINESS_PROOF -> R.string.rd_doc_business
        DocumentKind.BUSINESS_GOODS_PHOTO -> R.string.rd_doc_business_goods
        DocumentKind.SHOP_PHOTO -> R.string.rd_doc_shop
        DocumentKind.SELFIE_WITH_STORE -> R.string.rd_doc_selfie
        DocumentKind.EMPLOYEE_PHOTO_WITH_OWNER -> R.string.rd_doc_employee_owner
        DocumentKind.BANK_PROOF -> R.string.rd_bank_proof
        DocumentKind.SIGNED_AGREEMENT -> R.string.rd_doc_signed
    }

@Composable
private fun AgreementPdfDialog(
    documentId: String,
    model: OnboardingViewModel,
    onDismiss: () -> Unit,
) {
    val context = LocalContext.current
    var loading by remember(documentId) { mutableStateOf(true) }
    var pages by remember(documentId) { mutableStateOf<List<Bitmap>>(emptyList()) }

    LaunchedEffect(documentId) {
        loading = true
        pages = withContext(Dispatchers.IO) {
            val bytes = model.agreementBytes(documentId) ?: return@withContext emptyList()
            renderPdfPages(context.cacheDir, bytes)
        }
        loading = false
    }

    Dialog(
        onDismissRequest = onDismiss,
        properties = DialogProperties(usePlatformDefaultWidth = false),
    ) {
        Surface(
            modifier = Modifier
                .fillMaxWidth()
                .padding(16.dp)
                .heightIn(min = 240.dp, max = 580.dp)
                .testTag("agreement-pdf-dialog"),
            shape = CardShape,
            color = MaterialTheme.colorScheme.surface,
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
        ) {
            Column(modifier = Modifier.fillMaxWidth()) {
                Row(
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = stringResource(R.string.rd_agreement_preview_title),
                        style = MaterialTheme.typography.titleMedium,
                        modifier = Modifier.weight(1f),
                    )
                    TextButton(
                        onClick = onDismiss,
                        modifier = Modifier.defaultMinSize(minWidth = 48.dp, minHeight = 48.dp).testTag("agreement-pdf-close"),
                    ) {
                        Text(stringResource(R.string.rd_close))
                    }
                }
                HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .weight(1f, fill = false)
                        .padding(16.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    when {
                        loading -> Column(
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            CircularProgressIndicator(modifier = Modifier.size(28.dp))
                            Text(stringResource(R.string.rd_agreement_loading), style = MaterialTheme.typography.bodyMedium)
                        }
                        pages.isEmpty() -> Text(
                            text = stringResource(R.string.rd_agreement_unavailable),
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.testTag("agreement-pdf-unavailable"),
                        )
                        else -> Column(
                            modifier = Modifier.fillMaxWidth().verticalScroll(rememberScrollState()),
                            verticalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            pages.forEachIndexed { index, bitmap ->
                                Text(
                                    text = stringResource(R.string.rd_agreement_page_count, index + 1, pages.size),
                                    style = MaterialTheme.typography.labelMedium,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                                Image(
                                    bitmap = bitmap.asImageBitmap(),
                                    contentDescription = stringResource(R.string.rd_agreement_page_count, index + 1, pages.size),
                                    contentScale = ContentScale.FillWidth,
                                    modifier = Modifier.fillMaxWidth().testTag("agreement-pdf-page-$index"),
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

private fun renderPdfPages(cacheDir: File, bytes: ByteArray): List<Bitmap> = runCatching {
    val tempFile = File.createTempFile("rd-agreement-", ".pdf", cacheDir)
    try {
        tempFile.writeBytes(bytes)
        ParcelFileDescriptor.open(tempFile, ParcelFileDescriptor.MODE_READ_ONLY).use { pfd ->
            PdfRenderer(pfd).use { renderer ->
                val count = renderer.pageCount.coerceAtMost(10)
                buildList(count) {
                    for (i in 0 until count) {
                        renderer.openPage(i).use { page ->
                            val width = (page.width * 2).coerceIn(360, 1440)
                            val height = ((page.height.toFloat() / page.width.coerceAtLeast(1)) * width).toInt().coerceAtLeast(1)
                            val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
                            bitmap.eraseColor(android.graphics.Color.WHITE)
                            page.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
                            add(bitmap)
                        }
                    }
                }
            }
        }
    } finally {
        tempFile.delete()
    }
}.getOrDefault(emptyList())
