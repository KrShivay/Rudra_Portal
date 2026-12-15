package com.application.rdagent

import com.application.rdagent.common.api.generated.AppSessionResponseEntitlementsItem
import org.junit.Assert.assertEquals
import org.junit.Test

class ServiceConfigMappingTest {
    @Test
    fun mapsEnabledEntitlementsToModuleIds() {
        val config = serviceConfigOf(
            listOf(
                AppSessionResponseEntitlementsItem("recharge", true),
                AppSessionResponseEntitlementsItem("bbps", false),
                AppSessionResponseEntitlementsItem("bc", true),
                AppSessionResponseEntitlementsItem("aeps", true),
            ),
        )
        assertEquals(setOf("recharge", "dmt", "aeps", "credit"), config.enabledServices)
    }

    @Test
    fun walletTopUpStaysVisibleWithoutEntitlements() {
        assertEquals(setOf("credit"), serviceConfigOf(emptyList()).enabledServices)
    }
}
