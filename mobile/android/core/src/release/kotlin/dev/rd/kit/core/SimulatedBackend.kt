package dev.rd.kit.core

internal fun createSimulatedBackend(): SimulatedBackendHandle =
    throw IllegalStateException("KitEnvironment.SIMULATED is not supported in release builds.")

internal fun ensureInsecureAllowedInBuild(): Nothing =
    throw IllegalStateException("allowInsecureForTests is not supported in release builds.")
