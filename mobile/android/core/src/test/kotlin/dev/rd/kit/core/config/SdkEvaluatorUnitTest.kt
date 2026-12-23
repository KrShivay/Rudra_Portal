package dev.rd.kit.core.config

import dev.rd.kit.ui.theme.KitColors
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.time.Instant
import java.time.ZoneId

class SdkEvaluatorUnitTest {
    @Test
    fun portableRegexRejectsNonPortableConstructs() {
        val rejected = listOf(
            "\\p{L}+",
            "\\P{N}+",
            "\\u{1F600}",
            "(?<name>abc)\\k<name>",
            "(a)\\1",
            "(?<=foo)bar",
            "(?<!foo)bar",
            "(?<named>abc)",
            "(?i)abc",
            "(a+)+",
            "a**",
            "a[b[c]",
        )
        for (pattern in rejected) {
            assertNotNull("Expected rejection for: $pattern", SdkEvaluator.portableRegexProblem(pattern))
            assertThrows(IllegalArgumentException::class.java) {
                SdkEvaluator.compilePortableRegex(pattern)
            }
        }

        val accepted = listOf(
            "^[A-Z]{5}[0-9]{4}[A-Z]$",
            "^(?:foo|bar)[0-9]+$",
            "^(?=.*[A-Z])(?=.*\\d)[A-Za-z\\d]{8,}$",
            "[0-9a-zA-Z_-]+",
        )
        for (pattern in accepted) {
            assertNull("Expected acceptance for: $pattern", SdkEvaluator.portableRegexProblem(pattern))
            SdkEvaluator.compilePortableRegex(pattern)
        }
    }

    @Test
    fun timezoneEdgesBetweenIstAndUtc() {
        // 18:30Z on June 15 == 00:00 on June 16 in Asia/Kolkata (+05:30)
        // 18:29Z on June 15 == 23:59 on June 15 in Asia/Kolkata (+05:30)
        val beforeMidnightIst = Instant.parse("2026-06-15T18:29:00Z")
        val atMidnightIst = Instant.parse("2026-06-15T18:30:00Z")

        val ist = ZoneId.of("Asia/Kolkata")
        val utc = ZoneId.of("UTC")

        assertEquals("2026-06-15", SdkEvaluator.resolveDateBound("today", SdkEvalContext(beforeMidnightIst, ist)))
        assertEquals("2026-06-16", SdkEvaluator.resolveDateBound("today", SdkEvalContext(atMidnightIst, ist)))
        assertEquals("2026-06-15", SdkEvaluator.resolveDateBound("today", SdkEvalContext(atMidnightIst, utc)))

        // Month & leap-year clamping
        val jan31 = Instant.parse("2024-01-31T10:00:00Z")
        assertEquals("2024-02-29", SdkEvaluator.resolveDateBound("+1m", SdkEvalContext(jan31, utc)))
        val leapDay = Instant.parse("2024-02-29T10:00:00Z")
        assertEquals("2025-02-28", SdkEvaluator.resolveDateBound("+1y", SdkEvalContext(leapDay, utc)))

        // timeNotPastIfToday at 23:59 IST vs 18:29 UTC
        val rule = ValidationRule.TimeNotPastIfToday("d", TextRef("t.past", "Past"))
        val field = FormField(key = "t", type = FieldType.TIME, label = TextRef("t.l", "T"), rules = listOf(rule))
        val errsIst = SdkEvaluator.validateField(
            field,
            "23:58",
            SdkEvalContext(beforeMidnightIst, ist, mapOf("d" to "2026-06-15")),
        )
        assertEquals(listOf("t.past"), errsIst)

        val okIst = SdkEvaluator.validateField(
            field,
            "23:59",
            SdkEvalContext(beforeMidnightIst, ist, mapOf("d" to "2026-06-15")),
        )
        assertTrue(okIst.isEmpty())

        // timeNotFutureIfToday is the opposite: 23:59 IST is "now", 23:58 passes, 23:59 is not after now
        val futureRule = ValidationRule.TimeNotFutureIfToday("d", TextRef("t.future", "Future"))
        val futureField = FormField(key = "t", type = FieldType.TIME, label = TextRef("t.l", "T"), rules = listOf(futureRule))
        val today = SdkEvalContext(beforeMidnightIst, ist, mapOf("d" to "2026-06-15"))
        assertTrue(SdkEvaluator.validateField(futureField, "23:59", today).isEmpty())
        assertTrue(SdkEvaluator.validateField(futureField, "08:00", today).isEmpty())
        assertEquals(
            listOf("t.future"),
            SdkEvaluator.validateField(
                futureField,
                "23:59",
                SdkEvalContext(beforeMidnightIst.minusSeconds(120), ist, mapOf("d" to "2026-06-15")),
            ),
        )
        assertTrue(
            SdkEvaluator.validateField(
                futureField,
                "23:59",
                SdkEvalContext(beforeMidnightIst.minusSeconds(120), ist, mapOf("d" to "2026-06-14")),
            ).isEmpty(),
        )
    }

    @Test
    fun tolerantReaderParsesUnknownFieldTypesStepKindsAndKeys() {
        val json = """
        {
          "kind": "journey",
          "schemaVersion": 1,
          "futureTopKey": { "nested": true },
          "id": "j1",
          "version": 1,
          "minSdkVersion": "1.0.0",
          "title": { "key": "j.t", "en": "J", "futureTextProp": 1 },
          "entry": { "title": { "key": "e.t", "en": "E" }, "purpose": { "key": "e.p", "en": "P" } },
          "allowedOrigins": [],
          "offline": { "drafts": false, "queue": false, "maxAgeHours": 1 },
          "submitTargets": {},
          "startStep": "s1",
          "steps": [
            {
              "id": "s1",
              "kind": "form",
              "title": { "key": "s1.t", "en": "S1" },
              "pages": [
                {
                  "id": "p1",
                  "fields": [
                    {
                      "key": "f1",
                      "type": "futureWidget",
                      "required": false,
                      "label": { "key": "f1.l", "en": "F1" },
                      "rules": [{ "type": "futureRule", "message": { "key": "r.k", "en": "R" } }]
                    }
                  ]
                }
              ],
              "next": "s2"
            },
            {
              "id": "s2",
              "kind": "futureStepKind",
              "someNewField": [1, 2, 3]
            }
          ]
        }
        """.trimIndent()

        val parsed = SdkConfigJson.decodeFromString(SdkConfig.serializer(), json) as JourneyConfig
        val form = parsed.steps[0] as FormStep
        assertEquals(FieldType.UNSUPPORTED, form.pages[0].fields[0].type)
        assertTrue(form.pages[0].fields[0].rules!![0] is ValidationRule.Unsupported)
        val unknownStep = parsed.steps[1] as UnsupportedStep
        assertEquals("s2", unknownStep.id)
        assertEquals("futureStepKind", unknownStep.kind)
    }

    @Test
    fun brandDefaultResolvesToKitColorsGraphiteEmerald() {
        val file = File(ContractTestSupport.samplesDir(), "brand-default.json")
        val brand = SdkConfigJson.decodeFromString(SdkConfig.serializer(), file.readText()) as BrandConfig
        assertEquals(KitColors.GraphiteEmeraldLight, BrandResolver.resolveBrandColors(brand, dark = false))
        assertEquals(KitColors.GraphiteEmeraldDark, BrandResolver.resolveBrandColors(brand, dark = true))
    }
}
