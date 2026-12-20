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
