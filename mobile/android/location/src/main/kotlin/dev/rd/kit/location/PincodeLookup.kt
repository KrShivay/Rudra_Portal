package dev.rd.kit.location

import dev.rd.kit.core.FieldKit
import dev.rd.kit.core.KitEnvironment
import dev.rd.kit.core.KitError
import dev.rd.kit.core.http.ApiPaths
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

interface PincodeLookupClient {
    suspend fun lookup(pincode: String): Result<PincodeResult>
}

@Serializable
internal data class PincodePostOfficeDto(
    val name: String = "",
    val city: String = "",
    val district: String = "",
    val state: String = "",
)

object PincodeLookup {
    private val json = Json { ignoreUnknownKeys = true }

    @Volatile
    internal var clientOverride: PincodeLookupClient? = null

    suspend fun lookup(pincode: String): Result<PincodeResult> {
        val cleaned = pincode.trim()
        if (!cleaned.matches(Regex("^[1-9][0-9]{5}$"))) {
            return Result.failure(IllegalArgumentException("Invalid Indian pincode"))
        }
        clientOverride?.let { return it.lookup(cleaned) }

        if (FieldKit.isInitialized && FieldKit.config.environment == KitEnvironment.SIMULATED) {
            return Result.success(simulatedResult(cleaned))
        }
        if (!FieldKit.isInitialized) {
            return Result.failure(IllegalStateException("FieldKit is not initialized"))
        }

        return runCatching {
            val response = FieldKit.httpClient.get(ApiPaths.lookupPincode(cleaned))
            if (response.status !in 200..299) {
                throw KitError.Server(code = "PINCODE_LOOKUP_FAILED", message = "Pincode lookup failed (${response.status})")
            }
            parseResponse(cleaned, response.bodyText)
        }
    }

    internal fun parseResponse(pincode: String, rawJson: String): PincodeResult {
        val root = json.parseToJsonElement(rawJson)
        val array: JsonArray = when (root) {
            is JsonArray -> root
            is JsonObject -> {
                root["postOffices"]?.jsonArray
                    ?: root["data"]?.jsonObject?.get("postOffices")?.jsonArray
                    ?: root["items"]?.jsonArray
                    ?: JsonArray(emptyList())
            }
            else -> JsonArray(emptyList())
        }
        val entries = array.mapNotNull { elem ->
            val obj = elem.jsonObject
            val name = obj["name"]?.jsonPrimitive?.contentOrNull?.trim()
                ?: obj["postOffice"]?.jsonPrimitive?.contentOrNull?.trim()
                ?: return@mapNotNull null
            PostOfficeEntry(
                name = name,
                city = obj["city"]?.jsonPrimitive?.contentOrNull?.trim().orEmpty(),
                district = obj["district"]?.jsonPrimitive?.contentOrNull?.trim().orEmpty(),
                state = IndianStates.normalize(obj["state"]?.jsonPrimitive?.contentOrNull),
            )
        }
        return PincodeResult(pincode = pincode, postOffices = entries)
    }

    private fun simulatedResult(pincode: String): PincodeResult = PincodeResult(
        pincode = pincode,
        postOffices = listOf(
            PostOfficeEntry(
                name = "Central Market SO",
                city = "New Delhi",
                district = "New Delhi",
                state = "Delhi",
            ),
            PostOfficeEntry(
                name = "Sector 4 BO",
                city = "New Delhi",
                district = "New Delhi",
                state = "Delhi",
            ),
        ),
    )
}
