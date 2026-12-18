package com.application.rdagent.common.ui

import androidx.compose.runtime.Composable
import androidx.compose.ui.platform.LocalConfiguration
import java.math.BigInteger

private val units = arrayOf(
    "zero",
    "one",
    "two",
    "three",
    "four",
    "five",
    "six",
    "seven",
    "eight",
    "nine",
    "ten",
    "eleven",
    "twelve",
    "thirteen",
    "fourteen",
    "fifteen",
    "sixteen",
    "seventeen",
    "eighteen",
    "nineteen",
)

private val tens = arrayOf(
    "",
    "",
    "twenty",
    "thirty",
    "forty",
    "fifty",
    "sixty",
    "seventy",
    "eighty",
    "ninety",
)

private val scales = listOf(
    10_000_000L to "crore",
    100_000L to "lakh",
    1_000L to "thousand",
    100L to "hundred",
)

private val hiUnits = arrayOf(
    "शून्य", "एक", "दो", "तीन", "चार", "पाँच", "छह", "सात", "आठ", "नौ", "दस",
    "ग्यारह", "बारह", "तेरह", "चौदह", "पंद्रह", "सोलह", "सत्रह", "अठारह", "उन्नीस", "बीस",
    "इक्कीस", "बाईस", "तेईस", "चौबीस", "पच्चीस", "छब्बीस", "सत्ताईस", "अट्ठाईस", "उनतीस", "तीस",
    "इकतीस", "बत्तीस", "तैंतीस", "चौंतीस", "पैंतीस", "छत्तीस", "सैंतीस", "अड़तीस", "उनतालीस", "चालीस",
    "इकतालीस", "बयालीस", "तैंतालीस", "चौवालीस", "पैंतालीस", "छियालीस", "सैंतालीस", "अड़तालीस", "उनचास", "पचास",
    "इक्यावन", "बावन", "तिरेपन", "चौवन", "पचपन", "छप्पन", "सत्तावन", "अट्ठावन", "उनसठ", "साठ",
    "इकसठ", "बासठ", "तिरसठ", "चौंसठ", "पैंसठ", "छियासठ", "सड़सठ", "अड़सठ", "उनहत्तर", "सत्तर",
    "इकहत्तर", "बहत्तर", "तिहत्तर", "चौहत्तर", "पचहत्तर", "छिहत्तर", "सतहत्तर", "अठहत्तर", "उनासी", "अस्सी",
    "इक्यासी", "बयासी", "तिरासी", "चौरासी", "पचासी", "छियासी", "सत्तासी", "अठासी", "नवासी", "नब्बे",
    "इक्यानवे", "बानवे", "तिरानवे", "चौरानवे", "पचानवे", "छियानवे", "सत्तानवे", "अठानवे", "निन्यानवे",
)

private val hiScales = listOf(
    10_000_000L to "करोड़",
    100_000L to "लाख",
    1_000L to "हज़ार",
    100L to "सौ",
)

/**
 * Formats integer paise in Indian rupee notation (en-IN grouping, always two decimal places),
 * matching `formatInr` / `Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" })`.
 *
 * Examples:
 * - `0L` -> `"₹0.00"`
 * - `1L` -> `"₹0.01"`
 * - `12345650L` -> `"₹1,23,456.50"`
 * - `-50000L` -> `"-₹500.00"`
 */
fun formatRupees(paise: Long): String {
    val negative = paise < 0L
    val absPaise = BigInteger.valueOf(paise).abs()
    val hundred = BigInteger.valueOf(100L)
    val whole = absPaise.divide(hundred).toString()
    val fraction = absPaise.remainder(hundred).toInt().toString().padStart(2, '0')
    val grouped = groupIndianDigits(whole)
    val prefix = if (negative) "-₹" else "₹"
    return "$prefix$grouped.$fraction"
}

/**
 * Formats whole-rupee amounts in Indian rupee notation with no decimal places
 * (e.g. `1000L` -> `"₹1,000"`).
 */
fun formatWholeRupees(rupees: Long): String {
    val negative = rupees < 0L
    val absRupees = BigInteger.valueOf(rupees).abs().toString()
    val grouped = groupIndianDigits(absRupees)
    val prefix = if (negative) "-₹" else "₹"
    return "$prefix$grouped"
}

private fun groupIndianDigits(digits: String): String {
    if (digits.length <= 3) return digits
    val lastThree = digits.takeLast(3)
    val rest = digits.dropLast(3)
    val groups = mutableListOf<String>()
    var end = rest.length
    while (end > 0) {
        val start = (end - 2).coerceAtLeast(0)
        groups.add(rest.substring(start, end))
        end = start
    }
    return groups.asReversed().joinToString(",") + "," + lastThree
}

private fun numberWords(value: Long): String {
    if (value < 20L) return units[value.toInt()]
    if (value < 100L) {
        val tail = (value % 10L).toInt()
        return tens[(value / 10L).toInt()] + if (tail != 0) "-${units[tail]}" else ""
    }
    val (size, name) = scales.first { (scale, _) -> value >= scale }
    val remainder = value % size
    val head = "${numberWords(value / size)} $name"
    return if (remainder != 0L) "$head ${numberWords(remainder)}" else head
}

private fun numberWordsHi(value: Long): String {
    if (value < 100L) return hiUnits[value.toInt()]
    val (size, name) = hiScales.first { (scale, _) -> value >= scale }
    val remainder = value % size
    val head = "${numberWordsHi(value / size)} $name"
    return if (remainder != 0L) "$head ${numberWordsHi(remainder)}" else head
}

/**
 * Spells an amount in Indian English or Hindi from non-negative integer paise.
 * Ported from `packages/ui/src/amount-words.ts`. Returns `""` for negative values.
 */
fun amountInWords(paise: Long, lang: String = "en"): String {
    if (paise < 0L) return ""
    val whole = paise / 100L
    val fraction = (paise % 100L).toInt()
    if (lang.equals("hi", ignoreCase = true)) {
        val rupees = "${numberWordsHi(whole)} ${if (whole == 1L) "रुपया" else "रुपये"}"
        val change = if (fraction != 0) {
            " और ${numberWordsHi(fraction.toLong())} ${if (fraction == 1) "पैसा" else "पैसे"}"
        } else {
            ""
        }
        return rupees + change
    }
    val rupees = "${numberWords(whole)} ${if (whole == 1L) "rupee" else "rupees"}"
    val change = if (fraction != 0) {
        " and ${numberWords(fraction.toLong())} ${if (fraction == 1) "paisa" else "paise"}"
    } else {
        ""
    }
    return rupees.replaceFirstChar { it.uppercaseChar() } + change
}

@Composable
fun rememberAmountInWords(paise: Long): String {
    val lang = LocalConfiguration.current.locales[0]?.language ?: "en"
    return amountInWords(paise, lang)
}
