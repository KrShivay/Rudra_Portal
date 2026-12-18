import { act, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { setLanguage } from "@rd/ui";
import { FilterToggle, reportColumns } from "../src";
import { historyMessages } from "../src/i18n";
import { kindLabels } from "../src/labels";
import { displayValue } from "../src/reportValues";
import type { ReportRow } from "../src/reportColumns";

afterEach(() => act(() => setLanguage("en")));

it("renders Hindi text in components once the Hindi pack has loaded", async () => {
  render(<FilterToggle expanded={false} controls="filters" onToggle={() => undefined} />);
  expect(screen.getByRole("button", { name: "Filter" })).toBeVisible();
  act(() => setLanguage("hi"));
  expect(await screen.findByRole("button", { name: "फ़िल्टर" })).toBeVisible();
  act(() => setLanguage("en"));
  expect(screen.getByRole("button", { name: "Filter" })).toBeVisible();
});

it("returns Hindi labels from helpers given the Hindi messages", async () => {
  await historyMessages.load();
  const hi = historyMessages.get("hi");
  expect(reportColumns("recharge", hi).map(({ label }) => label)).toContain("लेन-देन आईडी");
  expect(reportColumns("recharge")[0]?.label).toBe("Date & time (IST)");
  expect(kindLabels(hi).prepaid).toBe("प्रीपेड");
  const row = { kind: "prepaid", state: "success" } as ReportRow;
  const column = reportColumns("recharge", hi).find(({ key }) => key === "kind")!;
  expect(displayValue(column, row, hi)).toBe("प्रीपेड");
  expect(displayValue({ key: "state", label: hi.status, format: "text" }, row, hi)).toBe("सफल");
});
