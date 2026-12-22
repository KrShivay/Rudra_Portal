import { expect, it } from "vitest";
import { onboardingConfigSchema } from "../src/onboarding-config.js";
import { defaultOnboardingConfig, withDefaultFields } from "../src/onboarding-config-server.js";

it("fills what a stored config predates so it parses, keeping new fields optional", () => {
  const stored: Record<string, unknown> & { fields: Record<string, unknown> } =
    structuredClone(defaultOnboardingConfig);
  (stored.fields["address.line1"] as { maxLength?: number }).maxLength = 120;
  delete stored.fields["address.city"];
  delete stored.fields["business.areaType"];
  delete stored.documents;
  expect(onboardingConfigSchema.safeParse(stored).success).toBe(false);

  const upgraded = withDefaultFields(stored) as typeof defaultOnboardingConfig;
  expect(onboardingConfigSchema.safeParse(upgraded).success).toBe(true);
  expect(upgraded.fields["address.city"]).toEqual(defaultOnboardingConfig.fields["address.city"]);
  // The stored version never collected area type, so it stays optional.
  expect(defaultOnboardingConfig.fields["business.areaType"].required).toBe(true);
  expect(upgraded.fields["business.areaType"]).toEqual({
    ...defaultOnboardingConfig.fields["business.areaType"],
    required: false,
  });
  expect(upgraded.documents).toEqual(defaultOnboardingConfig.documents);
  expect(upgraded.fields["address.line1"].maxLength).toBe(120);
});

it("leaves bodies without fields unchanged", () => {
  expect(withDefaultFields(null)).toBeNull();
  expect(withDefaultFields({ steps: [] })).toEqual({ steps: [] });
});

it("provides distinct valid PNG exampleImage assets for all businessProofSubtypes", () => {
  const subtypes = defaultOnboardingConfig.documents?.businessProofSubtypes ?? [];
  expect(subtypes).toHaveLength(6);
  const uris = subtypes.map((s) => s.exampleImage ?? "");
  expect(new Set(uris).size).toBe(6);
  for (const uri of uris) {
    expect(uri.startsWith("data:image/png;base64,")).toBe(true);
    expect(uri.length).toBeLessThanOrEqual(16_384);
    const bytes = Buffer.from(uri.slice("data:image/png;base64,".length), "base64");
    expect(bytes.length).toBeGreaterThan(500);
    expect(bytes.subarray(0, 8)).toEqual(
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    );
  }
});
