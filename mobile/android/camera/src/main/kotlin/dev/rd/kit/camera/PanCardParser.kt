package dev.rd.kit.camera

import kotlinx.serialization.Serializable

@Serializable
data class PanQrResult(
    val isValid: Boolean,
    val name: String,
    val fatherName: String,
    val dateOfBirth: String,
    val panNumber: String,
    val rawData: String,
) {
    override fun toString(): String = "PanQrResult(isValid=$isValid, <redacted>)"
}

/**
 * Exact Kotlin port of sfrta `panCardUtils.js` (`extractPANNumber` and `parsePANCardQR`).
 */
object PanCardParser {
    private val PAN_PATTERN = Regex("[A-Z]{5}\\s*[0-9]{4}\\s*[A-Z]", RegexOption.IGNORE_CASE)
    private val WHITESPACE = Regex("\\s")
    private val LABEL_PREFIX = Regex("^[^:=>]*[:=>]")
    private val XML_TAGS = Regex("<[^>]+>")
    private val LINE_SPLIT = Regex("[\\r\\n|]+")
    private val NAME_LABEL = Regex("(name\\s*as\\s*per\\s*pan|^/?\\s*name\\b)", RegexOption.IGNORE_CASE)
    private val FATHER_WORD = Regex("father", RegexOption.IGNORE_CASE)
    private val FATHER_LABEL = Regex("(father'?s?\\s*name|father\\s*name)", RegexOption.IGNORE_CASE)
    private val DOB_LABEL = Regex("(date\\s*of\\s*birth|\\bdob\\b)", RegexOption.IGNORE_CASE)

    fun extractPANNumber(text: String?): String? {
        val input = text ?: return null
        val match = PAN_PATTERN.find(input) ?: return null
        return match.value.replace(WHITESPACE, "").uppercase()
    }

    private fun valueAfterLabel(line: String): String =
        line.replace(LABEL_PREFIX, "").replace(XML_TAGS, "").trim()

    private fun xmlValue(data: String, tags: List<String>): String {
        val tagPattern = tags.joinToString("|")
        val regex = Regex(
            "<\\s*(?:$tagPattern)\\s*>([\\s\\S]*?)<\\s*/\\s*(?:$tagPattern)\\s*>",
            RegexOption.IGNORE_CASE,
        )
        val match = regex.find(data) ?: return ""
        return match.groupValues[1].replace(XML_TAGS, "").trim()
    }

    fun parsePANCardQR(rawData: String?): PanQrResult {
        val data = rawData.orEmpty()
        var name = xmlValue(data, listOf("NAME", "NAMEASPERPAN"))
        var fatherName = xmlValue(data, listOf("FATHERNAME", "FATHERSNAME"))
        var dateOfBirth = xmlValue(data, listOf("DOB", "DATEOFBIRTH"))
        var panNumber = extractPANNumber(xmlValue(data, listOf("PAN", "PANNO")))
            ?: extractPANNumber(data)
            .orEmpty()

        data.split(LINE_SPLIT).forEach { rawLine ->
            val normalizedLine = rawLine.trim()
            val lowerLine = normalizedLine.lowercase()

            if (name.isEmpty() && NAME_LABEL.containsMatchIn(normalizedLine) && !FATHER_WORD.containsMatchIn(normalizedLine)) {
                name = valueAfterLabel(normalizedLine)
            } else if (fatherName.isEmpty() && FATHER_LABEL.containsMatchIn(normalizedLine)) {
                fatherName = valueAfterLabel(normalizedLine)
            } else if (dateOfBirth.isEmpty() && DOB_LABEL.containsMatchIn(normalizedLine)) {
                dateOfBirth = valueAfterLabel(normalizedLine)
            }

            if (panNumber.isEmpty() && lowerLine.contains("pan")) {
                panNumber = extractPANNumber(normalizedLine).orEmpty()
            }
        }

        val isValid = name.isNotEmpty() &&
            fatherName.isNotEmpty() &&
            dateOfBirth.isNotEmpty() &&
            panNumber.isNotEmpty()

        return PanQrResult(
            isValid = isValid,
            name = name,
            fatherName = fatherName,
            dateOfBirth = dateOfBirth,
            panNumber = panNumber,
            rawData = data,
        )
    }
}
