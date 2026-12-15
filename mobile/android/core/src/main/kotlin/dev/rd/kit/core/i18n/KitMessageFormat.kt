package dev.rd.kit.core.i18n

import android.icu.text.PluralRules
import java.text.NumberFormat
import java.util.Locale

/**
 * Pure ICU MessageFormat parser, validator, and formatter matching `packages/server-kit/src/i18n-format.js`.
 * Supports `{arg}`, `{arg, plural, [offset:N] ...}`, `{arg, select, ...}`, `#` inside plural branches,
 * ICU apostrophe escaping, missing-placeholder preservation, and locale-aware plural/number formatting.
 */
object KitMessageFormat {

    private val VALID_PLURAL_SELECTORS = setOf("zero", "one", "two", "few", "many", "other")
    private val EXACT_SELECTOR_RE = Regex("^=\\d+$")
    private val ARG_NAME_RE = Regex("^[a-zA-Z0-9_]+$")
    private val OFFSET_RE = Regex("^offset:(\\d+)$")

    data class ValidationResult(
        val valid: Boolean,
        val errors: List<String>,
        val placeholders: List<String>,
    )

    private sealed interface AstNode {
        data class Text(val value: String) : AstNode
        data object Pound : AstNode
        data class Arg(val name: String) : AstNode
        data class Plural(
            val name: String,
            val offset: Int,
            val branches: Map<String, List<AstNode>>,
        ) : AstNode

        data class Select(
            val name: String,
            val branches: Map<String, List<AstNode>>,
        ) : AstNode
    }

    private class Parser(private val pattern: String) {
        val errors = mutableListOf<String>()
        val placeholders = linkedSetOf<String>()
        private var pos = 0

        fun parse(): List<AstNode> = parseNodes(inPlural = false, stopAtBrace = false)

        private fun parseNodes(inPlural: Boolean, stopAtBrace: Boolean): List<AstNode> {
            val nodes = mutableListOf<AstNode>()
            val textBuf = StringBuilder()

            fun flushText() {
                if (textBuf.isNotEmpty()) {
                    nodes.add(AstNode.Text(textBuf.toString()))
                    textBuf.setLength(0)
                }
            }

            while (pos < pattern.length) {
                val ch = pattern[pos]

                if (ch == '\'') {
                    val next = pattern.getOrNull(pos + 1)
                    if (next == '\'') {
                        textBuf.append('\'')
                        pos += 2
                        continue
                    }
                    if (next == '{' || next == '}' || (inPlural && next == '#')) {
                        pos += 1
                        while (pos < pattern.length) {
                            if (pattern[pos] == '\'') {
                                if (pattern.getOrNull(pos + 1) == '\'') {
                                    textBuf.append('\'')
                                    pos += 2
                                } else {
                                    pos += 1
                                    break
                                }
                            } else {
                                textBuf.append(pattern[pos])
                                pos += 1
                            }
                        }
                        continue
                    }
                    textBuf.append('\'')
                    pos += 1
                    continue
                }

                if (stopAtBrace && ch == '}') {
                    flushText()
                    return nodes
                }

                if (!stopAtBrace && ch == '}') {
                    errors.add("Unmatched closing '}' at position $pos")
                    textBuf.append(ch)
                    pos += 1
                    continue
                }

                if (inPlural && ch == '#') {
                    flushText()
                    nodes.add(AstNode.Pound)
                    pos += 1
                    continue
                }

                if (ch == '{') {
                    flushText()
                    nodes.add(parseArgument())
                    continue
                }

                textBuf.append(ch)
                pos += 1
            }

            if (stopAtBrace) {
                errors.add("Unclosed '{' in message")
            }
            flushText()
            return nodes
        }

        private fun skipWs() {
            while (pos < pattern.length && pattern[pos].isWhitespace()) {
                pos += 1
            }
        }

        private fun parseArgument(): AstNode {
            val startPos = pos
            pos += 1 // skip '{'
            skipWs()

            val nameStart = pos
            while (pos < pattern.length && pattern[pos] != ',' && pattern[pos] != '}' && !pattern[pos].isWhitespace()) {
                pos += 1
            }
            val name = pattern.substring(nameStart, pos)
            if (name.isEmpty() || !ARG_NAME_RE.matches(name)) {
                errors.add("Invalid placeholder name \"$name\" at position $startPos")
            } else {
                placeholders.add(name)
            }

            skipWs()
            if (pos >= pattern.length) {
                errors.add("Unclosed '{' at position $startPos")
                return AstNode.Arg(name)
            }

            if (pattern[pos] == '}') {
                pos += 1
                return AstNode.Arg(name)
            }

            if (pattern[pos] != ',') {
                errors.add("Expected ',' or '}' after \"$name\" at position $pos")
                while (pos < pattern.length && pattern[pos] != '}') pos += 1
                if (pos < pattern.length && pattern[pos] == '}') pos += 1
                return AstNode.Arg(name)
            }

            pos += 1 // skip ','
            skipWs()

            val typeStart = pos
            while (pos < pattern.length && pattern[pos] != ',' && pattern[pos] != '}' && !pattern[pos].isWhitespace()) {
                pos += 1
            }
            val argType = pattern.substring(typeStart, pos)
            skipWs()

            if (argType != "plural" && argType != "select") {
                errors.add("Unsupported ICU argument type \"$argType\" at position $typeStart")
                while (pos < pattern.length && pattern[pos] != '}') pos += 1
                if (pos < pattern.length && pattern[pos] == '}') pos += 1
                return AstNode.Arg(name)
            }

            if (pos >= pattern.length || pattern[pos] != ',') {
                errors.add("Expected ',' after \"$argType\" at position $pos")
                while (pos < pattern.length && pattern[pos] != '}') pos += 1
                if (pos < pattern.length && pattern[pos] == '}') pos += 1
                return AstNode.Arg(name)
            }

            pos += 1 // skip ','
            skipWs()

            var offset = 0
            if (argType == "plural") {
                val savePos = pos
                val tokenStart = pos
                while (pos < pattern.length && !pattern[pos].isWhitespace() && pattern[pos] != '{') {
                    pos += 1
                }
                val token = pattern.substring(tokenStart, pos)
                val offsetMatch = OFFSET_RE.matchEntire(token)
                if (offsetMatch != null) {
                    offset = offsetMatch.groupValues[1].toInt()
                    skipWs()
                } else {
                    pos = savePos
                }
            }

            val branches = linkedMapOf<String, List<AstNode>>()
            while (pos < pattern.length && pattern[pos] != '}') {
                skipWs()
                if (pos >= pattern.length || pattern[pos] == '}') break

                val selStart = pos
                while (pos < pattern.length && !pattern[pos].isWhitespace() && pattern[pos] != '{' && pattern[pos] != '}') {
                    pos += 1
                }
                val selector = pattern.substring(selStart, pos)
                if (selector.isEmpty()) {
                    errors.add("Expected selector in $argType at position $pos")
                    break
                }
                if (argType == "plural" &&
                    selector !in VALID_PLURAL_SELECTORS &&
                    !EXACT_SELECTOR_RE.matches(selector)
                ) {
                    errors.add("Invalid plural selector \"$selector\"")
                }
                if (branches.containsKey(selector)) {
                    errors.add("Duplicate $argType selector \"$selector\"")
                }

                skipWs()
                if (pos >= pattern.length || pattern[pos] != '{') {
                    errors.add("Expected '{' after selector \"$selector\" at position $pos")
                    break
                }
                pos += 1 // skip '{'
                val branchNodes = parseNodes(inPlural = argType == "plural", stopAtBrace = true)
                if (pos < pattern.length && pattern[pos] == '}') {
                    pos += 1
                }
                branches[selector] = branchNodes
                skipWs()
            }

            if (pos >= pattern.length || pattern[pos] != '}') {
                errors.add("Unclosed $argType block for \"$name\"")
            } else {
                pos += 1
            }

            if (branches.isEmpty()) {
                errors.add("$argType block for \"$name\" must have at least one branch")
            } else if (!branches.containsKey("other")) {
                errors.add("$argType block for \"$name\" must include an \"other\" branch")
            }

            return if (argType == "plural") {
                AstNode.Plural(name, offset, branches)
            } else {
                AstNode.Select(name, branches)
            }
        }
    }

    fun validate(message: String): ValidationResult {
        val parser = Parser(message)
        parser.parse()
        return ValidationResult(
            valid = parser.errors.isEmpty(),
            errors = parser.errors,
            placeholders = parser.placeholders.sorted(),
        )
    }

    fun format(
        pattern: String,
        values: Map<String, Any?> = emptyMap(),
        locale: String = "en",
    ): String {
        if ('{' !in pattern && '}' !in pattern && '\'' !in pattern) {
            return pattern
        }
        val parser = Parser(pattern)
        val ast = parser.parse()
        if (parser.errors.isNotEmpty()) {
            return pattern
        }
        val safeLocale = locale.ifBlank { "en" }
        return evaluateNodes(ast, values, safeLocale, pluralNumber = null)
    }

    private fun evaluateNodes(
        nodes: List<AstNode>,
        values: Map<String, Any?>,
        locale: String,
        pluralNumber: Double?,
    ): String {
        val out = StringBuilder()
        for (node in nodes) {
            when (node) {
                is AstNode.Text -> out.append(node.value)
                is AstNode.Pound -> {
                    if (pluralNumber != null) {
                        out.append(formatNumber(pluralNumber, locale))
                    } else {
                        out.append('#')
                    }
                }
                is AstNode.Arg -> {
                    val value = values[node.name]
                    if (value != null) {
                        out.append(formatArgValue(value))
                    } else {
                        out.append('{').append(node.name).append('}')
                    }
                }
                is AstNode.Plural -> {
                    val raw = values[node.name]
                    val num = toFiniteDouble(raw)
                    if (num == null) {
                        out.append('{').append(node.name).append('}')
                        continue
                    }
                    val exactKey = if (num % 1.0 == 0.0 && num >= Long.MIN_VALUE && num <= Long.MAX_VALUE) {
                        "=${num.toLong()}"
                    } else {
                        "=$num"
                    }
                    val adjusted = num - node.offset
                    val branch = node.branches[exactKey] ?: run {
                        val category = selectPluralCategory(adjusted, locale)
                        node.branches[category] ?: node.branches["other"]
                    }
                    if (branch != null) {
                        out.append(evaluateNodes(branch, values, locale, adjusted))
                    }
                }
                is AstNode.Select -> {
                    val raw = values[node.name]
                    val key = raw?.toString() ?: "other"
                    val branch = node.branches[key] ?: node.branches["other"]
                    if (branch != null) {
                        out.append(evaluateNodes(branch, values, locale, pluralNumber))
                    }
                }
            }
        }
        return out.toString()
    }

    private fun toFiniteDouble(raw: Any?): Double? = when (raw) {
        null -> null
        is Number -> raw.toDouble().takeIf { it.isFinite() }
        is String -> if (raw.isBlank()) null else raw.toDoubleOrNull()?.takeIf { it.isFinite() }
        else -> null
    }

    private fun formatArgValue(value: Any): String = when (value) {
        is Double -> if (value % 1.0 == 0.0 && value >= Long.MIN_VALUE && value <= Long.MAX_VALUE) {
            value.toLong().toString()
        } else {
            value.toString()
        }
        is Float -> if (value % 1.0f == 0.0f && value >= Long.MIN_VALUE && value <= Long.MAX_VALUE) {
            value.toLong().toString()
        } else {
            value.toString()
        }
        else -> value.toString()
    }

    private fun selectPluralCategory(number: Double, locale: String): String {
        return runCatching {
            val tagLocale = Locale.forLanguageTag(locale)
            val rules = PluralRules.forLocale(tagLocale)
            rules.select(number)
        }.getOrElse {
            runCatching {
                PluralRules.forLocale(Locale.ENGLISH).select(number)
            }.getOrElse {
                if (number == 1.0) "one" else "other"
            }
        }
    }

    private fun formatNumber(number: Double, locale: String): String {
        val tagLocale = Locale.forLanguageTag(locale)
        val nf = NumberFormat.getInstance(tagLocale)
        return if (number % 1.0 == 0.0 && number >= Long.MIN_VALUE && number <= Long.MAX_VALUE) {
            nf.format(number.toLong())
        } else {
            nf.format(number)
        }
    }
}
