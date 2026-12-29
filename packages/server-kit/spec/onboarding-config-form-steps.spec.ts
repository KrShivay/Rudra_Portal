import { describe, expect, it } from "vitest";
import {
  convertOnboardingConfigToFormSteps,
  migrateOnboardingConfigToV2,
  onboardingConfigSchema,
} from "../src/onboarding-config.js";
import { defaultOnboardingConfig } from "../src/onboarding-config-server.js";
import { formStepSchema } from "../src/sdk-config.js";

describe("onboarding-config formSteps", () => {
  it("converts defaultOnboardingConfig into valid sdk-config form steps", () => {
    const formSteps = convertOnboardingConfigToFormSteps(defaultOnboardingConfig);
    expect(Object.keys(formSteps).sort()).toEqual(["address", "bank", "business", "personal"]);
    for (const step of Object.values(formSteps)) {
      expect(() => formStepSchema.parse(step)).not.toThrow();
    }
    expect(
      formSteps.personal?.pages[0]?.fields.some((f) => f.key === "dob" && f.type === "date"),
    ).toBe(true);
    expect(
      formSteps.address?.pages[0]?.fields.some((f) => f.key === "pincode" && f.type === "pincode"),
    ).toBe(true);
    expect(
      formSteps.bank?.pages[0]?.fields.some(
        (f) => f.key === "accountNumber" && f.sensitive === true,
      ),
    ).toBe(true);
  });

  it("upgrades non-destructively to schemaVersion 2 keeping fields intact", () => {
    const migrated = migrateOnboardingConfigToV2(defaultOnboardingConfig);
    expect(migrated.schemaVersion).toBe(2);
    expect(migrated.fields).toEqual(defaultOnboardingConfig.fields);
    expect(migrated.formSteps).toBeDefined();
    expect(() => onboardingConfigSchema.parse(migrated)).not.toThrow();
  });

  it("rejects schemaVersion 2 when any formStep is missing or mismatched", () => {
    const migrated = migrateOnboardingConfigToV2(defaultOnboardingConfig);
    const missingBank = {
      ...migrated,
      formSteps: { ...migrated.formSteps, bank: undefined },
    };
    expect(() => onboardingConfigSchema.parse(missingBank)).toThrow();

    const wrongId = {
      ...migrated,
      formSteps: {
        ...migrated.formSteps,
        personal: { ...migrated.formSteps!.personal!, id: "wrong" },
      },
    };
    expect(() => onboardingConfigSchema.parse(wrongId)).toThrow();
  });
});
