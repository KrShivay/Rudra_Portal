package dev.rd.kit.biometric

import org.junit.Assert.fail
import org.junit.Test

class ReleaseBiometricAbsenceTest {
    @Test
    fun releaseExcludesSimulatedBiometricClient() {
        try {
            Class.forName("dev.rd.kit.biometric.SimulatedBiometricClient", false, javaClass.classLoader)
            fail("Release build must not contain SimulatedBiometricClient")
        } catch (_: ClassNotFoundException) {
            // Expected.
        }
    }
}
