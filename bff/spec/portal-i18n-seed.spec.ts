import { describe, expect, it } from "vitest";
import { buildPortalSeedFromCatalogues } from "../scripts/generate-portal-i18n-seed.js";
import { PORTAL_SEED_EN, PORTAL_SEED_HI } from "../src/modules/sdk/i18n/portal-seed.js";
import {
  buildAllSeedPacks,
  SEED_CHROME_EN,
  SEED_CHROME_HI,
} from "../src/modules/sdk/i18n/seed.js";

const EXPECTED_ATTENDANCE_KEYS = [
  "sdk.attendance.error.mocked",
  "sdk.attendance.error.outsideGeofence",
  "sdk.attendance.error.locationStale",
  "sdk.attendance.error.retakeSelfie",
  "sdk.attendance.freshLocation",
  "sdk.attendance.retakeSelfie",
  "sdk.attendance.recorded",
  "sdk.attendance.alreadyRecorded",
  "sdk.attendance.atTime",
  "sdk.attendance.doneTitle",
  "sdk.attendance.doneToday",
  "sdk.attendance.checkInTime",
  "sdk.attendance.checkOutTime",
  "sdk.attendance.done",
] as const;

describe("Portal i18n seed parity and attendance chrome keys", () => {
  it("matches bundled ui, platform, history, and shell.chrome catalogues exactly", async () => {
    const generated = await buildPortalSeedFromCatalogues();
    expect(PORTAL_SEED_EN).toEqual(generated.en);
    expect(PORTAL_SEED_HI).toEqual(generated.hi);
    expect(Object.keys(PORTAL_SEED_EN).length).toBeGreaterThan(300);
  });

  it("includes portal en and hi packs in buildAllSeedPacks()", () => {
    const packs = buildAllSeedPacks();
    const portalEn = packs.find((p) => p.namespace === "portal" && p.locale === "en");
    const portalHi = packs.find((p) => p.namespace === "portal" && p.locale === "hi");
    expect(portalEn?.body).toEqual(PORTAL_SEED_EN);
    expect(portalHi?.body).toEqual(PORTAL_SEED_HI);
  });

  it("includes all sdk.attendance.* keys in both en and hi sdk.chrome packs", () => {
    for (const key of EXPECTED_ATTENDANCE_KEYS) {
      expect(SEED_CHROME_EN[key], `missing EN key ${key}`).toBeTruthy();
      expect(SEED_CHROME_HI[key], `missing HI key ${key}`).toBeTruthy();
    }
    expect(SEED_CHROME_HI["sdk.attendance.atTime"]).toBe("{time} पर");
  });
});
