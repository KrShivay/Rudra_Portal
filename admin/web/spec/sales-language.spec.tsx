import { PERMISSION_CATALOGUE } from "@rd/server-kit/permissions";
import { act, renderHook } from "@testing-library/react";
import { setLanguage } from "@rd/ui";
import { expect, it } from "vitest";
import { attendanceMessages } from "../src/attendance/messages";
import { permissionLabelsHindi } from "../src/roles/messages";
import { useSalesMessages } from "../src/sales/common";
import { salesErrorsHindi, salesHindi, salesMessages } from "../src/sales/messages";

function checkTranslation(en: unknown, hi: unknown, path: string) {
  expect(typeof hi, path).toBe(typeof en);
  if (typeof en === "object" && en) {
    const translated = hi as Record<string, unknown>;
    expect(Object.keys(translated).sort(), path).toEqual(Object.keys(en).sort());
    for (const [key, value] of Object.entries(en)) {
      checkTranslation(value, translated[key], path + "." + key);
    }
  } else if (en !== "—") {
    const text = typeof hi === "function" ? hi(1, 2, 3, 4) : hi;
    expect(text, path).toMatch(/[अ-ह]/);
  }
}

it("provides Hindi for every sales, import error and attendance message", () => {
  checkTranslation(salesMessages, salesHindi, "sales");
  checkTranslation(attendanceMessages.en, attendanceMessages.hi, "attendance");
  for (const [code, message] of Object.entries(salesErrorsHindi)) {
    expect(message, code).toMatch(/[अ-ह]/);
  }
});

it("covers the permission catalogue with Hindi labels", () => {
  const keys = PERMISSION_CATALOGUE.map(({ labelKey }) => labelKey);
  expect(keys.length).toBeGreaterThan(0);
  expect(Object.keys(permissionLabelsHindi).sort()).toEqual(keys.sort());
  for (const key of keys) expect(permissionLabelsHindi[key], key).toMatch(/[अ-ह]/);
});

it("switches sales labels, field errors and lead lists with the admin language", () => {
  const { result } = renderHook(useSalesMessages);
  const list = { labelEn: "Type", labelHi: "प्रकार" };
  expect(result.current.optionLabel(list)).toBe("Type");
  try {
    act(() => setLanguage("hi"));
    expect(result.current.employees).toBe("कर्मचारी");
    expect(result.current.fieldMessage("FIELD_REQUIRED")).toBe("यह जानकारी भरें।");
    expect(result.current.optionLabel(list)).toBe("प्रकार");
    expect(result.current.optionLabel({ ...list, labelHi: "" })).toBe("Type");
  } finally {
    act(() => setLanguage("en"));
  }
});
