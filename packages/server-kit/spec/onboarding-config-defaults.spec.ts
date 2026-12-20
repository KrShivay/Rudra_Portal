import { expect, it } from "vitest";
import { onboardingConfigSchema } from "../src/onboarding-config.js";
import { defaultOnboardingConfig, withDefaultFields } from "../src/onboarding-config-server.js";

it("fills field keys a stored config predates so it parses under the current schema", () => {
  const stored = structuredClone(defaultOnboardingConfig);
  stored.fields["address.line1"].maxLength = 120;
  delete (stored.fields as Partial<typeof stored.fields>)["address.city"];
  expect(onboardingConfigSchema.safeParse(stored).success).toBe(false);

  const upgraded = withDefaultFields(stored);
  expect(onboardingConfigSchema.safeParse(upgraded).success).toBe(true);
  expect(upgraded.fields["address.city"]).toEqual(defaultOnboardingConfig.fields["address.city"]);
  expect(upgraded.fields["address.line1"].maxLength).toBe(120);
});

it("leaves bodies without fields unchanged", () => {
  expect(withDefaultFields(null)).toBeNull();
  expect(withDefaultFields({ steps: [] })).toEqual({ steps: [] });
});
