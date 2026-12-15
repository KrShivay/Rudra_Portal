import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  applyTransforms,
  buildPayload,
  evaluateCondition,
  evaluateSuccess,
  readPath,
  resolveNext,
  validateField,
  validateStep,
} from "@rd/server-kit/sdk-config-eval";
import {
  contrastIssues,
  portableRegexProblem,
  resolveBrandColors,
  type BrandColorRoles,
  type BrandConfig,
  type Condition,
  type FieldTransform,
  type FormField,
  type JourneyConfig,
  type JourneyStep,
  type SubmitTarget,
  type ValidationRule,
} from "@rd/server-kit/sdk-config";

const __dirname = dirname(fileURLToPath(import.meta.url));
const vectorsPath = resolve(__dirname, "../../../contracts/sdk-config/validation-vectors.json");
const vectors = JSON.parse(readFileSync(vectorsPath, "utf8")) as {
  version: number;
  cases: Array<{
    id: string;
    kind:
      | "condition"
      | "rule"
      | "field"
      | "step"
      | "transform"
      | "payload"
      | "navigation"
      | "success"
      | "path"
      | "brandResolve"
      | "brandContrast"
      | "portableRegex";
    input: Record<string, unknown>;
    expected: unknown;
  }>;
};

describe("sdk-config validation-vectors.json", () => {
  it("contains at least 150 test cases", () => {
    expect(vectors.version).toBe(1);
    expect(vectors.cases.length).toBeGreaterThanOrEqual(150);
  });

  it.each(vectors.cases)("$id ($kind)", ({ kind, input, expected }) => {
    switch (kind) {
      case "condition":
        expect(
          evaluateCondition(input.condition as Condition, input.values as Record<string, unknown>),
        ).toEqual(expected);
        break;
      case "rule": {
        const syntheticField: FormField = {
          key: "v",
          type: "text",
          label: { key: "v.l", en: "V" },
          required: (input.rule as ValidationRule).type === "required",
          rules: [input.rule as ValidationRule],
        };
        const result = validateField(syntheticField, input.value, {
          now: input.now as string,
          timeZone: input.timeZone as string,
          values: (input.values as Record<string, unknown> | undefined) ?? {},
        });
        expect(result).toEqual(expected);
        break;
      }
      case "field":
        expect(
          validateField(input.field as FormField, input.value, {
            now: input.now as string,
            timeZone: input.timeZone as string,
            values: (input.values as Record<string, unknown> | undefined) ?? {},
          }),
        ).toEqual(expected);
        break;
      case "step":
        expect(
          validateStep(input.step as JourneyStep, input.values as Record<string, unknown>, {
            now: input.now as string,
            timeZone: input.timeZone as string,
          }),
        ).toEqual(expected);
        break;
      case "transform":
        expect(
          applyTransforms(input.value, input.transforms as FieldTransform[], {
            now: input.now as string | undefined,
            timeZone: input.timeZone as string | undefined,
          }),
        ).toEqual(expected);
        break;
      case "payload":
        expect(
          buildPayload(
            input.journey as JourneyConfig,
            input.targetId as string,
            input.values as Record<string, unknown>,
            {
              now: input.now as string | undefined,
              timeZone: input.timeZone as string | undefined,
            },
          ),
        ).toEqual(expected);
        break;
      case "navigation":
        expect(
          resolveNext(input.step as JourneyStep, input.values as Record<string, unknown>),
        ).toEqual(expected);
        break;
      case "success":
        expect(
          evaluateSuccess(input.target as SubmitTarget, input.httpStatus as number, input.body),
        ).toEqual(expected);
        break;
      case "path": {
        const res = readPath(input.obj, input.path as string);
        expect(res ?? null).toEqual(expected);
        break;
      }
      case "brandResolve": {
        const colors = resolveBrandColors(
          input.brand as BrandConfig,
          input.mode as "light" | "dark",
        );
        expect(colors[input.role as keyof BrandColorRoles]).toEqual(expected);
        break;
      }
      case "brandContrast": {
        const errors = contrastIssues(input.brand as BrandConfig).filter(
          (i) => i.severity === "error",
        );
        expect({ errorCount: errors.length }).toEqual(expected);
        break;
      }
      case "portableRegex":
        expect({ valid: portableRegexProblem(input.pattern as string) === null }).toEqual(expected);
        break;
    }
  });
});
