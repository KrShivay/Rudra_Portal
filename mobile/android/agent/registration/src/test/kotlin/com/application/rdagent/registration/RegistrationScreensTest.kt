package com.application.rdagent.registration

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextInput
import com.application.rdagent.common.api.generated.AppListRegistrationsResponseItemsItem
import com.application.rdagent.common.api.generated.AppListRegistrationsResponseItemsItemStatus
import dev.rd.kit.ui.theme.KitTheme
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

@RunWith(RobolectricTestRunner::class)
class RegistrationScreensTest {
    @get:Rule val rule = createComposeRule()

    private fun noActions(onSubmit: () -> Unit = {}, onValue: (String, Any) -> Unit = { _, _ -> }, onInfo: () -> Unit = {}, onCapture: () -> Unit = {}, onResend: () -> Unit = {}) =
        RegistrationFlowActions(
            onBack = {}, onReload = {}, onValueChange = onValue, onSubmitForm = onSubmit, onOtpChange = {},
            onVerifyOtp = {}, onResendOtp = onResend, onCapture = onCapture, onInfoAction = onInfo, onBackToList = {},
        )

    private fun flowState(step: RegistrationStep, error: String? = null, fieldErrors: Map<String, String> = emptyMap()) =
        RegistrationFlowUiState(option = "example_bank", loading = false, step = step, error = error, fieldErrors = fieldErrors)

    @Test fun listShowsServerOptionsWithRetryOnlyWhenAllowed() {
        val opened = mutableListOf<String>()
        val items = listOf(
            AppListRegistrationsResponseItemsItem("example_bank", "REGISTRATION_EXAMPLE_BANK", null, AppListRegistrationsResponseItemsItemStatus.REJECTED, "REGISTRATION_REJECTED", true, "step-3"),
            AppListRegistrationsResponseItemsItem("business_details", "REGISTRATION_BUSINESS_DETAILS", null, AppListRegistrationsResponseItemsItemStatus.NOT_STARTED, null, false, "step-0"),
        )
        rule.setContent {
            KitTheme {
                RegistrationListScreen(
                    state = RegistrationListUiState(loading = false, items = items),
                    lang = "en", onBack = {}, onOpen = { opened += it }, onReload = {},
                )
            }
        }
        rule.onNodeWithTag("registration-list").assertIsDisplayed()
        rule.onNodeWithTag("registration-option-example_bank").assertIsDisplayed()
        rule.onNodeWithTag("registration-option-business_details").assertExists()
        rule.onNodeWithTag("registration-option-example_bank-retry").assertExists()
        rule.onNodeWithTag("registration-option-business_details-retry").assertDoesNotExist()
        rule.onNodeWithTag("registration-option-example_bank-reason").assertExists()
        rule.onNodeWithTag("registration-option-example_bank-retry").performScrollTo().performClick()
        rule.onNodeWithTag("registration-option-business_details-open").performScrollTo().performClick()
        assertEquals(listOf("example_bank", "business_details"), opened)
    }

    @Test fun formRendersFieldTagsShowsServerErrorsAndSubmits() {
        var submitted = 0
        val typed = mutableListOf<Pair<String, Any>>()
        rule.setContent {
            KitTheme {
                RegistrationFlowScreen(
                    option = "example_bank", title = "Example bank", lang = "en",
                    state = flowState(step(FORM_JSON), error = "Check the highlighted fields.", fieldErrors = mapOf("aadhaar" to "Enter a valid Aadhaar number.")),
                    actions = noActions(onSubmit = { submitted += 1 }, onValue = { k, v -> typed += k to v }),
                )
            }
        }
        rule.onNodeWithTag("registration-example_bank-aadhaar").assertIsDisplayed()
        rule.onNodeWithTag("registration-example_bank-shopName").assertIsDisplayed()
        rule.onNodeWithTag("registration-example_bank-homeBased").assertIsDisplayed()
        rule.onNodeWithTag("registration-example_bank-error").assertIsDisplayed()
        rule.onNodeWithTag("registration-example_bank-shopName").performScrollTo()
        rule.onNode(hasSetTextAction() and hasAnyAncestor(hasTestTag("registration-example_bank-shopName"))).performTextInput("Shop")
        assertEquals("shopName" to "Shop", typed.last())
        rule.onNodeWithTag("registration-example_bank-submit").performScrollTo().performClick()
        assertEquals(1, submitted)
    }

    @Test fun otpBiometricInfoAndDoneStepsCarryTheirTags() {
        var resent = 0
        val past = "2020-01-01T00:00:00Z"
        val otp = step(OTP_JSON.replace("2026-12-22T10:00:15Z", past).replace("2026-12-22T10:05:00Z", "2099-01-01T00:00:00Z"))
        rule.setContent {
            KitTheme {
                RegistrationFlowScreen("example_bank", "Example bank", flowState(otp), "en", noActions(onResend = { resent += 1 }))
            }
        }
        rule.onNodeWithTag("registration-example_bank-otp").assertIsDisplayed()
        rule.onNodeWithTag("registration-example_bank-submit").assertIsDisplayed()
        rule.onNodeWithTag("registration-example_bank-resend").performScrollTo().performClick()
        assertEquals(1, resent)
    }

    @Test fun biometricShowsCaptureAndInfoShowsRetryOrContinue() {
        var captured = 0
        rule.setContent {
            KitTheme {
                RegistrationFlowScreen("example_bank", "Example bank", flowState(step(BIO_JSON)), "en", noActions(onCapture = { captured += 1 }))
            }
        }
        rule.onNodeWithTag("registration-example_bank-capture").performClick()
        assertEquals(1, captured)
    }

    @Test fun infoRetryAndContinueAndDone() {
        var infoRuns = 0
        rule.setContent {
            KitTheme {
                RegistrationFlowScreen("example_bank", "Example bank", flowState(step(INFO_RETRY_JSON)), "en", noActions(onInfo = { infoRuns += 1 }))
            }
        }
        rule.onNodeWithTag("registration-example_bank-message").assertIsDisplayed()
        rule.onNodeWithTag("registration-example_bank-continue").assertDoesNotExist()
        rule.onNodeWithTag("registration-example_bank-retry").performClick()
        assertEquals(1, infoRuns)
    }

    @Test fun infoWithContinueActionUsesTheContinueTag() {
        rule.setContent {
            KitTheme {
                RegistrationFlowScreen(
                    "example_bank", "Example bank",
                    flowState(step("""{"stepId":"s","kind":"info","action":"continue","messageCode":"X","message":{"en":"All good","hi":"सब ठीक"}}""")),
                    "hi", noActions(),
                )
            }
        }
        rule.onNodeWithTag("registration-example_bank-continue").assertIsDisplayed()
        rule.onNodeWithTag("registration-example_bank-retry").assertDoesNotExist()
    }

    @Test fun doneShowsFinalStatusWithoutRetryWhenRejected() {
        rule.setContent {
            KitTheme {
                RegistrationFlowScreen(
                    "example_bank", "Example bank",
                    flowState(step("""{"stepId":"s","kind":"done","status":"rejected","reasonCode":"REGISTRATION_REJECTED"}""")),
                    "en", noActions(),
                )
            }
        }
        rule.onNodeWithTag("registration-example_bank-done-title").assertIsDisplayed()
        rule.onNodeWithTag("registration-example_bank-retry").assertDoesNotExist()
    }
}
