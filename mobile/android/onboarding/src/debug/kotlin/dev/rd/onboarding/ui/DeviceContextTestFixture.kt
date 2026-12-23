package dev.rd.onboarding.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import dev.rd.onboarding.OnboardingLocale
import dev.rd.onboarding.flow.FakeOnboardingRepository
import dev.rd.onboarding.flow.OnboardingStep
import dev.rd.onboarding.flow.OnboardingUiState
import dev.rd.onboarding.flow.OnboardingViewModel
import dev.rd.onboarding.flow.OtpChallenge
import dev.rd.onboarding.flow.SmsDelivery
import dev.rd.onboarding.flow.SmsDeliveryReason
import dev.rd.onboarding.flow.SmsDeliveryStatus
import dev.rd.onboarding.flow.StepState
import dev.rd.onboarding.theme.OnboardingTheme

/** Debug-only screenshot helpers; never compiled into release builds. */
object DeviceContextTestFixture {
    @Composable
    fun LocationDisclosurePreview(locale: OnboardingLocale) {
        OnboardingTheme {
            LocationDisclosureScreen(
                locale = locale,
                onContinue = {},
                onDeny = {},
            )
        }
    }

    @Composable
    fun MockLocationBlockedPreview(locale: OnboardingLocale) {
        OnboardingTheme {
            MockLocationBlockedScreen(
                locale = locale,
                busy = false,
                onRecheck = {},
                onExit = {},
            )
        }
    }

    @Composable
    fun OtpDeliveryFailurePreview(locale: OnboardingLocale) {
        val step = StepState(
            currentStep = OnboardingStep.MOBILE_OTP,
            allowedNextSteps = setOf(OnboardingStep.AGENT_TYPE),
            canGoBack = true,
            otp = OtpChallenge(
                resendAtMillis = 30_000L,
                expiresAtMillis = 300_000L,
                sendsLeft = 3,
                challengeId = "ch-preview",
            ),
        )
        val delivery = SmsDelivery(
            status = SmsDeliveryStatus.FAILED,
            reason = SmsDeliveryReason.PROVIDER_UNAVAILABLE,
            message = if (locale == OnboardingLocale.HI) {
                "अभी SMS नहीं भेज सके। कृपया बाद में फिर कोशिश करें।"
            } else {
                "We couldn't send the SMS right now. Please try again later."
            },
        )
        val model = remember(locale) {
            OnboardingViewModel(null, FakeOnboardingRepository({ 0L }), { 0L })
        }
        OnboardingTheme {
            OnboardingNavigation(
                OnboardingUiState(
                    step = step,
                    locale = locale,
                    smsDelivery = delivery,
                ),
                model,
            )
        }
    }
}
