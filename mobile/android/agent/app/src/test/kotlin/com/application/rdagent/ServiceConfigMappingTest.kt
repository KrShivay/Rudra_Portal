package com.application.rdagent

import com.application.rdagent.common.api.generated.AppGetHomeResponseTilesItemCode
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

    @Test
    fun dmtAndAepsAreOfferedForRegistrationUntilEntitled() {
        assertEquals(setOf("dmt", "aeps"), serviceConfigOf(emptyList()).registerServices)
        val registered = serviceConfigOf(listOf(AppSessionResponseEntitlementsItem("bc", true)))
        assertEquals(setOf("aeps"), registered.registerServices)
    }

    @Test
    fun aServiceMissingFromTheTilesIsSwitchedOff() {
        val tiles = AppGetHomeResponseTilesItemCode.entries.toSet() -
            setOf(AppGetHomeResponseTilesItemCode.BC, AppGetHomeResponseTilesItemCode.PG)
        val config = serviceConfigOf(
            listOf(
                AppSessionResponseEntitlementsItem("pg", true),
                AppSessionResponseEntitlementsItem("bbps", true),
            ),
            tiles,
        )
        assertEquals(setOf("bbps", "credit"), config.enabledServices)
        assertEquals(setOf("pg"), config.switchedOffServices)
        // Registration cannot help while DMT is off for everyone.
        assertEquals(setOf("aeps"), config.registerServices)
    }

    @Test
    fun aServiceSwitchedOffForThisAgentKeepsItsFiltersOnly() {
        val config = serviceConfigOf(
            listOf(
                AppSessionResponseEntitlementsItem("bbps", false),
                AppSessionResponseEntitlementsItem("bc", false),
                AppSessionResponseEntitlementsItem("pg", true),
            ),
        )
        assertEquals(setOf("pg", "credit"), config.enabledServices)
        assertEquals(setOf("bbps", "dmt"), config.switchedOffServices)
        assertEquals(setOf("dmt", "aeps"), config.registerServices)
    }

    @Test
    fun unknownTilesSwitchNothingOff() {
        val entitlements = listOf(AppSessionResponseEntitlementsItem("pg", true))
        assertEquals(setOf("pg", "credit"), serviceConfigOf(entitlements, emptySet()).enabledServices)
    }
}
