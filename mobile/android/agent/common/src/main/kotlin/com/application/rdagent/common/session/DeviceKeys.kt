package com.application.rdagent.common.session

import android.os.Build
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.security.keystore.StrongBoxUnavailableException
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.PrivateKey
import java.security.Signature
import java.security.spec.ECGenParameterSpec
import java.util.Base64

interface DeviceKeys {
    fun devicePublicKeySpki(): String
    fun signWithDeviceKey(data: ByteArray): ByteArray
    fun biometricPublicKeySpki(): String
    fun biometricSignature(): Signature
    fun deleteBiometricKey()
    fun resetDeviceKey()
}

class AndroidKeystoreDeviceKeys(aliasPrefix: String = "rdagent") : DeviceKeys {
    private val deviceAlias = "$aliasPrefix.device"
    private val biometricAlias = "$aliasPrefix.biometric"

    @Synchronized
    override fun devicePublicKeySpki(): String = publicKeySpki(deviceAlias, biometric = false)

    @Synchronized
    override fun signWithDeviceKey(data: ByteArray): ByteArray =
        signer(deviceAlias).run {
            update(data)
            sign()
        }

    @Synchronized
    override fun biometricPublicKeySpki(): String = publicKeySpki(biometricAlias, biometric = true)

    @Synchronized
    override fun biometricSignature(): Signature = signer(biometricAlias)

    @Synchronized
    override fun deleteBiometricKey() {
        keyStore().deleteEntry(biometricAlias)
    }

    @Synchronized
    override fun resetDeviceKey() {
        keyStore().deleteEntry(deviceAlias)
        generate(deviceAlias, biometric = false)
    }

    private fun publicKeySpki(alias: String, biometric: Boolean): String {
        val key = keyStore().getCertificate(alias)?.publicKey ?: generate(alias, biometric)
        return Base64.getEncoder().encodeToString(key.encoded)
    }

    private fun signer(alias: String): Signature {
        val key = keyStore().getKey(alias, null) as? PrivateKey
            ?: throw java.security.InvalidKeyException("No signing key")
        return Signature.getInstance("SHA256withECDSA").apply { initSign(key) }
    }

    private fun generate(alias: String, biometric: Boolean): java.security.PublicKey {
        val spec = KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_SIGN)
            .setAlgorithmParameterSpec(ECGenParameterSpec("secp256r1"))
            .setDigests(KeyProperties.DIGEST_SHA256)
        if (biometric) {
            spec.setUserAuthenticationRequired(true)
            spec.setInvalidatedByBiometricEnrollment(true)
            if (Build.VERSION.SDK_INT >= 30) {
                spec.setUserAuthenticationParameters(0, KeyProperties.AUTH_BIOMETRIC_STRONG)
            }
        }

        val generator = KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_EC, KEYSTORE)
        if (Build.VERSION.SDK_INT >= 28) {
            try {
                generator.initialize(spec.setIsStrongBoxBacked(true).build())
                return generator.generateKeyPair().public
            } catch (_: StrongBoxUnavailableException) {
                spec.setIsStrongBoxBacked(false)
            }
        }
        generator.initialize(spec.build())
        return generator.generateKeyPair().public
    }

    private fun keyStore(): KeyStore = KeyStore.getInstance(KEYSTORE).apply { load(null) }

    private companion object {
        const val KEYSTORE = "AndroidKeyStore"
    }
}

