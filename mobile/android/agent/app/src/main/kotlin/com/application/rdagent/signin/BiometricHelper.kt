package com.application.rdagent.signin

import android.content.Context
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricPrompt
import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity
import com.application.rdagent.AppStrings
import com.application.rdagent.common.session.DeviceKeys
import java.security.Signature

object BiometricHelper {
    fun canAuthenticateStrong(context: Context): Boolean =
        BiometricManager.from(context).canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_STRONG) ==
            BiometricManager.BIOMETRIC_SUCCESS

    fun launchEnrollmentPrompt(
        activity: FragmentActivity,
        keys: DeviceKeys,
        negativeButtonText: String,
        onAuthenticated: () -> Unit,
        onError: (String) -> Unit,
        onCancelled: () -> Unit = {},
        lang: String = "en",
    ): BiometricPrompt {
        keys.biometricPublicKeySpki()
        val strings = AppStrings.forLang(lang)
        return launchPrompt(
            activity = activity,
            title = strings.biometricPromptTitle,
            subtitle = strings.biometricPromptSubtitle,
            negativeButtonText = negativeButtonText,
            signature = keys.biometricSignature(),
            onAuthenticated = { onAuthenticated() },
            onError = onError,
            onCancelled = onCancelled,
        )
    }

    fun launchPrompt(
        activity: FragmentActivity,
        title: String,
        subtitle: String,
        negativeButtonText: String,
        signature: Signature,
        onAuthenticated: (Signature) -> Unit,
        onError: (String) -> Unit,
        onCancelled: () -> Unit = {},
    ): BiometricPrompt {
        val executor = ContextCompat.getMainExecutor(activity)
        val prompt = BiometricPrompt(
            activity,
            executor,
            object : BiometricPrompt.AuthenticationCallback() {
                override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
                    val authedSig = result.cryptoObject?.signature
                    if (authedSig != null) {
                        onAuthenticated(authedSig)
                    } else {
                        onError("Biometric confirmation did not return a valid signature.")
                    }
                }

                override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
                    if (errorCode == BiometricPrompt.ERROR_NEGATIVE_BUTTON ||
                        errorCode == BiometricPrompt.ERROR_USER_CANCELED
                    ) {
                        onCancelled()
                    } else {
                        onError(errString.toString())
                    }
                }
            },
        )
        val info = BiometricPrompt.PromptInfo.Builder()
            .setTitle(title)
            .setSubtitle(subtitle)
            .setNegativeButtonText(negativeButtonText)
            .setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_STRONG)
            .build()
        prompt.authenticate(info, BiometricPrompt.CryptoObject(signature))
        return prompt
    }
}
