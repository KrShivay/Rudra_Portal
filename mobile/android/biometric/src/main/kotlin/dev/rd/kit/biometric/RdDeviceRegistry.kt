package dev.rd.kit.biometric

enum class SecurityLevel { L0, L1 }

data class RdDeviceSpec(
    val id: String,
    val name: String,
    val level: SecurityLevel,
    val packageName: String,
    val rdServiceAppName: String,
) {
    val playStoreUrl: String
        get() = "https://play.google.com/store/apps/details?id=$packageName"
}

object RdDeviceRegistry {
    val devices: List<RdDeviceSpec> = listOf(
        RdDeviceSpec(
            id = "mantra-l1",
            name = "Mantra MFS110 (L1)",
            level = SecurityLevel.L1,
            packageName = "com.mantra.mfs110.rdservice",
            rdServiceAppName = "Mantra L1 RDService",
        ),
        RdDeviceSpec(
            id = "mantra-l0",
            name = "Mantra MFS100 (L0)",
            level = SecurityLevel.L0,
            packageName = "com.mantra.rdservice",
            rdServiceAppName = "Mantra RDService",
        ),
        RdDeviceSpec(
            id = "mantra-iris",
            name = "Mantra Iris",
            level = SecurityLevel.L0,
            packageName = "com.mantra.mis100v2.rdservice",
            rdServiceAppName = "Mantra Iris RDService",
        ),
        RdDeviceSpec(
            id = "morpho-l1",
            name = "IDEMIA / Morpho MSO 1300 (L1)",
            level = SecurityLevel.L1,
            packageName = "com.idemia.l1rdservice",
            rdServiceAppName = "IDEMIA L1 RDService",
        ),
        RdDeviceSpec(
            id = "morpho-l0",
            name = "Morpho MSO 1300 E3 (L0)",
            level = SecurityLevel.L0,
            packageName = "com.scl.rdservice",
            rdServiceAppName = "Morpho SCL RDService",
        ),
        RdDeviceSpec(
            id = "startek-l1",
            name = "Startek FM220U (L1)",
            level = SecurityLevel.L1,
            packageName = "com.acpl.registersdk_l1",
            rdServiceAppName = "ACPL L1 RD Service",
        ),
        RdDeviceSpec(
            id = "startek-l0",
            name = "Startek FM220U (L0)",
            level = SecurityLevel.L0,
            packageName = "com.acpl.registersdk",
            rdServiceAppName = "ACPL FM220 RD Service",
        ),
        RdDeviceSpec(
            id = "tatvik",
            name = "Tatvik TMF20",
            level = SecurityLevel.L0,
            packageName = "com.tatvik.bio.tmf20",
            rdServiceAppName = "Tatvik TMF20 RD Service",
        ),
        RdDeviceSpec(
            id = "precision",
            name = "Precision Biometric",
            level = SecurityLevel.L1,
            packageName = "com.precision.pb510.rdservice",
            rdServiceAppName = "Precision RD Service",
        ),
        RdDeviceSpec(
            id = "secugen",
            name = "SecuGen",
            level = SecurityLevel.L0,
            packageName = "com.secugen.rdservice",
            rdServiceAppName = "SecuGen RD Service",
        ),
        RdDeviceSpec(
            id = "aratek",
            name = "Aratek",
            level = SecurityLevel.L0,
            packageName = "com.aratek.trustfinger.rdservice",
            rdServiceAppName = "Aratek RD Service",
        ),
        RdDeviceSpec(
            id = "next",
            name = "Next Biometrics",
            level = SecurityLevel.L1,
            packageName = "com.nextbiometrics.rdservice",
            rdServiceAppName = "Next RD Service",
        ),
        RdDeviceSpec(
            id = "visiontech",
            name = "Visiontech",
            level = SecurityLevel.L1,
            packageName = "com.visiontek.rdservice",
            rdServiceAppName = "Visiontech RD Service",
        ),
    )

    private val infoPatterns: List<Pair<String, Regex>> = listOf(
        "mantra-iris" to Regex("mantra.*iris"),
        "mantra-l1" to Regex("\\bmfs110\\b|mantra[\\s._-]*l1\\b"),
        "mantra-l0" to Regex("mantra authentication vendor device manager|mantra[\\s_-]+l0\\b"),
        "morpho-l1" to Regex("idemia_l1_rdservice|(?:morpho|idemia)[\\s_-]+l1\\b"),
        "morpho-l0" to Regex("morpho"),
        "startek-l1" to Regex("startek[\\s._-]*l1\\b"),
        "startek-l0" to Regex("startek"),
        "tatvik" to Regex("tatvik|tmf20"),
        "secugen" to Regex("secugen"),
        "aratek" to Regex("aratek|integra"),
        "precision" to Regex("precision"),
        "next" to Regex("\\bnext\\b"),
        "startek-l1" to Regex("rd service for l1 provided by access computech"),
        "visiontech" to Regex("visionte(?:ch|k)|vtk\\.l1"),
    )

    fun byId(id: String): RdDeviceSpec? = devices.firstOrNull { it.id == id }

    fun byPackage(packageName: String): RdDeviceSpec? =
        devices.firstOrNull { it.packageName == packageName }

    fun matchByInfo(info: String): RdDeviceSpec? {
        val normalized = info.lowercase()
        val matchedId = infoPatterns.firstOrNull { (_, regex) -> regex.containsMatchIn(normalized) }?.first
            ?: return null
        return byId(matchedId)
    }
}
