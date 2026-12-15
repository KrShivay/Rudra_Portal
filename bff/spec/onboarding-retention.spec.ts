import { describe, expect, it, vi } from "vitest";
import {
  requestContextCutoff,
  retainOnboardingRequestContext,
} from "../src/modules/onboarding/retention.js";

describe("onboarding request context retention", () => {
  it.each([
    ["2026-12-03T08:30:00.000Z", "2026-11-03T08:30:00.000Z"],
    ["2026-01-15T08:30:00.000Z", "2025-12-15T08:30:00.000Z"],
    ["2026-03-31T08:30:00.000Z", "2026-02-28T08:30:00.000Z"],
    ["2024-03-31T08:30:00.000Z", "2024-02-29T08:30:00.000Z"],
  ])("subtracts one calendar month in UTC from %s", (input, expected) => {
    const now = new Date(input);
    expect(requestContextCutoff(now).toISOString()).toBe(expected);
    expect(now.toISOString()).toBe(input);
  });

  it("stops at a short batch and returns the total marked", async () => {
    const markExpiredRequestContext = vi.fn().mockResolvedValueOnce(1000).mockResolvedValueOnce(7);
    const now = new Date("2026-12-03T08:30:00Z");

    expect(await retainOnboardingRequestContext({ markExpiredRequestContext }, now)).toBe(1007);
    expect(markExpiredRequestContext.mock.calls).toEqual([
      [new Date("2026-11-03T08:30:00Z"), 1000],
      [new Date("2026-11-03T08:30:00Z"), 1000],
    ]);
  });

  it("caps a run at 50 full batches", async () => {
    const markExpiredRequestContext = vi.fn().mockResolvedValue(1000);

    expect(await retainOnboardingRequestContext({ markExpiredRequestContext })).toBe(50_000);
    expect(markExpiredRequestContext).toHaveBeenCalledTimes(50);
  });
});
