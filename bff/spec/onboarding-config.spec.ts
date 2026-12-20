import { describe, expect, it } from "vitest";
import type { OnboardingApplication } from "../src/core/contract/onboarding.js";
import {
  CORE_REQUIRED_FIELD_KEYS,
  hasNestedQuantifiers,
  onboardingConfigSchema,
  TOGGLEABLE_STEP_IDS,
  type OnboardingConfig,
} from "../src/modules/onboarding/config-schema.js";
import { validateSectionWithConfig } from "../src/modules/onboarding/config-validation.js";
import { defaultOnboardingConfig } from "../src/modules/onboarding/default-config.js";
import { flow } from "../src/modules/onboarding/flow.js";

function cloneConfig(): OnboardingConfig {
  return structuredClone(defaultOnboardingConfig);
}

function freshApp(agentType: "agent" | "distributor" = "agent"): OnboardingApplication {
  return {
    applicationId: "00000000-0000-4000-8000-000000000001",
    agentId: "00000000-0000-4000-8000-000000000002",
    version: 1,
    status: "draft",
    agentType,
    locale: "en",
    mobile: "9990000001",
    panMasked: "XXXXXX123A",
    sourceReviewId: null,
    reviewId: null,
    reviewStatus: null,
    sections: {},
    documents: [],
    corrections: [],
    correctedSections: [],
    panCheck: null,
    aadhaarOtp: null,
    aadhaar: null,
    wallet: null,
    gstinCheck: null,
    bankCheck: null,
    bankOcr: null,
    agreementConsent: null,
    agreement: null,
    esign: null,
  };
}

describe("onboardingConfigSchema", () => {
  it("accepts the default seed config", () => {
    expect(onboardingConfigSchema.safeParse(defaultOnboardingConfig).success).toBe(true);
    expect(TOGGLEABLE_STEP_IDS).toEqual(["email"]);
  });

  it("rejects unknown or duplicate step ids", () => {
    const unknown = cloneConfig();
    (unknown.steps as Array<{ id: string; enabled: boolean }>).splice(4, 0, {
      id: "unknown_step",
      enabled: true,
    });
    expect(onboardingConfigSchema.safeParse(unknown).success).toBe(false);

    const dup = cloneConfig();
    dup.steps.splice(5, 0, { id: "email", enabled: true });
    expect(onboardingConfigSchema.safeParse(dup).success).toBe(false);
  });

  it("rejects disabling or reordering fixed entry steps and tail steps", () => {
    const disabledEntry = cloneConfig();
    disabledEntry.steps[0]!.enabled = false;
    expect(onboardingConfigSchema.safeParse(disabledEntry).success).toBe(false);

    const reorderedEntry = cloneConfig();
    [reorderedEntry.steps[0], reorderedEntry.steps[1]] = [
      reorderedEntry.steps[1]!,
      reorderedEntry.steps[0]!,
    ];
    expect(onboardingConfigSchema.safeParse(reorderedEntry).success).toBe(false);

    const disabledTail = cloneConfig();
    disabledTail.steps[disabledTail.steps.length - 1]!.enabled = false;
    expect(onboardingConfigSchema.safeParse(disabledTail).success).toBe(false);

    const reorderedTail = cloneConfig();
    const n = reorderedTail.steps.length;
    [reorderedTail.steps[n - 2], reorderedTail.steps[n - 1]] = [
      reorderedTail.steps[n - 1]!,
      reorderedTail.steps[n - 2]!,
    ];
    expect(onboardingConfigSchema.safeParse(reorderedTail).success).toBe(false);
  });

  it("rejects disabling or conditioning Core-required steps while allowing toggleable email", () => {
    const disabledPan = cloneConfig();
    disabledPan.steps.find((s) => s.id === "pan")!.enabled = false;
    expect(onboardingConfigSchema.safeParse(disabledPan).success).toBe(false);

    const conditionedPersonal = cloneConfig();
    conditionedPersonal.steps.find((s) => s.id === "personal")!.when = {
      agentType: ["distributor"],
    };
    expect(onboardingConfigSchema.safeParse(conditionedPersonal).success).toBe(false);

    const disabledEmail = cloneConfig();
    disabledEmail.steps.find((s) => s.id === "email")!.enabled = false;
    expect(onboardingConfigSchema.safeParse(disabledEmail).success).toBe(true);

    const conditionedEmail = cloneConfig();
    conditionedEmail.steps.find((s) => s.id === "email")!.when = { agentType: ["distributor"] };
    expect(onboardingConfigSchema.safeParse(conditionedEmail).success).toBe(true);
  });

  it("rejects unknown field keys and making Core-required fields optional or hidden", () => {
    const unknownField = cloneConfig() as unknown as { fields: Record<string, unknown> };
    unknownField.fields["personal.extra"] = {
      visible: true,
      required: false,
      label: { en: "Extra", hi: "अतिरिक्त" },
    };
    expect(onboardingConfigSchema.safeParse(unknownField).success).toBe(false);

    for (const key of CORE_REQUIRED_FIELD_KEYS) {
      const optionalCore = cloneConfig();
      optionalCore.fields[key].required = false;
      expect(onboardingConfigSchema.safeParse(optionalCore).success).toBe(false);

      const hiddenCore = cloneConfig();
      hiddenCore.fields[key].visible = false;
      expect(onboardingConfigSchema.safeParse(hiddenCore).success).toBe(false);
    }
  });

  it("rejects invalid regexes and nested quantifiers while allowing safe patterns", () => {
    expect(hasNestedQuantifiers("^[1-9][0-9]{5}$")).toBe(false);
    expect(hasNestedQuantifiers("^[A-Za-z0-9]{5,6}$")).toBe(false);
    expect(hasNestedQuantifiers("^[a-z0-9]+(?:-[a-z0-9]+)?$")).toBe(false);
    expect(hasNestedQuantifiers("(a+)+")).toBe(true);
    expect(hasNestedQuantifiers("(a|b*)+")).toBe(true);
    expect(hasNestedQuantifiers("([0-9]+)*")).toBe(true);
    expect(hasNestedQuantifiers("a**")).toBe(true);

    const badRegex = cloneConfig();
    badRegex.fields["personal.religion"].pattern = "[unclosed";
    expect(onboardingConfigSchema.safeParse(badRegex).success).toBe(false);

    const redos = cloneConfig();
    redos.fields["personal.religion"].pattern = "^(a+)+$";
    expect(onboardingConfigSchema.safeParse(redos).success).toBe(false);
  });

  it("validates date, select, masked, Latin script, and deepLinks rules", () => {
    const ageOnText = cloneConfig();
    ageOnText.fields["personal.religion"].minAgeYears = 18;
    expect(onboardingConfigSchema.safeParse(ageOnText).success).toBe(false);

    const nonLatinEn = cloneConfig();
    nonLatinEn.fields["personal.religion"].label.en = "धर्म";
    expect(onboardingConfigSchema.safeParse(nonLatinEn).success).toBe(false);

    const badReveal = cloneConfig();
    badReveal.fields["bank.accountNumber"].revealSeconds = 31;
    expect(onboardingConfigSchema.safeParse(badReveal).success).toBe(false);

    const preOtpDeepLink = cloneConfig();
    preOtpDeepLink.deepLinks = { start: "mobile_otp" };
    expect(onboardingConfigSchema.safeParse(preOtpDeepLink).success).toBe(false);

    const postSubmitDeepLink = cloneConfig();
    postSubmitDeepLink.deepLinks = { done: "submitted" };
    expect(onboardingConfigSchema.safeParse(postSubmitDeepLink).success).toBe(false);

    const disabledDeepLink = cloneConfig();
    disabledDeepLink.steps.find((s) => s.id === "email")!.enabled = false;
    disabledDeepLink.deepLinks = { verifyEmail: "email" };
    expect(onboardingConfigSchema.safeParse(disabledDeepLink).success).toBe(false);
  });

  it("validates documents.requiredByAgentType and businessProofSubtypes", () => {
    const badType = cloneConfig() as unknown as {
      documents: { requiredByAgentType: { agent: string[] } };
    };
    badType.documents.requiredByAgentType.agent = ["pan_card", "not_a_doc_type"];
    expect(onboardingConfigSchema.safeParse(badType).success).toBe(false);

    const dupType = cloneConfig();
    dupType.documents.requiredByAgentType.agent = ["pan_card", "pan_card"];
    expect(onboardingConfigSchema.safeParse(dupType).success).toBe(false);

    const emptyTypes = cloneConfig();
    emptyTypes.documents.requiredByAgentType.distributor = [];
    expect(onboardingConfigSchema.safeParse(emptyTypes).success).toBe(false);

    const customTypes = cloneConfig();
    customTypes.documents.requiredByAgentType.agent = [
      "pan_card",
      "shop_photo",
      "business_goods_photo",
      "selfie_with_store",
      "bank_proof",
    ];
    expect(onboardingConfigSchema.safeParse(customTypes).success).toBe(true);
  });
});

describe("config-driven flow and section validation", () => {
  it("validates bank fields from the pinned config using flat body paths", () => {
    const valid = {
      accountType: "savings",
      accountNumber: "120000004561",
      ifsc: "FICT0000001",
      holderName: "Ravi Fictional",
    };
    const fieldErrors = (data: Record<string, unknown>, config = cloneConfig()) => {
      try {
        validateSectionWithConfig("bank", data, config);
      } catch (error) {
        return (error as { extras?: { fieldErrors?: unknown } }).extras?.fieldErrors;
      }
      return {};
    };

    expect(fieldErrors({ ...valid, accountNumber: "12A456" })).toMatchObject({
      accountNumber: "FIELD_FORMAT",
    });
    expect(fieldErrors({ ...valid, ifsc: "fict0000001" })).toMatchObject({
      ifsc: "FIELD_FORMAT",
    });
    expect(fieldErrors({ ...valid, holderName: "R".repeat(36) })).toMatchObject({
      holderName: { key: "FIELD_MAX_LENGTH", params: { max: 35 } },
    });
    expect(fieldErrors({ ...valid, accountNumber: "" })).toMatchObject({
      accountNumber: "FIELD_REQUIRED",
    });

    const looserPattern = cloneConfig();
    looserPattern.fields["bank.accountNumber"].pattern = "^[A-Z0-9]{5,18}$";
    expect(fieldErrors({ ...valid, accountNumber: "12A456" }, looserPattern)).toEqual({});
    expect(fieldErrors({ ...valid, accountNumber: "12A456" })).toMatchObject({
      accountNumber: "FIELD_FORMAT",
    });
  });

  it("skips disabled email step and applies when.agentType conditions in flow()", () => {
    const disabledEmail = cloneConfig();
    disabledEmail.steps.find((s) => s.id === "email")!.enabled = false;

    const agentState = flow(freshApp("agent"), null, disabledEmail);
    expect(agentState.currentStep).toBe("pan");
    expect(agentState.canVerifyEmail).toBe(false);
    expect(agentState.canCheckPan).toBe(true);

    const conditionalEmail = cloneConfig();
    conditionalEmail.steps.find((s) => s.id === "email")!.when = { agentType: ["distributor"] };
    expect(flow(freshApp("agent"), null, conditionalEmail).currentStep).toBe("pan");
    expect(flow(freshApp("distributor"), null, conditionalEmail).currentStep).toBe("email");
  });

  it("validates minAgeYears, options, and required flags from config", () => {
    const v2 = cloneConfig();
    v2.fields["personal.dob"].minAgeYears = 21;
    v2.fields["personal.education"].required = false;

    const twentyYearsOld = {
      name: "Sample Agent",
      dob: "2006-01-01",
      email: "agent@example.test",
    };

    expect(() =>
      validateSectionWithConfig("personal", twentyYearsOld, v2, new Date("2026-12-03T12:00:00Z")),
    ).toThrow(/The request does not match the expected schema/);

    const twentyTwoYearsOld = {
      name: "Sample Agent",
      dob: "2004-01-01",
      email: "agent@example.test",
    };
    expect(() =>
      validateSectionWithConfig(
        "personal",
        twentyTwoYearsOld,
        v2,
        new Date("2026-12-03T12:00:00Z"),
      ),
    ).not.toThrow();
  });

  it("accepts anyone still aged maxAgeYears and rejects from the next birthday", () => {
    const config = cloneConfig();
    config.fields["personal.dob"].maxAgeYears = 60;
    const now = new Date("2026-12-03T12:00:00Z");
    const person = (dob: string) => ({
      name: "Sample Agent",
      dob,
      email: "agent@example.test",
      education: "graduate",
    });

    // 60 and a half, and the day before turning 61: still 60.
    expect(() =>
      validateSectionWithConfig("personal", person("1966-06-01"), config, now),
    ).not.toThrow();
    expect(() =>
      validateSectionWithConfig("personal", person("1965-12-04"), config, now),
    ).not.toThrow();
    // Turns 61 today.
    expect(() => validateSectionWithConfig("personal", person("1965-12-03"), config, now)).toThrow(
      /The request does not match the expected schema/,
    );
  });

  it("uses documents.requiredByAgentType in flow() and validates new parity fields per config", () => {
    const config = cloneConfig();
    config.documents.requiredByAgentType.agent = [
      "pan_card",
      "shop_photo",
      "business_goods_photo",
      "selfie_with_store",
      "bank_proof",
    ];
    const docReadyApp = freshApp("agent");
    docReadyApp.panCheck = {
      name: "Ravi",
      submittedName: "Ravi",
      status: "active",
      nameMatch: "match",
      declaration: null,
    };
    docReadyApp.aadhaar = {
      aadhaarMasked: "XXXXXXXX0124",
      name: "Ravi",
      dob: "1990-01-01",
      address: {
        line1: "12 MG",
        pincode: "560001",
        state: "Karnataka",
        district: "Bengaluru",
        tehsil: "Bengaluru",
      },
      photoPresent: true,
    };
    docReadyApp.sections = {
      personal: { name: "Ravi", dob: "1990-01-01", email: "ravi@example.test" },
      address: docReadyApp.aadhaar.address,
      declarations: { politicallyExposed: false, selfDeclared: true },
      business: { name: "Shop", category: "Retail" },
    };
    const agentState = flow(docReadyApp, "ravi@example.test", config);
    expect(agentState.requiredDocumentTypes).toContain("business_goods_photo");
    expect(agentState.allowedDocumentTypes).toContain("business_goods_photo");
    expect(agentState.allowedDocumentTypes).toContain("aadhaar_photo");
    expect(agentState.allowedDocumentTypes).toContain("employee_photo_with_owner");

    // Re-KYC continues to require only the flagged correction documents.
    const rekycApp = freshApp("agent");
    rekycApp.sourceReviewId = "kr_00000000-0000-4000-8000-000000000099";
    rekycApp.corrections = [
      { kind: "document", key: "shop_photo", reasonCode: "DOCUMENT_UNREADABLE" },
    ];
    expect(flow(rekycApp, null, config).requiredDocumentTypes).toEqual(["shop_photo"]);

    // New fields: bank.accountType, business.areaType, address.city controlled by config.
    const strictConfig = cloneConfig();
    strictConfig.fields["business.areaType"].required = true;
    strictConfig.fields["address.city"].required = true;
    try {
      validateSectionWithConfig("business", { name: "Shop", category: "retail" }, strictConfig);
      expect.fail("expected ValidationError");
    } catch (err) {
      expect((err as { extras?: { fieldErrors?: unknown } }).extras?.fieldErrors).toEqual({
        "data.areaType": "FIELD_REQUIRED",
      });
    }
    try {
      validateSectionWithConfig(
        "address",
        { line1: "12 MG", pincode: "560001", state: "KA", district: "BLR", tehsil: "BLR" },
        strictConfig,
      );
      expect.fail("expected ValidationError");
    } catch (err) {
      expect((err as { extras?: { fieldErrors?: unknown } }).extras?.fieldErrors).toEqual({
        "data.city": "FIELD_REQUIRED",
      });
    }

    // A config saved before address.city existed falls back to the default for that key.
    const olderConfig = cloneConfig();
    delete (olderConfig.fields as Partial<typeof olderConfig.fields>)["address.city"];
    expect(() =>
      validateSectionWithConfig(
        "address",
        { line1: "12 MG", pincode: "560001", state: "KA", district: "BLR", tehsil: "BLR" },
        olderConfig,
      ),
    ).not.toThrow();
    delete (olderConfig.fields as Partial<typeof olderConfig.fields>)["business.areaType"];
    expect(() =>
      validateSectionWithConfig("business", { name: "Shop", category: "retail" }, olderConfig),
    ).not.toThrow();
  });
});
