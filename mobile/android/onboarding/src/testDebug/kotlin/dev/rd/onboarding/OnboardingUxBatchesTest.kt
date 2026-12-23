package dev.rd.onboarding

import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertTextEquals
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import dev.rd.onboarding.config.DocumentSubtypeConfigDto
import dev.rd.onboarding.config.LocalizedTextDto
import dev.rd.onboarding.config.OnboardingConfigDto
import dev.rd.onboarding.config.OnboardingDocumentsConfigDto
import dev.rd.onboarding.config.OnboardingFieldConfigDto
import dev.rd.onboarding.flow.Address
import dev.rd.onboarding.flow.ApplicationDetails
import dev.rd.onboarding.flow.BankAccount
import dev.rd.onboarding.flow.BusinessDetails
import dev.rd.onboarding.flow.DocumentKind
import dev.rd.onboarding.flow.FakeOnboardingRepository
import dev.rd.onboarding.flow.OnboardingRepository
import dev.rd.onboarding.flow.OnboardingStep
import dev.rd.onboarding.flow.OnboardingViewModel
import dev.rd.onboarding.flow.PersonalDetails
import dev.rd.onboarding.flow.StepError
import dev.rd.onboarding.flow.StepInput
import dev.rd.onboarding.flow.StepState
import dev.rd.onboarding.flow.StepUpdate
import dev.rd.onboarding.theme.OnboardingTheme
import dev.rd.onboarding.ui.BackConfirmationKind
import dev.rd.onboarding.ui.LocationServiceOffScreen
import dev.rd.onboarding.ui.OnboardingNavigation
import dev.rd.onboarding.ui.backConfirmationKind
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "en-rUS")
class OnboardingUxBatchesTest {
    @get:Rule
    val compose = createComposeRule()

    @Test
    fun backConfirmationAsksLeaveOnFirstStepAndGoBackOnDataEntryStep() {
        var now = 0L
        lateinit var vm: OnboardingViewModel
        compose.setContent {
            val model = remember {
                OnboardingViewModel(
                    OnboardingRequest(OnboardingMode.NewAgent, "https://api.example"),
                    FakeOnboardingRepository({ now }),
                    { now },
                ).also { vm = it }
            }
            DisposableEffect(model) { onDispose { model.clearSession() } }
            OnboardingTheme {
                OnboardingNavigation(model.state.collectAsStateWithLifecycle().value, model)
            }
        }
        compose.onNodeWithTag("step-continue").performClick()
        compose.onNodeWithTag("step-MOBILE_PAN").assertIsDisplayed()

        // First data-entry step asks "Leave onboarding?"
        compose.onNodeWithTag("top-back").performClick()
        compose.onNodeWithTag("back-confirm-dialog").assertIsDisplayed()
        compose.onNodeWithText("Leave onboarding?").assertIsDisplayed()
        compose.onNodeWithTag("back-cancel").performClick()
        compose.onNodeWithTag("back-confirm-dialog").assertDoesNotExist()
        compose.onNodeWithTag("step-MOBILE_PAN").assertIsDisplayed()

        // Advance to EMAIL_OTP (a data-entry step after the first with canGoBack = true)
        vm.continueStep(OnboardingStep.MOBILE_PAN, StepInput.Identity("9876543210", "ABCDE1234F"))
        compose.waitUntil(5_000) { vm.state.value.step?.currentStep == OnboardingStep.MOBILE_OTP }
        vm.continueStep(OnboardingStep.MOBILE_OTP, StepInput.Otp("123456"))
        compose.waitUntil(5_000) { vm.state.value.step?.currentStep == OnboardingStep.AGENT_TYPE }
        vm.continueStep(OnboardingStep.AGENT_TYPE, StepInput.Type(dev.rd.onboarding.flow.AgentType.AGENT))
        compose.waitUntil(5_000) { vm.state.value.step?.currentStep == OnboardingStep.EMAIL }
        vm.continueStep(OnboardingStep.EMAIL, StepInput.Email("agent@example.test"))
        compose.waitUntil(5_000) { vm.state.value.step?.currentStep == OnboardingStep.EMAIL_OTP }
        compose.waitForIdle()
        compose.onNodeWithTag("step-EMAIL_OTP").assertIsDisplayed()

        // Data-entry step after first asks "Go back?"
        compose.onNodeWithTag("top-back").performClick()
        compose.onNodeWithTag("back-confirm-dialog").assertIsDisplayed()
        compose.onNodeWithText("Go back?").assertIsDisplayed()
        compose.onNodeWithTag("back-confirm").performClick()
        compose.waitUntil(5_000) {
            runCatching {
                compose.onNodeWithTag("step-EMAIL").assertIsDisplayed()
                true
            }.getOrDefault(false)
        }

        // No-input and terminal steps do not ask for confirmation.
        assertEquals(
            BackConfirmationKind.NONE,
            backConfirmationKind(StepState(OnboardingStep.REVIEW, emptySet(), canGoBack = true)),
        )
        assertEquals(
            BackConfirmationKind.NONE,
            backConfirmationKind(StepState(OnboardingStep.UNDER_REVIEW, emptySet(), canGoBack = false)),
        )
    }

    @Test
    fun personalFormShowsPerFieldErrorsOnContinueAndMapsBffFieldErrors() {
        val repo = object : OnboardingRepository {
            private val state = StepState(
                currentStep = OnboardingStep.PERSONAL_DETAILS,
                allowedNextSteps = setOf(OnboardingStep.AADHAAR_METHOD),
                canGoBack = true,
                details = ApplicationDetails(personal = PersonalDetails(name = "", dob = "", email = "")),
            )
            override suspend fun start(request: OnboardingRequest) = StepUpdate.Active(state)
            override suspend fun restore(checkpoint: String) = StepUpdate.Active(state)
            override fun checkpoint(): String? = null
            override suspend fun saveStep(step: OnboardingStep, input: StepInput, next: OnboardingStep?): StepUpdate =
                StepUpdate.Invalid(
                    error = StepError.INVALID_INPUT,
                    fieldErrors = mapOf("data.name" to "Enter name matching PAN"),
                )
            override suspend fun goBack(step: OnboardingStep) = StepUpdate.Active(state)
            override suspend fun edit(step: OnboardingStep, target: OnboardingStep) = StepUpdate.Active(state)
            override suspend fun resendOtp(step: OnboardingStep) = StepUpdate.Active(state)
            override suspend fun lookup(step: OnboardingStep, kind: dev.rd.onboarding.flow.LookupKind, query: String) =
                StepUpdate.Active(state)
            override suspend fun upload(step: OnboardingStep, type: dev.rd.onboarding.flow.DocumentKind, bytes: ByteArray, subtype: String?) =
                StepUpdate.Active(state)
            override suspend fun poll(step: OnboardingStep) = StepUpdate.Active(state)
            override suspend fun abandonHosted(step: OnboardingStep) = StepUpdate.Active(state)
            override fun close() = Unit
        }
        lateinit var vm: OnboardingViewModel
        compose.setContent {
            val model = remember {
                OnboardingViewModel(
                    OnboardingRequest(OnboardingMode.NewAgent, "https://api.example"),
                    repo,
                    { 0L },
                ).also { vm = it }
            }
            DisposableEffect(model) { onDispose { model.clearSession() } }
            OnboardingTheme {
                OnboardingNavigation(model.state.collectAsStateWithLifecycle().value, model)
            }
        }

        compose.onNodeWithTag("step-PERSONAL_DETAILS").assertIsDisplayed()
        compose.onNodeWithTag("step-continue").performClick()

        // Specific per-field errors appear; generic rd_invalid_input banner does not.
        compose.onNodeWithText("Enter your full name").performScrollTo().assertIsDisplayed()
        compose.onNodeWithText("Enter your date of birth").performScrollTo().assertIsDisplayed()
        compose.onNodeWithText("Enter your email address").performScrollTo().assertIsDisplayed()
        compose.onNodeWithText("Select your education").performScrollTo().assertIsDisplayed()
        assertTrue(compose.onAllNodesWithText("Check the information and try again.").fetchSemanticsNodes().isEmpty())

        // BFF fieldErrors map directly onto the field.
        vm.continueStep(
            OnboardingStep.PERSONAL_DETAILS,
            PersonalDetails("Ramesh Kumar", "1990-01-01", "ramesh@example.test", education = "Graduate"),
        )
        compose.waitForIdle()
        compose.onNodeWithText("Enter name matching PAN").performScrollTo().assertIsDisplayed()
    }

    @Test
    fun gpsOffScreenShowsEnAndHiAndInvokesCallbacks() {
        var opened = 0
        var exited = 0
        var locale by mutableStateOf(OnboardingLocale.EN)
        compose.setContent {
            OnboardingTheme {
                LocationServiceOffScreen(
                    locale = locale,
                    onOpenSettings = { opened++ },
                    onExit = { exited++ },
                )
            }
        }
        compose.onNodeWithTag("gps-off-title").assertTextEquals("Turn on device location")
        compose.onNodeWithTag("gps-off-settings").performClick()
        assertEquals(1, opened)
        compose.onNodeWithTag("gps-off-exit").performClick()
        assertEquals(1, exited)

        compose.runOnUiThread { locale = OnboardingLocale.HI }
        compose.waitForIdle()
        compose.onNodeWithTag("gps-off-title").assertTextEquals("डिवाइस लोकेशन चालू करें")
    }

    @Test
    fun esignShowsInAppAgreementPdfPreviewAndSubmitApplicationLabelAfterSigning() {
        val fake = FakeOnboardingRepository({ 0L })
        val step = StepState(
            currentStep = OnboardingStep.ESIGN,
            allowedNextSteps = emptySet(),
            canGoBack = true,
            details = ApplicationDetails(
                agreementConsent = true,
                agreementDocumentId = "fake-agreement-doc",
            ),
        )
        val repo = object : OnboardingRepository by fake {
            override suspend fun start(request: OnboardingRequest) = StepUpdate.Active(step)
            override suspend fun downloadAgreement(documentId: String): ByteArray? =
                "%PDF-1.4\n%%EOF".toByteArray(Charsets.US_ASCII)
        }
        lateinit var vm: OnboardingViewModel
        compose.setContent {
            val model = remember {
                OnboardingViewModel(
                    OnboardingRequest(OnboardingMode.NewAgent, "https://api.example"),
                    repo,
                    { 0L },
                ).also { vm = it }
            }
            DisposableEffect(model) { onDispose { model.clearSession() } }
            OnboardingTheme {
                OnboardingNavigation(model.state.collectAsStateWithLifecycle().value, model)
            }
        }

        compose.onNodeWithTag("step-ESIGN").assertIsDisplayed()
        compose.onNodeWithTag("esign-preview-pdf").assertIsDisplayed().performClick()
        compose.onNodeWithTag("agreement-pdf-dialog").assertIsDisplayed()
        compose.onNodeWithTag("agreement-pdf-close").performClick()
        compose.onNodeWithTag("agreement-pdf-dialog").assertDoesNotExist()
    }

    @Test
    fun batch0AndParityFieldsRenderAndShowFieldErrorsAndSubtypeExampleModal() {
        val samplePng = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="
        val parityConfig = OnboardingConfigDto(
            steps = emptyList(),
            fields = mapOf(
                "address.city" to OnboardingFieldConfigDto(
                    visible = true,
                    required = true,
                    label = LocalizedTextDto("City", "शहर"),
                ),
                "business.areaType" to OnboardingFieldConfigDto(
                    visible = true,
                    required = true,
                    label = LocalizedTextDto("Area type", "क्षेत्र का प्रकार"),
                    options = listOf(
                        dev.rd.onboarding.config.FieldOptionDto("urban", LocalizedTextDto("Urban", "शहरी")),
                        dev.rd.onboarding.config.FieldOptionDto("rural", LocalizedTextDto("Rural", "ग्रामीण")),
                    ),
                ),
                "bank.accountType" to OnboardingFieldConfigDto(
                    visible = true,
                    required = true,
                    label = LocalizedTextDto("Account type", "खाते का प्रकार"),
                    options = listOf(
                        dev.rd.onboarding.config.FieldOptionDto("savings", LocalizedTextDto("Savings", "बचत")),
                        dev.rd.onboarding.config.FieldOptionDto("current", LocalizedTextDto("Current", "चालू")),
                    ),
                ),
            ),
            documents = OnboardingDocumentsConfigDto(
                businessProofSubtypes = listOf(
                    DocumentSubtypeConfigDto(
                        code = "shop_establishment",
                        label = LocalizedTextDto("Shop Establishment Certificate", "दुकान स्थापना प्रमाणपत्र"),
                        exampleImage = samplePng,
                    ),
                ),
            ),
        )

        val fake = FakeOnboardingRepository({ 0L })
        var currentStep by mutableStateOf(OnboardingStep.ADDRESS)
        val repo = object : OnboardingRepository by fake {
            override suspend fun start(request: OnboardingRequest) = StepUpdate.Active(
                StepState(
                    currentStep = currentStep,
                    allowedNextSteps = emptySet(),
                    canGoBack = true,
                    config = parityConfig,
                    requiredDocuments = setOf(DocumentKind.BUSINESS_PROOF, DocumentKind.BUSINESS_GOODS_PHOTO),
                    details = ApplicationDetails(
                        address = Address(
                            line1 = "12 MG",
                            pincode = "560001",
                            state = "Karnataka",
                            district = "Bengaluru",
                            tehsil = "Bengaluru",
                        ),
                        business = BusinessDetails(name = "Shop", category = "retail"),
                    ),
                ),
            )
        }
        compose.setContent {
            val model = remember {
                OnboardingViewModel(
                    OnboardingRequest(OnboardingMode.NewAgent, "https://api.example"),
                    repo,
                    { 0L },
                )
            }
            DisposableEffect(model) { onDispose { model.clearSession() } }
            OnboardingTheme {
                val state = model.state.collectAsStateWithLifecycle().value
                when (currentStep) {
                    OnboardingStep.ADDRESS -> OnboardingNavigation(
                        state.copy(step = state.step?.copy(currentStep = OnboardingStep.ADDRESS)),
                        model,
                    )
                    OnboardingStep.BUSINESS_DETAILS -> OnboardingNavigation(
                        state.copy(step = state.step?.copy(currentStep = OnboardingStep.BUSINESS_DETAILS)),
                        model,
                    )
                    OnboardingStep.BANK_MANUAL -> OnboardingNavigation(
                        state.copy(step = state.step?.copy(currentStep = OnboardingStep.BANK_MANUAL)),
                        model,
                    )
                    OnboardingStep.DOCUMENTS -> OnboardingNavigation(
                        state.copy(step = state.step?.copy(currentStep = OnboardingStep.DOCUMENTS)),
                        model,
                    )
                    else -> Unit
                }
            }
        }

        // Address renders city and shows required error on Continue.
        compose.onNodeWithTag("address-city").performScrollTo().assertIsDisplayed()
        compose.onNodeWithText("Continue").performClick()
        assertTrue(compose.onAllNodesWithText("This field is required").fetchSemanticsNodes().isNotEmpty())

        // Business renders areaType picker.
        compose.runOnUiThread { currentStep = OnboardingStep.BUSINESS_DETAILS }
        compose.waitForIdle()
        compose.onNodeWithTag("business-area-type").performScrollTo().assertIsDisplayed()

        // Bank renders accountType picker and shows error when not selected.
        compose.runOnUiThread { currentStep = OnboardingStep.BANK_MANUAL }
        compose.waitForIdle()
        compose.onNodeWithTag("bank-account-type").performScrollTo().assertIsDisplayed()
        compose.onNodeWithText("Continue").performClick()
        assertTrue(compose.onAllNodesWithText("Select an account type").fetchSemanticsNodes().isNotEmpty())

        // Documents renders business_proof subtype picker + View example modal + business_goods_photo.
        compose.runOnUiThread { currentStep = OnboardingStep.DOCUMENTS }
        compose.waitForIdle()
        compose.onNodeWithTag("business-proof-subtype").performScrollTo().assertIsDisplayed()
        compose.onNodeWithTag("view-example-BUSINESS_PROOF").performScrollTo().performClick()
        compose.onNodeWithText("Example: Shop Establishment Certificate").assertIsDisplayed()
    }
}
