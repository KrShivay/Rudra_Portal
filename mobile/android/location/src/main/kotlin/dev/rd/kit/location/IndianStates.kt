package dev.rd.kit.location

import java.util.Locale

/**
 * Canonical list of 36 Indian states and union territories (aligned with onboarding-sdk `IndianStates`).
 */
object IndianStates {
    val all: List<String> = listOf(
        "Andaman and Nicobar Islands",
        "Andhra Pradesh",
        "Arunachal Pradesh",
        "Assam",
        "Bihar",
        "Chandigarh",
        "Chhattisgarh",
        "Dadra and Nagar Haveli and Daman and Diu",
        "Delhi",
        "Goa",
        "Gujarat",
        "Haryana",
        "Himachal Pradesh",
        "Jammu and Kashmir",
        "Jharkhand",
        "Karnataka",
        "Kerala",
        "Ladakh",
        "Lakshadweep",
        "Madhya Pradesh",
        "Maharashtra",
        "Manipur",
        "Meghalaya",
        "Mizoram",
        "Nagaland",
        "Odisha",
        "Puducherry",
        "Punjab",
        "Rajasthan",
        "Sikkim",
        "Tamil Nadu",
        "Telangana",
        "Tripura",
        "Uttar Pradesh",
        "Uttarakhand",
        "West Bengal",
    )

    val allSet: Set<String> = all.toSet()

    private val byLower: Map<String, String> = all.associateBy { it.lowercase(Locale.US) }

    private val aliases: Map<String, String> = mapOf(
        "orissa" to "Odisha",
        "pondicherry" to "Puducherry",
        "nct of delhi" to "Delhi",
        "new delhi" to "Delhi",
        "uttaranchal" to "Uttarakhand",
        "jammu & kashmir" to "Jammu and Kashmir",
        "andaman & nicobar islands" to "Andaman and Nicobar Islands",
        "dadra and nagar haveli" to "Dadra and Nagar Haveli and Daman and Diu",
        "daman and diu" to "Dadra and Nagar Haveli and Daman and Diu",
    )

    fun normalize(raw: String?): String {
        val cleaned = raw?.trim().orEmpty()
        if (cleaned.isEmpty()) return ""
        val lower = cleaned.lowercase(Locale.US)
        return byLower[lower] ?: aliases[lower] ?: cleaned
    }
}
