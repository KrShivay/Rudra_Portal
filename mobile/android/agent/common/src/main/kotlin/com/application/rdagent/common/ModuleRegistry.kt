package com.application.rdagent.common

/** Modules in the build, filtered and ordered by what the backend enables. Pure, unit-tested. */
fun visibleModules(modules: List<AgentModule>, config: ServiceConfig): List<AgentModule> {
    val ids = mutableSetOf<String>()
    modules.forEach { require(ids.add(it.id)) { "Duplicate module id: ${it.id}" } }
    return modules.filter { it.id == "dashboard" || it.id in config.enabledServices }
}
