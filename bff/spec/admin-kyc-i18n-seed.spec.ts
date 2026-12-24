import { describe, expect, it } from "vitest";
import { buildAdminKycSeedFromCatalogues } from "../scripts/generate-admin-kyc-i18n-seed.js";
import {
  ADMIN_SEED_EN,
  ADMIN_SEED_HI,
  KYC_SEED_EN,
  KYC_SEED_HI,
} from "../src/modules/sdk/i18n/admin-kyc-seed.js";
import { buildAllSeedPacks } from "../src/modules/sdk/i18n/seed.js";

describe("Admin and KYC i18n seed parity", () => {
  it("matches bundled admin-web and kyc-web catalogues exactly", async () => {
    const generated = await buildAdminKycSeedFromCatalogues();
    expect(ADMIN_SEED_EN).toEqual(generated.admin.en);
    expect(ADMIN_SEED_HI).toEqual(generated.admin.hi);
    expect(KYC_SEED_EN).toEqual(generated.kyc.en);
    expect(KYC_SEED_HI).toEqual(generated.kyc.hi);
    expect(Object.keys(ADMIN_SEED_EN).length).toBeGreaterThan(500);
    expect(Object.keys(KYC_SEED_EN).length).toBeGreaterThan(30);
  });

  it("includes admin and kyc en/hi packs in buildAllSeedPacks()", () => {
    const packs = buildAllSeedPacks();
    expect(packs.find((p) => p.namespace === "admin" && p.locale === "en")?.body).toEqual(
      ADMIN_SEED_EN,
    );
    expect(packs.find((p) => p.namespace === "admin" && p.locale === "hi")?.body).toEqual(
      ADMIN_SEED_HI,
    );
    expect(packs.find((p) => p.namespace === "kyc" && p.locale === "en")?.body).toEqual(
      KYC_SEED_EN,
    );
    expect(packs.find((p) => p.namespace === "kyc" && p.locale === "hi")?.body).toEqual(
      KYC_SEED_HI,
    );
  });
});
