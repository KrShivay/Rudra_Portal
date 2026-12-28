package com.application.rdagent.signin

import android.content.Context
import androidx.lifecycle.SavedStateHandle
import com.application.rdagent.AppAgentBiometric
import com.application.rdagent.AppStrings
import com.application.rdagent.common.BiometricResult
import com.application.rdagent.common.SessionState
import com.application.rdagent.common.api.generated.AppBindDeviceResponse
import com.application.rdagent.common.api.generated.AppBindDeviceResponsePin
import com.application.rdagent.common.api.generated.AppCaptchaResponse
import com.application.rdagent.common.api.generated.AppChallengeResponse
import com.application.rdagent.common.api.generated.AppChallengeResponseStatus
import com.application.rdagent.common.api.generated.AppLoginResponse
import com.application.rdagent.common.api.generated.AppLoginResponseMethod
import com.application.rdagent.common.api.generated.AppLoginResponseSimBinding
import com.application.rdagent.common.api.generated.AppNonceResponse
import com.application.rdagent.common.api.generated.AppOtpFallbackResponse
import com.application.rdagent.common.api.generated.AppOtpResendResponse
import com.application.rdagent.common.api.generated.AppOtpVerifyResponse
import com.application.rdagent.common.api.generated.AppProblem
import com.application.rdagent.common.api.generated.AppRecoverPasswordResponse
import com.application.rdagent.common.api.generated.AppRegisterBiometricResponse
import com.application.rdagent.common.api.generated.AppResetPasswordRequest
import com.application.rdagent.common.api.generated.AppResetPasswordRequestSecretType
import com.application.rdagent.common.api.generated.AppResetPasswordResponse
import com.application.rdagent.common.api.generated.AppSetupPinResponse
import com.application.rdagent.common.api.generated.AppUnlockResponse
import com.application.rdagent.common.api.generated.AppVerifyRecoveryPasswordResponse
import com.application.rdagent.common.money.PendingMoneyRecord
import com.application.rdagent.common.money.PendingMoneyStore
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import com.application.rdagent.common.net.AppJson
import com.application.rdagent.common.net.AppTransport
import com.application.rdagent.common.session.AgentSessionManager
import com.application.rdagent.common.session.AppAuthApi
import com.application.rdagent.common.session.DeviceKeys
import com.application.rdagent.common.session.TokenStore
import dev.rd.kit.core.http.RawHttpResponse
import dev.rd.kit.core.store.SecureStore
import dev.rd.kit.core.store.StoreCipherEngine
import java.io.File
import java.security.KeyPairGenerator
import java.security.Signature
import java.security.spec.ECGenParameterSpec
import java.util.Base64
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import kotlinx.serialization.encodeToString
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

private const val TEST_CAPTCHA_IMAGE =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="

@OptIn(ExperimentalCoroutinesApi::class)
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class SignInViewModelTest {
    private val dispatcher = StandardTestDispatcher()
    private lateinit var tempDir: File
    private lateinit var tokenStore: TokenStore
    private lateinit var transport: ScriptedAuthTransport
    private lateinit var deviceKeys: FakeDeviceKeys
    private lateinit var session: AgentSessionManager

    @Before
    fun setUp() {
        Dispatchers.setMain(dispatcher)
        tempDir = File(System.getProperty("java.io.tmpdir"), "rdagent-test-${System.nanoTime()}")
        tokenStore = TokenStore(SecureStore(tempDir, NoOpCipherEngine))
        transport = ScriptedAuthTransport()
        deviceKeys = FakeDeviceKeys()
        session = AgentSessionManager(AppAuthApi(transport), tokenStore, deviceKeys)
    }

    @After
    fun tearDown() {
        Dispatchers.resetMain()
        tempDir.deleteRecursively()
    }

    private fun createVm(
        savedStateHandle: SavedStateHandle = SavedStateHandle(),
        biometricAvailable: Boolean = true,
        simBindingProvider: SimBindingProvider = FakeSimBindingProvider(),
    ): SignInViewModel = SignInViewModel(
        savedStateHandle = savedStateHandle,
        authApi = AppAuthApi(transport),
        session = session,
        tokenStore = tokenStore,
        deviceKeys = deviceKeys,
        deviceModel = "TestPhone",
        appVersion = "0.1.0",
        biometricHardwareAvailable = { biometricAvailable },
        simBindingProvider = simBindingProvider,
        pollDelayMs = 1L,
        maxPollAttempts = 3,
    )

    @Test
    fun splashGoesToSignInWhenSignedOut() = runTest {
        val vm = createVm()
        vm.bootstrap()
        advanceUntilIdle()
        assertEquals(SignInStep.SIGN_IN, vm.state.value.step)
        assertEquals(TEST_CAPTCHA_IMAGE, vm.state.value.captchaImage)
        assertEquals(5, vm.state.value.captchaLength)
    }

    @Test
    fun splashGoesToUnlockWhenLocked() = runTest {
        tokenStore.deviceId = "dev-1"
        session = AgentSessionManager(AppAuthApi(transport), tokenStore, deviceKeys)
        val vm = createVm()
        vm.bootstrap()
        advanceUntilIdle()
        assertEquals(SignInStep.UNLOCK, vm.state.value.step)
    }

    @Test
    fun loginValidationBlocksInvalidInputs() = runTest {
        val vm = createVm()
        vm.bootstrap()
        advanceUntilIdle()

        vm.submitLogin("12345", "", "")
        assertEquals(AppStrings.mobileErrorInvalid, vm.state.value.mobileError)
        assertEquals(AppStrings.passwordErrorEmpty, vm.state.value.passwordError)
        assertEquals(AppStrings.captchaErrorEmpty, vm.state.value.captchaError)
    }

    @Test
    fun loginErrorCodesHandledProperly() = runTest {
        val vm = createVm()
        vm.bootstrap()
        advanceUntilIdle()

        transport.nextLoginError = problem(401, "INVALID_CREDENTIALS", "Raw backend text")
        vm.submitLogin("9876543210", "bad", "5")
        advanceUntilIdle()
        assertEquals(AppStrings.invalidCredentials, vm.state.value.passwordError)
        assertEquals(2, transport.captchaCalls)

        transport.nextLoginError = problem(422, "CAPTCHA_INVALID", "Captcha wrong")
        vm.submitLogin("9876543210", "secret", "0")
        advanceUntilIdle()
        assertEquals("Captcha wrong", vm.state.value.captchaError)
        assertEquals(3, transport.captchaCalls)

        transport.nextLoginError = problem(401, "TEMPORARY_PASSWORD_EXPIRED", "Temp password expired")
        vm.submitLogin("9876543210", "secret", "5")
        advanceUntilIdle()
        assertEquals("Temp password expired", vm.state.value.outcomeError?.message)
        vm.dismissOutcome()

        transport.nextLoginError = problem(429, "RATE_LIMITED", "Too many attempts. Try later.")
        vm.submitLogin("9876543210", "secret", "5")
        advanceUntilIdle()
        assertEquals("Too many attempts. Try later.", vm.state.value.outcomeError?.message)
    }

    @Test
    fun simBindingFullFlowWithFakeProviderAndPolling() = runTest {
        transport.loginMethod = AppLoginResponseMethod.SIM_BINDING
        transport.challengeStatuses.addAll(
            listOf(AppChallengeResponseStatus.PENDING, AppChallengeResponseStatus.VERIFIED),
        )
        val fakeSim = FakeSimBindingProvider()
        val vm = createVm(simBindingProvider = fakeSim)
        vm.bootstrap()
        advanceUntilIdle()

        vm.submitLogin("9876543210", "secret", "5")
        advanceUntilIdle()
        assertEquals(SignInStep.SIM_BINDING_DISCLOSURE, vm.state.value.step)
        assertEquals("+919999999999", vm.state.value.simBindingDestination)
        assertEquals("RDA 123456", vm.state.value.simBindingPayload)

        val ctx = org.robolectric.RuntimeEnvironment.getApplication()
        vm.onSimBindingPermissionsResult(ctx, granted = false)
        assertTrue(vm.state.value.simBindingPermissionDenied)
        assertNotNull(vm.state.value.simBindingError)

        fakeSim.granted = true
        vm.onSimBindingPermissionsResult(ctx, granted = true)
        assertEquals(SignInStep.SIM_BINDING_SIM_SELECT, vm.state.value.step)
        assertEquals(2, vm.state.value.simSlots.size)

        vm.onSelectSim(2)
        vm.sendSimBindingSms(ctx)
        advanceUntilIdle()

        assertEquals(1, fakeSim.sentCalls.size)
        assertEquals(2, fakeSim.sentCalls.first().first)
        assertEquals(SignInStep.PIN_SETUP, vm.state.value.step)
    }

    @Test
    fun simBindingHandlesMismatchTimeoutAndFallbackToOtp() = runTest {
        transport.loginMethod = AppLoginResponseMethod.SIM_BINDING
        transport.challengeStatuses.addAll(
            listOf(
                AppChallengeResponseStatus.PENDING,
                AppChallengeResponseStatus.PENDING,
                AppChallengeResponseStatus.PENDING,
            ),
        )
        val fakeSim = FakeSimBindingProvider().apply { granted = true }
        val vm = createVm(simBindingProvider = fakeSim)
        vm.bootstrap()
        advanceUntilIdle()

        vm.submitLogin("9876543210", "secret", "5")
        advanceUntilIdle()

        val ctx = org.robolectric.RuntimeEnvironment.getApplication()
        vm.onSimBindingPermissionsResult(ctx, granted = true)
        vm.sendSimBindingSms(ctx)
        advanceUntilIdle()

        assertEquals(SignInStep.SIM_BINDING_POLLING, vm.state.value.step)
        assertFalse(vm.state.value.loading)
        assertNotNull(vm.state.value.simBindingError)

        transport.challengeStatuses.add(AppChallengeResponseStatus.MISMATCH)
        vm.retrySimBindingPolling()
        advanceUntilIdle()
        assertEquals("The SIM used does not match your registered mobile number.", vm.state.value.simBindingError)

        vm.fallbackToSmsOtp()
        advanceUntilIdle()
        assertEquals(SignInStep.OTP, vm.state.value.step)
    }

    @Test
    fun fallbackWithInvalidChallengeReturnsToSignInWithFriendlyMessage() = runTest {
        transport.loginMethod = AppLoginResponseMethod.SIM_BINDING
        val vm = createVm(simBindingProvider = FakeSimBindingProvider().apply { granted = true })
        vm.bootstrap()
        advanceUntilIdle()
        vm.submitLogin("9876543210", "secret", "5")
        advanceUntilIdle()

        transport.nextFallbackError = problem(422, "APP_CHALLENGE_INVALID", "APP_CHALLENGE_INVALID")
        vm.fallbackToSmsOtp()
        advanceUntilIdle()

        assertEquals(SignInStep.SIGN_IN, vm.state.value.step)
        assertNull(vm.state.value.challengeId)
        assertEquals(AppStrings.sessionExpiredDefault, vm.state.value.outcomeError?.message)
        assertEquals("APP_CHALLENGE_INVALID", vm.state.value.outcomeError?.code)
    }

    @Test
    fun pinSetupValidatesAllFieldsAtOnce() = runTest {
        val vm = createVm()
        vm.submitPinSetup("12", "34")
        assertNotNull(vm.state.value.pinError)
        assertNotNull(vm.state.value.confirmPinError)
    }

    @Test
    fun fullFirstLoginFlowWithBiometricOffer() = runTest {
        val vm = createVm(biometricAvailable = true)
        vm.bootstrap()
        advanceUntilIdle()

        vm.submitLogin("9876543210", "secret", "5")
        advanceUntilIdle()
        assertEquals(SignInStep.OTP, vm.state.value.step)

        // Wrong OTP shows attempts left
        transport.nextOtpError = problem(422, "OTP_INVALID", "Wrong OTP", attemptsLeft = 2)
        vm.submitOtp("000000")
        advanceUntilIdle()
        assertEquals("Wrong OTP", vm.state.value.otpError)
        assertEquals(2L, vm.state.value.attemptsLeft)

        // Resend updates timer and sendsLeft
        vm.resendOtp()
        advanceUntilIdle()
        assertEquals(25, vm.state.value.resendInSeconds)
        assertEquals(1, vm.state.value.sendsLeft)

        // Correct OTP triggers device bind -> PIN setup
        vm.submitOtp("123456")
        advanceUntilIdle()
        assertEquals(1, deviceKeys.resetCount)
        assertEquals("device-uuid-1", tokenStore.deviceId)
        assertEquals(SignInStep.PIN_SETUP, vm.state.value.step)

        // PIN mismatch
        vm.submitPinSetup("246810", "246811")
        assertEquals(AppStrings.pinErrorMismatch, vm.state.value.confirmPinError)

        // Weak PIN error
        transport.nextSetupPinError = problem(422, "APP_PIN_SAME_AS_TPIN", "App PIN must differ from TPIN")
        vm.submitPinSetup("246810", "246810")
        advanceUntilIdle()
        assertEquals("App PIN must differ from TPIN", vm.state.value.pinError)

        // Success -> biometric offer
        vm.submitPinSetup("246810", "246810")
        advanceUntilIdle()
        assertEquals(SignInStep.BIOMETRIC_OFFER, vm.state.value.step)

        vm.registerBiometricAfterPrompt()
        advanceUntilIdle()
        assertTrue(vm.state.value.authenticated)
        assertTrue(tokenStore.biometricEnabled)
    }

    @Test
    fun profileDisableKeepsLocalBiometricsUntilServerSucceeds() = runTest {
        tokenStore.deviceId = "dev-1"
        session.completePinSetup(AppSetupPinResponse("active-token", "refresh-token", 600, "10000001", false))
        tokenStore.biometricEnabled = true
        val biometric = AppAgentBiometric({ session }, deviceKeys, tokenStore)
        var serverCalls = 0
        transport.onDisableBiometric = {
            serverCalls += 1
            assertTrue(tokenStore.biometricEnabled)
            assertEquals(0, deviceKeys.biometricDeleteCount)
            if (serverCalls == 1) problem(503, "UNAVAILABLE", "Try again in one minute.")
            else RawHttpResponse(200, """{"status":"ok"}""".toByteArray(), null, "req-ok", 0)
        }

        assertEquals(
            BiometricResult.Failed("Try again in one minute.", "req-1"),
            biometric.disable(),
        )
        assertTrue(tokenStore.biometricEnabled)
        assertEquals(0, deviceKeys.biometricDeleteCount)

        assertEquals(BiometricResult.Success, biometric.disable())
        assertEquals(2, serverCalls)
        assertEquals(1, deviceKeys.biometricDeleteCount)
        assertFalse(tokenStore.biometricEnabled)
    }

    @Test
    fun biometricOfferSkippedWhenHardwareUnavailable() = runTest {
        val vm = createVm(biometricAvailable = false)
        vm.bootstrap()
        advanceUntilIdle()
        vm.submitLogin("9876543210", "secret", "5")
        advanceUntilIdle()
        vm.submitOtp("123456")
        advanceUntilIdle()
        vm.submitPinSetup("246810", "246810")
        advanceUntilIdle()

        assertTrue(vm.state.value.authenticated)
        assertFalse(tokenStore.biometricEnabled)
    }

    @Test
    fun skipBiometricOfferKeepsSessionActiveAndAuthenticated() = runTest {
        val vm = createVm(biometricAvailable = true)
        vm.bootstrap()
        advanceUntilIdle()
        vm.submitLogin("9876543210", "secret", "5")
        advanceUntilIdle()
        vm.submitOtp("123456")
        advanceUntilIdle()
        vm.submitPinSetup("246810", "246810")
        advanceUntilIdle()
        assertEquals(SignInStep.BIOMETRIC_OFFER, vm.state.value.step)

        vm.skipBiometricOffer()
        advanceUntilIdle()

        assertTrue(vm.state.value.authenticated)
        assertNull(vm.state.value.sessionNotice)
        assertFalse(tokenStore.biometricEnabled)
        assertTrue(session.state.value is SessionState.Active)
        assertNotNull(session.authHeaders())
    }

    @Test
    fun bindDeviceWithVerifyRoutesToUnlock() = runTest {
        transport.bindPinMode = AppBindDeviceResponsePin.VERIFY
        val vm = createVm()
        vm.bootstrap()
        advanceUntilIdle()
        vm.submitLogin("9876543210", "secret", "5")
        advanceUntilIdle()
        vm.submitOtp("123456")
        advanceUntilIdle()
        assertEquals(SignInStep.UNLOCK, vm.state.value.step)
    }

    @Test
    fun otpExpiredReturnsToSignIn() = runTest {
        val vm = createVm()
        vm.bootstrap()
        advanceUntilIdle()
        vm.submitLogin("9876543210", "secret", "5")
        advanceUntilIdle()

        transport.nextOtpError = problem(422, "OTP_EXPIRED", "OTP expired")
        vm.submitOtp("123456")
        advanceUntilIdle()
        assertEquals(SignInStep.SIGN_IN, vm.state.value.step)
        assertEquals("OTP expired", vm.state.value.outcomeError?.message)
    }

    @Test
    fun unlockErrorsAndForgotPinAndSessionRevocation() = runTest {
        tokenStore.deviceId = "dev-1"
        session = AgentSessionManager(AppAuthApi(transport), tokenStore, deviceKeys)
        val vm = createVm()
        vm.bootstrap()
        advanceUntilIdle()

        transport.nextUnlockError = problem(422, "APP_PIN_INVALID", "Incorrect PIN", attemptsLeft = 2)
        vm.submitUnlockPin("999999")
        advanceUntilIdle()
        assertEquals("Incorrect PIN", vm.state.value.unlockError)
        assertEquals(2L, vm.state.value.attemptsLeft)

        vm.startForgotPin()
        advanceUntilIdle()
        assertEquals(SignInStep.SIGN_IN, vm.state.value.step)
        assertTrue(vm.state.value.forgotPinMode)

        // Simulate unlock then remote revocation
        vm.onSessionStateChanged(SessionState.SignedOut, "Device revoked")
        advanceUntilIdle()
        assertEquals(SignInStep.SIGN_IN, vm.state.value.step)
    }

    @Test
    fun processDeathRestoresStepWithoutSecretsInSavedStateHandle() = runTest {
        val handle = SavedStateHandle()
        val vm = createVm(savedStateHandle = handle)
        vm.bootstrap()
        advanceUntilIdle()
        vm.submitLogin("9876543210", "super-secret-password", "5")
        advanceUntilIdle()
        assertEquals(SignInStep.OTP, vm.state.value.step)

        val keys = handle.keys().toSet()
        assertTrue(keys.none { it.contains("password", ignoreCase = true) })
        assertTrue(keys.none { it.contains("otp", ignoreCase = true) })
        assertTrue(keys.none { it.contains("pin", ignoreCase = true) && !it.contains("tpin") && !it.contains("forgot_pin") })
        assertTrue(handle.keys().all { k ->
            val v = handle.get<Any?>(k)?.toString().orEmpty()
            !v.contains("super-secret-password")
        })

        val restored = createVm(savedStateHandle = handle)
        assertEquals(SignInStep.OTP, restored.state.value.step)
        assertNotNull(restored.state.value.challengeId)
    }

    @Test
    fun forgotPasswordHappyPathClearsSessionAndBinding() = runTest {
        tokenStore.deviceId = "dev-1"
        tokenStore.refreshToken = "apr_existing"
        tokenStore.biometricEnabled = true
        session = AgentSessionManager(AppAuthApi(transport), tokenStore, deviceKeys)

        val vm = createVm()
        vm.startForgotPassword()
        advanceUntilIdle()
        assertEquals(SignInStep.FORGOT_PASSWORD_MOBILE, vm.state.value.step)

        vm.submitRecoveryMobile("9876543210", "5")
        advanceUntilIdle()
        assertEquals(SignInStep.FORGOT_PASSWORD_OTP, vm.state.value.step)
        assertEquals(30, vm.state.value.resendInSeconds)
        assertEquals(2, vm.state.value.sendsLeft)

        vm.submitRecoveryOtp("123456")
        advanceUntilIdle()
        assertEquals(SignInStep.FORGOT_PASSWORD_RESET, vm.state.value.step)

        vm.submitRecoveryReset(
            secretType = RecoverySecretType.TPIN,
            secret = "112233",
            proofType = RecoveryProofType.PAN,
            proofValue = "abcde1234f",
            newPassword = "Str0ng!Pass#2026",
        )
        advanceUntilIdle()

        assertEquals(SignInStep.FORGOT_PASSWORD_SUCCESS, vm.state.value.step)
        val req = transport.lastResetRequest
        assertNotNull(req)
        assertEquals(AppResetPasswordRequestSecretType.TPIN, req!!.secret.type)
        assertEquals("pan", req.proof.jsonObject["type"]?.jsonPrimitive?.content)
        assertEquals("ABCDE1234F", req.proof.jsonObject["value"]?.jsonPrimitive?.content)

        assertEquals(SessionState.SignedOut, session.state.value)
        assertNull(tokenStore.deviceId)
        assertNull(tokenStore.refreshToken)
        assertFalse(tokenStore.biometricEnabled)
        assertTrue(deviceKeys.biometricDeleteCount > 0)

        vm.backToSignIn()
        advanceUntilIdle()
        assertEquals(SignInStep.SIGN_IN, vm.state.value.step)
    }

    @Test
    fun recoveryNewPasswordNeedsEightToTwentyWithALetterAndADigit() = runTest {
        val vm = createVm()
        fun errorFor(password: String): String? {
            // The 1-digit secret fails too, so nothing is sent.
            vm.submitRecoveryReset(RecoverySecretType.TPIN, "1", RecoveryProofType.PAN, "ABCDE1234F", password)
            return vm.state.value.recoveryPasswordError
        }
        listOf("abcde12", "a".repeat(20) + "1", "abcdefgh", "12345678").forEach {
            assertEquals(it, AppStrings.recoveryPasswordErrorLength, errorFor(it))
        }
        listOf("abcdefg1", "a".repeat(19) + "1", "Ab#1 !@-", "  abc123  ").forEach {
            assertNull(it, errorFor(it))
        }
    }

    @Test
    fun forgotPasswordResendViaCaptchaUpdatesResendTimer() = runTest {
        val vm = createVm()
        vm.startForgotPassword()
        advanceUntilIdle()
        vm.submitRecoveryMobile("9876543210", "5")
        advanceUntilIdle()

        vm.startRecoveryResend()
        advanceUntilIdle()
        assertEquals(SignInStep.FORGOT_PASSWORD_RESEND, vm.state.value.step)

        vm.submitRecoveryResend("5")
        advanceUntilIdle()
        assertEquals(SignInStep.FORGOT_PASSWORD_OTP, vm.state.value.step)
        assertEquals(1, vm.state.value.sendsLeft)
    }

    @Test
    fun forgotPasswordProofInvalidShowsAttemptsLeft() = runTest {
        val vm = createVm()
        vm.startForgotPassword()
        advanceUntilIdle()
        vm.submitRecoveryMobile("9876543210", "5")
        advanceUntilIdle()
        vm.submitRecoveryOtp("123456")
        advanceUntilIdle()

        transport.nextRecoverResetError = problem(422, "PROOF_INVALID", "Verification details did not match.", attemptsLeft = 2L)
        vm.submitRecoveryReset(
            secretType = RecoverySecretType.TPIN,
            secret = "112233",
            proofType = RecoveryProofType.DOB,
            proofValue = "1995-04-12",
            newPassword = "Str0ng!Pass#2026",
        )
        advanceUntilIdle()

        assertEquals(SignInStep.FORGOT_PASSWORD_RESET, vm.state.value.step)
        assertEquals("Verification details did not match.", vm.state.value.recoveryProofError)
        assertEquals(2L, vm.state.value.attemptsLeft)
    }

    @Test
    fun forgotPasswordTpinLockedSurfacesOutcomeError() = runTest {
        val vm = createVm()
        vm.startForgotPassword()
        advanceUntilIdle()
        vm.submitRecoveryMobile("9876543210", "5")
        advanceUntilIdle()
        vm.submitRecoveryOtp("123456")
        advanceUntilIdle()

        transport.nextRecoverResetError = problem(403, "TPIN_LOCKED", "TPIN is locked. Contact support.")
        vm.submitRecoveryReset(
            secretType = RecoverySecretType.TPIN,
            secret = "112233",
            proofType = RecoveryProofType.PAN,
            proofValue = "ABCDE1234F",
            newPassword = "Str0ng!Pass#2026",
        )
        advanceUntilIdle()

        assertEquals("TPIN_LOCKED", vm.state.value.outcomeError?.code)
        assertEquals("TPIN is locked. Contact support.", vm.state.value.outcomeError?.message)
    }

    @Test
    fun forgotPasswordOtpExpiredRestartsFlow() = runTest {
        val vm = createVm()
        vm.startForgotPassword()
        advanceUntilIdle()
        vm.submitRecoveryMobile("9876543210", "5")
        advanceUntilIdle()

        transport.nextRecoverVerifyError = problem(400, "OTP_EXPIRED", "OTP expired. Please request a new one.")
        vm.submitRecoveryOtp("123456")
        advanceUntilIdle()

        assertEquals(SignInStep.FORGOT_PASSWORD_MOBILE, vm.state.value.step)
        assertEquals("OTP_EXPIRED", vm.state.value.outcomeError?.code)
        assertTrue(transport.captchaCalls >= 2)
    }

    @Test
    fun updateRequiredOnLoginIsNotAWrongPassword() = runTest {
        val vm = createVm()
        vm.bootstrap()
        advanceUntilIdle()

        transport.nextLoginError = updateRequired()
        vm.submitLogin("9876543210", "secret", "5")
        advanceUntilIdle()

        assertTrue(vm.state.value.updateRequired)
        assertFalse(vm.state.value.loading)
        assertNull(vm.state.value.passwordError)
        assertNull(vm.state.value.outcomeError)
        assertEquals(1, transport.captchaCalls)
    }

    @Test
    fun updateRequiredOnUnlockKeepsSessionAndPendingPayment() = runTest {
        val pending = pendingPayment()
        val vm = lockedVm()

        transport.nextUnlockError = updateRequired()
        vm.submitUnlockPin("739154")
        advanceUntilIdle()

        assertUpdateRequiredAndNothingLost(vm, pending)
    }

    @Test
    fun updateRequiredOnBiometricUnlockKeepsSessionAndPendingPayment() = runTest {
        val pending = pendingPayment()
        val vm = lockedVm()

        transport.nextBiometricUnlockError = updateRequired()
        vm.unlockWithBiometric(deviceKeys.biometricSignature())
        advanceUntilIdle()

        assertUpdateRequiredAndNothingLost(vm, pending)
        assertEquals(0, deviceKeys.biometricDeleteCount)
    }

    @Test
    fun updateRequiredFromAnyOtherRouteIsAnOrdinaryError() = runTest {
        val vm = createVm()
        vm.bootstrap()
        advanceUntilIdle()
        vm.submitLogin("9876543210", "secret", "5")
        advanceUntilIdle()

        transport.nextOtpError = updateRequired()
        vm.submitOtp("123456")
        advanceUntilIdle()

        assertFalse(vm.state.value.updateRequired)
        assertEquals("APP_UPDATE_REQUIRED", vm.state.value.outcomeError?.code)
    }

    private fun updateRequired() = problem(426, "APP_UPDATE_REQUIRED", "Update the app to continue.")

    private fun lockedVm(): SignInViewModel {
        tokenStore.deviceId = "dev-1"
        tokenStore.biometricEnabled = true
        session = AgentSessionManager(AppAuthApi(transport), tokenStore, deviceKeys)
        return createVm().also { it.bootstrap() }
    }

    private fun pendingPayment(): PendingMoneyStore {
        val store = SecureStore(File(tempDir, "pending"), NoOpCipherEngine)
        val record = PendingMoneyRecord("recharge", "key-1", "/app/transactions/v1/transactions", "{}", System.currentTimeMillis())
        store.putString("agent.pending-money", AppJson.encodeToString(listOf(record)))
        return PendingMoneyStore(store).also { assertEquals(1, it.records().size) }
    }

    private fun assertUpdateRequiredAndNothingLost(vm: SignInViewModel, pending: PendingMoneyStore) {
        assertTrue(vm.state.value.updateRequired)
        assertEquals(SignInStep.UNLOCK, vm.state.value.step)
        assertFalse(vm.state.value.loading)
        assertFalse(vm.state.value.authenticated)
        assertNull(vm.state.value.unlockError)
        assertNull(vm.state.value.attemptsLeft)
        assertNull(vm.state.value.outcomeError)
        assertEquals(SessionState.Locked, session.state.value)
        assertEquals("dev-1", tokenStore.deviceId)
        assertTrue(tokenStore.biometricEnabled)
        assertEquals(listOf("key-1"), pending.records().map { it.idempotencyKey })
    }

    private fun problem(status: Int, code: String, detail: String, attemptsLeft: Long? = null): RawHttpResponse =
        RawHttpResponse(
            status = status,
            body = AppJson.encodeToString(
                AppProblem(status = status.toLong(), code = code, detail = detail, attemptsLeft = attemptsLeft, requestId = "req-1"),
            ).toByteArray(Charsets.UTF_8),
            etag = null,
            requestId = "req-1",
            durationMs = 0,
        )
}

private object NoOpCipherEngine : StoreCipherEngine {
    override fun encrypt(aad: ByteArray, plaintext: ByteArray): ByteArray = plaintext
    override fun decrypt(aad: ByteArray, payload: ByteArray): ByteArray = payload
}

private class FakeDeviceKeys : DeviceKeys {
    private val kp = KeyPairGenerator.getInstance("EC").apply { initialize(ECGenParameterSpec("secp256r1")) }.generateKeyPair()
    var resetCount = 0
    var biometricDeleteCount = 0

    override fun devicePublicKeySpki(): String = Base64.getEncoder().encodeToString(kp.public.encoded)
    override fun signWithDeviceKey(data: ByteArray): ByteArray = Signature.getInstance("SHA256withECDSA").run {
        initSign(kp.private)
        update(data)
        sign()
    }
    override fun biometricPublicKeySpki(): String = devicePublicKeySpki()
    override fun biometricSignature(): Signature = Signature.getInstance("SHA256withECDSA").apply { initSign(kp.private) }
    override fun deleteBiometricKey() {
        biometricDeleteCount += 1
    }
    override fun resetDeviceKey() { resetCount += 1 }
}

private class ScriptedAuthTransport : AppTransport {
    var captchaCalls = 0
    var loginMethod = AppLoginResponseMethod.SMS_OTP
    val challengeStatuses = ArrayDeque<AppChallengeResponseStatus>()
    var bindPinMode = AppBindDeviceResponsePin.SETUP
    var nextLoginError: RawHttpResponse? = null
    var nextOtpError: RawHttpResponse? = null
    var nextFallbackError: RawHttpResponse? = null
    var nextSetupPinError: RawHttpResponse? = null
    var nextUnlockError: RawHttpResponse? = null
    var nextBiometricUnlockError: RawHttpResponse? = null
    var nextRecoverError: RawHttpResponse? = null
    var nextRecoverVerifyError: RawHttpResponse? = null
    var nextRecoverResetError: RawHttpResponse? = null
    var recoverCalls = 0
    var lastResetRequest: AppResetPasswordRequest? = null
    var onDisableBiometric: (() -> RawHttpResponse)? = null

    override suspend fun get(pathOrUrl: String, requiresAuth: Boolean, headers: Map<String, String>): RawHttpResponse =
        when {
            pathOrUrl == "/app/auth/v1/captcha" -> {
                captchaCalls += 1
                ok(
                    AppJson.encodeToString(
                        AppCaptchaResponse("cap-$captchaCalls", TEST_CAPTCHA_IMAGE, 5, 300),
                    ),
                )
            }
            pathOrUrl.startsWith("/app/auth/v1/challenge/") -> {
                val status = challengeStatuses.removeFirstOrNull() ?: AppChallengeResponseStatus.PENDING
                ok(AppJson.encodeToString(AppChallengeResponse(status)))
            }
            else -> ok("{}")
        }

    override suspend fun postJson(
        pathOrUrl: String,
        jsonBody: String,
        idempotencyKey: String?,
        requiresAuth: Boolean,
        headers: Map<String, String>,
    ): RawHttpResponse = when {
        pathOrUrl == "/app/auth/v1/login" -> {
            nextLoginError?.also { nextLoginError = null }
                ?: ok(
                    AppJson.encodeToString(
                        AppLoginResponse(
                            challengeId = "ch-1",
                            method = loginMethod,
                            expiresIn = 300,
                            maskedMobile = "XXXXXX3210",
                            simBinding = if (loginMethod == AppLoginResponseMethod.SIM_BINDING) {
                                AppLoginResponseSimBinding("+919999999999", "RDA 123456")
                            } else {
                                null
                            },
                        ),
                    ),
                )
        }
        pathOrUrl == "/app/auth/v1/recover/password" -> {
            recoverCalls += 1
            nextRecoverError?.also { nextRecoverError = null }
                ?: ok(AppJson.encodeToString(AppRecoverPasswordResponse("rec-$recoverCalls", 300, 30, (3 - recoverCalls).coerceAtLeast(0).toLong())))
        }
        pathOrUrl == "/app/auth/v1/recover/password/verify" -> {
            nextRecoverVerifyError?.also { nextRecoverVerifyError = null }
                ?: ok(AppJson.encodeToString(AppVerifyRecoveryPasswordResponse("r".repeat(43), 300)))
        }
        pathOrUrl == "/app/auth/v1/recover/password/reset" -> {
            lastResetRequest = AppJson.decodeFromString(AppResetPasswordRequest.serializer(), jsonBody)
            nextRecoverResetError?.also { nextRecoverResetError = null }
                ?: ok(AppJson.encodeToString(AppResetPasswordResponse("ok")))
        }
        pathOrUrl.endsWith("/otp/resend") ->
            ok(AppJson.encodeToString(AppOtpResendResponse(300, 25, 1)))
        pathOrUrl.endsWith("/otp/fallback") ->
            nextFallbackError?.also { nextFallbackError = null }
                ?: ok(AppJson.encodeToString(AppOtpFallbackResponse(300, 25, 1)))
        pathOrUrl.endsWith("/otp/verify") -> {
            nextOtpError?.also { nextOtpError = null }
                ?: ok(AppJson.encodeToString(AppOtpVerifyResponse("verified")))
        }
        pathOrUrl == "/app/auth/v1/device" -> ok(AppJson.encodeToString(AppBindDeviceResponse("device-uuid-1", bindPinMode, false)))
        pathOrUrl == "/app/auth/v1/pin/setup" -> {
            nextSetupPinError?.also { nextSetupPinError = null }
                ?: ok(AppJson.encodeToString(AppSetupPinResponse(access(), refresh(), 600, "10000001", true)))
        }
        pathOrUrl == "/app/auth/v1/nonce" -> ok(AppJson.encodeToString(AppNonceResponse("n-1", "nonce-val", 60)))
        pathOrUrl == "/app/auth/v1/unlock" -> {
            nextUnlockError?.also { nextUnlockError = null }
                ?: ok(AppJson.encodeToString(AppUnlockResponse(access(), refresh(), 600, "10000001", false)))
        }
        pathOrUrl == "/app/auth/v1/unlock/biometric" -> checkNotNull(nextBiometricUnlockError)
        pathOrUrl == "/app/auth/v1/biometric" -> ok(AppJson.encodeToString(AppRegisterBiometricResponse("ok")))
        pathOrUrl == "/app/auth/v1/biometric/disable" -> {
            assertTrue(requiresAuth)
            assertEquals("Bearer active-token", headers["Authorization"])
            assertEquals("{}", jsonBody)
            checkNotNull(onDisableBiometric).invoke()
        }
        else -> ok("""{"status":"ok"}""")
    }

    override suspend fun putJson(pathOrUrl: String, jsonBody: String, idempotencyKey: String?, requiresAuth: Boolean, headers: Map<String, String>) = ok("{}")
    override suspend fun delete(pathOrUrl: String, idempotencyKey: String?, requiresAuth: Boolean, headers: Map<String, String>) = ok("{}")

    private fun access() = "app_" + "a".repeat(43)
    private fun refresh() = "apr_" + "b".repeat(43)
    private fun ok(body: String) = RawHttpResponse(200, body.toByteArray(Charsets.UTF_8), null, "req-ok", 0)
}

private class FakeSimBindingProvider : SimBindingProvider {
    var granted = false
    val sentCalls = mutableListOf<Triple<Int, String, String>>()
    var sims = listOf(
        SimSlotInfo(1, 0, "SIM 1", "Airtel"),
        SimSlotInfo(2, 1, "SIM 2", "Jio"),
    )

    override fun hasPermissions(context: Context): Boolean = granted
    override fun activeSims(context: Context): List<SimSlotInfo> = if (granted) sims else emptyList()
    override suspend fun sendBindingSms(
        context: Context,
        subscriptionId: Int,
        destination: String,
        payload: String,
        challengeId: String,
    ): SmsSendResult {
        sentCalls += Triple(subscriptionId, destination, payload)
        return SmsSendResult.Sent
    }
}
