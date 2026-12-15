import { describe, expect, it } from "vitest";
import {
  applyTransforms,
  buildPayload,
  evaluateCondition,
  evaluateSuccess,
  readPath,
  resolveDateBound,
  resolveNext,
  validateField,
  validateStep,
} from "@rd/server-kit/sdk-config-eval";
import type {
  FormField,
  JourneyConfig,
  JourneyStep,
  SubmitTarget,
} from "@rd/server-kit/sdk-config";

const ctx = { now: "2026-12-11T18:29:00Z", timeZone: "Asia/Kolkata" };

describe("sdk-config-eval", () => {
  it("evaluates conditions with missing, empty, arrays, and numeric strings", () => {
    expect(evaluateCondition({ field: "x", op: "empty" }, {})).toBe(true);
    expect(evaluateCondition({ field: "x", op: "ne", value: "a" }, {})).toBe(true);
    expect(evaluateCondition({ field: "x", op: "in", value: ["B", "C"] }, { x: ["A", "B"] })).toBe(
      true,
    );
    expect(evaluateCondition({ field: "n", op: "eq", value: 42 }, { n: "42" })).toBe(true);
    expect(evaluateCondition({ field: "n", op: "gt", value: 40 }, { n: "42" })).toBe(true);
  });

  it("resolves relative dates in the injected timeZone", () => {
    expect(resolveDateBound("today", { now: "2026-12-11T19:00:00Z", timeZone: "UTC" })).toBe(
      "2026-12-11",
    );
    expect(
      resolveDateBound("today", { now: "2026-12-11T19:00:00Z", timeZone: "Asia/Kolkata" }),
    ).toBe("2026-12-12");
    expect(resolveDateBound("+1y", { now: "2024-02-29T10:00:00Z", timeZone: "UTC" })).toBe(
      "2025-02-28",
    );
  });

  it("validates fields and skips hidden/optional-empty fields", () => {
    const field: FormField = {
      key: "compName",
      type: "text",
      label: { key: "f.cn", en: "Competitor" },
      required: true,
      visibleIf: { field: "comp", op: "eq", value: "yes" },
      rules: [{ type: "minLength", min: 3, message: { key: "err.min3", en: "Min 3" } }],
    };
    expect(validateField(field, "", { ...ctx, values: { comp: "no" } })).toEqual([]);
    expect(validateField(field, "", { ...ctx, values: { comp: "yes" } })).toEqual([
      "sdk.validation.required",
    ]);
  });

  it("validates steps and resolves conditional next", () => {
    const step: JourneyStep = {
      id: "f1",
      kind: "form",
      title: { key: "s.t", en: "Form" },
      pages: [
        {
          id: "p1",
          fields: [
            {
              key: "isSubmit",
              type: "radio",
              label: { key: "f.is", en: "Submit?" },
              required: true,
            },
          ],
        },
      ],
      next: [
        { when: { field: "isSubmit", op: "eq", value: "yes" }, goto: "submit" },
        { goto: "schedule" },
      ],
    };
    expect(validateStep(step, { isSubmit: "yes" }, ctx)).toEqual({});
    expect(resolveNext(step, { isSubmit: "yes" })).toBe("submit");
    expect(resolveNext(step, { isSubmit: "no" })).toBe("schedule");
  });

  it("builds payloads dropping hidden fields, keeping sensitive, applying transforms and staticFields", () => {
    const journey: JourneyConfig = {
      kind: "journey",
      schemaVersion: 1,
      id: "j1",
      version: 1,
      minSdkVersion: "1.0.0",
      title: { key: "j.t", en: "J" },
      entry: { title: { key: "e.t", en: "E" }, purpose: { key: "e.p", en: "P" } },
      allowedOrigins: [],
      offline: { drafts: false, queue: false, maxAgeHours: 1 },
      submitTargets: {
        t1: {
          endpoint: "bff:/sdk/forms/v1/submissions/j1",
          method: "POST",
          body: "json",
          staticFields: { isSchedule: "Y" },
          transforms: { serviceInterested: [{ type: "wrapArray" }] },
          success: { httpStatus: "2xx" },
        },
      },
      startStep: "f1",
      steps: [
        {
          id: "f1",
          kind: "form",
          title: { key: "f.t", en: "F" },
          pages: [
            {
              id: "p1",
              fields: [
                {
                  key: "svc",
                  payloadKey: "serviceInterested",
                  type: "text",
                  label: { key: "l.1", en: "L1" },
                },
                { key: "pan", type: "pan", label: { key: "l.2", en: "PAN" }, sensitive: true },
                {
                  key: "hidden",
                  type: "text",
                  label: { key: "l.3", en: "H" },
                  visibleIf: { field: "svc", op: "eq", value: "no" },
                },
              ],
            },
          ],
          next: "s1",
        },
        { id: "s1", kind: "submit", title: { key: "s.t", en: "S" }, targetId: "t1", next: "r1" },
        {
          id: "r1",
          kind: "result",
          title: { key: "r.t", en: "R" },
          messageSource: "defaultOnly",
          defaultMessage: { key: "r.m", en: "Done" },
          actions: [{ label: { key: "r.d", en: "Done" }, kind: "done" }],
        },
      ],
    };

    expect(
      buildPayload(journey, "t1", { svc: "yes", pan: "ABCDE1234F", hidden: "dropMe" }, ctx),
    ).toEqual({
      serviceInterested: ["yes"],
      pan: "ABCDE1234F",
      isSchedule: "Y",
    });
  });

  it("reads dot paths and evaluates success & sessionExpired", () => {
    expect(readPath({ a: { b: [{ c: 99 }] } }, "a.b[0].c")).toBe(99);
    const target: SubmitTarget = {
      endpoint: "https://example.test/submit",
      method: "POST",
      body: "json",
      success: { httpStatus: "2xx", jsonPath: "responseCode", equals: "200" },
      messagePath: "responseMessage",
      sessionExpired: { httpStatus: [302, 401], htmlBody: true },
    };
    expect(evaluateSuccess(target, 200, { responseCode: "200", responseMessage: "OK" }).ok).toBe(
      true,
    );
    expect(evaluateSuccess(target, 302, "<html>SSO</html>").sessionExpired).toBe(true);
    expect(applyTransforms("  hi ", [{ type: "trim" }, { type: "upper" }])).toBe("HI");
  });
});
