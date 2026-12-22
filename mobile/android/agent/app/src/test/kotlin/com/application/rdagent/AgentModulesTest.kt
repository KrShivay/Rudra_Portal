package com.application.rdagent

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class AgentModulesTest {
    @Test fun modulesHaveExpectedIdsAndRoutes() {
        val expected = listOf("dashboard", "recharge", "bbps", "credit", "settlement", "dmt", "aeps", "upi", "pg", "cms", "network", "registration")
        assertEquals(12, allAgentModules.size)
        assertEquals(expected, allAgentModules.map { it.id })
        assertEquals(expected.size, allAgentModules.map { it.id }.toSet().size)
        allAgentModules.forEach { assertTrue(it.startRoute.startsWith("${it.id}/")) }
        assertTrue(allAgentModules.none { it.id == "lic" || it.id == "insurance" })
    }
}
