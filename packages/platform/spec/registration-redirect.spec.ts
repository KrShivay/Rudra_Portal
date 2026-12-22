import { describe, expect, it } from "vitest";
import { isAllowedRegistrationTarget } from "../src/registration-redirect";

describe("isAllowedRegistrationTarget", () => {
  it("accepts only the registration screen and one option", () => {
    expect(isAllowedRegistrationTarget("/registration")).toBe(true);
    expect(isAllowedRegistrationTarget("/registration/example_bank")).toBe(true);
    for (const target of [
      "/registration/",
      "/registration/Example",
      "/registration/a/b",
      "/registration?x=1",
      "/registration#x",
      "/dashboard",
      "https://evil.example/registration",
      "//evil.example/registration",
      "rd://registration",
      undefined,
      42,
    ])
      expect(isAllowedRegistrationTarget(target)).toBe(false);
  });
});
