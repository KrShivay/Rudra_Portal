package com.application.rdagent.common.ui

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

/**
 * Spells an amount in Indian English from non-negative integer paise.
 * Ported from `packages/ui/src/amount-words.ts`. Returns `""` for negative values.
 */
fun amountInWords(paise: Long): String {
    if (paise < 0L) return ""
    val whole = paise / 100L
    val fraction = (paise % 100L).toInt()
    val rupees = "${numberWords(whole)} ${if (whole == 1L) "rupee" else "rupees"}"
    val change = if (fraction != 0) {
        " and ${numberWords(fraction.toLong())} ${if (fraction == 1) "paisa" else "paise"}"
    } else {
        ""
    }
    return rupees.replaceFirstChar { it.uppercaseChar() } + change
}
