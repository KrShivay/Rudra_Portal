package dev.rd.kit.core.config

import java.io.File

internal object ContractTestSupport {
    fun contractsDir(): File {
        val prop = System.getProperty("sdkContractsDir")
        if (!prop.isNullOrBlank()) {
            val f = File(prop)
            if (f.isDirectory) return f
        }
        val candidates = listOf(
            File("../../contracts/sdk-config"),
            File("../../../contracts/sdk-config"),
        )
        return candidates.firstOrNull { it.isDirectory }
            ?: error("contracts/sdk-config not found (sdkContractsDir=$prop, cwd=${File(".").absolutePath})")
    }

    fun samplesDir(): File = File(contractsDir(), "samples").also {
        require(it.isDirectory) { "samples dir not found: ${it.absolutePath}" }
    }
}
