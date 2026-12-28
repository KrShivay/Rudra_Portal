package com.application.rdagent.common

import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Home
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.navigation.NavGraphBuilder
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Test

class ModuleRegistryTest {
    private fun module(id: String) = object : AgentModule {
        override val id = id
        override val titleKey = id
        override val defaultTitle = id
        override val icon: ImageVector = Icons.Filled.Home
        override fun register(graph: NavGraphBuilder, host: AgentHost) = Unit
    }
    @Test fun filtersEnabledAndDashboard() = assertEquals(listOf("dashboard", "bbps"), visibleModules(listOf(module("dashboard"), module("bbps"), module("credit")), ServiceConfig(setOf("bbps"))).map { it.id })
    @Test fun keepsOrder() = assertEquals(listOf("dashboard", "credit", "bbps"), visibleModules(listOf(module("dashboard"), module("credit"), module("bbps")), ServiceConfig(setOf("bbps", "credit"))).map { it.id })
    @Test fun emptyConfigShowsOnlyDashboard() = assertEquals(listOf("dashboard"), visibleModules(listOf(module("dashboard"), module("bbps")), ServiceConfig()).map { it.id })
    @Test fun duplicateIdThrows() {
        val error = assertThrows(IllegalArgumentException::class.java) { visibleModules(listOf(module("bbps"), module("bbps")), ServiceConfig()) }
        assertEquals("Duplicate module id: bbps", error.message)
    }

    private val config = ServiceConfig(setOf("bbps", "credit"), registerServices = setOf("dmt", "aeps"))

    @Test fun registrableServicesStayVisible() = assertEquals(
        listOf("dashboard", "bbps", "dmt"),
        visibleModules(listOf(module("dashboard"), module("bbps"), module("upi"), module("dmt")), config).map { it.id },
    )

    @Test fun unfinishedPaymentKeepsASwitchedOffServiceVisible() = assertEquals(
        listOf("upi"),
        visibleModules(listOf(module("upi"), module("pg")), config) { it == "upi" }.map { it.id },
    )

    @Test fun offersEachState() {
        assertEquals(ServiceOffer.OPEN, serviceOffer("bbps", config, false))
        assertEquals(ServiceOffer.OPEN, serviceOffer("registration", config, false))
        assertEquals(ServiceOffer.OPEN, serviceOffer("dmt", ServiceConfig(), false))
        assertEquals(ServiceOffer.REGISTER, serviceOffer("dmt", config, false))
        assertEquals(ServiceOffer.RESUME_ONLY, serviceOffer("dmt", config, true))
        assertEquals(ServiceOffer.RESUME_ONLY, serviceOffer("upi", config, true))
        assertEquals(ServiceOffer.UNAVAILABLE, serviceOffer("upi", config, false))
    }
}
