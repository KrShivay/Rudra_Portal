package com.application.rdsales

import androidx.compose.ui.graphics.vector.ImageVector
import com.application.rdsales.api.generated.FieldMeResponse

/**
 * A server-driven menu destination. Later items (attendance, leads, onboarding, reports)
 * register their entries here once their screens exist.
 */
data class SalesMenuDestination(
    val id: String,
    val titleEn: String,
    val titleHi: String,
    val icon: ImageVector,
    val testTag: String,
) {
    fun titleFor(lang: String): String = if (lang == "hi") titleHi else titleEn
}

/**
 * Maps server-returned permissions/menu ids to implemented destinations.
 * Unknown ids and unimplemented screens are ignored so no fake or dead tiles are ever shown.
 */
object SalesMenuMapper {
    fun map(
        permissions: List<String>,
        registeredDestinations: List<SalesMenuDestination> = emptyList(),
    ): List<SalesMenuDestination> {
        if (permissions.isEmpty() || registeredDestinations.isEmpty()) return emptyList()
        val byId = registeredDestinations.associateBy { it.id }
        val seen = LinkedHashSet<String>()
        return permissions.mapNotNull { id ->
            if (seen.add(id)) byId[id] else null
        }
    }
}

/**
 * Profile view model data built strictly from the fields the server sent.
 */
data class SalesProfile(
    val employeeId: String,
    val employeeCode: String,
    val name: String,
    val levelLabel: String,
    val managerName: String? = null,
    val maskedMobile: String? = null,
    val permissions: List<String> = emptyList(),
)

fun FieldMeResponse.toSalesProfile(managerName: String? = null): SalesProfile = SalesProfile(
    employeeId = employeeId,
    employeeCode = employeeCode,
    name = name,
    levelLabel = levelLabel,
    managerName = managerName?.takeIf { it.isNotBlank() },
    maskedMobile = maskedMobile.takeIf { it.isNotBlank() },
    permissions = permissions,
)
