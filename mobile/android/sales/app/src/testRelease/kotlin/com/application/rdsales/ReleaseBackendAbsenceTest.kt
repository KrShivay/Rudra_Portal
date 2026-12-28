package com.application.rdsales

import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.fail
import org.junit.Test

class ReleaseBackendAbsenceTest {
    @Test
    fun releaseClasspathHasNoDebugBackendOrAgentModules() {
        assertClassAbsent("com.application.rdsales.FakeFieldTransport")
        assertClassAbsent("com.application.rdsales.SalesBackendMode")
        assertClassAbsent("com.application.rdagent.common.money.MoneySubmitter")
        assertClassAbsent("com.application.rdagent.common.money.PendingMoneyStore")
        assertClassAbsent("com.application.rdagent.common.session.AgentSessionManager")
        assertClassAbsent("com.application.rdagent.FakeAppTransport")
    }

    @Test
    fun developerPanelAndScreenshotsUnavailableInRelease() {
        val factory = createSalesBackendFactory()
        assertNull(factory.developerPanel)
        assertFalse(factory.allowScreenshotsAvailable)
    }

    private fun assertClassAbsent(name: String) {
        try {
            Class.forName(name, false, javaClass.classLoader)
            fail("Release build must not contain $name")
        } catch (_: ClassNotFoundException) {
            // Expected.
        }
    }
}
