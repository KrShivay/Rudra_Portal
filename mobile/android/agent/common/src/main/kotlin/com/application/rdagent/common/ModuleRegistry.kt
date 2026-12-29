package com.application.rdagent.common

/** Services that stay visible without an entitlement, with a Register button (as the web portal). */
val REGISTRABLE_SERVICES: Set<String> = setOf("dmt", "aeps")

/** Module ids that can hold an unfinished payment. */
val PAYMENT_SERVICE_IDS: List<String> =
    listOf("recharge", "bbps", "settlement", "dmt", "aeps", "upi", "pg", "cms", "network", "credit", "devices")

/** How a service is offered. The server is the judge; this only explains. */
enum class ServiceOffer { OPEN, RESUME_ONLY, REGISTER, UNAVAILABLE }

fun serviceOffer(serviceId: String, config: ServiceConfig, hasUnfinished: Boolean): ServiceOffer = when {
    serviceId == "dashboard" || serviceId == "registration" -> ServiceOffer.OPEN
    // Nothing loaded yet: do not claim a service is off.
    config.enabledServices.isEmpty() || serviceId in config.enabledServices -> ServiceOffer.OPEN
    // A switched-off service must still let the agent finish a payment already sent.
    hasUnfinished -> ServiceOffer.RESUME_ONLY
    serviceId in config.registerServices -> ServiceOffer.REGISTER
    else -> ServiceOffer.UNAVAILABLE
}

/** Modules in the build, filtered and ordered by what the backend enables. Pure, unit-tested. */
fun visibleModules(
    modules: List<AgentModule>,
    config: ServiceConfig,
    hasUnfinished: (String) -> Boolean = { false },
): List<AgentModule> {
    val ids = mutableSetOf<String>()
    modules.forEach { require(ids.add(it.id)) { "Duplicate module id: ${it.id}" } }
    return modules.filter {
        it.id == "dashboard" || it.id in config.enabledServices || it.id in config.registerServices ||
            (config.enabledServices.isNotEmpty() && hasUnfinished(it.id))
    }
}
